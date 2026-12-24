import { formatBp } from '../graphLabels'
import { panSNSample } from '../pansn'
import { groupBy } from '../util/groups'
import { gainedByAnnotation, groupText, isOften, listed } from './geneEffect'
import { bpIn } from './geneSpans'
import { netBp } from './structures'

import type { GeneModel } from '../genes/genePins'
import type { Gained } from './geneEffect'
import type { HaplotypeGenes } from './haplotypeGenes'
import type { HaplotypeStructures } from './structures'

// The share of the haplotypes that have to have another number than the
// reference for a gene to be one whose number varies. The rows say the rest
const VARIES = 1 / 20
// How many genes are said
const MOST_GENES = 4

const have = (n: number) => (n === 1 ? 'has' : 'have')

const spanText = (from: number, to: number) =>
  from === to ? `${from}` : `${from} ${to === from + 1 ? 'or' : 'to'} ${to}`

// `48 have 2, 243 have 3 like GRCh38, 17 have 7 to 9`, the highest numbers together
// where few have them. Not `3 in 243`, which reads as a share
function numbersText(
  numbers: readonly number[],
  unclear: number,
  noneText: (n: number) => string = () => 'none',
  usual?: { copies: number; reference: string },
) {
  const counts = [...groupBy(numbers, copies => copies)]
    .map(([copies, all]) => ({ copies, n: all.length }))
    .sort((a, b) => a.copies - b.copies)
  const from = (k: number) => counts.slice(k).reduce((sum, { n }) => sum + n, 0)
  const tail = counts.findIndex(
    (_, k) => from(k) <= VARIES * (numbers.length + unclear),
  )
  // one alone is itself
  const apart =
    tail < 0 || tail === counts.length - 1 ? counts : counts.slice(0, tail)
  const rest = counts.slice(apart.length)
  return [
    ...apart.map(
      ({ copies, n }) =>
        `${n} ${have(n)} ${copies === 0 ? noneText(n) : copies}${copies === usual?.copies ? ` like ${usual.reference}` : ''}`,
    ),
    ...(rest.length > 0
      ? [
          `${from(apart.length)} have ${spanText(rest[0]!.copies, rest.at(-1)!.copies)}`,
        ]
      : []),
    ...(!usual || apart.some(({ copies }) => copies === usual.copies)
      ? []
      : [`${usual.reference} has ${usual.copies}`]),
    ...(unclear > 0 ? [`${unclear} unclear`] : []),
  ].join(', ')
}

const elsewhereOften = ({ elsewhere, gained, usual }: Gained) =>
  isOften({
    haplotypes: elsewhere,
    outOf: gained.filter(more => more === -usual).length,
  })

const copiesText = (g: Gained, reference: string) =>
  numbersText(
    g.gained.map(more => g.usual + more),
    g.unclear,
    () =>
      elsewhereOften(g)
        ? `none here, though ${g.elsewhere} of those ${have(g.elsewhere)} it elsewhere`
        : 'none',
    { copies: g.usual, reference },
  )

// The haplotypes of each sample with two or more, all of them annotated: a man's
// one X is not two haplotypes, and one that cannot be followed may have any number
function samplesOf(s: HaplotypeStructures, annotated: readonly string[]) {
  const known = new Set(annotated)
  const named = [
    ...s.combinations.flatMap(({ haplotypeNames }) => haplotypeNames),
    ...s.notCounted.map(({ haplotypeName }) => haplotypeName),
  ]
  return [...groupBy(named, panSNSample).values()].filter(
    all => all.length > 1 && all.every(name => known.has(name)),
  )
}

// What a sample has in its haplotypes together, which is what a test of a person
// says: 12 of 230 have no RHD, where 86 of 462 haplotypes have none
function samplesText(g: Gained, samples: readonly (readonly string[])[]) {
  const copies = new Map(
    g.settled.map((name, i) => [name, g.usual + g.gained[i]!]),
  )
  const settled = samples.filter(all => all.every(name => copies.has(name)))
  const unclear = samples.length - settled.length
  return settled.length > unclear && !elsewhereOften(g)
    ? `of ${samples.length} ${samples.length === 1 ? 'sample' : 'samples'}, ${samples.every(all => all.length === 2) ? 'both' : 'all'} haplotypes together, ${numbersText(
        settled.map(all =>
          all.reduce((sum, name) => sum + copies.get(name)!, 0),
        ),
        unclear,
      )}`
    : undefined
}

// How far from a whole number of repeats a length may be, how many of the
// haplotypes have to be as near as that, and how many different numbers there
// have to be, with how many of those between the fewest and the most: lengths
// that are few, or far apart, are whole numbers of something by chance
const OFF_UNIT = 1 / 10
const FITTING = 9 / 10
const LEAST_NUMBERS = 5
const SEEN_SHARE = 1 / 2

// The repeat inside a gene that haplotypes have more or fewer of, as they have of
// LPA's 5.5 kb kringle IV type 2: the length all of theirs are whole numbers of,
// and how many more each has than the reference, the fewest first. One that no
// exon is in leaves the gene as it is
function innerRepeat(s: HaplotypeStructures, gene: GeneModel) {
  const inside = s.variants.map(
    v => v.kind !== 'inversion' && gene.start < v.start && v.end < gene.end,
  )
  const inExons = s.variants.filter(
    (v, i) => inside[i] && gene.exons.some(e => bpIn(e, v.deletedSpans) > 0),
  )
  const nets = s.combinations.flatMap(({ variantIndexes, haplotypes }) => {
    const net = variantIndexes.reduce(
      (sum, i) => sum + (inside[i] ? netBp(s.variants[i]!) : 0),
      0,
    )
    return Array.from({ length: haplotypes }, () => net)
  })
  const changed = nets.filter(net => Math.abs(net) >= s.belowBp)
  if (
    changed.length <= VARIES * nets.length ||
    !inExons.some(v => v.haplotypes > VARIES * nets.length)
  ) {
    return undefined
  }
  const most = changed.reduce((bp, net) => Math.max(bp, Math.abs(net)), 0)
  let best = { unit: 0, fit: 0 }
  for (let unit = s.belowBp; unit <= most; unit *= 1.001) {
    const fit = changed.filter(
      net => Math.abs(net - unit * Math.round(net / unit)) <= OFF_UNIT * unit,
    ).length
    if (fit >= best.fit) {
      best = { unit, fit }
    }
  }
  const more = nets
    .map(net => Math.round(net / best.unit))
    .sort((a, b) => a - b)
  const numbers = new Set(more).size
  return best.fit >= FITTING * changed.length &&
    numbers >= LEAST_NUMBERS &&
    numbers >= SEEN_SHARE * (more.at(-1)! - more[0]! + 1)
    ? {
        unitBp:
          nets.reduce(
            (sum, net) => sum + net * Math.round(net / best.unit),
            0,
          ) / more.reduce((sum, n) => sum + n * n, 0),
        more,
      }
    : undefined
}

const moreText = (n: number) =>
  n === 0 ? 'as many' : `${Math.abs(n)} ${n > 0 ? 'more' : 'fewer'}`

// `5 fewer to 26 more`, `10 to 17 more`, `1 to 3 fewer`
const rangeText = (from: number, to: number) =>
  from === to
    ? moreText(from)
    : from > 0
      ? `${spanText(from, to)} more`
      : to < 0
        ? `${spanText(-to, -from)} fewer`
        : `${moreText(from)} to ${moreText(to)}`

// Whether those with as many of a group as the reference have this one of it, and
// not another in its place: what 263 haplotypes have one of at HLA-DRB5 is
// HLA-DRB3 or HLA-DRB4 in most, though all the 72 with none lack HLA-DRB5
function isOwnName(
  { groups, byHaplotype }: HaplotypeGenes,
  name: string,
  i: number,
) {
  const { names, referenceCopies } = groups[i]!
  const alike = [...byHaplotype.values()].filter(
    own => own.groups[i]!.copies === referenceCopies,
  )
  const others = alike.filter(
    ({ counts }) => !counts.has(name) && names.some(other => counts.has(other)),
  )
  return !isOften({ haplotypes: others.length, outOf: alike.length })
}

const changedOf = ({ gained }: Gained) => gained.filter(n => n !== 0).length

const isTold = (g: Gained) => g.gained.length >= g.unclear

const nameOf = (all: readonly Gained[]) =>
  listed(all.map(({ names }) => groupText(names)))

/** What is said of one gene, or of several alike */
export interface CopyLine {
  name: string
  text: string
  // the same of the samples, where they have two haplotypes or more
  samples?: string | undefined
}

/**
 * The genes with a repeat inside them, with how many more or fewer of it the
 * haplotypes have, and those whose number varies, those of the most haplotypes
 * first, with how many haplotypes have each number, and how many samples
 */
export function copyLines(
  s: HaplotypeStructures,
  genes: readonly GeneModel[],
  known: HaplotypeGenes | undefined,
  reference: string,
): CopyLine[] {
  const annotated = known ? [...known.byHaplotype.keys()] : []
  const varied = (
    known
      ? gainedByAnnotation(annotated, known, genes, s, (name, i) =>
          isOwnName(known, name, i),
        )
      : []
  )
    .filter(g => changedOf(g) > VARIES * annotated.length)
    .sort((a, b) => changedOf(b) - changedOf(a))
  const samples = samplesOf(s, annotated)
  // genes on one stretch, which each haplotype has as many of
  const lines = [
    ...groupBy(varied.filter(isTold), g =>
      [g.usual, g.elsewhere, g.unclear, ...g.gained, ...g.settled].join(),
    ).values(),
  ].map(all => ({
    name: `${nameOf(all)}${all.length > 1 ? ', each' : ''}`,
    text: `of ${annotated.length} haplotypes, ${copiesText(all[0]!, reference)}`,
    samples: samplesText(all[0]!, samples),
  }))
  const untold = varied.filter(g => !isTold(g))
  const rest = lines.length - MOST_GENES
  return [
    ...genes
      .filter(({ name }) => !varied.some(({ names }) => names.includes(name)))
      .flatMap(gene => {
        const repeat = innerRepeat(s, gene)
        const at = (share: number) =>
          repeat!.more[Math.floor(share * (repeat!.more.length - 1))]!
        return repeat
          ? [
              {
                name: gene.name,
                text: `a repeat of ${formatBp(Math.round(repeat.unitBp))} inside it, of which there are ${rangeText(at(0), at(1))} than in ${reference}, and ${rangeText(at(1 / 4), at(3 / 4))} in the middle half of the ${s.haplotypes} haplotypes`,
              },
            ]
          : []
      }),
    ...lines.slice(0, MOST_GENES),
    ...(rest > 0
      ? [
          {
            name: `${rest} more`,
            text: `${rest === 1 ? 'varies' : 'vary'} in number, as the rows say`,
          },
        ]
      : []),
    ...(untold.length > 0
      ? [{ name: nameOf(untold), text: 'unclear in most haplotypes' }]
      : []),
  ]
}
