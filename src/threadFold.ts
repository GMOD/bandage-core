import {
  bpLabel,
  crossingHaplotypes,
  crossingWalks,
  haplotypesBesideReference,
  foldGraph,
} from '@jbrowse/graph-fold'

import { footBp, isLoadedBackbone } from './anchoredNodes'
import { foldedSitesOf } from './foldedSites'
import { countedN, departureTable } from './gfa/departures'
import { linkKey } from './gfa/linkKey'
import { END_KINDS } from './gfa/walkRuns'
import { groupDigits } from './graphLabels'
import { panSNContig, panSNFields } from './pansn'
import { haplotypeOf, pathOrigin, walkOriginName } from './pathAnchoring'
import { loadGraph } from './pipeline'
import { withSwapsWorded, withWalkedSwaps } from './rearrangements'
import { stepReferenceGaps } from './referenceGaps'
import { referenceWalkName } from './referenceWalk'
import { carriersBySite, siteCarriers } from './siteCarriers'
import { siteEncodingOf } from './siteEncoding'
import { movedText, routeLabel } from './skippedReference'
import { stepVisits } from './stepVisits'
import { threadCount, threadLabel } from './threadKey'
import { addTo, pushTo } from './util/groups'
import { maxOf, minOf } from './util/minMax'

import type { GraphTables } from './gfa/graphTables'
import type { EndKind, PathEnd, PathEnds } from './gfa/walkRuns'
import type { FoldStep } from './grammar/spec'
import type { ReferenceGaps } from './referenceGaps'
import type { OwnRows } from './siteCarriers'
import type { SiteEncoding } from './siteEncoding'
import type { MovedCopy } from './skippedReference'
import type {
  Graph,
  GraphEdge,
  GraphPath,
  HiddenSite,
  MemberMissing,
  SiteLength,
} from './types'
import type { WalkLayer } from './walkEncoding'
import type {
  Branch,
  FoldedNode,
  TotalsFolded,
  TotalsStep,
  TotalsWalk,
} from '@jbrowse/graph-fold'

// A graph with walks at a size no pane can show step by step: graph-fold
// merges every difference under `belowBp` into the reference and reroutes each
// walk, and the walks that then take the same route are one path, a thread,
// which carries how many haplotypes take it. What each thread skips or adds is
// drawn; what that means against the reference is not written on the graph
// (graphLabels.ts), and `threadEvents` hands a host what the fold kept there,
// as data and in words.

// What graph-fold joins. Sequence that walks have between the same two places on
// the reference, at lengths near each other, is one node: at AMY1 55 lengths from
// 75 to 77.9 kb, none on more than 13 haplotypes, were a loop each. A change the
// graph breaks into pieces, each under the threshold, stays apart: jb2hubs' rows
// beside the graph join departures by another rule, so a thread lit for "No
// change of 1 kb or more" would draw one
export const JOINS = { joinPieces: false, clusterJunctions: true } as const

// A walk record a fold takes: its name as a path, its haplotype, where it
// starts on its contig, where it ends there if the record states it, and the
// contig its joined records part by (joinRecords)
export interface ThreadWalk {
  name: string
  haplotype: string
  start: number
  end?: number
  // set where the read cut the walk and does not say at which base of its contig,
  // so that its start or its end is not exact
  unplaced?: true
  // bp of its contig between records joined into it that step no node here
  unalignedBp?: number
  // bp of its contig the graph lacks past its first and last steps, as the
  // departures there state them (missingPast)
  missingBefore?: number
  missingAfter?: number
  // and how many of those are N, a gap in its assembly
  nBefore?: number
  nAfter?: number
  // where it breaks off inside the window with nothing drawn past it
  // (breaksInside)
  breaks?: WalkBreak[]
  // reference its thread is drawn along and it does not walk, beside a run of N that
  // its skip runs into (walkReferenceGaps)
  crossed?: { start: number; end: number }[]
}

// Whether a walk's thread is drawn over all of a stretch that the walk skips
const crosses = ({ crossed }: ThreadWalk, start: number, end: number) =>
  start < end &&
  (crossed ?? []).some(span => span.start <= start && end <= span.end)

// A base of the reference, short of the window's edge, that a walk leaves for
// `missingBp` that the graph lacks, and breaks off at
export interface WalkBreak {
  at: number
  missingBp: number
  // set where the haplotype's assembly has a gap there
  nBp?: number
}

// Whether the contig past an end runs into a gap in the haplotype's assembly, a
// run of N. Its assembler knew the two sides were neighbours and not what lies
// between them, so no fold reads the contig on through one, however few its bp
export const isAssemblyGap = ({ nBp = 0 }: Pick<PathEnd, 'nBp'>) => nBp > 0

// `end`, marked `overBreak` where the walk rejoins the reference further on, across bp
// of its contig that the graph lacks. Those bp part two alignments, or one that
// Minigraph-Cactus clipped, and neither side has the other next to it, so nothing says
// that the reference between them is deleted, or that what the contig has there is in
// its place: the second side can lie on a copy the aligner took for the sequence there.
// In 189 of 447 such skips in 18 mouse assemblies the assembly has as many copies of
// what is skipped as the reference (gfa-to-tabix docs/walks-container/checks/copy-count).
// `from` is the base of the reference the walk leaves it at, or before its first step
// comes on to it at, and whether it reads it reversed there. A jump to the other strand
// is left as it is, though reference beside the inversion it opens or closes can still
// be named as deleted
export function withBrokenSkip(
  end: PathEnd,
  {
    side,
    from,
  }: {
    side: 'before' | 'after'
    from: { at: number; against: boolean } | undefined
  },
): PathEnd {
  if (!(end.missingBp > 0) || from === undefined) {
    return end
  }
  const upward = from.against !== (side === 'after')
  const skipped = upward ? end.pos - from.at : from.at - end.pos
  return end.reversed === from.against && skipped > 0
    ? { ...end, overBreak: true }
    : end
}

// What a walk record's end says the graph lacks of its contig past it: a
// departure's missing bp, which the contig runs on through to its next
// record, and none past an end that states no departure
const missingPast = (end: Pick<PathEnd, 'missingBp'> | undefined) =>
  end && Number.isFinite(end.missingBp) && end.missingBp > 0 ? end.missingBp : 0

// A track's missingBefore and missingAfter where its ends state any
export const missingAround = (
  before: Pick<PathEnd, 'missingBp' | 'nBp'> | undefined,
  after: Pick<PathEnd, 'missingBp' | 'nBp'> | undefined,
) => {
  const [missingBefore, missingAfter] = [
    missingPast(before),
    missingPast(after),
  ]
  return {
    ...(missingBefore > 0 ? { missingBefore } : {}),
    ...(missingAfter > 0 ? { missingAfter } : {}),
    ...(before?.nBp ? { nBefore: before.nBp } : {}),
    ...(after?.nBp ? { nAfter: after.nBp } : {}),
  }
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
export function recordSteps(graph: Graph, walked: readonly GraphPath[]) {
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

// The kind of a walk's end a fold under `belowBp` takes: its own, but for a
// departure past the window across a gap in the assembly (isAssemblyGap), one
// that skips reference across a break in the alignment (withBrokenSkip) or one
// of which the graph lacks `belowBp` or more, which nothing is drawn of. The
// graph holds no node for that sequence and does not say what it is, as between
// two records of a contig (recordJoin): at chr10:46.80 Mb the 0.5 to 1.1 Mb it
// lacks past the window are, in 28 of 29 haplotypes' own assemblies, GRCh38
// 46.84-47.50 Mb inverted, which a node off the reference would deny
export const foldedEndKind = (
  end: Pick<PathEnd, 'kind' | 'missingBp' | 'nBp' | 'overBreak'>,
  belowBp: number,
): EndKind =>
  end.kind === 'beyond' &&
  end.missingBp > 0 &&
  (end.missingBp >= belowBp || isAssemblyGap(end) || end.overBreak)
    ? 'elsewhere'
    : end.kind

// Where a walk breaks off inside the reference `drawn`, as `breaks`: each end at a
// gap in the assembly, each at a break that skips reference (withBrokenSkip), and each
// that departs past the window for `belowBp` or more that the graph lacks, from the
// base it leaves the reference at, `at`. One within `belowBp` of the end of the
// reference drawn differs there by less than the fold draws: at chr10:46.80 Mb 29
// haplotypes break off 247 bp short of it, past the region asked for
export function breaksInside(
  ends: readonly {
    end: Pick<PathEnd, 'kind' | 'missingBp' | 'nBp' | 'overBreak'> | undefined
    at: number | undefined
  }[],
  drawn: { start: number; end: number },
  belowBp: number,
): { breaks?: WalkBreak[] } {
  const breaks = ends.flatMap(({ end, at }) =>
    end &&
    at !== undefined &&
    at >= drawn.start + belowBp &&
    at <= drawn.end - belowBp &&
    (isAssemblyGap(end) ||
      end.overBreak ||
      (end.kind === 'beyond' && end.missingBp >= belowBp))
      ? [{ at, missingBp: end.missingBp, ...countedN(end.nBp) }]
      : [],
  )
  return breaks.length > 0 ? { breaks } : {}
}

// graph-fold's ends of walks in fold order, each record's own
function foldEnds(
  rows: readonly Pick<PathEnds, 'before' | 'after'>[],
  belowBp: number,
) {
  const table = (side: 'before' | 'after') => ({
    kinds: Uint8Array.from(rows, row =>
      END_KINDS.indexOf(foldedEndKind(row[side], belowBp)),
    ),
    pos: Float64Array.from(rows, row => row[side].pos),
    reversed: Uint8Array.from(rows, row => (row[side].reversed ? 1 : 0)),
    ownBp: Float64Array.from(rows, row => row[side].ownBp),
    missingBp: Float64Array.from(rows, row => row[side].missingBp),
  })
  return { before: table('before'), after: table('after') }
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
function pathEnds(
  paths: readonly GraphPath[],
  reference: string | undefined,
  belowBp: number,
) {
  return reference !== undefined && paths[0]?.ends?.refName === reference
    ? foldEnds(
        paths.map(path =>
          path.ends?.refName === reference
            ? path.ends
            : { refName: reference, before: UNSTATED, after: UNSTATED },
        ),
        belowBp,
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

// Whether a walk's end is a hop to the next record of its contig that crosses
// nothing but its own `betweenBp` of sequence, which a fold under `belowBp`
// leaves out: no departure is stated there, or the one stated crosses a break
// between the contig's walk records (`missingBp`, bp the file holds no step
// of) that is no gap in the assembly and skips no reference (withBrokenSkip)
export const hopsTo = (
  end: Pick<PathEnd, 'kind' | 'missingBp' | 'nBp' | 'overBreak'> | undefined,
  betweenBp: number,
  belowBp: number,
) =>
  betweenBp >= 0 &&
  betweenBp < belowBp &&
  (end === undefined ||
    end.kind === 'nowhere' ||
    (end.kind === 'elsewhere' &&
      end.missingBp > 0 &&
      !isAssemblyGap(end) &&
      !end.overBreak))

// How a fold joins a record of a contig to the next one, where `betweenBp` is
// the contig between them and what the two hold off the reference at their
// facing ends: `hop` across less than `belowBp` (hopsTo), which the fold
// leaves out as it does any difference that small, or not at all. A gap of
// `belowBp` or more always leaves the records apart, whichever way the walk
// turns across it: the graph holds no node for that sequence, so one link
// across it would read as the two ends touching in the haplotype. So
// HG02583#1 at GSTT1, with 15,804 bp of its own between a record read forward
// and one read reversed, and HG03017#2 at chr7:13,506,579, with 62.8 kb
// between two forward records, are each two pieces
export function recordJoin(
  {
    after,
    before,
  }: {
    after: PathEnd | undefined
    before: PathEnd | undefined
  },
  betweenBp: number,
  belowBp: number,
): 'hop' | undefined {
  return hopsTo(after, betweenBp, belowBp) && hopsTo(before, betweenBp, belowBp)
    ? 'hop'
    : undefined
}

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
// Records a gap of `belowBp` or more parts stay apart, whichever way the walk
// turns across it (recordJoin).
function joinRecords(
  records: readonly FoldRecord[],
  belowBp: number,
  offReference: (ids: readonly string[]) => number,
) {
  const joined = records.map(record => ({ ...record, unalignedBp: 0 }))
  if (belowBp <= 0) {
    return joined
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
      if (
        facing &&
        recordJoin(
          {
            after: last.path.ends?.after,
            before: next.path.ends?.before,
          },
          betweenBp,
          belowBp,
        ) === 'hop'
      ) {
        const ends = last.path.ends ?? next.path.ends
        const { end: _, ...lastPath } = last.path
        joined[into] = {
          path: {
            ...lastPath,
            nodeIds: [...last.path.nodeIds, ...next.path.nodeIds],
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
          steps: [...last.steps, ...next.steps],
          head: last.head,
          tail: next.tail,
          from: next.from,
          unalignedBp: last.unalignedBp + gap + next.unalignedBp,
        }
        gone.add(at)
      } else {
        into = at
      }
    }
  }
  return joined.filter((_, at) => !gone.has(at))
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
// Records of one contig that a gap of less than `belowBp` parts are one
// record (joinRecords).
export function threadFoldInput(
  graph: Graph,
  belowBp = 0,
  referenceGaps: ReferenceGaps = [],
) {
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
  // what follows reads one record of the reference and leaves out what steps
  // none of its nodes, which would lose all of a reference in pieces but one.
  // A record further off than the pieces are long is not a piece of this
  // stretch: it steps a repeat drawn here that the reference passes elsewhere
  const spanOf = (path: GraphPath) => {
    const start = path.start ?? 0
    const bp = path.nodeIds.reduce(
      (sum, id) => sum + (byId.get(id)?.length ?? 0),
      0,
    )
    return { start, end: path.end ?? start + bp, bp }
  }
  const near = (path: GraphPath) => {
    const [a, b] = [spanOf(first!), spanOf(path)]
    return Math.max(a.start - b.end, b.start - a.end) <= a.bp + b.bp
  }
  const referencePieces = walked.filter(
    path =>
      pathOrigin(path.name).name === origin &&
      (path === first ||
        (path.nodeIds.some(id => !stepsReference.has(id)) && near(path))),
  ).length
  if (referencePieces > 1) {
    return {
      reason: `the reference is in ${groupDigits(referencePieces)} walk records here, and a fold reads one`,
    }
  }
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
  const drawnReference = (first?.nodeIds ?? []).flatMap(id => {
    const node = byId.get(id)
    return node?.stable
      ? [{ start: node.stable.start, end: node.stable.start + node.length }]
      : []
  })
  const drawn = {
    start: minOf(drawnReference.map(({ start }) => start)),
    end: maxOf(drawnReference.map(({ end }) => end)),
  }
  // the nodes the reference's own record steps reversed, which a record that
  // steps them reversed too reads the way the reference does
  const reversedOnReference = new Set(
    first?.nodeIds.filter((_, k) => steps?.[referenceAt]?.[k]?.startsWith('-')),
  )
  // the base of the reference a record leaves it at past its last step on it,
  // or comes on to it at before its first, and whether it reads it reversed
  const leavesFrom = (
    { path, steps: sequence }: FoldRecord,
    side: 'before' | 'after',
  ) => {
    const k =
      side === 'before'
        ? path.nodeIds.findIndex(id => stepsReference.has(id))
        : path.nodeIds.findLastIndex(id => stepsReference.has(id))
    const id = path.nodeIds[k] ?? ''
    const node = byId.get(id)
    const against =
      (sequence[k]?.startsWith('-') ?? false) !== reversedOnReference.has(id)
    return node?.stable
      ? {
          at:
            node.stable.start +
            ((side === 'after') === !against ? node.length : 0),
          against,
        }
      : undefined
  }
  const withBrokenSkips = (record: FoldRecord): FoldRecord => {
    const { path } = record
    const { ends } = path
    const read = (side: 'before' | 'after', end: PathEnd) =>
      withBrokenSkip(end, { side, from: leavesFrom(record, side) })
    return ends && ends.refName === reference
      ? {
          ...record,
          path: {
            ...path,
            ends: {
              ...ends,
              before: read('before', ends.before),
              after: read('after', ends.after),
            },
          },
        }
      : record
  }
  const records = joinRecords(
    pieced.flat().map(withBrokenSkips),
    belowBp,
    offReference,
  )
  const ends = pathEnds(
    records.map(({ path }) => path),
    reference,
    belowBp,
  )
  const overGaps = stepReferenceGaps(
    records.map(record => record.steps),
    ends ??
      foldEnds(
        records.map(() => ({ before: UNSTATED, after: UNSTATED })),
        belowBp,
      ),
    {
      reference: (first?.nodeIds ?? []).flatMap((id, k) => {
        const node = byId.get(id)
        const step = steps?.[referenceAt]?.[k]
        return node?.stable && step !== undefined
          ? [
              {
                step,
                start: node.stable.start,
                end: node.stable.start + node.length,
              },
            ]
          : []
      }),
      lengths: new Map(graph.nodes.map(node => [node.name, node.length])),
      drawn,
    },
    belowBp,
    referenceGaps,
  )
  return !first || !firstNode
    ? { reason: 'the graph has no reference walk' }
    : !steps
      ? { reason: 'the graph does not say which way its walks read each node' }
      : {
          nodes: graph.nodes.map(node => ({
            name: node.name,
            sequenceLength: node.length,
          })),
          tracks: records.map((record, at): ThreadTrack => {
            const { path, unalignedBp } = record
            const stated =
              path.ends?.refName === reference ? path.ends : undefined
            return {
              name: path.name,
              haplotype: haplotypeOf(path.name),
              start: path.start ?? 0,
              ...(path.end === undefined ? {} : { end: path.end }),
              ...(unalignedBp > 0 ? { unalignedBp } : {}),
              ...missingAround(path.ends?.before, path.ends?.after),
              ...breaksInside(
                [
                  { end: stated?.before, at: leavesFrom(record, 'before')?.at },
                  { end: stated?.after, at: leavesFrom(record, 'after')?.at },
                ],
                drawn,
                belowBp,
              ),
              sequence: overGaps.steps[at]!,
              ...(overGaps.crossed[at]!.length > 0
                ? { crossed: overGaps.crossed[at]! }
                : {}),
              ...(at === 0
                ? {
                    indexOfFirstBase:
                      firstNode.stable?.start ?? first.start ?? 0,
                  }
                : {}),
            }
          }),
          refName: firstNode.stable?.refName ?? pathOrigin(first.name).name,
          referencePath: reference,
          ends,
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

// a fold of walks whose small changes were folded away with no places lacks what
// can't be known of them
type FoldedThreads = TotalsFolded<ThreadWalk>

// whether the reference's sequence leads on past the first and the last base
// of the stretch a fold drew of it, which the read holds steps of
export interface ReferenceGoesOn {
  start: boolean
  end: boolean
}

// Where each walk a thread holds lies on its contig, by its name without a
// range suffix: from its first record's start to its last record's end, where
// every record states an end and where on the contig it lies
function memberSpansOf(records: readonly ThreadWalk[]) {
  const byOrigin = new Map<string, ThreadWalk[]>()
  for (const record of records) {
    pushTo(byOrigin, pathOrigin(record.name).name, record)
  }
  return Object.fromEntries(
    [...byOrigin].flatMap(
      ([origin, held]): [string, { start: number; end: number }][] => {
        const ends = held.flatMap(({ end, unplaced }) =>
          end === undefined || unplaced ? [] : [end],
        )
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

// What the graph lacks of each walk a thread holds past its ends, by its name
// without a range suffix, as memberSpans: the bp before its first record's
// first step and after its last record's last, where a departure states any
function memberMissingOf(records: readonly ThreadWalk[]) {
  const byOrigin = new Map<string, ThreadWalk[]>()
  for (const record of records) {
    pushTo(byOrigin, pathOrigin(record.name).name, record)
  }
  return Object.fromEntries(
    [...byOrigin].flatMap(([origin, held]): [string, MemberMissing][] => {
      const inOrder = held.toSorted((a, b) => a.start - b.start)
      const { missingBefore: before, nBefore } = inOrder[0] ?? {}
      const { missingAfter: after, nAfter } = inOrder.at(-1) ?? {}
      return before || after
        ? [
            [
              origin,
              {
                ...(before ? { before } : {}),
                ...(after ? { after } : {}),
                ...(nBefore ? { nBefore } : {}),
                ...(nAfter ? { nAfter } : {}),
              },
            ],
          ]
        : []
    }),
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
      end:
        held.length === 1 && !tracks[first]?.unplaced
          ? tracks[first]?.end
          : undefined,
      unplaced: tracks[first]?.unplaced === true,
      contig: panSNContig(pathOrigin(tracks[first]?.name ?? '').name),
      members: [...new Set(held.map(i => tracks[i]!.name))],
      memberSpans: memberSpansOf(held.map(i => tracks[i]!)),
      haplotypes: [...new Set(held.map(i => tracks[i]!.haplotype))],
      held,
      pieces:
        held.length === 1 ? (piecesOf.get(tracks[first]!.haplotype) ?? 1) : 1,
      memberMissing: memberMissingOf(held.map(i => tracks[i]!)),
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

// graph-fold's crossingHaplotypes, without the walks whose threads cross a branch's
// site only where they are drawn along reference that they skip
function spanningHaplotypes(
  fold: FoldedThreads,
  tracks: readonly ThreadWalk[],
) {
  const reference = tracks[0]?.haplotype
  return tracks.some(({ crossed }) => crossed)
    ? crossingWalks(fold, tracks).map((walks, i) => {
        const branch = fold.branches[i]!
        const carried = new Set(branch.tracks)
        const spanning = walks?.filter(
          w =>
            carried.has(fold.walks[w]!.track) ||
            !(tracks[w]!.crossed ?? []).some(
              ({ start, end }) =>
                start <= branch.refStart && branch.refEnd <= end,
            ),
        )
        return (
          spanning &&
          new Set(
            spanning
              .map(w => tracks[w]!.haplotype)
              .filter(haplotype => haplotype !== reference),
          ).size
        )
      })
    : crossingHaplotypes(fold, tracks)
}

// The Graph of a fold of `tracks`: a node per folded node, the reference's
// placed on `refName` at their bp, a link per step two threads' consecutive
// nodes make, and a path per thread that counts its haplotypes, each once
// however many of its walks it holds. A node's depth is the haplotypes that
// read 1 bp of it or more, of the reference in the read, whichever way they
// read it and also where only a run the fold dropped reads it, or of their own
// sequence wherever it lies, of a node of 0 bp a walk leaves the window by
// those whose threads step it, and of a zero-length reference node those whose
// records step it, in a run the fold kept or dropped. A link's passes are the
// haplotypes whose threads step it and that walk 1 bp or more of the node on
// each side of it the way the thread does, or on a zero-length reference
// node's side whose records step that node, each once however many of its
// walks or passes do. A fold of walks whose small changes have no places can't say
// who skips the whole of a reference node, so that node and its links are marked
// `countsDrawn`, count the haplotypes drawn through them, and name none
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
    hiddenSites,
    encoding,
    ownRuns,
    referenceGoesOn,
  }: {
    name: string
    refName: string
    referencePath?: string
    tracks: readonly ThreadWalk[]
    stepless?: number
    departing?: readonly string[]
    sites?: FoldStep['sites']
    // the sites the fold merged into the reference (foldedSitesOf)
    hiddenSites?: HiddenSite[]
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
  const uncounted = fold.mergedSites === undefined
  const drawnThrough = new Set(
    uncounted
      ? fold.nodes.flatMap(({ kind, invertedOf }, i) =>
          kind === 'reference' || invertedOf !== undefined ? [i] : [],
        )
      : [],
  )
  // the steps of each walk's thread over a node the walk itself reads
  // otherwise: in `links`, none of it the thread's way, so it takes no link
  // there; in `nodes`, none of it either way; in `turned`, more of it the other
  // way, as an inversion under the threshold is. Of a reference node or its
  // inverted copy a walk reads none past its own end, `clippedBp`; of a node of
  // its own sequence, `clippedBp` is that sequence past the read, which it
  // has. A zero-length node has none to walk, so a walk whose thread steps it
  // is on it, and for one of the reference `stepCounts` says which are
  const onReference = (folded: string) => {
    const node = fold.nodes[index.get(folded) ?? -1]
    return node?.kind === 'reference' || node?.invertedOf !== undefined
  }
  const stepsWhere = (
    differs: (
      step: TotalsStep & { skippedBp: number },
      length: number,
    ) => boolean,
  ) =>
    fold.walks.map(
      walk =>
        new Set(
          walk.steps.flatMap(({ skippedBp, ...step }) =>
            skippedBp !== undefined &&
            differs({ ...step, skippedBp }, lengthOf.get(step.node) ?? Infinity)
              ? [step.step]
              : [],
          ),
        ),
    )
  const off = {
    links: stepsWhere((step, length) => length > 0 && step.skippedBp >= length),
    nodes: stepsWhere((step, length) =>
      onReference(step.node)
        ? length > 0 &&
          length - step.skippedBp - step.clippedBp + (step.passedBp ?? 0) <= 0
        : length > 0 && step.skippedBp - (step.passedBp ?? 0) >= length,
    ),
    turned: stepsWhere((step, length) => {
      const turned = step.turnedBp ?? 0
      const on = length - step.skippedBp - step.clippedBp + (step.passedBp ?? 0)
      return turned > on - turned
    }),
  }
  // a zero-length reference node has no bp: its walkers are the reference,
  // whose record is the first the fold takes, and the walks whose records
  // step it, in a run the fold kept or dropped, which graph-fold lists in
  // `passedNodes` with the way they read it. So a thread's step there counts
  // the reference alone on the node, and on a link into or out of it no walk
  // that does not list the node
  const zeroLength = (node: number) => {
    const folded = fold.nodes[node]
    return folded?.kind === 'reference' && folded.sequenceLength === 0
  }
  const listsZero = fold.walks.map(
    walk =>
      new Set(
        (walk.passedNodes ?? []).flatMap(({ node }) =>
          zeroLength(index.get(node) ?? -1) ? [node] : [],
        ),
      ),
  )
  const stepCounts = (walk: number, node: number) =>
    walk === 0 || !zeroLength(node)
  const linkCounts = (walk: number, node: number) =>
    stepCounts(walk, node) || listsZero[walk]!.has(fold.nodes[node]!.name)
  const ended = tracks.flatMap(({ haplotype, breaks: held = [] }) =>
    held.map(end => ({ haplotype, ...end })),
  )
  const breaks = ended.filter(end => !isAssemblyGap(end))
  const gaps = ended
    .filter(isAssemblyGap)
    .map(({ haplotype, at }) => ({ haplotype, refName, start: at, end: at }))
  const threads = threadsOfFold(fold, tracks)
  const lanes = laneOrder(fold).map(t => ({
    at: t,
    track: fold.tracks[t]!,
    thread: threads[t]!,
  }))
  const steps: number[] = []
  const reversed: number[] = []
  const offsets = [0]
  const linked = new Map<string, number>()
  const linkHaplotypes: Set<string>[] = []
  // the links on either side of pieces off the reference between two reference
  // steps a thread reads opposite ways, which a piece's own strand does not say,
  // each with the threads that do, by index into the fold's tracks
  const turnsPastPiece = new Map<number, Set<number>>()
  const through = new Map<number, Set<string>>()
  // those whose threads are drawn through a node that they skip
  const across = new Map<number, Set<string>>()
  const skipsNode = (walk: number, node: number) => {
    const { refStart, refEnd } = fold.nodes[node]!
    return (
      onReference(fold.nodes[node]!.name) &&
      refStart !== undefined &&
      refEnd !== undefined &&
      crosses(tracks[walk]!, refStart, refEnd)
    )
  }
  const against = new Map<number, Set<string>>()
  const from: number[] = []
  const to: number[] = []
  const strands: number[] = []
  const starts: number[] = []
  const ends: number[] = []
  for (const { at, track, thread } of lanes) {
    let before = -1
    let lastOnReference: { back: boolean; past: number[] } | undefined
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
        lastOnReference?.past.push(link)
        const asDrawn = drawnThrough.has(previous) || drawnThrough.has(node)
        for (const walk of thread.held) {
          if (
            asDrawn ||
            (!off.links[walk]?.has(before) &&
              !off.links[walk]?.has(i) &&
              linkCounts(walk, previous) &&
              linkCounts(walk, node) &&
              !skipsNode(walk, previous) &&
              !skipsNode(walk, node))
          ) {
            linkHaplotypes[link]!.add(tracks[walk]!.haplotype)
          }
        }
      }
      if (fold.nodes[node]!.kind === 'reference') {
        const past = lastOnReference?.past ?? []
        if (past.length > 1 && lastOnReference?.back !== back) {
          addTo(turnsPastPiece, past[0]!, at)
          addTo(turnsPastPiece, past.at(-1)!, at)
        }
        lastOnReference = { back, past: [] }
      }
      const onNode = through.get(node) ?? new Set<string>()
      const opposite = against.get(node) ?? new Set<string>()
      for (const walk of thread.held) {
        if (drawnThrough.has(node)) {
          onNode.add(tracks[walk]!.haplotype)
        } else if (skipsNode(walk, node)) {
          addTo(across, node, tracks[walk]!.haplotype)
        } else if (!off.nodes[walk]?.has(i) && stepCounts(walk, node)) {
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
  // a reference node a walk reads only in runs the fold dropped, where its
  // thread has no step, and a zero-length one its records step: the walk is
  // among its walkers, and walks it against the reference where graph-fold
  // says it reads it reversed
  fold.walks.forEach((walk, w) => {
    for (const passed of walk.passedNodes ?? []) {
      const i = index.get(passed.node)
      if (i !== undefined && !drawnThrough.has(i)) {
        const haplotype = tracks[w]!.haplotype
        through.set(i, (through.get(i) ?? new Set<string>()).add(haplotype))
        if (passed.reversed) {
          against.set(i, (against.get(i) ?? new Set<string>()).add(haplotype))
        }
      }
    }
  })
  const acrossOnly = (node: number) => {
    const names = [...(across.get(node) ?? [])].filter(
      haplotype => !through.get(node)?.has(haplotype),
    )
    return names.length > 0 ? { drawnAcrossBy: names.map(haplotypeName) } : {}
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
  const awayOf = (walk: TotalsWalk) =>
    walk.steps.reduce(
      (bp, { node, insertedBp = 0, skippedBp = 0 }) =>
        collapsed.has(node)
          ? bp -
            insertedBp -
            skippedBp +
            offGroup(node, (lengthOf.get(node) ?? 0) - skippedBp + insertedBp)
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
      ...(thread.unplaced ? { start: undefined } : {}),
      contig: thread.contig,
      count: track.haplotypes,
      members: thread.members,
      memberSpans: thread.memberSpans,
      // how much was folded away is a guess where the read cut a walk
      ...(uncounted
        ? {}
        : {
            variation: foldedAwayText(
              track.haplotypes,
              awaySpread(thread.held),
            ),
          }),
      ...(thread.pieces > 1 ? { pieces: thread.pieces } : {}),
      ...(Object.keys(thread.memberMissing).length > 0
        ? { memberMissing: thread.memberMissing }
        : {}),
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
  // the sites whose lengths a walk's totals leave unknown
  const unsized = new Set<string>()
  fold.walks.forEach((walk, w) => {
    const differs = new Map(walk.steps.map(step => [step.step, step]))
    const haplotype = tracks[w]?.haplotype ?? ''
    const thread = pathNameOf(walk.track)
    fold.tracks[walk.track]?.sequence.forEach((step, s) => {
      const site =
        step.startsWith('-') && !index.has(step) ? step.slice(1) : step
      if (collapsed.has(site)) {
        const differ = differs.get(s)
        if (
          differ &&
          (differ.skippedBp === undefined || differ.insertedBp === undefined)
        ) {
          unsized.add(site)
        }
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
  // each inversion event's stretch, by node id, and the haplotypes aside from
  // the reference's with a walk across it, which its count is of, as a VCF's
  // AN is: a haplotype whose records break on the stretch has no call there.
  // None where the inversion goes on past the window
  const crossing = spanningHaplotypes(fold, tracks)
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
            start: branch.refStart,
            end: branch.refEnd,
            carriers: branch.haplotypes,
            tracks: branch.tracks,
          },
        ]
      : [],
  )
  // a link that turns strand, or leads to a piece its walks turn past, with one
  // end outside an inversion's stretch and
  // the other on the stretch's own edge: into it at the far end of its last
  // node, where a walk starts reading the stretch against the reference, out
  // of it at the near end of its first, where that reading leaves. A turn
  // that lands inside the stretch, as one of an overlapping inversion with
  // other ends does, is neither. The count is of the haplotypes that walk
  // the link, so it is of the turn drawn
  const nodeById = new Map(graph.nodes.map(node => [node.id, node]))
  const feetOf = (
    a: string,
    fromStrand: GraphEdge['fromStrand'],
    b: string,
    toStrand: GraphEdge['toStrand'],
  ) => {
    const one = nodeById.get(a)
    const other = nodeById.get(b)
    if (!isLoadedBackbone(one) || !isLoadedBackbone(other)) {
      return undefined
    }
    const leaves = footBp(one, fromStrand, true)
    const arrives = footBp(other, toStrand, false)
    return { lo: Math.min(leaves, arrives), hi: Math.max(leaves, arrives) }
  }
  const linkAsDrawn = (link: number) =>
    drawnThrough.has(from[link]!) || drawnThrough.has(to[link]!)
  const inversionOf = (
    { from: a, to: b, fromStrand, toStrand }: GraphEdge,
    link: number,
  ) => {
    // a link to a piece is an end only of what a thread that turns past the piece
    // carries: of c+ x+ d-, c+ x+ is none of an inversion of c
    const feet = feetOf(a, fromStrand, b, toStrand)
    const turners = turnsPastPiece.get(link)
    if (feet ? fromStrand === toStrand : !turners) {
      return undefined
    }
    // of the events a link is an end of, one it spans, from past the stretch's
    // other end, since where two inversions touch a link of one ends at the edge of
    // the other. Then one with a walk count across it, and the one most haplotypes
    // carry, as 22 of 25 dogs leave chr15:17.13-17.15 Mb by one link, whichever of
    // its four other ends they come in by
    let found: (typeof inversions)[number] | undefined
    let into = false
    let best: number[] = []
    for (const inversion of inversions) {
      const { event, ids, first, last, start, end, carriers } = inversion
      if (
        ids.has(a) !== ids.has(b) &&
        (feet || inversion.tracks.some(t => turners!.has(t)))
      ) {
        const inside = ids.has(a) ? a : b
        const farEnd = ids.has(a) ? fromStrand === '+' : toStrand === '-'
        const spans = !feet || (farEnd ? feet.lo <= start : feet.hi >= end)
        const fit = [
          spans ? 1 : 0,
          crossing[event] === undefined ? 0 : 1,
          carriers,
        ]
        const differs = fit.findIndex((f, k) => f !== best[k])
        if (
          (farEnd ? inside === last : inside === first) &&
          (!found || (differs >= 0 && fit[differs]! > best[differs]!))
        ) {
          found = inversion
          into = farEnd
          best = fit
        }
      }
    }
    if (found) {
      const { event, start, end } = found
      const of = crossing[event]
      return {
        event,
        into,
        start,
        end,
        bp: end - start,
        ...(linkAsDrawn(link)
          ? {}
          : { haplotypes: linkHaplotypes[link]!.size }),
        ...(of === undefined ? {} : { of }),
      }
    }
    return undefined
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
        ...(drawnThrough.has(index.get(node.name) ?? -1)
          ? { countsDrawn: true as const }
          : {
              walkedBy: [
                ...(through.get(index.get(node.name) ?? -1) ?? []),
              ].map(haplotypeName),
            }),
        ...acrossOnly(index.get(node.name) ?? -1),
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
        ...(collapsed.has(node.name) && !unsized.has(node.name)
          ? {
              alleleLengths: siteLengthsOf(visits.get(node.name) ?? []),
              siteGroups: cluster?.groups ?? [],
              threadLengths: threadLengthsOf(node.name),
            }
          : {}),
      }
    }),
    edges: graph.edges.map((edge, i) => {
      const inversion = inversionOf(edge, i)
      return {
        ...edge,
        ...(inversion ? { inversion } : {}),
        passes: linkHaplotypes[i]!.size,
        ...(linkAsDrawn(i) ? { countsDrawn: true as const } : {}),
      }
    }),
    paths,
    referencePath: graph.referencePath ?? referencePath,
    ...(hiddenSites ? { hiddenSites } : {}),
    threadFold: {
      belowBp: fold.threshold,
      haplotypes: fold.haplotypes,
      walks: tracks.length,
      ...(uncounted &&
      fold.walks.some(walk => walk.insertedBp + walk.skippedBp > 0)
        ? { uncounted: true as const }
        : {}),
      stepless,
      departing: [...new Set(departing)],
      ...(breaks.length > 0 ? { breaks } : {}),
      ...(gaps.length > 0 ? { gaps } : {}),
      sites,
      encoding: siteEncoding,
    },
  }
}

// What a fold kept: each event's kind, where it lies on the reference, the
// haplotypes and the threads that carry it, the nodes it is drawn as or
// between, and the words every host of the fold prints for it
export interface ThreadEvent {
  kind: Branch['kind']
  form: Branch['form']
  refStart: number
  refEnd: number
  haplotypes: number
  // what its walks do (skippedReference.ts): `skips 45.5 kb, 306 haplotypes`, or
  // `skips 45.5 kb, 263 of 406 spanning haplotypes` where `crossing` is given. An
  // event with an end past the window reads as it would with both in view, but for
  // an inversion whose stretch goes on past it
  label: string
  // only where fewer haplotypes than the fold took aside from the
  // reference's have a walk across the event's site: those that do,
  // graph-fold's crossingHaplotypes, of which `haplotypes` carry it
  crossing?: number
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

// The fold's events over `graph`, foldedGraph's of the same fold of `tracks`,
// which are one per walk of the fold and count haplotypes as the fold's own
// tracks do: those foldGraph took, or foldRuns' reference track and then its
// tracks. `movedCopies` is the list of what haplotypes have near by, where there is one
export function threadEvents(
  fold: FoldedThreads,
  tracks: readonly ThreadWalk[],
  graph: Pick<Graph, 'nodes'>,
  movedCopies: readonly MovedCopy[] = [],
): ThreadEvent[] {
  const idOf = new Map(graph.nodes.map(node => [node.name, node.id]))
  const threads = threadsOfFold(fold, tracks)
  const crossing = spanningHaplotypes(fold, tracks)
  const besideReference = haplotypesBesideReference(fold, tracks) ?? 0
  const reference = fold.nodes.filter(node => node.kind === 'reference')
  const first = minOf(reference.map(node => node.refStart ?? Infinity))
  const last = maxOf(
    reference.map(node => (node.refStart ?? -Infinity) + node.sequenceLength),
  )
  return fold.branches.map((branch, i) => {
    const counted = crossing[i]
    const across =
      counted !== undefined && counted < besideReference ? counted : undefined
    // graph-fold calls an inversion open where a walk's record stops on its
    // stretch and the contig goes on, which can be inside the window, as where
    // the contig goes on into sequence the graph lacks. The sizes of any other
    // open branch are of all of it
    const open =
      branch.kind === 'inversion' &&
      branch.open === true &&
      (branch.refStart <= first || branch.refEnd >= last)
    const haplotypes = [
      ...new Set(branch.tracks.flatMap(t => threads[t]?.haplotypes ?? [])),
    ]
    return {
      kind: branch.kind,
      form: branch.form,
      refStart: branch.refStart,
      refEnd: branch.refEnd,
      haplotypes: branch.haplotypes,
      label: `${routeLabel({ ...branch, open }, across)}${movedText(branch, haplotypes, movedCopies, fold.threshold)}`,
      ...(across === undefined ? {} : { crossing: across }),
      paths: branch.tracks.flatMap(t => threads[t]?.name ?? []),
      nodeIds: branch.nodes.flatMap(n => idOf.get(n) ?? []),
      from: branch.from === undefined ? undefined : idOf.get(branch.from),
      to: branch.to === undefined ? undefined : idOf.get(branch.to),
      anchored: branch.anchored,
      ...(branch.beyond === undefined ? {} : { beyond: branch.beyond }),
    }
  })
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
    referenceGaps,
    movedCopies,
  }: {
    cluster?: boolean
    sites?: FoldStep['sites']
    encoding?: SiteEncoding
    // where the reference is N, and who has near by what the graph has them skip, as
    // foldThreadRuns takes them
    referenceGaps?: ReferenceGaps
    movedCopies?: readonly MovedCopy[]
  } = {},
): ThreadFoldResult {
  const unfolded = (reason: string): ThreadFoldResult => ({
    folded: false,
    graph,
    reason,
  })
  const input =
    belowBp > 0 ? threadFoldInput(graph, belowBp, referenceGaps) : undefined
  const read = input?.reason === undefined ? input : undefined
  const fold =
    read &&
    foldGraph(read.nodes, read.tracks, {
      threshold: belowBp,
      cluster,
      ...JOINS,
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
    }: NonNullable<typeof read>,
  ): ThreadFoldResult => {
    const folded = foldedGraph(kept, {
      name: graph.name,
      refName,
      referencePath,
      tracks,
      stepless,
      departing: graph.departures?.names,
      sites,
      hiddenSites: foldedSitesOf(kept, refName),
      encoding,
      ownRuns: graph.departures,
      referenceGoesOn,
    })
    const drawn = withWalkedSwaps(folded)
    const events = withSwapsWorded(
      threadEvents(kept, tracks, drawn, movedCopies),
      drawn,
    )
    return {
      folded: true,
      graph: {
        ...drawn,
        ...(graph.walkOverlaps ? { walkOverlaps: graph.walkOverlaps } : {}),
        threadEvents: events,
      },
      events,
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

// The events a node is drawn for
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
