import { hasGeneSymbol } from '../genes/geneNames'
import { groupBy } from '../util/groups'
import {
  HARDLY,
  WHOLLY,
  codingBp,
  codingShareIn,
  eachOnce,
  exonsOf,
  genesOn,
  isWhollyIn,
  isWithin,
  overlapBp,
  shareIn,
  sizeOf,
} from './geneSpans'
import { missedGenes, passesOf } from './missedGenes'
import { adds } from './structures'

import type { GeneModel } from '../genes/genePins'
import type {
  ContigSpan,
  HaplotypeStructures,
  KeptSpan,
  RegionSpan,
  StructureVariant,
} from './structures'
import type { Span } from './walkChanges'

/**
 * How many haplotypes have a gene in the sequence a variant puts in, out of how
 * many: of those with the variant, the ones with an annotation
 *
 * @category Figures
 */
export interface InsertedCount {
  // the gene, or all those of its group where fewer than nine in ten of them go
  // by the same names there
  names: string[]
  haplotypes: number
  outOf: number
}

/**
 * And how many each of those that have it has
 *
 * @category Figures
 */
export interface InsertedCopies extends InsertedCount {
  copies: number[]
}

/**
 * What annotations say of the sequence a variant puts in: the genes wholly in
 * it, and those with an exon in it that run on past it or have under half of
 * their coding sequence, each the most carried first. One that runs on may be
 * the gene the sequence interrupts or another copy: C4's 32.7 kb insertion is a
 * whole repeat unit, and lies inside C4A
 *
 * @category Figures
 */
export interface InsertedGenes {
  whole: InsertedCopies[]
  partial: InsertedCount[]
}

/**
 * Genes counted together, since annotations give one the name of another: a
 * haplotype without the stretch GSTT2B is on can have GSTT2B annotated where it
 * has GSTT2. Most genes are one of these alone
 *
 * @category Figures
 */
export interface GeneGroup {
  // those the reference has in the region first
  names: string[]
  // how many the reference has in the region
  referenceCopies: number
}

/**
 * What one haplotype has of a group in the region
 *
 * @category Figures
 */
export interface GroupCopies {
  // how many of its genes, undefined where the haplotype's walk and its
  // annotation do not settle that
  copies: number | undefined
  // the genes it has fewer or more of than the reference, where every other of
  // the group has its own name there: empty where it cannot be told which
  changed: string[]
}

/**
 * The genes one haplotype has
 *
 * @category Figures
 */
export interface OwnGenes {
  // for each of the groups
  groups: GroupCopies[]
  // by its annotation alone: how many of each lie wholly in the region
  counts: ReadonlyMap<string, number>
  // how many of those have under nine tenths of the coding sequence the
  // reference's has
  truncatedCounts: ReadonlyMap<string, number>
  // those with an exon in sequence its variants put in that run on past it, or
  // are a piece of one: C4's insertions go in inside a C4 gene, and hold the end
  // of one copy and the start of the next, which the annotations do not always
  // have both of
  insertedPartial: ReadonlySet<string>
  // those it has a whole copy of that is not wholly in the region
  outsideRegion: ReadonlySet<string>
}

/**
 * What the haplotypes' own annotations say of a region
 *
 * @category Figures
 */
export interface HaplotypeGenes {
  groups: GeneGroup[]
  // for each haplotype with an annotation
  byHaplotype: ReadonlyMap<string, OwnGenes>
  // for each variant, undefined for one that puts no sequence in or whose
  // carriers have no annotation
  insertedGenes: (InsertedGenes | undefined)[]
}

// The share of an exon in a stretch for the exon to be in it, of a gene in
// another for one to be where the other is, and of its coding sequence a
// haplotype has from which the gene is not gone from it
const MOSTLY = 1 / 2

const hasExonIn = (g: GeneModel, stretch: Span) =>
  exonsOf(g).some(e => shareIn(e, [stretch]) >= MOSTLY)

const tally = (names: readonly string[]) =>
  new Map(
    [...groupBy(names, name => name)].map(([name, all]) => [name, all.length]),
  )

// Where on a haplotype's contig the parts of a gene of the reference that it
// has are, from the first to the last of those beside the longest and facing as
// it does, and on which strand. An inversion that ends in the gene leaves the
// rest of it past other genes, which are not where it is
function placeOf(gene: GeneModel, kept: readonly KeptSpan[]) {
  const parts = kept.filter(k => overlapBp(gene, k) > 0)
  const main = parts.reduce<KeptSpan | undefined>(
    (most, k) =>
      most && overlapBp(gene, most) >= overlapBp(gene, k) ? most : k,
    undefined,
  )
  const along = (k: KeptSpan) => {
    const before = Math.max(0, gene.start - k.start)
    const after = Math.max(0, k.end - gene.end)
    return k.reversed
      ? { start: k.contigStart + after, end: k.contigEnd - before }
      : { start: k.contigStart + before, end: k.contigEnd - after }
  }
  const longest = main && along(main)
  const beside = parts.filter(
    k =>
      longest &&
      k.reversed === main.reversed &&
      -overlapBp(along(k), longest) < sizeOf(gene),
  )
  const spans = beside.map(along)
  return (
    main && {
      start: spans.reduce((least, p) => Math.min(least, p.start), Infinity),
      end: spans.reduce((most, p) => Math.max(most, p.end), -Infinity),
      strand: gene.strand * (main.reversed ? -1 : 1),
      share: codingShareIn(gene, parts),
      shareThere: codingShareIn(gene, beside),
    }
  )
}

// What one haplotype has of each of the reference's genes: how much of what it
// codes, and what is annotated where it lies, on its strand. A gene over it on
// the other strand is another gene: DDTL ends inside DDT, whose own annotation
// 200 haplotypes lack
function readGenes(
  genes: readonly GeneModel[],
  here: readonly GeneModel[],
  kept: readonly KeptSpan[],
) {
  return genes.map(gene => {
    const place = placeOf(gene, kept)
    const isOn = (g: GeneModel) => g.strand * (place?.strand ?? 0) >= 0
    const over = place
      ? here.filter(
          g =>
            isOn(g) &&
            overlapBp(g, place) >= MOSTLY * Math.min(sizeOf(g), sizeOf(place)),
        )
      : []
    return {
      gene,
      // of what it codes, how much is anywhere and how much at its place
      share: place?.share ?? 0,
      shareThere: place?.shareThere ?? 0,
      over,
      // those there instead of one of its own name, about as long: one that lies
      // in an intron of it is another gene
      others: over.some(g => g.name === gene.name)
        ? []
        : over.filter(
            g =>
              overlapBp(g, place!) >=
              MOSTLY * Math.max(sizeOf(g), sizeOf(place!)),
          ),
    }
  })
}

type Reading = ReturnType<typeof readGenes>

// The share of the haplotypes with a gene up to which a name it goes by in them
// is a slip, unless the gene of that name codes for as many bases: DEFA4 is
// where DEFA1 should be in one haplotype, and codes for 294 to its 285
const RARELY = 1 / 100

// The names that are counted together, each with any it goes by. `coding` is how
// many bases the reference's gene of a name codes
function linked(
  names: Iterable<string>,
  readings: readonly Reading[],
  coding: ReadonlyMap<string, number>,
) {
  const setOf = new Map<string, Set<string>>()
  const own = (name: string) => {
    const group = setOf.get(name) ?? new Set([name])
    setOf.set(name, group)
    return group
  }
  for (const name of names) {
    own(name)
  }
  const annotated = readings.flat().filter(({ over }) => over.length > 0)
  for (const [{ name }, all] of groupBy(annotated, g => g.gene)) {
    const called = tally(
      all.flatMap(({ others }) => [...new Set(others.map(g => g.name))]),
    )
    for (const [other, haplotypes] of called) {
      if (
        haplotypes > RARELY * all.length ||
        coding.get(name) === coding.get(other)
      ) {
        const [a, b] = [own(name), own(other)]
        if (a !== b) {
          for (const joined of b) {
            a.add(joined)
            setOf.set(joined, a)
          }
        }
      }
    }
  }
  return [...new Set(setOf.values())]
}

interface Put extends Span {
  variant: StructureVariant
  stretch: ContigSpan
}

interface Own {
  span: RegionSpan
  // the genes annotated in any of its stretch
  here: GeneModel[]
  // those of them that are a piece of a gene, with less than half of what it
  // codes: 69 haplotypes at HLA-DRB5 have one exon of six by that name, beside a
  // whole HLA-DRB4
  pieces: ReadonlySet<GeneModel>
  // the sequence its variants put in
  put: Put[]
  // those of `here` with under nine tenths of the coding sequence the
  // reference's has
  short: ReadonlySet<GeneModel>
  // the genes others have annotated on nodes it goes through too, too few of them
  // to say that it has them or that it does not
  doubted: ReadonlySet<string>
  // whether all of its variants end inside the region
  isInside: boolean
  reading: Reading
}

interface Group extends GeneGroup {
  // those of the reference in the region
  usual: GeneModel[]
  // the bp from one of them to the next, where they are a repeat: how much
  // longer or shorter a copy more or fewer leaves a haplotype
  unit: number | undefined
  // whether each of them faces against the one before it. Another gene can be
  // gone from between those, as AMY2A is with 28 kb where there are two AMY1, so
  // that the length is not needed where the annotation has no hole
  isMirrored: boolean
  // whether the reference has more than one or some haplotype has one in new
  // sequence, so that new sequence nothing is annotated in may hold one
  isRepeated: boolean
  // how many each variant puts in: as many as more than a tenth of its carriers
  // have annotated in it, where the others' annotations have holes
  inVariant: ReadonlyMap<StructureVariant, number>
  // the variants with none in what they put in, by the annotations of enough of
  // their carriers and since it is not where the reference has one. All of them
  // can miss it: 8.6 kb more at OR51A2 is another in 18 of 22, annotated in none
  without: ReadonlySet<StructureVariant>
  // the variants with a gene that runs on out of what they put in, by how many
  // nearly all of enough of their carriers have an exon of there. The rest of a
  // copy is as likely to be missed in one as in another, so that what nearly all
  // agree on is what is there: 207 of the 214 with 54 kb more at GSTT4 have one,
  // and what is left over is the pseudogene GSTTP2
  agreed: ReadonlyMap<StructureVariant, number>
  // where on the reference one of them is, or some haplotype has one put in
  places: Span[]
}

// How many haplotypes have to have a stretch, and a tenth or fewer of them a gene
// annotated in it, for none to be there. One alone can miss it, as 104 of 264 do
// the BOLA2 that they have more of
const ENOUGH = 10

// A haplotype with a variant that puts sequence in, and where
interface Carrier extends Own {
  stretch: ContigSpan
}

// The genes of a group a carrier has wholly in what it has put in. One annotated
// with less than half of what it codes is another where the length says so, as in
// a row: 43 of 129 with 94 kb more at AMY1, two repeats, have 315 of the 1536
// bases of the second
function wholeIn(
  { names, unit }: Group,
  { here, pieces, stretch }: Carrier,
): GeneModel[] {
  const all = eachOnce(
    here.filter(g => names.includes(g.name) && isWhollyIn(g, stretch)),
  )
  return unit !== undefined &&
    Math.abs(sizeOf(stretch) - all.length * unit) < unit / 2
    ? all
    : all.filter(g => !pieces.has(g))
}

// And those that run on out of it, or are only a piece
function partlyIn(group: Group, carrier: Carrier): GeneModel[] {
  const whole = new Set(wholeIn(group, carrier).map(g => g.name))
  return eachOnce(
    carrier.here.filter(
      g =>
        group.names.includes(g.name) &&
        !whole.has(g.name) &&
        hasExonIn(g, carrier.stretch),
    ),
  )
}

// How many of a variant's carriers have each gene in what it puts in: by name
// where nearly all go by the same ones, and else by group, since annotations give
// near copies each other's names
function insertedCounts(
  groups: readonly Group[],
  carriers: readonly Carrier[],
  genesIn: (group: Group, carrier: Carrier) => GeneModel[],
): InsertedCopies[] {
  return groups
    .flatMap(group => {
      const having = carriers
        .map(carrier => genesIn(group, carrier).map(g => g.name))
        .filter(names => names.length > 0)
      const called = groupBy(having, names => names.toSorted().join())
      const isNamed = [...called.values()].some(
        alike => alike.length >= WHOLLY * having.length,
      )
      return (
        isNamed ? group.names.map(name => [name]) : [group.names]
      ).flatMap(names => {
        const copies = having
          .map(theirs => theirs.filter(name => names.includes(name)).length)
          .filter(n => n > 0)
        return copies.length > 0
          ? [
              {
                names,
                haplotypes: copies.length,
                outOf: carriers.length,
                copies,
              },
            ]
          : []
      })
    })
    .sort((a, b) => b.haplotypes - a.haplotypes)
}

// How many genes of these names have an exon in a stretch
const countIn = (
  names: ReadonlySet<string>,
  here: readonly GeneModel[],
  stretch: Span,
) =>
  eachOnce(here.filter(g => names.has(g.name) && hasExonIn(g, stretch))).length

// The bp from one gene of a repeat to the next, of those that face the same way,
// or where each faces against the one before it, half of that to the next but
// one, as AMY1 is every 47 kb
function unitOf(genes: readonly GeneModel[]) {
  const apart = (by: number) =>
    genes
      .slice(by)
      .flatMap((g, k) =>
        g.strand === genes[k]!.strand ? [(g.start - genes[k]!.start) / by] : [],
      )
      .sort((a, b) => a - b)
  const next = apart(1)
  const isMirrored = next.length === 0
  const steps = isMirrored ? apart(2) : next
  return { unit: steps[Math.floor(steps.length / 2)], isMirrored }
}

function groupOf(
  names: ReadonlySet<string>,
  usual: readonly GeneModel[],
  owns: readonly Own[],
  region: Span,
): Group {
  const known = [...new Set(usual.map(g => g.name))]
  const theirs = eachOnce(usual.filter(g => names.has(g.name)))
  const counted = [
    ...groupBy(
      owns.flatMap(({ here, put }) =>
        put.map(p => ({ variant: p.variant, count: countIn(names, here, p) })),
      ),
      ({ variant }) => variant,
    ),
  ].map(([variant, all]) => {
    const counts = all.map(({ count }) => count).sort((a, b) => b - a)
    return {
      variant,
      carriers: counts.length,
      any: counts[0]!,
      most: counts[Math.floor(HARDLY * counts.length)]!,
      least: counts[Math.ceil((1 - HARDLY) * counts.length) - 1]!,
    }
  })
  return {
    names: [
      ...known.filter(name => names.has(name)),
      ...[...names].filter(name => !known.includes(name)).sort(),
    ],
    referenceCopies: theirs.filter(g => isWhollyIn(g, region)).length,
    usual: theirs,
    ...unitOf(theirs),
    isRepeated:
      theirs.length > 1 ||
      owns.some(({ here, put }) => put.some(p => countIn(names, here, p) > 0)),
    inVariant: new Map(counted.map(({ variant, most }) => [variant, most])),
    without: new Set(
      counted
        .filter(
          ({ variant, carriers, most }) =>
            most === 0 &&
            carriers >= ENOUGH &&
            !theirs.some(g => codingShareIn(g, variant.copiedFrom) >= MOSTLY),
        )
        .map(({ variant }) => variant),
    ),
    agreed: new Map(
      counted
        .filter(
          ({ carriers, most, least }) =>
            carriers >= ENOUGH && most > 0 && most === least,
        )
        .map(({ variant, most }) => [variant, most]),
    ),
    places: [
      ...theirs,
      ...counted.filter(({ any }) => any > 0).map(({ variant }) => variant),
    ],
  }
}

// How many genes of a group a haplotype has in the region. One is there where
// it is annotated, and where the walk has all it codes and nothing is
// annotated, since an annotation has holes. So the haplotype has fewer than the
// reference only as far as its walk lacks most of what they code, and more only
// where one has an exon in sequence it has put in. What is put in can have holes
// as well, one copy annotated of the two it holds, so where it may hold one the
// number stands only if the haplotype's length is what that many copies make it.
// It may where nothing is annotated in it, and where others with the variant
// have more in it, that missedGenes did not find on the haplotype's own nodes
function copiesOf(
  {
    names,
    usual,
    referenceCopies,
    unit,
    isMirrored,
    isRepeated,
    inVariant,
    without,
    agreed,
    places,
  }: Group,
  { span, here, pieces, short, put, doubted, isInside, reading }: Own,
  region: Span,
): GroupCopies {
  const unknown = { copies: undefined, changed: [] }
  const has = reading.filter(
    ({ gene }) => usual.includes(gene) && isWhollyIn(gene, region),
  )
  // one that runs on past the region can end up all in it in a haplotype
  const isCut = has.length < usual.length
  const known = new Set(names)
  // one in the place of a gene of another group is that gene, by a slip
  const slips = new Set(
    reading.flatMap(({ gene, others }) => (known.has(gene.name) ? [] : others)),
  )
  // a piece is not counted: the walk says what else is at a gene's place, and
  // nothing what else is in sequence put in, which it leaves unread. There the
  // length tells in a repeat. 94 haplotypes have 17 of the 1281 bases PSG9 codes
  // annotated beside it, and a deletion that joins it to PSG4
  const isCopy = (g: GeneModel) =>
    !pieces.has(g) || (unit !== undefined && put.some(p => hasExonIn(g, p)))
  // nor is what is left of a gene the walk lacks most of: 200 have 222 of the 405
  // bases DDTL codes, where a deletion takes the rest
  const remnants = new Set(
    has.flatMap(({ share, over }) =>
      share < MOSTLY ? over.filter(g => short.has(g)) : [],
    ),
  )
  const theirs = eachOnce(
    here.filter(
      g => known.has(g.name) && !slips.has(g) && !remnants.has(g) && isCopy(g),
    ),
  )
  const inNew = theirs.filter(g => put.some(p => hasExonIn(g, p)))
  const least = [...usual, ...theirs].reduce(
    (bp, g) => Math.min(bp, sizeOf(g)),
    Infinity,
  )
  const lost = has.filter(({ share }) => share < MOSTLY).length
  // a stretch with a gene in it that is there again goes in no further from the
  // gene than it is long. So do all but 182 of the 44,690 genes annotated in new
  // sequence, and all but 31 from where that or another haplotype's is: 1.4 kb
  // put in 90 kb from HBA2 says nothing of it. One the haplotype lacks may be
  // anywhere
  const isNear = (p: Put) =>
    places.some(place => -overlapBp(place, p.variant) <= sizeOf(p))
  const isUnread = put.some(
    p =>
      countIn(known, theirs, p) < inVariant.get(p.variant)! ||
      (sizeOf(p) >= least &&
        (lost > 0 || isNear(p)) &&
        !here.some(g => hasExonIn(g, p)) &&
        // in a repeat the length tells
        (unit !== undefined || !without.has(p.variant))),
  )
  // a gene in parts far from each other, as PCDHB8 is where 5.2 kb goes in inside
  // it, is no gene its annotation misses, unless the length can tell
  const own =
    theirs.filter(g => isWhollyIn(g, span)).length +
    has.filter(
      g =>
        (unit === undefined ? g.shareThere : g.share) >= WHOLLY &&
        !g.over.some(isCopy),
    ).length
  const more = own - referenceCopies
  const change =
    lost === 0 && (more <= 0 || inNew.length === 0)
      ? 0
      : more > 0
        ? inNew.length > 0 && isInside && !isCut
          ? more
          : undefined
        : more === 0
          ? inNew.length > 0
            ? 0
            : undefined
          : Math.max(more, -lost)
  if (change === undefined) {
    return unknown
  }
  const net = sizeOf(span) - sizeOf(span.referenceSpan)
  // where a gene runs on out of what is put in, that may hold the rest of another,
  // unless it is too short to, or lies inside the gene
  const run = put.filter(
    p =>
      sizeOf(p) >= WHOLLY * least &&
      inNew.some(
        g =>
          hasExonIn(g, p) &&
          !put.some(other => isWhollyIn(g, other)) &&
          !(g.start <= p.start && p.end <= g.end),
      ),
  )
  const agrees = (p: Put) => agreed.get(p.variant) === countIn(known, theirs, p)
  const isPartly = run.some(p => !agrees(p))
  // one of a few that have it otherwise than nearly all with the same variant
  const isOdd = run.some(p => agreed.has(p.variant) && !agrees(p))
  // the walk goes through a whole gene of the reference again, or twice through one
  // put in, and no annotation has it there
  const isAgain = put.some(p => {
    const n = countIn(known, theirs, p)
    return (
      n <
        usual.filter(g => codingShareIn(g, p.variant.copiedFrom) >= WHOLLY)
          .length ||
      theirs.some(g => isWhollyIn(g, p) && n < passesOf(g, p.stretch))
    )
  })
  const isRead =
    !isAgain &&
    !names.some(name => doubted.has(name)) &&
    (isRepeated
      ? !isUnread && !isOdd && (!isPartly || change > 0)
      : !isUnread || lost === 0)
  const isSettled =
    unit !== undefined && (inNew.length > 0 || isUnread)
      ? Math.abs(net - change * unit) < unit / 2 || (isMirrored && isRead)
      : isRead
  const gone = has.filter(({ share }) => share < MOSTLY)
  const isNamed = has.every(g => gone.includes(g) || g.others.length === 0)
  const added = inNew.map(g => g.name)
  return isSettled
    ? {
        copies: referenceCopies + change,
        changed:
          !isNamed || change === 0
            ? []
            : change < 0
              ? gone.length === -change
                ? gone.map(({ gene }) => gene.name)
                : []
              : gone.length === 0 && added.length === change
                ? added
                : [],
      }
    : unknown
}

/**
 * The genes the haplotypes of `structures` have in the region, and in the
 * sequence each variant puts in, by their walks and their own annotations.
 * `genes` are the reference's, and `genesOf` gives a haplotype's, by
 * `sample#haplotype`, on its own contigs, over its stretch in
 * `structures.regionSpans` and well past it: one it has beside the region is
 * said to be elsewhere, not gone, as DHRS4L2 is in 445 of 453 haplotypes with
 * none where GRCh38 has it. One its annotation misses is counted where most of
 * the others that go through the same nodes there have it annotated
 *
 * @category Figures
 */
export function haplotypeGenes(
  structures: HaplotypeStructures,
  genes: readonly GeneModel[],
  genesOf: (haplotype: string) => readonly GeneModel[] | undefined,
): HaplotypeGenes {
  const { variants, regionSpans, refName } = structures
  const usual = genesOn(genes, refName).filter(
    g => hasGeneSymbol(g.name) && overlapBp(g, structures) > 0,
  )
  const codingByName = new Map<string, number>()
  for (const gene of genes) {
    const { name } = gene
    codingByName.set(
      name,
      Math.min(codingBp(gene), codingByName.get(name) ?? Infinity),
    )
  }
  const isUnder = (g: GeneModel, share: number) =>
    codingBp(g) < share * (codingByName.get(g.name) ?? 0)
  const isShort = (g: GeneModel) => isUnder(g, WHOLLY)
  const changesOf = groupBy(
    variants.flatMap(variant =>
      variant.contigSpans.map(stretch => ({ variant, stretch })),
    ),
    ({ stretch }) => stretch.haplotype,
  )
  const owns = new Map<string, Own & { named: GeneModel[] }>()
  for (const span of regionSpans) {
    const { haplotype, contig, kept } = span
    const named = genesOf(haplotype)?.filter(g => hasGeneSymbol(g.name))
    if (named) {
      const changes = changesOf.get(haplotype) ?? []
      const here = genesOn(named, contig).filter(g => overlapBp(g, span) > 0)
      owns.set(haplotype, {
        span,
        named,
        here,
        pieces: new Set(here.filter(g => isUnder(g, MOSTLY))),
        short: new Set(here.filter(isShort)),
        put: changes.flatMap(({ variant, stretch }) =>
          adds(variant)
            ? [{ variant, stretch, start: stretch.start, end: stretch.end }]
            : [],
        ),
        doubted: new Set(),
        isInside: changes.every(({ variant }) => isWithin(variant, structures)),
        reading: readGenes(usual, here, kept),
      })
    }
  }
  const { missed, doubted } = missedGenes(
    [...owns.values()].flatMap(({ here, put }) =>
      put.map(({ stretch }) => ({ stretch, here })),
    ),
  )
  // with the genes others show that a haplotype has, for its number of copies
  const read = new Map(
    [...owns].map(([haplotype, own]): [string, Own] => {
      const more = missed.get(haplotype) ?? []
      const here = [...own.here, ...more]
      return [
        haplotype,
        {
          ...own,
          here,
          doubted: doubted.get(haplotype) ?? own.doubted,
          reading:
            more.length > 0
              ? readGenes(usual, here, own.span.kept)
              : own.reading,
        },
      ]
    }),
  )
  const all = [...read.values()]
  const groups = linked(
    [
      ...usual.map(g => g.name),
      // one the reference has none of here is there only in new sequence
      ...all.flatMap(({ here, put }) =>
        here.filter(g => put.some(p => hasExonIn(g, p))).map(g => g.name),
      ),
    ],
    all.map(({ reading }) => reading),
    codingByName,
  ).map(names => groupOf(names, usual, all, structures))
  const byHaplotype = new Map(
    [...owns].map(([haplotype, own]): [string, OwnGenes] => {
      const { span, named, here, pieces, put } = own
      const inside = new Set(here.filter(g => isWhollyIn(g, span)))
      return [
        haplotype,
        {
          groups: groups.map(group =>
            copiesOf(group, read.get(haplotype)!, structures),
          ),
          counts: tally([...inside].map(g => g.name)),
          truncatedCounts: tally([...inside].filter(isShort).map(g => g.name)),
          insertedPartial: new Set(
            here
              .filter(
                g =>
                  put.some(p => hasExonIn(g, p)) &&
                  (pieces.has(g) || !put.some(p => isWhollyIn(g, p))),
              )
              .map(g => g.name),
          ),
          outsideRegion: new Set(
            named.filter(g => !inside.has(g) && !isShort(g)).map(g => g.name),
          ),
        },
      ]
    }),
  )
  return {
    groups: groups.map(({ names, referenceCopies }) => ({
      names,
      referenceCopies,
    })),
    byHaplotype,
    insertedGenes: variants.map(variant => {
      const carriers = adds(variant)
        ? variant.contigSpans.flatMap(stretch => {
            const own = read.get(stretch.haplotype)
            return own ? [{ stretch, ...own }] : []
          })
        : []
      return carriers.length === 0
        ? undefined
        : {
            whole: insertedCounts(groups, carriers, wholeIn),
            partial: insertedCounts(groups, carriers, partlyIn).map(
              ({ names, haplotypes, outOf }) => ({ names, haplotypes, outOf }),
            ),
          }
    }),
  }
}
