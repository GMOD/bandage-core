import { foldRuns } from '@jbrowse/graph-fold'

import { foldedSitesOf } from './foldedSites'
import { referenceOf, walkPathName } from './gfa/graphTables'
import { END_KINDS } from './gfa/walkRuns'
import { groupDigits } from './graphLabels'
import { pathOrigin } from './pathAnchoring'
import {
  foldedGraph,
  gapNodeName,
  haplotypeName,
  haplotypeOf,
  recordJoin,
  threadEvents,
  walkEndAt,
} from './threadFold'
import { pushTo } from './util/groups'

import type { PathEnd, WalkEndTable, WalkRunsTables } from './gfa/walkRuns'
import type { FoldStep } from './grammar/spec'
import type { OwnRows } from './siteCarriers'
import type { SiteEncoding } from './siteEncoding'
import type {
  ContigGap,
  ReferenceStep,
  ThreadEvent,
  ThreadWalk,
} from './threadFold'
import type { Graph } from './types'
import type { Folded, RunsInput } from '@jbrowse/graph-fold'

// A window's walks read as runs, @gmod/gfa-tabix's `getRunsForRange`, folded as
// foldThreads folds the same window's cut: no step is made of a run, so a
// window too large to cut folds from the rows that state it.

/**
 * The most walks a window's runs fold from for each haplotype they hold. Past
 * it the haplotypes are in pieces here, as their assemblies are across a
 * pericentromeric stretch: 2.2 to 2.9 a haplotype on GRCh38 at
 * chr9:38.8-39.9 Mb and chr2:91.4 Mb, where HLA class II, KIR, LPA and CFH
 * hold 1.0. Such a window is cut instead, under the cut's own budgets.
 */
export const RUNS_WALKS_PER_HAPLOTYPE = 1.5

// fragment p's end on one side, as a cut's walk states it
const endOf = (table: WalkEndTable, p: number): PathEnd => ({
  kind: END_KINDS[table.kinds[p]!]!,
  pos: table.pos[p]!,
  reversed: table.reversed[p] !== 0,
  ownBp: table.ownBp[p]!,
  missingBp: table.missingBp[p]!,
})

// stretch k's step on the reference where a fragment leaves it after it, or
// enters it before it, as threadFold's referenceStep states a record's
const stretchStep = (
  { stretches }: WalkRunsTables,
  k: number,
  side: 'first' | 'last',
): ReferenceStep => {
  const against = stretches.against[k] !== 0
  const start = stretches.starts[k]!
  return {
    pos: against === (side === 'last') ? start : start + stretches.bp[k]!,
    against,
  }
}

// The fragments of `order` as tracks, each a list of fragments: those of one
// contig joined, in contig order, as threadFold's joinRecords joins a cut's
// records (recordJoin): where the walk hops from one to the next across less
// than `belowBp` of its own sequence off the reference, the contig between
// them and what each holds off the reference past its last stretch and before
// its first, all of which the joined track holds as its own bp before the
// next fragment's first stretch; and across a gap both ends state the walk
// departs across, which the joined track holds as a length-only stretch of
// its own bp, the contig between them and what each holds off the reference
// past its last stretch and before its first, in `gaps` by the fragment it
// is before.
function joinedFragments(
  runs: WalkRunsTables,
  order: readonly number[],
  origins: readonly string[],
  belowBp: number,
) {
  const { walks } = runs
  const gaps = new Map<number, ContigGap>()
  const reference = new Set(runs.reference.names)
  const stretched = (p: number) => walks.offsets[p + 1]! > walks.offsets[p]!
  const byOrigin = new Map<string, number[]>()
  for (const p of order) {
    pushTo(byOrigin, origins[p]!, p)
  }
  const groupOf = new Map<number, number[]>()
  for (const held of byOrigin.values()) {
    held.sort((a, b) => walks.starts[a]! - walks.starts[b]!)
    let group = [held[0]!]
    groupOf.set(held[0]!, group)
    for (const q of held.slice(1)) {
      const p = group.at(-1)!
      const gap = walks.starts[q]! - walks.ends[p]!
      const betweenBp = walks.tailBp[p]! + gap + walks.leadBp[q]!
      const join =
        belowBp > 0 && gap >= 0 && stretched(p) && stretched(q)
          ? recordJoin(
              {
                after: endOf(walks.after, p),
                before: endOf(walks.before, q),
                last: stretchStep(runs, walks.offsets[p + 1]! - 1, 'last'),
                first: stretchStep(runs, walks.offsets[q]!, 'first'),
              },
              gap,
              betweenBp,
              belowBp,
            )
          : undefined
      const name =
        join === 'gap'
          ? gapNodeName(origins[p]!, walks.ends[p]!, walks.starts[q]!)
          : undefined
      if (join === 'hop' || (name !== undefined && !reference.has(name))) {
        if (name !== undefined) {
          gaps.set(q, {
            name,
            length: betweenBp,
            haplotype: haplotypeName(origins[p]!),
            missingBp: walks.after.missingBp[p]!,
          })
        }
        group.push(q)
      } else {
        group = [q]
        groupOf.set(q, group)
      }
    }
  }
  return {
    groups: order.flatMap(p => {
      const group = groupOf.get(p)
      return group ? [group] : []
    }),
    gaps,
  }
}

// The runs as graph-fold's foldRuns reads them: the backbone foldThreads
// would pick of the same window's cut, its nodes the reference's, and every
// other fragment a track in the runs' order with its ends; or why not
export function threadRunsInput(runs: WalkRunsTables, joinBelowBp = 0) {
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
  const { groups: order, gaps } = joinedFragments(
    runs,
    walks.names.flatMap((_, p) => (p === backbone ? [] : [p])),
    origins,
    joinBelowBp,
  )
  const joinedWalk = (group: readonly number[]): ThreadWalk => {
    const [first, last] = [group[0]!, group.at(-1)!]
    return group.length === 1
      ? threadWalk(first)
      : {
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
                gaps.has(next)
                  ? bp
                  : bp + walks.starts[next]! - walks.ends[group[i]!]!,
              0,
            ),
        }
  }
  const held = (side: 'before' | 'after') => {
    const table = walks[side]
    const of = (group: readonly number[]) =>
      side === 'before' ? group[0]! : group.at(-1)!
    return {
      kinds: Uint8Array.from(order, g => table.kinds[of(g)]!),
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
  const lengthOnlyBefore: (string | undefined)[] = []
  const offsets = [0]
  for (const group of order) {
    group.forEach((p, i) => {
      for (let k = walks.offsets[p]!; k < walks.offsets[p + 1]!; k++) {
        const q = group[i - 1]
        at.push(k)
        lengthOnlyBefore.push(
          k === walks.offsets[p]! ? gaps.get(p)?.name : undefined,
        )
        offBefore.push(
          k === walks.offsets[p]! && q !== undefined
            ? (gaps.get(p)?.length ?? walks.tailBp[q]! + walks.leadBp[p]!)
            : stretches.offBefore[k]!,
        )
      }
    })
    offsets.push(at.length)
  }
  const spans: { start: number; end: number }[] = []
  for (
    let k = walks.offsets[backbone] ?? 0;
    k < (walks.offsets[backbone + 1] ?? 0);
    k++
  ) {
    spans.push({
      start: stretches.starts[k]!,
      end: stretches.starts[k]! + stretches.bp[k]!,
    })
  }
  const nodes = runs.reference.names.flatMap((name, i) => {
    const start = runs.reference.starts[i]!
    return spans.some(span => span.start <= start && start < span.end)
      ? [{ name, sequenceLength: runs.reference.lengths[i]!, start }]
      : []
  })
  const reference = backbone < 0 ? undefined : threadWalk(backbone)
  const input = (
    track: ThreadWalk,
  ): RunsInput<ThreadWalk & { indexOfFirstBase?: number }> => ({
    reference: {
      track: { ...track, indexOfFirstBase: nodes[0]?.start ?? 0 },
      nodes: nodes.map(({ name, sequenceLength }) => ({
        name,
        sequenceLength,
      })),
      starts: Float64Array.from(nodes, node => node.start),
    },
    tracks: order.map(joinedWalk),
    offsets: Int32Array.from(offsets),
    stretches: {
      starts: Float64Array.from(at, k => stretches.starts[k]!),
      bp: Float64Array.from(at, k => stretches.bp[k]!),
      against: Uint8Array.from(at, k => stretches.against[k]!),
      offBefore: Float64Array.from(offBefore),
      ...(gaps.size > 0 ? { lengthOnlyBefore } : {}),
    },
    leadBp: Float64Array.from(order, g => walks.leadBp[g[0]!]!),
    tailBp: Float64Array.from(order, g => walks.tailBp[g.at(-1)!]!),
    ends: { before: held('before'), after: held('after') },
  })
  return runs.revisited !== 0
    ? {
        reason: Number.isNaN(runs.revisited)
          ? 'the walk file does not say how many nodes its reference passes more than once, so a run off it may be a copy of reference sequence and not a variant'
          : `the reference passes ${runs.revisited} nodes of the graph more than once, so a run off it may be a copy of reference sequence and not a variant`,
      }
    : order.length + 1 > RUNS_WALKS_PER_HAPLOTYPE * haplotypes
      ? {
          reason: `the ${groupDigits(haplotypes)} haplotypes here are in ${groupDigits(order.length + 1)} pieces, more than ${RUNS_WALKS_PER_HAPLOTYPE} a haplotype, so the window is cut rather than folded from runs`,
        }
      : !reference
        ? { reason: 'the graph has no reference walk' }
        : {
            input: input(reference),
            walks: [reference, ...order.map(joinedWalk)],
            refName: runs.refName,
            referencePath,
            departing: runs.departing.names,
            referenceGoesOn: {
              start: walks.trimmedBefore[backbone]! > 0,
              end: walks.trimmedAfter[backbone]! > 0,
            },
            gaps: [...gaps.values()],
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
}

/** foldThreadRuns of runs threadRunsInput has read */
export function foldThreadRunsInput(
  read: ThreadRunsRead,
  belowBp: number,
  { cluster = true, name, sites, encoding, ownRuns }: ThreadRunsOptions = {},
): ThreadRunsFoldResult {
  const ready = read.input === undefined ? undefined : read
  const fold =
    ready &&
    foldRuns(ready.input, {
      threshold: belowBp,
      cluster,
      openSites: sites === 'open' ? 'all' : [...(sites ?? [])],
      referenceRevisits: 0,
    })
  const threads = (
    kept: Folded<ThreadWalk>,
    {
      walks,
      refName,
      referencePath,
      departing,
      referenceGoesOn,
      gaps,
      input,
    }: NonNullable<typeof ready>,
  ): ThreadRunsFoldResult => {
    const graph = foldedGraph(kept, {
      name: name ?? refName,
      refName,
      referencePath,
      tracks: walks,
      gaps,
      // the runs' ends are of the walks after the reference
      endOf: (w, side) =>
        w === 0 ? undefined : walkEndAt(input.ends, w - 1, side),
      departing,
      sites,
      foldedSites: foldedSitesOf(kept),
      encoding,
      ownRuns,
      referenceGoesOn,
    })
    return {
      folded: true,
      graph,
      events: threadEvents(kept, walks, graph),
      walks,
    }
  }
  return !ready || !fold
    ? {
        folded: false,
        reason: read.reason ?? 'nothing to fold',
      }
    : fold.folded
      ? threads(fold, ready)
      : { folded: false, reason: fold.reason }
}

/**
 * The graph foldThreads draws of a window's cut, from the same window's runs
 * instead, @gmod/gfa-tabix's `getRunsForRange`: every difference between its
 * walks under `belowBp` merged into the reference and its walks as threads,
 * an end that leaves the window drawn as far as the runs say it goes; or why
 * not. `name` names the graph, the reference sequence by default. The key
 * tells a haplotype that departs across the whole window from one with no
 * walk there by the runs' `departing`. With `ownRuns`, @gmod/gfa-tabix's
 * `ownRuns` of the same runs, each site's node holds its `carriers`.
 */
export function foldThreadRuns(
  runs: WalkRunsTables,
  belowBp: number,
  opts: ThreadRunsOptions = {},
): ThreadRunsFoldResult {
  return belowBp > 0
    ? foldThreadRunsInput(threadRunsInput(runs, belowBp), belowBp, opts)
    : { folded: false, reason: 'nothing to fold' }
}
