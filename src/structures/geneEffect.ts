import { breakpointBp } from '../turnedStretches'
import { groupBy } from '../util/groups'
import {
  HARDLY,
  WHOLLY,
  bpIn,
  isWithin,
  referenceCounts,
  shareIn,
} from './geneSpans'
import { adds } from './structures'

import type { GeneModel } from '../genes/genePins'
import type { GeneCount, HaplotypeGenes, InsertedGenes } from './haplotypeGenes'
import type { Variant } from './structures'
import type { Span } from './walkChanges'

const MOST_NAMED = 4

const listed = (names: readonly string[], join = 'and') =>
  names.length > MOST_NAMED
    ? `${names.slice(0, MOST_NAMED - 1).join(', ')} and ${names.length - MOST_NAMED + 1} more genes`
    : names.length > 1
      ? `${names.slice(0, -1).join(', ')} ${join} ${names.at(-1)}`
      : names[0]!

// Genes that some of `of` haplotypes have or lack, the most first
function listedOf(genes: readonly GeneCount[]) {
  const sorted = genes.toSorted((a, b) => b.haplotypes - a.haplotypes)
  const rest = sorted.length - MOST_NAMED
  return [
    ...sorted
      .slice(0, MOST_NAMED)
      .map(
        (g, i) =>
          `${g.name} in ${g.haplotypes}${g.outOf === sorted[i - 1]?.outOf ? '' : ` of ${g.outOf}`}`,
      ),
    ...(rest > 0
      ? [`${rest} more ${rest === 1 ? 'gene' : 'genes'} in fewer`]
      : []),
  ].join(', ')
}

const haveOf = ({ haplotypes, outOf }: GeneCount, still = '') =>
  `${haplotypes} of ${outOf} ${still}${haplotypes === 1 ? 'has' : 'have'}`

const REACHES = {
  deletion: ['removes', 'part of'],
  // not `removes`: the new sequence may hold a copy of the gene, which
  // coordinates do not say
  replacement: ['covers', 'part of'],
  // not `breaks`: an end past a gene's stop codon leaves its protein whole
  inversion: ['turns round', 'ends inside'],
} as const

const isAll = (g: GeneCount) => g.haplotypes === g.outOf
// Up to which share of the carriers a gene is said only where there is nothing
// else to say
const isOften = (g: GeneCount) => g.haplotypes > HARDLY * g.outOf
const isMost = (g: GeneCount) => 2 * g.haplotypes > g.outOf

// The genes a variant over a stretch of the reference meets: those wholly in
// it, those it lies inside, and those it runs on out of. An end closer to a
// gene's than breakpoints are told apart is outside the gene, but for a gene
// not much longer than that. One in a stretch that is kept inside it is not met
function genesMet(variant: Variant, genes: readonly GeneModel[]) {
  const { kind, start, end, deletedSpans } = variant
  const spans = kind === 'inversion' ? [variant] : deletedSpans
  const slackOf = (g: GeneModel) =>
    Math.min(breakpointBp(end - start), HARDLY * (g.end - g.start))
  const met = genes.filter(g => bpIn(g, spans) > slackOf(g))
  const whole = met.filter(
    g => bpIn(g, spans) >= g.end - g.start - 2 * slackOf(g),
  )
  const around = met.filter(
    g => !whole.includes(g) && g.start < start && end < g.end,
  )
  const cut = met.filter(g => !whole.includes(g) && !around.includes(g))
  const left = cut.find(g => g.start < start)
  const right = cut.find(g => g.end > end)
  return {
    whole,
    around,
    cut,
    // a deletion from inside one gene to inside the next leaves the start of
    // one on the end of the other
    joined:
      left && right && cut.length === 2 && left.strand === right.strand
        ? ([left.name, right.name] as const)
        : undefined,
  }
}

const FEWER = 'one gene fewer: '

function insertionEffect(variant: Variant, genes: readonly GeneModel[]) {
  const { start, end, copiedFrom, kind } = variant
  const { whole } = genesMet(variant, genes)
  const inside = genes.filter(g => g.start < start && end < g.end)
  // one that takes out a little as well meets an exon it takes any of
  const inExon = inside.filter(g =>
    g.exons.some(e => e.start < end && start < e.end),
  )
  const inIntron = inside.filter(g => !inExon.includes(g))
  const copied = genes.filter(g => shareIn(g, copiedFrom) >= WHOLLY)
  return [
    ...(whole.length > 0
      ? [`in place of ${listed(whole.map(g => g.name))}`]
      : []),
    ...(copied.length > 0
      ? [
          `${kind === 'duplication' ? 'repeats' : 'holds'} ${listed(copied.map(g => g.name))}`,
        ]
      : []),
    ...(inExon.length > 0
      ? [`in an exon of ${listed(inExon.map(g => g.name))}`]
      : []),
    ...(inIntron.length > 0
      ? [`in an intron of ${listed(inIntron.map(g => g.name))}`]
      : []),
  ]
}

/** What else is known of the haplotypes with a variant */
export interface Beside {
  // no haplotype with it has sequence put in as well, here or past the region,
  // which can be the gene again: of the 155 with C4's 32.7 kb deletion, 109 have as much put in
  // elsewhere, and those annotated still have two C4 genes
  alone: boolean
  // the reference other variants of some of them put in elsewhere
  elsewhere: readonly Span[]
  // how many of them have as many whole copies of a gene as the reference by
  // their own annotations, where any has one, and how many of the rest have one
  // elsewhere: two near copies can be told apart one way by where a deletion
  // lies and the other by which of them is left
  stillHave?:
    | ((gene: GeneModel) => { here: GeneCount; elsewhere: GeneCount })
    | undefined
}

// The genes a variant takes out, all of or an end, by where it lies that its
// carriers' annotations still have
export function stillThere(
  variant: Variant,
  genes: readonly GeneModel[],
  stillHave: Beside['stillHave'],
) {
  const { whole, cut, joined } = genesMet(variant, genes)
  return stillHave && variant.kind !== 'inversion'
    ? [...whole, ...(joined ? [] : cut)].flatMap(gene => {
        const { here, elsewhere } = stillHave(gene)
        const isPart = cut.includes(gene)
        // one with an end left may run on past the region
        const had = isPart
          ? { ...here, haplotypes: here.haplotypes + elsewhere.haplotypes }
          : here
        return isOften(had)
          ? [{ gene, had, isPart, isHere: true }]
          : isOften(elsewhere)
            ? [{ gene, had: elsewhere, isPart, isHere: false }]
            : []
      })
    : []
}

// What a variant does to the reference's genes it meets
export function geneEffect(
  variant: Variant,
  genes: readonly GeneModel[],
  { alone, elsewhere, stillHave }: Beside,
) {
  const { kind, start, end } = variant
  if (kind === 'insertion' || kind === 'duplication') {
    return insertionEffect(variant, genes).join(', ') || undefined
  }
  const { whole, around, cut, joined } = genesMet(variant, genes)
  const [all, part] = REACHES[kind]
  const holds = genes.filter(g => shareIn(g, variant.copiedFrom) >= WHOLLY)
  const still = stillThere(variant, genes, stillHave)
  const back = stillHave
    ? []
    : whole.filter(g => shareIn(g, elsewhere) >= WHOLLY)
  const gone = whole.filter(
    g => !back.includes(g) && !still.some(({ gene }) => gene === g),
  )
  const wholly = gone.length > 0 && `${all} ${listed(gone.map(g => g.name))}`
  const cutOnly = cut.filter(g => !still.some(({ gene }) => gene === g))
  const cutNames = cutOnly.length > 0 && listed(cutOnly.map(g => g.name))
  const partly =
    kind === 'deletion' && joined
      ? `${whole.length > 0 || !alone ? '' : FEWER}joins ${joined[0]} to ${joined[1]}`
      : cutNames && `${part} ${cutNames}`
  const apart = kind === 'inversion' || (kind === 'deletion' && joined)
  const outright = apart
    ? [wholly, partly]
    : [
        wholly && partly
          ? `${wholly} and ${partly}`
          : wholly || (partly && `${all} ${partly}`),
      ]
  return (
    [
      ...outright,
      back.length > 0 &&
        `${all} ${listed(back.map(g => g.name))}, which some have elsewhere`,
      ...[
        ...groupBy(
          still,
          g => `${g.isHere} ${g.isPart} ${g.had.haplotypes}`,
        ).values(),
      ].map(alike => {
        const { had, isHere, isPart } = alike[0]!
        const names = listed(alike.map(({ gene }) => gene.name))
        const met = `${isPart ? `${part} ` : ''}${names}`
        return isHere
          ? `covers ${met}, still annotated in ${had.haplotypes} of ${had.outOf}`
          : // not `removes`: the copy beside the region is what most have
            isMost(had)
            ? `${haveOf(had, 'still ')} ${names}, elsewhere`
            : `${all} ${met}, which ${haveOf(had)} elsewhere`
      }),
      ...around.map(({ name, exons }) => {
        const met = exons.filter(e => e.start < end && start < e.end)
        const inPart = met.some(e => e.start < start || end < e.end)
        return met.length === 0
          ? `in an intron of ${name}`
          : `${all} ${inPart ? 'all or part of ' : ''}${met.length} of ${exons.length} exons of ${name}`
      }),
      holds.length > 0 && `holds ${listed(holds.map(g => g.name))}`,
    ]
      .filter(Boolean)
      .join(', ') || undefined
  )
}

// Whether every annotated carrier has, in the new sequence, each gene the
// variant covers: a stretch replaced by another allele of itself, which loses
// none
export function keepsGenes(
  variant: Variant,
  genes: readonly GeneModel[],
  inserted: InsertedGenes,
) {
  const { whole, cut, around } = genesMet(variant, genes)
  const kept = whole.map(g => g.name)
  return variant.kind === 'replacement' &&
    cut.length + around.length === 0 &&
    kept.length > 0 &&
    kept.every(name => inserted.whole.some(g => g.name === name && isAll(g)))
    ? `still has ${listed(kept)}, in the new sequence`
    : undefined
}

// What the sequence a variant puts in holds, by its carriers' annotations
export function insertedText({ whole, partial }: InsertedGenes) {
  const said = (genes: readonly GeneCount[]) => {
    const often = genes.filter(isOften)
    const named = often.length > 0 ? often : genes
    const all = named.filter(isAll)
    return [
      ...(all.length > 0 ? [listed(all.map(g => g.name))] : []),
      ...(all.length < named.length
        ? [listedOf(named.filter(g => !isAll(g)))]
        : []),
    ].join(', ')
  }
  return whole.some(isOften) || (whole.length > 0 && !partial.some(isOften))
    ? `new sequence holds ${said(whole)}`
    : partial.length > 0
      ? `new sequence holds part of ${said(partial)}`
      : 'no exon of a named gene in the new sequence'
}

// How many more or fewer of a gene the haplotypes of a row have than the
// reference, a number for each of those it is known of
interface Gained {
  name: string
  // how many the reference has
  usual: number
  gained: number[]
  // how many of those with none here have it elsewhere
  elsewhere: number
}

// By the haplotypes' own annotations
function gainedByAnnotation(
  haplotypes: readonly string[],
  genes: readonly GeneModel[],
  byHaplotype: HaplotypeGenes['byHaplotype'],
  region: Span,
): Gained[] {
  const { counts } = referenceCounts(genes, region)
  const own = haplotypes.flatMap(name => byHaplotype.get(name) ?? [])
  const names = new Set([
    ...counts.keys(),
    ...own.flatMap(({ differences }) => [...differences.keys()]),
  ])
  return [...names].map(name => {
    const gained = own.map(({ differences }) => differences.get(name) ?? 0)
    return {
      name,
      usual: counts.get(name) ?? 0,
      gained,
      elsewhere: own.filter(
        (g, i) =>
          gained[i]! < 0 && !g.counts.has(name) && g.elsewhere.has(name),
      ).length,
    }
  })
}

// By what their variants, which are the same ones, take out and put in of the
// reference. A gene they may have again in sequence nothing says the genes of is
// not known to be lost
function gainedByPosition(
  variants: readonly Variant[],
  genes: readonly GeneModel[],
): Gained[] {
  const taken = variants.flatMap(v => v.deletedSpans)
  return genes.map(gene => {
    const left = 1 - shareIn(gene, taken)
    const put = variants.filter(
      v => shareIn(gene, v.copiedFrom) >= WHOLLY,
    ).length
    const unsaid = variants.filter(adds).length > put
    const kept = left >= WHOLLY ? 1 : left <= HARDLY ? 0 : undefined
    return {
      name: gene.name,
      usual: 1,
      gained:
        kept === undefined || (unsaid && kept + put === 0)
          ? []
          : [kept + put - 1],
      elsewhere: 0,
    }
  })
}

// `gained` in words: `no A or B`, `extra C`, `2 extra D`, `has E in 3 of 9`
function gainedWords(genes: readonly Gained[]) {
  const said = (
    word: string,
    test: (n: number, g: Gained) => boolean,
    join?: string,
  ) => {
    const found = genes.flatMap(g => {
      const n = g.gained.filter(gained => test(gained, g)).length
      return n > HARDLY * g.gained.length
        ? [{ name: g.name, haplotypes: n, outOf: g.gained.length, g }]
        : []
    })
    const some = found.filter(g => !isAll(g))
    // how many more, where all have as many more
    const byNumber = groupBy(found.filter(isAll), ({ g: { gained } }) =>
      gained.every(n => n === gained[0]) ? Math.max(1, gained[0]!) : 1,
    )
    const words = [
      ...[...byNumber].map(
        ([n, all]) =>
          `${n > 1 ? `${n} ` : ''}${word} ${listed(
            all.map(g => g.name),
            join,
          )}`,
      ),
      ...(some.length > 0 ? [`${word} ${listedOf(some)}`] : []),
    ]
    return { words, found }
  }
  const lost = said('no', (n, g) => n < 0 && n === -g.usual, 'or')
  const elsewhere = lost.found
    .map(({ name, haplotypes, g }) => ({
      name,
      haplotypes: g.elsewhere,
      outOf: haplotypes,
    }))
    .filter(isOften)
  const [only] = elsewhere
  return [
    ...(only
      ? [
          `${lost.words.join(', ')} here, but ${
            elsewhere.length > 1
              ? `elsewhere ${listedOf(elsewhere)}`
              : `${haveOf(only)} ${lost.found.length > 1 ? only.name : 'it'} elsewhere`
          }`,
        ]
      : lost.words),
    ...said('fewer', (n, g) => n < 0 && n > -g.usual).words,
    ...said('extra', (n, g) => n > 0 && g.usual > 0).words,
    ...said('has', (n, g) => n > 0 && g.usual === 0).words,
  ]
}

// The genes the new sequence of a row of haplotypes holds part of, by their own
// annotations
export function partlyInserted(
  haplotypes: readonly string[],
  byHaplotype: HaplotypeGenes['byHaplotype'] | undefined,
) {
  const own = haplotypes.flatMap(name => byHaplotype?.get(name) ?? [])
  const partial = [...new Set(own.flatMap(g => [...g.partlyInserted]))]
    .map(name => ({
      name,
      haplotypes: own.filter(g => g.partlyInserted.has(name)).length,
      outOf: own.length,
    }))
    .filter(isOften)
  return partial.length > 0 ? insertedText({ whole: [], partial }) : ''
}

/** A row of haplotypes with the same variants, and what is known of its genes */
export interface Row {
  haplotypes: readonly string[]
  variants: readonly Variant[]
  region: Span
  byHaplotype?: HaplotypeGenes['byHaplotype'] | undefined
}

// What the haplotypes of a row have of the genes, by their own annotations
// where any has one: those of the reference they have none of, those they have
// again, and those the reference lacks
export function genesTogether(
  { haplotypes, variants, region, byHaplotype }: Row,
  genes: readonly GeneModel[],
) {
  const isAnnotated = haplotypes.some(name => byHaplotype?.has(name))
  if (variants.length === 0) {
    return ''
  }
  const gained =
    byHaplotype && isAnnotated
      ? gainedByAnnotation(haplotypes, genes, byHaplotype, region)
      : gainedByPosition(variants, genes)
  // a deletion that joins two genes leaves one, which goes by either's name,
  // where nothing put in, here or past the region, can be the other
  const joins = variants.some(adds)
    ? []
    : variants.flatMap(v => {
        const found =
          v.kind === 'deletion' ? genesMet(v, genes).joined : undefined
        return found ? [found] : []
      })
  const [joined] = joins
  const isLost = ({ name, gained: n }: Gained) =>
    joined?.some(gene => gene === name) &&
    n.length > 0 &&
    n.every(more => more < 0)
  const said =
    joined !== undefined &&
    joins.length === 1 &&
    (!isAnnotated || gained.filter(isLost).length === 1)
      ? joined.join(' joined to ')
      : undefined
  const isInside = variants.every(v => isWithin(v, region))
  const others = gainedWords(said ? gained.filter(g => !isLost(g)) : gained)
  return [
    ...(said
      ? [others.length === 0 && isInside ? `${FEWER}${said}` : said]
      : []),
    ...others,
  ].join(', ')
}
