import { el, elOf, serializeEl } from '../el'
import { formatBp, formatShare, groupDigits } from '../graphLabels'
import { labelWidth } from '../overlayLabels'
import { tickInterval, tickText } from '../referenceTicks'
import { haplotypeName } from '../threadFold'
import { groupBy, pushAll } from '../util/groups'
import { copyLines } from './copyNumbers'
import {
  geneEffect,
  genesTogether,
  groupText,
  insertedText,
  isOften,
  keepsGenes,
  unsettledGenes,
} from './geneEffect'
import {
  WHOLLY,
  eachOnce,
  genesOn,
  isWhollyIn,
  isWithin,
  overlapBp,
} from './geneSpans'
import { adds, netBp, widerRegion } from './structures'

import type { El } from '../el'
import type { GeneModel } from '../genes/genePins'
import type { Beside } from './geneEffect'
import type { HaplotypeGenes, InsertedGenes, OwnGenes } from './haplotypeGenes'
import type {
  VariantCombination,
  HaplotypeStructures,
  StructureVariant,
} from './structures'

/** @category Figures */
export interface HaplotypeStructuresSvgOptions {
  // 1000 unless given, and at least 640
  width?: number
  // the reference's name in words
  reference?: string
  // words before the region
  title?: string
  // what the haplotypes' own annotations say, from the function of that name
  haplotypeGenes?: HaplotypeGenes
}

const LEFT = 130
const RIGHT = 290
const INK = '#191919'
const SOFT = '#666'
const REFERENCE = '#b8b8b8'
const GENE = '#444'
const BAND = '#f3f3f3'
const DELETED = '#d9480f'
const INSERTED = '#1f6fc4'
const INVERTED = '#7a2fa0'
const BAR = 9
const LINE = 15
const LANE = 30
const MOST_ROWS = 14
const LEAST_WIDTH = 640
// up to how many haplotypes a row is of for them to be named under their number
const MOST_NAMED = 2
// room for a gene's name in 12 px italics
const GENE_CHAR_PX = 7
// room for a character of words in 12 px, and how much more a capital takes, of
// which the names of genes are made
const WORDS_CHAR_PX = 6.6
const CAPITAL_PX = 1.9
const WIDE_CAPITAL_PX = 4.2

const cuts = ({ kind }: Pick<StructureVariant, 'kind'>) => kind === 'deletion'
const swaps = ({ kind }: Pick<StructureVariant, 'kind'>) =>
  kind === 'replacement'
const turns = ({ kind }: Pick<StructureVariant, 'kind'>) => kind === 'inversion'

const text = (
  x: number,
  y: number,
  words: string | readonly (El | string)[],
  attrs: Record<string, string | number> = {},
) =>
  elOf(
    'text',
    {
      x,
      y,
      'font-size': 12,
      fill: INK,
      'dominant-baseline': 'central',
      ...attrs,
    },
    [words].flat(),
  )

const bold = { 'font-weight': 700 }

const NOT_IN_GRAPH = 'is not in this graph'
const ANNOTATED_WITH = 'annotated with'

const wordsPx = (words: string) =>
  words.length * WORDS_CHAR_PX +
  (words.match(/[A-LN-VX-Z]/g)?.length ?? 0) * CAPITAL_PX +
  (words.match(/[MW]/g)?.length ?? 0) * WIDE_CAPITAL_PX

// Words in lines of at most `width` px, a count and what it is of on one
function wrapped(words: string, width: number) {
  const lines: string[] = []
  for (const word of words
    .replaceAll(/(\d+) of (\d+)/g, '$1\u00A0of\u00A0$2')
    .split(' ')) {
    const last = lines.at(-1)
    if (last !== undefined && wordsPx(`${last} ${word}`) <= width) {
      lines[lines.length - 1] = `${last} ${word}`
    } else {
      lines.push(word)
    }
  }
  return lines
}

const counted = (n: number, one: string, more = `${one}s`) =>
  `${n} ${n === 1 ? one : more}`

// Whether the graph lacks so much of what a variant puts in that it cannot say
// how that differs: 181 kb at NPHP1 may be the reference's own turned round
const isUnseen = (v: StructureVariant) => 2 * v.missingBp > v.insertedBp

// What variants take out and put in, as they are drawn. A deletion of 75.1 kb with
// 0.9 kb in its place is said to be of 75.1 kb, so its row is as much shorter: a
// reader adds up what is there
function drawnBp(held: readonly StructureVariant[], belowBp: number) {
  const sum = (of: (v: StructureVariant) => number) =>
    held.reduce((bp, v) => bp + (of(v) >= belowBp ? of(v) : 0), 0)
  const missing = sum(v => v.deletedBp)
  const extra = sum(v => v.insertedBp)
  return { missing, extra, net: extra - missing }
}

// `skips 94.2 kb, adds 94.1 kb`, of variants that leave a haplotype about as
// long as it was, which its length alone would have as nothing changed
function balanceText(held: readonly StructureVariant[], belowBp: number) {
  const { missing, extra, net } = drawnBp(held, belowBp)
  const turned = held.reduce(
    (bp, v) => bp + (turns(v) ? v.end - v.start : 0),
    0,
  )
  return 2 * Math.abs(net) < Math.max(missing, extra) || missing + extra === 0
    ? [
        ...(missing > 0 ? [`skips ${formatBp(missing)}`] : []),
        ...(extra > 0 ? [`adds ${formatBp(extra)}`] : []),
        ...(turned > 0 ? [`${formatBp(turned)} turned round`] : []),
      ].join(', ')
    : ''
}

// How far from the reference's length a haplotype may be, by the length of one of
// its variants, for the others to make up for it
const UNBALANCED = 1 / 10

// How many of those with a variant have as much put back or taken out by their
// others, which the variant's own length does not say: of the 245 at AMY1 with
// 94 kb missing, 186 have as much extra beside it. Not the 144 at GSTT1 with
// 54 kb extra and 37 kb missing
function balancedText(v: StructureVariant, s: HaplotypeStructures) {
  const index = s.variants.indexOf(v)
  const netOf = (held: readonly StructureVariant[]) =>
    Math.abs(drawnBp(held, s.belowBp).net)
  const size = netOf([v])
  const balanced = s.combinations
    .filter(
      ({ variantIndexes: held }) =>
        held.includes(index) &&
        netOf(held.map(i => s.variants[i]!)) <
          Math.max(s.belowBp, UNBALANCED * size),
    )
    .reduce((n, { haplotypes }) => n + haplotypes, 0)
  const all = v.haplotypes
  return size >= s.belowBp && isOften({ haplotypes: balanced, outOf: all })
    ? `length cancelled out by other variants in ${balanced === all && all > 1 ? `all ${all}` : `${balanced} of ${all}`}`
    : ''
}

// How near two variants of the same words are drawn for them to look like one
const ALIKE_PX = 6

interface Lettered {
  letter: string
  // what it is that the others that look like it are not
  apart: string
}

// The variants that look the same as another, kind, length and place, each with
// a letter: AMY1 has two kinds of 94.1 kb put in at one place, one with 19.1 kb
// of the reference's own sequence in it and one with none, and both hold two
// genes
function letteredOf(
  variants: readonly StructureVariant[],
  { at }: Scale,
  s: HaplotypeStructures,
  reference: string,
) {
  const alike: StructureVariant[][] = []
  for (const v of variants) {
    const near = alike.find(
      ([first]) =>
        structureVariantText(first!) === structureVariantText(v) &&
        Math.abs(at(first!.start) - at(v.start)) < ALIKE_PX &&
        Math.abs(at(first!.end) - at(v.end)) < ALIKE_PX,
    )
    if (near) {
      near.push(v)
    } else {
      alike.push([v])
    }
  }
  return new Map(
    alike
      .filter(all => all.length > 1)
      .flatMap(all => all.map(v => ({ v, all })))
      .map(({ v, all }, i): [StructureVariant, Lettered] => [
        v,
        {
          letter: String.fromCodePoint(65 + i),
          apart: apartText(v, all, s, reference),
        },
      ]),
  )
}

const copiedBp = ({ copiedFrom }: StructureVariant) =>
  copiedFrom.reduce((bp, { start, end }) => bp + end - start, 0)

// What tells a variant from those that look like it, which is what they are two
// variants by: where it is, how long, or how much of the reference it puts in
// again, and which
function apartText(
  v: StructureVariant,
  alike: readonly StructureVariant[],
  { refName, belowBp }: HaplotypeStructures,
  reference: string,
) {
  const differ = (of: (v: StructureVariant) => number) =>
    alike.some(other => Math.abs(of(other) - of(v)) >= belowBp)
  const contig = refName.split('#').at(-1)
  const longest = v.copiedFrom.toSorted(
    (a, b) => b.end - b.start - (a.end - a.start),
  )[0]
  return differ(({ start }) => start) || differ(({ end }) => end)
    ? `${adds(v) && !swaps(v) ? 'goes in' : 'starts'} at ${contig}:${groupDigits(v.start + 1)}`
    : differ(netBp)
      ? `${groupDigits(Math.max(v.insertedBp, v.deletedBp))} bp`
      : !longest
        ? `none of it aligned to ${reference} in this graph`
        : `${formatBp(copiedBp(v))} of it aligned to ${reference} in this graph${
            differ(copiedBp)
              ? ''
              : `, at ${contig}:${groupDigits(longest.start + 1)}`
          }`
}

// How many of a variant's annotated carriers still have a gene. As the rows count
// it where the reference has one, if what is annotated of it is whole: of the 245
// with 94 kb of AMY2A and AMY1 missing 47 have no AMY2A annotated, and 42 of those
// have its sequence. Else by annotation alone
function stillHaveOf(
  gene: GeneModel,
  known: readonly OwnGenes[],
  genes: readonly GeneModel[],
  region: HaplotypeStructures,
  haplotypeGenes: HaplotypeGenes | undefined,
) {
  const { name } = gene
  const usual = genes.filter(g => g.name === name).length
  const wholeOf = ({ counts, truncatedCounts }: OwnGenes) =>
    (counts.get(name) ?? 0) - (truncatedCounts.get(name) ?? 0)
  const annotated = known.filter(({ counts }) => counts.has(name))
  const i = haplotypeGenes?.groups.findIndex(g => g.names.includes(name)) ?? -1
  const group = haplotypeGenes?.groups[i]
  const isOne = group?.referenceCopies === 1 && isWhollyIn(gene, region)
  const copies = isOne ? known.flatMap(own => own.groups[i]!.copies ?? []) : []
  const isCounted =
    isOne &&
    annotated.filter(own => wholeOf(own) > 0).length >=
      WHOLLY * annotated.length
  // a number its rows have as unclear is not said here either
  const settled = known.flatMap(own => {
    const inGroup = own.groups[i]
    const n =
      inGroup && (isCounted || inGroup.copies === undefined)
        ? inGroup.copies
        : wholeOf(own)
    return n === undefined ? [] : [{ own, has: n >= (isCounted ? 1 : usual) }]
  })
  const outOf = settled.length
  const without = settled.filter(({ has }) => !has)
  return {
    here: {
      name: isCounted ? groupText(group.names) : name,
      haplotypes: outOf - without.length,
      outOf,
    },
    elsewhere: {
      name,
      haplotypes: without.filter(({ own }) => own.outsideRegion.has(name))
        .length,
      outOf,
    },
    unclear: known.length - outOf,
    isGone:
      2 * copies.length > known.length &&
      !isOften({
        haplotypes: copies.filter(n => n > 0).length,
        outOf: copies.length,
      }),
  }
}

// Whether all of the region is turned round, in an inversion that ends past it
const isAround = (
  v: StructureVariant,
  { start, end }: Pick<HaplotypeStructures, 'start' | 'end'>,
) => turns(v) && v.start <= start && v.end >= end

/**
 * A variant in words: `skips 70.3 kb`, `adds 21.8 kb`, `4 kb replaced by 8 kb`
 *
 * @category Figures
 */
export function structureVariantText(v: StructureVariant) {
  const own = formatBp(v.insertedBp)
  const lost = formatBp(v.deletedBp)
  return v.kind === 'replacement'
    ? own === lost
      ? isUnseen(v)
        ? `${lost} replaced by as much new sequence`
        : `replaced by a different ${own}`
      : `${lost} replaced by ${own}`
    : cuts(v)
      ? `skips ${lost}`
      : v.kind === 'insertion'
        ? `adds ${own}`
        : `${v.kind}, ${adds(v) ? own : formatBp(v.end - v.start)}`
}

function variantLines(
  v: StructureVariant,
  genes: readonly GeneModel[],
  inserted: InsertedGenes | undefined,
  beside: Beside,
  s: HaplotypeStructures,
) {
  const { start, end, belowBp } = s
  const balanced = balancedText(v, s)
  const kept = inserted && keepsGenes(v, genes, inserted)
  // the genes in an inversion of all of the region are those of any other row
  const effect =
    kept ??
    (isAround(v, { start, end }) ? undefined : geneEffect(v, genes, beside))
  return [
    ...(effect ? [effect] : []),
    ...(inserted && !kept && (effect || inserted.whole.length > 0)
      ? [insertedText(inserted)]
      : []),
    ...(v.missingBp >= belowBp
      ? [`${formatBp(v.missingBp)} of the new sequence ${NOT_IN_GRAPH}`]
      : []),
    ...(isWithin(v, { start, end })
      ? []
      : ['the variant runs on past the region']),
    ...(balanced ? [balanced] : []),
  ]
}

interface Scale {
  at: (bp: number) => number
  x0: number
  x1: number
}

const letterText = (found: Lettered | undefined) =>
  found ? ` (${found.letter})` : ''

const insertedAt = (x: number, y: number) =>
  el('path', { d: `M${x} ${y}l5 8h-10Z`, fill: INSERTED })

const isPoint = (v: StructureVariant) => adds(v) && !swaps(v)

const midOf = (v: StructureVariant, { at, x0, x1 }: Scale) =>
  Math.max(x0, Math.min(x1, (at(v.start) + at(v.end)) / 2))

// A variant over a bar at `y`: a stretch gone is a gap, one turned round has
// arrows against the reference's, and sequence put in is a marker where it
// goes in, since a bar of its length would lie over reference it has nothing
// to do with. An end past the region has no tick
function variantMarks(
  v: StructureVariant,
  y: number,
  scale: Scale,
  s: HaplotypeStructures,
) {
  const a = scale.at(v.start)
  const b = scale.at(v.end)
  const block = (fill: string) =>
    el('rect', {
      x: a,
      y: y - BAR / 2,
      width: Math.max(2, b - a),
      height: BAR,
      fill,
    })
  return cuts(v)
    ? [
        el('rect', {
          x: a,
          y: y - BAR / 2 - 1,
          width: Math.max(1, b - a),
          height: BAR + 2,
          fill: '#fff',
        }),
        el('line', {
          x1: a,
          x2: b,
          y1: y,
          y2: y,
          stroke: DELETED,
          'stroke-width': 2,
          'stroke-dasharray': '5 3',
        }),
        ...[
          ...(v.start < s.start ? [] : [a]),
          ...(v.end > s.end ? [] : [b]),
        ].map(x =>
          el('line', {
            x1: x,
            x2: x,
            y1: y - BAR / 2,
            y2: y + BAR / 2,
            stroke: DELETED,
            'stroke-width': 2,
          }),
        ),
      ]
    : swaps(v)
      ? [block(INSERTED)]
      : turns(v)
        ? [
            block(INVERTED),
            ...Array.from(
              { length: Math.max(0, Math.floor((b - a - 4) / 12)) },
              (_, i) => {
                const x = a + 6 + i * 12
                return el('path', {
                  d: `M${x + 3} ${y - 2.5}L${x} ${y}L${x + 3} ${y + 2.5}`,
                  fill: 'none',
                  stroke: '#fff',
                  'stroke-width': 1.3,
                })
              },
            ),
          ]
        : [insertedAt(midOf(v, scale), y + BAR / 2 + 1)]
}

// The variants of one row, with the length each puts in under it: beside its
// triangle where nothing else is, else centred under it on the first line with
// room. And how many lines those take
function rowMarks(
  variants: readonly StructureVariant[],
  y: number,
  scale: Scale,
  s: HaplotypeStructures,
  lettered: ReadonlyMap<StructureVariant, Lettered>,
) {
  const { x0, x1 } = scale
  const taken = variants.filter(isPoint).map(v => {
    const mid = midOf(v, scale)
    return { line: 0, from: mid - 6, to: mid + 6 }
  })
  const labels = variants
    .filter(adds)
    .sort((a, b) => a.start - b.start)
    .map(v => {
      const words = `${swaps(v) ? 'now ' : '+'}${formatBp(v.insertedBp)}${letterText(lettered.get(v))}`
      const wide = labelWidth(words)
      const mid = midOf(v, scale)
      const under = Math.max(x0, Math.min(x1 - wide, mid - wide / 2))
      const fits = (line: number, from: number) =>
        from >= x0 &&
        from + wide <= x1 &&
        !taken.some(
          other =>
            other.line === line && other.from < from + wide && from < other.to,
        )
      const beside = isPoint(v) ? [mid + 7, mid - 7 - wide] : [under]
      let line = 0
      let from = beside.find(x => fits(0, x))
      while (from === undefined) {
        line++
        // its line is its own in the end, however little room there is
        from =
          fits(line, under) || !taken.some(other => other.line === line)
            ? under
            : undefined
      }
      taken.push({ line, from, to: from + wide })
      return text(from + wide / 2, y + BAR / 2 + 7 + line * 12, words, {
        'font-size': 11,
        fill: INSERTED,
        'text-anchor': 'middle',
      })
    })
  return {
    // an inversion under what lies in it
    marks: [
      ...[...variants]
        .sort((a, b) => Number(turns(b)) - Number(turns(a)))
        .flatMap(v => variantMarks(v, y, scale, s)),
      ...labels,
    ],
    lines: taken.reduce((most, { line }) => Math.max(most, line + 1), 0),
  }
}

// The genes in lanes, each in the first with room for it and its name, and a
// band behind the rows under each
function geneTrack(
  genes: readonly GeneModel[],
  top: number,
  { at, x0, x1 }: Scale,
) {
  const lanes: number[] = []
  const marks: (El | El[])[] = []
  const bands: { x: number; width: number }[] = []
  for (const gene of [...genes].sort((a, b) => a.start - b.start)) {
    const from = at(gene.start)
    const to = at(gene.end)
    const name = `${gene.strand < 0 ? '← ' : ''}${gene.name}${gene.strand > 0 ? ' →' : ''}`
    const half = (name.length * GENE_CHAR_PX) / 2
    const mid = Math.min(x1 - half, Math.max(x0 + half, (from + to) / 2))
    const free = lanes.findIndex(end => end < Math.min(from, mid - half) - 14)
    const lane = free < 0 ? lanes.length : free
    lanes[lane] = Math.max(to, mid + half)
    const y = top + lane * LANE
    bands.push({ x: from, width: Math.max(1, to - from) })
    marks.push(
      el('line', { x1: from, x2: to, y1: y, y2: y, stroke: GENE }),
      gene.exons
        .filter(e => at(e.end) > x0 && at(e.start) < x1)
        .map(e =>
          el('rect', {
            x: at(e.start),
            y: y - 4,
            width: Math.max(1.2, at(e.end) - at(e.start)),
            height: 8,
            fill: GENE,
          }),
        ),
      text(mid, y + 14, name, {
        'text-anchor': 'middle',
        'font-style': 'italic',
      }),
    )
  }
  return { marks: marks.flat(), bands, height: lanes.length * LANE }
}

function ruler(s: HaplotypeStructures, y: number, { at, x0, x1 }: Scale) {
  const interval = tickInterval(s.end - s.start, 5) ?? 1
  const first = Math.ceil(s.start / interval)
  const count = Math.max(0, Math.floor(s.end / interval) - first + 1)
  return [
    ...Array.from({ length: count }, (_, i) => (first + i) * interval).flatMap(
      bp => [
        el('line', {
          x1: at(bp),
          x2: at(bp),
          y1: y + 7,
          y2: y + 12,
          stroke: SOFT,
        }),
        text(at(bp), y, tickText(bp, 1), {
          fill: SOFT,
          'font-size': 11,
          'text-anchor': 'middle',
        }),
      ],
    ),
    el('line', { x1: x0, x2: x1, y1: y + 12, y2: y + 12, stroke: SOFT }),
  ]
}

/**
 * `haplotypeStructures` as a figure against the reference's coordinates: its
 * genes, each combination of variants as a bar with how many haplotypes have it
 * and of which genes they have more or fewer, and then each variant. Where no
 * haplotype has two variants the combinations are the variants, and one table
 * says both. A row's haplotypes are in the `title` of their number, and under it
 * where they are one or two. Where more haplotypes cannot be followed across the
 * region than can, it says that and has no rows. `genes` are the reference's,
 * those of other chromosomes passed over
 *
 * @category Figures
 */
export function haplotypeStructuresSvg(
  structures: HaplotypeStructures,
  genes: readonly GeneModel[] = [],
  options: HaplotypeStructuresSvgOptions = {},
) {
  return serializeEl(figureOf(structures, genes, options))
}

function figureOf(
  s: HaplotypeStructures,
  given: readonly GeneModel[],
  {
    width: wanted = 1000,
    reference = 'the reference',
    title,
    haplotypeGenes,
  }: HaplotypeStructuresSvgOptions,
) {
  const width = Math.max(LEAST_WIDTH, wanted)
  const x0 = LEFT
  const x1 = width - RIGHT
  const scale: Scale = {
    x0,
    x1,
    at: bp =>
      x0 +
      ((Math.min(s.end, Math.max(s.start, bp)) - s.start) * (x1 - x0)) /
        (s.end - s.start),
  }
  // a gene annotated twice at one place is one here, as in the counts
  const genes = [
    ...groupBy(genesOn(given, s.refName), g => g.name).values(),
  ].flatMap(all => eachOnce(all).filter(g => overlapBp(g, s) > 0))
  const besides = x1 + 14
  const left = s.notCounted.length
  // those an inversion keeps out are not a sample of the rest either
  const why = [
    [
      'inversionEnd',
      'an inversion ends inside it (a wider region may count them)',
    ],
    ['unaligned', 'the graph lacks what they have in place of the region'],
    ['assemblyGap', 'their assemblies have a gap here'],
  ].flatMap(([because, words]) => {
    const n = s.notCounted.filter(other => other.because === because).length
    return n > 0 ? [`${n === left ? '' : `${n} `}as ${words}`] : []
  })
  const leftOut = `${left} cannot be followed across the region${why.map(words => `, ${words}`).join('')}.`
  // the few that can be followed are not a sample of the rest
  const isTold = s.haplotypes >= left
  const lower = isTold && left > 0 ? 17 : 0
  const out: (El | El[])[] = [
    el(
      'text',
      {
        x: 8,
        y: 16,
        'font-size': 15,
        fill: INK,
        'dominant-baseline': 'central',
      },
      title !== undefined && el('tspan', bold, title),
      `${title === undefined ? '' : '\u2003'}${s.refName.split('#').at(-1)}:${groupDigits(s.start + 1)}-${groupDigits(s.end)}`,
    ),
    text(
      8,
      36,
      isTold
        ? `${left > 0 ? `${s.haplotypes} of the ${s.haplotypes + left} haplotypes this graph has here` : counted(s.haplotypes, 'haplotype')}, against ${reference}. Differences under ${formatBp(s.belowBp)} are not drawn.`
        : `No summary: of the ${s.haplotypes + left} haplotypes this graph has here, ${leftOut}`,
      isTold ? { fill: SOFT } : bold,
    ),
    ...(isTold && left > 0 ? [text(8, 53, leftOut)] : []),
  ]
  // the answer for a gene whose number varies, before what it is made of
  const told = isTold ? copyLines(s, genes, haplotypeGenes, reference) : []
  const copies = told.flatMap(({ name, text: said, samples }) => [
    ...wrapped(`${name}: ${said}`, width - 16).map(line =>
      line.startsWith(`${name}:`)
        ? [el('tspan', bold, name), line.slice(name.length)]
        : [line],
    ),
    ...(samples ? wrapped(samples, width - 16).map(line => [line]) : []),
  ])
  if (copies.length > 0) {
    out.push(
      text(8, 60 + lower, 'Copies', bold),
      text(
        58,
        60 + lower,
        told.some(({ samples }) => samples)
          ? 'in this region, per haplotype and per sample'
          : 'in this region, per haplotype',
        { fill: SOFT },
      ),
      copies.map((line, i) => text(8, 60 + lower + LINE * (i + 1), line)),
    )
  }
  const above = lower + (copies.length > 0 ? 24 + LINE * copies.length : 0)
  out.push(ruler(s, 66 + above, scale))
  const top = 94 + above
  const track = geneTrack(genes, top, scale)
  out.push(track.marks)
  if (genes.length > 0) {
    out.push(text(8, top, 'Genes', bold))
  }
  let y = top + track.height + 12

  // who they are is under the number of a few, and the title of any
  const namesUnder = (names: readonly string[]) =>
    names.length <= MOST_NAMED &&
    names.every(name => labelWidth(name) <= LEFT - 14)
      ? names
      : []
  const count = (haplotypes: number, names: readonly string[]) => [
    text(8, y, [
      el('title', {}, names.join(', ')),
      `${haplotypes} of ${s.haplotypes}`,
    ]),
    ...namesUnder(names).map((name, i) =>
      text(8, y + 14 + 12 * i, name, { fill: SOFT, 'font-size': 11 }),
    ),
    text(
      LEFT - 14,
      y,
      haplotypes === s.haplotypes
        ? '100%'
        : formatShare(haplotypes, s.haplotypes),
      { 'text-anchor': 'end', ...bold },
    ),
  ]
  const heading = (name: string, rest: string) => {
    out.push(
      text(8, y, name, bold),
      text(8 + name.length * 7.2 + 6, y, rest, { fill: SOFT }),
    )
    y += 22
  }
  const bar = () =>
    el('rect', {
      x: x0,
      y: y - BAR / 2,
      width: x1 - x0,
      height: BAR,
      fill: REFERENCE,
    })
  const allWords: string[] = []
  // words under the first beside a row, and how tall they leave it with the
  // lines there are under its bar and its number
  const beside = (lines: readonly string[], under: number, named: number) => {
    pushAll(allWords, lines)
    const all = lines.flatMap(line => wrapped(line, width - besides - 6))
    out.push(all.map((line, i) => text(besides, y + LINE * (i + 1), line)))
    y += Math.max(
      under > 0 ? 20 + 12 * under : 24,
      named > 0 ? 24 + 12 * named : 0,
      (all.length > 0 ? 20 : 24) + LINE * all.length,
    )
  }
  const byHaplotype = haplotypeGenes?.byHaplotype
  const everywhere = new Set(given.map(g => g.name))
  const together = ({ haplotypeNames, variantIndexes }: VariantCombination) =>
    genesTogether(
      {
        haplotypes: haplotypeNames,
        variants: variantIndexes.map(i => s.variants[i]!),
        region: s,
        haplotypeGenes,
        isElsewhere: names => names.some(name => everywhere.has(name)),
      },
      genes,
    )
  // the group of a gene the reference has near copies of in the region
  const nearCopies = (gene: GeneModel) =>
    isWhollyIn(gene, s)
      ? haplotypeGenes?.groups.find(
          ({ names, referenceCopies }) =>
            referenceCopies > 1 && names.includes(gene.name),
        )
      : undefined
  const rows = isTold ? s.combinations.slice(0, MOST_ROWS) : []
  const oneEach = s.combinations.every(row => row.variantIndexes.length < 2)
  const listed = isTold && !oneEach ? s.variants.slice(0, MOST_ROWS) : []
  const drawn = [
    ...new Set([
      ...listed,
      ...rows.flatMap(row => row.variantIndexes.map(i => s.variants[i]!)),
    ]),
  ]
  const lettered = letteredOf(drawn, scale, s, reference)
  const described = (v: StructureVariant) => {
    const index = s.variants.indexOf(v)
    const having = s.combinations.filter(({ variantIndexes }) =>
      variantIndexes.includes(index),
    )
    const others = having
      .flatMap(({ variantIndexes }) => variantIndexes.filter(i => i !== index))
      .map(i => s.variants[i]!)
      .filter(adds)
    const known = having.flatMap(({ haplotypeNames }) =>
      haplotypeNames.flatMap(name => byHaplotype?.get(name) ?? []),
    )
    const stillHave =
      known.length > 0
        ? (gene: GeneModel) =>
            stillHaveOf(gene, known, genes, s, haplotypeGenes)
        : undefined
    const inserted = haplotypeGenes?.insertedGenes[index]
    const said = variantLines(
      v,
      genes,
      inserted,
      {
        alone: others.length === 0 && isWithin(v, s),
        elsewhere: [...new Set(others)].flatMap(other => other.copiedFrom),
        stillHave,
        nearCopies,
        isHeld: gene =>
          (inserted?.whole ?? []).some(
            held =>
              isOften(held) &&
              (nearCopies(gene)?.names ?? [gene.name]).some(name =>
                held.names.includes(name),
              ),
          ),
      },
      s,
    )
    const alike = lettered.get(v)
    const { marks, lines } = rowMarks([v], y, scale, s, lettered)
    const names = v.haplotypeNames.map(haplotypeName)
    out.push(
      marks,
      count(v.haplotypes, names),
      text(
        besides,
        y,
        isAround(v, s)
          ? 'all of the region turned round'
          : `${structureVariantText(v)}${letterText(alike)}`,
        bold,
      ),
    )
    beside(
      [...(alike ? [alike.apart] : []), ...said],
      lines,
      namesUnder(names).length,
    )
  }

  if (isTold) {
    heading(
      'Haplotypes',
      `by the ${oneEach ? 'variant' : 'variants'} they have, the most common first`,
    )
  }
  for (const row of rows) {
    const held = row.variantIndexes.map(i => s.variants[i]!)
    const [only] = held
    out.push(bar())
    if (oneEach && only) {
      described(only)
    } else {
      const { net } = drawnBp(held, s.belowBp)
      const words =
        together(row) ||
        (held.length > 0
          ? unsettledGenes(row.haplotypeNames, haplotypeGenes, net >= s.belowBp)
          : '')
      const balance = balanceText(held, s.belowBp)
      const names = row.haplotypeNames.map(haplotypeName)
      const { marks, lines } = rowMarks(held, y, scale, s, lettered)
      out.push(
        marks,
        count(row.haplotypes, names),
        text(
          besides,
          y,
          held.length === 0
            ? `as ${reference}`
            : Math.abs(net) < s.belowBp
              ? 'same length overall'
              : `${formatBp(Math.abs(net))} ${net > 0 ? 'longer' : 'shorter'}`,
          bold,
        ),
      )
      beside(
        [...(balance ? [balance] : []), ...(words ? [words] : [])],
        lines,
        namesUnder(names).length,
      )
    }
  }
  if (listed.length > 0) {
    y += 10
    heading('Variants', 'each with all the haplotypes that have it')
    for (const v of listed) {
      out.push(el('line', { x1: x0, x2: x1, y1: y, y2: y, stroke: '#ddd' }))
      described(v)
    }
  }

  const bandEnd = y - 12
  y += 8
  const any = (test: (v: StructureVariant) => boolean) => drawn.some(test)
  const swatch = { y: y - BAR / 2, width: 24, height: BAR }
  const key: { name: string; mark: (x: number) => El }[] = [
    {
      name: `${reference} sequence`,
      mark: x => el('rect', { x, ...swatch, fill: REFERENCE }),
    },
    ...(any(cuts)
      ? [
          {
            name: 'skips',
            mark: (x: number) =>
              el('line', {
                x1: x,
                x2: x + 24,
                y1: y,
                y2: y,
                stroke: DELETED,
                'stroke-width': 2,
                'stroke-dasharray': '5 3',
              }),
          },
        ]
      : []),
    ...(any(swaps)
      ? [
          {
            name: 'replaced',
            mark: (x: number) => el('rect', { x, ...swatch, fill: INSERTED }),
          },
        ]
      : []),
    ...(any(isPoint)
      ? [
          {
            name: 'adds',
            mark: (x: number) => insertedAt(x + 16, y - 4),
          },
        ]
      : []),
    ...(any(turns)
      ? [
          {
            name: 'turned round',
            mark: (x: number) => el('rect', { x, ...swatch, fill: INVERTED }),
          },
        ]
      : []),
  ]
  if (isTold) {
    let x = x0
    for (const { name, mark } of key) {
      out.push(mark(x), text(x + 30, y, name, { fill: SOFT }))
      x += 30 + labelWidth(name) + 20
    }
    y += 22
  }
  const rest = isTold ? s.combinations.slice(MOST_ROWS) : []
  const undrawn = rest.reduce((n, r) => n + r.haplotypes, 0)
  const unlisted = isTold && !oneEach ? s.variants.length - MOST_ROWS : 0
  const wider = widerRegion(s)
  const contig = s.refName.split('#').at(-1)
  const unannotated = s.haplotypes - (byHaplotype?.size ?? s.haplotypes)
  const notes = [
    ...(rest.length > 0
      ? [
          `${counted(rest.length, 'rarer combination')}, in ${counted(undrawn, 'haplotype')}, not drawn.`,
        ]
      : []),
    ...(unlisted > 0
      ? [`${counted(unlisted, 'rarer variant')} not listed.`]
      : []),
    ...(left > 0
      ? [
          `${counted(left, 'haplotype')} ${isTold ? 'left out of every count' : 'cannot be followed'}: ${left === 1 ? 'its contig breaks off, leaves without crossing, comes back, or has' : 'their contigs break off, leave without crossing, come back, or have'} sequence this graph lacks in place of the region.`,
        ]
      : []),
    ...(any(v => !isWithin(v, s))
      ? [
          `A variant that runs on past the region may be balanced by another beyond it, which a wider region would show${wider ? `. ${contig}:${groupDigits(wider.start + 1)}-${groupDigits(wider.end)} holds all of those that 1 haplotype in 20 or more has` : ''}.`,
        ]
      : []),
    ...(any(v => v.kind === 'duplication') && any(v => v.kind === 'insertion')
      ? [
          `A duplication is ${reference}'s own sequence again. What else is added is mostly sequence the graph has nowhere on ${reference}, though it can be a near copy.`,
        ]
      : []),
    ...(byHaplotype && allWords.some(line => line.endsWith(NOT_IN_GRAPH))
      ? [
          `Sequence that ${NOT_IN_GRAPH} is known from the haplotype's contig, with the genes annotated on it.`,
        ]
      : []),
    ...(allWords.some(line => line.includes(ANNOTATED_WITH))
      ? [
          `New sequence is \u201C${ANNOTATED_WITH}\u201D a gene where only some have it annotated there. The others may have it too.`,
        ]
      : []),
    ...(genes.length > 0 && isTold
      ? [
          byHaplotype
            ? `Genes are drawn where ${reference} has them. What is said of a haplotype's genes is from its own sequence and annotation, and from the annotations of others with the same sequence. Near copies, whose names annotations mix up, are counted together, as A/B.${
                [...allWords, ...copies.flat()].some(
                  line => typeof line === 'string' && line.includes('unclear'),
                )
                  ? ' A number is unclear where sequence, annotation and length do not agree on it.'
                  : ''
              }${unannotated > 0 ? ` ${counted(unannotated, 'haplotype has', 'haplotypes have')} no annotation, and ${unannotated === 1 ? 'is' : 'are'} in no count of genes.` : ''}`
            : `Genes are drawn where ${reference} has them. One said to be skipped is ${reference}'s copy, and a near copy elsewhere can go by the same name.`,
        ]
      : []),
    ...(genes.length > 0 && any(adds) && !byHaplotype
      ? [
          'New sequence, replaced or added, has not been checked for genes or copies of them.',
        ]
      : []),
  ]
  for (const note of notes.flatMap(line => wrapped(line, width - x0))) {
    out.push(text(x0, y, note, { fill: SOFT }))
    y += 17
  }
  return elOf(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width,
      height: y,
      viewBox: `0 0 ${width} ${y}`,
      'font-family': 'Helvetica, Arial, sans-serif',
    },
    [
      el('rect', { width, height: y, fill: '#fff' }),
      ...track.bands.map(band =>
        el('rect', { ...band, y: top - 6, height: bandEnd - top, fill: BAND }),
      ),
      ...out.flat(),
    ],
  )
}
