import { bpLabel, foldGraph } from '@jbrowse/graph-fold'

import { foldedSitesOf } from './foldedSites'
import { departureTable } from './gfa/departures'
import { linkKey } from './gfa/linkKey'
import { END_KINDS } from './gfa/walkRuns'
import { referenceWalkName } from './layout/walkRowRuns'
import { panSNContig, panSNFields } from './pansn'
import { pathOrigin, walkOriginName } from './pathAnchoring'
import { loadGraph } from './pipeline'
import { carriersBySite, siteCarriers } from './siteCarriers'
import { siteEncodingOf } from './siteEncoding'
import { stepVisits } from './stepVisits'
import { threadCount, threadLabel } from './threadKey'
import { pushTo } from './util/groups'
import { maxOf, minOf } from './util/minMax'

import type { GraphTables } from './gfa/graphTables'
import type { EndKind, PathEnd, PathEnds } from './gfa/walkRuns'
import type { FoldStep } from './grammar/spec'
import type { OwnRows } from './siteCarriers'
import type { SiteEncoding } from './siteEncoding'
import type { Graph, GraphEdge, GraphPath, SiteLength } from './types'
import type { WalkLayer } from './walkEncoding'
import type {
  Branch,
  Folded,
  FoldedNode,
  FoldedStep,
  FoldedWalk,
  WalkEnds,
} from '@jbrowse/graph-fold'

// A graph with walks at a size no pane can show step by step: graph-fold
// merges every difference under `belowBp` into the reference and reroutes each
// walk, and the walks that then take the same route are one path, a thread,
// which carries how many haplotypes take it. What each thread skips or adds is
// drawn; what that means against the reference is not written on the graph
// (graphLabels.ts), and `threadEvents` hands a host what the fold kept there,
// as data and not as words.

// A walk record a fold takes: its name as a path, its haplotype, where it
// starts on its contig, where it ends there if the record states it, and the
// contig its joined records part by (joinRecords)
export interface ThreadWalk {
  name: string
  haplotype: string
  start: number
  end?: number
  // bp of its contig between records joined into it that step no node here
  unalignedBp?: number
}

export interface ThreadTrack extends ThreadWalk {
  sequence: string[]
  indexOfFirstBase?: number
}

const stepped = (steps: (string | undefined)[]): steps is string[] =>
  steps.every(step => step !== undefined)

// Each walk record's steps as graph-fold names them, or undefined where the
// graph does not say which way a record reads one of its steps: a node's id
// carries the way it is drawn, not the way a walk reads it, which the step's
// own visit states (stepVisits.ts)
function recordSteps(graph: Graph, walked: readonly GraphPath[]) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const visits = graph.pathVisits
  const reversedNames = new Map<string, string>()
  const reversedName = (name: string) => {
    let reversed = reversedNames.get(name)
    if (reversed === undefined) {
      reversed = `-${name}`
      reversedNames.set(name, reversed)
    }
    return reversed
  }
  const visited = visits && stepVisits(visits, walked, id => byId.get(id)?.name)
  const steps =
    visits &&
    walked.map((path, p) =>
      path.nodeIds.map((id, i) => {
        const node = byId.get(id)
        const at = visited?.[p]?.[i] ?? -1
        return node && at >= 0
          ? visits.reversed[at]
            ? reversedName(node.name)
            : node.name
          : undefined
      }),
    )
  return steps?.every(stepped) ? steps : undefined
}

// The haplotype a walk record is of: `sample#hap` of a PanSN name, else the
// name less any range, so the pieces of one haplotype count once
export const haplotypeOf = (name: string) => {
  const origin = pathOrigin(name).name
  const fields = panSNFields(origin)
  return fields ? `${fields.sample}#${fields.haplotype}` : origin
}

// A haplotype as a hover or key names it: `sample#hap`, and the sample alone
// for haplotype 0, which PanSN gives a reference or a haploid assembly
export const haplotypeName = (name: string) => {
  const haplotype = haplotypeOf(name)
  return haplotype.endsWith('#0') ? haplotype.slice(0, -2) : haplotype
}

// What a thread's haplotypes each differ by from its drawn route, in
// differences under the fold's threshold, which the drawing leaves out
export function foldedAwayAmount({ min, max }: { min: number; max: number }) {
  const least = bpLabel(min)
  const most = bpLabel(max)
  return max === 0
    ? undefined
    : min === max
      ? most
      : least === most
        ? `about ${most}`
        : `${least} to ${most}`
}

export function foldedAwayText(
  count: number,
  spread: { min: number; max: number },
) {
  const amount = foldedAwayAmount(spread)
  return `${threadCount({ count })}: ${amount === undefined ? 'no smaller differences' : `${amount} of smaller differences not drawn, in each`}`
}

// How many nodes the reference the fold reads passes more than once: the
// graph's `revisited` where that reference is the graph's first walk, which a
// walk file's header and `revisitedCount` count for, and any it passes twice
// here, so a graph anchored on another walk is gated on that walk's own
function referenceRevisits(graph: Graph, reference: string | undefined) {
  const paths = graph.paths ?? []
  const passes = new Map<string, number>()
  for (const path of paths) {
    if (pathOrigin(path.name).name === reference) {
      for (const id of path.nodeIds) {
        passes.set(id, (passes.get(id) ?? 0) + 1)
      }
    }
  }
  const here = [...passes.values()].filter(n => n > 1).length
  const stated =
    paths[0] && pathOrigin(paths[0].name).name === reference
      ? (graph.revisited ?? 0)
      : 0
  return stated > here ? stated : here
}

// graph-fold's ends of walks in fold order, each record's own
function foldEnds(rows: readonly PathEnds[]) {
  const table = (side: 'before' | 'after') => ({
    kinds: Uint8Array.from(rows, row => END_KINDS.indexOf(row[side].kind)),
    pos: Float64Array.from(rows, row => row[side].pos),
    reversed: Uint8Array.from(rows, row => (row[side].reversed ? 1 : 0)),
    ownBp: Float64Array.from(rows, row => row[side].ownBp),
    missingBp: Float64Array.from(rows, row => row[side].missingBp),
  })
  return { before: table('before'), after: table('after') }
}

// What lies past walk `w`'s end on `side`, as graph-fold's ends state it
export interface WalkEnd {
  kind: EndKind
  ownBp: number
  missingBp: number
}

export function walkEndAt(
  ends: WalkEnds | undefined,
  w: number,
  side: 'before' | 'after',
): WalkEnd | undefined {
  const table = ends?.[side]
  const at = table?.kinds[w]
  const kind = typeof at === 'number' ? END_KINDS[at] : at
  return table && kind
    ? { kind, ownBp: table.ownBp[w]!, missingBp: table.missingBp[w]! }
    : undefined
}

// What a walk with no step on the reference has past its ends: nothing
// known, so nothing is said of them
const UNSTATED: PathEnd = {
  kind: 'edge',
  pos: Number.NaN,
  reversed: false,
  ownBp: Number.NaN,
  missingBp: 0,
}

// The ends of `paths`, the reference's first, where a walk-file cut states
// them against `reference`
function pathEnds(paths: readonly GraphPath[], reference: string | undefined) {
  return reference !== undefined && paths[0]?.ends?.refName === reference
    ? foldEnds(
        paths.map(path =>
          path.ends?.refName === reference
            ? path.ends
            : { refName: reference, before: UNSTATED, after: UNSTATED },
        ),
      )
    : undefined
}

interface FoldRecord {
  path: GraphPath
  steps: string[]
  // whether it opens or closes the walk record it was cut from
  head: boolean
  tail: boolean
  // the walk record it was cut from
  from: number
}

// Where a record's first step on the reference, or its last, meets the
// stretch past it, as a departure states the breakpoint: `pos` on the
// reference and whether the step runs against it
export interface ReferenceStep {
  pos: number
  against: boolean
}

// The stretch of a haplotype's contig between two of its walk records joined
// across a departure both state (recordJoin), from the first record's last
// step on the reference to the next's first, the departure's own bp, which a
// fold draws as a node of its length alone: the haplotype, and the bp of it
// the file holds no step of, the departure's `missingBp`; the rest is
// sequence in the graph, which the records step at their facing ends or the
// cut did not read
export interface ContigGap {
  name: string
  length: number
  haplotype: string
  missingBp: number
}

// Whether a walk's end is a hop to the next record of its contig that crosses
// nothing but its own `betweenBp` of sequence, which a fold under `belowBp`
// leaves out: no departure is stated there, or the one stated crosses a break
// between the contig's walk records (`missingBp`, bp the file holds no step
// of)
export const hopsTo = (
  end: Pick<PathEnd, 'kind' | 'missingBp'> | undefined,
  betweenBp: number,
  belowBp: number,
) =>
  betweenBp >= 0 &&
  betweenBp < belowBp &&
  (end === undefined ||
    end.kind === 'nowhere' ||
    (end.kind === 'elsewhere' && end.missingBp > 0))

// Whether `after`, a record's last end, and `before`, the next record's first,
// both state the one departure from the first record's `last` step on the
// reference to the next record's `first`: its place and strand at each end,
// its own bp and the bp of them the file holds no step of, where its own bp
// are `betweenBp`, what the two records hold off the reference at their
// facing ends and the contig between them. Where an end lies on a node the
// reference passes more than once its place is the writer's choice, which
// another pass would put elsewhere, so no departure is taken as stated there
export const departsAcross = (
  after: PathEnd | undefined,
  before: PathEnd | undefined,
  last: ReferenceStep | undefined,
  first: ReferenceStep | undefined,
  betweenBp: number,
) =>
  after?.kind === 'elsewhere' &&
  before?.kind === 'elsewhere' &&
  !after.placementChoice &&
  !before.placementChoice &&
  last !== undefined &&
  first !== undefined &&
  after.pos === first.pos &&
  after.reversed === first.against &&
  before.pos === last.pos &&
  before.reversed === last.against &&
  after.ownBp === before.ownBp &&
  after.missingBp === before.missingBp &&
  after.missingBp <= after.ownBp &&
  after.ownBp === betweenBp

// How a fold joins a record of a contig to the next one, facing it across
// `gapBp` of contig, where `betweenBp` is that and what the two hold off the
// reference at their facing ends: `hop` across less than `belowBp` (hopsTo),
// which the fold leaves out, as it leaves out a departure both ends state
// whose own bp are under it; `gap` across any gap, where both ends state the
// one departure from `last`, the first record's last step on the reference,
// to `first`, the next record's first, whose own bp are `betweenBp`, of
// `belowBp` or more (departsAcross); or not at all. A gap joined so is a node of its length
// alone between the records' facing steps, through which a walk deletes
// nothing. Both ends must state the departure, each the other record's step:
// where they disagree by 1 bp the records stay apart
export function recordJoin(
  {
    after,
    before,
    last,
    first,
  }: {
    after: PathEnd | undefined
    before: PathEnd | undefined
    last: ReferenceStep | undefined
    first: ReferenceStep | undefined
  },
  gapBp: number,
  betweenBp: number,
  belowBp: number,
): 'hop' | 'gap' | undefined {
  const across =
    gapBp > 0 && departsAcross(after, before, last, first, betweenBp)
  return (hopsTo(after, betweenBp, belowBp) &&
    hopsTo(before, betweenBp, belowBp)) ||
    (across && betweenBp < belowBp)
    ? 'hop'
    : across
      ? 'gap'
      : undefined
}

// The node a joined gap is: the contig's name and the 1-based stretch of it
export const gapNodeName = (origin: string, start: number, end: number) =>
  `${origin}:${start + 1}-${end}`

// The records as one per stretch of contig a haplotype's records cover, every
// record but the reference's taken in contig order: a record whose own walk
// record closes on it and the next, a different walk record opening, both
// stepping the reference, are joined where the walk hops from one to the next
// (hopsTo) across less than `belowBp` of its own sequence off the reference,
// which graph-fold leaves out as it does any difference under `belowBp`: the
// bp of the contig between them and of the nodes off the reference at their
// facing ends. Such a gap is where an assembly's alignment to the graph broke
// and picked up a little further along (`gfa-to-tabix from-gaf` opens a new
// walk record where the alignment drifts 1 kb from the nodes), so the walks
// are one stretch of one contig; the contig between counts as `unalignedBp`.
// Records are joined too across any gap that both their facing ends state
// the walk departs across, its own bp what they hold off the reference at
// their facing ends and the contig between them (recordJoin): the departure's
// own sequence is then a node of its length alone between their facing steps
// on the reference, a ContigGap, length-only to graph-fold, in place of the
// steps off the reference at those ends. A part of an allele graph-fold would
// size by its steps alone, and cluster with alleles of that size, so the
// node holds the whole, as a runs fold, which has no steps, holds it. A departure that turns strand
// turns there, as an assembly read across an inversion does where its
// alignment broke at both breakpoints.
function joinRecords(
  records: readonly FoldRecord[],
  belowBp: number,
  offReference: (ids: readonly string[]) => number,
  onReference: (id: string) => boolean,
  referenceStep: (
    record: FoldRecord,
    side: 'first' | 'last',
  ) => ReferenceStep | undefined,
  gapName: (origin: string, start: number, end: number) => string | undefined,
) {
  const joined = records.map(record => ({ ...record, unalignedBp: 0 }))
  const gaps: ContigGap[] = []
  if (belowBp <= 0) {
    return { joined, gaps }
  }
  const byOrigin = new Map<string, number[]>()
  joined.forEach(({ path }, at) => {
    if (at > 0) {
      pushTo(byOrigin, pathOrigin(path.name).name, at)
    }
  })
  const steps = (ids: readonly string[]) => offReference(ids) >= 0
  const gone = new Set<number>()
  for (const held of byOrigin.values()) {
    held.sort(
      (a, b) => (joined[a]!.path.start ?? 0) - (joined[b]!.path.start ?? 0),
    )
    let into = held[0]!
    for (const at of held.slice(1)) {
      const last = joined[into]!
      const next = joined[at]!
      const ids = last.path.nodeIds
      const gap =
        last.path.end === undefined || next.path.start === undefined
          ? Number.NaN
          : next.path.start - last.path.end
      const betweenBp =
        offReference([...ids].reverse()) + gap + offReference(next.path.nodeIds)
      const facing =
        last.tail &&
        next.head &&
        last.from !== next.from &&
        gap >= 0 &&
        steps(ids) &&
        steps(next.path.nodeIds)
      const join = facing
        ? recordJoin(
            {
              after: last.path.ends?.after,
              before: next.path.ends?.before,
              last: referenceStep(last, 'last'),
              first: referenceStep(next, 'first'),
            },
            gap,
            betweenBp,
            belowBp,
          )
        : undefined
      // across a gap, the steps off the reference at the facing ends are of
      // the departure's own sequence, which the node holds whole: from the
      // first record's last step on the reference to the next's first
      const kept = ids.findLastIndex(onReference) + 1
      const from = next.path.nodeIds.findIndex(onReference)
      const name =
        join === 'gap'
          ? gapName(
              pathOrigin(last.path.name).name,
              last.path.end! - offReference([...ids].reverse()),
              next.path.start! + offReference(next.path.nodeIds),
            )
          : undefined
      if (join === 'hop' || name !== undefined) {
        const across = name === undefined ? [] : [name]
        const [lastIds, lastSteps, nextIds, nextSteps] =
          name === undefined
            ? [ids, last.steps, next.path.nodeIds, next.steps]
            : [
                ids.slice(0, kept),
                last.steps.slice(0, kept),
                next.path.nodeIds.slice(from),
                next.steps.slice(from),
              ]
        if (name !== undefined) {
          gaps.push({
            name,
            length: betweenBp,
            haplotype: haplotypeName(last.path.name),
            missingBp: last.path.ends!.after.missingBp,
          })
        }
        const ends = last.path.ends ?? next.path.ends
        const { end: _, ...lastPath } = last.path
        joined[into] = {
          path: {
            ...lastPath,
            nodeIds: [...lastIds, ...across, ...nextIds],
            ...(next.path.end === undefined ? {} : { end: next.path.end }),
            ...(ends === undefined
              ? {}
              : {
                  ends: {
                    ...ends,
                    before: last.path.ends?.before ?? UNSTATED,
                    after: next.path.ends?.after ?? UNSTATED,
                  },
                }),
          },
          steps: [...lastSteps, ...across, ...nextSteps],
          head: last.head,
          tail: next.tail,
          from: next.from,
          unalignedBp:
            last.unalignedBp +
            (name === undefined ? gap : 0) +
            next.unalignedBp,
        }
        gone.add(at)
      } else {
        into = at
      }
    }
  }
  return { joined: joined.filter((_, at) => !gone.has(at)), gaps }
}

// The graph as graph-fold reads it: every node's length, and each walk record
// as the node names it steps, `-` ahead of a step it reads reversed, the
// reference's record first, what lies past each record's ends where a
// walk-file cut states it against that reference, and how many records step
// nothing here and are left out; or why it cannot be read so. A record that
// steps a node placed on the reference that the reference's own record does
// not step here goes on along the reference past what was read, so it is cut
// there into pieces whose ends there are unstated, and a piece with no step on
// the reference's record is left out, as a read of its runs leaves it out.
// Records of one contig that a gap of at most `joinBelowBp` parts are one
// record, as are those a departure crosses a gap of the file's between
// (joinRecords): such a gap is a node of its length alone, `lengthOnly` to
// graph-fold.
export function threadFoldInput(graph: Graph, joinBelowBp = 0) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const reference = graph.referencePath ?? referenceWalkName(graph)
  const origin =
    reference === undefined ? undefined : walkOriginName(graph, reference)
  const paths = graph.paths ?? []
  const walked = paths.filter(path => path.nodeIds.length > 0)
  const referenceAt = walked.findIndex(
    path => pathOrigin(path.name).name === origin,
  )
  const first = walked[referenceAt]
  const firstNode = first && byId.get(first.nodeIds[0]!)
  const steps = first ? recordSteps(graph, walked) : undefined
  const order = [
    referenceAt,
    ...walked.flatMap((_, i) => (i === referenceAt ? [] : [i])),
  ]
  const refName = firstNode?.stable?.refName
  const stepsReference = new Set(first?.nodeIds)
  const elsewhere = (id: string) => {
    const stable = byId.get(id)?.stable
    return (
      stable?.rank === 0 &&
      stable.refName === refName &&
      !stepsReference.has(id)
    )
  }
  const pieced = (first ? order : []).map((i, at) => {
    const path = walked[i]!
    const named = steps?.[i] ?? []
    const bounds: [number, number][] = []
    let from = -1
    path.nodeIds.forEach((id, k) => {
      if (at > 0 && elsewhere(id)) {
        if (from >= 0) {
          bounds.push([from, k])
        }
        from = -1
      } else if (from < 0) {
        from = k
      }
    })
    if (from >= 0) {
      bounds.push([from, path.nodeIds.length])
    }
    const bpBefore = (k: number) =>
      path.nodeIds
        .slice(0, k)
        .reduce((bp, id) => bp + (byId.get(id)?.length ?? 0), 0)
    const whole =
      bounds.length === 1 &&
      bounds[0]![1] - bounds[0]![0] === path.nodeIds.length
    return whole
      ? [{ path, steps: named, head: true, tail: true, from: i }]
      : bounds
          .filter(([a, b]) =>
            path.nodeIds.slice(a, b).some(id => stepsReference.has(id)),
          )
          .map(([a, b]) => {
            const start = (path.start ?? 0) + bpBefore(a)
            const piece: GraphPath = {
              ...path,
              nodeIds: path.nodeIds.slice(a, b),
              start,
              end: start + bpBefore(b) - bpBefore(a),
              ...(path.ends === undefined
                ? {}
                : {
                    ends: {
                      ...path.ends,
                      before: a === 0 ? path.ends.before : UNSTATED,
                      after:
                        b === path.nodeIds.length ? path.ends.after : UNSTATED,
                    },
                  }),
            }
            return {
              path: piece,
              steps: named.slice(a, b),
              head: a === 0,
              tail: b === path.nodeIds.length,
              from: i,
            }
          })
  })
  // the bp of the nodes `ids` steps before its first step on the reference's
  // record, or -1 where it steps none of them
  const offReference = (ids: readonly string[]) => {
    let bp = 0
    for (const id of ids) {
      if (stepsReference.has(id)) {
        return bp
      }
      bp += byId.get(id)?.length ?? 0
    }
    return -1
  }
  // a record's first or last step on the reference, as cutEnds states its
  // breakpoint: the step's start where the walk enters it reading along the
  // reference or leaves it reading against, else its end
  const referenceStep = (
    { path, steps: named }: FoldRecord,
    side: 'first' | 'last',
  ): ReferenceStep | undefined => {
    const k =
      side === 'first'
        ? path.nodeIds.findIndex(id => stepsReference.has(id))
        : path.nodeIds.findLastIndex(id => stepsReference.has(id))
    const node = byId.get(path.nodeIds[k] ?? '')
    const stable = node?.stable
    if (!node || !stable || named[k] === undefined) {
      return undefined
    }
    const against = named[k].startsWith('-') !== (stable.strand === '-')
    return {
      pos:
        against === (side === 'last')
          ? stable.start
          : stable.start + node.length,
      against,
    }
  }
  const names = new Set(graph.nodes.map(node => node.name))
  const gapName = (contig: string, start: number, end: number) => {
    const name = gapNodeName(contig, start, end)
    return names.has(name) ? undefined : name
  }
  const { joined: records, gaps } = joinRecords(
    pieced.flat(),
    joinBelowBp,
    offReference,
    id => stepsReference.has(id),
    referenceStep,
    gapName,
  )
  return !first || !firstNode
    ? { reason: 'the graph has no reference walk' }
    : !steps
      ? { reason: 'the graph does not say which way its walks read each node' }
      : {
          nodes: [
            ...graph.nodes.map(node => ({
              name: node.name,
              sequenceLength: node.length,
            })),
            ...gaps.map(({ name, length }) => ({
              name,
              sequenceLength: length,
              lengthOnly: true,
            })),
          ],
          gaps,
          tracks: records.map(
            ({ path, steps: sequence, unalignedBp }, at): ThreadTrack => ({
              name: path.name,
              haplotype: haplotypeOf(path.name),
              start: path.start ?? 0,
              ...(path.end === undefined ? {} : { end: path.end }),
              ...(unalignedBp > 0 ? { unalignedBp } : {}),
              sequence,
              ...(at === 0
                ? {
                    indexOfFirstBase:
                      firstNode.stable?.start ?? first.start ?? 0,
                  }
                : {}),
            }),
          ),
          refName: firstNode.stable?.refName ?? pathOrigin(first.name).name,
          referencePath: reference,
          ends: pathEnds(
            records.map(({ path }) => path),
            reference,
          ),
          referenceRevisits: referenceRevisits(graph, origin),
          referenceGoesOn: {
            start: (first.trimmedBefore ?? 0) > 0,
            end: (first.trimmedAfter ?? 0) > 0,
          },
          stepless:
            paths.length -
            walked.length +
            pieced.filter(pieces => pieces.length === 0).length,
        }
}

type FoldedThreads = Folded<ThreadWalk>

// whether the reference's sequence leads on past the first and the last base
// of the stretch a fold drew of it, which the read holds steps of
export interface ReferenceGoesOn {
  start: boolean
  end: boolean
}

// Where each walk a thread holds lies on its contig, by its name without a
// range suffix: from its first record's start to its last record's end, where
// every record states an end
function memberSpansOf(records: readonly ThreadWalk[]) {
  const byOrigin = new Map<string, ThreadWalk[]>()
  for (const record of records) {
    pushTo(byOrigin, pathOrigin(record.name).name, record)
  }
  return Object.fromEntries(
    [...byOrigin].flatMap(
      ([origin, held]): [string, { start: number; end: number }][] => {
        const ends = held.flatMap(({ end }) => (end === undefined ? [] : [end]))
        return ends.length === held.length
          ? [
              [
                origin,
                {
                  start: minOf(held.map(({ start }) => start)),
                  end: maxOf(ends),
                },
              ],
            ]
          : []
      },
    ),
  )
}

// Each folded track as a thread: its name, the start and contig of its first
// record, its end where it is that one record and the record states it, and
// the names of its walks, from the records the fold took (`tracks`, in its input order). A record whose haplotype contig
// has other records here is one piece of it, and its name says which, since
// two threads of one name would be lifted as two pieces of one walk; the
// reference's record keeps its own
function threadsOfFold(fold: FoldedThreads, tracks: readonly ThreadWalk[]) {
  const origins = tracks.map(track => pathOrigin(track.name).name)
  const records = new Map<string, number[]>()
  origins.forEach((origin, i) => {
    records.set(origin, [...(records.get(origin) ?? []), i])
  })
  const recordName = (i: number) => {
    const same = records.get(origins[i]!)!
    const piece =
      [...same]
        .sort((a, b) => tracks[a]!.start - tracks[b]!.start || a - b)
        .indexOf(i) + 1
    return i === 0 || same.length === 1
      ? tracks[i]!.name
      : `${origins[i]} piece ${piece}`
  }
  const onTrack = fold.tracks.map((): number[] => [])
  fold.walks.forEach((walk, i) => {
    onTrack[walk.track]?.push(i)
  })
  const piecesOf = new Map<string, number>()
  for (const { haplotype } of tracks) {
    piecesOf.set(haplotype, (piecesOf.get(haplotype) ?? 0) + 1)
  }
  return onTrack.map(held => {
    const first = held[0] ?? 0
    return {
      name: recordName(first),
      start: tracks[first]?.start ?? 0,
      end: held.length === 1 ? tracks[first]?.end : undefined,
      contig: panSNContig(pathOrigin(tracks[first]?.name ?? '').name),
      members: [...new Set(held.map(i => tracks[i]!.name))],
      memberSpans: memberSpansOf(held.map(i => tracks[i]!)),
      haplotypes: [...new Set(held.map(i => tracks[i]!.haplotype))],
      held,
      pieces:
        held.length === 1 ? (piecesOf.get(tracks[first]!.haplotype) ?? 1) : 1,
    }
  })
}

// The threads in the order their lanes lie: the reference, then the rest from
// the one that walks the most of the folded nodes' bp to the one that walks
// the least, so a thread that skips a block lies under those that walk it and
// its link round the block crosses none of them
function laneOrder(fold: FoldedThreads) {
  const lengthOf = new Map(
    fold.nodes.map(node => [node.name, node.sequenceLength]),
  )
  const walked = fold.tracks.map(track =>
    track.sequence.reduce(
      (bp, step) =>
        bp + (lengthOf.get(step) ?? lengthOf.get(step.slice(1)) ?? 0),
      0,
    ),
  )
  return fold.tracks
    .map((_, t) => t)
    .sort(
      (a, b) =>
        Number(b === 0) - Number(a === 0) ||
        walked[b]! - walked[a]! ||
        fold.tracks[b]!.haplotypes - fold.tracks[a]!.haplotypes ||
        a - b,
    )
}

// Each length the haplotypes of `held` have at a site, in order, with how
// many have it and of those how many have no longer one there
function siteLengthsOf(held: readonly { haplotype: string; length: number }[]) {
  const longest = new Map<string, number>()
  const having = new Map<number, Set<string>>()
  for (const { haplotype, length } of held) {
    longest.set(haplotype, Math.max(longest.get(haplotype) ?? 0, length))
    having.set(length, (having.get(length) ?? new Set()).add(haplotype))
  }
  return [...having]
    .sort(([a], [b]) => a - b)
    .map(([length, haplotypes]): SiteLength => ({
      length,
      haplotypes: haplotypes.size,
      longest: [...haplotypes].filter(h => longest.get(h) === length).length,
    }))
}

const sideOf = (sides: ReadonlySet<'start' | 'end'>) =>
  sides.size > 1 ? 'both' : sides.has('start') ? 'start' : 'end'

// The Graph of a fold of `tracks`: a node per folded node, the reference's
// placed on `refName` at their bp, a link per step two threads' consecutive
// nodes make, and a path per thread that counts its haplotypes, each once
// however many of its walks it holds. A node's depth is the haplotypes whose
// threads step it and that walk 1 bp of it or more, of the reference in the
// read, whichever way they read it, or of their own sequence wherever it lies,
// and all that step it where it is of 0 bp. A link's passes are the haplotypes
// whose threads step it and that walk 1 bp or more of the node on each side of
// it the way the thread does, or step it where it is of 0 bp, each once
// however many of its walks or passes do
export function foldedGraph(
  fold: FoldedThreads,
  {
    name,
    refName,
    referencePath,
    tracks,
    stepless = 0,
    departing = [],
    sites,
    foldedSites,
    encoding,
    ownRuns,
    referenceGoesOn,
    gaps = [],
    endOf,
  }: {
    name: string
    refName: string
    referencePath?: string
    tracks: readonly ThreadWalk[]
    // the stretches of contig between joined records, each folded as a
    // length-only node of its name (joinRecords)
    gaps?: readonly ContigGap[]
    // what lies past each walk's ends, the walk by its index in `tracks`
    endOf?: (walk: number, side: 'before' | 'after') => WalkEnd | undefined
    stepless?: number
    departing?: readonly string[]
    sites?: FoldStep['sites']
    foldedSites?: { count: number; common: number }
    encoding?: SiteEncoding
    ownRuns?: OwnRows
    // the sides on which the read holds the reference's steps past the
    // stretch it drew, so its sequence leads on outside the loaded region
    referenceGoesOn?: ReferenceGoesOn
  },
): Graph {
  const siteEncoding = siteEncodingOf(encoding)
  const plain = siteEncoding.strokeWidth?.field === 'haplotypes'
  const index = new Map(fold.nodes.map((node, i) => [node.name, i]))
  const opened = (node: FoldedNode) =>
    sites === 'open' ||
    (sites ?? []).some(
      site =>
        site.leaves === node.site?.leaves && site.rejoins === node.site.rejoins,
    )
  const banded = (node: FoldedNode) =>
    node.kind === 'branch' && node.cluster !== undefined && !opened(node)
  const lengthOf = new Map(
    fold.nodes.map(node => [node.name, node.sequenceLength]),
  )
  // the steps of each walk's thread over a node the walk itself reads
  // otherwise: in `links`, none of it the thread's way, so it takes no link
  // there; in `nodes`, none of it either way; in `turned`, more of it the other
  // way, as an inversion under the threshold is
  const stepsWhere = (differs: (step: FoldedStep, length: number) => boolean) =>
    fold.walks.map(
      walk =>
        new Set(
          walk.steps.flatMap(step =>
            differs(step, lengthOf.get(step.node) ?? Infinity)
              ? [step.step]
              : [],
          ),
        ),
    )
  // A node of 0 bp, where a walk leaves the window with nothing of its own
  // there, has no bp to walk: a walk that steps it is on it
  const off = {
    links: stepsWhere((step, length) => length > 0 && step.skippedBp >= length),
    nodes: stepsWhere(
      (step, length) =>
        length > 0 && step.skippedBp - (step.passedBp ?? 0) >= length,
    ),
    turned: stepsWhere((step, length) => {
      const turned = step.turnedBp ?? 0
      const on = length - step.skippedBp - step.clippedBp + (step.passedBp ?? 0)
      return turned > on - turned
    }),
  }
  const threads = threadsOfFold(fold, tracks)
  const lanes = laneOrder(fold).map(t => ({
    track: fold.tracks[t]!,
    thread: threads[t]!,
  }))
  const steps: number[] = []
  const reversed: number[] = []
  const offsets = [0]
  const linked = new Map<string, number>()
  const linkHaplotypes: Set<string>[] = []
  const through = new Map<number, Set<string>>()
  const against = new Map<number, Set<string>>()
  const from: number[] = []
  const to: number[] = []
  const strands: number[] = []
  const starts: number[] = []
  const ends: number[] = []
  for (const { track, thread } of lanes) {
    let before = -1
    for (const i of track.sequence.keys()) {
      const step = track.sequence[i]!
      const back = step.startsWith('-') && !index.has(step)
      const node = index.get(back ? step.slice(1) : step)!
      if (before >= 0) {
        const previous = steps.at(-1)!
        const strand = reversed.at(-1)! | (back ? 2 : 0)
        const key = linkKey(
          `${previous}`,
          strand & 1 ? '-' : '+',
          `${node}`,
          back ? '-' : '+',
        )
        const link = linked.get(key) ?? from.length
        if (link === from.length) {
          linked.set(key, link)
          from.push(previous)
          to.push(node)
          strands.push(strand)
          linkHaplotypes.push(new Set())
        }
        for (const walk of thread.held) {
          if (!off.links[walk]?.has(before) && !off.links[walk]?.has(i)) {
            linkHaplotypes[link]!.add(tracks[walk]!.haplotype)
          }
        }
      }
      const onNode = through.get(node) ?? new Set<string>()
      const opposite = against.get(node) ?? new Set<string>()
      for (const walk of thread.held) {
        if (!off.nodes[walk]?.has(i)) {
          onNode.add(tracks[walk]!.haplotype)
          if (back !== off.turned[walk]!.has(i)) {
            opposite.add(tracks[walk]!.haplotype)
          }
        }
      }
      through.set(node, onNode)
      against.set(node, opposite)
      steps.push(node)
      reversed.push(back ? 1 : 0)
      before = i
    }
    offsets.push(steps.length)
    starts.push(thread.start)
    ends.push(thread.end ?? Number.NaN)
  }
  const tables: GraphTables = {
    nodes: {
      names: fold.nodes.map(node => node.name),
      lengths: Int32Array.from(fold.nodes, node =>
        banded(node) && node.cluster
          ? plain
            ? (node.cluster.groups?.at(-1)?.length ?? node.cluster.maxLength)
            : node.cluster.maxLength
          : node.sequenceLength,
      ),
      refs: Int32Array.from(fold.nodes, node =>
        node.kind === 'reference' ? 0 : -1,
      ),
      starts: Float64Array.from(fold.nodes, node => node.refStart ?? 0),
      ranks: Int32Array.from(fold.nodes, node =>
        node.kind === 'reference' ? 0 : 1,
      ),
      refNames: [refName],
    },
    links: {
      from: Int32Array.from(from),
      to: Int32Array.from(to),
      strands: Uint8Array.from(strands),
    },
    walks: {
      names: lanes.map(({ thread }) =>
        panSNFields(thread.name) ? thread.name : pathOrigin(thread.name).name,
      ),
      starts: Float64Array.from(starts),
      ends: Float64Array.from(ends),
      offsets: Int32Array.from(offsets),
      steps: Int32Array.from(steps),
      reversed: Uint8Array.from(reversed),
    },
    departures: departureTable(),
    revisited: 0,
  }
  const graph = loadGraph(tables, name, { referencePath })
  const collapsed = new Set(
    fold.nodes.flatMap(node => (banded(node) ? [node.name] : [])),
  )
  const groupsAt = (node: string) =>
    fold.nodes[index.get(node) ?? -1]?.cluster?.groups ?? []
  const offGroup = (node: string, own: number) =>
    plain
      ? Math.abs(
          own -
            (groupsAt(node).find(g => g.minLength <= own && own <= g.maxLength)
              ?.length ?? own),
        )
      : 0
  const awayOf = (walk: FoldedWalk) =>
    walk.steps.reduce(
      (bp, step) =>
        collapsed.has(step.node)
          ? bp -
            step.insertedBp -
            step.skippedBp +
            offGroup(
              step.node,
              (lengthOf.get(step.node) ?? 0) - step.skippedBp + step.insertedBp,
            )
          : bp,
      walk.insertedBp + walk.skippedBp,
    )
  const unalignedOf = (w: number) => tracks[w]?.unalignedBp ?? 0
  const awaySpread = (held: readonly number[]) => {
    const byHaplotype = new Map<string, number>()
    for (const w of held) {
      const haplotype = tracks[w]?.haplotype ?? ''
      byHaplotype.set(
        haplotype,
        (byHaplotype.get(haplotype) ?? 0) +
          awayOf(fold.walks[w]!) +
          unalignedOf(w),
      )
    }
    const amounts = [...byHaplotype.values()]
    return {
      min: amounts.reduce((a, b) => Math.min(a, b), Infinity),
      max: amounts.reduce((a, b) => Math.max(a, b), 0),
    }
  }
  const paths = (graph.paths ?? []).map((path, t): GraphPath => {
    const { track, thread } = lanes[t]!
    return {
      ...path,
      contig: thread.contig,
      count: track.haplotypes,
      members: thread.members,
      memberSpans: thread.memberSpans,
      variation: foldedAwayText(track.haplotypes, awaySpread(thread.held)),
      ...(thread.pieces > 1 ? { pieces: thread.pieces } : {}),
    }
  })
  const pathNameOf = (track: number) => {
    const thread = threads[track]?.name ?? ''
    return panSNFields(thread) ? thread : pathOrigin(thread).name
  }
  const visits = new Map<
    string,
    { haplotype: string; thread: string; length: number }[]
  >()
  fold.walks.forEach((walk, w) => {
    const differs = new Map(walk.steps.map(step => [step.step, step]))
    const haplotype = tracks[w]?.haplotype ?? ''
    const thread = pathNameOf(walk.track)
    fold.tracks[walk.track]?.sequence.forEach((step, s) => {
      const site =
        step.startsWith('-') && !index.has(step) ? step.slice(1) : step
      if (collapsed.has(site)) {
        const differ = differs.get(s)
        pushTo(visits, site, {
          haplotype,
          thread,
          length:
            (lengthOf.get(site) ?? 0) -
            (differ?.skippedBp ?? 0) +
            (differ?.insertedBp ?? 0),
        })
      }
    })
  })
  const bySite = ownRuns && carriersBySite(ownRuns)
  const drawnSpan = fold.nodes.reduce(
    (span, node) =>
      node.kind === 'reference' && node.refStart !== undefined
        ? {
            start: Math.min(span.start, node.refStart),
            end: Math.max(span.end, node.refStart + node.sequenceLength),
          }
        : span,
    { start: Infinity, end: -Infinity },
  )
  const threadLengthsOf = (site: string) => {
    const byThread = new Map<string, Set<number>>()
    for (const { thread, length } of visits.get(site) ?? []) {
      byThread.set(thread, (byThread.get(thread) ?? new Set()).add(length))
    }
    return Object.fromEntries(
      [...byThread].map(([thread, lengths]) => [
        thread,
        [...lengths].sort((a, b) => a - b),
      ]),
    )
  }
  const pastRead = new Set(
    fold.branches.flatMap(branch =>
      branch.beyond === undefined ? [] : branch.nodes,
    ),
  )
  const goesOn = new Map<string, Set<'start' | 'end'>>()
  const noteEnd = (step: string | undefined, first: boolean) => {
    const back = !!step?.startsWith('-') && !index.has(step)
    const node = step && (back ? step.slice(1) : step)
    if (node && pastRead.has(node)) {
      const sides = goesOn.get(node) ?? new Set<'start' | 'end'>()
      goesOn.set(node, sides.add(first !== back ? 'start' : 'end'))
    }
  }
  for (const { track } of lanes) {
    noteEnd(track.sequence[0], true)
    noteEnd(track.sequence.at(-1), false)
  }
  for (const node of fold.nodes) {
    const start = node.kind === 'reference' ? node.refStart : undefined
    if (start !== undefined) {
      const sides = goesOn.get(node.name) ?? new Set<'start' | 'end'>()
      if (referenceGoesOn?.start && start === drawnSpan.start) {
        goesOn.set(node.name, sides.add('start'))
      }
      if (
        referenceGoesOn?.end &&
        start + node.sequenceLength === drawnSpan.end
      ) {
        goesOn.set(node.name, sides.add('end'))
      }
    }
  }
  const idOf = new Map(graph.nodes.map(node => [node.name, node.id]))
  // each inversion event's stretch, by node id, and the haplotypes shown
  // aside from the reference's, which its count is of
  const shownHaplotypes =
    new Set(tracks.map(track => track.haplotype)).size -
    (tracks[0] === undefined ? 0 : 1)
  const inversions = fold.branches.flatMap((branch, event) =>
    branch.kind === 'inversion'
      ? [
          {
            event,
            ids: new Set(
              branch.nodes.flatMap(member => idOf.get(member) ?? []),
            ),
            first: idOf.get(branch.nodes[0] ?? ''),
            last: idOf.get(branch.nodes.at(-1) ?? ''),
            bp: branch.refEnd - branch.refStart,
          },
        ]
      : [],
  )
  // a link that turns strand with one end outside an inversion's stretch and
  // the other on the stretch's own edge: into it at the far end of its last
  // node, where a walk starts reading the stretch against the reference, out
  // of it at the near end of its first, where that reading leaves. A turn
  // that lands inside the stretch, as one of an overlapping inversion with
  // other ends does, is neither. The count is of the haplotypes that walk
  // the link, so it is of the turn drawn
  const inversionOf = (
    { from: a, to: b, fromStrand, toStrand }: GraphEdge,
    haplotypes: number,
  ) => {
    if (fromStrand === toStrand) {
      return undefined
    }
    for (const { event, ids, first, last, bp } of inversions) {
      if (ids.has(a) !== ids.has(b)) {
        const inside = ids.has(a) ? a : b
        const farEnd = ids.has(a) ? fromStrand === '+' : toStrand === '-'
        if (farEnd ? inside === last : inside === first) {
          return { event, into: farEnd, bp, haplotypes, of: shownHaplotypes }
        }
      }
    }
    return undefined
  }
  // the own bp of a departure past the window, on the node of 1 bp or more
  // the walk leaves the window by: the departure's own bp and the bp of them
  // the file lacks, from the end of the walk's record it leaves by, which may
  // be none. Under the threshold its node is of 0 bp and holds none of them
  const openOf = new Map<string, Omit<ContigGap, 'name'>[]>()
  fold.walks.forEach((walk, w) => {
    const sequence = fold.tracks[walk.track]?.sequence ?? []
    for (const side of ['before', 'after'] as const) {
      const step = side === 'before' ? sequence[0] : sequence.at(-1)
      const back = !!step?.startsWith('-') && !index.has(step)
      const node = step && (back ? step.slice(1) : step)
      const end = node && pastRead.has(node) ? endOf?.(w, side) : undefined
      if (
        node &&
        end?.kind === 'beyond' &&
        (lengthOf.get(node) ?? 0) > 0 &&
        end.ownBp > 0
      ) {
        pushTo(openOf, node, {
          haplotype: haplotypeName(tracks[w]?.name ?? ''),
          length: end.ownBp,
          missingBp: Math.min(end.missingBp, end.ownBp),
        })
      }
    }
  })
  // the stretches a node holds, itself or folded into it, of contig between
  // joined records and of a departure past the window, listed but for a
  // departure the file holds all of, and hollow where each haplotype walking
  // it lacks every stretch of its own there: its file holds less of each than
  // the fold's threshold, the least a fold draws, or none where that is 0. A
  // haplotype with two walks on the node, one of whose files holds its
  // stretch, is drawn
  const gapOf = new Map(gaps.map(gap => [gap.name, gap]))
  const notInFileOf = (
    nodeName: string,
    walkers: ReadonlySet<string> = new Set(),
  ) => {
    const members = [...new Set([nodeName, ...(fold.members[nodeName] ?? [])])]
    const joined = members.flatMap(member => {
      const gap = gapOf.get(member)
      return gap ? [gap] : []
    })
    const open = members.flatMap(member => openOf.get(member) ?? [])
    const held = [...joined, ...open]
    const listed = [...joined, ...open.filter(end => end.missingBp > 0)]
    const heldBelow = Math.max(fold.threshold, 1)
    const lacks = (walker: string) => {
      const own = held.filter(gap => gap.haplotype === haplotypeName(walker))
      return (
        own.length > 0 &&
        own.every(gap => gap.length - gap.missingBp < heldBelow)
      )
    }
    return listed.length === 0
      ? {}
      : {
          notInFile: listed.map(({ haplotype, length, missingBp }) => ({
            haplotype,
            bp: length,
            missingBp,
          })),
          ...(walkers.size > 0 && [...walkers].every(lacks)
            ? { placeholder: true as const }
            : {}),
        }
  }
  return {
    ...graph,
    nodes: graph.nodes.map(node => {
      const folded = fold.nodes[index.get(node.name) ?? -1]
      const cluster = folded?.cluster
      const replaces = folded?.replaces
      const opposite = against.get(index.get(node.name) ?? -1)
      return {
        ...node,
        depth: through.get(index.get(node.name) ?? -1)?.size ?? node.depth,
        walkedBy: [...(through.get(index.get(node.name) ?? -1) ?? [])].map(
          haplotypeName,
        ),
        ...(opposite?.size && folded?.kind === 'reference'
          ? { walkedAgainstBy: [...opposite] }
          : {}),
        members: fold.members[node.name] ?? [],
        ...(cluster
          ? {
              lengthSpan: {
                least: cluster.minLength,
                most: cluster.maxLength,
              },
            }
          : {}),
        ...(replaces
          ? { replaces: { start: replaces.refStart, end: replaces.refEnd } }
          : {}),
        ...(folded?.site && folded.kind === 'branch'
          ? {
              site: { ...folded.site },
              ...(bySite
                ? {
                    carriers: siteCarriers(
                      bySite,
                      folded.site,
                      {
                        least: cluster?.minLength ?? folded.sequenceLength,
                        most: cluster?.maxLength ?? folded.sequenceLength,
                      },
                      drawnSpan,
                    ),
                  }
                : {}),
            }
          : {}),
        ...(goesOn.has(node.name)
          ? { continuesPastRead: sideOf(goesOn.get(node.name)!) }
          : {}),
        ...notInFileOf(node.name, through.get(index.get(node.name) ?? -1)),
        ...(collapsed.has(node.name)
          ? {
              alleleLengths: siteLengthsOf(visits.get(node.name) ?? []),
              siteGroups: cluster?.groups ?? [],
              threadLengths: threadLengthsOf(node.name),
            }
          : {}),
      }
    }),
    edges: graph.edges.map((edge, i) => {
      const inversion = inversionOf(edge, linkHaplotypes[i]!.size)
      return {
        ...edge,
        ...(inversion ? { inversion } : {}),
        passes: linkHaplotypes[i]!.size,
      }
    }),
    paths,
    referencePath: graph.referencePath ?? referencePath,
    threadFold: {
      belowBp: fold.threshold,
      haplotypes: fold.haplotypes,
      walks: tracks.length,
      stepless,
      departing: [...new Set(departing)],
      sites,
      ...(foldedSites ? { foldedSites } : {}),
      encoding: siteEncoding,
    },
  }
}

// What a fold kept, as data and not as words: each event's kind, where it lies
// on the reference, the haplotypes and the threads that carry it and the nodes
// it is drawn as or between
export interface ThreadEvent {
  kind: Branch['kind']
  form: Branch['form']
  refStart: number
  refEnd: number
  haplotypes: number
  paths: string[]
  nodeIds: string[]
  from: string | undefined
  to: string | undefined
  // false where no node or link of the graph is the event, as for a walk
  // that ends inside the window
  anchored: boolean
  // only on a branch that continues past the window: where on the reference
  // its far breakpoint is, past refStart or refEnd, which stop at the window
  beyond?: number
}

// The fold's events over `graph`, foldedGraph's of the same fold of `tracks`
export function threadEvents(
  fold: FoldedThreads,
  tracks: readonly ThreadWalk[],
  graph: Pick<Graph, 'nodes'>,
): ThreadEvent[] {
  const idOf = new Map(graph.nodes.map(node => [node.name, node.id]))
  const threads = threadsOfFold(fold, tracks)
  return fold.branches.map(branch => ({
    kind: branch.kind,
    form: branch.form,
    refStart: branch.refStart,
    refEnd: branch.refEnd,
    haplotypes: branch.haplotypes,
    paths: branch.tracks.flatMap(t => threads[t]?.name ?? []),
    nodeIds: branch.nodes.flatMap(n => idOf.get(n) ?? []),
    from: branch.from === undefined ? undefined : idOf.get(branch.from),
    to: branch.to === undefined ? undefined : idOf.get(branch.to),
    anchored: branch.anchored,
    ...(branch.beyond === undefined ? {} : { beyond: branch.beyond }),
  }))
}

export type ThreadFoldResult =
  | { folded: true; graph: Graph; events: ThreadEvent[]; walks: ThreadWalk[] }
  | { folded: false; graph: Graph; reason: string }

// `graph` with every difference between its walks under `belowBp` merged into
// the reference and its walks as threads, or `graph` itself and why not
export function foldThreads(
  graph: Graph,
  belowBp: number,
  {
    cluster = true,
    sites,
    encoding,
  }: {
    cluster?: boolean
    sites?: FoldStep['sites']
    encoding?: SiteEncoding
  } = {},
): ThreadFoldResult {
  const unfolded = (reason: string): ThreadFoldResult => ({
    folded: false,
    graph,
    reason,
  })
  const input = belowBp > 0 ? threadFoldInput(graph, belowBp) : undefined
  const read = input?.reason === undefined ? input : undefined
  const fold =
    read &&
    foldGraph(read.nodes, read.tracks, {
      threshold: belowBp,
      cluster,
      openSites: sites === 'open' ? 'all' : [...(sites ?? [])],
      referenceRevisits: read.referenceRevisits,
      ends: read.ends,
    })
  const threads = (
    kept: FoldedThreads,
    {
      tracks,
      refName,
      referencePath,
      stepless,
      referenceGoesOn,
      gaps,
      ends,
    }: NonNullable<typeof read>,
  ): ThreadFoldResult => {
    const folded = foldedGraph(kept, {
      name: graph.name,
      refName,
      referencePath,
      tracks,
      gaps,
      endOf: (w, side) => walkEndAt(ends, w, side),
      stepless,
      departing: graph.departures?.names,
      sites,
      foldedSites: foldedSitesOf(kept),
      encoding,
      ownRuns: graph.departures,
      referenceGoesOn,
    })
    return {
      folded: true,
      graph: folded,
      events: threadEvents(kept, tracks, folded),
      walks: tracks.map(({ name, haplotype, start, end }) => ({
        name,
        haplotype,
        start,
        ...(end === undefined ? {} : { end }),
      })),
    }
  }
  return !input
    ? unfolded('nothing to fold')
    : !read || !fold
      ? unfolded(input.reason ?? 'nothing to fold')
      : fold.folded
        ? threads(fold, read)
        : unfolded(fold.reason)
}

// The threads a walk is on: the path of its name and each thread that holds
// one of its records, so a walk in pieces lights every thread its pieces took
export function threadsOf(graph: Pick<Graph, 'paths'>, walk: string) {
  const origin = pathOrigin(walk).name
  return (graph.paths ?? []).filter(
    path =>
      path.name === walk ||
      path.members?.some(member => pathOrigin(member).name === origin),
  )
}

// A host's picked walks as layers of a folded graph: each on its threads, a
// thread several picks share lifted once, in its first pick's colour, with
// every pick it holds as `picked`
export function threadLayers(
  graph: Pick<Graph, 'paths' | 'threadFold'>,
  layers: readonly WalkLayer[],
): WalkLayer[] {
  if (!graph.threadFold) {
    return [...layers]
  }
  const byThread = new Map<string, WalkLayer & { picked: string[] }>()
  const loose: WalkLayer[] = []
  for (const layer of layers) {
    const threads = threadsOf(graph, layer.walk)
    for (const thread of threads) {
      const held = byThread.get(thread.name)
      if (held) {
        held.picked.push(layer.walk)
      } else {
        byThread.set(thread.name, {
          ...layer,
          walk: thread.name,
          picked: [layer.walk],
        })
      }
    }
    if (threads.length === 0) {
      loose.push(layer)
    }
  }
  return [...byThread.values(), ...loose]
}

// What threadLayers' layers picked, by thread, for walkLift
export const threadPicks = (layers: readonly WalkLayer[]) =>
  new Map(
    layers.flatMap(layer => (layer.picked ? [[layer.walk, layer.picked]] : [])),
  )

// The threads through a node, for a hover: what a key calls each, what its
// haplotypes differ by under the fold, and the line a hover writes for it,
// which opens on its count so a lone haplotype's name does not read as one of
// a wider thread's listed above it
export function threadsThrough(
  graph: Pick<Graph, 'paths'>,
  nodeId: string,
  labelOf: (name: string) => string = name => name,
) {
  return (graph.paths ?? [])
    .filter(path => path.count !== undefined && path.nodeIds.includes(nodeId))
    .map(path => {
      const label = threadLabel(path, labelOf(path.members?.[0] ?? path.name))
      const count = path.count ?? 1
      return {
        name: path.name,
        label,
        count,
        variation: path.variation,
        line:
          count > 1
            ? (path.variation ?? label)
            : haplotypeName(path.members?.[0] ?? path.name),
      }
    })
}

// The events a node is drawn for, and those a link is: the step of the
// threads that leave out what lies between its two nodes
export const eventsAtNode = (events: readonly ThreadEvent[], nodeId: string) =>
  events.filter(event => event.nodeIds.includes(nodeId))

// The reference a branch that continues past the window stands in for, from
// its breakpoint inside the window to the far one past it
export const openBranchSpan = (
  events: readonly ThreadEvent[],
  nodeId: string,
) => {
  const open = eventsAtNode(events, nodeId).find(
    event => event.beyond !== undefined,
  )
  return open?.beyond === undefined
    ? undefined
    : {
        start: Math.min(open.refStart, open.beyond),
        end: Math.max(open.refEnd, open.beyond),
      }
}
