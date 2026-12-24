import { breakpointBp } from '../turnedStretches'
import { groupBy } from '../util/groups'
import {
  HARDLY,
  WHOLLY,
  bpIn,
  codingShareIn,
  eachOnce,
  isWhollyIn,
  isWithin,
  shareIn,
} from './geneSpans'
import { adds } from './structures'

import type { GeneModel } from '../genes/genePins'
import type {
  GeneGroup,
  HaplotypeGenes,
  InsertedCopies,
  InsertedCount,
  InsertedGenes,
} from './haplotypeGenes'
import type { StructureVariant } from './structures'
import type { Span } from './walkChanges'

const MOST_NAMED = 4

// How many haplotypes have a gene, out of how many
interface GeneCount {
  name: string
  haplotypes: number
  outOf: number
}

export const listed = (names: readonly string[], join = 'and') =>
  names.length > MOST_NAMED
    ? `${names.slice(0, MOST_NAMED - 1).join(', ')} and ${names.length - MOST_NAMED + 1} more genes`
    : names.length > 1
      ? `${names.slice(0, -1).join(', ')} ${join} ${names.at(-1)}`
      : names[0]!

// How many of a row's haplotypes what is said of the rest is not known of
const unclearText = (unclear: number) =>
  unclear > 0
    ? ` (unclear in ${unclear} ${unclear === 1 ? 'haplotype' : 'haplotypes'})`
    : ''

// Genes that some of `of` haplotypes have or lack, the most first
function listedOf(genes: readonly (GeneCount & { unclear?: number })[]) {
  const sorted = genes.toSorted((a, b) => b.haplotypes - a.haplotypes)
  const rest = sorted.length - MOST_NAMED
  return [
    ...sorted
      .slice(0, MOST_NAMED)
      .map(
        (g, i) =>
          `${g.name} in ${g.haplotypes}${g.outOf === sorted[i - 1]?.outOf ? '' : ` of ${g.outOf}`}${unclearText(g.unclear ?? 0)}`,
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
  replacement: ['replaces', 'part of'],
  // not `breaks`: an end past a gene's stop codon leaves its protein whole
  inversion: ['turns round', 'ends inside'],
} as const

const isAll = (g: Pick<GeneCount, 'haplotypes' | 'outOf'>) =>
  g.haplotypes === g.outOf
// Up to which share of the carriers a gene is said only where there is nothing
// else to say
export const isOften = (g: Pick<GeneCount, 'haplotypes' | 'outOf'>) =>
  g.haplotypes > HARDLY * g.outOf
const isMost = (g: GeneCount) => 2 * g.haplotypes > g.outOf

// The genes a variant over a stretch of the reference meets: those wholly in
// it, those it lies inside, and those it runs on out of. An end closer to a
// gene's than breakpoints are told apart is outside the gene, but for a gene
// not much longer than that. One in a stretch that is kept inside it is not met
function genesMet(variant: StructureVariant, genes: readonly GeneModel[]) {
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

// A group in words, the reference's own first
const MOST_IN_GROUP = 4
export const groupText = (names: readonly string[]) =>
  names.length > MOST_IN_GROUP
    ? `${names.slice(0, 2).join('/')}/others`
    : names.join('/')

// How many, where it is not one: `2 `, or `1 or 2 ` where they differ
function numberText(numbers: readonly number[]) {
  const least = numbers.reduce((n, other) => Math.min(n, other), Infinity)
  const most = numbers.reduce((n, other) => Math.max(n, other), 0)
  return least === most
    ? most === 1
      ? ''
      : `${most} `
    : `${least} ${most === least + 1 ? 'or' : 'to'} ${most} `
}

// Genes a variant takes by where it lies: `A`, and of near copies, which
// annotations give each other's names, how many: `2 of the 3 B/C/D`
function takenOf(
  genes: readonly GeneModel[],
  nearCopies: Beside['nearCopies'],
) {
  const groupOf = (g: GeneModel) => nearCopies?.(g)
  return [
    ...genes.filter(g => !groupOf(g)).map(g => g.name),
    ...[...groupBy(genes, groupOf)].flatMap(([group, all]) => {
      if (!group) {
        return []
      }
      const { names, referenceCopies: of } = group
      const n = eachOnce(all).length
      return [
        `${n < of ? `${n} of the ${of}` : of === 2 ? 'both' : `all ${of}`} ${groupText(names)}`,
      ]
    }),
  ]
}

const FEWER = 'one gene fewer: '

// Whether a stretch of a gene is before or past all that it codes, so that what
// goes in or ends there leaves its protein whole. Not where nothing states what
// it codes
const isOffCoding = ({ coding = [] }: GeneModel, from: number, to = from) =>
  coding.length > 0 &&
  (coding.every(({ start }) => to <= start) ||
    coding.every(({ end }) => from >= end))

const OFF_CODING = 'outside its coding sequence'

function insertionEffect(
  variant: StructureVariant,
  genes: readonly GeneModel[],
  { nearCopies, isHeld = () => false }: Beside,
) {
  const { start, end, copiedFrom, kind } = variant
  const { whole } = genesMet(variant, genes)
  const inside = genes.filter(g => g.start < start && end < g.end)
  // one that takes out a little as well meets an exon it takes any of
  const inExon = inside.filter(g =>
    g.exons.some(e => e.start < end && start < e.end),
  )
  const inIntron = inside.filter(g => !inExon.includes(g))
  const isOff = (g: GeneModel) => isOffCoding(g, start, end)
  // annotations say what is in it, by the names the copies go by there
  const copied = genes.filter(
    g => shareIn(g, copiedFrom) >= WHOLLY && !isHeld(g),
  )
  return [
    ...(whole.length > 0
      ? [`in place of ${listed(takenOf(whole, nearCopies))}`]
      : []),
    ...(copied.length > 0
      ? [
          `${kind === 'duplication' ? 'repeats' : 'holds'} ${listed(copied.map(g => g.name))}`,
        ]
      : []),
    ...[...groupBy(inExon, isOff)].map(
      ([isOutside, all]) =>
        `in an exon of ${listed(all.map(g => g.name))}${isOutside ? `, ${OFF_CODING}` : ''}`,
    ),
    ...(inIntron.length > 0
      ? [`in an intron of ${listed(inIntron.map(g => g.name))}`]
      : []),
  ]
}

interface StillHave {
  // by the name of the gene, or of all it is counted with
  here: GeneCount
  elsewhere: GeneCount
  unclear: number
  // whether nearly all of those it is settled for, and most of them all, have
  // none by their own sequence. That nothing whole is annotated does not say so:
  // LPA is annotated short where it has more of its repeat
  isGone: boolean
}

/** What else is known of the haplotypes with a variant */
export interface Beside {
  // no haplotype with it has sequence put in as well, here or past the region,
  // which can be the gene again: of the 155 with C4's 32.7 kb deletion, 109 have as much put in
  // elsewhere, and those annotated still have two C4 genes
  alone: boolean
  // the reference other variants of some of them put in elsewhere
  elsewhere: readonly Span[]
  // how many of them have a gene the reference has one of, as the rows count
  // them, how many of the rest have one elsewhere, and of how many that is not
  // known
  stillHave?: ((gene: GeneModel) => StillHave) | undefined
  // the group of a gene the reference has near copies of here. Which of them is
  // left cannot be told by name, so they are counted, as the rows do: of the 209
  // without GSTT2B's stretch 205 have GSTT2B annotated where GSTT2 is
  nearCopies?: ((gene: GeneModel) => GeneGroup | undefined) | undefined
  // whether annotations have a gene in the sequence it puts in
  isHeld?: (gene: GeneModel) => boolean
}

// The genes a variant takes out, all of or an end, by where it lies that its
// carriers' annotations still have. Not of near copies, which are counted
function stillThere(
  variant: StructureVariant,
  genes: readonly GeneModel[],
  { stillHave, nearCopies }: Pick<Beside, 'stillHave' | 'nearCopies'>,
) {
  const { whole, cut, joined } = genesMet(variant, genes)
  return stillHave && variant.kind !== 'inversion'
    ? [...whole, ...(joined ? [] : cut)]
        .filter(gene => !nearCopies?.(gene))
        .flatMap(gene => {
          const { here, elsewhere, unclear } = stillHave(gene)
          const isPart = cut.includes(gene)
          // one with an end left may run on past the region
          const had = isPart
            ? { ...here, haplotypes: here.haplotypes + elsewhere.haplotypes }
            : here
          return isOften(had)
            ? [{ gene, had, unclear, isPart, isHere: true }]
            : isOften(elsewhere)
              ? [{ gene, had: elsewhere, unclear, isPart, isHere: false }]
              : []
        })
    : []
}

// Who still have what a variant takes, by where it lies, of the `named` genes it
// is said to: `240 of 244 still have the whole coding sequence of AMY2A`, `10 of 91 still have another`, and
// of several, `331 of 332 still have A and B (unclear in 1 haplotype), 319 have
// the whole coding sequence of C`
function stillText(
  still: ReturnType<typeof stillThere>,
  { kind }: StructureVariant,
  named: number,
) {
  const alike = [
    ...groupBy(still, ({ had }) => `${had.haplotypes} ${had.outOf}`).values(),
  ].sort(([a], [b]) => b!.had.haplotypes - a!.had.haplotypes)
  const isDeleted = kind === 'deletion'
  const isEach = alike.length === 1 && still.length === named
  const anyPart = still.some(g => g.isPart)
  const whatOf = (genes: typeof still) => {
    const [first] = genes
    return isEach && named === 1 && first!.had.name === first!.gene.name
      ? anyPart
        ? 'its whole coding sequence'
        : isDeleted
          ? 'another'
          : 'it'
      : isEach && named > 1 && !isDeleted
        ? `${named === 2 ? 'both' : 'them'}${anyPart ? ' whole' : ''}`
        : listed(
            genes.map(
              ({ had, isPart }) =>
                `${isPart ? 'the whole coding sequence of ' : isDeleted ? 'another ' : ''}${had.name}`,
            ),
          )
  }
  return alike
    .map((genes, i) => {
      const { unclear } = genes[0]!
      const { haplotypes: n, outOf } = genes[0]!.had
      const isSame = i > 0 && outOf === alike[0]![0]!.had.outOf
      const who = isSame
        ? n
        : n < outOf || outOf === 1
          ? `${n} of ${outOf}`
          : outOf === 2 && unclear === 0
            ? 'both'
            : `all ${outOf}`
      return `${who} ${i === 0 ? 'still ' : ''}${n === 1 ? 'has' : 'have'} ${whatOf(genes)}${isSame ? '' : unclearText(unclear)}`
    })
    .join(', ')
}

// What a variant does to the reference's genes it meets
export function geneEffect(
  variant: StructureVariant,
  genes: readonly GeneModel[],
  beside: Beside,
) {
  const { alone, elsewhere, stillHave, nearCopies } = beside
  const { kind, start, end } = variant
  if (kind === 'insertion' || kind === 'duplication') {
    return insertionEffect(variant, genes, beside).join(', ') || undefined
  }
  const { whole, around, cut, joined } = genesMet(variant, genes)
  const [all, part] = REACHES[kind]
  const holds = genes.filter(g => shareIn(g, variant.copiedFrom) >= WHOLLY)
  const still = stillThere(variant, genes, beside)
  const away = still.filter(g => !g.isHere)
  const back = stillHave
    ? []
    : whole.filter(g => shareIn(g, elsewhere) >= WHOLLY)
  const gone = whole.filter(
    g => !back.includes(g) && !away.some(({ gene }) => gene === g),
  )
  // whether a stretch with other sequence in its place is known not to have a gene
  // again: the one haplotype at NPHP1 with 2.7 kb for 301 kb has none of it
  const isLost = (gene: GeneModel) =>
    kind === 'replacement' &&
    !nearCopies?.(gene) &&
    (stillHave?.(gene).isGone ?? false)
  const verbOf = (gene: GeneModel) => (isLost(gene) ? 'removes' : all)
  const lost = gone.filter(isLost)
  // the genes an inversion turns are those there, and none is fewer
  const taken = takenOf(
    gone.filter(g => !isLost(g)),
    kind === 'inversion' ? undefined : nearCopies,
  )
  const cutOnly = cut.filter(g => !away.some(({ gene }) => gene === g))
  // where one end of an inversion lies in a gene, that is where it ends
  const endsOff = (g: GeneModel) =>
    kind === 'inversion' && isOffCoding(g, g.start < start ? start : end)
  // where the rows count the gene as gone
  const partOf = (g: GeneModel) =>
    kind === 'deletion' && codingShareIn(g, variant.deletedSpans) > 1 / 2
      ? 'most of the coding sequence of'
      : part
  const isJoined = kind === 'deletion' && joined !== undefined
  const partly = isJoined
    ? [
        `${whole.length > 0 || !alone ? '' : FEWER}joins ${joined[0]} to ${joined[1]}`,
      ]
    : [...groupBy(cutOnly, g => `${partOf(g)} ${endsOff(g)}`).values()].map(
        found =>
          `${partOf(found[0]!)} ${listed(found.map(g => g.name))}${endsOff(found[0]!) ? `, ${OFF_CODING}` : ''}`,
      )
  const outright =
    isJoined || kind === 'inversion'
      ? [
          ...(taken.length > 0 ? [`${all} ${listed(taken)}`] : []),
          ...(partly.length > 0 ? [partly.join(' and ')] : []),
        ].join(', ')
      : taken.length + partly.length > 0
        ? `${all} ${
            taken.length + partly.length > MOST_NAMED && taken.length > 0
              ? [listed(taken), ...partly].join(', and ')
              : listed([...taken, ...partly])
          }`
        : ''
  // by a copy put in elsewhere, or a near one the reference has none of here
  const has = stillText(
    still.filter(g => g.isHere),
    variant,
    taken.length + (isJoined ? 0 : cutOnly.length),
  )
  // a near copy with its name can be all that is annotated, as of HSPA6
  const untold =
    stillHave && kind !== 'inversion'
      ? [...gone, ...(isJoined ? [] : cutOnly)].flatMap(gene => {
          const { here, unclear } = stillHave(gene)
          return !nearCopies?.(gene) &&
            !still.some(g => g.gene === gene) &&
            unclear > here.outOf
            ? [
                {
                  name: gene.name,
                  of: `${unclear} of ${unclear + here.outOf}`,
                },
              ]
            : []
        })
      : []
  const unknown = [...groupBy(untold, ({ of }) => of)].map(
    ([of, those]) =>
      `the number of ${listed(those.map(({ name }) => name))} is unclear in ${of}`,
  )
  const but = [...(has ? [has] : []), ...unknown].join(', and ')
  return (
    [
      lost.length > 0 && `removes ${listed(lost.map(g => g.name))}`,
      `${outright}${but ? `, but ${but}` : ''}`,
      back.length > 0 &&
        `${all} ${listed(back.map(g => g.name))}, which some have elsewhere`,
      ...[
        ...groupBy(
          away,
          g =>
            `${g.isPart} ${g.had.haplotypes} ${g.had.outOf} ${verbOf(g.gene)}`,
        ).values(),
      ].map(alike => {
        const { had, isPart, unclear } = alike[0]!
        const names = listed(alike.map(({ gene }) => gene.name))
        // not `removes`: the copy beside the region is what most have
        return `${
          isMost(had)
            ? `${haveOf(had, 'still ')} ${names}, elsewhere`
            : `${verbOf(alike[0]!.gene)} ${isPart ? `${part} ` : ''}${names}, which ${haveOf(had)} elsewhere`
        }${unclearText(unclear)}`
      }),
      ...around.map(gene => {
        const { name, exons } = gene
        const verb = verbOf(gene)
        const met = exons.filter(e => e.start < end && start < e.end)
        const inPart = met.filter(e => e.start < start || end < e.end).length
        const inAll = met.length - inPart
        return met.length === 0
          ? `in an intron of ${name}`
          : inAll === 0
            ? `${verb} part of ${inPart} of the ${exons.length} exons of ${name}`
            : `${verb} ${inAll} of the ${exons.length} exons of ${name}${inPart > 0 ? ` and part of ${inPart === 1 ? 'another' : `${inPart} more`}` : ''}`
      }),
      // annotations say what the new sequence holds
      !stillHave &&
        holds.length > 0 &&
        `holds ${listed(holds.map(g => g.name))}`,
    ]
      .filter(Boolean)
      .join(', ') || undefined
  )
}

// Whether every annotated carrier has, in the new sequence, as many of each gene
// as the variant covers: a stretch replaced by another allele of itself, which
// loses none
export function keepsGenes(
  variant: StructureVariant,
  genes: readonly GeneModel[],
  inserted: InsertedGenes,
) {
  const { whole, cut, around } = genesMet(variant, genes)
  const covered = groupBy(whole, g =>
    inserted.whole.find(({ names }) => names.includes(g.name)),
  )
  return variant.kind === 'replacement' &&
    cut.length + around.length === 0 &&
    whole.length > 0 &&
    // and nothing more, as five DEFA1 where one was
    inserted.whole.every(held => covered.has(held) || !isOften(held)) &&
    [...covered].every(
      ([held, all]) =>
        held &&
        isAll(held) &&
        held.copies.every(n => n === eachOnce(all).length),
    )
    ? `still has ${listed([...covered.keys()].flatMap(held => (held ? [heldText(held)] : [])))}, in the new sequence`
    : undefined
}

// `A`, `2 A`, `one A/B` or `1 to 3 A/B`
const heldText = ({ names, copies }: InsertedCopies) =>
  `${numberText(copies) || (names.length > 1 ? 'one ' : '')}${groupText(names)}`

// What the sequence a variant puts in holds, by its carriers' annotations. Where
// only some have a gene annotated in it the others can have it too, their
// sequence being the same
export function insertedText({ whole, partial }: InsertedGenes) {
  const said = <T extends InsertedCount>(
    genes: readonly T[],
    nameOf: (g: T) => string,
    part = '',
  ) => {
    const often = genes.filter(isOften)
    const named = often.length > 0 ? often : genes
    const all = named.filter(isAll)
    const some = named.filter(g => !isAll(g))
    return `new sequence ${[
      ...(all.length > 0 ? [`holds ${part}${listed(all.map(nameOf))}`] : []),
      ...(some.length > 0
        ? [
            `${all.length > 0 ? 'and is ' : ''}annotated with ${part}${listedOf(
              some.map(g => ({
                name: nameOf(g),
                haplotypes: g.haplotypes,
                outOf: g.outOf,
              })),
            )}`,
          ]
        : []),
    ].join(', ')}`
  }
  // the number nearly all have, where a few have a copy missed or one more
  const nearly = whole.map(g => {
    const alike = [...groupBy(g.copies, n => n).values()].find(
      same => same.length >= WHOLLY * g.outOf,
    )
    return alike
      ? {
          ...g,
          haplotypes: g.copies.filter(n => n >= alike[0]!).length,
          copies: alike,
        }
      : g
  })
  return whole.some(isOften) || (whole.length > 0 && !partial.some(isOften))
    ? said(nearly, heldText)
    : partial.length > 0
      ? said(partial, ({ names }) => groupText(names), 'part of ')
      : 'no exon of a named gene in the new sequence'
}

// How many more or fewer genes of a group the haplotypes of a row have than the
// reference
export interface Gained {
  // the names of the group, or one of them where which it is can be told
  names: readonly string[]
  // the names of the group
  group: readonly string[]
  // how many the reference has
  usual: number
  // a number for each of those it is known of, and who those are, by annotation
  gained: number[]
  settled: readonly string[]
  // how many of those with an annotation it is not known of
  unclear: number
  // how many of those with none here have one elsewhere
  elsewhere: number
}

const unclearNumbers = (groups: readonly (readonly string[])[]) =>
  groups.length > 0
    ? [`number of ${listed(groups.map(groupText))} unclear`]
    : []

// By the haplotypes' own annotations: by group, or gene by gene where all those
// with more or fewer of a group have them of the same genes, which `mayName`
// lets be named
export function gainedByAnnotation(
  haplotypes: readonly string[],
  { groups, byHaplotype }: HaplotypeGenes,
  genes: readonly GeneModel[],
  region: Span,
  mayName: (name: string, group: number) => boolean = () => true,
): Gained[] {
  const own = haplotypes.flatMap(haplotype => {
    const genesOf = byHaplotype.get(haplotype)
    return genesOf ? [{ ...genesOf, haplotype }] : []
  })
  return groups.flatMap((group, i) => {
    const theirs = own.flatMap(
      ({ groups: counts, outsideRegion, haplotype }) => {
        const { copies, changed } = counts[i]!
        const more = (copies ?? 0) - group.referenceCopies
        return copies === undefined
          ? []
          : [{ more, changed, outsideRegion, haplotype }]
      },
    )
    const settled = theirs.map(({ haplotype }) => haplotype)
    const gainedOf = (
      names: readonly string[],
      usual: number,
      gained: number[],
    ) => ({
      names,
      group: group.names,
      usual,
      gained,
      settled,
      unclear: own.length - theirs.length,
      elsewhere: theirs.filter(
        ({ outsideRegion }, k) =>
          gained[k]! < 0 &&
          gained[k] === -usual &&
          names.some(name => outsideRegion.has(name)),
      ).length,
    })
    const which = theirs
      .filter(({ more }) => more !== 0)
      .map(({ changed }) => changed.toSorted())
    const [first] = which
    return first?.length &&
      which.every(w => w.join() === first.join()) &&
      first.every(name => mayName(name, i))
      ? [...new Set(first)].map(name =>
          gainedOf(
            [name],
            genes.filter(g => g.name === name && isWhollyIn(g, region)).length,
            theirs.map(
              ({ more }) =>
                Math.sign(more) * first.filter(other => other === name).length,
            ),
          ),
        )
      : [
          gainedOf(
            group.names,
            group.referenceCopies,
            theirs.map(({ more }) => more),
          ),
        ]
  })
}

// By what their variants, which are the same ones, take out and put in of the
// reference. A gene they may have again in sequence nothing says the genes of is
// not known to be lost
function gainedByPosition(
  variants: readonly StructureVariant[],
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
      names: [gene.name],
      group: [gene.name],
      usual: 1,
      gained:
        kept === undefined || (unsaid && kept + put === 0)
          ? []
          : [kept + put - 1],
      settled: [],
      unclear: 0,
      elsewhere: 0,
    }
  })
}

const inWords = (word: string) => (word === 'fewer' ? 'one fewer' : word)

// `gained` in words: `no A or B`, `extra C (unclear in 5)`, `2 extra D/E`, `one
// fewer F/G`, `has H in 3 of 9`, and `still has 3 I/J` of those their variants
// take out and put in again. And the groups none of that is of, whose number is
// not known of most
function gainedWords(
  genes: readonly Gained[],
  isElsewhere: (names: readonly string[]) => boolean,
  isTaken: (g: Gained) => boolean,
) {
  const said = (
    what: string,
    test: (n: number, g: Gained) => boolean,
    isCounted: boolean,
    join?: string,
  ) => {
    const found = genes
      .flatMap(g => {
        const numbers = g.gained.filter(n => test(n, g)).map(Math.abs)
        return numbers.length > HARDLY * (g.gained.length + g.unclear)
          ? [
              {
                name: groupText(g.names),
                haplotypes: numbers.length,
                outOf: g.gained.length,
                unclear: g.unclear,
                word: isCounted ? `${numberText(numbers)}${what}` : what,
                g,
              },
            ]
          : []
      })
      // what is known of the most of them first
      .sort((a, b) => a.unclear - b.unclear)
    return {
      words: [
        ...[
          ...groupBy(
            found.filter(isAll),
            g => `${g.word} ${g.unclear}`,
          ).values(),
        ].map(
          all =>
            `${inWords(all[0]!.word)} ${listed(
              all.map(({ name }) => name),
              join,
            )}${unclearText(all[0]!.unclear)}`,
        ),
        ...[
          ...groupBy(
            found.filter(g => !isAll(g)),
            g => g.word,
          ),
        ].map(([word, some]) => `${inWords(word)} ${listedOf(some)}`),
      ],
      found,
    }
  }
  const isNew = ({ names, usual }: Gained) => usual === 0 && !isElsewhere(names)
  const lost = said('no', (n, g) => n < 0 && n === -g.usual, false, 'or')
  const elsewhere = lost.found
    .map(({ name, haplotypes, g }) => ({
      name,
      haplotypes: g.elsewhere,
      outOf: haplotypes,
    }))
    .filter(isOften)
  const [only] = elsewhere
  const fewer = said('fewer', (n, g) => n < 0 && n > -g.usual, true)
  const extra = said('extra', (n, g) => n > 0 && !isNew(g), true)
  const has = said('has', (n, g) => n > 0 && isNew(g), false)
  const told = new Set(
    [lost, fewer, extra, has].flatMap(({ found }) =>
      found.map(({ g }) => g.group),
    ),
  )
  const words = [
    ...(only
      ? [
          `${lost.words.join(', ')} here, but ${
            elsewhere.length > 1
              ? `elsewhere ${listedOf(elsewhere)}`
              : `${haveOf(only)} ${lost.found.length > 1 ? only.name : 'it'} elsewhere`
          }`,
        ]
      : lost.words),
    ...fewer.words,
    ...extra.words,
    ...has.words,
  ]
  const untold = genes.filter(
    g => !told.has(g.group) && g.unclear > g.gained.length,
  )
  // those that have as many as the reference of a gene the row is drawn without
  const still = genes.filter(
    g =>
      isTaken(g) &&
      !told.has(g.group) &&
      !untold.includes(g) &&
      g.gained.length > 0,
  )
  return {
    words: [
      ...words,
      ...(still.length > 0
        ? [
            `still has ${listed(
              still.map(
                g =>
                  `${g.usual > 1 ? `${g.usual} ` : ''}${groupText(g.names)}${unclearText(g.unclear)}`,
              ),
            )}`,
          ]
        : []),
    ],
    untold: [...new Set(untold.map(({ group }) => group))],
  }
}

// What is known of the genes of a row of haplotypes where nothing says that they
// have more or fewer: of a longer one, those its new sequence holds part of, and
// then the others that how many most have is not known
export function unsettledGenes(
  haplotypes: readonly string[],
  known: HaplotypeGenes | undefined,
  isLonger: boolean,
) {
  const own = haplotypes.flatMap(name => known?.byHaplotype.get(name) ?? [])
  const partial = isLonger
    ? [...new Set(own.flatMap(g => [...g.insertedPartial]))]
        .map(name => ({
          names: [name],
          haplotypes: own.filter(g => g.insertedPartial.has(name)).length,
          outOf: own.length,
        }))
        .filter(isOften)
    : []
  const unclear = (known?.groups ?? []).filter(
    ({ names }, i) =>
      2 * own.filter(g => g.groups[i]!.copies === undefined).length >
        own.length && !partial.some(g => names.includes(g.names[0]!)),
  )
  return [
    ...(partial.length > 0 ? [insertedText({ whole: [], partial })] : []),
    ...unclearNumbers(unclear.map(({ names }) => names)),
  ].join(', ')
}

/** A row of haplotypes with the same variants, and what is known of its genes */
export interface Row {
  haplotypes: readonly string[]
  variants: readonly StructureVariant[]
  region: Span
  haplotypeGenes?: HaplotypeGenes | undefined
  // whether the reference has any gene of these names, here or not
  isElsewhere?: (names: readonly string[]) => boolean
}

// What the haplotypes of a row have of the genes, by their own annotations
// where any has one: those of the reference they have none or fewer of, those
// they have more of, those the reference lacks, and after any of these the ones
// whose number is not known of most, which would else read as unchanged
export function genesTogether(
  {
    haplotypes,
    variants,
    region,
    haplotypeGenes,
    isElsewhere = () => false,
  }: Row,
  genes: readonly GeneModel[],
) {
  if (variants.length === 0) {
    return ''
  }
  const known =
    haplotypeGenes &&
    haplotypes.some(name => haplotypeGenes.byHaplotype.has(name))
      ? haplotypeGenes
      : undefined
  const gained = known
    ? gainedByAnnotation(haplotypes, known, genes, region)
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
  const isLost = ({ names, gained: n }: Gained) =>
    joined?.some(gene => names.includes(gene)) &&
    n.length > 0 &&
    n.every(more => more === -1)
  const said =
    joined !== undefined &&
    joins.length === 1 &&
    (!known || gained.filter(isLost).length === 1)
      ? joined.join(' joined to ')
      : undefined
  const isInside = variants.every(v => isWithin(v, region))
  const taken = variants.flatMap(v => v.deletedSpans)
  const { words, untold } = gainedWords(
    said ? gained.filter(g => !isLost(g)) : gained,
    isElsewhere,
    ({ names, settled }) =>
      settled.length > 0 &&
      genes.some(g => names.includes(g.name) && shareIn(g, taken) >= WHOLLY),
  )
  const all = [
    ...(said
      ? [words.length === 0 && isInside ? `${FEWER}${said}` : said]
      : []),
    ...words,
  ]
  return [...all, ...(all.length > 0 ? unclearNumbers(untold) : [])].join(', ')
}
