import { hasGeneSymbol } from '../genes/geneNames'
import { groupBy, pushAll } from '../util/groups'
import {
  HARDLY,
  WHOLLY,
  codingBp,
  codingShareIn,
  genesOn,
  isWhollyIn,
  isWithin,
  overlapBp,
  referenceCounts,
  shareIn,
} from './geneSpans'
import { adds } from './structures'

import type { GeneModel } from '../genes/genePins'
import type {
  ContigSpan,
  HaplotypeStructures,
  RegionSpan,
  Variant,
} from './structures'
import type { Span } from './walkChanges'

/**
 * How many haplotypes have a gene, out of how many: of those with a variant,
 * the ones with an annotation
 *
 * @category Figures
 */
export interface GeneCount {
  name: string
  haplotypes: number
  outOf: number
}

/**
 * What annotations say of the sequence a variant puts in: the genes wholly in
 * it, and those with an exon in it that run on past it, each the most carried
 * first. One that runs on may be the gene the sequence interrupts or another
 * copy: C4's 32.7 kb insertion is a whole repeat unit, and lies inside C4A
 *
 * @category Figures
 */
export interface InsertedGenes {
  whole: GeneCount[]
  partial: GeneCount[]
}

/**
 * The genes one haplotype's own annotation has, by name
 *
 * @category Figures
 */
export interface OwnGenes {
  // how many of each lie wholly in the region
  counts: ReadonlyMap<string, number>
  // how many of those have under nine tenths of the coding sequence the
  // reference's has
  shortened: ReadonlyMap<string, number>
  // how many more of each it has in the region than the reference, below 0 for
  // fewer, where its walk bears that out. It is not always `counts` less the
  // reference's: an annotation has holes, and gives one near copy the name of
  // another
  differences: ReadonlyMap<string, number>
  // those with an exon in sequence its variants put in that run on past it: C4's
  // insertions go in inside a C4 gene, and hold the end of one copy and the
  // start of the next, which the annotations do not always have both of
  partlyInserted: ReadonlySet<string>
  // those it has a whole copy of that is not wholly in the region
  elsewhere: ReadonlySet<string>
}

/**
 * What the haplotypes' own annotations say of a region
 *
 * @category Figures
 */
export interface HaplotypeGenes {
  // for each variant, undefined for one that puts no sequence in or whose
  // carriers have no annotation
  insertedGenes: (InsertedGenes | undefined)[]
  // for each haplotype with an annotation
  byHaplotype: ReadonlyMap<string, OwnGenes>
}

// The share of an exon in a stretch for the exon to be in it, and of the shorter
// of two genes in the other for one to be where the other is
const MOSTLY = 1 / 2

const hasExonIn = (g: GeneModel, stretch: Span) =>
  g.exons.some(e => shareIn(e, [stretch]) >= MOSTLY)

const tally = (names: readonly string[]) =>
  new Map(
    [...groupBy(names, name => name)].map(([name, all]) => [name, all.length]),
  )

type Place = Span & Pick<GeneModel, 'strand'>

interface OwnChange {
  variant: Variant
  stretch: ContigSpan
}

// The reference's stretches one haplotype has unchanged but for differences
// under the threshold, and those it has turned round, each with where along its
// contig, as read with the reference, each end of it is
function keptBy(
  { referenceSpan, reversed, ...own }: RegionSpan,
  changes: readonly OwnChange[],
) {
  const facing = ({ start, end }: Span) =>
    reversed ? { start: -end, end: -start } : { start, end }
  const whole = facing(own)
  const kept: { ref: Span; from: number; to: number }[] = []
  let at = { ref: referenceSpan.start, own: whole.start }
  for (const { variant, stretch } of changes.toSorted(
    (a, b) => a.variant.start - b.variant.start,
  )) {
    const { start, end } = variant
    const there = facing(stretch)
    // not one that all of the region lies in, which the rest is read along
    if (
      variant.kind !== 'inversion' ||
      stretch.end - stretch.start < own.end - own.start
    ) {
      kept.push({
        ref: { start: at.ref, end: start },
        from: at.own,
        to: there.start,
      })
      if (variant.kind === 'inversion') {
        kept.push({ ref: { start, end }, from: there.end, to: there.start })
      }
      at = { ref: end, own: there.end }
    }
  }
  kept.push({
    ref: { start: at.ref, end: referenceSpan.end },
    from: at.own,
    to: whole.end,
  })
  // where along its own contig it has a gene of the reference, and on which
  // strand, or undefined where it does not have nearly all of it in one
  return (gene: GeneModel): Place | undefined => {
    const held = kept.find(({ ref }) => isWhollyIn(gene, ref))
    if (!held) {
      return undefined
    }
    const { ref, from, to } = held
    const [a, b] = [gene.start, gene.end].map(
      bp => from + ((bp - ref.start) * (to - from)) / (ref.end - ref.start),
    )
    return {
      ...facing({ start: Math.min(a!, b!), end: Math.max(a!, b!) }),
      strand: gene.strand * (reversed === to < from ? 1 : -1),
    }
  }
}

// Whether the variants of a haplotype take out a gene's coding sequence, which
// alone can leave it without the gene. One with no TNKS annotated that differs
// from the reference in its introns has a hole in its annotation, as does one
// with no MUC19 whose repeat exon is longer, and one with no DDT where an
// inversion ends inside it that leaves DDT annotated in most
const takes = (variants: readonly Variant[], gene: GeneModel) =>
  codingShareIn(
    gene,
    variants.flatMap(v => v.deletedSpans),
  ) > HARDLY

// What each of the reference's genes is called where the haplotype's own walk
// has it, since near copies go by each other's names, and those it has with
// nothing annotated there, which the annotation has missed. A gene over it on
// the other strand is another gene: DDTL ends inside DDT, whose own annotation
// 200 haplotypes lack
function namesThere(
  genes: readonly GeneModel[],
  here: readonly GeneModel[],
  placeOf: (gene: GeneModel) => Place | undefined,
) {
  const namedAs = new Map<string, Set<string>>()
  const missed: GeneModel[] = []
  for (const gene of genes) {
    const place = placeOf(gene)
    const there = place
      ? here.filter(
          g =>
            g.strand * place.strand >= 0 &&
            overlapBp(g, place) >=
              MOSTLY * Math.min(g.end - g.start, place.end - place.start),
        )
      : []
    if (place && there.length === 0) {
      missed.push(gene)
    }
    namedAs.set(
      gene.name,
      new Set([...(namedAs.get(gene.name) ?? []), ...there.map(g => g.name)]),
    )
  }
  // with its own name and theirs in turn: three near copies can each have the
  // name of the next
  const namesFrom = (name: string): ReadonlySet<string> => {
    const names = new Set([name])
    // a Set's iterator goes on to what is added as it goes
    for (const known of names) {
      for (const other of namedAs.get(known) ?? []) {
        names.add(other)
      }
    }
    return names
  }
  return { namesFrom, missed }
}

// How many more or fewer of each gene a haplotype has than the reference, by
// its annotation, as far as its walk allows. A gene is gone only where a variant
// takes it, or where its place goes by the name of a near copy that one takes:
// GSTT2 where the haplotype's GSTT2B is. It is there again only where
// new sequence has an exon of it, or of the near copy whose place goes by its
// name. And neither is more than what those that share its name have more or
// fewer of together: one PRAMEF27 called PRAMEF9 is no gain, and one AMY1C
// called AMY1A no loss. Where a variant runs on past the region what it has
// again may be from there, so only what it lacks is said. One its walk goes
// through that nothing is annotated at is there all the same: 38 haplotypes have
// a CYP2D6 annotated in new sequence and none at its own place, which is two
function differencesOf(
  genes: readonly GeneModel[],
  region: Span,
  variants: readonly Variant[],
  counts: ReadonlyMap<string, number>,
  inNew: readonly string[],
  { namesFrom, missed }: ReturnType<typeof namesThere>,
) {
  const reference = referenceCounts(genes, region)
  const gone = genes.filter(g => takes(variants, g))
  const taken = new Set(gone.map(g => g.name))
  const unsaid = tally(
    missed
      .filter(g => !gone.includes(g) && isWhollyIn(g, region))
      .map(g => g.name),
  )
  const isInside = variants.every(v => isWithin(v, region))
  const again = new Set(inNew.flatMap(name => [...namesFrom(name)]))
  const more = (name: string) =>
    reference.across.has(name)
      ? 0
      : (counts.get(name) ?? 0) +
        (unsaid.get(name) ?? 0) -
        (reference.counts.get(name) ?? 0)
  const shared = [...reference.counts.keys()].map(namesFrom)
  const moreTogether = (name: string) =>
    [
      ...new Set([
        name,
        ...shared.filter(names => names.has(name)).flatMap(names => [...names]),
      ]),
    ].reduce((sum, other) => sum + more(other), 0)
  const differenceOf = (name: string) => {
    const n = more(name)
    return n < 0 && [...namesFrom(name)].some(other => taken.has(other))
      ? Math.min(0, Math.max(n, moreTogether(name)))
      : n > 0 && isInside && again.has(name)
        ? Math.max(0, Math.min(n, moreTogether(name)))
        : 0
  }
  return new Map(
    [...new Set([...reference.counts.keys(), ...counts.keys()])]
      .map(name => [name, differenceOf(name)] as const)
      .filter(([, n]) => n !== 0),
  )
}

/**
 * The genes the haplotypes of `structures` have in the region, and in the
 * sequence each variant puts in, by their own annotations. `genes` are the
 * reference's, and `genesOf` gives a haplotype's, by `sample#haplotype`, on its
 * own contigs, over its stretch in `structures.regionSpans` and well past it:
 * one it has beside the region is said to be elsewhere, not gone, as DHRS4L2 is
 * in 445 of 453 haplotypes with none where GRCh38 has it. An annotation can name one
 * of two near copies as the other: haplotypes that lack the stretch GSTT2B is on
 * in GRCh38 have GSTT2B annotated where they have GSTT2
 *
 * @category Figures
 */
export function haplotypeGenes(
  structures: HaplotypeStructures,
  genes: readonly GeneModel[],
  genesOf: (haplotype: string) => readonly GeneModel[] | undefined,
): HaplotypeGenes {
  const { variants, regionSpans, refName } = structures
  const known = genesOn(genes, refName)
  const lengths = new Map<string, number>()
  for (const gene of known) {
    const { name } = gene
    lengths.set(name, Math.min(codingBp(gene), lengths.get(name) ?? Infinity))
  }
  const isShort = (g: GeneModel) =>
    codingBp(g) < WHOLLY * (lengths.get(g.name) ?? 0)
  const changesOf = groupBy(
    variants.flatMap(variant =>
      variant.contigSpans.map((stretch): OwnChange => ({ variant, stretch })),
    ),
    ({ stretch }) => stretch.haplotype,
  )
  // those with any of them in the haplotype's stretch, which alone can be in
  // its new sequence
  const near = new Map<string, GeneModel[]>()
  const byHaplotype = new Map<string, OwnGenes>()
  for (const span of regionSpans) {
    const { haplotype, contig } = span
    const named = genesOf(haplotype)?.filter(g => hasGeneSymbol(g.name))
    if (named) {
      const here = genesOn(named, contig).filter(g => overlapBp(g, span) > 0)
      near.set(haplotype, here)
      const inside = new Set(here.filter(g => isWhollyIn(g, span)))
      const counts = tally([...inside].map(g => g.name))
      const changes = changesOf.get(haplotype) ?? []
      const put = changes.flatMap(({ variant, stretch }) =>
        adds(variant) ? [stretch] : [],
      )
      const inNew = here.filter(g => put.some(p => hasExonIn(g, p)))
      byHaplotype.set(haplotype, {
        counts,
        partlyInserted: new Set(
          inNew.filter(g => !put.some(p => isWhollyIn(g, p))).map(g => g.name),
        ),
        shortened: tally([...inside].filter(isShort).map(g => g.name)),
        differences: differencesOf(
          known,
          structures,
          changes.map(({ variant }) => variant),
          counts,
          inNew.map(g => g.name),
          namesThere(known, here, keptBy(span, changes)),
        ),
        elsewhere: new Set(
          named.filter(g => !inside.has(g) && !isShort(g)).map(g => g.name),
        ),
      })
    }
  }
  return {
    byHaplotype,
    insertedGenes: variants.map(variant => {
      const whole: string[] = []
      const partial: string[] = []
      const annotated = adds(variant)
        ? variant.contigSpans.filter(({ haplotype }) => near.has(haplotype))
        : []
      for (const stretch of annotated) {
        const here = near.get(stretch.haplotype)!
        const inside = new Set(
          here.filter(g => isWhollyIn(g, stretch)).map(g => g.name),
        )
        pushAll(whole, inside)
        pushAll(
          partial,
          new Set(
            here
              .filter(g => !inside.has(g.name) && hasExonIn(g, stretch))
              .map(g => g.name),
          ),
        )
      }
      const counted = (names: readonly string[]) =>
        [...tally(names)]
          .map(([name, haplotypes]) => ({
            name,
            haplotypes,
            outOf: annotated.length,
          }))
          .sort((a, b) => b.haplotypes - a.haplotypes)
      return annotated.length === 0
        ? undefined
        : { whole: counted(whole), partial: counted(partial) }
    }),
  }
}
