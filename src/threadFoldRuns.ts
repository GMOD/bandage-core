import { foldRuns } from '@jbrowse/graph-fold'

import { foldedSitesOf } from './foldedSites'
import { countedN } from './gfa/departures'
import { referenceOf, walkPathName } from './gfa/graphTables'
import { END_KINDS } from './gfa/walkRuns'
import { groupDigits } from './graphLabels'
import { haplotypeOf, pathOrigin } from './pathAnchoring'
import { withSwapsWorded, withWalkedSwaps } from './rearrangements'
import { walkReferenceGaps } from './referenceGaps'
import { withStatedSkips } from './regionEdge'
import {
  breaksInside,
  foldedEndKind,
  foldedGraph,
  JOINS,
  missingAround,
  recordJoin,
  threadEvents,
  withBrokenSkip,
} from './threadFold'
import { pushTo } from './util/groups'
import { maxOf, minOf } from './util/minMax'

import type { PathEnd, WalkEndTable, WalkRunsTables } from './gfa/walkRuns'
import type { FoldStep } from './grammar/spec'
import type { ReferenceGaps } from './referenceGaps'
import type { OwnRows } from './siteCarriers'
import type { SiteEncoding } from './siteEncoding'
import type { MovedCopy } from './skippedReference'
import type { ThreadEvent, ThreadWalk } from './threadFold'
import type { Graph } from './types'
import type {
  RunsFoldedAway,
  RunsInput,
  TotalsFolded,
} from '@jbrowse/graph-fold'

// A window's walks read as runs, @gmod/gfa-tabix's `getRunsForRange`, folded as
// foldThreads folds the same window's cut: no step is made of a run, so a
// window too large to cut folds from the rows that state it.

/**
 * The most walks a window's runs fold from for each haplotype they hold. Past
 * it the haplotypes are in pieces here, as their assemblies are across a
 * pericentromeric stretch: 2.2 to 2.9 a haplotype on GRCh38 at
 * chr9:38.8-39.9 Mb and chr2:91.4 Mb, where HLA class II, KIR, LPA and CFH
 * hold 1.0. Such a window is cut instead, under the cut's own budgets.
 *
 * What it guards against is the work: 33 haplotypes over chr9:38.8-39.9 Mb have
 * 390,000 stretches, 272,000 of them left with every small change listed, where
 * 1.1 Mb of the MHC has 134,000, and a fold takes about as long for each stretch.
 * An events file's lines have 1,255 there, and are the only way to fold a whole
 * chromosome, on which a haplotype is in 5.8 to 7.8 pieces wherever it is whole.
 * So they have LINES_FOLD_STEPS in its place.
 */
export const RUNS_WALKS_PER_HAPLOTYPE = 1.5

/**
 * The most steps the threads of a fold of an events file's lines take between them.
 * The 463 haplotypes of the HPRC graph take 250,000 over all of chr1 folded at 1.6 Mb,
 * and 1.4 million over chr22 at 318 kb, which needs 2 GB. Over chr14 at 669 kb they take
 * 12.6 million, by 15,000 changes, most of them of 1 bp in reference a walk reads twice.
 */
export const LINES_FOLD_STEPS = 3_000_000

// fragment p's end on one side, as a cut's walk states it
const endOf = (table: WalkEndTable, p: number): PathEnd => ({
  kind: END_KINDS[table.kinds[p]!]!,
  pos: table.pos[p]!,
  reversed: table.reversed[p] !== 0,
  ownBp: table.ownBp[p]!,
  missingBp: table.missingBp[p]!,
  ...countedN(table.nBp?.[p]),
})

// The fragments of `order` as tracks, each a list of fragments: those of one
// contig joined, in contig order, as threadFold's joinRecords joins a cut's
// records (recordJoin): where the walk hops from one to the next across less
// than `belowBp` of its own sequence off the reference, the contig between
// them and what each holds off the reference past its last stretch and before
// its first, all of which the joined track holds as its own bp before the
// next fragment's first stretch. A gap of `belowBp` or more leaves them apart,
// and so does one in the assembly or one that skips reference (withBrokenSkip),
// as `ends` states them, neither of which makes for more pieces. The lines of an
// events file leave out what a fold of two fragments joined needs where the read's
// `threshold` or more of the contig lies between them: `unread` says that two such are.
function joinedFragments(
  { walks, foldedAway }: WalkRunsTables,
  ends: Record<'before' | 'after', readonly PathEnd[]>,
  order: readonly number[],
  origins: readonly string[],
  belowBp: number,
) {
  const stretched = (p: number) => walks.offsets[p + 1]! > walks.offsets[p]!
  const byOrigin = new Map<string, number[]>()
  for (const p of order) {
    pushTo(byOrigin, origins[p]!, p)
  }
  const groupOf = new Map<number, number[]>()
  let pieces = byOrigin.size
  let unread = false
  const readAt = foldedAway?.kind === 'totals' ? foldedAway.threshold : Infinity
  for (const held of byOrigin.values()) {
    held.sort((a, b) => walks.starts[a]! - walks.starts[b]!)
    let group = [held[0]!]
    groupOf.set(held[0]!, group)
    for (const q of held.slice(1)) {
      const p = group.at(-1)!
      const gap = walks.starts[q]! - walks.ends[p]!
      const betweenBp = walks.tailBp[p]! + gap + walks.leadBp[q]!
      const after = ends.after[p]!
      const before = ends.before[q]!
      const hops = (facing: Parameters<typeof recordJoin>[0]) =>
        belowBp > 0 &&
        gap >= 0 &&
        stretched(p) &&
        stretched(q) &&
        recordJoin(facing, betweenBp, belowBp) === 'hop'
      if (hops({ after, before })) {
        group.push(q)
        unread ||= betweenBp >= readAt
      } else {
        group = [q]
        groupOf.set(q, group)
        pieces += hops({
          after: { ...after, nBp: 0, overBreak: false },
          before: { ...before, nBp: 0, overBreak: false },
        })
          ? 0
          : 1
      }
    }
  }
  const groups = order.flatMap(p => {
    const group = groupOf.get(p)
    return group ? [group] : []
  })
  return { groups, pieces, unread }
}

// What a read left out of its stretches, of the stretches `at` alone
function foldedAwayAt(
  folded: RunsFoldedAway,
  at: readonly number[],
): RunsFoldedAway {
  const of = (column: ArrayLike<number>) =>
    Float64Array.from(at, k => column[k]!)
  return folded.kind === 'changes'
    ? { ...folded, from: of(folded.from), to: of(folded.to) }
    : {
        ...folded,
        addedBp: of(folded.addedBp),
        skippedBp: of(folded.skippedBp),
      }
}

// The runs as graph-fold's foldRuns reads them: the backbone foldThreads
// would pick of the same window's cut, its nodes the reference's, and every
// other fragment a track in the runs' order with its ends; or why not
export function threadRunsInput(
  runs: WalkRunsTables,
  belowBp = 0,
  referenceGaps: ReferenceGaps = [],
) {
  const { walks, stretches } = runs
  const names = walks.names.map((name, p) =>
    walkPathName(name, walks.starts[p]!, walks.ends[p]!),
  )
  const haplotypes = new Set(names.map(haplotypeOf)).size
  const threadWalk = (p: number): ThreadWalk => ({
    name: names[p]!,
    haplotype: haplotypeOf(names[p]!),
    start: walks.starts[p]!,
    end: walks.ends[p]!,
  })
  const origins = names.map(name => pathOrigin(name).name)
  const referencePath = referenceOf(origins, undefined, new Set([runs.refName]))
  const backbone =
    referencePath === undefined ? -1 : origins.indexOf(referencePath)
  const spans: { start: number; end: number }[] = []
  for (
    let k = walks.offsets[backbone] ?? 0;
    k < (walks.offsets[backbone + 1] ?? 0);
    k++
  ) {
    const start = stretches.starts[k]!
    spans.push({ start, end: start + stretches.bp[k]! })
  }
  const drawn = {
    start: minOf(spans.map(({ start }) => start)),
    end: maxOf(spans.map(({ end }) => end)),
  }
  // the base of the reference a fragment leaves it at past its last stretch,
  // or comes on to it at before its first, and whether it reads it reversed
  const leavesFrom = (p: number, side: 'before' | 'after') => {
    const k = side === 'before' ? walks.offsets[p]! : walks.offsets[p + 1]! - 1
    const against = stretches.against[k] === 1
    return walks.offsets[p + 1]! > walks.offsets[p]!
      ? {
          at:
            stretches.starts[k]! +
            ((side === 'after') === !against ? stretches.bp[k]! : 0),
          against,
        }
      : undefined
  }
  const endsOn = (side: 'before' | 'after') =>
    origins.map((_, p) =>
      withBrokenSkip(endOf(walks[side], p), {
        side,
        from: leavesFrom(p, side),
      }),
    )
  const ends = { before: endsOn('before'), after: endsOn('after') }
  const {
    groups: order,
    pieces,
    unread,
  } = joinedFragments(
    runs,
    ends,
    walks.names.flatMap((_, p) => (p === backbone ? [] : [p])),
    origins,
    belowBp,
  )
  // Runs of an events file's lines say how many bp were folded away in a stretch and
  // not where, so where the read's edge cuts one its place on the contig is a guess
  const cutAt = ({ kind }: PathEnd, trimmedBp: number) =>
    runs.foldedAway?.kind === 'totals' && kind === 'edge' && trimmedBp > 0
  const joinedWalk = (group: readonly number[]): ThreadWalk => {
    const [first, last] = [group[0]!, group.at(-1)!]
    const [before, after] = [ends.before[first]!, ends.after[last]!]
    const missing = {
      ...(cutAt(before, walks.trimmedBefore[first]!) ||
      cutAt(after, walks.trimmedAfter[last]!)
        ? { unplaced: true as const }
        : {}),
      ...missingAround(before, after),
      ...breaksInside(
        [
          { end: before, at: leavesFrom(first, 'before')?.at },
          { end: after, at: leavesFrom(last, 'after')?.at },
        ],
        drawn,
        belowBp,
      ),
    }
    return group.length === 1
      ? { ...threadWalk(first), ...missing }
      : {
          ...missing,
          ...threadWalk(first),
          name: walkPathName(
            walks.names[first]!,
            walks.starts[first]!,
            walks.ends[last]!,
          ),
          end: walks.ends[last]!,
          unalignedBp: group
            .slice(1)
            .reduce(
              (bp, next, i) =>
                bp + walks.starts[next]! - walks.ends[group[i]!]!,
              0,
            ),
        }
  }
  const held = (side: 'before' | 'after') => {
    const table = walks[side]
    const of = (group: readonly number[]) =>
      side === 'before' ? group[0]! : group.at(-1)!
    return {
      kinds: Uint8Array.from(order, g =>
        END_KINDS.indexOf(foldedEndKind(ends[side][of(g)]!, belowBp)),
      ),
      pos: Float64Array.from(order, g => table.pos[of(g)]!),
      reversed: Uint8Array.from(order, g => table.reversed[of(g)]!),
      ownBp: Float64Array.from(order, g => table.ownBp[of(g)]!),
      missingBp: Float64Array.from(order, g => table.missingBp[of(g)]!),
    }
  }
  // each stretch of the joined tracks, and the own bp before it, which for
  // the first stretch of a fragment joined on to another is what each holds
  // off the reference past its last stretch and before its first: the contig
  // between them is no variant but the break in an alignment, which the
  // joined walk holds as its `unalignedBp`, as threadFold's joinRecords does
  // for a cut
  const at: number[] = []
  const offBefore: number[] = []
  const offsets = [0]
  for (const group of order) {
    group.forEach((p, i) => {
      for (let k = walks.offsets[p]!; k < walks.offsets[p + 1]!; k++) {
        const q = group[i - 1]
        at.push(k)
        offBefore.push(
          k === walks.offsets[p]! && q !== undefined
            ? walks.tailBp[q]! + walks.leadBp[p]!
            : stretches.offBefore[k]!,
        )
      }
    })
    offsets.push(at.length)
  }
  const nodes = runs.reference.names.flatMap((name, i) => {
    const start = runs.reference.starts[i]!
    return spans.some(span => span.start <= start && start < span.end)
      ? [{ name, sequenceLength: runs.reference.lengths[i]!, start }]
      : []
  })
  const reference = backbone < 0 ? undefined : threadWalk(backbone)
  // the fold's walks are its reference's track and then these, so the walks
  // a fold hands threadEvents are these same records
  const joined = order.map(joinedWalk)
  const tracks = {
    offsets: Int32Array.from(offsets),
    stretches: {
      starts: Float64Array.from(at, k => stretches.starts[k]!),
      bp: Float64Array.from(at, k => stretches.bp[k]!),
      against: Uint8Array.from(at, k => stretches.against[k]!),
      offBefore: Float64Array.from(offBefore),
    },
    leadBp: Float64Array.from(order, g => walks.leadBp[g[0]!]!),
    tailBp: Float64Array.from(order, g => walks.tailBp[g.at(-1)!]!),
    ends: { before: held('before'), after: held('after') },
    ...(runs.foldedAway
      ? { foldedAway: foldedAwayAt(runs.foldedAway, at) }
      : {}),
  }
  walkReferenceGaps(tracks, drawn, belowBp, referenceGaps)
  const input = (
    track: ThreadWalk,
  ): RunsInput<ThreadWalk & { indexOfFirstBase?: number }, RunsFoldedAway> => ({
    reference: {
      track: { ...track, indexOfFirstBase: nodes[0]?.start ?? 0 },
      nodes: nodes.map(({ name, sequenceLength }) => ({
        name,
        sequenceLength,
      })),
      starts: Float64Array.from(nodes, node => node.start),
    },
    ...tracks,
    tracks: joined,
  })
  return runs.revisited !== 0
    ? {
        reason: Number.isNaN(runs.revisited)
          ? 'the walk file does not say how many nodes its reference passes more than once, so a run off it may be a copy of reference sequence and not a variant'
          : `the reference passes ${runs.revisited} nodes of the graph more than once, so a run off it may be a copy of reference sequence and not a variant`,
      }
    : unread
      ? {
          reason: `the lines were read for a fold at ${groupDigits(runs.foldedAway?.threshold ?? 0)} bp, and one at ${groupDigits(belowBp)} bp joins pieces of a contig that lie further apart than that, so they have to be read again for it`,
        }
      : runs.foldedAway?.kind !== 'totals' &&
          pieces + 1 > RUNS_WALKS_PER_HAPLOTYPE * haplotypes
        ? {
            reason: `the ${groupDigits(haplotypes)} haplotypes here are in ${groupDigits(pieces + 1)} pieces, more than ${RUNS_WALKS_PER_HAPLOTYPE} a haplotype, so the window is cut rather than folded from runs`,
          }
        : !reference
          ? { reason: 'the graph has no reference walk' }
          : {
              input: input(reference),
              walks: [reference, ...joined],
              refName: runs.refName,
              referencePath,
              departing: runs.departing.names,
              referenceGoesOn: {
                start: walks.trimmedBefore[backbone]! > 0,
                end: walks.trimmedAfter[backbone]! > 0,
              },
            }
}

export type ThreadRunsFoldResult =
  | { folded: true; graph: Graph; events: ThreadEvent[]; walks: ThreadWalk[] }
  | { folded: false; reason: string }

type ThreadRunsRead = ReturnType<typeof threadRunsInput>

export interface ThreadRunsOptions {
  cluster?: boolean
  name?: string
  sites?: FoldStep['sites']
  encoding?: SiteEncoding
  ownRuns?: OwnRows
  // where the reference is N, so that nothing is said of a walk that skips it
  referenceGaps?: ReferenceGaps
  // who has near by what the graph has them skip, for the labels to say so
  movedCopies?: readonly MovedCopy[]
  // the most steps a fold of an events file's lines draws, LINES_FOLD_STEPS by default
  maxLineSteps?: number
}

/**
 * foldThreadRuns of runs threadRunsInput has read, less the skips over all that
 * is drawn, which no walk it read takes
 */
export function foldThreadRunsInput(
  read: ThreadRunsRead,
  belowBp: number,
  {
    cluster = true,
    name,
    sites,
    encoding,
    ownRuns,
    movedCopies,
    maxLineSteps = LINES_FOLD_STEPS,
  }: ThreadRunsOptions = {},
): ThreadRunsFoldResult {
  const ready = read.input === undefined ? undefined : read
  const fold =
    ready &&
    foldRuns(ready.input, {
      threshold: belowBp,
      cluster,
      ...JOINS,
      openSites: sites === 'open' ? 'all' : [...(sites ?? [])],
      referenceRevisits: 0,
    })
  const threads = (
    kept: TotalsFolded<ThreadWalk>,
    {
      walks,
      refName,
      referencePath,
      departing,
      referenceGoesOn,
    }: NonNullable<typeof ready>,
  ): ThreadRunsFoldResult => {
    const graph = foldedGraph(kept, {
      name: name ?? refName,
      refName,
      referencePath,
      tracks: walks,
      departing,
      sites,
      hiddenSites: foldedSitesOf(kept, refName),
      encoding,
      ownRuns,
      referenceGoesOn,
    })
    const drawn = withWalkedSwaps(graph)
    const events = withSwapsWorded(
      threadEvents(kept, walks, drawn, movedCopies),
      drawn,
    )
    return {
      folded: true,
      graph: { ...drawn, threadEvents: events },
      events,
      walks,
    }
  }
  if (!ready || !fold) {
    return { folded: false, reason: read.reason ?? 'nothing to fold' }
  }
  if (!fold.folded) {
    return { folded: false, reason: fold.reason }
  }
  const steps = fold.tracks.reduce((n, { sequence }) => n + sequence.length, 0)
  return ready.input.foldedAway?.kind === 'totals' && steps > maxLineSteps
    ? {
        folded: false,
        reason: `the ${groupDigits(fold.haplotypes)} haplotypes here differ in ${groupDigits(fold.branches.length)} places, and their ${groupDigits(fold.tracks.length)} threads take ${groupDigits(steps)} steps through them, more than ${groupDigits(maxLineSteps)}, which is too many to draw`,
      }
    : threads(fold, ready)
}

/**
 * The graph foldThreads draws of a window's cut, from the same window's runs
 * instead, @gmod/gfa-tabix's `getRunsForRange` or, for a window too wide for that,
 * `getLineRunsForRange` from an events file's lines: every difference between its
 * walks under `belowBp` merged into the reference and its walks as threads,
 * an end that leaves the window drawn as far as the runs say it goes; or why
 * not. `name` names the graph, the reference sequence by default. The key
 * tells a haplotype that departs across the whole window from one with no
 * walk there by the runs' `departing`. A skip those state over all that is
 * drawn is a line across it, as in foldedCut of the cut: at human
 * chr1:25,290,001-25,300,000, inside the 70.3 kb that 86 haplotypes skip at RHD,
 * the reference stood alone. With `referenceGaps`, a walk that skips no more than
 * N of the reference is drawn on it. With `movedCopies`, the label of a skip
 * counts the haplotypes that have near by what they skip. With `ownRuns`,
 * @gmod/gfa-tabix's `ownRuns` of the same runs, each site's node holds its
 * `carriers`.
 *
 * Runs read with a `threshold` fold at `belowBp` of that or more. From
 * `getRunsForRange` the graph is the one whole runs give. The lines say how many bp of
 * small changes a stretch has and not where, so what can't be known from them is
 * absent: the graph has no `hiddenSites`, and its `threadFold` is `uncounted`; a node of
 * the reference and its links have `countsDrawn`, and no `walkedBy`; and a thread has no
 * `variation`, and no place on its contig where the read cuts it.
 */
export function foldThreadRuns(
  runs: WalkRunsTables,
  belowBp: number,
  opts: ThreadRunsOptions = {},
): ThreadRunsFoldResult {
  const fold: ThreadRunsFoldResult =
    belowBp > 0
      ? foldThreadRunsInput(
          threadRunsInput(runs, belowBp, opts.referenceGaps),
          belowBp,
          opts,
        )
      : { folded: false, reason: 'nothing to fold' }
  return fold.folded
    ? {
        ...fold,
        graph: withStatedSkips(
          fold.graph,
          {
            span: runs.drawn,
            haplotypes: new Set(runs.walks.names.map(haplotypeOf)),
            departures: runs.departing,
          },
          belowBp,
          opts.referenceGaps,
        ),
      }
    : fold
}
