import { REFERENCE_RANK, isAnchored, isBackbone } from './anchoredNodes'
import {
  panSNFields,
  panSNHaplotype,
  panSNMatchesPrefix,
  panSNSample,
} from './pansn'
import { PathVisitsBuilder } from './pathVisits'
import { wellKnownSample } from './reference.ts'
import { groupBy } from './util/groups'

import type { AnchoredNode } from './anchoredNodes'
import type { PathVisits } from './pathVisits'
import type { Graph, GraphNode, GraphPath, PathOrigin } from './types'

// Reference coordinates for a GFA that tags none of its segments with one.
//
// rGFA writes the fact per segment (SN/SO/SR). A pggb / odgi / Minigraph-Cactus
// graph writes the same fact once per path and leaves the arithmetic to the
// reader: walking a path's steps in order, accumulating segment lengths,
// assigns every segment that path visits an interval on the path's own
// sequence. Same information, different encoding — so a general GFA is not a
// degraded rGFA, and the anchored layouts work on it once the walk is done.
//
// It carries one thing rGFA cannot: a segment's *carriage*, the set of
// assemblies that actually traverse it. rGFA's SR is build order, so there the
// most a segment can say is which assembly first contributed it.

// A cut subgraph states where it sits only in its path names, so the range is
// split off here rather than carried as part of the name: no assembly has a
// sequence called `K12#1#chr:1004500-1004961`, and PanSN parsing of it yields
// a contig no linear view can open. Two tools write it:
//
// - `odgi extract`: `K12#1#chr:1004500-1004961`, absolute on the sequence
// - `vg find`/`vg chunk`: `B97#0#chr8#145994[348002-349740]`, where the
//   bracketed range counts from the GBZ fragment's start, the fourth PanSN
//   field (Minigraph-Cactus clipping splits a contig into such fragments)
//
// Anchored on the digits rather than on a trailing colon, because a stable name
// may legitimately contain one (the same hazard gfaParser's tag splitting has).
function readPathName(pathName: string, stepsBp?: number) {
  const spans = (start: string, end: string) =>
    stepsBp === undefined || +end - +start === stepsBp
  const colon = /:(\d+)-(\d+)$/.exec(pathName)
  const cut =
    colon &&
    (stepsBp === undefined || stepsBp > 0) &&
    spans(colon[1]!, colon[2]!)
      ? colon
      : undefined
  const uncut = cut ? pathName.slice(0, cut.index) : pathName
  const piece = /\[(\d+)(?:-(\d+))?\]$/.exec(uncut)
  const bracket =
    piece && (piece[2] === undefined || cut || spans(piece[1]!, piece[2]))
      ? piece
      : undefined
  const whole = bracket ? uncut.slice(0, bracket.index) : uncut
  const field =
    whole.split('#').length === 4 ? /#(\d+)$/.exec(whole) : undefined
  return {
    name: field ? whole.slice(0, field.index) : whole,
    start: +(cut?.[1] ?? 0) + +(bracket?.[1] ?? 0) + +(field?.[1] ?? 0),
  }
}

export const pathOrigin = (pathName: string) => readPathName(pathName)

// The walk a name names, for every key that names one: in full, by one of its
// pieces, or by the start of one walk's PanSN name up to a `#`. `begun` lists
// the walks a name that settles on none begins
export function walkNamed(pathNames: readonly string[], asked: string) {
  const firstPieces = new Map(
    pathNames.toReversed().map(name => [pathOrigin(name).name, name]),
  )
  const begun = [...firstPieces].filter(([origin]) =>
    origin.startsWith(`${asked}#`),
  )
  const walk = firstPieces.has(pathOrigin(asked).name)
    ? asked
    : begun.length === 1
      ? begun[0]![1]
      : undefined
  return { walk, begun: begun.map(([origin]) => origin).toReversed() }
}

// A P line's path name and where it starts on that path, as gfa-to-tabix's
// read_path_name reads them once the bp of its steps are known: odgi's
// `:start-end` only where the steps span it, beneath it vg's `[start]` or
// `[start-end]`, beneath that the digits of a fourth `#` field, the starts
// adding up. A suffix the steps do not span is part of the name, and a name
// with none is its own coordinates from 0. It ends its start plus its bp.
export function pathRecord(pathName: string, bp: number) {
  const { name, start } = readPathName(pathName, bp)
  return { name, start, end: start + bp }
}

// A suffix its steps do not span is part of a record's name (pathRecord)
export const recordWalk = (visits: PathVisits | undefined, name: string) =>
  visits !== undefined && visits.pathIndex(name) >= 0
    ? name
    : pathOrigin(name).name

export const pathWalk = (
  visits: PathVisits | undefined,
  path: Pick<GraphPath, 'name' | 'walk'>,
) => recordWalk(visits, path.walk ?? path.name)

type FiledWalks = Pick<Graph, 'paths' | 'pathVisits'>

export function walkOriginName(graph: FiledWalks, walk: string) {
  const record = graph.paths?.find(
    path => recordWalk(graph.pathVisits, path.name) === walk,
  )
  return record ? pathOrigin(record.name).name : walk
}

export const isReferenceWalk = (
  graph: FiledWalks & Pick<Graph, 'referencePath'>,
  name: string,
) =>
  graph.referencePath !== undefined &&
  pathOrigin(name).name === walkOriginName(graph, graph.referencePath)

export function spanStated(
  record: { start?: number; end?: number },
  bp: number,
) {
  return (
    record.start !== undefined &&
    record.end !== undefined &&
    record.end - record.start === bp
  )
}

// Where a stretch of a record's steps, `first` to `last`, lies on its
// contig: its start past the steps before it, and its end where the record
// states a span its own steps agree with and the graph draws its nodes at
// their own lengths
export function stretchSpan(
  graph: Pick<Graph, 'threadFold'>,
  path: GraphPath,
  lengthOf: (id: string) => number,
  first: number,
  last: number,
) {
  const bp = (from: number, to: number) =>
    path.nodeIds.slice(from, to).reduce((sum, id) => sum + lengthOf(id), 0)
  const start =
    path.start === undefined
      ? undefined
      : path.start +
        (path.readsFromEnd ? bp(last + 1, path.nodeIds.length) : bp(0, first))
  const agrees =
    !graph.threadFold && spanStated(path, bp(0, path.nodeIds.length))
  return {
    start,
    end:
      agrees && start !== undefined ? start + bp(first, last + 1) : undefined,
  }
}

export function stepStarts(
  record: Pick<GraphPath, 'nodeIds' | 'readsFromEnd'>,
  lengthOf: (id: string) => number,
  recordStart: number,
) {
  const lengths = record.nodeIds.map(lengthOf)
  const bp = lengths.reduce((sum, length) => sum + length, 0)
  let stepped = 0
  return lengths.map(length => {
    const before = stepped
    stepped += length
    return recordStart + (record.readsFromEnd ? bp - stepped : before)
  })
}

export function stepsAlongContig(
  record: Pick<GraphPath, 'nodeIds' | 'readsFromEnd'>,
  lengthOf: (id: string) => number,
  recordStart: number,
) {
  const starts = stepStarts(record, lengthOf, recordStart)
  const steps = record.nodeIds.map((id, i) => ({ id, start: starts[i]! }))
  return record.readsFromEnd ? steps.toReversed() : steps
}

export interface PathSteps {
  name: string
  start: number
  steps: { id: string; strand: '+' | '-' }[]
}

// The single walk. Every segment visit lands in `pathVisits` at the bp its own
// path reaches it at; `anchorPaths` is what the walk learned about the paths
// themselves, which is what a reference-path picker lists.
export function surveyPaths(
  paths: PathSteps[],
  lengthOf: (segmentId: string) => number,
) {
  const anchorPaths: PathOrigin[] = []
  const visits = new PathVisitsBuilder()
  for (const path of paths) {
    const sample = panSNSample(path.name)
    const p = visits.pathOf(path.name, sample)
    let pos = path.start
    for (const step of path.steps) {
      visits.addAt(visits.declare(step.id), p, pos, step.strand === '-')
      pos += lengthOf(step.id)
    }
    anchorPaths.push({
      name: path.name,
      sample,
      start: path.start,
      length: pos - path.start,
    })
  }
  return { anchorPaths, pathVisits: visits.build() }
}

// Which path x is drawn on. This is a choice, not a fact: a general GFA's path
// names are arbitrary and nothing in the file marks one of them as the
// reference, so a preference is matched against a path's PanSN sample name (the
// assembly a subgraph was cut against, which is how the launch path knows) and
// then against its full name. With no preference the first path in the file
// wins, which is where pggb and odgi leave the reference.
export function chooseReferencePath(
  anchorPaths: PathOrigin[],
  preferred: string | undefined,
) {
  const walk =
    preferred === undefined
      ? undefined
      : walkNamed(
          anchorPaths.map(path => path.name),
          preferred,
        ).walk
  const named = walk === undefined ? undefined : pathOrigin(walk).name
  return (
    anchorPaths.find(path => pathOrigin(path.name).name === named) ??
    anchorPaths.find(path => path.sample === preferred) ??
    anchorPaths[0]
  )
}

// Rank on a path-derived graph is the one distinction the paths support: on the
// reference path or off it. rGFA's higher ranks are minigraph's build order,
// which a path GFA has no equivalent of, so drawing more rows than this would
// be drawing structure the file does not state.
const OFF_REFERENCE_RANK = 1

// A segment the reference path visits sits on the backbone at the offset that
// visit reaches it. One it never visits is an alternate allele, placed on the
// coordinates of the path first in name order that carries it, as gfa-to-tabix
// places it — the same asymmetry rGFA has, where a rank>0 segment's SO is an offset on the assembly that
// contributed the sequence rather than on the reference.
//
// **First visit wins** when a path reaches the same segment more than once, and
// collapsed repeats make that real rather than hypothetical: pggb folds the
// E. coli rRNA operons into shared segments, so every strain's path walks them
// twice (`odgi depth` reaches 10 over a five-strain graph at chr:4,167,000 and
// chr:3,942,000). A node draws as one tube at one x, so the alternative to
// picking a copy is one tube spanning both, claiming reference the segment does
// not occupy. The repeat stays visible as depth: such a node's traversal count
// is a multiple of the path count.
function anchorNode(
  node: GraphNode,
  visits: PathVisits,
  reference: number,
  samplesOf: (slot: number) => string[],
  unstated: ReadonlySet<string>,
): GraphNode {
  const slot = visits.slot(node.name)
  if (slot < 0 || visits.offsets[slot] === visits.offsets[slot + 1]) {
    return node
  }
  const own = visits.firstBy(slot, reference)
  const anchor = own >= 0 ? own : visits.firstByName(slot)
  const refName = visits.paths[visits.path[anchor]!]!
  return {
    ...node,
    stable: {
      refName,
      start: visits.start[anchor]!,
      rank: own >= 0 ? REFERENCE_RANK : OFF_REFERENCE_RANK,
      strand: visits.strand(anchor),
      ...(unstated.has(refName) ? { startUnstated: true } : {}),
    },
    samples: samplesOf(slot),
  }
}

function statedStrand(node: AnchoredNode, visits: PathVisits, p: number) {
  const slot = visits.slot(node.name)
  const first = slot >= 0 && p >= 0 ? visits.firstBy(slot, p) : -1
  const atStart =
    first >= 0 ? visits.startingAt(slot, p, node.stable.start) : -1
  return first >= 0 ? visits.strand(atStart >= 0 ? atStart : first) : undefined
}

export function stateStrands(nodes: GraphNode[], visits: PathVisits) {
  for (const node of nodes) {
    const strand =
      isAnchored(node) && node.stable.strand === undefined
        ? statedStrand(node, visits, visits.pathIndex(node.stable.refName))
        : undefined
    if (isAnchored(node) && strand) {
      node.stable.strand = strand
    }
  }
}

// A segment's samples, sorted, by each path's sample's place in the graph's
// samples sorted once: sorting each node's own was 40 M string comparisons on
// KIV-2 cut with every haplotype, whose 22 k nodes are each walked by most of
// its 233 samples. A node every sample walks shares one list.
function sampleSorter(visits: PathVisits) {
  const sorted = [...new Set(visits.samples)].sort()
  const rank = new Map(sorted.map((sample, i) => [sample, i]))
  const pathRank = Int32Array.from(visits.samples, s => rank.get(s)!)
  const seen = new Uint8Array(sorted.length)
  const ranks = new Int32Array(sorted.length)
  return (slot: number) => {
    let n = 0
    for (let i = visits.offsets[slot]!; i < visits.offsets[slot + 1]!; i++) {
      const r = pathRank[visits.path[i]!]!
      if (seen[r] === 0) {
        seen[r] = 1
        ranks[n++] = r
      }
    }
    let out: string[]
    if (n === sorted.length) {
      out = sorted
      seen.fill(0)
    } else if (n * 8 < sorted.length) {
      const found = ranks.subarray(0, n)
      found.forEach(r => (seen[r] = 0))
      out = Array.from(found.sort(), r => sorted[r]!)
    } else {
      // most samples: read them off in order rather than sort
      out = []
      for (let r = 0; r < sorted.length; r++) {
        if (seen[r] === 1) {
          seen[r] = 0
          out.push(sorted[r]!)
        }
      }
    }
    return out
  }
}

// Re-runnable against a different reference path at no parsing cost, which is
// what the picker needs: the walk is already recorded in `pathVisits`, and only
// which path counts as rank 0 changes. The graph's `revisited` is a count for
// the path it was anchored on, or its first before it is anchored, so another
// path's is counted from its own visits; a source that states no count has
// none for any path.
export function anchorFromPaths(graph: Graph, preferred: string | undefined) {
  const { anchorPaths, pathVisits, revisited } = graph
  const reference =
    anchorPaths && pathVisits
      ? chooseReferencePath(anchorPaths, preferred)
      : undefined
  if (!reference || !anchorPaths || !pathVisits) {
    return graph
  }
  const samplesOf = sampleSorter(pathVisits)
  const unstated = new Set(
    anchorPaths.filter(path => path.startUnstated).map(path => path.name),
  )
  const referenceIndex = pathVisits.pathIndex(reference.name)
  const counted = graph.referencePath ?? anchorPaths[0]?.name
  const recount =
    revisited !== undefined &&
    !Number.isNaN(revisited) &&
    counted !== undefined &&
    pathOrigin(counted).name !== pathOrigin(reference.name).name
  return {
    ...graph,
    nodes: graph.nodes.map(node =>
      anchorNode(node, pathVisits, referenceIndex, samplesOf, unstated),
    ),
    anchoredBy: 'paths',
    referencePath: reference.name,
    ...(recount ? { revisited: pathVisits.revisitedBy(referenceIndex) } : {}),
  } satisfies Graph
}

// rGFA states coordinates on every segment, so only a graph that states none
// has to derive them. A GFA with neither tags nor paths comes back untouched
// and falls through to the force layout, which is the honest answer for it.
export function anchorGraph(graph: Graph, preferred: string | undefined) {
  if (graph.anchoredBy !== 'tags') {
    return anchorFromPaths(graph, preferred)
  }
  const referencePath = taggedReferencePath(graph)
  return referencePath ? { ...graph, referencePath } : graph
}

const namesWalk = (walk: string, asked: string) =>
  panSNMatchesPrefix(walk, asked) ||
  wellKnownSample(asked) === panSNSample(walk)

export function anchoredAlong(graph: Graph, asked: string) {
  const tagged = graph.anchoredBy === 'tags'
  const along = tagged
    ? (graph.referencePath ?? graph.nodes.find(isBackbone)?.stable.refName)
    : graph.anchorPaths && chooseReferencePath(graph.anchorPaths, asked)?.name
  return {
    tagged,
    along,
    alongIsAsked: along !== undefined && namesWalk(along, asked),
    askedIsAWalk: !!graph.anchorPaths?.some(path =>
      namesWalk(path.name, asked),
    ),
  }
}

// The path an rGFA's rank-0 segments name as their SN, where the graph has it:
// a gfa-to-tabix walk cut tags the reference walk's segments this way
function taggedReferencePath(graph: Graph) {
  const refName = graph.nodes.find(n => n.stable?.rank === 0)?.stable?.refName
  return refName !== undefined &&
    graph.anchorPaths?.some(p => p.name === refName)
    ? refName
    : undefined
}

// `graph`'s origins once each walk is cut down to the steps `kept` gives it,
// by path name, the first of them at index `first` of the whole walk: it
// starts that much further along its sequence and covers only those steps. A
// walk in several pieces cannot say which piece an origin belongs to, so its
// origin stands.
export function trimOrigins(
  graph: Graph,
  kept: Map<string, { first: number; nodeIds: string[] }>,
) {
  if (!graph.anchorPaths) {
    return undefined
  }
  const lengthOf = new Map(graph.nodes.map(n => [n.id, n.length]))
  const bp = (ids: string[], end = ids.length) => {
    let sum = 0
    for (let i = 0; i < end; i++) {
      sum += lengthOf.get(ids[i]!) ?? 0
    }
    return sum
  }
  const byOrigin = groupBy(graph.paths ?? [], p =>
    recordWalk(graph.pathVisits, p.name),
  )
  return graph.anchorPaths.map(o => {
    const pieces = byOrigin.get(o.name)
    const path = pieces?.length === 1 ? pieces[0]! : undefined
    const stretch = path && kept.get(path.name)
    return path && stretch
      ? {
          ...o,
          start:
            o.start +
            (path.readsFromEnd
              ? bp(path.nodeIds) -
                bp(path.nodeIds, stretch.first) -
                bp(stretch.nodeIds)
              : bp(path.nodeIds, stretch.first)),
          length: bp(stretch.nodeIds),
        }
      : o
  })
}

export interface ReferenceVisit {
  start: number
  strand: '+' | '-'
}

// Where the reference starts each visit to a node and which way it reads the
// node there, for a node it walks more than once: a collapsed repeat's stable
// start is only its first visit, and an inverted copy reads it backwards.
export function referenceVisits(graph: Pick<Graph, 'pathVisits'>) {
  const { pathVisits } = graph
  const cache = new Map<string, ReferenceVisit[]>()
  return (node: AnchoredNode) => {
    let visits = cache.get(node.id)
    if (!visits) {
      visits = []
      const slot = pathVisits ? pathVisits.slot(node.name) : -1
      const p = slot >= 0 ? pathVisits!.pathIndex(node.stable.refName) : -1
      if (p >= 0) {
        for (
          let i = pathVisits!.offsets[slot]!;
          i < pathVisits!.offsets[slot + 1]!;
          i++
        ) {
          if (pathVisits!.path[i] === p) {
            visits.push({
              start: pathVisits!.start[i]!,
              strand: pathVisits!.strand(i),
            })
          }
        }
      }
      if (visits.length < 2) {
        visits = [
          { start: node.stable.start, strand: node.stable.strand ?? '+' },
        ]
      }
      cache.set(node.id, visits)
    }
    return visits
  }
}

export function referenceVisitStarts(graph: Graph) {
  const visitsOf = referenceVisits(graph)
  return (node: AnchoredNode) => visitsOf(node).map(v => v.start)
}

// Where the reference's walk starts each visit to a node, by the node's index:
// `first` at its first visit, NaN for a node it never visits, and `again`
// every visit's start for a node it visits more than once, as a collapsed
// repeat makes it. Its records are visited in the order they lie on its
// contig.
export function referenceCopies(nodes: number) {
  const first = new Float64Array(nodes).fill(Number.NaN)
  const again = new Map<number, number[]>()
  return {
    first,
    again,
    visit: (node: number, start: number) => {
      const starts = again.get(node)
      if (starts) {
        starts.push(start)
      } else if (Number.isNaN(first[node]!)) {
        first[node] = start
      } else {
        again.set(node, [first[node]!, start])
      }
    },
  }
}

export type ReferenceCopies = Pick<
  ReturnType<typeof referenceCopies>,
  'first' | 'again'
>

// A walk's steps in the order it takes them, its pieces one after another in
// contig order
export interface PlacedSteps {
  steps: number
  // each step's node, negative for a gap between two pieces
  nodes: Int32Array
  bp: (node: number) => number
  // whether a node is a stretch not loaded, which nothing places
  unloaded: (node: number) => boolean
  // where the walk's records have each step on its own contig, for the
  // reference's walk
  own?: Float64Array | undefined
  // where the source states each step lies on the reference, NaN off it
  stated?: Float64Array | undefined
}

/**
 * Where each step of a walk lies on the reference, NaN off it, into `places`:
 * the one placement a walk's row and its lane under the reference ramp read.
 *
 * The reference's own steps lie where its records have them. A walk whose
 * source states each step's pass, as a walk file's tables do, takes it where
 * the cut's reference holds that pass. Any other is placed outward from its
 * first step on a node the reference passes once, or from its first step with
 * none: a step on a node the reference passes more than once takes the pass
 * nearest where the step beside it left the reference, so a copy of a
 * collapsed repeat follows the reference copy it continues, and of two passes
 * as near, the one that abuts it. The first step placed takes its node's
 * first pass.
 */
export function placeOnReference(
  { first, again }: ReferenceCopies,
  { steps, nodes, bp, unloaded, own, stated }: PlacedSteps,
  places: Float64Array,
) {
  const placeable = (i: number) => nodes[i]! >= 0 && !unloaded(nodes[i]!)
  const nearest = (id: number, cursor: number, abutting?: 'start' | 'end') => {
    const starts = again.get(id)
    let best = first[id]!
    if (starts && !Number.isNaN(cursor)) {
      const len = bp(id)
      let bestGap = Infinity
      for (const start of starts) {
        const gap = Math.min(
          Math.abs(start - cursor),
          Math.abs(start + len - cursor),
        )
        const abuts =
          abutting !== undefined &&
          (abutting === 'start' ? start : start + len) === cursor
        if (gap < bestGap || (gap === bestGap && abuts)) {
          best = start
          bestGap = gap
        }
      }
    }
    return best
  }
  const outward = (origin: number, toward: 1 | -1) => {
    let cursor = Number.NaN
    let abutting: 'start' | 'end' | undefined
    let neighbour = Number.NaN
    for (let i = origin; i >= 0 && i < steps; i += toward) {
      const id = nodes[i]!
      const place = placeable(i) ? nearest(id, cursor, abutting) : Number.NaN
      places[i] = place
      if (!Number.isNaN(place)) {
        const placeEnd = place + bp(id)
        const turned = toward > 0 ? placeEnd === neighbour : place === neighbour
        const leftward = toward > 0 === turned
        cursor = leftward ? place : placeEnd
        abutting = leftward ? 'end' : 'start'
        neighbour = toward > 0 ? place : placeEnd
      }
    }
  }
  const holds = (id: number, start: number) =>
    first[id] === start || again.get(id)?.includes(start) === true
  const passedOnce = (i: number) =>
    placeable(i) && !Number.isNaN(first[nodes[i]!]!) && !again.has(nodes[i]!)
  if (own) {
    for (let i = 0; i < steps; i++) {
      places[i] = placeable(i) ? own[i]! : Number.NaN
    }
  } else if (stated) {
    for (let i = 0; i < steps; i++) {
      const at = stated[i]!
      places[i] =
        !Number.isNaN(at) && placeable(i) && holds(nodes[i]!, at)
          ? at
          : Number.NaN
    }
  } else {
    let anchor = 0
    while (anchor < steps && !passedOnce(anchor)) {
      anchor++
    }
    const origin = anchor < steps ? anchor : 0
    outward(origin, 1)
    outward(origin, -1)
  }
}

// The haplotype a walk record is of: `sample#hap` of a PanSN name, its
// haplotype a number or a word, as in `HG002#mat#chr1`, else the name less any
// range, so the pieces of one haplotype count once
export const haplotypeOf = (name: string) => {
  const origin = pathOrigin(name).name
  const fields = panSNFields(origin)
  return fields
    ? `${fields.sample}#${fields.haplotype}`
    : (panSNHaplotype(origin) ?? origin)
}
