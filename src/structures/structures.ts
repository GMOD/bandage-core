import { isBackbone } from '../anchoredNodes'
import { departureAt, departureKind, departureSpan } from '../gfa/departures'
import { referenceWalkName } from '../layout/walkRowRuns'
import { panSNContig } from '../pansn'
import { pathOrigin, walkOriginName } from '../pathAnchoring'
import { haplotypeOf, recordSteps } from '../threadFold'
import { groupBy } from '../util/groups'
import { walkChanges } from './walkChanges'

import type { Departure } from '../gfa/departures'
import type { Graph, GraphPath } from '../types'
import type { Change, OwnSteps, Reference, Span, Tie } from './walkChanges'

/** @category Figures */
export type StructureVariantKind =
  | 'deletion'
  | 'insertion'
  | 'inversion'
  | 'replacement'
  | 'duplication'

/**
 * A stretch of a haplotype's own contig
 *
 * @category Figures
 */
export interface ContigSpan {
  haplotype: string
  contig: string
  start: number
  end: number
  // what it is in the graph, of a stretch a variant puts in
  steps?: ContigStep[]
}

/**
 * A node a contig goes through, by its index in the graph, and where on the
 * contig
 *
 * @category Figures
 */
export interface ContigStep {
  node: number
  start: number
  end: number
  // whether the contig has the node against its own direction
  reversed: boolean
}

/**
 * A stretch of the reference a haplotype has, but for differences of a few
 * bases, and where on its contig
 *
 * @category Figures
 */
export interface KeptSpan {
  // on the reference
  start: number
  end: number
  contigStart: number
  contigEnd: number
  // whether the contig has it against the reference
  reversed: boolean
}

/**
 * What one haplotype has from one side of the region to the other, and the
 * reference that is of, which goes past the region where a variant does
 *
 * @category Figures
 */
export interface RegionSpan extends ContigSpan {
  // whether its contig runs against the reference
  reversed: boolean
  referenceSpan: { start: number; end: number }
  // in the reference's order
  kept: KeptSpan[]
}

/**
 * A haplotype the graph names that is in no count, since its contig breaks off
 * in the region, leaves without crossing it, comes back to it, or has sequence
 * in place of it that is not in the graph
 *
 * @category Figures
 */
export interface NotCounted {
  haplotypeName: string
  // `inversionEnd` where it goes from a place in the region to one past it on
  // the other strand, which a wider region would show, and `unaligned` where it
  // has about as much sequence in place of the region that the graph lacks,
  // which may be the region turned round
  because?: 'inversionEnd' | 'unaligned'
}

/**
 * One difference from the reference. Its size is the bp it puts in, for a
 * deletion the bp it takes out, and for an inversion its length on the
 * reference: structureVariantText has it in words
 *
 * @category Figures
 */
export interface StructureVariant {
  kind: StructureVariantKind
  // on the reference, 0-based and half-open as every position here is, and past
  // the region's own where the variant goes on past it
  start: number
  end: number
  // those of the most haplotypes with it, which differ by less than the
  // threshold
  insertedBp: number
  deletedBp: number
  // how much of the inserted sequence no walk steps here, so that nothing
  // here says what it is
  missingBp: number
  // how many have it, and their names
  haplotypes: number
  haplotypeNames: string[]
  // the reference it leaves out, in parts where a little is kept between them
  deletedSpans: { start: number; end: number }[]
  // the stretches of the reference its inserted sequence is, where it is any
  copiedFrom: { start: number; end: number }[]
  // where each haplotype with it has it: the sequence it puts in or turns
  // round, or for a deletion the bases either side
  contigSpans: ContigSpan[]
  // how many of them end up longer or shorter than the reference as the variant
  // alone would leave them, stated only where others have as much put back or
  // taken out elsewhere in the region: C4's 32.7 kb deletion is on 155
  // haplotypes, and 59 end up shorter, since a repeat's copy can be aligned to
  // the one beside it
  netChangedHaplotypes?: number
}

/** @category Figures */
export interface VariantCombination {
  // those with it, the reference's own left out
  haplotypeNames: string[]
  haplotypes: number
  // indexes into the variants
  variantIndexes: number[]
}

/** @category Figures */
export interface HaplotypeStructures {
  refName: string
  start: number
  end: number
  // differences under this are left out
  belowBp: number
  // those with a contig that crosses the region, which every count here is of
  haplotypes: number
  // the most carried first
  variants: StructureVariant[]
  // the most carried first
  combinations: VariantCombination[]
  // the others the graph names
  notCounted: NotCounted[]
  // what each haplotype counted has from one side of the region to the other
  regionSpans: RegionSpan[]
}

// The bp a variant adds to the reference's length
export const netBp = (v: Pick<StructureVariant, 'insertedBp' | 'deletedBp'>) =>
  v.insertedBp - v.deletedBp

// The share of the haplotypes from which a variant is common
const COMMON = 1 / 20

/**
 * The region that holds all of the variants that run on past the one drawn and
 * that one haplotype in 20 or more has, with `belowBp` either side of them, or
 * undefined where there are none. Drawn over that, what they take out and put in
 * is known. An inversion the whole region lies in is left out, since it changes
 * nothing in it and can be megabases long
 *
 * @category Figures
 */
export function widerRegion(structures: HaplotypeStructures) {
  const { variants, haplotypes, belowBp, start, end } = structures
  const past = variants.filter(
    v =>
      (v.start < start || v.end > end) &&
      v.haplotypes >= COMMON * haplotypes &&
      !(v.kind === 'inversion' && v.start <= start && v.end >= end),
  )
  return past.length > 0
    ? {
        start: past.reduce(
          (least, v) =>
            v.start < start ? Math.min(least, v.start - belowBp) : least,
          start,
        ),
        end: past.reduce(
          (most, v) => (v.end > end ? Math.max(most, v.end + belowBp) : most),
          end,
        ),
      }
    : undefined
}

// Whether a variant puts in sequence the reference lacks there
export const adds = ({ kind }: Pick<StructureVariant, 'kind'>) =>
  kind !== 'deletion' && kind !== 'inversion'

const kindOf = (change: Change, belowBp: number): StructureVariantKind =>
  change.inversion
    ? 'inversion'
    : change.insertedBp < belowBp
      ? 'deletion'
      : change.deletedBp >= belowBp
        ? 'replacement'
        : change.repeats
          ? 'duplication'
          : 'insertion'

interface WalkRecord {
  path: GraphPath
  steps: readonly string[]
}

type Numbered = ReadonlyMap<string, number>

function referenceOf(
  { path, steps }: WalkRecord,
  nodes: Graph['nodes'],
  numbers: Numbered,
): Reference & { refName: string } {
  const node = Int32Array.from(path.nodeIds, id => numbers.get(id)!)
  const lengths = Float64Array.from(nodes, n => n.length)
  const at = new Float64Array(node.length)
  const firstBlock = new Int32Array(nodes.length).fill(-1)
  const nextBlock = new Int32Array(node.length).fill(-1)
  const { stable } = nodes[node[0]!]!
  const start = stable?.start ?? path.start ?? 0
  let end = start
  node.forEach((n, block) => {
    at[block] = end
    end += lengths[n]!
  })
  for (let block = node.length - 1; block >= 0; block--) {
    nextBlock[block] = firstBlock[node[block]!]!
    firstBlock[node[block]!] = block
  }
  return {
    refName: stable?.refName ?? pathOrigin(path.name).name,
    start,
    end,
    lengths,
    at,
    reversed: Uint8Array.from(steps, step => (step.startsWith('-') ? 1 : 0)),
    firstBlock,
    nextBlock,
    node,
  }
}

const contigOf = ({ path }: WalkRecord) => pathOrigin(path.name).name

interface Reading {
  steps: OwnSteps
  left: Tie
  right: Tie
  // whether its contig runs against the reference, which its own bases then
  // count down along
  against: boolean
}

// A walk's steps and where it is on the reference either side of them, read
// with the reference
const facing = (
  { node, reversed, at }: OwnSteps,
  from: Tie,
  to: Tie,
  against: boolean,
  lengths: Float64Array,
): Reading =>
  against
    ? {
        steps: {
          node: node.toReversed(),
          reversed: reversed.map(r => 1 - r).reverse(),
          at: at.map((own, k) => -(own + lengths[node[k]!]!)).reverse(),
        },
        left: { ref: to.ref, own: -to.own },
        right: { ref: from.ref, own: -from.own },
        against,
      }
    : { steps: { node, reversed, at }, left: from, right: to, against }

// The steps of a reading in one stretch of it, along the contig
function stepsIn(
  { steps: { node, reversed, at }, against }: Reading,
  { start, end }: Span,
  lengths: Float64Array,
) {
  const found: ContigStep[] = []
  for (let k = 0; k < node.length; k++) {
    const from = at[k]!
    const to = from + lengths[node[k]!]!
    if (from >= start && to <= end) {
      found.push({
        node: node[k]!,
        start: against ? -to : from,
        end: against ? -from : to,
        reversed: (reversed[k] === 1) !== against,
      })
    }
  }
  return found
}

function columnsOf(
  records: readonly WalkRecord[],
  numbers: Numbered,
  lengths: Float64Array,
): OwnSteps {
  const size = records.reduce((sum, { steps }) => sum + steps.length, 0)
  const node = new Int32Array(size)
  const reversed = new Uint8Array(size)
  const at = new Float64Array(size)
  let i = 0
  for (const { path, steps } of records) {
    let own = path.start ?? 0
    for (let k = 0; k < steps.length; k++) {
      const n = numbers.get(path.nodeIds[k]!)!
      node[i] = n
      reversed[i] = steps[k]!.startsWith('-') ? 1 : 0
      at[i] = own
      own += lengths[n]!
      i++
    }
  }
  return { node, reversed, at }
}

type Facing = Tie & { against: boolean }

// A record of a contig on the reference: how many of its bases are, where the
// first and last of those are along the contig, and where the walk is on the
// reference past each end of them, if that is out of the region: where it
// rejoins it there, or the region's edge
interface Piece {
  record: WalkRecord
  onBp: number
  opens: number
  closes: number
  from: Facing | undefined
  to: Facing | undefined
}

function pieceOf(
  record: WalkRecord,
  reference: Reference,
  numbers: Numbered,
  belowBp: number,
): Piece | undefined {
  const { lengths, firstBlock, nextBlock, node: blocks } = reference
  const { node, reversed, at } = columnsOf([record], numbers, lengths)
  const isOn = (n: number) => firstBlock[n]! >= 0
  const head = node.findIndex(isOn)
  const tail = node.findLastIndex(isOn)
  const tie = (step: number, isTail: boolean) => {
    const end = record.path.ends?.[isTail ? 'after' : 'before']
    const own = at[step]! + (isTail ? lengths[node[step]!]! : 0)
    const ties: Facing[] = []
    if (end?.kind === 'beyond') {
      ties.push({
        ref: end.pos,
        own: isTail ? own + end.ownBp : own - end.ownBp,
        against: end.reversed,
      })
    }
    for (let b = firstBlock[node[step]!]!; b >= 0; b = nextBlock[b]!) {
      const against = reference.reversed[b] !== reversed[step]
      const high = isTail !== against
      const edge = high ? reference.end : reference.start
      const short = Math.abs(
        edge - reference.at[b]! - (high ? lengths[blocks[b]!]! : 0),
      )
      if (short < belowBp) {
        ties.push({
          ref: edge,
          own: isTail ? own + short : own - short,
          against,
        })
      }
    }
    return ties.find(
      ({ ref }) => ref <= reference.start || ref >= reference.end,
    )
  }
  return head < 0
    ? undefined
    : {
        record,
        onBp: node.reduce((sum, n) => sum + (isOn(n) ? lengths[n]! : 0), 0),
        opens: at[head]!,
        closes: at[tail]! + lengths[node[tail]!]!,
        from: tie(head, false),
        to: tie(tail, true),
      }
}

// Whether a contig goes from one record to the next with no step on the
// reference between, rather than out of the region and back. Where the graph
// does not say, as a GFA does not, one that stops at the region's edge has left
function goesStraightOn(last: Piece, next: Piece) {
  const between = next.opens - last.closes
  const { after } = last.record.path.ends ?? {}
  const { before } = next.record.path.ends ?? {}
  return after && before
    ? after.ownBp === between && before.ownBp === between
    : between >= 0 && !last.to && !next.from
}

// A contig's records in passes through the region, each the records it goes
// straight on between
function passesOf(pieces: readonly Piece[]) {
  const passes: Piece[][] = []
  for (const piece of pieces.toSorted((a, b) => a.opens - b.opens)) {
    const pass = passes.at(-1)
    if (pass && goesStraightOn(pass.at(-1)!, piece)) {
      pass.push(piece)
    } else {
      passes.push([piece])
    }
  }
  return passes
}

// One pass read with the reference from before the region to past it, or
// undefined where it does not cross it
function crossing(
  pass: readonly Piece[],
  { start, end, lengths }: Reference,
  numbers: Numbered,
): Reading | undefined {
  const { from } = pass[0]!
  const { to } = pass.at(-1)!
  if (!from || !to || from.against !== to.against) {
    return undefined
  }
  const { against } = from
  const [low, high] = against ? [to, from] : [from, to]
  return low.ref <= start && high.ref >= end
    ? facing(
        columnsOf(
          pass.map(({ record }) => record),
          numbers,
          lengths,
        ),
        from,
        to,
        against,
        lengths,
      )
    : undefined
}

// The one jump that takes all of the region out of a contig with no pass through
// it, or undefined where it goes over it more than once: it jumps over it twice
// to the other strand where the region lies in an inversion, and more often only
// where it is past it, or past its near copy, again. One that has some of what
// it jumps over elsewhere has it out of place, not gone, as those that go from
// 40.7 to 68.2 Mb of chr9 in 341 kb have what is at 41.2 and 43.4 Mb
function skipOf(over: readonly Departure[]) {
  const kinds = groupBy(over, departureKind)
  const [skip, ...more] = kinds.get('forward') ?? []
  const switches = kinds.get('switch') ?? []
  const gone = skip && departureSpan(skip)
  const isGone = (pos: number) =>
    gone !== undefined && pos > gone.start && pos < gone.end
  return more.length === 0 &&
    !kinds.has('back') &&
    switches.length <= 2 &&
    !switches.some(d => isGone(d.leavePos) || isGone(d.rejoinPos))
    ? skip
    : undefined
}

// Whether a contig that changes strand once, over the region, has the region in
// the part that is turned round. That part breaks off inside the inversion, so
// it is the one before the jump if that is short enough to lie in what the jump
// spans, else the one after it, whose length nothing here says: chr9's first
// 40 Mb are as they should be where the 2.2 Mb before the jump are out of place
function isInTurnedPart(jump: Departure, pass: Span) {
  const { start, end } = departureSpan(jump)
  const isBeforeTurned = jump.hapStart <= end - start + jump.ownBp
  return pass.end <= jump.hapStart === isBeforeTurned
}

// The inversion that all of a contig's pass through the region lies in, by the
// jumps it makes over it. It goes from one side to the other with each of them
// and with the pass, so where it ends up past the other side with the pass
// against that, the pass is turned round. Where it ends on the side it began
// from it breaks off in an inversion, which a jump to the other strand is an
// end of
function enclosing(
  jumps: readonly Departure[],
  pass: { start: number; end: number },
  against: boolean,
): Change | undefined {
  const own = against ? -1 : 1
  const net = jumps.reduce(
    (sum, d) => sum + Math.sign(d.rejoinPos - d.leavePos),
    own,
  )
  const [only, ...others] = jumps.filter(d => departureKind(d) === 'switch')
  const isTurned =
    net === 0
      ? only !== undefined && others.length === 0 && isInTurnedPart(only, pass)
      : Math.sign(net) !== own
  const sorted = jumps.toSorted((a, b) => a.hapStart - b.hapStart)
  const either = [
    ...sorted.filter(d => d.hapStart < pass.end).slice(-1),
    ...sorted.filter(d => d.hapStart >= pass.end).slice(0, 1),
  ].map(departureSpan)
  return isTurned
    ? {
        inversion: true,
        start: either.reduce((most, d) => Math.max(most, d.start), -Infinity),
        end: either.reduce((least, d) => Math.min(least, d.end), Infinity),
        insertedBp: 0,
        deletedBp: 0,
        missingBp: 0,
        deletedSpans: [],
        own: pass,
        copiedFrom: [],
        repeats: false,
      }
    : undefined
}

// A contig that jumps forward over all of the region, which is gone from it,
// read with those of its records that lie in what it has instead
function skipping(
  d: Departure,
  records: readonly WalkRecord[],
  { lengths }: Reference,
  numbers: Numbered,
): Reading {
  const own = { start: d.hapStart, end: d.hapStart + d.ownBp }
  return facing(
    columnsOf(
      records
        .filter(
          ({ path }) =>
            (path.start ?? 0) >= own.start && (path.end ?? 0) <= own.end,
        )
        .toSorted((a, b) => (a.path.start ?? 0) - (b.path.start ?? 0)),
      numbers,
      lengths,
    ),
    { ref: d.leavePos, own: own.start },
    { ref: d.rejoinPos, own: own.end },
    d.leaveReversed,
    lengths,
  )
}

// How much of what a contig skips it has to have in place of it, in sequence the
// graph lacks, for that to be what it skips: an inversion the graph did not align
// is left out of it as a deletion is, and is about as long as what it turns
// round. The 37.2 kb skipped at GSTT2B with 6 bp in place of it are gone
const INSTEAD_SHARE = 1 / 4

// Whether what a contig has in place of the region may be the region, in
// sequence the graph lacks
function isUnaligned(
  { steps, left, right }: Reading,
  { lengths }: Reference,
  belowBp: number,
) {
  const seen = steps.node.reduce((sum, n) => sum + lengths[n]!, 0)
  const own = right.own - left.own
  const unseen = own - seen
  return (
    unseen >= belowBp &&
    unseen > own / 2 &&
    unseen >= INSTEAD_SHARE * (right.ref - left.ref)
  )
}

type Kinded = Change & { kind: StructureVariantKind }

interface Carried {
  haplotype: string
  change: Kinded
  stretch: ContigSpan
}

const bpOf = (spans: readonly Span[]) =>
  spans.reduce((sum, { start, end }) => sum + end - start, 0)

// How much of the reference is in one of two lists of stretches and not in the
// other, each in order with none over another
function apartBp(a: readonly Span[], b: readonly Span[]) {
  let shared = 0
  let j = 0
  for (const { start, end } of a) {
    while (j < b.length && b[j]!.end <= start) {
      j++
    }
    for (let k = j; k < b.length && b[k]!.start < end; k++) {
      shared += Math.min(end, b[k]!.end) - Math.max(start, b[k]!.start)
    }
  }
  return bpOf(a) + bpOf(b) - 2 * shared
}

// How far the reference in one's inserted sequence may be from the reference in
// another's for the two to be one variant: many small differences add up along a
// long one
const APART_SHARE = 1 / 10

// Whether two changes are one variant: alike to within the threshold, since a
// difference that size is left out anywhere else, and with the same reference
// put in, as far as the graph has it
function isAlike(a: Kinded, b: Kinded, { start, end }: Span, belowBp: number) {
  const near = (x: number, y: number) => Math.abs(x - y) < belowBp
  // an inversion that all of the region lies in is one here, wherever it ends
  const isAround = (c: Kinded) =>
    c.kind === 'inversion' && c.start <= start && c.end >= end
  return (
    a.kind === b.kind &&
    ((isAround(a) && isAround(b)) ||
      (near(a.start, b.start) && near(a.end, b.end))) &&
    near(a.insertedBp, b.insertedBp) &&
    near(a.deletedBp, b.deletedBp) &&
    apartBp(a.copiedFrom, b.copiedFrom) - Math.abs(a.missingBp - b.missingBp) <
      Math.max(belowBp, APART_SHARE * a.insertedBp)
  )
}

// How far two like changes are from each other in length, which is what is said
// of them, and in their ends
const lengthsApart = (a: Kinded, b: Kinded) =>
  Math.abs(a.insertedBp - b.insertedBp) + Math.abs(a.deletedBp - b.deletedBp)
const endsApart = (a: Kinded, b: Kinded) =>
  Math.abs(a.start - b.start) + Math.abs(a.end - b.end)

// The variants the haplotypes' changes are, each as the commonest of its
// changes has it, and each change with the nearest it is like. Taking the
// commonest first leaves nothing to the order the haplotypes are read in. Two
// like changes of one haplotype are two variants
function variantsOf(
  carried: readonly Carried[],
  region: Span,
  belowBp: number,
) {
  const exact = [
    ...groupBy(
      carried,
      ({ change: c }) =>
        `${c.kind} ${c.start} ${c.end} ${c.insertedBp} ${c.deletedBp}`,
    ),
  ]
    .flatMap(([place, there]) =>
      [
        ...groupBy(there, ({ change }) =>
          change.copiedFrom.map(({ start, end }) => `${start}-${end}`).join(),
        ),
      ].map(([copiedFrom, alike]) => ({
        key: `${place} ${copiedFrom}`,
        there: there.length,
        alike,
      })),
    )
    .sort(
      (a, b) =>
        b.there - a.there ||
        b.alike.length - a.alike.length ||
        (a.key < b.key ? -1 : 1),
    )
  const file = (leads: readonly Kinded[]) => {
    const variants = leads.map(lead => ({
      lead,
      carriers: new Map<string, Carried>(),
    }))
    for (const carrier of exact.flatMap(({ alike }) => alike)) {
      const { haplotype, change } = carrier
      const [nearest] = variants
        .filter(
          ({ lead, carriers }) =>
            !carriers.has(haplotype) && isAlike(lead, change, region, belowBp),
        )
        .sort(
          (a, b) =>
            lengthsApart(a.lead, change) - lengthsApart(b.lead, change) ||
            endsApart(a.lead, change) - endsApart(b.lead, change),
        )
      if (nearest) {
        nearest.carriers.set(haplotype, carrier)
      } else {
        variants.push({
          lead: change,
          carriers: new Map([[haplotype, carrier]]),
        })
      }
    }
    return variants.filter(({ carriers }) => carriers.size > 0)
  }
  // a second time, since a nearer one can be found after a change is filed
  return file(file([]).map(({ lead }) => lead))
}

/**
 * The haplotypes of a graph by structure: each difference of `belowBp` or more
 * from the reference, with how many haplotypes carry it, and each combination
 * of them, with how many have it. Read from each haplotype's own walk, so its
 * variants add up to its length but for the differences left out. Undefined for
 * a graph with no reference walk
 *
 * @category Figures
 */
export function haplotypeStructures(
  graph: Graph,
  belowBp: number,
): HaplotypeStructures | undefined {
  const walked = (graph.paths ?? []).filter(path => path.nodeIds.length > 0)
  const steps = recordSteps(graph, walked)
  const named = graph.referencePath ?? referenceWalkName(graph)
  const origin = named === undefined ? undefined : walkOriginName(graph, named)
  const records = walked.map((path, i) => ({ path, steps: steps?.[i] ?? [] }))
  const own = records.filter(
    ({ path }) => pathOrigin(path.name).name === origin,
  )
  const numbers = new Map(graph.nodes.map((node, i) => [node.id, i]))
  const [first] = own
  if (
    !steps ||
    !first ||
    own.length > 1 ||
    !first.path.nodeIds.every(id => isBackbone(graph.nodes[numbers.get(id)!]!))
  ) {
    return undefined
  }
  const reference = referenceOf(first, graph.nodes, numbers)
  const byHaplotype = groupBy(
    records
      .filter(record => record !== first)
      .flatMap(({ path, steps: said }) =>
        (path.members ?? [path.name]).map(name => ({
          path: { ...path, name },
          steps: said,
        })),
      ),
    ({ path }) => haplotypeOf(path.name),
  )
  const { departures } = graph
  const departed = groupBy(
    (departures?.names ?? []).map((_, k) => departureAt(departures!, k)),
    ({ name }) => haplotypeOf(name),
  )
  const isOver = (d: Departure) => {
    const { start, end } = departureSpan(d)
    return start <= reference.start && end >= reference.end
  }
  const notCounted: NotCounted[] = []
  const carried: Carried[] = []
  const regionSpans: RegionSpan[] = []
  for (const haplotype of new Set([
    ...byHaplotype.keys(),
    ...departed.keys(),
  ])) {
    const contigs = groupBy(byHaplotype.get(haplotype) ?? [], contigOf)
    const over = groupBy(
      (departed.get(haplotype) ?? []).filter(isOver),
      d => pathOrigin(d.name).name,
    )
    const read = [...new Set([...contigs.keys(), ...over.keys()])].map(name => {
      const held = contigs.get(name) ?? []
      const jumps = over.get(name) ?? []
      const passes = passesOf(
        held.flatMap(
          record => pieceOf(record, reference, numbers, belowBp) ?? [],
        ),
      ).map(pass => ({
        onBp: pass.reduce((sum, { onBp }) => sum + onBp, 0),
        reading: crossing(pass, reference, numbers),
      }))
      const readings = passes.flatMap(({ reading }) => reading ?? [])
      // what a contig jumps over has no more of the region than its pass has
      const skip = readings.length === 0 ? skipOf(jumps) : undefined
      const reading = skip
        ? skipping(skip, held, reference, numbers)
        : readings[0]
      const isUnseen =
        skip !== undefined && isUnaligned(reading!, reference, belowBp)
      return {
        name,
        reading,
        jumps: skip ? [] : jumps,
        isUnseen,
        // it is here and does not cross once: one here for less than the
        // threshold makes no difference
        isAstray:
          isUnseen ||
          readings.length > 1 ||
          passes.some(pass => !pass.reading && pass.onBp >= belowBp),
      }
    })
    const found = read.flatMap(({ name, reading, jumps }) => {
      if (!reading) {
        return []
      }
      const { left, right, against } = reading
      const stretch = ({ start, end }: Span) =>
        // from 0, since -0 is not 0 to all that reads it
        against ? { start: 0 - end, end: 0 - start } : { start, end }
      const whole = stretch({ start: left.own, end: right.own })
      const around = enclosing(jumps, whole, against)
      const { changes, kept } = walkChanges(
        reading.steps,
        reference,
        left,
        right,
        belowBp,
      )
      return [
        {
          contig: panSNContig(name),
          whole,
          reading,
          kept: kept.map(({ start, end, from, to }): KeptSpan => {
            const there = stretch({
              start: Math.min(from, to),
              end: Math.max(from, to),
            })
            return {
              start,
              end,
              contigStart: there.start,
              contigEnd: there.end,
              reversed: from > to !== against,
            }
          }),
          changes: [
            ...(around ? [{ ...around, stretch: whole }] : []),
            ...changes.map(change => ({
              ...change,
              stretch: {
                ...stretch(change.own),
                ...(change.inversion || change.insertedBp < belowBp
                  ? {}
                  : { steps: stepsIn(reading, change.own, reference.lengths) }),
              },
            })),
          ].map(change => ({ ...change, kind: kindOf(change, belowBp) })),
        },
      ]
    })
    const [one, ...others] = found
    // an assembly can hold a stretch on two contigs, which says one thing where
    // they agree
    if (
      one &&
      !read.some(({ isAstray }) => isAstray) &&
      others.every(
        ({ changes }) =>
          changes.length === one.changes.length &&
          changes.every((c, i) =>
            isAlike(c, one.changes[i]!, reference, belowBp),
          ),
      )
    ) {
      const { contig, whole, reading, kept } = one
      regionSpans.push({
        haplotype,
        contig,
        ...whole,
        reversed: reading.against,
        referenceSpan: { start: reading.left.ref, end: reading.right.ref },
        kept,
      })
      for (const { stretch, ...change } of one.changes) {
        carried.push({
          haplotype,
          change,
          stretch: { haplotype, contig, ...stretch },
        })
      }
    } else if (haplotype !== haplotypeOf(first.path.name)) {
      const isHere = (bp: number) => bp > reference.start && bp < reference.end
      const isEnd = (departed.get(haplotype) ?? []).some(
        d =>
          departureKind(d) === 'switch' &&
          isHere(d.leavePos) !== isHere(d.rejoinPos),
      )
      notCounted.push({
        haplotypeName: haplotype,
        ...(isEnd
          ? { because: 'inversionEnd' }
          : read.some(({ isUnseen }) => isUnseen)
            ? { because: 'unaligned' }
            : {}),
      })
    }
  }

  const found = variantsOf(carried, reference, belowBp)
    .map(({ lead, carriers }) => {
      const {
        kind,
        start,
        end,
        insertedBp,
        deletedBp,
        missingBp,
        deletedSpans,
        copiedFrom,
      } = lead
      return {
        names: new Set(carriers.keys()),
        variant: {
          kind,
          start,
          end,
          insertedBp,
          deletedBp,
          missingBp,
          deletedSpans,
          copiedFrom,
          contigSpans: [...carriers.values()].map(({ stretch }) => stretch),
        },
      }
    })
    .sort(
      (a, b) =>
        b.names.size - a.names.size || a.variant.start - b.variant.start,
    )
  const netOf = new Map<string, number>()
  for (const { haplotype, change } of carried) {
    netOf.set(haplotype, (netOf.get(haplotype) ?? 0) + netBp(change))
  }
  const near = (a: number, b: number) => Math.abs(a - b) < belowBp
  const variants = found.map(({ names, variant }): StructureVariant => {
    const net = netBp(variant)
    const offset =
      Math.abs(net) >= belowBp &&
      found.some(
        other =>
          near(netBp(other.variant), -net) &&
          [...names].some(name => other.names.has(name)),
      )
    return {
      ...variant,
      haplotypes: names.size,
      haplotypeNames: [...names],
      ...(offset
        ? {
            netChangedHaplotypes: [...names].filter(
              name => Math.sign(net) * netOf.get(name)! >= belowBp,
            ).length,
          }
        : {}),
    }
  })
  const combinations = [
    ...groupBy(regionSpans, ({ haplotype }) =>
      found.flatMap(({ names }, i) => (names.has(haplotype) ? [i] : [])).join(),
    ),
  ]
    .map(([key, held]) => ({
      haplotypeNames: held.map(({ haplotype }) => haplotype),
      haplotypes: held.length,
      variantIndexes: key === '' ? [] : key.split(',').map(Number),
    }))
    .sort(
      (a, b) =>
        b.haplotypes - a.haplotypes ||
        a.variantIndexes.length - b.variantIndexes.length ||
        (a.variantIndexes[0] ?? 0) - (b.variantIndexes[0] ?? 0),
    )
  return {
    refName: reference.refName,
    start: reference.start,
    end: reference.end,
    belowBp,
    haplotypes: regionSpans.length,
    variants,
    combinations,
    notCounted,
    regionSpans,
  }
}
