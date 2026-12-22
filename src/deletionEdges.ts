import { firstNodeAtOrAfter, isBackbone } from './anchoredNodes'
import { unclipped } from './layout/trimToWindow'
import { referenceVisits } from './pathAnchoring'
import { canonicalEdgeOrder } from './util/canonicalOrder'
import { disjointSets } from './util/disjointSets'
import {
  computeEdgeCurves,
  edgeJoinOf,
  routedEdgeCurves,
  strandSides,
} from './util/geometry'
import { groupBy, pushTo } from './util/groups'
import { partitionPoint } from './util/partitionPoint'

import type { AnchoredNode } from './anchoredNodes'
import type { ReferenceVisit } from './pathAnchoring'
import type { Graph, GraphEdge, NodeSegment } from './types'
import type { AxisScale } from './util/geometry'

// A deletion is the one kind of variation this view could not draw, and the
// reason is structural rather than cosmetic: extra sequence is a *node*, so it
// gets a tube, a colour and a hover. Missing sequence is an **edge** — a link
// from one backbone segment to another that is not its neighbour — and every
// edge in the drawing was painted the same grey, so the graph said nothing about
// the events a linear view is worst at.
//
// It needs no new data. Both endpoints of such an edge carry rGFA coordinates on
// the same stable sequence, so the bp the haplotype skips is the gap between
// them, and the whole classification is arithmetic on SN/SO plus the segment
// lengths already parsed. On the hosted HPRC graph it finds 8 deletions in the
// 200 kb MHC class II window against 78 attributed alleles, and 1 in the 70 kb
// C4 window.
//
// Two things this deliberately does not do:
//
//   - it does not attribute the deletion to a haplotype. A backbone-to-backbone
//     skip has GRCh38 at both ends, so there is no `SN` naming a donor: a
//     deletion only carries a donor when it also carries novel sequence, and
//     then it is not a clean deletion any more.
//   - it does not treat a same-position link as a deletion. Adjacent backbone
//     segments abut (gap 0) and a substitution's flanks can overlap by the
//     aligned bases, so only a positive gap counts.

// A skip has to clear this to be drawn as a deletion. minigraph's SV-resolution
// graph does not record anything smaller than tens of bp, so this is not a
// biological threshold but a guard against calling a rounding artifact a
// deletion — abutting segments are the common case and they must not light up.
export const MIN_DELETION_BP = 1

// What a key calls a skip, by the reference it skips
export const deletionKey = (reference?: string) =>
  `skips part of ${reference ?? 'the reference'}`

// What a key calls a skip that runs past the window, with one end in view
export const openSkipKey = (reference?: string) =>
  `skips ${reference ?? 'the reference'} past the region's edge`

// What a key calls a skip under threads.mark 'line', where the sequence a
// haplotype taking it carries is drawn apart, as a stub off the reference the
// key names as an insertion, so the skip itself is the deletion
export const lineDeletionKey = (reference?: string) =>
  `deletion from ${reference ?? 'the reference'}`

// What a key calls the lane a straight layout lifts over a stretch some
// haplotypes read backwards (util/edgeCurves.ts liftTurns)
export const TURN_KEY = 'inversion'

// What a key calls the two skips over neighbouring blocks some walk reads in
// swapped order (rearrangements.ts), whose sequence it has
export const SWAP_KEY = 'two blocks in swapped order'

// What a hover over one of them says: the bp it passes over, and the bp of the
// block it is swapped with, before it or after
export const swapHoverText = (
  bp: string,
  other: string,
  first: boolean,
  reference?: string,
) =>
  `${bp} of ${reference ?? 'the reference'}, swapped with the ${other} ${first ? 'after' : 'before'} it`

// What a hover over a skip says, in the key's words, with how many bp it skips
// where it knows
export const deletionHoverText = (bp: string | undefined, reference?: string) =>
  bp ? `skips ${bp} of ${reference ?? 'the reference'}` : deletionKey(reference)

// What a hover over a link that turns strand says, in the key's words, with how
// many bp of the reference it turns
export const inversionHoverText = (bp: string, reference?: string) =>
  `${TURN_KEY}, ${bp} of ${reference ?? 'the reference'}`

// What of a graph says which links skip reference sequence
export type SkipGraph = Pick<Graph, 'nodes' | 'edges' | 'paths' | 'pathVisits'>

export interface DeletionEdge {
  // index into graph.edges, which is what the renderer keys its curve ranges by
  edgeIndex: number
  // the edge's own endpoints, so anything that needs the arc as it is DRAWN can
  // rebuild it (edgeCurvesOf) instead of approximating it from `bypassed`
  from: string
  to: string
  fromStrand?: '+' | '-'
  toStrand?: '+' | '-'
  refName: string
  start: number
  end: number
  startUnstated?: true
  bp: number
  // Backbone node ids whose reference interval lies inside the skipped span:
  // the route a haplotype taking this edge does NOT take. An anchored layout
  // bows the deletion's arc around them; a force layout sizes its route off
  // them (deletionRoutes.ts).
  bypassed: string[]
}

// Where the backbone this deletion bypasses is drawn, as points. `bowAround`
// turns them into how far and which way the arc bows; this only has to say which
// points they are, and is shared so the geometry that draws the arc, the index
// that hit-tests it and the overlay that labels it all bow around the same run.
function bypassedPoints(
  nodePositions: Record<string, { x: number; y: number }[]>,
  bypassed: string[],
) {
  return bypassed.flatMap(id => nodePositions[id] ?? [])
}

// An edge's curve as drawn: along its route where a force layout ran one,
// else bowed round what it bypasses. Undefined where an end has no position.
export function edgeCurvesOf(
  nodePositions: Record<string, NodeSegment[]>,
  edge: GraphEdge,
  axis: AxisScale,
  bypassed: string[] | undefined,
  route: NodeSegment[] | undefined,
  stranded: boolean,
) {
  const from = nodePositions[edge.from]
  const to = nodePositions[edge.to]
  if (!from?.length || !to?.length) {
    return undefined
  }
  return route
    ? routedEdgeCurves(
        from,
        to,
        route,
        stranded ? strandSides(edge) : undefined,
      )
    : computeEdgeCurves(
        from,
        to,
        edgeJoinOf(edge, stranded),
        axis,
        bypassed ? bypassedPoints(nodePositions, bypassed) : [],
      )
}

// The backbone by stable sequence, each sorted by start, so the run a deletion
// bypasses is a slice rather than a scan. Filtering the whole backbone per
// candidate edge is O(edges x backbone), which at the node budget this view
// accepts (20,000) is hundreds of millions of comparisons for a pass that runs
// once per graph.
function backboneBySequence(graph: SkipGraph) {
  const bySequence = groupBy(
    graph.nodes.filter(isBackbone),
    node => node.stable.refName,
  )
  for (const list of bySequence.values()) {
    list.sort((a, b) => a.stable.start - b.stable.start)
  }
  return bySequence
}

// Backbone nodes lying wholly inside [start, end) on `refName`. Sorted by
// start, so the candidates are one contiguous run and the walk stops at the
// first node starting past the end; only the upper bound still needs testing
// per node, since a long node can start inside and finish outside.
function bypassedNodes(
  nodes: AnchoredNode[] | undefined,
  start: number,
  end: number,
) {
  const bypassed: string[] = []
  if (nodes) {
    for (let i = firstNodeAtOrAfter(nodes, start); i < nodes.length; i++) {
      const node = nodes[i]!
      if (node.stable.start >= end) {
        break
      }
      if (node.stable.start + node.length <= end) {
        bypassed.push(node.id)
      }
    }
  }
  return bypassed
}

// A link leaves the END of `from` as it reads it and arrives at the START of
// `to`. Read the way the reference reads a node at a visit, its end is its
// right side, so a link leaves `from` on the right when the two readings agree
// and arrives at `to` on the left when they do. An inverted copy reads the node
// the other way, so each visit is judged by its own reading.
//
// A deletion joins the right side of the left node to the left side of the
// right one, from whichever strand the file states it: `L 1 + 3 +`, or the
// same link as `L 3 - 1 -`. `L 3 + 1 +` joins the right side of the RIGHT node
// to the left side of the left one, sequence read again, a duplication. A link
// with one reading against the reference lands on a node's far side, an
// inversion. Neither skips anything. Coordinates alone could not tell them
// from a deletion: each was drawn as one, and hidden with them by default.
//
// A link stating no strands is judged by its coordinates, as all once were.
function skipsBetween(
  edge: GraphEdge,
  from: ReferenceVisit,
  to: ReferenceVisit,
  forwards: boolean,
) {
  const { fromStrand, toStrand } = edge
  if (fromStrand === undefined || toStrand === undefined) {
    return true
  }
  const leavesRight = fromStrand === from.strand
  const arrivesLeft = toStrand === to.strand
  return forwards ? leavesRight && arrivesLeft : !leavesRight && !arrivesLeft
}

// A span a link skips, and whether it leaves at the start of it
interface SkippedSpan {
  start: number
  end: number
  forwards: boolean
}

// The span a link skips, measured at the reference visits nearest each other
// whose sides it joins as a deletion would: a link a collapsed repeat's second
// copy walks joins its nodes there, and abuts, though their first visits lie a
// copy apart. Undefined where no pair of visits has it skip forwards.
function skippedSpan(
  edge: GraphEdge,
  from: AnchoredNode,
  to: AnchoredNode,
  pairs: [ReferenceVisit, ReferenceVisit][],
) {
  let best: SkippedSpan | undefined
  for (const [a, b] of pairs) {
    const forwards = a.start <= b.start
    const span = forwards
      ? { start: a.start + from.length, end: b.start }
      : { start: b.start + to.length, end: a.start }
    if (
      skipsBetween(edge, a, b, forwards) &&
      (!best ||
        Math.abs(span.end - span.start) < Math.abs(best.end - best.start))
    ) {
      best = { ...span, forwards }
    }
  }
  return best
}

function everyVisitPair(
  from: AnchoredNode,
  to: AnchoredNode,
  visitsOf: (node: AnchoredNode) => ReferenceVisit[],
) {
  return visitsOf(from).flatMap(a =>
    visitsOf(to).map((b): [ReferenceVisit, ReferenceVisit] => [a, b]),
  )
}

function referenceVisitAt(graph: SkipGraph) {
  const { pathVisits } = graph
  return (node: AnchoredNode, start: number) => {
    let visit: ReferenceVisit | undefined
    if (pathVisits) {
      const p = pathVisits.pathIndex(node.stable.refName)
      const slot = pathVisits.slot(node.name)
      if (slot >= 0 && p >= 0) {
        for (
          let i = pathVisits.offsets[slot]!;
          i < pathVisits.offsets[slot + 1]! && !visit;
          i++
        ) {
          if (pathVisits.path[i] === p && pathVisits.start[i] === start) {
            visit = { start, strand: pathVisits.strand(i) }
          }
        }
      }
    }
    return visit
  }
}

// By edge index, the distinct pairs of passes the steps crossing a link state,
// `from` first; a step does not say which way it reads its node, so a crossing
// counts for every link joining the two
function statedCrossings(graph: SkipGraph, edgeIndexes: number[]) {
  const linksFrom = new Map<string, Map<string, number[]>>()
  for (const edgeIndex of edgeIndexes) {
    const { from, to } = graph.edges[edgeIndex]!
    let byTo = linksFrom.get(from)
    if (!byTo) {
      byTo = new Map()
      linksFrom.set(from, byTo)
    }
    pushTo(byTo, to, edgeIndex)
  }
  const passes = new Map<number, number[]>()
  const cross = (edgeIndex: number, fromStart: number, toStart: number) => {
    let pairs = passes.get(edgeIndex)
    if (!pairs) {
      pairs = []
      passes.set(edgeIndex, pairs)
    }
    if (!Number.isNaN(fromStart) && !Number.isNaN(toStart)) {
      let seen = false
      for (let j = 0; j < pairs.length && !seen; j += 2) {
        seen = pairs[j] === fromStart && pairs[j + 1] === toStart
      }
      if (!seen) {
        pairs.push(fromStart, toStart)
      }
    }
  }
  for (const { nodeIds, refStarts } of graph.paths ?? []) {
    if (refStarts) {
      for (let k = 1; k < nodeIds.length; k++) {
        const a = nodeIds[k - 1]!
        const b = nodeIds[k]!
        for (const edgeIndex of linksFrom.get(a)?.get(b) ?? []) {
          cross(edgeIndex, refStarts[k - 1]!, refStarts[k]!)
        }
        for (const edgeIndex of linksFrom.get(b)?.get(a) ?? []) {
          cross(edgeIndex, refStarts[k]!, refStarts[k - 1]!)
        }
      }
    }
  }
  return passes
}

function statedVisitPairs(
  from: AnchoredNode,
  to: AnchoredNode,
  passes: number[],
  visitAt: (node: AnchoredNode, start: number) => ReferenceVisit | undefined,
) {
  const pairs: [ReferenceVisit, ReferenceVisit][] = []
  for (let j = 0; j < passes.length; j += 2) {
    const a = visitAt(from, passes[j]!)
    const b = visitAt(to, passes[j + 1]!)
    if (a && b) {
      pairs.push([a, b])
    }
  }
  return pairs
}

// A skip this close to a collapsed repeat's copy length, as a share of it,
// steps between copies; the copies of one repeat differ by small indels
const COPY_SWITCH_SHARE = 0.01

// Where the reference walks a node again on each sequence: every visit but the
// last, sorted, with the bp to the node's next visit, the length of the copy
// of a collapsed repeat that visit starts
function repeatCopies(
  backbone: Map<string, AnchoredNode[]>,
  visitsOf: (node: AnchoredNode) => ReferenceVisit[],
) {
  const bySequence = new Map<string, { at: number; copy: number }[]>()
  for (const [refName, nodes] of backbone) {
    const copies = nodes.flatMap(node => {
      const starts = visitsOf(node).map(v => v.start)
      return starts.slice(1).map((next, i) => ({
        at: starts[i]!,
        copy: next - starts[i]!,
      }))
    })
    if (copies.length) {
      bySequence.set(
        refName,
        copies.sort((a, b) => a.at - b.at),
      )
    }
  }
  return bySequence
}

// A collapsed repeat's copies share its nodes but for where they differ, and a
// walk that leaves one copy's own node for the next copy's at the same place
// links two nodes a copy apart. That link skips nothing: the copy count is
// which way a walk goes round the repeat's loop.
function switchesCopy(
  copies: { at: number; copy: number }[] | undefined,
  start: number,
  bp: number,
) {
  if (!copies) {
    return false
  }
  const i = partitionPoint(copies.length, k => copies[k]!.at < start)
  const near = [copies[i - 1], copies[i]]
    .filter(c => c !== undefined)
    .sort((a, b) => Math.abs(a.at - start) - Math.abs(b.at - start))[0]
  return (
    near !== undefined &&
    Math.abs(near.at - start) <= near.copy &&
    Math.abs(bp - near.copy) <= near.copy * COPY_SWITCH_SHARE
  )
}

// Every link between two backbone segments on one sequence, with the span it
// skips where it joins facing sides of some pair of reference visits. Which
// endpoint is upstream comes from the coordinates, since a file may state a
// link from either strand; whether it skips what lies between comes from its
// sides at those visits. Where the walks state each step's pass, a link a walk
// crosses is measured between the passes its two steps take, as the walk rows
// place them; one no walk crosses, and every link of a source that states no
// pass, between any visits. A segment cut back to a window is measured in
// full: its cut end is no gap.
function backboneLinks(cut: SkipGraph) {
  const graph = unclipped(cut)
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const backbone = backboneBySequence(graph)
  const visitsOf = referenceVisits(graph)
  const candidates = graph.edges.flatMap((edge, edgeIndex) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    return !edge.foldBridge &&
      from !== undefined &&
      to !== undefined &&
      isBackbone(from) &&
      isBackbone(to) &&
      from.stable.refName === to.stable.refName
      ? [{ edgeIndex, edge, from, to }]
      : []
  })
  const stated =
    graph.paths !== undefined &&
    graph.paths.length > 0 &&
    graph.paths.every(path => path.refStarts)
  const crossings = stated
    ? statedCrossings(
        graph,
        candidates.map(c => c.edgeIndex),
      )
    : new Map<number, number[]>()
  const visitAt = referenceVisitAt(graph)
  const links = candidates.map(({ edgeIndex, edge, from, to }) => {
    const passes = crossings.get(edgeIndex)
    return {
      edgeIndex,
      edge,
      refName: from.stable.refName,
      startUnstated: from.stable.startUnstated,
      span: skippedSpan(
        edge,
        from,
        to,
        passes
          ? statedVisitPairs(from, to, passes, visitAt)
          : everyVisitPair(from, to, visitsOf),
      ),
    }
  })
  return { links, backbone, copies: repeatCopies(backbone, visitsOf) }
}

/**
 * The links that skip reference sequence, which are deletions
 *
 * @category Genes and variants
 */
export function deletionEdges(cut: SkipGraph): DeletionEdge[] {
  const { links, backbone, copies } = backboneLinks(cut)
  return links.flatMap(({ edgeIndex, edge, refName, startUnstated, span }) => {
    const bp = span ? span.end - span.start : 0
    return span &&
      bp >= MIN_DELETION_BP &&
      !switchesCopy(copies.get(refName), span.start, bp)
      ? [
          {
            edgeIndex,
            from: edge.from,
            to: edge.to,
            ...(edge.fromStrand ? { fromStrand: edge.fromStrand } : {}),
            ...(edge.toStrand ? { toStrand: edge.toStrand } : {}),
            refName,
            start: span.start,
            end: span.end,
            ...(startUnstated ? { startUnstated } : {}),
            bp,
            bypassed: bypassedNodes(
              backbone.get(refName),
              span.start,
              span.end,
            ),
          },
        ]
      : []
  })
}

// Where a route leaves the reference and where it comes back on
interface Detour {
  leaves: number
  arrives: number
}

const detourOf = ({ start, end, forwards }: SkippedSpan): Detour =>
  forwards ? { leaves: start, arrives: end } : { leaves: end, arrives: start }

// The skips whose ends the reference walks more than once, by edge index: where
// each leaves the reference and comes back on, at the visits it joins, as
// deletionEdges measures it. A node walked once lies in one place
export function revisitedSkips(graph: SkipGraph) {
  const visitsOf = referenceVisits(graph)
  const revisited = new Set(
    graph.nodes.flatMap(node =>
      isBackbone(node) && visitsOf(node).length > 1 ? [node.id] : [],
    ),
  )
  const links = revisited.size > 0 ? backboneLinks(graph).links : []
  return new Map(
    links.flatMap(({ edgeIndex, edge, span }) =>
      span && (revisited.has(edge.from) || revisited.has(edge.to))
        ? [[edgeIndex, detourOf(span)] as const]
        : [],
    ),
  )
}

export interface Landing {
  node: AnchoredNode
  strand: '+' | '-' | undefined
  // whether the link leaves the reference here, or comes back on it
  leaving: boolean
  // where it does at the node's first visit
  at: number
}

// Where a link of a site meets the reference at one visit to its node, taken
// with a visit to the node of a link going the other way
interface Placed {
  visit: ReferenceVisit
  place: number
  // the other link's place, and the reference between the two
  otherPlace: number
  bp: number
}

const extent = (places: readonly number[]) =>
  places.reduce((a, b) => Math.max(a, b), -Infinity) -
  places.reduce((a, b) => Math.min(a, b), Infinity)

// Where each of a site's links meets the reference. Where the reference walks
// some of their nodes more than once, a link lies at the visit that takes it
// to the nearest of the links going the other way, as a skip between the two
// nodes would; a link with no such visit keeps its node's first. Each taken
// alone, two links can lie in different copies of a repeat, so the links are
// also placed together, around each visit of the one whose node the reference
// walks least, and the placement over the least reference is the site's. It
// spans at least what any two of the links skip at their nearest visits, so a
// walk that comes back on the reference a copy later has that copy in its
// site's size. Undefined where each node is walked once, so its one place says
// it
export function landingPlaces(graph: SkipGraph) {
  const visitsOf = referenceVisits(graph)
  const revisited = ({ node }: Landing) => visitsOf(node).length > 1
  const nearest = (
    landing: Landing,
    other: Landing,
    otherVisits: readonly ReferenceVisit[],
  ) => {
    const once = !revisited(landing) && !revisited(other)
    const [leaving, arriving] = landing.leaving
      ? [landing, other]
      : [other, landing]
    const edge = {
      from: leaving.node.id,
      to: arriving.node.id,
      fromStrand: leaving.strand,
      toStrand: arriving.strand,
    }
    let best: Placed | undefined
    for (const visit of visitsOf(landing.node)) {
      for (const otherVisit of otherVisits) {
        // coming back on at the visit it leaves reads the node again, which
        // skips nothing
        const again =
          landing.node === other.node && visit.start === otherVisit.start
        const span =
          once || again
            ? undefined
            : skippedSpan(edge, leaving.node, arriving.node, [
                landing.leaving ? [visit, otherVisit] : [otherVisit, visit],
              ])
        const detour = once
          ? { leaves: leaving.at, arrives: arriving.at }
          : span && detourOf(span)
        const bp = detour ? Math.abs(detour.arrives - detour.leaves) : Infinity
        if (detour && bp < (best?.bp ?? Infinity)) {
          const [place, otherPlace] = landing.leaving
            ? [detour.leaves, detour.arrives]
            : [detour.arrives, detour.leaves]
          best = { visit, place, otherPlace, bp }
        }
      }
    }
    return best
  }
  // each link at its own nearest visit, and the two that skip the most reference
  // at theirs, placed there
  const alone = (landings: readonly Landing[]) => {
    let widest: { pair: [Landing, Landing]; placed: Placed } | undefined
    const places = landings.map(landing => {
      let best: Placed | undefined
      for (const other of landings) {
        const placed =
          other.leaving === landing.leaving
            ? undefined
            : nearest(landing, other, visitsOf(other.node))
        if (placed && placed.bp > (widest?.placed.bp ?? -1)) {
          widest = { pair: [landing, other], placed }
        }
        if (placed && placed.bp < (best?.bp ?? Infinity)) {
          best = placed
        }
      }
      return best?.place ?? landing.at
    })
    return { places, widest }
  }
  // the links going the other way from `anchor` nearest its visit, and those
  // going its way nearest the closest of them
  const around = (
    landings: readonly Landing[],
    anchor: Landing,
    visit: ReferenceVisit,
  ) => {
    let closest: { landing: Landing; placed: Placed } | undefined
    const facing = landings.map(landing => {
      const placed =
        landing.leaving === anchor.leaving
          ? undefined
          : nearest(landing, anchor, [visit])
      if (placed && placed.bp < (closest?.placed.bp ?? Infinity)) {
        closest = { landing, placed }
      }
      return placed
    })
    const near = closest
    return near
      ? landings.map((landing, i) =>
          landing === anchor
            ? near.placed.otherPlace
            : ((landing.leaving === anchor.leaving
                ? nearest(landing, near.landing, [near.placed.visit])
                : facing[i]
              )?.place ?? landing.at),
        )
      : undefined
  }
  return (landings: readonly Landing[]) => {
    if (!landings.some(revisited)) {
      return undefined
    }
    const walked = (landing: Landing) => visitsOf(landing.node).length
    const anchor = landings.reduce((a, b) => (walked(b) < walked(a) ? b : a))
    const { places: apart, widest } = alone(landings)
    const skipped = widest?.placed.bp ?? 0
    let places =
      widest && extent(apart) < skipped
        ? landings.map((landing, i) =>
            landing === widest.pair[0]
              ? widest.placed.place
              : landing === widest.pair[1]
                ? widest.placed.otherPlace
                : apart[i]!,
          )
        : apart
    for (const visit of visitsOf(anchor.node)) {
      const together = around(landings, anchor, visit)
      const bp = together ? extent(together) : 0
      if (together && bp >= skipped && bp < extent(places)) {
        places = together
      }
    }
    return places
  }
}

// The links a layout can leave out, by edge index: every one whose ends the
// rest of the graph still joins. A cut window can keep a deletion's ends but
// lose a link in the reference between them, and dropping that deletion would
// split the graph.
export function closableLinks(graph: Graph, edgeIndexes: number[]) {
  const { join } = disjointSets<string>()
  const candidates = new Set(edgeIndexes)
  graph.edges.forEach((e, ei) => {
    if (!candidates.has(ei)) {
      join(e.from, e.to)
    }
  })
  return new Set(
    canonicalEdgeOrder(edgeIndexes.map(ei => ({ ...graph.edges[ei]!, ei })))
      .filter(edge => !join(edge.from, edge.to))
      .map(({ ei }) => ei),
  )
}

export interface DeletionDrawing {
  // the deletions drawn, which their labels name
  shown: DeletionEdge[]
  // the backbone each deletion bypasses by edge index, as the geometry and the
  // hit index take it
  bypassed: Map<number, string[]>
  hidden: ReadonlySet<number>
}

const drawings = new WeakMap<DeletionEdge[], Map<boolean, DeletionDrawing>>()

// How a drawing shows a graph's deletions, the same object for the same
// arguments so caches keyed on it hold. With deletion edges off it still draws
// those a layout without them keeps, so what the layout joined stays joined.
export function deletionDrawing(
  graph: Graph,
  deletions: DeletionEdge[],
  show = true,
) {
  let byShow = drawings.get(deletions)
  if (!byShow) {
    byShow = new Map()
    drawings.set(deletions, byShow)
  }
  let drawing = byShow.get(show)
  if (!drawing) {
    const hidden = show
      ? new Set<number>()
      : closableLinks(
          graph,
          deletions.map(d => d.edgeIndex),
        )
    drawing = {
      shown: deletions.filter(d => !hidden.has(d.edgeIndex)),
      bypassed: new Map(deletions.map(d => [d.edgeIndex, d.bypassed])),
      hidden,
    }
    byShow.set(show, drawing)
  }
  return drawing
}
