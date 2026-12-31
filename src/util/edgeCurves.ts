import { drawnAlongStable, footBp, isBackbone } from '../anchoredNodes'
import { deletionEdges, edgeCurvesOf } from '../deletionEdges'
import { FIT_PADDING } from '../layout/fitAssumptions'
import {
  SMALL_SITE_PX,
  deepestReferencePxPerBpAt,
  foldLinePx,
  referencePxPerBpAt,
} from '../levelOfDetail'
import { isPicked } from '../pickedFold'
import { turnedStretches } from '../turnedStretches'
import { APEX_FRACTION, curvePointAt, pointsNearPolyline } from './geometry'
import { groupBy } from './groups'
import { maxOf, minOf } from './minMax'
import { partitionPoint } from './partitionPoint'
import { weakMemo } from './weakMemo'

import type { AnchoredNode } from '../anchoredNodes'
import type { DeletionEdge } from '../deletionEdges'
import type { DeletionRoutes } from '../layout/deletionRoutes'
import type { Graph, GraphNode, NodeSegment } from '../types'
import type { AxisScale, BezierCurve } from './geometry'

// Every edge's curve as drawn, at offset zero, derived once per layout and
// zoom. The geometry builder, the edge hit index and the arc labels all read
// it, so they agree on where each curve is; deriving it twice was most of the
// hit index's 14 ms build on a 12k-edge cut. A path ribbon rebuilds the curve
// at its offset. `version` changes when a node drag mutates the positions in
// place.
// How wide each node of a graph is drawn, in px, and a number that changes
// when any of them does: the curves are cached by the number, since the
// function is made anew with each spec that paints the same widths
export interface NodeWidths {
  of: (node: GraphNode) => number
  key: number
}

export function nodeWidthsOf(
  graph: Graph,
  of: (node: GraphNode) => number,
): NodeWidths {
  let key = 0
  for (let i = 0; i < graph.nodes.length; i++) {
    key = (key * 31 + Math.round(of(graph.nodes[i]!) * 64) + i) % 2147483647
  }
  return { of, key }
}

export class EdgeCurves extends Map<number, BezierCurve[]> {
  readonly arcs = new Set<number>()
  // LayoutResult.courses: links with a route that skip none of the reference,
  // plain links drawn along it
  readonly courses = new Set<number>()
  // links that turn strand, lifted off the reference they would lie along
  readonly turnArcs = new Set<number>()
  // each of those, by the lane it draws, which carries one set of heads
  // whichever of its links is drawn, and the lane's flat top, run the way the
  // reference does, which the heads point against
  readonly turnHeads = new Map<number, { lane: number; top: BezierCurve }>()
  // of those, the links that also skip reference at their stretch's edge:
  // the arch each goes on by from the stretch's end to the node it joins
  readonly turnSkips = new Map<number, BezierCurve[]>()
  // the rail of each link that turns a stretch through a piece off the
  // reference at its breakpoint, which is drawn beside the link: the link keeps
  // its own course to the piece
  readonly turnBeside = new Map<number, BezierCurve[]>()
  // the stretches the rails lie over, on the reference, each with the links
  // its rail is drawn for: an ordinary link between two nodes of one draws no
  // head, which would point the other way right under the rail's, where one
  // of those links is drawn
  readonly turnStretches: {
    refName: string
    lo: number
    hi: number
    links: readonly number[]
  }[] = []
  // of those, the links of a lane over a stretch that shares reference with
  // another lane's: a count named beside one of them could be read of either
  readonly turnShared = new Set<number>()
  // skips no lifted walk takes, arched clear of the lifted walks' lanes as
  // one they take is, which draw as arches however short their span
  readonly clearOfLanes = new Set<number>()
}

const MIN_ARC_SPAN_PX = 1

// A skip at least this long on screen is a long one: it gets an arrowhead and,
// without walks, the deletion width
const LONG_SKIP_PX = 33

// Whether a skip whose span on screen is `span` px is a long one
export const longSkip = (span: number) => span >= LONG_SKIP_PX

// How much higher each skip nesting another rises than the highest it nests
export const SKIP_LEVEL_PX = 5
// with walks a skip too short on screen to be a long one rises at least this
// share of its span, so a stroke a third of that span still reads as an arch
const LOW_ARCH_SHARE = 1 / 3
const REACH_SAMPLES = 8
const RISE_SAMPLES = 64
// the side, as farthestPx signs it along the reference, the stress engine
// arches a deletion's route to: over the backbone
const ROUTES_ARCH_ABOVE = -1

// A skip's route lies on the reference it skips where most of it runs within
// this many px of that stretch's laid line: the half width of the thickest
// node at the defaults and a long skip's own
const ALONG_STRETCH_PX = 12
const ALONG_SAMPLES = 16
// such a skip is drawn as an arch whose apex clears that stretch by a level
const ALONG_ARCH_PX = ALONG_STRETCH_PX + SKIP_LEVEL_PX

// The lanes of the lifted walks: how wide they lie side by side, in px, and
// the links a lifted walk takes
export interface LaneBand {
  px: number
  edges: ReadonlySet<number>
  // under threads.mark 'line', the least reference a skip no lifted walk
  // takes must skip to arch clear of the lanes as well: the spec's fold
  // threshold, under which a fold merges a difference into the reference,
  // else 0. Unset, as under lanes, such a skip keeps its course
  untakenSkipBp?: number
}

// The highest a lifted skip rises to clear the lanes, so a band as thick as
// many haplotypes make it does not take the pane for its arches
const MOST_CLEARANCE_PX = 160

// How far a lifted skip's centre line rises from the reference's: its own
// lanes lie off it as they lay off the reference, so a band's width carries
// the lowest of them over the highest there
export const clearancePx = (band: LaneBand) =>
  Math.min(band.px + SKIP_LEVEL_PX, MOST_CLEARANCE_PX)

// Whether most of a skip's course lies on the stretch of reference it skips,
// from its first foot through the skipped nodes as laid to its last, as drawn
// on screen
export function runsAlong(
  curves: BezierCurve[],
  bypassed: readonly string[],
  nodePositions: Record<string, NodeSegment[]>,
  axis: AxisScale,
) {
  const first = curves[0]!
  const last = curves.at(-1)!
  const length =
    bypassed.reduce((n, id) => n + (nodePositions[id]?.length ?? 0), 0) + 2
  const xs = new Float64Array(length)
  const ys = new Float64Array(length)
  xs[0] = first.x0 * axis.scaleX
  ys[0] = first.y0 * axis.scaleY
  let at = 1
  for (const id of bypassed) {
    for (const p of nodePositions[id] ?? []) {
      xs[at] = p.x * axis.scaleX
      ys[at] = p.y * axis.scaleY
      at++
    }
  }
  xs[at] = last.x1 * axis.scaleX
  ys[at] = last.y1 * axis.scaleY
  const perCurve = ALONG_SAMPLES + 1
  const all = curves.length * perCurve
  const sampleXs = new Float64Array(all)
  const sampleYs = new Float64Array(all)
  for (let s = 0; s < all; s++) {
    const p = curvePointAt(
      curves[Math.floor(s / perCurve)]!,
      (s % perCurve) / ALONG_SAMPLES,
    )
    sampleXs[s] = p.x * axis.scaleX
    sampleYs[s] = p.y * axis.scaleY
  }
  const near = pointsNearPolyline(
    { xs: sampleXs, ys: sampleYs },
    { xs, ys },
    ALONG_STRETCH_PX,
    Math.floor(all / 2),
  )
  return near * 2 > all
}

// How far the skipped nodes stray from the skip's chord at their farthest, in
// screen px signed as farthestPx signs it
function leanPx(
  curves: BezierCurve[],
  bypassed: readonly string[],
  nodePositions: Record<string, NodeSegment[]>,
  axis: AxisScale,
) {
  const { ax, ay, ux, uy } = screenChord(curves, axis)
  let lean = 0
  for (const id of bypassed) {
    for (const p of nodePositions[id] ?? []) {
      const off = (p.y * axis.scaleY - ay) * ux - (p.x * axis.scaleX - ax) * uy
      lean = Math.abs(off) > Math.abs(lean) ? off : lean
    }
  }
  return lean
}

// The side, as farthestPx signs it, away from where the skipped nodes lean off
// the skip's chord, or the route's own side where they lie along it
function archSide(
  curves: BezierCurve[],
  bypassed: readonly string[],
  nodePositions: Record<string, NodeSegment[]>,
  axis: AxisScale,
) {
  const lean = leanPx(curves, bypassed, nodePositions, axis)
  return Math.abs(lean) >= 1
    ? -Math.sign(lean)
    : Math.sign(farthestPx(curves, axis, REACH_SAMPLES)) || ROUTES_ARCH_ABOVE
}

// Each reference node's neighbours off the reference, by the links that join
// them: the insertions and alleles hung off it
function hungOffReference(graph: Graph) {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const hung = new Map<string, string[]>()
  const hang = (on: string, off: string) => {
    const at = byId.get(on)
    const node = byId.get(off)
    if (at && node && isBackbone(at) && !isBackbone(node)) {
      hung.set(on, [...(hung.get(on) ?? []), off])
    }
  }
  for (const { from, to } of graph.edges) {
    hang(from, to)
    hang(to, from)
  }
  return hung
}

// The side, as farthestPx signs it, away from where the nodes `hung` lie off
// a skip's chord within `reach` px of its feet, or 0 where none lie off it
function stubSide(
  curves: BezierCurve[],
  hung: readonly string[],
  nodePositions: Record<string, NodeSegment[]>,
  axis: AxisScale,
  reach: number,
) {
  const { ax, ay, ux, uy, length } = screenChord(curves, axis)
  let weight = 0
  for (const id of hung) {
    for (const p of nodePositions[id] ?? []) {
      const dx = p.x * axis.scaleX - ax
      const dy = p.y * axis.scaleY - ay
      const along = dx * ux + dy * uy
      const off = dy * ux - dx * uy
      if (along > -reach && along < length + reach) {
        weight += off
      }
    }
  }
  return Math.abs(weight) >= 1 ? -Math.sign(weight) : 0
}

export function spanPx(curves: BezierCurve[], axis: AxisScale) {
  return screenChord(curves, axis).length
}

const cache = weakMemo<Record<string, NodeSegment[]>, EdgeCurves>()

export function baseEdgeCurves(
  nodePositions: Record<string, NodeSegment[]>,
  graph: Graph,
  axis: AxisScale,
  // bypassed backbone ids per deletion edge, i.e. `deletionEdges()` keyed by
  // edge index. An edge named here bows around the run it skips.
  deletions: Map<number, string[]> | undefined,
  version: number,
  // where a force layout ran each deletion; such an edge follows its route
  routes?: DeletionRoutes,
  // LayoutResult.stranded: links join the ends their strands name
  stranded = false,
  // Fold.smallPx: a skip under the line the fold holds it to, foldLinePx,
  // lifts no arch
  smallPx = SMALL_SITE_PX,
  // Fold.lanes: a skip a lifted walk takes clears the lanes it skips past,
  // which it would otherwise cover
  lanes?: LaneBand,
  // straightLayout: the layout holds the reference straight, so a link that
  // turns strand lies along the stretch it turns over (liftTurns)
  straight = false,
  // how wide each node is drawn, in px, which a turn's rail stands clear of
  widths?: NodeWidths,
  // LayoutResult.courses
  courses?: readonly number[],
): EdgeCurves {
  return cache(
    nodePositions,
    [
      graph,
      axis.scaleX,
      axis.scaleY,
      !!axis.pixelRows,
      deletions,
      routes,
      stranded,
      version,
      smallPx,
      lanes?.px,
      lanes?.edges,
      lanes?.untakenSkipBp,
      straight,
      widths?.key,
      courses,
    ],
    () => {
      const curves = new EdgeCurves()
      const walked = !!graph.paths?.length
      const arch = walked ? lowArchOf : archOf
      const plain = new Set(courses)
      for (let ei = 0; ei < graph.edges.length; ei++) {
        const edge = graph.edges[ei]!
        const bypassed = deletions?.get(ei)
        const route = routes?.[ei]
        if (route && plain.has(ei)) {
          const course = edgeCurvesOf(
            nodePositions,
            edge,
            axis,
            undefined,
            route,
            stranded,
          )
          if (course) {
            curves.set(ei, course)
            curves.courses.add(ei)
          }
          continue
        }
        const routed =
          bypassed || route
            ? edgeCurvesOf(nodePositions, edge, axis, bypassed, route, stranded)
            : undefined
        const span = routed ? spanPx(routed, axis) : 0
        const arc =
          route && routed && walked && !longSkip(span)
            ? lowArchOf(
                routed,
                axis,
                Math.max(SKIP_LEVEL_PX, span * LOW_ARCH_SHARE) *
                  (bypassed
                    ? archSide(routed, bypassed, nodePositions, axis)
                    : Math.sign(farthestPx(routed, axis, REACH_SAMPLES)) || 1),
              )
            : bypassed && route && routed && longSkip(span)
              ? runsAlong(routed, bypassed, nodePositions, axis)
                ? arch(
                    routed,
                    axis,
                    ALONG_ARCH_PX *
                      archSide(routed, bypassed, nodePositions, axis),
                  )
                : routed
              : routed
        const drawsArc =
          arc !== undefined && spanPx(arc, axis) >= MIN_ARC_SPAN_PX
        const edgeCurves = drawsArc
          ? arc
          : edgeCurvesOf(
              nodePositions,
              edge,
              axis,
              undefined,
              undefined,
              stranded,
            )
        // An edge whose endpoints the layout did not place has no curve, and
        // every consumer skips it.
        if (edgeCurves) {
          curves.set(ei, edgeCurves)
          if (drawsArc) {
            curves.arcs.add(ei)
          }
        }
      }
      if (straight) {
        liftTurns(
          curves,
          graph,
          nodePositions,
          axis,
          widths?.of,
          lanes?.px,
          stranded,
        )
      }
      if (deletions) {
        const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
        const pxPerBp = referencePxPerBpAt(
          graph.nodes,
          nodePositions,
          axis,
          version,
        )
        const deepestPxPerBp = deepestReferencePxPerBpAt(
          graph.nodes,
          nodePositions,
          axis,
          version,
        )
        // walk-event links a cut draws between one pair of ends, changes of
        // the walks whose breakpoints lie a px apart or less
        // (withWalkEvents), are one stroke: each takes the first's curve, so
        // no arch rises over another at one chord and parts from it along
        // its legs, as two skips' arches do
        const twins = new Map<number, number>()
        const firstAt = new Map<string, number>()
        for (const ei of curves.arcs) {
          const e = graph.edges[ei]!
          if (e.walkEvent) {
            const at = `${e.from}${e.fromStrand}|${e.to}${e.toStrand}`
            const first = firstAt.get(at)
            if (first === undefined) {
              firstAt.set(at, ei)
            } else {
              twins.set(ei, first)
            }
          }
        }
        const { spans, levels, alone } = sitesCache(
          deletions,
          [graph, pxPerBp, deepestPxPerBp, smallPx],
          () =>
            skipSites(
              deletionEdges(graph).filter(
                d =>
                  deletions.has(d.edgeIndex) &&
                  !twins.has(d.edgeIndex) &&
                  (!!graph.edges[d.edgeIndex]?.walkEvent ||
                    (d.end - d.start) * pxPerBp >=
                      foldLinePx(d.end - d.start, deepestPxPerBp, smallPx)),
              ),
            ),
        )
        const levelOf = (ei: number) => levels.get(ei) ?? 1
        const chords = new Map(
          Array.from(curves.arcs)
            .filter(ei => !twins.has(ei))
            .map(ei => [ei, chordKey(curves.get(ei)!, axis)]),
        )
        const onChord = new Map<string, number>()
        for (const chord of chords.values()) {
          onChord.set(chord, (onChord.get(chord) ?? 0) + 1)
        }
        const highestOnChord = new Map<string, number>()
        const levelHeights = new Map<number, number>()
        for (const ei of Array.from(chords.keys()).sort(
          (a, b) => levelOf(a) - levelOf(b) || a - b,
        )) {
          const chord = chords.get(ei)!
          const level = Math.max(
            levelOf(ei),
            (highestOnChord.get(chord) ?? 0) + 1,
          )
          highestOnChord.set(chord, level)
          levelHeights.set(ei, level * SKIP_LEVEL_PX)
        }
        insideOut(
          spans.filter(s => chords.has(s.edgeIndex)),
          (span, inside) => {
            const ei = span.edgeIndex
            const edge = graph.edges[ei]!
            const arc = curves.get(ei)!
            const height = Math.max(
              levelHeights.get(ei)!,
              inside > 0 ? inside + SKIP_LEVEL_PX : 0,
            )
            const farthest = farthestPx(arc, axis, REACH_SAMPLES)
            const shared = !alone.has(ei) || onChord.get(chords.get(ei)!)! > 1
            const arches = shared && Math.abs(farthest) < height
            if (arches) {
              const from = nodeById.get(edge.from)?.stable?.start ?? 0
              const to = nodeById.get(edge.to)?.stable?.start ?? 0
              const side = routes?.[ei]
                ? from <= to
                  ? ROUTES_ARCH_ABOVE
                  : -ROUTES_ARCH_ABOVE
                : Math.sign(farthest) || 1
              curves.set(ei, arch(arc, axis, height * side))
            }
            return arches
              ? walked
                ? Math.min(height, spanPx(arc, axis))
                : height
              : Math.abs(farthestPx(arc, axis, RISE_SAMPLES))
          },
        )
        for (const [ei, first] of twins) {
          curves.set(ei, curves.get(first)!)
        }
      }
      if (lanes && walked) {
        const rise = clearancePx(lanes)
        let hung: Map<string, string[]> | undefined
        // as a fold leaves out an insertion under its threshold, a skip of
        // less reference than that stays the link it is drawn as
        const leastBp = lanes.untakenSkipBp
        let skippedBp: Map<number, number> | undefined
        const skips = (ei: number) =>
          (skippedBp ??= new Map(
            deletionEdges(graph).map(d => [d.edgeIndex, d.bp]),
          )).get(ei) ?? 0
        for (const ei of curves.arcs) {
          const bypassed = deletions?.get(ei)
          if (bypassed && !lanes.edges.has(ei) && leastBp !== undefined) {
            // Under lines, a skip no lifted walk takes lies under the nodes'
            // ink as low as it rises, which hid an 86 bp deletion of seven
            // haplotypes at Myo5a whole. It clears the lanes as one they
            // take does, on the side away from the insertions hung off its
            // feet where they lie to one side, as a stub hangs; under lanes
            // it keeps its course
            const arc = curves.get(ei)!
            const farthest = farthestPx(arc, axis, RISE_SAMPLES)
            if (
              Math.abs(farthest) < rise &&
              spanPx(arc, axis) >= SKIP_LEVEL_PX &&
              skips(ei) >= leastBp
            ) {
              const edge = graph.edges[ei]!
              hung ??= hungOffReference(graph)
              const side =
                stubSide(
                  arc,
                  [
                    ...(hung.get(edge.from) ?? []),
                    ...(hung.get(edge.to) ?? []),
                  ],
                  nodePositions,
                  axis,
                  rise,
                ) || archSide(arc, bypassed, nodePositions, axis)
              curves.set(ei, flatArchOf(arc, axis, rise * side))
              curves.clearOfLanes.add(ei)
            }
          } else if (bypassed && lanes.edges.has(ei)) {
            const arc = curves.get(ei)!
            const farthest = farthestPx(arc, axis, RISE_SAMPLES)
            // where the skipped nodes bow off the chord, as in an FMMM loop,
            // the skip is clear of them by that much already
            const lean = leanPx(arc, bypassed, nodePositions, axis)
            if (Math.abs(farthest - lean) < rise) {
              curves.set(
                ei,
                flatArchOf(
                  arc,
                  axis,
                  Math.max(SKIP_LEVEL_PX, rise - Math.abs(lean)) *
                    archSide(arc, bypassed, nodePositions, axis),
                ),
              )
            }
          }
        }
      }
      return curves
    },
  )
}

// A link joining two reference nodes, one read as the reference reads it and
// the other against it, turns strand. Where the layout holds the reference
// straight, such a link joins the near end of one node to the far end of a
// stretch it then reads backwards, so it lies along that stretch on the band,
// drawn but unseen: at FLNA-EMD each of the inversion's two links ran 476 px
// along the band and strayed 0 px off it. Where the stretch's nodes lie along
// the link's chord and most of its course on screen lies along them, the
// links over the stretch draw as one rail: a level line along the band, clear
// of it, as long as the stretch, with heads that point the way the stretch is
// read. It joins the band nowhere. Two round arches, one over the band and
// one under, drew as a bubble round the stretch; a lane with a side down to
// the band at each end drew as a loop, a second route, which an inversion is
// not. Only a layout that holds the reference straight (straightLayout) draws
// the rail: FMMM bends the stretch away from the link, which keeps its course
// at any zoom.
// how far over the band a turn's rail lies, edge to edge
export const TURN_RAIL_GAP_PX = 4
// how far from the stretch's end a link's own foot may stand and be a node's
// gap from it; past that the link also skips reference, and an arch this high
// goes on to its foot
const TURN_LEG_REACH_PX = 12
const TURN_SKIP_RISE_PX = 6
// a stretch drawn shorter than this gets no lane: there is no room on it for
// the head that tells it from a skip
export const TURN_MIN_PX = 12
// on a cut whose fold picked sites to be drawn (isPicked), a shorter
// stretch's rail is drawn this long about its middle, as a kept skip's arch
// is drawn the key glyph's width: at whole dog chr38 two inversions of 20 kb
// drew as 5 px grey dashes the key did not name
export const KEPT_TURN_PX = 18
// how much higher a lane stands than one over a stretch that shares reference
// with its own: a head's height and a gap, so that two read as two
export const TURN_LEVEL_PX = 9
// on a picked cut, how far a rail stands over the top of a small skip's arch
// on its stretch, half a head and a gap, so that no head lies on an arch; an
// arch taller than this is not cleared, since its rail would stand away from
// the band it reads
const TURN_ARCH_CLEAR_PX = 6
const TURN_CLEARED_ARCH_PX = 18

// A straight line as a cubic
const straight = (from: At, to: At) =>
  cubicOf(
    from,
    { x: from.x + (to.x - from.x) / 3, y: from.y + (to.y - from.y) / 3 },
    {
      x: from.x + ((to.x - from.x) * 2) / 3,
      y: from.y + ((to.y - from.y) * 2) / 3,
    },
    to,
  )

const turnedRound = (c: BezierCurve): BezierCurve => ({
  x0: c.x1,
  y0: c.y1,
  cx0: c.cx1,
  cy0: c.cy1,
  cx1: c.cx0,
  cy1: c.cy0,
  x1: c.x0,
  y1: c.y0,
})

// The highest any small skip's arch stands off a rail's chord where it lies over
// the rail, 0 with none: `at` gives a point's px along the chord and off it, on
// the rail's side positive
function archUnderRail(
  curves: EdgeCurves,
  at: (p: At) => { along: number; off: number },
  from: number,
  to: number,
) {
  let highest = 0
  for (const ei of curves.arcs) {
    const points = (curves.get(ei) ?? []).flatMap(c =>
      Array.from({ length: REACH_SAMPLES + 1 }, (_, k) =>
        at(curvePointAt(c, k / REACH_SAMPLES)),
      ),
    )
    const top = maxOf(points.map(p => p.off))
    if (
      top > highest &&
      top <= TURN_CLEARED_ARCH_PX &&
      minOf(points.map(p => p.along)) < to &&
      maxOf(points.map(p => p.along)) > from
    ) {
      highest = top
    }
  }
  return highest
}

// Where a bp of the reference lies as laid, along the node that holds it
function pointAtBp(
  bp: number,
  stretch: readonly AnchoredNode[],
  nodePositions: Record<string, NodeSegment[]>,
  // an engine's layout runs a node the way its id reads it, and any other the way
  // the reference does
  stranded: boolean,
): At | undefined {
  const node = stretch.find(
    n => n.stable.start <= bp && bp <= n.stable.start + n.length,
  )
  const points = node && nodePositions[node.id]
  if (!node || !points?.length) {
    return undefined
  }
  const along = (bp - node.stable.start) / Math.max(node.length, 1)
  const t = !stranded || drawnAlongStable(node) ? along : 1 - along
  const from = points[0]!
  const to = points.at(-1)!
  return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }
}

// Whether a layout puts reference bp on x, each node from its first bp to its
// last, as the anchored ones do
const laidOnBp = (
  nodes: readonly AnchoredNode[],
  nodePositions: Record<string, NodeSegment[]>,
) =>
  nodes.every(({ id, stable, length }) => {
    const line = nodePositions[id]
    return (
      line?.[0]?.x === stable.start && line.at(-1)!.x === stable.start + length
    )
  })

function liftTurns(
  curves: EdgeCurves,
  graph: Graph,
  nodePositions: Record<string, NodeSegment[]>,
  axis: AxisScale,
  widthOf: ((node: GraphNode) => number) | undefined,
  lanesPx: number | undefined,
  // an engine's layout, whose links join the ends their strands name
  stranded: boolean,
) {
  const kept = isPicked(graph)
  const stretches = turnedStretches(graph)
  if (stretches.length === 0) {
    return
  }
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const byRef = groupBy(
    graph.nodes
      .filter(isBackbone)
      .sort((a, b) => a.stable.start - b.stable.start),
    n => n.stable.refName,
  )
  const backboneOf = (refName: string) => byRef.get(refName) ?? []
  const window = graph.clippedTo
  // a reference sequence's nodes lie end to end, so those over a span are a run
  const nodesBetween = (refName: string, start: number, end: number) => {
    const nodes = backboneOf(refName)
    return nodes.slice(
      partitionPoint(
        nodes.length,
        i => nodes[i]!.stable.start + nodes[i]!.length <= start,
      ),
      partitionPoint(nodes.length, i => nodes[i]!.stable.start < end),
    )
  }
  const liesAlong = (course: BezierCurve[], nodes: readonly AnchoredNode[]) => {
    const ids = nodes.map(n => n.id)
    return (
      Math.abs(leanPx(course, ids, nodePositions, axis)) < ALONG_STRETCH_PX &&
      runsAlong(course, ids, nodePositions, axis)
    )
  }
  const lanes = stretches.flatMap(({ refName, start, end, links, skips }) => {
    // a link drawn off the stretch, as one an anchored layout bows round it, is
    // seen as it is, and so is one to a piece such a layout sets on a row apart
    const drawn = links.filter(ei => {
      const link = curves.get(ei)
      const { from, to } = graph.edges[ei]!
      const a = nodeById.get(from)!
      const b = nodeById.get(to)!
      if (!link || curves.arcs.has(ei)) {
        return false
      }
      if (!isBackbone(a) || !isBackbone(b)) {
        return stranded
      }
      const feet = [
        footBp(a, graph.edges[ei]!.fromStrand, true),
        footBp(b, graph.edges[ei]!.toStrand, false),
      ]
      return spanPx(link, axis) < TURN_MIN_PX
        ? kept || stranded
        : liesAlong(link, nodesBetween(refName, minOf(feet), maxOf(feet)))
    })
    // one on another sequence, or wholly outside, leaves the window nowhere
    const inWindow =
      window !== undefined && start < window.end && end > window.start
    const outAtStart = inWindow && start < window.start
    const outAtEnd = inWindow && end > window.end
    const all = backboneOf(refName)
    const onBp = (outAtStart || outAtEnd) && laidOnBp(all, nodePositions)
    // An inversion with an end past the window has its rail to the end of the
    // drawing on that side. Stopping at the stub its link reaches, as one drawn
    // whole stops at its end, it read as an inversion of what lies between: 30
    // of 916 kb at human chr17:45.54-45.60 Mb, zoomed out to fit a tall loop.
    // The drawing stops short of the pane there, so the rail runs on past it to
    // the pane's edge: ending with the band, it still read as ending there.
    // Where x is bp the rail's end has a place, drawn or not, and it runs there
    const from = outAtStart && !onBp ? all[0]!.stable.start : start
    const last = all.at(-1)
    const to = outAtEnd && !onBp && last ? last.stable.start + last.length : end
    const nodes = nodesBetween(refName, from, to)
    const row = nodes[0] && nodePositions[nodes[0].id]?.[0]?.y
    const loAt =
      onBp && row !== undefined
        ? { x: start, y: row }
        : pointAtBp(from, nodes, nodePositions, stranded)
    const hiAt =
      onBp && row !== undefined
        ? { x: end, y: row }
        : pointAtBp(to, nodes, nodePositions, stranded)
    if (drawn.length === 0 || !loAt || !hiAt) {
      return []
    }
    const chord = [straight(loAt, hiAt)]
    // too short on screen to stray from the stretch it lies over. One of a link
    // that goes on past it has its lane all the same, so that what the link
    // skips is drawn: at dog chr18:11.53 Mb links of 117 px turned 10 px, and lay
    // flat along the band as though it were read through
    const lies =
      spanPx(chord, axis) < TURN_MIN_PX
        ? kept || drawn.some(ei => spanPx(curves.get(ei)!, axis) >= TURN_MIN_PX)
        : liesAlong(chord, nodes)
    return lies
      ? [
          {
            refName,
            lo: start,
            hi: end,
            loAt,
            hiAt,
            onBefore: outAtStart && !onBp ? FIT_PADDING : 0,
            onAfter: outAtEnd && !onBp ? FIT_PADDING : 0,
            links: drawn,
            // what it skips beside an end past the window is past it too
            skips: skips.filter(skip =>
              skip.end <= start ? !outAtStart : !outAtEnd,
            ),
            // half the band under the stretch: its widest node, or the lit
            // walks' lanes where they are wider
            bandHalf:
              Math.max(
                lanesPx ?? 0,
                nodes.reduce(
                  (most, n) => Math.max(most, widthOf ? widthOf(n) : 0),
                  0,
                ),
              ) / 2,
          },
        ]
      : []
  })
  const laned: {
    lo: number
    hi: number
    level: number
    // px it stands higher than its level, to clear an arch
    lift: number
    links: number[]
  }[] = []
  // the shortest stretch first, so that an inversion nested in another's
  // stretch has the lower lane, as brackets nest, and neither's sides cross
  const shortestFirst = lanes.toSorted((a, b) => a.hi - a.lo - (b.hi - b.lo))
  for (const {
    refName,
    lo,
    hi,
    loAt,
    hiAt,
    onBefore,
    onAfter,
    links,
    skips,
    bandHalf,
  } of shortestFirst) {
    // a level over each lane of another stretch this one shares reference with
    const level =
      1 +
      laned.reduce(
        (most, l) => (l.lo < hi && lo < l.hi ? Math.max(most, l.level) : most),
        0,
      )
    const lane = laned.length
    curves.turnStretches.push({
      refName,
      lo,
      hi,
      links,
    })
    // The lane's frame on screen: from the stretch's first base to its last,
    // `high` px off that chord, over the band, which is up the screen
    const chord = screenChord([cubicOf(loAt, loAt, hiAt, hiAt)], axis)
    // a stretch under a px has no direction of its own: it runs along x
    const [ux, uy] =
      chord.length > 1e-6
        ? [chord.ux, chord.uy]
        : [Math.sign(hiAt.x - loAt.x) || 1, 0]
    // at least KEPT_TURN_PX about the stretch's middle on a kept cut, and room
    // for a head on any
    const least = kept ? KEPT_TURN_PX : TURN_MIN_PX
    const pad = Math.max(0, least - chord.length) / 2
    const length = onBefore + chord.length + 2 * pad + onAfter
    const origin = {
      x: loAt.x - (ux * (pad + onBefore)) / axis.scaleX,
      y: loAt.y - (uy * (pad + onBefore)) / axis.scaleY,
    }
    const up = -(Math.sign(ux) || 1)
    // The rail lies along the band, TURN_RAIL_GAP_PX clear of it, from the
    // stretch's first base to its last, and touches the band nowhere: a line
    // that leaves the band and comes back to it is a route, a skip's or an
    // allele's, and an inversion is no route but the band's own nodes read
    // the other way
    const arch = kept
      ? archUnderRail(
          curves,
          p => {
            const dx = (p.x - origin.x) * axis.scaleX
            const dy = (p.y - origin.y) * axis.scaleY
            return { along: dx * ux + dy * uy, off: (dy * ux - dx * uy) * up }
          },
          0,
          length,
        )
      : 0
    // as high as any rail it nests was lifted
    const lift = laned.reduce(
      (most, l) => (l.lo < hi && lo < l.hi ? Math.max(most, l.lift) : most),
      arch > 0
        ? Math.max(0, arch + TURN_ARCH_CLEAR_PX - bandHalf - TURN_RAIL_GAP_PX)
        : 0,
    )
    laned.push({
      lo,
      hi,
      level,
      lift,
      links,
    })
    const high =
      (bandHalf + TURN_RAIL_GAP_PX + (level - 1) * TURN_LEVEL_PX + lift) * up
    const at = (along: number, off: number) => ({
      x: origin.x + (ux * along - uy * off) / axis.scaleX,
      y: origin.y + (uy * along + ux * off) / axis.scaleY,
    })
    const third = length / 3
    const top = cubicOf(
      at(0, high),
      at(third, high),
      at(length - third, high),
      at(length, high),
    )
    const turned = [turnedRound(top)]
    // Where a link also skips reference at the stretch's edge, more than
    // TURN_LEG_REACH_PX of it, a low arch, a skip's mark, goes from the
    // stretch's end over what it skips to the node the link joins
    const skipArch = (from: At, to: At) => {
      const far = Math.hypot(
        (to.x - from.x) * axis.scaleX,
        (to.y - from.y) * axis.scaleY,
      )
      return far > TURN_LEG_REACH_PX
        ? lowArchOf(
            [straight(from, to)],
            axis,
            // over the band as the rail is, whichever way the arch runs
            Math.min(TURN_SKIP_RISE_PX, far / 4) *
              up *
              (Math.sign(
                (to.x - from.x) * axis.scaleX * ux +
                  (to.y - from.y) * axis.scaleY * uy,
              ) || 1),
          )
        : undefined
    }
    for (const ei of links) {
      const edge = graph.edges[ei]!
      const from = nodeById.get(edge.from)!
      const to = nodeById.get(edge.to)!
      // a link to a piece at the breakpoint keeps its own course beside the rail
      if (isBackbone(from) && isBackbone(to)) {
        const along =
          footBp(from, edge.fromStrand, true) < footBp(to, edge.toStrand, false)
        curves.set(ei, along ? [top] : turned)
        curves.turnArcs.add(ei)
      } else {
        curves.turnBeside.set(ei, [top])
      }
      curves.turnHeads.set(ei, { lane, top })
      const skip = skips.find(s => s.ei === ei)
      const before = skip?.end === lo
      const foot =
        skip &&
        pointAtBp(
          before ? skip.start : skip.end,
          backboneOf(refName),
          nodePositions,
          stranded,
        )
      const over = foot ? skipArch(before ? loAt : hiAt, foot) : undefined
      if (over) {
        curves.turnSkips.set(ei, over)
      }
    }
  }
  for (const lane of laned) {
    if (laned.some(o => o !== lane && o.lo < lane.hi && lane.lo < o.hi)) {
      for (const ei of lane.links) {
        curves.turnShared.add(ei)
      }
    }
  }
}

const sitesCache = weakMemo<
  Map<number, string[]>,
  ReturnType<typeof skipSites>
>()

// Each span in turn, given the highest `rise` returned for the spans inside
// it: of two over one span, the later edge nests the earlier. Taken by end,
// each span finds the spans inside it among those taken before it that start
// no earlier, in a prefix-max tree over its sequence's starts, latest first.
function insideOut(
  spans: DeletionEdge[],
  rise: (span: DeletionEdge, inside: number) => number,
) {
  for (const group of groupBy(spans, s => s.refName).values()) {
    const starts = Array.from(new Set(group.map(s => s.start))).sort(
      (a, b) => b - a,
    )
    const highest = new Array<number>(starts.length + 1).fill(0)
    for (const span of group.toSorted(
      (a, b) => a.end - b.end || b.start - a.start || a.edgeIndex - b.edgeIndex,
    )) {
      const at = partitionPoint(starts.length, k => starts[k]! > span.start) + 1
      let inside = 0
      for (let i = at; i > 0; i -= i & -i) {
        inside = Math.max(inside, highest[i]!)
      }
      const own = rise(span, inside)
      for (let i = at; i <= starts.length; i += i & -i) {
        highest[i] = Math.max(highest[i]!, own)
      }
    }
  }
}

// A skip's level is one above the highest of the skips inside its span, so a
// skip nested in a longer one draws inside it; of two whose feet land on the
// same pixels, the later rises above the earlier. A skip alone, its span
// overlapping no other's and its feet on pixels of their own, keeps the path
// it has.
function skipSites(spans: DeletionEdge[]) {
  const levels = new Map<number, number>()
  insideOut(spans, (span, inside) => {
    levels.set(span.edgeIndex, inside + 1)
    return inside + 1
  })
  const overlapping = new Set<number>()
  for (const group of groupBy(spans, s => s.refName).values()) {
    let farthest: DeletionEdge | undefined
    for (const span of group.toSorted((a, b) => a.start - b.start)) {
      if (farthest && span.start < farthest.end) {
        overlapping.add(span.edgeIndex)
        overlapping.add(farthest.edgeIndex)
      }
      farthest = farthest && farthest.end >= span.end ? farthest : span
    }
  }
  return {
    spans,
    levels,
    alone: new Set(
      spans.flatMap(s => (overlapping.has(s.edgeIndex) ? [] : [s.edgeIndex])),
    ),
  }
}

// Where an arc's feet land on screen, to the pixel and either way round: a
// collapsed repeat draws skips of spans far apart on the reference between
// the same two points
function chordKey(curves: BezierCurve[], axis: AxisScale) {
  const first = curves[0]!
  const last = curves.at(-1)!
  const ends = [
    `${Math.round(first.x0 * axis.scaleX)},${Math.round(first.y0 * axis.scaleY)}`,
    `${Math.round(last.x1 * axis.scaleX)},${Math.round(last.y1 * axis.scaleY)}`,
  ].sort()
  return ends.join(' ')
}

function screenChord(curves: BezierCurve[], axis: AxisScale) {
  const first = curves[0]!
  const last = curves.at(-1)!
  const ax = first.x0 * axis.scaleX
  const ay = first.y0 * axis.scaleY
  const length = Math.hypot(
    last.x1 * axis.scaleX - ax,
    last.y1 * axis.scaleY - ay,
  )
  return {
    ax,
    ay,
    length,
    ux: (last.x1 * axis.scaleX - ax) / length,
    uy: (last.y1 * axis.scaleY - ay) / length,
  }
}

// The arc's farthest stray from its chord on screen, positive toward
// (-uy, ux) of the chord run from the link's start
function farthestPx(curves: BezierCurve[], axis: AxisScale, samples: number) {
  const { ax, ay, ux, uy } = screenChord(curves, axis)
  let farthest = 0
  for (const c of curves) {
    for (let k = 1; k < samples; k++) {
      const p = curvePointAt(c, k / samples)
      const off = (p.y * axis.scaleY - ay) * ux - (p.x * axis.scaleX - ax) * uy
      farthest = Math.abs(off) > Math.abs(farthest) ? off : farthest
    }
  }
  return farthest
}

// One cubic from the arc's feet whose apex strays `rise` screen px from its
// chord, but never more than the chord is long, its control points over its
// feet, so it lies within the span between them
function lowArchOf(
  curves: BezierCurve[],
  axis: AxisScale,
  rise: number,
): BezierCurve[] {
  const first = curves[0]!
  const last = curves.at(-1)!
  const { ux, uy, length } = screenChord(curves, axis)
  const bow =
    (Math.sign(rise) * Math.min(Math.abs(rise), length)) / APEX_FRACTION
  const dx = (-uy * bow) / axis.scaleX
  const dy = (ux * bow) / axis.scaleY
  return [
    {
      x0: first.x0,
      y0: first.y0,
      cx0: first.x0 + dx,
      cy0: first.y0 + dy,
      cx1: last.x1 + dx,
      cy1: last.y1 + dy,
      x1: last.x1,
      y1: last.y1,
    },
  ]
}

interface At {
  x: number
  y: number
}

const cubicOf = (from: At, a: At, b: At, to: At): BezierCurve => ({
  x0: from.x,
  y0: from.y,
  cx0: a.x,
  cy0: a.y,
  cx1: b.x,
  cy1: b.y,
  x1: to.x,
  y1: to.y,
})

// An arch from the arc's feet that stands `rise` screen px off its chord,
// signed as farthestPx signs it, all the way between its shoulders, but never
// more than twice as high as the chord is long. A shoulder is as wide as the arch is high, or a
// third of a short chord, and leaves its foot along the chord.
function flatArchOf(
  curves: BezierCurve[],
  axis: AxisScale,
  rise: number,
): BezierCurve[] {
  const first = curves[0]!
  const last = curves.at(-1)!
  const { ux, uy, length } = screenChord(curves, axis)
  const high = Math.sign(rise) * Math.min(Math.abs(rise), 2 * length)
  const shoulder = Math.min(Math.abs(high), length / 3)
  const at = (along: number, off: number) => ({
    x: first.x0 + (ux * along - uy * off) / axis.scaleX,
    y: first.y0 + (uy * along + ux * off) / axis.scaleY,
  })
  const up = at(shoulder, high)
  const down = at(length - shoulder, high)
  const third = (length - 2 * shoulder) / 3
  return [
    cubicOf(
      { x: first.x0, y: first.y0 },
      at(shoulder / 2, 0),
      at(shoulder / 2, high),
      up,
    ),
    cubicOf(
      up,
      at(shoulder + third, high),
      at(length - shoulder - third, high),
      down,
    ),
    cubicOf(
      down,
      at(length - shoulder / 2, high),
      at(length - shoulder / 2, 0),
      {
        x: last.x1,
        y: last.y1,
      },
    ),
  ]
}

// One cubic from the arc's feet whose apex strays `rise` screen px from its
// chord, signed as farthestPx signs it. Over a chord shorter than its bow its
// control points spread apart along the chord by what the bow outruns the
// chord, as computeEdgeCurves opens a bow, so it is a loop rather than a
// hairpin, and loops over one chord part along their legs. Over a longer
// chord they stand straight off its feet, so it leaves each foot square to
// the chord: spread as far as they stand off it whatever the chord, the
// walk file's 476 kb skip at chr15:30.07 Mb on the hosted HPRC tier left its
// node backwards by 20 layout units before it arched
function archOf(
  curves: BezierCurve[],
  axis: AxisScale,
  rise: number,
): BezierCurve[] {
  const first = curves[0]!
  const last = curves.at(-1)!
  const { ux, uy, length } = screenChord(curves, axis)
  const bow = rise / APEX_FRACTION
  const dx = (-uy * bow) / axis.scaleX
  const dy = (ux * bow) / axis.scaleY
  const spread = Math.max(0, Math.abs(bow) - length)
  const sx = (ux * spread) / axis.scaleX
  const sy = (uy * spread) / axis.scaleY
  return [
    {
      x0: first.x0,
      y0: first.y0,
      cx0: first.x0 + dx - sx,
      cy0: first.y0 + dy - sy,
      cx1: last.x1 + dx + sx,
      cy1: last.y1 + dy + sy,
      x1: last.x1,
      y1: last.y1,
    },
  ]
}
