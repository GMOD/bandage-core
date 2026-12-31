import {
  drawnAlongStable,
  isBackbone,
  readsAsReference,
} from '../anchoredNodes'
import { edgeCurvesOf } from '../deletionEdges'
import { linkKey } from '../gfa/linkKey'
import { statesStep } from '../grammar/spec'
import { polylineSlice } from '../layout/mergeRuns'
import { openSkips } from '../layout/openSkips'
import { modeUsesLayoutEngine } from '../layoutModes.ts'
import {
  NO_FOLD,
  SMALL_SITE_PX,
  foldedSites,
  placedGaps,
  placedHiddenSites,
  skipBpOf,
  smallSitePx,
} from '../levelOfDetail'
import {
  THREAD_CONTIG_THICKNESS,
  countLanes,
  runWidthPx,
  walkLaneWidthPx,
} from '../nodeWidths'
import { onOtherWalks } from '../otherWalks'
import { PATH_LIGHTNESS, PATH_SATURATION, pathHueAt } from '../pathColors'
import { isPicked } from '../pickedFold'
import { readAgainstReference } from '../readAgainstReference'
import { drawnSiteEncoding } from '../siteEncoding'
import {
  SKIP_LEVEL_PX,
  baseEdgeCurves,
  longSkip,
  spanPx,
  nodeWidthsOf,
  TURN_MIN_PX,
} from '../util/edgeCurves'
import {
  curvePointAt,
  ownStrand,
  pathRibbonOffsets,
  polylinePx,
  reversedCurves,
  slideCurves,
  strandSides,
  translateCurves,
  yToXOf,
} from '../util/geometry'
import { pushAll, pushTo } from '../util/groups'
import { maxOf, minOf } from '../util/minMax'
import { weakMemo } from '../util/weakMemo'
import { linksAgainstReference } from './againstLinks'
import { linksAlongNodes, linksLeaving } from './alongNodes'
import {
  FADED_ALPHA,
  NOT_LOADED_FILL_COLOR,
  NOT_LOADED_RIM_PX,
  abgrToCssRgba,
  fadeAbgr,
  mixAbgr,
  packAbgr,
  packHsl,
} from './colorBits'
import { graphPaint } from './graphPaint'
import {
  STEP_HEAD_PX,
  longEnough,
  nearby,
  stepHeads,
  stepOver,
  SAME_STRETCH_PX,
  stepOverSameStretch,
  stepRuns,
} from './inversionSteps'
import { laneBandOf } from './laneBand'
import { LANE_HEAD_LENGTH, laneHeadPlacer, laneHeadWidth } from './laneHeads'
import { clearPoints, curvesPx, directedRuns, spreadHeads } from './linkRuns'
import {
  LOOSE_END_REACH_PX,
  continuingEnds,
  drawnAtStart,
  looseEndAt,
} from './looseEnds'
import { nodeJoints } from './nodeJoints'
import { raisedSkips } from './raisedSkips'
import {
  crossTicks,
  plainSiteStrokes,
  sharedLength,
  siteStrokes,
} from './siteMarks'
import {
  MIN_LANE_STROKE_PX,
  SKIP_LANE_SHARE,
  THREAD_PITCH_PX,
  LANE_LINE_PX,
  LINE_BUNDLE_RIM_PX,
  LINE_PITCH_PX,
  LINE_RIM_PX,
  bandScale,
  bandWidthPx,
  knotted,
  liftLanes,
  slotAt,
  slotCentres,
  smoothedNormals,
  threadHalfWidthPx,
  threadsPasses,
  walkSteps,
} from './walkLanes'

import type { ResolvedGraphSpec } from '../grammar/spec'
import type { DeletionRoutes } from '../layout/deletionRoutes'
import type {
  Fold,
  Run as FoldRun,
  ShortSkip,
  Site,
  SkipAllele,
} from '../levelOfDetail'
import type {
  Graph,
  GraphEdge,
  GraphNode,
  LayoutResult,
  NodeSegment,
} from '../types'
import type { EdgeCurves } from '../util/edgeCurves'
import type { AxisScale, BezierCurve } from '../util/geometry'
import type { Drawn } from '../util/hitDetection'
import type { RouteStep, WalkLift } from '../walkHighlight'
import type { GraphPaint } from './graphPaint'
import type { LanePiece, Line, Step } from './inversionSteps'
import type {
  Arrowhead,
  EdgeCurveBatch,
  LinkMark,
  LooseEnd,
  NodeStroke,
  RenderBatch,
  Run,
} from './types'
import type { Normal, VisitFrame } from './walkLanes'

// Colors flow through the geometry builder as ABGR-in-u32 (see colorBits.ts),
// so a brighten or fade is integer arithmetic and a batch of a hundred thousand
// strokes carries its colours in one number each.
export const EDGE_DEFAULT_COLOR = packAbgr(119, 119, 119, 217) // rgb(119,119,119) ~ 0.467, alpha 0.85
const EDGE_PATH_FALLBACK_COLOR = packAbgr(136, 136, 136, 217) // ~0.533, alpha 0.85
// An edge that skips reference sequence: the graph's own statement that some
// haplotype does not carry what the backbone does. Drawn thicker than a plain
// link, and unconditionally rather than under a colour scheme, because a
// deletion has no node to colour — nothing else in the drawing can carry it, so
// there is no scheme it could disagree with. See deletionEdges.ts.
//
// NEAR-BLACK, not red. The reference-position ramp runs hue 0 to 300 at 70%/50%,
// and its hue-0 end is rgb(217,38,38) — the old rgb(214,39,40) was that colour
// to within three points, so at the start of any region the deletion arc and the
// backbone under it were the same red (review: "the 'red' coloring is too close
// to the rainbow"). Nothing else in the drawing is near-black: nodes are ramp
// hues or the off-reference charcoal, plain links are mid grey. Weight and
// darkness carry it instead of a hue, which is what keeps hue meaning reference
// position and only that.
export const EDGE_DELETION_COLOR = packAbgr(24, 24, 28, 240)
// The ink of an inversion's rail and of a skip that runs past the edge: a
// skip's in the same drawing, since all are changes of the reference. With
// walks they take a link's, whose width counts its walks
export const changeInk = (walked: boolean) =>
  walked ? EDGE_DEFAULT_COLOR : EDGE_DELETION_COLOR
// The builder draws a lifted walk's links in its lanes' colours and fades the
// rest, to an alpha that keeps every colour scheme's hues, only dimmer, on any
// background.
export const LIFT_BACKDROP_COLOR = packAbgr(160, 160, 160, 255)
// under threads.mark 'line', the most a node off the reference is drawn at, in
// px, and its grey: one a lifted walk takes, and one none takes, whose grey is
// what shows once its faded layer is laid down over white
const LINE_TAKEN_PX = 8
export const LINE_TAKEN_COLOR = packAbgr(200, 200, 200, 255)
const LINE_UNTAKEN_PX = 4
const LINE_UNTAKEN_RGB = 230
export const LINE_UNTAKEN_COLOR = packAbgr(
  LINE_UNTAKEN_RGB,
  LINE_UNTAKEN_RGB,
  LINE_UNTAKEN_RGB,
  255,
)
// the grey that, laid down at `alpha` over white, shows as `rgb`
const fadedTo = (rgb: number, alpha: number) => {
  const grey = Math.round(
    Math.max(0, Math.min(255, 255 - (255 - rgb) / Math.max(alpha, 1e-6))),
  )
  return packAbgr(grey, grey, grey, 255)
}
// how far inside a band's end a lit lane's tick at the band's length stands,
// so it reads as the lane's and not the link's
const LANE_END_TICK_INSET_PX = 1.5
export { FADED_ALPHA }
// a moved component's stub: paler than its colour, and plainer than a fade
const MOVED_ALPHA = 0.45
const movedInk = (node: GraphNode, own: number) =>
  node.moved ? fadeAbgr(own, MOVED_ALPHA) : own
// The same fade as css, for what paints outside the batch: the strip, the
// keys, a tube map's tubes
export const LIFT_BACKDROP_CSS = abgrToCssRgba(
  fadeAbgr(LIFT_BACKDROP_COLOR, FADED_ALPHA),
)
// A node drawn under `paths.show` is split into one lengthwise stripe per path in
// the graph, in the legend's own order, and a path that does not visit the node
// leaves its slot empty. The slot is what makes carriage readable: an absence
// lands in the same place on every node, so "which sample skips this segment"
// is a gap at a fixed height rather than something to be counted.
//
// Only the edges used to carry this, and how many of a graph's paths resolved
// there was a function of how long the edge happened to be DRAWN: a kilobase
// deletion is one long edge and separates all five strokes, while a 1 bp SNP
// bubble is an edge a few px long and shows a speck (review: "only deletion
// really shows paths clearly, the edges between nodes are too small to see the
// paths ... even coloring the length of the nodes using the per-sample colors").
// A node is drawn at its own length, which is the one thing in the drawing that
// does not shrink to a joint.
//
// How many paths is too many to colour at all is not decided here — it is one
// rule over the stripes, the ribbons and the key, so the resolver turns
// `paths.show` off past MAX_PATH_COLORS and names why.
//
// A stripe below this many screen px is not a color, it is aliasing between
// neighbouring stripes. Under it the node keeps its own scheme colour.
// `contigThickness` is itself in screen px, so this bites on the path COUNT
// rather than on the zoom.
const MIN_PATH_STRIPE_PX = 1.2
// Guards the screen-px-to-world division below against a degenerate transform.
const MIN_SCALE_FOR_OFFSET = 1e-6

// An arrowhead's size in SCREEN px, the same at every zoom since the renderer
// expands it after the transform, and about a node wide. It grows from a plain
// link's half-width, not the link's own: a deletion's heavier head hid a short
// one.
const ARROW_LENGTH_BASE_PX = 7
const ARROW_LENGTH_PER_EDGE_PX = 3
const ARROW_HALF_WIDTH_BASE_PX = 3
const ARROW_HALF_WIDTH_PER_EDGE_PX = 1.5
// A link shorter on screen than this many heads draws none until a zoom
// lengthens it, so a head never stands in for the link it ends. An abutting
// joint's head lies over the node the link leaves instead, shrinking to fit it
// and dropped below this fraction of its size. A link that reads against the
// reference draws its head however short it is, shrunk to that fraction at the
// least, since the head is all that says so.
const MIN_LINK_HEADS = 3
const MIN_ARROW_FIT = 0.5
const MIN_ARROW_SCALE = 0.45
// Along a run of links that all point one way, a head at every joint is a
// regular beat that reads as a broken line, so the run keeps one head per this many
// px of its length on screen, and at least one
export const LINK_HEAD_SPACING_PX = 120

// The least px between the ends of two links that go back or turn strand for
// each to have its head: about two heads
const AGAINST_HEAD_CLEAR_PX = 24

// Steps per cubic when walking a curve back from its end, spaced by the square
// of the step so they bunch where the head sits: the first is 1/144 of the
// cubic, a few px on even a long edge.
const ARROW_CURVE_STEPS = 12
// Below this an edge has no length, only the rounding of sampling one.
const ABUTTING_PX = 1e-6

// Scratch for backFromEnd, reused across edges: this runs for every link a
// run of heads is spread over and again for every head drawn, each rebuild,
// and objects per sample doubled the cost of a 16k-edge build.
let walkX = new Float64Array(64)
let walkY = new Float64Array(64)
let walkPx = new Float64Array(64)

// A run of curves as points walked back from its end into the walk arrays,
// each with its distance from the end in screen px, as far as `untilPx`.
// Returns the point count.
function backFromEnd(
  curves: BezierCurve[],
  scale: number,
  yToX: number,
  untilPx: number,
) {
  const most = curves.length * ARROW_CURVE_STEPS + 1
  if (walkX.length < most) {
    walkX = new Float64Array(most)
    walkY = new Float64Array(most)
    walkPx = new Float64Array(most)
  }
  const last = curves[curves.length - 1]!
  walkX[0] = last.x1
  walkY[0] = last.y1
  walkPx[0] = 0
  let n = 1
  let px = 0
  for (let ci = curves.length - 1; ci >= 0 && px < untilPx; ci--) {
    const c = curves[ci]!
    for (let k = 1; k <= ARROW_CURVE_STEPS && px < untilPx; k++) {
      const t = 1 - (k / ARROW_CURVE_STEPS) ** 2
      const u = 1 - t
      const a = u * u * u
      const b = 3 * u * u * t
      const d = 3 * u * t * t
      const e = t * t * t
      const x = a * c.x0 + b * c.cx0 + d * c.cx1 + e * c.x1
      const y = a * c.y0 + b * c.cy0 + d * c.cy1 + e * c.y1
      px += Math.hypot(x - walkX[n - 1]!, (y - walkY[n - 1]!) * yToX) * scale
      walkX[n] = x
      walkY[n] = y
      walkPx[n] = px
      n++
    }
  }
  return n
}

function walkPointAt(n: number, px: number) {
  let i = 1
  while (i < n - 1 && walkPx[i]! < px) {
    i++
  }
  const from = walkPx[i - 1]!
  const to = walkPx[i]!
  const f = to > from ? Math.min(1, Math.max(0, (px - from) / (to - from))) : 0
  return {
    x: walkX[i - 1]! + (walkX[i]! - walkX[i - 1]!) * f,
    y: walkY[i - 1]! + (walkY[i]! - walkY[i - 1]!) * f,
  }
}

// The head belongs to the link, and the node it enters sets where the tip
// stops: on that node's outline, `nodeHalfWidth` from the endpoint, as far as
// the link is long, so an abutting joint keeps its head on the joint. A joint's
// head lies over the node the link leaves, whose drawn length is the room it
// fits to; a run of 1 bp nodes on a walk row otherwise drew a head at every
// joint.
//
// The head lies along the curve it ends, from the curve point a head-length
// back to the tip, so a link that turns in its last few px still points along
// its own stroke.
function arrowheadFor({
  curves,
  edgeHalfWidth,
  nodeHalfWidth,
  scale,
  yToX,
  color,
  fromSegments,
  toSegments,
  shrinks = false,
}: {
  curves: BezierCurve[]
  edgeHalfWidth: number
  nodeHalfWidth: number
  scale: number
  yToX: number
  color: number
  fromSegments: NodeSegment[]
  toSegments: NodeSegment[]
  shrinks?: boolean
}): Arrowhead | undefined {
  const length = ARROW_LENGTH_BASE_PX + ARROW_LENGTH_PER_EDGE_PX * edgeHalfWidth
  const n = backFromEnd(
    curves,
    scale,
    yToX,
    nodeHalfWidth + MIN_LINK_HEADS * length,
  )
  const lengthPx = walkPx[n - 1]!
  const abutting = lengthPx < ABUTTING_PX
  const inset = Math.min(nodeHalfWidth, lengthPx)
  const room = abutting
    ? polylinePx(fromSegments, scale, scale * yToX) / length
    : lengthPx / (MIN_LINK_HEADS * length)
  if (!shrinks && room < (abutting ? MIN_ARROW_FIT : 1)) {
    return undefined
  }
  const fit = Math.min(1, Math.max(MIN_ARROW_FIT, room))
  const tip = walkPointAt(n, inset)
  const base = walkPointAt(n, inset + length * fit)
  const dx = tip.x - base.x
  const dy = (tip.y - base.y) * yToX
  const last = curves[curves.length - 1]!
  return {
    x: tip.x,
    y: tip.y,
    angle:
      Math.hypot(dx, dy) > 0
        ? Math.atan2(dy, dx)
        : endTangent(last, yToX, intoDirection(last, toSegments)),
    length: length * fit,
    halfWidth:
      (ARROW_HALF_WIDTH_BASE_PX +
        ARROW_HALF_WIDTH_PER_EDGE_PX * edgeHalfWidth) *
      fit,
    color,
  }
}

// the lowest a run's ends lie on the screen
const lowestY = (ends: readonly Point[]) => maxOf(ends.map(p => p.y))

// how far a run reaches on screen, whichever way its strokes are read
function spanOf(ends: readonly Point[]) {
  const xs = ends.map(p => p.x)
  const ys = ends.map(p => p.y)
  return Math.hypot(maxOf(xs) - minOf(xs), maxOf(ys) - minOf(ys))
}

// The heads of a turn's rail (util/edgeCurves.ts liftTurns): small open
// chevrons, one at the end the stretch is read towards and one each
// TURN_HEAD_SPACING_PX back from it, each pointing against the reference, the
// way the stretch under it is read. `top` runs the way the reference does. A
// solid head as long as a link's took half of an 18 px rail
const TURN_HEAD_SPACING_PX = 60
// how far a chevron's arms reach past the rail's edge
const TURN_HEAD_REACH_PX = 2.5
const TURN_HEAD_ARM_PX = 1.5

function turnLaneHeads({
  top,
  edgeHalfWidth,
  scale,
  yToX,
  color,
}: {
  top: BezierCurve
  edgeHalfWidth: number
  scale: number
  yToX: number
  color: number
}): Arrowhead[] {
  const dx = (top.x0 - top.x1) * scale
  const dy = (top.y0 - top.y1) * scale * yToX
  const flat = Math.hypot(dx, dy)
  if (flat <= 0) {
    return []
  }
  const arm = edgeHalfWidth + TURN_HEAD_REACH_PX
  const fit = Math.min(1, flat / (2 * arm))
  // its point covers the rail's round end
  const past = edgeHalfWidth * Math.SQRT2
  const ux = dx / flat
  const uy = dy / flat
  const count = Math.max(1, Math.round(flat / TURN_HEAD_SPACING_PX))
  return Array.from({ length: count }, (_, i) => {
    const at = curvePointAt(top, i / count)
    return {
      x: at.x + (ux * past) / scale,
      y: at.y + (uy * past) / (scale * yToX),
      angle: Math.atan2(dy, dx),
      length: arm * fit,
      halfWidth: arm * fit,
      chevronPx: (TURN_HEAD_ARM_PX + edgeHalfWidth / 2) * fit,
      color,
    }
  })
}

const FIRST_THREADS = [[0, 0]] as const
const ONE_PASS = [0]
const NO_SHIFT = { dx: 0, dy: 0 }
const NO_REACH = { x: 0, y: 0 }

function nearerStart(
  at: { x: number; y: number },
  segments: NodeSegment[],
  yToX: number,
) {
  const gap = (p: NodeSegment) => Math.hypot(p.x - at.x, (p.y - at.y) * yToX)
  return gap(segments[0]!) < gap(segments.at(-1)!)
}

// Whether a link leaves its from-node's start: as its strands say where the
// layout is stranded, else wherever its curve begins
function leavesStart(
  edge: GraphEdge,
  segments: NodeSegment[],
  first: BezierCurve,
  stranded: boolean | undefined,
  yToX: number,
) {
  return stranded
    ? strandSides(edge).from === 'start'
    : nearerStart({ x: first.x0, y: first.y0 }, segments, yToX)
}

// The way into a node from the end an edge reaches it at: the direction an
// abutting edge, which has no length of its own, points.
function intoDirection(last: BezierCurve, toSegments: NodeSegment[]) {
  if (toSegments.length < 2) {
    return undefined
  }
  const first = toSegments[0]!
  const final = toSegments[toSegments.length - 1]!
  const atStart =
    Math.hypot(last.x1 - first.x, last.y1 - first.y) <=
    Math.hypot(last.x1 - final.x, last.y1 - final.y)
  return atStart
    ? { from: first, to: toSegments[1]! }
    : { from: final, to: toSegments[toSegments.length - 2]! }
}

interface Point {
  x: number
  y: number
}

function normal(a: Point | undefined, b: Point | undefined) {
  if (!a || !b) {
    return undefined
  }
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  return len > 0 ? { nx: -dy / len, ny: dx / len } : undefined
}

// Where a lifted walk's lane meets a run of folded sites from a link it
// takes into or out of the run: how far along the run's path, how far the
// lane lies off it in x units, across the path's smoothed normal there and
// ahead along it, and its shift
interface RunMeeting {
  s: number
  across: number
  ahead: number
  dx: number
  dy: number
}

// One pass of a lifted walk through a run of folded sites, from the link it
// takes in to the link it takes out
interface RunPassage {
  path: Point[]
  along: number[]
  into?: RunMeeting
  out?: RunMeeting
}

const passageKey = (
  lane: number,
  ei: number,
  nodeId: string,
  outsideThread: number,
) => `${lane}\t${ei}\t${nodeId}\t${outsideThread}`

const linkKeyOf = (e: GraphEdge) =>
  linkKey(
    e.from,
    e.fromStrand ?? ownStrand(e.from),
    e.to,
    e.toStrand ?? ownStrand(e.to),
  )

const linkIndexes = new WeakMap<Graph, Map<string, number>>()

function linkIndexOf(graph: Graph) {
  let index = linkIndexes.get(graph)
  if (!index) {
    index = new Map()
    graph.edges.forEach((e, i) => {
      index?.set(linkKeyOf(e), i)
    })
    linkIndexes.set(graph, index)
  }
  return index
}

// The unit normal of a polyline's segment holding the point `s` along it,
// in the units pointNormalsOf takes
function normalAlong(
  path: readonly Point[],
  along: readonly number[],
  s: number,
  yToX: number,
) {
  const i = Math.max(
    1,
    Math.min(
      path.length - 1,
      along.findIndex(at => at >= s),
    ),
  )
  const a = path[i - 1]!
  const b = path[i]!
  return (
    normal({ x: a.x, y: a.y * yToX }, { x: b.x, y: b.y * yToX }) ?? {
      nx: 0,
      ny: 0,
    }
  )
}

// How far along a polyline each of its points lies, in x units
function arcLengths(path: readonly Point[], yToX: number) {
  const along = [0]
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    along.push(along[i - 1]! + Math.hypot(b.x - a.x, (b.y - a.y) * yToX))
  }
  return along
}

// The point of a polyline nearest `p`, and how far along it that is
function nearestAlong(
  path: readonly Point[],
  along: readonly number[],
  p: Point,
  yToX: number,
) {
  let best = { s: 0, d: Infinity }
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!
    const b = path[i]!
    const dx = b.x - a.x
    const dy = (b.y - a.y) * yToX
    const length2 = dx * dx + dy * dy
    const t =
      length2 > 0
        ? Math.max(
            0,
            Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * yToX * dy) / length2),
          )
        : 0
    const d = Math.hypot(a.x + dx * t - p.x, (a.y - p.y) * yToX + dy * t)
    if (d < best.d) {
      best = { s: along[i - 1]! + (along[i]! - along[i - 1]!) * t, d }
    }
  }
  return best.s
}

// The point a distance `s` along a polyline
function pointAlong(
  path: readonly Point[],
  along: readonly number[],
  s: number,
) {
  const i = Math.max(
    1,
    Math.min(
      path.length - 1,
      along.findIndex(at => at >= s),
    ),
  )
  const a = path[i - 1]!
  const b = path[i]!
  const span = along[i]! - along[i - 1]!
  const t = span > 0 ? Math.max(0, Math.min(1, (s - along[i - 1]!) / span)) : 0
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

// A polyline's points from distance `from` along it to distance `to`, each
// with how far along it lies, run backwards where `to` comes first
function stretchAlong(
  path: readonly Point[],
  along: readonly number[],
  from: number,
  to: number,
) {
  const low = Math.min(from, to)
  const high = Math.max(from, to)
  const inner = path.flatMap((point, i) =>
    along[i]! > low && along[i]! < high ? [{ point, s: along[i]! }] : [],
  )
  const stretch = [
    { point: pointAlong(path, along, low), s: low },
    ...inner,
    { point: pointAlong(path, along, high), s: high },
  ]
  return from <= to ? stretch : stretch.toReversed()
}

// Straight cubics through a polyline's points
function polylineCurves(points: readonly Point[]): BezierCurve[] {
  return points.slice(1).map((b, i) => {
    const a = points[i]!
    return {
      x0: a.x,
      y0: a.y,
      cx0: a.x + (b.x - a.x) / 3,
      cy0: a.y + (b.y - a.y) / 3,
      cx1: a.x + ((b.x - a.x) * 2) / 3,
      cy1: a.y + ((b.y - a.y) * 2) / 3,
      x1: b.x,
      y1: b.y,
    }
  })
}

function straightened(
  curves: BezierCurve[],
  from: Point | undefined,
  to: Point | undefined,
) {
  const first = curves[0]
  const last = curves.at(-1)
  const a = from ?? (first && { x: first.x0, y: first.y0 })
  const b = to ?? (last && { x: last.x1, y: last.y1 })
  return a && b ? polylineCurves([a, b]) : curves
}

const MITRE_LIMIT = 0.1
const LONGEST_NORMAL = 1 / Math.sqrt(MITRE_LIMIT)

// Per-point unit normals of a polyline, mitred at the interior joints so a
// stripe slid along them keeps a constant distance from the node's outline
// where it bends. `yToX` puts the axes in comparable units first (see
// computeEdgeCurves), so each normal is perpendicular to the polyline as drawn.
function pointNormalsOf(rawPoints: Point[], yToX: number) {
  const points =
    yToX === 1 ? rawPoints : rawPoints.map(p => ({ x: p.x, y: p.y * yToX }))
  return points.map((p, i) => {
    const before = normal(points[i - 1], p)
    const after = normal(p, points[i + 1])
    if (before && after) {
      const nx = (before.nx + after.nx) / 2
      const ny = (before.ny + after.ny) / 2
      const dot = before.nx * nx + before.ny * ny
      return dot > MITRE_LIMIT ? { nx: nx / dot, ny: ny / dot } : { nx, ny }
    }
    return before ?? after ?? { nx: 0, ny: 0 }
  })
}

// The polyline shifted `distance` world units along its own normals, which is
// the node equivalent of the constant perpendicular offset the edge path
// strokes already take. `distance` is in x units and the normal is the drawn
// one (pointNormalsOf), so the y component comes back out of x units here.
function offsetPolyline(
  points: { x: number; y: number }[],
  normals: { nx: number; ny: number }[],
  distance: number | readonly number[],
  yToX: number,
) {
  const out = new Array<{ x: number; y: number }>(points.length)
  for (let i = 0; i < points.length; i++) {
    const d = typeof distance === 'number' ? distance : distance[i]!
    out[i] = {
      x: points[i]!.x + normals[i]!.nx * d,
      y: points[i]!.y + (normals[i]!.ny * d) / yToX,
    }
  }
  return out
}

export interface BuildOptions {
  nodePositions: Record<string, NodeSegment[]>
  // what the layout drew each kept site as (LayoutResult.kept)
  kept?: LayoutResult['kept']
  // the small variants of insertions the layout was made without
  leftOut?: LayoutResult['leftOut']
  graph: Graph
  nodeById: Map<string, GraphNode>
  // the spec as resolveGraphSpec resolved it on this graph: node colour and
  // width, link width, thread width, the fade, sites, line ends and
  // whether small sites fold all come from it
  spec: ResolvedGraphSpec
  // walks lifted out: each draws a lane of its own along the nodes it visits,
  // their links draw dark and heavy, and everything else fades to a fraction
  // of its alpha
  highlight?: WalkLift
  // Both scales together, and required. Every screen-metric constant here
  // (stripe width, arrowhead angle) divides by scaleX, and everything
  // that mixes the axes needs their ratio; taking them as one value is what
  // keeps a caller from supplying an x scale and defaulting y, which draws a
  // wrong picture and reports nothing. See AxisScale.
  axis: AxisScale
  viewportBounds?: { minX: number; minY: number; maxX: number; maxY: number }
  // links that skip reference sequence (deletionEdges()), keyed by their index
  // into graph.edges and carrying the backbone node ids they bypass. Passed in
  // rather than derived here because the model can hold it against the graph,
  // and because the same set names the hover text.
  deletions?: Map<number, string[]>
  // LayoutResult.deletionRoutes
  deletionRoutes?: DeletionRoutes
  // LayoutResult.courses
  courses?: LayoutResult['courses']
  // LayoutResult.stranded
  stranded?: boolean
  hiddenEdges?: ReadonlySet<number>
  // Bumped when a drag moves the positions in place, which their identity
  // cannot report. Only the shared curve cache reads it; see baseEdgeCurves.
  version?: number
}

export { REFERENCE_RAMP_MAX_HUE } from '../referenceRampCss'

// The SCREEN angle an arrowhead points: a cubic's tangent at t=1, which runs
// from its last control point to its endpoint, so no tessellation is needed.
// The head is expanded from a screen-px size after the transform, so its
// direction has to be the drawn one too, and `yToX` puts the y difference in x
// units first.
//
// A control point on the endpoint states no direction there. The tangent's
// limit as t -> 1 then runs from the FIRST control point, and failing that from
// the start. An edge with no length at all, the abutting joint of an anchored
// layout, has none of those, and `into` (the way into the node it enters) is
// what is left; without it such a head pointed along +x whatever the node did.
export function endTangent(
  c: BezierCurve,
  yToX = 1,
  into?: { from: NodeSegment; to: NodeSegment },
) {
  const candidates: [number, number][] = [
    [c.cx1, c.cy1],
    [c.cx0, c.cy0],
    [c.x0, c.y0],
  ]
  for (const [x, y] of candidates) {
    const dx = c.x1 - x
    const dy = (c.y1 - y) * yToX
    if (Math.hypot(dx, dy) > 0) {
      return Math.atan2(dy, dx)
    }
  }
  return into
    ? Math.atan2((into.to.y - into.from.y) * yToX, into.to.x - into.from.x)
    : 0
}

// Whether any part of a node's polyline falls inside the viewport. Testing the
// *segments* rather than their endpoints is what makes a node wider than the
// window visible: in the reference-anchored layouts x is in bp, so a backbone
// segment routinely spans the whole viewport with both ends outside it, and
// point containment culled exactly the segment the view exists to show.
//
// Segment bounding boxes, not exact line-rect intersection: culling only has to
// avoid dropping something visible, and a diagonal kept by its bbox costs one
// polyline. `growX` and `growY` are how far its ink lies off that polyline.
function isPolylineInBounds(
  segments: NodeSegment[],
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  growX: number,
  growY: number,
) {
  let hit = false
  for (let i = 0; i < segments.length - 1 && !hit; i++) {
    const a = segments[i]!
    const b = segments[i + 1]!
    hit =
      Math.max(a.x, b.x) >= bounds.minX - growX &&
      Math.min(a.x, b.x) <= bounds.maxX + growX &&
      Math.max(a.y, b.y) >= bounds.minY - growY &&
      Math.min(a.y, b.y) <= bounds.maxY + growY
  }
  return hit
}

function isBezierInBounds(
  curves: BezierCurve[],
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  growX = 0,
  growY = 0,
) {
  for (const c of curves) {
    const cMinX = Math.min(c.x0, c.cx0, c.cx1, c.x1)
    const cMaxX = Math.max(c.x0, c.cx0, c.cx1, c.x1)
    const cMinY = Math.min(c.y0, c.cy0, c.cy1, c.y1)
    const cMaxY = Math.max(c.y0, c.cy0, c.cy1, c.y1)
    if (
      cMaxX >= bounds.minX - growX &&
      cMinX <= bounds.maxX + growX &&
      cMaxY >= bounds.minY - growY &&
      cMinY <= bounds.maxY + growY
    ) {
      return true
    }
  }
  return false
}

// Per-graph derivations, cached on the graph: this function runs on every
// debounced pan and zoom, and a walk over every path's every step is a fact
// about the graph rather than about the frame.

// By position in the path list, matching pathLegend's swatches exactly, so the
// key beside the drawing names the strokes in it.
//
// One array plus a name lookup, rather than an array and a Map of the same
// colours: two paths that share a name then draw the same colour on their
// edges and on their nodes, instead of the Map keeping the last one written
// while the array kept the first. Reading a GFA no longer produces such a
// pair, and this is what makes the drawing merely wrong rather than
// inconsistent if anything ever does again.
const paletteCache = new WeakMap<
  Graph,
  { pathColorByIndex: number[]; pathIndexByName: Map<string, number> }
>()

export function pathPaletteOf(graph: Graph) {
  let palette = paletteCache.get(graph)
  if (!palette) {
    const pathColorByIndex: number[] = []
    const pathIndexByName = new Map<string, number>()
    const paths = graph.paths ?? []
    for (let i = 0; i < paths.length; i++) {
      pathColorByIndex.push(
        packHsl(
          pathHueAt(i, paths.length),
          PATH_SATURATION,
          PATH_LIGHTNESS,
          0.85,
        ),
      )
      if (!pathIndexByName.has(paths[i]!.name)) {
        pathIndexByName.set(paths[i]!.name, i)
      }
    }
    palette = { pathColorByIndex, pathIndexByName }
    paletteCache.set(graph, palette)
  }
  return palette
}

// nodeId -> the indices of the paths that visit it, i.e. which stripe slots
// this node fills. Built from the paths themselves rather than read off the
// node, because `GraphNode.samples` collapses a sample's haplotypes together
// and the legend does not.
const slotsCache = new WeakMap<Graph, Map<string, number[]>>()
const NO_SLOTS: ReadonlyMap<string, number[]> = new Map()

function pathSlotsOf(graph: Graph): ReadonlyMap<string, number[]> {
  let slots = slotsCache.get(graph)
  if (!slots) {
    slots = new Map()
    for (const [pathIdx, path] of (graph.paths ?? []).entries()) {
      for (const nodeId of new Set(path.nodeIds)) {
        pushTo(slots, nodeId, pathIdx)
      }
    }
    slotsCache.set(graph, slots)
  }
  return slots
}

interface LanedStroke {
  stroke: NodeStroke
  lane: number
  thread: number
}
interface RiddenStep {
  id: string
  visit: number
  back: boolean
}
const ridingKey = (lane: number, nodeId: string, visit: number) =>
  `${lane}\t${nodeId}\t${visit}`

const lanesCache = weakMemo<WalkLift, ReturnType<typeof liftLanes>>()
const stepsCache = weakMemo<WalkLift, ReturnType<typeof walkSteps>>()
// placed over the whole walk, so a pan never moves a head
const walkWideCache = weakMemo<
  WalkLift,
  {
    heads: Arrowhead[]
    strokes: Map<string, NodeStroke[]>
    // lane, node and visit to the step that carries the thread there
    stepOf: Map<string, Step>
    // the links that turn a stepped thread off the band and back, by their
    // two steps' keys
    turns: Set<string>
  }
>()

/**
 * Whether the layout holds the reference straight, as the anchored and
 * ordered modes and the stress engine do, and FMMM does not; a mode that
 * cannot lay this graph out is laid out by the engine. A hit test is told it,
 * as the drawing is (`Drawn.straight`)
 *
 * @category Drawing to a canvas
 */
export const straightLayout = (spec: ResolvedGraphSpec, graph: Graph) =>
  !modeUsesLayoutEngine(spec.layout?.mode ?? 'force', graph) ||
  spec.layout?.engine === 'stress'

// points a link's curve is read at for a step to keep clear of it
const ARC_SAMPLES = 16
// spread along each whole run of links, so a pan never moves a head either
const droppedHeadsCache = weakMemo<EdgeCurves, ReadonlySet<number>>()
const NO_HEADS_DROPPED: ReadonlySet<number> = new Set()

const headInBounds = (
  head: Arrowhead,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  scale: number,
  yToX: number,
) => {
  const dx = head.length / scale
  const dy = dx / yToX
  return (
    head.x >= bounds.minX - dx &&
    head.x <= bounds.maxX + dx &&
    head.y >= bounds.minY - dy &&
    head.y <= bounds.maxY + dy
  )
}

/**
 * The px a small site is hidden under in a drawing of a graph, which its key
 * states in bp. A host that has a layout leave out the small variants of
 * insertions (`Ruler.hides`) takes their size from here, so that the two agree
 *
 * @category Drawing to a canvas
 */
export const hiddenUnderPx = (spec: ResolvedGraphSpec, graph: Graph) =>
  spec.layout?.mode === 'force' && !graph.threadFold && !spec.sites?.small?.show
    ? smallSitePx(siteTubePx(graphPaint(spec, graph), spec))
    : SMALL_SITE_PX

// The node thickness the limit on small sites is reckoned from. A fold to
// threads draws its nodes up to THREAD_CONTIG_THICKNESS, and its limit is that
// of nodes twice as thick. A loop at 2π of the thinner ones would clear the
// reference too, but that limit lets in sites half the size, and they fill a
// drawing thinned to be calmer
const SITE_THREAD_TUBE_PX = 14
const siteTubePx = (
  { widest, thickness }: Pick<GraphPaint, 'widest' | 'thickness'>,
  spec: BuildOptions['spec'],
) =>
  statesStep(spec, 'fold') && thickness === THREAD_CONTIG_THICKNESS
    ? (widest * SITE_THREAD_TUBE_PX) / THREAD_CONTIG_THICKNESS
    : widest

const lanesOf = ({ highlight, spec, graph }: BuildOptions) =>
  laneBandOf(highlight, graphPaint(spec, graph).thickness, spec)

// How wide the nodes are drawn, where the layout holds the reference straight
// and a turn's rail stands clear of them; none where it does not
const widthsCache = weakMemo<
  ReturnType<typeof graphPaint>,
  ReturnType<typeof nodeWidthsOf>
>()
const bandWidthsOf = ({
  spec,
  graph,
}: Pick<BuildOptions, 'spec' | 'graph'>) => {
  if (!straightLayout(spec, graph)) {
    return undefined
  }
  const paint = graphPaint(spec, graph)
  return widthsCache(paint, [graph], () =>
    nodeWidthsOf(graph, nodeWidthIn(graph, paint)),
  )
}

const openSkipLinksOf = (graph: Graph) =>
  new Map(openSkips(graph).map(skip => [skip.node, skip.edgeIndex]))

const nodeWidthIn = (graph: Graph, paint: ReturnType<typeof graphPaint>) => {
  const links = openSkipLinksOf(graph)
  return (node: GraphNode) => {
    const link = links.get(node.id)
    // one past both ends of the drawing has no link, and is as wide as one of
    // as many haplotypes
    return !links.has(node.id)
      ? paint.width(node)
      : link === undefined
        ? paint.deletionWidth(
            { from: node.id, to: node.id, passes: node.depth },
            -1,
          )
        : paint.deletionWidth(graph.edges[link]!, link)
  }
}

// The offset-zero curve of every edge, from the one place that derives it —
// shared with the hit index, which draws its boxes from the same objects.
const sharedCurvesOf = (options: BuildOptions) =>
  baseEdgeCurves(
    options.nodePositions,
    options.graph,
    options.axis,
    options.deletions,
    options.version ?? 0,
    options.deletionRoutes,
    options.stranded,
    hiddenUnderPx(options.spec, options.graph),
    lanesOf(options),
    straightLayout(options.spec, options.graph),
    bandWidthsOf(options),
    options.courses,
  )

const sitesFold = (options: BuildOptions, curves: EdgeCurves) =>
  !options.spec.sites?.small?.show
    ? foldedSites(
        options.graph,
        options.nodePositions,
        options.axis,
        curves,
        options.deletions,
        options.hiddenEdges,
        hiddenUnderPx(options.spec, options.graph),
        !options.highlight?.walks.length &&
          options.spec.paths?.show !== true &&
          options.spec.links?.show !== false
          ? options.deletionRoutes
          : undefined,
        options.kept,
        options.leftOut,
      )
    : NO_FOLD

const backwards = (curves: readonly BezierCurve[]) =>
  curves
    .map(c => ({
      x0: c.x1,
      y0: c.y1,
      cx0: c.cx1,
      cy0: c.cy1,
      cx1: c.cx0,
      cy1: c.cy0,
      x1: c.x0,
      y1: c.y0,
    }))
    .reverse()

// A skip allele's two links as one line from the reference to the reference,
// straight across the allele left out between them
function skipAlleleCurves(
  { nodes, edges: [opening, closing] }: SkipAllele,
  graph: Graph,
  curves: EdgeCurves,
) {
  const own = new Set(nodes)
  const out = curves.get(opening)
  const back = curves.get(closing)
  const leaving =
    out && (own.has(graph.edges[opening]!.to) ? out : backwards(out))
  const rejoining =
    back && (own.has(graph.edges[closing]!.from) ? back : backwards(back))
  const end = leaving?.at(-1)
  const start = rejoining?.[0]
  return leaving && rejoining && end && start
    ? [
        ...leaving,
        {
          x0: end.x1,
          y0: end.y1,
          cx0: end.x1,
          cy0: end.y1,
          cx1: start.x0,
          cy1: start.y0,
          x1: start.x0,
          y1: start.y0,
        },
        ...rejoining,
      ]
    : undefined
}

const archlessCache = weakMemo<EdgeCurves, ReadonlySet<number>>()

// With walks, each skip or padded foot standing after the fold whose span on
// screen is under a level or three times its stroke, where no arch reads: it
// draws as the plain link it is. A skip arched clear of lifted walks' lanes
// (EdgeCurves.clearOfLanes) reads as an arch however short its span
function archless(options: BuildOptions, curves: EdgeCurves, fold: Fold) {
  const {
    graph,
    axis,
    deletions,
    deletionRoutes,
    hiddenEdges,
    highlight,
    spec,
  } = options
  const drawPaths = spec.paths?.show === true
  return archlessCache(
    curves,
    [
      fold,
      hiddenEdges,
      highlight?.walks.length ? highlight.edgeIndexes : undefined,
      drawPaths,
      spec,
      graph,
    ],
    () => {
      const paint = graphPaint(spec, graph)
      const short = new Set<number>()
      graph.edges.forEach((edge, ei) => {
        const arc = curves.get(ei)
        const skips =
          curves.arcs.has(ei) ||
          !!deletions?.has(ei) ||
          (!!deletionRoutes?.[ei] && !curves.courses.has(ei))
        const lane =
          !!highlight?.walks.length &&
          highlight.edgeIndexes.has(ei) &&
          !(drawPaths && !!edge.pathIds?.length)
        if (
          graph.paths?.length &&
          skips &&
          arc &&
          !lane &&
          !fold.edges.has(ei) &&
          !hiddenEdges?.has(ei)
        ) {
          const width = paint.linkWidth(edge, ei)
          if (
            !curves.arcs.has(ei) ||
            (spanPx(arc, axis) < Math.max(SKIP_LEVEL_PX, 3 * width) &&
              !curves.clearOfLanes.has(ei))
          ) {
            short.add(ei)
          }
        }
      })
      return short
    },
  )
}

const leftOutCache = weakMemo<EdgeCurves, Fold>()

// What a build draws no mark of its own for: the sites it folds, and the
// skips among its archless links
function leftOut(options: BuildOptions, curves: EdgeCurves) {
  const { graph, nodeById, deletions, hiddenEdges } = options
  const fold = sitesFold(options, curves)
  const short = archless(options, curves, fold)
  return leftOutCache(curves, [fold, short, deletions, hiddenEdges], () => {
    const skipBp = skipBpOf(graph, deletions, hiddenEdges)
    const shortSkips = new Map<number, ShortSkip>()
    for (const ei of short) {
      const bypassed = deletions?.get(ei)
      const arc = curves.get(ei)
      const first = arc?.[0]
      const last = arc?.at(-1)
      if (bypassed && first && last) {
        shortSkips.set(ei, {
          x: (first.x0 + last.x1) / 2,
          y: (first.y0 + last.y1) / 2,
          bp:
            skipBp.get(ei) ??
            bypassed.reduce(
              (sum, id) => sum + (nodeById.get(id)?.length ?? 0),
              0,
            ),
        })
      }
    }
    const lanes = lanesOf(options)
    const { courses } = options
    return shortSkips.size > 0 || lanes || courses
      ? {
          ...fold,
          shortSkips,
          ...(lanes ? { lanes } : {}),
          ...(courses ? { courses } : {}),
        }
      : fold
  })
}

// What a build with these options folds as too small to draw, without
// building it: a key naming the fold is sized before the build, and the fit
// beside that key sets the scale the build folds at. Cached with the build's
// own curves and fold, so the build that follows reuses both.
export function geometryFold(given: BuildOptions) {
  const options = overLanes(linksShown(given))
  return leftOut(options, sharedCurvesOf(options))
}

const hiddenLinksCache = weakMemo<Graph, ReadonlySet<number>>()

// The links a drawing leaves out: those it hides, and under links.show false
// every one but a deletion it draws
function linksShown<
  T extends Pick<BuildOptions, 'graph' | 'spec' | 'deletions' | 'hiddenEdges'>,
>(options: T): T {
  const { graph, spec, deletions, hiddenEdges } = options
  return spec.links?.show === false
    ? {
        ...options,
        hiddenEdges: hiddenLinksCache(
          graph,
          [deletions, hiddenEdges],
          () =>
            new Set(
              graph.edges.flatMap((_, ei) =>
                deletions?.has(ei) && !hiddenEdges?.has(ei) ? [] : [ei],
              ),
            ),
        ),
      }
    : options
}

const raisedCache = weakMemo<
  WalkLift,
  | {
      raised: Record<string, NodeSegment[]>
      nodePositions: BuildOptions['nodePositions']
    }
  | undefined
>()

// The open skips of a row layout moved clear of a lift's lanes, and every
// node's line with those in place; nothing where none moves
function raisedUnder({
  graph,
  spec,
  axis,
  highlight,
  nodePositions,
  version = 0,
}: BuildOptions) {
  return highlight?.walks.length && axis.pixelRows
    ? raisedCache(highlight, [graph, spec, nodePositions, version], () => {
        const raised = raisedSkips(
          graph,
          nodePositions,
          highlight,
          nodeWidthIn(graph, graphPaint(spec, graph)),
        )
        return Object.keys(raised).length > 0
          ? { raised, nodePositions: { ...nodePositions, ...raised } }
          : undefined
      })
    : undefined
}

const overLanes = (options: BuildOptions): BuildOptions => ({
  ...options,
  nodePositions: raisedUnder(options)?.nodePositions ?? options.nodePositions,
})

const drawnPositions = weakMemo<
  Record<string, NodeSegment[]>,
  BuildOptions['nodePositions']
>()

/**
 * What a hit test reads of the drawing `buildGeometry` made of `options` as
 * `batch`, for `findHoveredNode` and `findHoveredEdge`. A host that tests
 * other positions than it drew, as one whose overlay draws some nodes itself,
 * gives those as the options' `nodePositions`
 *
 * @category Drawing to a canvas
 */
export function drawnOf(
  options: Pick<
    BuildOptions,
    | 'nodePositions'
    | 'graph'
    | 'spec'
    | 'axis'
    | 'deletions'
    | 'deletionRoutes'
    | 'stranded'
    | 'hiddenEdges'
    | 'version'
  >,
  batch: Pick<
    RenderBatch,
    'collapsed' | 'edgeCurves' | 'edgeCurveRuns' | 'raised'
  >,
): Drawn {
  const { nodePositions, graph, spec, axis, deletions, version = 0 } = options
  const { raised } = batch
  return {
    nodePositions: raised
      ? drawnPositions(raised, [nodePositions, version], () => ({
          ...nodePositions,
          ...raised,
        }))
      : nodePositions,
    graph,
    axis,
    version,
    drawPaths: spec.paths?.show === true,
    deletions,
    hiddenEdges: linksShown(options).hiddenEdges,
    deletionRoutes: options.deletionRoutes,
    stranded: options.stranded,
    collapsed: batch.collapsed,
    strokes: batch,
    straight: straightLayout(spec, graph),
    widths: bandWidthsOf(options),
  }
}

/**
 * Turns a layout into the shapes to draw, as the resolved spec under `spec`
 * says
 *
 * @category Drawing to a canvas
 */
export function buildGeometry(given: BuildOptions): RenderBatch {
  const options = overLanes(linksShown(given))
  const {
    nodePositions,
    graph,
    nodeById,
    spec,
    highlight,
    axis,
    viewportBounds,
    deletions,
    stranded,
    hiddenEdges,
    version = 0,
  } = options
  const raised = raisedUnder(given)?.raised
  const level = spec.layout?.mode === 'force' && straightLayout(spec, graph)
  const paint = graphPaint(spec, graph)
  const drawPaths = spec.paths?.show === true
  const contigThickness = paint.thickness
  const connectorThickness = paint.connector
  const linearLayout = spec.layout?.linear
  const endsShown = spec.ends?.show !== false
  const walked = !!graph.paths?.length
  const scale = axis.scaleX
  const worldPerScreenPx = 1 / Math.max(scale, MIN_SCALE_FOR_OFFSET)
  const yToX = yToXOf(axis)
  const sharedCurves = sharedCurvesOf(options)
  const archlessLinks = archless(
    options,
    sharedCurves,
    sitesFold(options, sharedCurves),
  )
  const collapse = leftOut(options, sharedCurves)
  const siteAt = new Map<number, Site>()
  for (const site of collapse.sites) {
    for (const edge of site.edges) {
      siteAt.set(edge, site)
    }
  }
  const crossed = new Set<Site>()
  if (highlight?.walks.length) {
    graph.edges.forEach(({ from, to }, ei) => {
      const site =
        siteAt.get(ei) ?? collapse.within.get(from) ?? collapse.within.get(to)
      if (site && highlight.walks.some(walk => walk.edgeIndexes.has(ei))) {
        crossed.add(site)
      }
    })
  }
  const crossedAt = (nodeId: string) => {
    const site = collapse.within.get(nodeId)
    return !!site && crossed.has(site)
  }
  const laneOnly = { nodes: new Set<string>(), edges: new Set<number>() }
  // where a lane runs: a folded node, which draws nothing, at its site on
  // the reference, so a lane through it is not drawn toward where it was
  const lanePositions = () => {
    const at = { ...nodePositions }
    for (const [id, site] of collapse.siteOf) {
      at[id] = [
        { x: site.x, y: site.y },
        { x: site.x, y: site.y },
      ]
    }
    return at
  }
  const laneSiteOf = (nodeId: string) =>
    collapse.siteOf.get(nodeId) ??
    (crossedAt(nodeId) ? collapse.within.get(nodeId) : undefined)

  const nodeStrokes: NodeStroke[] = []
  const nodeStrokeRuns = new Map<string, Run>()
  const arrows: Arrowhead[] = []
  const arrowRuns = new Map<number, Run>()
  const edgeCurves: EdgeCurveBatch[] = []
  const edgeCurveRuns = new Map<number, Run>()

  // threads.mark 'line': a node off the reference that a lifted walk takes,
  // such as an insertion's loop, is drawn thin and light so the walk's line
  // shows inside it, and one no lifted walk takes thinner and lighter still,
  // so other haplotypes' variants recede. Reference nodes keep their own
  // widths and colours
  const offLine =
    spec.threads?.mark === 'line' &&
    !!highlight?.walks.length &&
    graph.nodes.some(isBackbone)
      ? (node: GraphNode) =>
          isBackbone(node) || node.placeholder
            ? undefined
            : highlight.nodeIds.has(node.id)
              ? { px: LINE_TAKEN_PX, ink: LINE_TAKEN_COLOR }
              : {
                  px: LINE_UNTAKEN_PX,
                  // faded with the rest, to LINE_UNTAKEN_RGB over white
                  ink: fadedTo(
                    LINE_UNTAKEN_RGB,
                    highlight.fadedAlpha ?? FADED_ALPHA,
                  ),
                }
      : () => undefined
  // a deletion that runs past the window is a skip, in a link's ink and width
  const openSkipLinks = openSkipLinksOf(graph)
  const openSkipFeet = new Map(
    openSkips(graph).map(skip => [skip.node, skip.foot?.node ?? skip.node]),
  )
  const nodeInk = (node: GraphNode) =>
    offLine(node)?.ink ??
    movedInk(
      node,
      openSkipLinks.has(node.id)
        ? changeInk(!!graph.paths?.length)
        : paint.color(node),
    )
  const nodeWidth = nodeWidthIn(graph, paint)
  const widthOf = (node: GraphNode) => {
    const width = nodeWidth(node)
    const off = offLine(node)
    return off ? Math.min(width, off.px) : width
  }
  const runWidth = (run: FoldRun, alone: GraphNode) =>
    runWidthPx(run, widthOf(alone), id => {
      const end = nodeById.get(id)
      return end ? widthOf(end) : undefined
    })
  const laidAlongReference = (node: GraphNode) =>
    !stranded || !isBackbone(node) || drawnAlongStable(node)
  // A reference node the ramp paints as the flat pieces of its own span, each
  // in the hue of its middle, cut along the node the way it is drawn along the
  // reference; undefined where the node takes one colour
  const rampedPieces = (node: GraphNode, points: NodeSegment[]) => {
    const pieces = paint.pieces(node)
    const along = laidAlongReference(node)
    return pieces.length > 1
      ? pieces.map(({ from, to, color }) => ({
          points: along
            ? polylineSlice(points, from, to)
            : polylineSlice(points, 1 - to, 1 - from),
          color: movedInk(node, color),
          piece: { from, to },
        }))
      : undefined
  }
  // the whole line of each node drawn in pieces, which a head along it reads
  const piecedLines = new Map<string, NodeSegment[]>()
  // where a drawn reference node at a run's end meets it: the end of a node
  // ending where the run starts, the start of one starting where it ends,
  // each read the way the reference reads it
  const meetsRun = (ids: readonly string[], atEnd: boolean) =>
    ids.flatMap(id => {
      const node = nodeById.get(id)
      const line = nodePositions[id]
      const point =
        node && line?.length
          ? atEnd === laidAlongReference(node)
            ? line.at(-1)
            : line[0]
          : undefined
      return point ? [point] : []
    })[0]
  const nodesOfRun = new Map<FoldRun, string[]>()
  for (const [id, run] of collapse.through) {
    pushTo(nodesOfRun, run, id)
  }
  const screenPx = (p: Point, q: Point) =>
    Math.hypot((p.x - q.x) * axis.scaleX, (p.y - q.y) * axis.scaleY)
  const nearestOn = (a: Point, b: Point, p: Point) => {
    const dx = (b.x - a.x) * axis.scaleX
    const dy = (b.y - a.y) * axis.scaleY
    const length2 = dx * dx + dy * dy
    const along =
      length2 > 0
        ? ((p.x - a.x) * axis.scaleX * dx + (p.y - a.y) * axis.scaleY * dy) /
          length2
        : 0
    const t = Math.max(0, Math.min(1, along))
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
  }
  // the straight line between where the drawn reference nodes at a run's
  // ends meet it, where every node of the run is laid within SMALL_SITE_PX
  // of it: each point of the run then goes to its nearest point on that line
  const chordBetween = (run: FoldRun) => {
    const a = meetsRun(run.from, true)
    const b = meetsRun(run.to, false)
    return a &&
      b &&
      (nodesOfRun.get(run) ?? []).every(id =>
        (nodePositions[id] ?? []).every(
          p => screenPx(p, nearestOn(a, b, p)) <= SMALL_SITE_PX,
        ),
      )
      ? (p: Point) => nearestOn(a, b, p)
      : undefined
  }
  const chords = new Map<FoldRun, ((p: Point) => Point) | undefined>()
  const chordOf = (run: FoldRun) => {
    const chord = chords.has(run) ? chords.get(run) : chordBetween(run)
    chords.set(run, chord)
    return chord
  }
  const pointsAlongRun = (run: FoldRun, points: NodeSegment[]) => {
    const chord = chordOf(run)
    return chord ? points.map(chord) : points
  }
  // a link's curve with each end at a node drawn on a run's straight line
  // moved there, with the control point beside it
  const shiftAt = (id: string, x: number, y: number) => {
    const run = collapse.through.get(id)
    const at = run && chordOf(run)?.({ x, y })
    return at ? { dx: at.x - x, dy: at.y - y } : undefined
  }
  const meetingDrawnNodes = (
    curves: BezierCurve[],
    from: string,
    to: string,
  ) => {
    const first = curves[0]
    const last = curves.at(-1)
    const start = first && shiftAt(from, first.x0, first.y0)
    const end = last && shiftAt(to, last.x1, last.y1)
    return start || end
      ? curves.map((c, i) => ({
          ...c,
          ...(i === 0 && start
            ? {
                x0: c.x0 + start.dx,
                y0: c.y0 + start.dy,
                cx0: c.cx0 + start.dx,
                cy0: c.cy0 + start.dy,
              }
            : {}),
          ...(i === curves.length - 1 && end
            ? {
                x1: c.x1 + end.dx,
                y1: c.y1 + end.dy,
                cx1: c.cx1 + end.dx,
                cy1: c.cy1 + end.dy,
              }
            : {}),
        }))
      : curves
  }
  // the way the reference is drawn through a run, from where the drawn
  // node before it meets it to where the one after does: the straight line
  // where the run is drawn on it, else its nodes as they are laid, in the
  // order the reference steps them
  const runPaths = new Map<FoldRun, { path: Point[]; along: number[] }>()
  const runPathOf = (run: FoldRun) => {
    const known = runPaths.get(run)
    const a = meetsRun(run.from, true)
    const b = meetsRun(run.to, false)
    const path =
      known?.path ??
      (chordOf(run) && a && b
        ? [a, b]
        : [
            ...(a ? [a] : []),
            ...(nodesOfRun.get(run) ?? [])
              .flatMap(id => {
                const node = nodeById.get(id)
                return node && isBackbone(node) ? [node] : []
              })
              .toSorted((x, y) => x.stable.start - y.stable.start)
              .flatMap(node => {
                const line = nodePositions[node.id] ?? []
                return laidAlongReference(node) ? line : line.toReversed()
              }),
            ...(b ? [b] : []),
          ])
    const traced = known ?? { path, along: arcLengths(path, yToX) }
    runPaths.set(run, traced)
    return traced.path.length >= 2 ? traced : undefined
  }
  const curvesAlongRun = (run: FoldRun, curves: BezierCurve[]) => {
    const chord = chordOf(run)
    const first = curves[0]
    const last = curves.at(-1)
    return chord && first && last
      ? straightened(
          curves,
          chord({ x: first.x0, y: first.y0 }),
          chord({ x: last.x1, y: last.y1 }),
        )
      : curves
  }

  const pathCount = graph.paths?.length ?? 0
  const { pathColorByIndex, pathIndexByName } = pathPaletteOf(graph)
  const pathColorByName = (name: string) =>
    pathColorByIndex[pathIndexByName.get(name) ?? -1] ??
    EDGE_PATH_FALLBACK_COLOR
  const nodePathSlots =
    drawPaths && pathCount > 1 ? pathSlotsOf(graph) : NO_SLOTS

  const liftedWalks = highlight?.walks ?? []
  const threaded = threadsPasses(liftedWalks)
  const stepping =
    (spec.threads?.reversed ??
      (spec.layout?.mode === 'force' && spec.layout.engine === 'stress'
        ? 'step'
        : 'heads')) === 'step'
  // threads.mark 'line': each lifted walk a thin line over nodes and links
  // drawn as they are without a lift, in their own colours and widths
  const lined = spec.threads?.mark === 'line' && liftedWalks.length > 0
  // a flat lane's width across a node; under lines on the reference
  // LINE_PITCH_PX whatever the node's width, so the lines pack as one bundle
  // down its middle with their casings touching
  const onLineReference = (nodeId: string) => {
    const node = nodeById.get(nodeId)
    return lined && !!node && !offLine(node)
  }
  const flatLanePx = (nodeId: string, width: number) =>
    onLineReference(nodeId)
      ? LINE_PITCH_PX
      : walkLaneWidthPx(width, liftedWalks.length)
  const lanePasses = liftedWalks.map(w => w.mostPasses)
  const thinned = threaded ? bandScale(lanePasses) : 1
  const counted = threaded ? undefined : countLanes(liftedWalks)
  const fields =
    highlight && (liftedWalks.length > 1 || threaded)
      ? lanesCache(
          highlight,
          [nodePositions, version, axis.scaleX, axis.scaleY, collapse],
          () =>
            liftLanes(
              liftedWalks,
              nodePositions,
              yToX,
              worldPerScreenPx,
              stepsCache(highlight, [nodePositions, version, collapse], () =>
                walkSteps(
                  liftedWalks.map(w => w.route),
                  lanePositions(),
                ),
              ),
              highlight.slots,
              new Set([...collapse.siteOf.keys(), ...collapse.within.keys()]),
            ),
        )
      : undefined
  const lines = fields?.lines
  const threads = fields?.threads
  const spanField = fields?.spans
  const plainCentres = threaded ? slotCentres(lanePasses, lanePasses) : []
  const centresByNode = new Map<string, number[]>()
  const centresOf = (nodeId: string) => {
    let centres = centresByNode.get(nodeId)
    if (!centres) {
      const spans = spanField?.get(nodeId)
      centres = spans
        ? slotCentres(spans.slot, lanePasses, spans.held)
        : plainCentres
      centresByNode.set(nodeId, centres)
    }
    return centres
  }
  const laneOffset = (
    nodeId: string,
    laneWidth: number,
    lane: number,
    pass: number,
  ) =>
    threaded
      ? (centresOf(nodeId)[lane]! + pass * THREAD_PITCH_PX) * thinned
      : counted
        ? counted.offsets[lane]!
        : (lane - (liftedWalks.length - 1) / 2) * laneWidth
  // a thread's or flat lane's offset at one point of a node, eased along its
  // walk
  const threadOffsetAt = (
    frame: VisitFrame | undefined,
    at: number,
    laneWidth: number,
    fallback: number,
  ) => {
    const eased = frame?.offsets?.[at] ?? frame?.offset
    const slot =
      frame?.slot === undefined
        ? undefined
        : slotAt(frame, at === 0 ? 0 : Infinity)
    return eased !== undefined
      ? eased * thinned
      : slot !== undefined
        ? slot * laneWidth
        : fallback
  }
  const laneHalfWidth = (laneWidth: number, lane: number) =>
    Math.max(
      MIN_LANE_STROKE_PX / 2,
      threaded
        ? threadHalfWidthPx(thinned, !!liftedWalks[lane]?.walkPasses?.bundled)
        : lined
          ? LANE_LINE_PX / 2
          : counted
            ? counted.widths[lane]! / 2
            : laneWidth / 2,
    )
  // a walk's lane along what it skips, thinner than along sequence, so its
  // width tells the two apart where a skip runs level over the reference
  const skipHalfWidth = (laneWidth: number, lane: number) =>
    Math.max(
      MIN_LANE_STROKE_PX / 2,
      laneHalfWidth(laneWidth, lane) * SKIP_LANE_SHARE,
    )
  // how wide a node is drawn under its walks' lines at the least: as wide as
  // the lanes they run in and a rim of its own colour beside them, so a
  // reference node's colour shows either side of its bundle of lines
  const lineBandPx = (nodeId: string, width: number) =>
    threaded
      ? bandPx + 2 * LINE_RIM_PX
      : counted
        ? counted.band + 2 * LINE_RIM_PX
        : flatLanePx(nodeId, width) *
            (highlight?.wide?.get(nodeId) ?? liftedWalks.length) +
          (onLineReference(nodeId) ? 2 * LINE_BUNDLE_RIM_PX : 0)
  // a node under its walks' lines, off the reference at its own thin width
  const lineNodePx = (node: GraphNode, width: number) =>
    offLine(node) ? width : Math.max(width, lineBandPx(node.id, width))
  const passMark = (lane: number, nodeId: string, thread: number) => {
    const visit = visitOf(lane, nodeId, thread)
    const pass = liftedWalks[lane]?.walkPasses?.visitPass.get(nodeId)?.[visit]
    return {
      ...(threaded ? { visit } : {}),
      ...(pass === undefined ? {} : { walkPass: pass }),
    }
  }
  const readAgainst = readAgainstReference(graph)
  // whether an unstranded layout runs the node's points along the reference
  // and not along its id: a reference node's in each, and in one placed on the
  // reference's axis every node's
  const laidByReference = (nodeId: string) => {
    const node = nodeById.get(nodeId)
    return (
      !stranded && !!node && (isBackbone(node) || spec.layout?.mode !== 'force')
    )
  }
  // Whether a walk that reads the node against its id (`turned`) runs against
  // the order of its line's points
  const againstLine = (nodeId: string, turned: boolean | undefined) =>
    (turned === true) !== (laidByReference(nodeId) && readAgainst.has(nodeId))
  const readsLinkBack = ({ from, to, fromStrand, toStrand }: GraphEdge) =>
    readAgainst.has(from) &&
    readAgainst.has(to) &&
    (fromStrand ?? ownStrand(from)) === ownStrand(from) &&
    (toStrand ?? ownStrand(to)) === ownStrand(to)
  const headsOn = (
    place: ReturnType<typeof laneHeadPlacer>,
    around: ReturnType<typeof walkAround>,
    stroke: NodeStroke,
    lane: number,
    thread: number,
    nodeId: string,
  ) => {
    const walk = liftedWalks[lane]
    const turns = walk?.backwards.get(nodeId) ?? []
    const drawn = threaded ? [turns[visitOf(lane, nodeId, thread)]] : turns
    const flipped = readAgainst.has(nodeId)
    const against = drawn.every(turned => (turned === true) !== flipped)
    const along = drawn.every(turned => (turned === true) === flipped)
    // a lane read backwards carries its heads, under threads.reversed 'step'
    // too: a stroke a step drew over is no longer laned here, so these are
    // the backward runs no step could be drawn for (a bent layout, a contig
    // lying the other way, no clear side), which would otherwise not show
    // their direction; a thread coloured by pass keeps its heads along too,
    // which tell its passes apart
    const byPass = walk?.encoding.field === 'pass'
    return against || (along && byPass)
      ? place({
          points: stroke.points,
          ...around(
            lane,
            nodeId,
            visitOf(lane, nodeId, thread),
            laneHeadWidth(stroke.thickness) * LANE_HEAD_LENGTH,
          ),
          halfWidth: stroke.thickness,
          color: stroke.color,
          walk: lane,
          thread,
          threads: threads?.[lane]?.nodeThreads.get(nodeId)?.length ?? 1,
          node: nodeId,
          back: againstLine(nodeId, drawn[0]),
          against,
        })
      : []
  }
  const plainNormals = new Map<string, Normal[]>()
  const visitNormals = new WeakMap<VisitFrame['normals'], Normal[]>()
  const visitOf = (lane: number, nodeId: string, thread: number) =>
    threads?.[lane]?.threadPasses.get(nodeId)?.[thread] ?? 0
  const plainNormalsOf = (nodeId: string, segments: NodeSegment[]) => {
    let normals = plainNormals.get(nodeId)
    if (!normals) {
      normals = pointNormalsOf(segments, yToX)
      plainNormals.set(nodeId, normals)
    }
    return normals
  }
  const laneNormalsOf = (
    nodeId: string,
    segments: NodeSegment[],
    frame: VisitFrame | undefined,
  ) => {
    if (!frame) {
      return plainNormalsOf(nodeId, segments)
    }
    let normals = visitNormals.get(frame.normals)
    if (!normals) {
      normals = plainNormalsOf(nodeId, segments).map(
        (n, i) => frame.normals[i] ?? n,
      )
      visitNormals.set(frame.normals, normals)
    }
    return normals
  }
  const laneWidths = new Map<string, number>()
  const laneWidthOf = (id: string) => {
    let width = laneWidths.get(id)
    if (width === undefined) {
      const node = nodeById.get(id)
      width = flatLanePx(id, node ? widthOf(node) : contigThickness)
      laneWidths.set(id, width)
    }
    return width
  }
  // a skip that runs past the window, as wide as it is with both ends in view:
  // by the sequence it leaves, where its own node is as wide as its link
  const openSkipHalfWidth = (id: string, lane: number) =>
    skipHalfWidth(laneWidthOf(openSkipFeet.get(id) ?? id), lane)
  // where a lane's thread leaves or enters a node, from the node's frames
  // by walk and visit; a node drawn without lanes, as a stretch not loaded
  // or a single point is, holds it on its own line
  const laneEndOf = (
    id: string,
    frames: VisitFrame[][] | undefined,
    segments: NodeSegment[],
    atStart: boolean,
    lane: number,
    thread: number,
  ) => {
    const at = atStart ? 0 : segments.length - 1
    const frame = frames?.[lane]?.[visitOf(lane, id, thread)]
    const laned = segments.length >= 2 && !nodeById.get(id)?.placeholder
    return {
      normal: frame?.normals[at] ??
        plainNormalsOf(id, segments)[at] ?? { nx: 0, ny: 0 },
      shift: laned ? (frame?.shifts[at] ?? NO_SHIFT) : NO_SHIFT,
      offset: laned
        ? threadOffsetAt(
            frame,
            at,
            laneWidthOf(id),
            laneOffset(id, laneWidthOf(id), lane, thread),
          )
        : 0,
    }
  }
  const bandPx = threaded ? bandWidthPx(lanePasses) * thinned : 0
  // the furthest a lane may run off a node's line, in layout units
  const lanesReach = (nodeId: string) => {
    const offset = threaded
      ? bandPx
      : counted
        ? counted.band / 2
        : ((liftedWalks.length - 1) / 2) * laneWidthOf(nodeId)
    const reach = LONGEST_NORMAL * offset * worldPerScreenPx
    return {
      x: reach + (fields?.furthestShift.dx ?? 0),
      y: reach / yToX + (fields?.furthestShift.dy ?? 0),
    }
  }
  const lanesMayShow = (curves: BezierCurve[], fromId: string) => {
    const reach = lanesReach(fromId)
    return (
      !viewportBounds ||
      isBezierInBounds(curves, viewportBounds, reach.x, reach.y)
    )
  }
  // the threads a walk's passes along a link join, at the node the link
  // leaves and the one it enters, whichever way each pass reads it
  const threadPairs = (
    lane: number,
    edge: GraphEdge,
  ): readonly (readonly [number, number])[] => {
    const own = threads?.[lane]?.linkThreads
    const leaving = own?.size ? own.get(linkKeyOf(edge)) : undefined
    const ahead = leaving?.get(edge.from)
    const turned =
      edge.from === edge.to
        ? undefined
        : leaving?.get(edge.to)?.map(([a, b]): [number, number] => [b, a])
    return ahead && turned
      ? [...ahead, ...turned]
      : (ahead ?? turned ?? FIRST_THREADS)
  }
  const threadColor = (lane: number, nodeId: string, thread: number) =>
    liftedWalks[lane]?.passColors.get(nodeId)?.[visitOf(lane, nodeId, thread)]
  // which end of each node a link leaves and enters as it is laid
  const linkSides = (ei: number) => {
    const edge = graph.edges[ei]
    const curves = sharedCurves.get(ei)
    const fromSegments = edge && nodePositions[edge.from]
    const toSegments = edge && nodePositions[edge.to]
    const last = curves?.at(-1)
    return edge && curves?.[0] && last && fromSegments && toSegments
      ? {
          edge,
          curves,
          fromSegments,
          toSegments,
          fromAtStart: leavesStart(
            edge,
            fromSegments,
            curves[0],
            stranded,
            yToX,
          ),
          toAtStart: nearerStart({ x: last.x1, y: last.y1 }, toSegments, yToX),
        }
      : undefined
  }
  // A lifted walk crossing a run of folded sites draws its lane along the
  // run as the run is drawn, from where it leaves the drawn node before the
  // run to where it enters the one after, at its slot: the links it takes in
  // and out each draw half, meeting halfway along, and the links between
  // nodes of the run draw nothing. Each is found here once, by the walk's
  // steps: by lane, link and the node of the run at that link
  const laneRunOf = (nodeId: string) => {
    const site = collapse.siteOf.get(nodeId)
    return site
      ? collapse.runOf.get(site)
      : crossedAt(nodeId)
        ? collapse.through.get(nodeId)
        : undefined
  }
  const singleLane = liftedWalks.length === 1 && !threaded
  // the path a lane takes across a run: the straight line between the run
  // path's ends where every point of it lies within a quarter of the reach
  // the lanes' normals are smoothed over, half a band of threads, and so
  // nearer that line than a thread runs off its own node; a run bent
  // further is crossed as it is laid
  const lanePaths = new WeakMap<
    readonly Point[],
    { path: Point[]; along: number[] }
  >()
  const lanePathOf = (run: FoldRun) => {
    const traced = runPathOf(run)
    const known = traced && lanePaths.get(traced.path)
    const first = traced?.path[0]
    const last = traced?.path.at(-1)
    const straight =
      !known &&
      traced &&
      first &&
      last &&
      traced.path.length > 2 &&
      traced.path.every(
        p =>
          screenPx(p, nearestOn(first, last, p)) <=
          Math.max(SMALL_SITE_PX, (lines?.turn ?? 0) / 4 / worldPerScreenPx),
      )
        ? [first, last]
        : undefined
    const laned =
      known ??
      (straight
        ? { path: straight, along: arcLengths(straight, yToX) }
        : traced)
    if (traced && laned) {
      lanePaths.set(traced.path, laned)
    }
    return laned
  }
  // a run's path turns as the lanes beside it do: its normal at each point
  // is smoothed over the reach the lanes' own are (laneLines), so a lane
  // keeps the side and distance its thread has at the node it leaves however
  // a short run happens to be laid
  const runNormals = new WeakMap<readonly Point[], (Normal | undefined)[]>()
  const runNormalAt = (
    path: readonly Point[],
    along: readonly number[],
    s: number,
  ) => {
    let normals = runNormals.get(path)
    if (!normals) {
      normals = smoothedNormals(
        path.map(p => ({ x: p.x, y: p.y * yToX })),
        lines?.turn ?? 0,
      )
      runNormals.set(path, normals)
    }
    const i = Math.max(
      1,
      Math.min(
        path.length - 1,
        along.findIndex(at => at >= s),
      ),
    )
    const span = along[i]! - along[i - 1]!
    const t =
      span > 0 ? Math.max(0, Math.min(1, (s - along[i - 1]!) / span)) : 0
    const a = normals[i - 1]
    const b = normals[i]
    const nx = (a?.nx ?? 0) * (1 - t) + (b?.nx ?? 0) * t
    const ny = (a?.ny ?? 0) * (1 - t) + (b?.ny ?? 0) * t
    const length = Math.hypot(nx, ny)
    return a && b && length > 1e-6
      ? { nx: nx / length, ny: ny / length }
      : normalAlong(path, along, s, yToX)
  }
  // where a lane ending at a node, as `end` gives it, meets a run's path at
  // the point of it nearest `at`
  const meetingAt = (
    path: Point[],
    along: number[],
    at: Point,
    end: { normal: Normal; offset: number; shift: { dx: number; dy: number } },
  ): RunMeeting => {
    const s = nearestAlong(path, along, at, yToX)
    const n = runNormalAt(path, along, s)
    const by = singleLane ? 0 : end.offset * worldPerScreenPx
    const shift = threaded ? end.shift : NO_SHIFT
    return {
      s,
      across: by * (end.normal.nx * n.nx + end.normal.ny * n.ny),
      ahead: by * (end.normal.nx * n.ny - end.normal.ny * n.nx),
      dx: singleLane ? 0 : shift.dx,
      dy: singleLane ? 0 : shift.dy,
    }
  }
  // the link the walk takes from `a` to `b`, where the run holds `inside`:
  // a folded link, or one into a folded node, meets the run where the node
  // outside it attaches
  const meetingRun = (
    lane: number,
    a: RouteStep,
    b: RouteStep,
    inside: RouteStep,
    passage: RunPassage,
    outsideThread: number,
  ) => {
    const ei = linkIndexOf(graph).get(linkKey(a.id, a.strand, b.id, b.strand))
    const sides = ei === undefined ? undefined : linkSides(ei)
    const insideAtEnd = sides?.edge.to === inside.id
    const first = sides?.curves[0]
    const last = sides?.curves.at(-1)
    const outsideEnd =
      first && last
        ? insideAtEnd
          ? { x: first.x0, y: first.y0 }
          : { x: last.x1, y: last.y1 }
        : undefined
    const insideEnd =
      first && last
        ? insideAtEnd
          ? { x: last.x1, y: last.y1 }
          : { x: first.x0, y: first.y0 }
        : undefined
    const at =
      ei !== undefined &&
      (collapse.nodes.has(inside.id) || collapse.edges.has(ei))
        ? outsideEnd
        : insideEnd
    const end =
      sides &&
      (insideAtEnd
        ? laneEndOf(
            sides.edge.from,
            lines?.frames.get(sides.edge.from),
            sides.fromSegments,
            sides.fromAtStart,
            lane,
            outsideThread,
          )
        : laneEndOf(
            sides.edge.to,
            lines?.frames.get(sides.edge.to),
            sides.toSegments,
            sides.toAtStart,
            lane,
            outsideThread,
          ))
    return ei !== undefined && at && end
      ? { ei, meeting: meetingAt(passage.path, passage.along, at, end) }
      : undefined
  }
  const passageAt = new Map<
    string,
    { passage: RunPassage; side: 'into' | 'out' }
  >()
  const passageLinks = new Set<number>()
  const threadOfVisit = (lane: number, id: string, visit: number) =>
    Math.max(0, threads?.[lane]?.threadPasses.get(id)?.indexOf(visit - 1) ?? 0)
  liftedWalks.forEach((walk, lane) => {
    const visits = new Map<string, number>()
    for (const steps of collapse.sites.length > 0 ? walk.routeSteps : []) {
      const visitAt = steps.map(({ id }) => {
        const visit = (visits.get(id) ?? 0) + 1
        visits.set(id, visit)
        return visit
      })
      const threadOfStep = (k: number) => {
        const step = steps[k]
        return step ? threadOfVisit(lane, step.id, visitAt[k]!) : 0
      }
      let i = 0
      while (i < steps.length) {
        const run = laneRunOf(steps[i]!.id)
        const traced = run && lanePathOf(run)
        let j = i
        if (traced) {
          while (j + 1 < steps.length && laneRunOf(steps[j + 1]!.id) === run) {
            j++
          }
          const passage: RunPassage = { ...traced }
          const before = steps[i - 1]
          const after = steps[j + 1]
          const intoThread = threadOfStep(i - 1)
          const outThread = threadOfStep(j + 1)
          const into =
            before &&
            meetingRun(lane, before, steps[i]!, steps[i]!, passage, intoThread)
          const out =
            after &&
            meetingRun(lane, steps[j]!, after, steps[j]!, passage, outThread)
          passage.into = into?.meeting
          passage.out = out?.meeting
          if (into) {
            passageAt.set(passageKey(lane, into.ei, steps[i]!.id, intoThread), {
              passage,
              side: 'into',
            })
            passageLinks.add(into.ei)
          }
          if (out) {
            passageAt.set(passageKey(lane, out.ei, steps[j]!.id, outThread), {
              passage,
              side: 'out',
            })
            passageLinks.add(out.ei)
          }
        }
        i = j + 1
      }
    }
  })
  // the lane's points along a passage from `from` to `to` along its path,
  // at its slot there: the offset and shift each meeting gives, eased
  // between them along the path
  const passageLane = (passage: RunPassage, from: number, to: number) => {
    const { path, along, into, out } = passage
    const at = (s: number) => {
      const t =
        into && out && out.s !== into.s ? (s - into.s) / (out.s - into.s) : 0
      const a = into ?? out
      const b = out ?? into
      return a && b
        ? {
            across: a.across + (b.across - a.across) * t,
            ahead: a.ahead + (b.ahead - a.ahead) * t,
            dx: a.dx + (b.dx - a.dx) * t,
            dy: a.dy + (b.dy - a.dy) * t,
          }
        : { across: 0, ahead: 0, dx: 0, dy: 0 }
    }
    return stretchAlong(path, along, from, to).map(({ point, s }) => {
      const n = runNormalAt(path, along, s)
      const slot = at(s)
      return {
        x: point.x + n.nx * slot.across + n.ny * slot.ahead + slot.dx,
        y: point.y + (n.ny * slot.across - n.nx * slot.ahead) / yToX + slot.dy,
      }
    })
  }
  const passageMiddle = ({ into, out }: RunPassage) =>
    into && out ? (into.s + out.s) / 2 : ((into ?? out)?.s ?? 0)
  const visitPoints = new WeakMap<VisitFrame['shifts'], NodeSegment[]>()
  const lanePointsOf = (
    segments: NodeSegment[],
    frame: VisitFrame | undefined,
  ) => {
    if (!frame || !threaded) {
      return segments
    }
    let points = visitPoints.get(frame.shifts)
    if (!points) {
      const { shifts } = frame
      points = segments.map((p, i) => {
        const { dx, dy } = shifts[i] ?? NO_SHIFT
        return { ...p, x: p.x + dx, y: p.y + dy }
      })
      visitPoints.set(frame.shifts, points)
    }
    return points
  }

  const offsetLane = (
    nodeId: string,
    segments: NodeSegment[],
    laneWidth: number,
    lane: number,
    thread: number,
  ) => {
    const frame =
      lines?.frames.get(nodeId)?.[lane]?.[visitOf(lane, nodeId, thread)]
    const own = laneNormalsOf(nodeId, segments, frame)
    const ramped =
      frame?.ramp && segments.length > 1
        ? knotted(segments, own, frame.ramp, yToX)
        : undefined
    const line = ramped?.line ?? segments
    const normals = ramped?.normals ?? own
    const offsets =
      frame?.offsets?.map(o => o * thinned * worldPerScreenPx) ??
      (frame &&
        ramped?.along.map(s => slotAt(frame, s) * laneWidth * worldPerScreenPx))
    const offsetX = offsets
      ? (offsets[Math.floor(offsets.length / 2)] ?? 0)
      : threadOffsetAt(
          frame,
          0,
          laneWidth,
          laneOffset(nodeId, laneWidth, lane, thread),
        ) * worldPerScreenPx
    return {
      points: offsetPolyline(
        lanePointsOf(line, frame),
        normals,
        offsets ?? offsetX,
        yToX,
      ),
      normals,
      offsetX,
      ...(offsets && { offsets }),
    }
  }
  const nodeLaneStroke = (
    nodeId: string,
    segments: NodeSegment[],
    laneWidth: number,
    lane: number,
    thread: number,
    color: number,
  ): NodeStroke => ({
    ...(singleLane
      ? { points: segments }
      : offsetLane(nodeId, segments, laneWidth, lane, thread)),
    mark: 'lane',
    thickness: openSkipFeet.has(nodeId)
      ? openSkipHalfWidth(nodeId, lane)
      : laneHalfWidth(laneWidth, lane),
    color: threadColor(lane, nodeId, thread) ?? color,
    walk: lane,
    pass: thread,
    ...passMark(lane, nodeId, thread),
  })
  const laneStrokesOf = (
    nodeId: string,
    segments: NodeSegment[],
    width: number,
  ) => {
    const laneWidth = flatLanePx(nodeId, width)
    const strokes: LanedStroke[] = []
    liftedWalks.forEach((walk, lane) => {
      const color = walk.colors.get(nodeId)
      if (color !== undefined) {
        for (const thread of threads?.[lane]?.nodeThreads.get(nodeId) ??
          ONE_PASS) {
          strokes.push({
            lane,
            thread,
            stroke: nodeLaneStroke(
              nodeId,
              segments,
              laneWidth,
              lane,
              thread,
              color,
            ),
          })
        }
      }
    })
    return strokes
  }
  // a lane over a reference node in the flat pieces its walk's colours take
  // along the reference, cut the way the node is drawn along it
  const lanePieces = (stroke: NodeStroke, lane: number, nodeId: string) => {
    const node = nodeById.get(nodeId)
    const pieces = liftedWalks[lane]?.rampColors.get(nodeId)
    const along = !node || laidAlongReference(node)
    const { normals: _normals, offsets: _offsets, ...plain } = stroke
    return pieces
      ? pieces.map(({ from, to, color }) => ({
          ...plain,
          points: along
            ? polylineSlice(stroke.points, from, to)
            : polylineSlice(stroke.points, 1 - to, 1 - from),
          color,
          piece: { from, to },
        }))
      : [stroke]
  }
  // where each walk's line runs either side of a step: through the lanes of
  // the steps before and after it, each way until it has run `px` or meets a
  // step drawn without one
  const walkAround = (lanedOf: (nodeId: string) => LanedStroke[]) => {
    const stepAt = new Map<string, { piece: RiddenStep[]; at: number }>()
    liftedWalks.forEach((walk, lane) => {
      const visits = new Map<string, number>()
      for (const route of walk.route) {
        const piece = route.map(id => {
          const visit = visits.get(id) ?? 0
          visits.set(id, visit + 1)
          return {
            id,
            visit,
            back: againstLine(id, walk.backwards.get(id)?.[visit]),
          }
        })
        piece.forEach(({ id, visit }, at) => {
          const key = ridingKey(lane, id, visit)
          if (!stepAt.has(key)) {
            stepAt.set(key, { piece, at })
          }
        })
      }
    })
    const strokeOf = (lane: number, { id, visit }: RiddenStep) =>
      lanedOf(id).find(
        s =>
          s.lane === lane &&
          (!threaded || visitOf(lane, id, s.thread) === visit),
      )?.stroke
    return (lane: number, nodeId: string, visit: number, px: number) => {
      const step = stepAt.get(ridingKey(lane, nodeId, visit))
      // the points `way` of the step, nearest first
      const run = (way: 1 | -1) => {
        const laneAt = (k: number) => {
          const next = step?.piece[k]
          const stroke = next && strokeOf(lane, next)
          return stroke && { points: stroke.points, back: next.back }
        }
        const points: NodeSegment[] = []
        let reach = 0
        let k = (step?.at ?? Infinity) + way
        let next = laneAt(k)
        while (next && reach < px) {
          const { points: own, back } = next
          const n = own.length
          const reversed = way > 0 ? back : !back
          for (let i = 0; i < n; i++) {
            const p = own[reversed ? n - 1 - i : i]!
            const before = points.at(-1)
            reach += before
              ? Math.hypot(
                  (p.x - before.x) * scale,
                  (p.y - before.y) * scale * yToX,
                )
              : 0
            points.push(p)
          }
          k += way
          next = laneAt(k)
        }
        return points
      }
      return { behind: run(-1).toReversed(), ahead: run(1) }
    }
  }
  // the reference position a reference node ends at
  const endOf = (id: string) => {
    const node = nodeById.get(id)
    return node && isBackbone(node)
      ? node.stable.start + node.length
      : undefined
  }
  // each lit walk's runs of reference nodes it reads the other way, as its
  // lane's pieces over them; a run with a node that draws no lane, or that the
  // walk visits again (a stretch it doubles back over, no inversion), is left
  // out
  const opposedRuns = (lanedOf: (nodeId: string) => LanedStroke[]) =>
    liftedWalks.flatMap((walk, lane) => {
      if (walk.encoding.field === 'pass') {
        return []
      }
      const visits = new Map<string, number>()
      const pieces = walk.routeSteps.map(piece =>
        piece.map(({ id, strand }) => {
          const visit = visits.get(id) ?? 0
          visits.set(id, visit + 1)
          const node = nodeById.get(id)
          const onReference = node !== undefined && isBackbone(node)
          return {
            id,
            visit,
            onReference,
            start: onReference ? node.stable.start : undefined,
            back: onReference && strand !== (node.stable.strand ?? '+'),
          }
        }),
      )
      return stepRuns(pieces).flatMap(({ piece, from, to }) => {
        const steps = pieces[piece]!.slice(from, to + 1)
        const laned = steps.flatMap(({ id }) =>
          lanedOf(id).filter(s => s.lane === lane),
        )
        // read backwards, each node ends where the one before it starts: a
        // skip between two is a deletion the step would draw over
        const whole = steps.every(
          ({ id }, i) =>
            visits.get(id) === 1 &&
            (i === 0 || endOf(id) === steps[i - 1]!.start),
        )
        const before = pieces[piece]![from - 1]
        const after = pieces[piece]![to + 1]
        return whole && laned.length === steps.length
          ? [
              {
                lane,
                steps,
                strokes: laned.map(({ stroke }) => stroke),
                // the links to the reference either side, which run the
                // length of the step and which its feet stand for. Where
                // the walk skips reference at the run's edge, its thread is
                // absent there. A link to a node off the reference, an
                // insertion at the edge, is drawn
                // the walk starts at the run, or ends at it
                open: {
                  first: before === undefined,
                  last: after === undefined,
                },
                turns: [
                  ...(before?.onReference &&
                  endOf(before.id)! <= steps.at(-1)!.start!
                    ? [[before, steps[0]!] as const]
                    : []),
                  ...(after?.onReference && after.start! >= endOf(steps[0]!.id)!
                    ? [[steps.at(-1)!, after] as const]
                    : []),
                ],
              },
            ]
          : []
      })
    })
  const stepKey = (lane: number, id: string, visit: number) =>
    ridingKey(lane, id, threaded ? visit : 0)
  const toPx = ({ x, y }: Point) => ({ x: x * scale, y: y * scale * yToX })
  const toWorld = ({ x, y }: Point) => ({
    x: x / scale,
    y: y / (scale * yToX),
  })
  // threads.reversed 'step' (inversionSteps.ts): each lit walk's run of the
  // reference read the other way lifted off the band, its strokes there
  // replaced by the step's, and the few heads that say which way each lit
  // thread runs
  const stepsOf = (lanedOf: (nodeId: string) => LanedStroke[]) => {
    const strokes = new Map<string, NodeStroke[]>()
    const stepOf = new Map<string, Step>()
    const turns = new Set<string>()
    const runs =
      stepping && straightLayout(spec, graph) ? opposedRuns(lanedOf) : []
    if (runs.length === 0) {
      return { strokes, stepOf, turns, heads: [] }
    }
    const inks = new Map<number, number>()
    const pieces = Object.keys(nodePositions).flatMap(id =>
      lanedOf(id).map(({ stroke, lane, thread }): LanePiece => {
        inks.set(lane, stroke.color)
        return {
          lane,
          id,
          points: stroke.points.map(toPx),
          halfWidth: stroke.thickness,
          back: againstLine(
            id,
            liftedWalks[lane]?.backwards.get(id)?.[visitOf(lane, id, thread)],
          ),
        }
      }),
    )
    // the nodes drawn, as lines a step keeps clear of
    const nodeLines = new Map<string, Line>()
    for (const [id, segments] of Object.entries(nodePositions)) {
      const node = nodeById.get(id)
      if (node && !collapse.nodes.has(id)) {
        nodeLines.set(id, {
          points: segments.map(toPx),
          halfWidth: widthOf(node) / 2,
        })
      }
    }
    // a lifted turn's lane is no link in a step's way: the step stands where
    // it does, over the same stretch
    const links = [...sharedCurves].flatMap(([ei, curves]) =>
      hiddenEdges?.has(ei) ||
      collapse.edges.has(ei) ||
      sharedCurves.turnArcs.has(ei)
        ? []
        : [
            {
              points: curves.flatMap(curve =>
                Array.from({ length: ARC_SAMPLES + 1 }, (_, k) =>
                  toPx(curvePointAt(curve, k / ARC_SAMPLES)),
                ),
              ),
              halfWidth: 1,
            },
          ],
    )
    const steps: Step[] = []
    const piecesNear = nearby(pieces)
    const unlitNear = nearby([...nodeLines.values(), ...links])
    // the shortest run first, so that a run nested in a longer one's stretch
    // steps under the longer one's step as brackets nest, and neither's sides
    // cross the other
    const endsOf = (run: (typeof runs)[number]) =>
      run.strokes.flatMap(({ points }) =>
        [points[0]!, points.at(-1)!].map(toPx),
      )
    // Runs over one stretch, their spans within a few px, go the lower on the
    // screen first: a step stands up the screen and the next beside it
    // further up, so the threads keep the order they lie in along the band
    const shortestFirst = runs
      .map(run => ({ run, ends: endsOf(run) }))
      .toSorted((a, b) => {
        const by = spanOf(a.ends) - spanOf(b.ends)
        return Math.abs(by) <= SAME_STRETCH_PX
          ? lowestY(b.ends) - lowestY(a.ends)
          : by
      })
    for (const { run, ends } of shortestFirst) {
      const { lane } = run
      const own = new Set(run.steps.map(({ id }) => id))
      if (!longEnough(ends)) {
        continue
      }
      const local = piecesNear(ends)
      const onRun = local.filter(p => own.has(p.id))
      const others = local.filter(p => p.lane !== lane)
      const unlit = unlitNear(ends)
      const placed = nearby(
        steps.map(({ top, halfWidth }) => ({ points: top, halfWidth })),
      )(ends)
      const over = run.steps.map(({ id }) => ({
        ...onRun.find(p => p.id === id && p.lane === lane)!,
        centre: nodeLines.get(id)?.points,
      }))
      const band = [
        ...onRun,
        ...[...own].flatMap(id => nodeLines.get(id) ?? []),
      ]
      // past two threads, one stepped above and one below, beyond them
      const beside = stepOverSameStretch(steps, ends)
      const step = beside
        ? stepOver(over, others, unlit, band, beside, run.open)
        : (stepOver(
            over,
            [...others, ...placed],
            unlit,
            band,
            undefined,
            run.open,
          ) ??
          stepOver(
            over,
            others,
            unlit,
            [...band, ...placed],
            undefined,
            run.open,
          ))
      if (!step) {
        continue
      }
      steps.push(step)
      step.nodes.forEach(({ id, points }, k) => {
        const {
          normals: _n,
          offsets: _o,
          offsetX: _x,
          ...plain
        } = run.strokes[k]!
        pushTo(strokes, id, {
          ...plain,
          points: points.map(toWorld),
          stepped: true,
        })
        stepOf.set(stepKey(lane, id, 0), step)
      })
      for (const [from, to] of run.turns) {
        const a = stepKey(lane, from.id, from.visit)
        const b = stepKey(lane, to.id, to.visit)
        turns.add(`${a}\n${b}`)
        turns.add(`${b}\n${a}`)
      }
    }
    const length = STEP_HEAD_PX * LANE_HEAD_LENGTH
    const heads = stepHeads(
      steps,
      pieces.filter(p => !stepOf.has(stepKey(p.lane, p.id, 0))),
    ).map(({ lane, x, y, angle, onStep }): Arrowhead => ({
      ...toWorld({
        x: x + (Math.cos(angle) * length) / 2,
        y: y + (Math.sin(angle) * length) / 2,
      }),
      angle,
      length,
      halfWidth: STEP_HEAD_PX / 2,
      color: mixAbgr(inks.get(lane)!, packAbgr(0, 0, 0, 255), 0.8),
      walk: lane,
      step: true,
      ...(onStep ? {} : { halo: true }),
    }))
    return { strokes, stepOf, turns, heads }
  }
  const headsMayShow = (nodeId: string) => {
    const reading = !readAgainst.has(nodeId)
    return liftedWalks.some(
      walk =>
        walk.encoding.field === 'pass' ||
        !!walk.backwards.get(nodeId)?.includes(reading),
    )
  }
  const lanedAt = (node: GraphNode, nodeId: string, segments: NodeSegment[]) =>
    segments.length >= 2 &&
    !node.placeholder &&
    !!highlight?.nodeIds.has(nodeId) &&
    !nodePathSlots.get(nodeId)?.length
  const walkWide = highlight?.walks.length
    ? walkWideCache(
        highlight,
        [
          nodePositions,
          version,
          axis.scaleX,
          axis.scaleY,
          graph,
          nodeById,
          spec,
          drawPaths,
          collapse,
          stepping ? sharedCurves : undefined,
          stepping ? hiddenEdges : undefined,
        ],
        () => {
          const place = laneHeadPlacer(scale, yToX)
          const heads: Arrowhead[] = []
          const strokes = new Map<string, NodeStroke[]>()
          const lanedByNode = new Map<string, LanedStroke[]>()
          const lanedOf = (nodeId: string) => {
            let held = lanedByNode.get(nodeId)
            if (!held) {
              const node = nodeById.get(nodeId)
              const segments = nodePositions[nodeId]
              held =
                node &&
                segments &&
                !collapse.nodes.has(nodeId) &&
                !crossedAt(nodeId) &&
                lanedAt(node, nodeId, segments)
                  ? laneStrokesOf(nodeId, segments, widthOf(node))
                  : []
              lanedByNode.set(nodeId, held)
            }
            return held
          }
          const around = walkAround(lanedOf)
          const stepped = stepsOf(lanedOf)
          for (const nodeId of Object.keys(nodePositions)) {
            // a lane under a step is drawn by the step
            const lifted = stepped.strokes.get(nodeId) ?? []
            const laned = (
              headsMayShow(nodeId) || lifted.length ? lanedOf(nodeId) : []
            ).filter(
              ({ lane, thread }) =>
                !stepped.stepOf.has(
                  stepKey(lane, nodeId, visitOf(lane, nodeId, thread)),
                ),
            )
            if (laned.length || lifted.length) {
              strokes.set(nodeId, [
                ...laned.flatMap(({ stroke, lane }) =>
                  lanePieces(stroke, lane, nodeId),
                ),
                ...lifted,
              ])
            }
            for (const { stroke, lane, thread } of laned) {
              for (const head of headsOn(
                place,
                around,
                stroke,
                lane,
                thread,
                nodeId,
              )) {
                heads.push(head)
              }
            }
          }
          return {
            heads: [...heads, ...stepped.heads],
            strokes,
            stepOf: stepped.stepOf,
            turns: stepped.turns,
          }
        },
      )
    : undefined

  // An arrowhead at every joint of a few hundred short nodes is a serration
  // along the whole drawing, so heads wait for a zoom where a node is longer
  // than its head. Under a lift no link draws one: the lanes take the link's
  // stroke, and a head left on them points along a line that is not there.
  const lifting = !!highlight?.walks.length
  const zoomedForHeads = scale > (linearLayout ? 1 : MIN_ARROW_SCALE)
  // Where the graph has a reference a link's way is its reference's, left to
  // right, so a head is drawn only on a link that goes otherwise, and at any
  // zoom, unless `links.arrows.every` asks for one on each link with room
  const headsShown = !lifting && spec.links?.arrows?.show !== false
  const againstLinks = headsShown
    ? linksAgainstReference(graph, nodeById)
    : undefined
  const everyHead =
    zoomedForHeads && (!againstLinks || spec.links?.arrows?.every === true)
  const takesHead = (ei: number) =>
    headsShown && (everyHead || againstLinks?.has(ei) === true)

  // a link between two reference nodes that reads one of them as the
  // reference does and the other against it: a strand turn, whose only mark
  // is the link
  const turnsAgainstReference = ({
    from,
    to,
    fromStrand,
    toStrand,
  }: GraphEdge) => {
    const a = nodeById.get(from)
    const b = nodeById.get(to)
    return (
      !!a &&
      !!b &&
      isBackbone(a) &&
      isBackbone(b) &&
      !a.placeholder &&
      !b.placeholder &&
      readsAsReference(a, fromStrand) !== readsAsReference(b, toStrand)
    )
  }

  const straightReference = straightLayout(spec, graph)
  const laidLinks: number[] = []
  for (let ei = 0; ei < graph.edges.length; ei++) {
    const { from, to } = graph.edges[ei]!
    if (
      nodePositions[from]?.length &&
      nodePositions[to]?.length &&
      sharedCurves.has(ei) &&
      !hiddenEdges?.has(ei)
    ) {
      laidLinks.push(ei)
    }
  }
  // the heads each lifted turn's lane has drawn, by lane: where they start among
  // the arrows, and the half width and ink of the link they are drawn for
  const headedLanes = new Map<
    number,
    { start: number; edgeHalfWidth: number; color: number; faded: boolean }
  >()
  // the stretches whose rail is drawn: one of its links is laid, and drawn on
  // the lane, not left out with a collapsed site, as an allele's skip or plain
  const laidSet = new Set(laidLinks)
  const railStretches = sharedCurves.turnStretches.filter(({ links }) =>
    links.some(
      ei =>
        laidSet.has(ei) &&
        !collapse.edges.has(ei) &&
        !collapse.skipAlleles.has(ei) &&
        !archlessLinks.has(ei),
    ),
  )
  // a link between two nodes of a stretch a rail lies over, along the band:
  // its head would point along the reference right under the rail's, which
  // point against it
  const underRail = (ei: number, { from, to }: GraphEdge) =>
    !sharedCurves.arcs.has(ei) &&
    !sharedCurves.turnArcs.has(ei) &&
    railStretches.some(stretch =>
      [from, to].every(id => {
        const node = nodeById.get(id)
        return (
          node !== undefined &&
          isBackbone(node) &&
          node.stable.refName === stretch.refName &&
          node.stable.start < stretch.hi &&
          node.stable.start + node.length > stretch.lo
        )
      }),
    )
  // a turning link that names no stretch, and lies along the band all the same:
  // under the nodes and with no head, where over them it drew a line the key
  // names not, or read as a way forward through what it passes over
  const flatTurn = (ei: number, edge: GraphEdge, curves: BezierCurve[]) =>
    turnsAgainstReference(edge) &&
    !collapse.skipAlleles.has(ei) &&
    (archlessLinks.has(ei) ||
      (!sharedCurves.turnArcs.has(ei) && !sharedCurves.arcs.has(ei))) &&
    ((isPicked(graph) && !walked) ||
      (straightReference && !!stranded && spanPx(curves, axis) >= TURN_MIN_PX))
  const readBack = (ei: number, edge: GraphEdge) =>
    againstLinks?.get(ei) ?? readsLinkBack(edge)
  // whether a link drawn along `curves` off a turn's lane carries a head of its
  // own where there is room for one
  const carriesHead = (ei: number, edge: GraphEdge, curves: BezierCurve[]) =>
    takesHead(ei) &&
    !collapse.edges.has(ei) &&
    !collapse.bridges.has(ei) &&
    !collapse.skipAlleles.has(ei) &&
    !archlessLinks.has(ei) &&
    !sharedCurves.turnArcs.has(ei) &&
    // a rail beside the link has heads of its own
    (zoomedForHeads || !sharedCurves.turnBeside.has(ei)) &&
    (!sharedCurves.arcs.has(ei) || longSkip(spanPx(curves, axis))) &&
    !underRail(ei, edge) &&
    !flatTurn(ei, edge, curves) &&
    // a head where one rises off the reference would read as an arrival;
    // one that comes back on it in view keeps its own there
    !openSkipLinks.has(readBack(ei, edge) ? edge.from : edge.to)
  const headsDropped = laidLinks.some(takesHead)
    ? droppedHeadsCache(
        sharedCurves,
        [
          graph,
          nodeById,
          nodePositions,
          version,
          axis.scaleX,
          axis.scaleY,
          stranded,
          deletions,
          hiddenEdges,
          collapse,
          spec,
          drawPaths,
        ],
        () => {
          const dropped = new Set<number>()
          const runs = directedRuns(
            graph.edges,
            laidLinks.filter(ei => !collapse.edges.has(ei)),
            ei =>
              takesHead(ei) &&
              !sharedCurves.arcs.has(ei) &&
              !deletions?.has(ei) &&
              !turnsAgainstReference(graph.edges[ei]!),
          )
          for (const run of runs) {
            const along: number[] = []
            const drawable: boolean[] = []
            let total = 0
            run.forEach((ei, i) => {
              const edge = graph.edges[ei]!
              const toNode = nodeById.get(edge.to)
              const curves = meetingDrawnNodes(
                sharedCurves.get(ei)!,
                edge.from,
                edge.to,
              )
              const numPaths = edge.pathIds?.length ?? 0
              total += curvesPx(curves, axis.scaleX, axis.scaleY)
              along.push(total)
              drawable.push(
                !collapse.bridges.has(ei) &&
                  arrowheadFor({
                    curves,
                    edgeHalfWidth:
                      (drawPaths && numPaths > 0
                        ? connectorThickness
                        : paint.linkWidth(edge, ei)) / 2,
                    nodeHalfWidth:
                      (toNode ? widthOf(toNode) : contigThickness) / 2,
                    scale,
                    yToX,
                    color: EDGE_DEFAULT_COLOR,
                    fromSegments: nodePositions[edge.from]!,
                    toSegments: nodePositions[edge.to]!,
                    shrinks: againstLinks?.has(ei),
                  }) !== undefined,
              )
              if (i < run.length - 1) {
                total += polylinePx(
                  nodePositions[edge.to]!,
                  axis.scaleX,
                  axis.scaleY,
                )
              }
            })
            const kept = spreadHeads(
              along,
              drawable,
              total,
              LINK_HEAD_SPACING_PX,
            )
            run.forEach((ei, i) => {
              if (!kept.has(i)) {
                dropped.add(ei)
              }
            })
          }
          if (againstLinks && !everyHead) {
            // links of a tangle go back side by side: of heads that would
            // cover one another at this zoom one is drawn
            const clear = clearPoints(AGAINST_HEAD_CLEAR_PX)
            for (const ei of laidLinks) {
              const edge = graph.edges[ei]!
              const curves = sharedCurves.get(ei)!
              if (!dropped.has(ei) && carriesHead(ei, edge, curves)) {
                const first = curves[0]!
                const last = curves.at(-1)!
                const back = readBack(ei, edge)
                const x = back ? first.x0 : last.x1
                const y = back ? first.y0 : last.y1
                if (!clear(x * axis.scaleX, y * axis.scaleY)) {
                  dropped.add(ei)
                }
              }
            }
          }
          return dropped
        },
      )
    : NO_HEADS_DROPPED
  const bridgeStrokes = new Set<number>()
  const shortSkipStrokes = new Set<number>()
  let pathRibbons = false
  const inView = (curves: BezierCurve[]) =>
    !viewportBounds || isBezierInBounds(curves, viewportBounds)
  for (const ei of laidLinks) {
    const edge = graph.edges[ei]!
    const fromSegments = nodePositions[edge.from]!
    const toSegments = nodePositions[edge.to]!
    const skipAllele = collapse.skipAlleles.get(ei)
    const alleleSkip =
      skipAllele?.edges[0] === ei
        ? skipAlleleCurves(skipAllele, graph, sharedCurves)
        : undefined
    if (skipAllele && !alleleSkip) {
      continue
    }
    const plainLink = !alleleSkip && archlessLinks.has(ei)
    // drawn along the lane a straight layout lifts a turn into, which a link
    // drawn plain or as an allele's skip is not
    const onTurnLane =
      !alleleSkip && !plainLink && sharedCurves.turnArcs.has(ei)
    const baseCurves =
      alleleSkip ??
      (plainLink
        ? edgeCurvesOf(
            nodePositions,
            edge,
            axis,
            undefined,
            undefined,
            stranded ?? false,
          )
        : undefined) ??
      sharedCurves.get(ei)!

    const numPaths = edge.pathIds?.length ?? 0
    const onWalk = highlight?.edgeIndexes.has(ei) ?? false
    // One stroke per path crossing the edge, fanned off it: the shared curve
    // slid sideways, which is also what the hit index tests against. Rebuilding
    // the curve at each offset was 40% of a striped build and differed from a
    // translation only in a deletion's bow, by the offset's few px.
    const ribbons = drawPaths && numPaths > 0
    pathRibbons ||= ribbons
    // A lifted walk's link carries on its lane from the node it leaves, so a
    // lane runs unbroken through the joints rather than beside a grey link
    const laneWalks =
      highlight?.walks.length && onWalk && !ribbons
        ? highlight.walks
        : undefined
    const collapsed = collapse.edges.has(ei)
    // the rail of a turn through a piece, which the link draws beside itself
    const rail = collapsed ? undefined : sharedCurves.turnBeside.get(ei)
    if (
      !laneWalks &&
      (collapsed ||
        (!ribbons && !inView(baseCurves) && !(rail && inView(rail))))
    ) {
      continue
    }
    const fromSite = laneSiteOf(edge.from)
    const toSite = laneSiteOf(edge.to)
    const across = collapsed || !!fromSite || !!toSite
    const bridge = collapse.bridges.get(ei)
    if (laneWalks && fromSite && toSite && !collapsed) {
      laneOnly.edges.add(ei)
    }
    if (
      laneWalks &&
      // a lane along a run of folded sites is drawn off its link's own course,
      // and is held to the window by its own
      ((!passageLinks.has(ei) && !lanesMayShow(baseCurves, edge.from)) ||
        (fromSite && toSite && !passageLinks.has(ei)))
    ) {
      continue
    }

    const isDeletion = !!alleleSkip || (!plainLink && sharedCurves.arcs.has(ei))
    // Every skip is a row of dots, where a link is a line. With walks each
    // arced one is an arch in link ink; without, one long on screen is in the
    // near-black deletion ink at the deletion width
    const arcPx = isDeletion ? spanPx(baseCurves, axis) : 0
    const headed = longSkip(arcPx)
    const wide = !walked && headed
    const arched = walked && isDeletion
    // a ribbon per walk already shows how many take the link, so only the
    // link drawn alone widens by its walks
    const ribbonThickness = connectorThickness / 2
    const edgeThickness =
      (wide || arched
        ? paint.deletionWidth(edge, ei)
        : paint.linkWidth(edge, ei)) / 2
    const skips = isDeletion || (!plainLink && !!deletions?.has(ei))

    // An arrowhead states which way a LINK is read, which is a property of the
    // edge and not of each path crossing it. Drawn per ribbon it says one thing
    // once per haplotype: five stacked heads at a joint, in five colours, for a
    // single fact about a single link. That is the "coloured confetti at each
    // joint" that made `drawPaths` unusable on a force layout, and it reached
    // the anchored layouts too the moment their abutting edges started drawing
    // again. Measured on `ecoli_pggb_subgraph.gfa`: 72 arrowheads plain, 155
    // with ribbons, over 72 links.
    //
    // So one head per edge, in the edge's own colour rather than a ribbon's,
    // since choosing a ribbon's would privilege one haplotype for a fact that
    // belongs to none of them. `undefined` means this call draws no head.
    const deletionInk = skips && !walked
    const edgeFaded = !!highlight && !onWalk
    const plainEdgeColor = deletionInk
      ? EDGE_DELETION_COLOR
      : paint.linkInk(
          edge,
          ei,
          onTurnLane || openSkipFeet.has(edge.from) || openSkipFeet.has(edge.to)
            ? changeInk(walked)
            : EDGE_DEFAULT_COLOR,
        )
    const edgeColor =
      edgeFaded && !deletionInk && !lined ? LIFT_BACKDROP_COLOR : plainEdgeColor
    const fadedMark = edgeFaded ? { faded: true as const } : {}
    const toNode = nodeById.get(edge.to)
    const skipMark = skips
      ? {
          skip: true,
          span: arcPx,
          ...(arched ? { arch: true } : {}),
          ...(edge.swapped
            ? { swapped: edge.swapped.shared ? 'some' : 'all' }
            : {}),
          // on a picked cut, under the nodes: a kept skip's
          // open arch stands over the reference from feet that lie along it,
          // where drawn over the band they drew a black stretch each side
          ...(isPicked(graph) && !walked ? { under: true as const } : {}),
        }
      : {}
    const flat = flatTurn(ei, edge, baseCurves)
    const turnMark = turnsAgainstReference(edge)
      ? {
          turn: true,
          ...(onTurnLane ? { turnArc: true as const } : {}),
          ...(flat ? { under: true as const } : {}),
          ...(onTurnLane && sharedCurves.turnShared.has(ei)
            ? { turnShared: true as const }
            : {}),
        }
      : {}
    const stroke = (
      curves: BezierCurve[],
      mark: LinkMark,
      thickness: number,
      color: number,
      faded = edgeFaded,
      path?: number,
    ) => {
      const marks = { ...skipMark, ...turnMark, ...(faded && { faded }) }
      const dotted =
        (mark === 'deletion' && isDeletion) ||
        openSkipFeet.has(edge.from) ||
        openSkipFeet.has(edge.to)
      edgeCurves.push({
        curves,
        mark,
        thickness: dotted ? paint.skipDotPx(2 * thickness) / 2 : thickness,
        color,
        ...(path !== undefined && { path }),
        ...marks,
        ...(dotted && { dotted }),
      })
    }
    // the arch a turn's link goes on by where it also skips reference at its
    // stretch's edge: a stroke of its own, since it and the rail do not join
    const turnSkipArches = (color: number, faded: boolean) => {
      const curves = sharedCurves.turnSkips.get(ei)
      if (curves) {
        edgeCurves.push({
          curves,
          mark: 'link',
          thickness: paint.skipDotPx(2 * edgeThickness) / 2,
          color,
          turn: true,
          turnSkip: true,
          dotted: true,
          ...(faded && { faded }),
        })
      }
    }
    const railBeside = (color: number, faded: boolean) => {
      if (rail) {
        edgeCurves.push({
          curves: rail,
          mark: 'link',
          thickness: edgeThickness,
          color,
          turn: true,
          turnArc: true,
          ...(sharedCurves.turnShared.has(ei) && { turnShared: true }),
          ...(faded && { faded }),
        })
        laneHeads(color)
      }
    }
    // A lifted walk's lane stays solid along a skip. It is one haplotype's line
    // from end to end, followed by its colour, and dotted over the skip it would
    // look to stop at one foot and start anew at the other. The lane is what the
    // key names there; the skip itself is still dotted for the walks not lifted
    const laneStroke = (
      curves: BezierCurve[],
      thickness: number,
      color: number,
      walk: number,
      pass: number,
      mark: { visit?: number; walkPass?: number },
      startNormal: Normal,
      offsetX: number,
      endNormal: Normal,
      endOffsetX: number,
    ) => {
      edgeCurves.push({
        curves,
        mark: 'lane',
        thickness,
        color,
        walk,
        pass,
        ...mark,
        normal: startNormal,
        offsetX,
        endNormal,
        endOffsetX,
        // one too short to arch is drawn as any link of the lane: over the
        // nodes, it cut through the foot of another walk's arch
        ...(skips && arcPx === 0 ? {} : skipMark),
        ...(turnsAgainstReference(edge) ? { turn: true as const } : {}),
        // where the reference is level the arch rises steeply from its foot, so
        // over the other lanes it covers little of them, and under them it
        // seemed to land on the outermost, which is another walk's
        ...(arched && !level ? { under: true as const } : {}),
      })
    }
    // a link is spelled as its two nodes' ids read it, so a reference that
    // reads both the other way takes it from its other end
    const back = readBack(ei, edge)
    const taken = back
      ? {
          into: edge.from,
          node: nodeById.get(edge.from),
          from: toSegments,
          to: fromSegments,
        }
      : { into: edge.to, node: toNode, from: fromSegments, to: toSegments }
    // A lifted turn's lane carries its stretch's heads, which point the way the
    // stretch is read, and no head of the link's own. Whichever of the lane's
    // links is drawn first draws them. A wider one draws them again at its own
    // size, since its stroke would hide them, and they fade only where every
    // link drawn on the lane does.
    const laneHeads = (color: number) => {
      const turn = sharedCurves.turnHeads.get(ei)
      if (!turn || lifting) {
        return
      }
      const held = headedLanes.get(turn.lane)
      const unfades = held?.faded && !edgeFaded
      if (held && !unfades && edgeThickness <= held.edgeHalfWidth) {
        return
      }
      const lane = {
        start: held?.start ?? arrows.length,
        edgeHalfWidth: Math.max(edgeThickness, held?.edgeHalfWidth ?? 0),
        color: held && !unfades ? held.color : color,
        faded: edgeFaded && (held?.faded ?? true),
      }
      headedLanes.set(turn.lane, lane)
      // at any zoom, since a rail has a head each TURN_HEAD_SPACING_PX of it
      // however short the nodes under it, and without one is a dash
      const heads = turnLaneHeads({ top: turn.top, scale, yToX, ...lane })
      for (const [k, head] of heads.entries()) {
        arrows[lane.start + k] = {
          ...head,
          ...(lane.faded && { faded: true as const }),
        }
      }
    }
    const arrowOn = (curves: BezierCurve[]) => {
      if (onTurnLane) {
        laneHeads(edgeColor)
        return
      }
      const head =
        carriesHead(ei, edge, baseCurves) && !headsDropped.has(ei)
          ? arrowheadFor({
              curves: back ? reversedCurves(curves) : curves,
              edgeHalfWidth:
                isDeletion || ribbons ? connectorThickness / 2 : edgeThickness,
              nodeHalfWidth:
                (taken.node ? widthOf(taken.node) : contigThickness) / 2,
              scale,
              yToX,
              color: edgeColor,
              fromSegments: taken.from,
              toSegments: taken.to,
              shrinks: againstLinks?.has(ei),
            })
          : undefined
      if (head) {
        arrows.push({
          ...head,
          ...fadedMark,
          ...(againstLinks?.has(ei) && { against: true }),
        })
      }
    }

    const edgeCurveStart = edgeCurves.length
    const arrowStart = arrows.length

    // the link as it is drawn without a lift, under its walks' lines
    const plainUnder = () => {
      const fromNode = nodeById.get(edge.from)
      if (bridge && fromNode) {
        bridgeStrokes.add(edgeCurves.length)
        stroke(
          curvesAlongRun(bridge.run, baseCurves),
          'run',
          runWidth(bridge.run, fromNode) / 2,
          edgeFaded && !lined ? LIFT_BACKDROP_COLOR : nodeInk(fromNode),
        )
      } else if (onTurnLane) {
        // a turn's rail lies clear of the nodes, and meets none
        // as wide as any link its walks make it, which the key's widths read
        stroke(baseCurves, 'link', edgeThickness, edgeColor)
        turnSkipArches(edgeColor, edgeFaded)
        arrowOn(baseCurves)
      } else {
        const drawn = meetingDrawnNodes(
          baseCurves,
          alleleSkip && skipAllele ? skipAllele.from : edge.from,
          alleleSkip && skipAllele ? skipAllele.to : edge.to,
        )
        stroke(drawn, skips ? 'deletion' : 'link', edgeThickness, edgeColor)
        arrowOn(drawn)
        railBeside(
          edgeFaded && !lined ? LIFT_BACKDROP_COLOR : changeInk(walked),
          edgeFaded,
        )
      }
    }
    if (laneWalks && lined && !collapsed && inView(baseCurves)) {
      plainUnder()
    }

    if (laneWalks) {
      // a folded skip runs along the reference among the other lanes, as wide
      // as they are
      const openSkip = [edge.from, edge.to].find(id => openSkipFeet.has(id))
      const linkHalfWidth = (lane: number) => {
        const laneWidth = laneWidthOf(fromSite ? edge.to : edge.from)
        return openSkip !== undefined
          ? openSkipHalfWidth(openSkip, lane)
          : skips && !collapsed
            ? skipHalfWidth(laneWidth, lane)
            : laneHalfWidth(laneWidth, lane)
      }
      // A lit thread does not ride the lane: it reads the stretch along the
      // band, and drawn on the lane too it would show the stretch twice
      const threadBase = onTurnLane
        ? (edgeCurvesOf(
            nodePositions,
            edge,
            axis,
            undefined,
            undefined,
            stranded ?? false,
          ) ?? baseCurves)
        : baseCurves
      let stepped = false
      const { fromAtStart, toAtStart } = linkSides(ei)!
      const last = threadBase.at(-1)!
      const fromFrames = lines?.frames.get(edge.from)
      const toFrames = lines?.frames.get(edge.to)
      const laneCurves = across
        ? straightened(threadBase, fromSite, toSite)
        : threadBase
      for (let lane = 0; lane < laneWalks.length; lane++) {
        const walk = laneWalks[lane]!
        if (!walk.edgeIndexes.has(ei)) {
          continue
        }
        for (const [pass, toPass] of threadPairs(lane, edge)) {
          // a link between two nodes of one step, or turning the thread off
          // the band or back, is drawn by the step
          const a = stepKey(lane, edge.from, visitOf(lane, edge.from, pass))
          const b = stepKey(lane, edge.to, visitOf(lane, edge.to, toPass))
          const step = walkWide?.stepOf.get(a)
          if (
            (step && step === walkWide?.stepOf.get(b)) ||
            walkWide?.turns.has(`${a}\n${b}`)
          ) {
            stepped = true
            continue
          }
          const from = laneEndOf(
            edge.from,
            fromFrames,
            fromSegments,
            fromAtStart,
            lane,
            pass,
          )
          const to = laneEndOf(
            edge.to,
            toFrames,
            toSegments,
            toAtStart,
            lane,
            toPass,
          )
          const start = fromSite ? to : from
          const end = toSite ? from : to
          const offsetX = singleLane ? 0 : start.offset * worldPerScreenPx
          const endOffsetX = singleLane ? 0 : end.offset * worldPerScreenPx
          const fromShift = threaded ? start.shift : NO_SHIFT
          const toShift = threaded ? end.shift : NO_SHIFT
          const fromRun = passageAt.get(passageKey(lane, ei, edge.from, toPass))
          const toRun = passageAt.get(passageKey(lane, ei, edge.to, pass))
          const slid = (
            p: Point,
            shift: { dx: number; dy: number },
            sideways: Normal,
            by: number,
          ) =>
            singleLane
              ? p
              : {
                  x: p.x + shift.dx + sideways.nx * by,
                  y: p.y + shift.dy + (sideways.ny * by) / yToX,
                }
          const first = threadBase[0]!
          const fromPoint = slid(
            { x: first.x0, y: first.y0 },
            threaded ? from.shift : NO_SHIFT,
            from.normal,
            singleLane ? 0 : from.offset * worldPerScreenPx,
          )
          const toPoint = slid(
            { x: last.x1, y: last.y1 },
            threaded ? to.shift : NO_SHIFT,
            to.normal,
            singleLane ? 0 : to.offset * worldPerScreenPx,
          )
          // a folded link between two drawn nodes, a skip, runs along the
          // run its site is in, as any lane crossing that run does
          const skipped =
            !fromRun && !toRun && collapsed ? siteAt.get(ei) : undefined
          const skipRun = skipped && collapse.runOf.get(skipped)
          const skipPath = skipRun && lanePathOf(skipRun)
          const skipPassage = skipPath && {
            ...skipPath,
            into: meetingAt(
              skipPath.path,
              skipPath.along,
              { x: first.x0, y: first.y0 },
              from,
            ),
            out: meetingAt(
              skipPath.path,
              skipPath.along,
              { x: last.x1, y: last.y1 },
              to,
            ),
          }
          const curves =
            fromRun || toRun
              ? polylineCurves([
                  ...(fromRun
                    ? passageLane(
                        fromRun.passage,
                        passageMiddle(fromRun.passage),
                        fromRun.passage[fromRun.side]?.s ?? 0,
                      )
                    : [fromPoint]),
                  ...(toRun
                    ? passageLane(
                        toRun.passage,
                        toRun.passage[toRun.side]?.s ?? 0,
                        passageMiddle(toRun.passage),
                      )
                    : [toPoint]),
                ])
              : skipPassage
                ? polylineCurves([
                    fromPoint,
                    ...passageLane(
                      skipPassage,
                      skipPassage.into.s,
                      skipPassage.out.s,
                    ),
                    toPoint,
                  ])
                : singleLane
                  ? laneCurves
                  : slideCurves(
                      laneCurves,
                      fromShift.dx + start.normal.nx * offsetX,
                      fromShift.dy + (start.normal.ny * offsetX) / yToX,
                      toShift.dx + end.normal.nx * endOffsetX,
                      toShift.dy + (end.normal.ny * endOffsetX) / yToX,
                    )
          if (inView(curves)) {
            laneStroke(
              curves,
              linkHalfWidth(lane),
              threadColor(lane, edge.from, pass) ??
                threadColor(lane, edge.to, toPass) ??
                plainEdgeColor,
              lane,
              pass,
              passMark(lane, edge.from, pass),
              start.normal,
              offsetX,
              end.normal,
              endOffsetX,
            )
          }
        }
      }
      // the lane a straight layout lifts a turn into is its links' own mark,
      // drawn behind the threads as every link they leave is, unless a step
      // stands for it
      // under lines the link drew itself, heads and all, under them
      if (!lined && onTurnLane && !stepped && !across) {
        stroke(baseCurves, 'link', edgeThickness, LIFT_BACKDROP_COLOR, true)
        turnSkipArches(LIFT_BACKDROP_COLOR, true)
        arrowOn(baseCurves)
      } else if (!lined && edgeCurves.length > edgeCurveStart && !across) {
        arrowOn(threadBase)
        if (!stepped) {
          railBeside(LIFT_BACKDROP_COLOR, true)
        }
      }
    } else if (!ribbons) {
      plainUnder()
    } else {
      const offsets = pathRibbonOffsets(
        fromSegments,
        toSegments,
        numPaths,
        axis,
        baseCurves,
      )
      // The middle ribbon carries the head, which at an odd path count is the
      // one drawn at offset 0, i.e. on the edge's own line. At an even count it
      // is half a spacing off, which beats a sixth `computeEdgeCurves` call to
      // rebuild a curve the fan is already centred on.
      const arrowRibbon = Math.floor((numPaths - 1) / 2)
      const drawn = meetingDrawnNodes(baseCurves, edge.from, edge.to)
      for (let pathIdx = 0; pathIdx < numPaths; pathIdx++) {
        const { x, y } = offsets[pathIdx]!
        const curves = x === 0 && y === 0 ? drawn : translateCurves(drawn, x, y)
        if (!inView(curves)) {
          continue
        }
        stroke(
          curves,
          'stripe',
          ribbonThickness,
          pathColorByName(edge.pathIds![pathIdx]!),
          !!highlight &&
            (highlight.walks.length
              ? !highlight.names.has(edge.pathIds![pathIdx]!)
              : !onWalk),
          pathIndexByName.get(edge.pathIds![pathIdx]!),
        )
        if (pathIdx === arrowRibbon) {
          arrowOn(curves)
        }
      }
    }

    const edgeCurveCount = edgeCurves.length - edgeCurveStart
    if (edgeCurveCount > 0) {
      edgeCurveRuns.set(ei, { start: edgeCurveStart, count: edgeCurveCount })
    }
    if (collapse.shortSkips.has(ei)) {
      for (let k = edgeCurveStart; k < edgeCurves.length; k++) {
        shortSkipStrokes.add(k)
      }
    }
    const arrowCount = arrows.length - arrowStart
    if (arrowCount > 0) {
      arrowRuns.set(ei, { start: arrowStart, count: arrowCount })
    }
  }

  const sharedWithOthers = highlight?.walks.length
    ? onOtherWalks(graph, highlight.names)
    : undefined
  // a collapsed site as its band: in steps by the haplotypes at least so long
  // where node width counts haplotypes and the fold asks for steps, else plain
  const site = drawnSiteEncoding(graph, spec)
  const stepped = site.strokeWidth?.field === 'reaching'
  const ticks = site.ticks ? { worldPerScreenPx } : undefined
  const bandStrokes = (node: GraphNode, segments: NodeSegment[], ink: number) =>
    stepped
      ? siteStrokes({
          lengths: node.alleleLengths ?? [],
          longest: node.length,
          segments,
          yToX,
          color: ink,
          widthOf: haplotypes => widthOf({ ...node, depth: haplotypes }),
          ticks,
        })
      : plainSiteStrokes({
          groups: node.siteGroups ?? [],
          shared: sharedLength(node),
          longest: node.length,
          segments,
          yToX,
          color: ink,
          width: widthOf(node),
          lightness: !!site.lightness,
          ticks,
        })
  // where a lit lane through a band ticks: at each length its thread's
  // haplotypes have there, or under a plain band each group holding one, and
  // at the band's end a little inside it
  const laneTicks = (node: GraphNode, lane: NodeStroke) => {
    const own = node.threadLengths?.[liftedWalks[lane.walk ?? -1]?.name ?? '']
    const marked = stepped
      ? (own ?? [])
      : [
          ...new Set(
            (own ?? []).flatMap(
              length =>
                node.siteGroups?.find(
                  g => g.minLength <= length && length <= g.maxLength,
                )?.length ?? [],
            ),
          ),
        ]
    const run = polylinePx(lane.points, scale, scale * yToX)
    const endAt = run > 0 ? Math.max(0, 1 - LANE_END_TICK_INSET_PX / run) : 1
    return ticks && node.length > 0
      ? crossTicks(
          lane.points,
          marked.map(length => ({
            at: length >= node.length ? endAt : length / node.length,
            length,
          })),
          (lane.thickness + 1) * worldPerScreenPx,
          yToX,
          !stepped,
        ).map(tick => ({ ...tick, walk: lane.walk }))
      : []
  }
  // the half-width of each node the window culls, which the joints read
  const outOfView = new Map<string, number>()
  const onScreen = (p: { x: number; y: number }) => ({
    x: p.x * scale,
    y: p.y * scale * yToX,
  })
  // the links linksAlongNodes judges, and the strokes of the nodes the window
  // culls beside one that runs on out of it, which it judges that link by
  const judgedLinks = edgeCurves.flatMap((stroke, k) => {
    const first = stroke.curves[0]
    const last = stroke.curves.at(-1)
    return first &&
      last &&
      !stroke.skip &&
      !stroke.turn &&
      !bridgeStrokes.has(k) &&
      !shortSkipStrokes.has(k)
      ? [
          {
            id: k,
            a: onScreen({ x: first.x0, y: first.y0 }),
            b: onScreen({ x: last.x1, y: last.y1 }),
            walk: stroke.walk,
          },
        ]
      : []
  })
  const besideLinks: NodeStroke[] = []
  const besideLeavingLink = viewportBounds
    ? linksLeaving(judgedLinks, {
        x0: viewportBounds.minX * scale,
        y0: viewportBounds.minY * scale * yToX,
        x1: viewportBounds.maxX * scale,
        y1: viewportBounds.maxY * scale * yToX,
      })
    : () => false
  let thinnestStroke = Infinity
  let thickestStroke = -Infinity
  for (const [nodeId, laidOut] of Object.entries(nodePositions)) {
    const node = nodeById.get(nodeId)
    if (node && crossedAt(nodeId)) {
      laneOnly.nodes.add(nodeId)
    }
    if (!node || collapse.nodes.has(nodeId) || crossedAt(nodeId)) {
      continue
    }

    const faded = highlight !== undefined && !highlight.nodeIds.has(nodeId)
    const run = collapse.through.get(nodeId)
    const width = run ? runWidth(run, node) : widthOf(node)
    const nodeThickness = width / 2
    // The node's drawn width is the same either way: the stripes divide it
    // rather than inflate it, so turning paths on does not re-weight the
    // drawing against the edges and the layout underneath it.
    //
    // A thickness is SCREEN px and a point is world units. So the slot width is
    // screen px and the sideways shift that places a stripe has to be taken
    // back into world units, or the stripes fan apart as you zoom in and
    // collapse into one as you zoom out.
    const slots = nodePathSlots.get(nodeId)
    const slotWidth = width / pathCount
    const drawable = laidOut.length >= 2
    // Each lifted walk keeps one lane across the whole drawing, so a lane
    // missing from a node is a walk that does not visit it
    const lanes =
      highlight?.walks.length && !faded && !slots?.length
        ? highlight.walks
        : undefined
    const striped = !!slots?.length && slotWidth >= MIN_PATH_STRIPE_PX
    const thicknesses =
      !drawable || (node.placeholder && !faded)
        ? []
        : lanes
          ? lined
            ? [lineNodePx(node, width) / 2]
            : sharedWithOthers?.has(nodeId)
              ? [nodeThickness]
              : counted
                ? []
                : liftedWalks.flatMap((walk, lane) =>
                    walk.colors.get(nodeId) === undefined ||
                    (threads?.[lane]?.nodeThreads.get(nodeId) ?? ONE_PASS)
                      .length === 0
                      ? []
                      : [
                          laneHalfWidth(
                            walkLaneWidthPx(width, liftedWalks.length),
                            lane,
                          ),
                        ],
                  )
          : [striped ? slotWidth / 2 : nodeThickness]
    for (const thickness of openSkipLinks.has(nodeId) ? [] : thicknesses) {
      thinnestStroke = Math.min(thinnestStroke, thickness)
      thickestStroke = Math.max(thickestStroke, thickness)
    }

    const body = Math.max(nodeThickness, thicknesses[0] ?? 0) * worldPerScreenPx
    const lanesOff = lanes ? lanesReach(nodeId) : NO_REACH
    const culled =
      viewportBounds !== undefined &&
      !isPolylineInBounds(
        laidOut,
        viewportBounds,
        body + lanesOff.x,
        body / yToX + lanesOff.y,
      )
    if (culled) {
      if (lined && thicknesses[0] !== undefined) {
        outOfView.set(nodeId, thicknesses[0])
      }
      if (
        !besideLeavingLink(
          laidOut.map(onScreen),
          (body + lanesOff.x) * scale,
          (body + lanesOff.y * yToX) * scale,
        )
      ) {
        continue
      }
    }

    // Under lifted walks the lanes carry every colour, so the rest fades in
    // grey rather than in a scheme no lane is drawn in; under their lines the
    // nodes keep their own
    const color = faded && !lined ? LIFT_BACKDROP_COLOR : nodeInk(node)
    const fadedMark = faded ? { faded } : {}
    const openSkipMark = openSkipLinks.has(nodeId)
      ? {
          mark: 'skip' as const,
          openSkip: true as const,
          dotted: true as const,
        }
      : {}
    const segments = run ? pointsAlongRun(run, laidOut) : laidOut
    // the node as it is drawn without a lift
    const plainNode = (thickness = nodeThickness) => {
      if (node.alleleLengths) {
        for (const stroke of bandStrokes(node, segments, color)) {
          nodeStrokes.push({ ...stroke, ...fadedMark })
        }
        return
      }
      const pieces = faded && !lined ? undefined : rampedPieces(node, segments)
      const mark = run ? 'run' : 'node'
      if (pieces) {
        piecedLines.set(nodeId, segments)
        for (const piece of pieces) {
          nodeStrokes.push({ ...piece, mark, thickness, ...fadedMark })
        }
      } else {
        nodeStrokes.push({
          points: segments,
          thickness: openSkipLinks.has(nodeId)
            ? paint.skipDotPx(2 * thickness) / 2
            : thickness,
          color,
          mark,
          ...openSkipMark,
          ...fadedMark,
        })
      }
    }

    const start = nodeStrokes.length
    if (drawable && node.placeholder && !faded) {
      nodeStrokes.push({
        points: segments,
        mark: 'placeholder',
        thickness: nodeThickness,
        color,
        placeholder: true,
      })
      if (nodeThickness > NOT_LOADED_RIM_PX) {
        nodeStrokes.push({
          points: segments,
          mark: 'placeholder',
          thickness: nodeThickness - NOT_LOADED_RIM_PX,
          color: NOT_LOADED_FILL_COLOR,
          placeholder: true,
        })
      }
    } else if (drawable && lanes) {
      if (lined) {
        plainNode(lineNodePx(node, width) / 2)
      }
      for (const stroke of node.alleleLengths && !lined
        ? bandStrokes(node, segments, LIFT_BACKDROP_COLOR)
        : []) {
        nodeStrokes.push({ ...stroke, faded: true })
      }
      const laned =
        walkWide?.strokes.get(nodeId) ??
        laneStrokesOf(nodeId, segments, width).flatMap(({ stroke, lane }) =>
          lanePieces(stroke, lane, nodeId),
        )
      for (const stroke of laned) {
        nodeStrokes.push(
          openSkipLinks.has(nodeId) ? { ...stroke, openSkip: true } : stroke,
        )
      }
      for (const stroke of node.alleleLengths
        ? laned.flatMap(lane => laneTicks(node, lane))
        : []) {
        nodeStrokes.push(stroke)
      }
      // where walks the lift leaves out go through the node too, the node at
      // its own width under its lanes says how many
      if (sharedWithOthers?.has(nodeId) && !node.alleleLengths && !lined) {
        nodeStrokes.push({
          points: segments,
          mark: 'node',
          ...openSkipMark,
          thickness: nodeThickness,
          color: LIFT_BACKDROP_COLOR,
          faded: true,
        })
      }
    } else if (drawable && striped) {
      const normals = pointNormalsOf(segments, yToX)
      for (const slot of slots) {
        const offset =
          (slot - (pathCount - 1) / 2) * slotWidth * worldPerScreenPx
        const stripe = pathColorByIndex[slot] ?? EDGE_PATH_FALLBACK_COLOR
        nodeStrokes.push({
          points: offsetPolyline(segments, normals, offset, yToX),
          mark: 'stripe',
          thickness: slotWidth / 2,
          color: stripe,
          path: slot,
          ...fadedMark,
        })
      }
    } else if (drawable) {
      plainNode()
    }
    if (culled) {
      pushAll(besideLinks, nodeStrokes.splice(start))
      continue
    }
    const count = nodeStrokes.length - start
    if (count > 0) {
      nodeStrokeRuns.set(nodeId, { start, count })
    }
  }

  for (const head of walkWide?.heads ?? []) {
    if (!viewportBounds || headInBounds(head, viewportBounds, scale, yToX)) {
      arrows.push(head)
    }
  }

  const looseEnds: LooseEnd[] = []
  let linkedLooseEnds = 0
  if (endsShown) {
    // Each node's ends as the drawn links meet them: which tips a link is
    // drawn to, and whether the line runs the way its id reads, from the first
    // link laid to it
    const linkedTips = new Map<string, Set<boolean>>()
    const idForwardOf = new Map<string, boolean>()
    const meet = (id: string, side: 'start' | 'end', atFirst: boolean) => {
      linkedTips.set(
        id,
        (linkedTips.get(id) ?? new Set<boolean>()).add(atFirst),
      )
      if (!idForwardOf.has(id)) {
        idForwardOf.set(id, (side === 'start') === atFirst)
      }
    }
    for (const ei of edgeCurveRuns.keys()) {
      const laid = linkSides(ei)
      if (laid) {
        const sides = strandSides(laid.edge)
        meet(laid.edge.from, sides.from, laid.fromAtStart)
        meet(laid.edge.to, sides.to, laid.toAtStart)
      }
    }
    const reachX = LOOSE_END_REACH_PX / scale
    const reachY = reachX / yToX
    const inBounds = ({ x, y }: Point) =>
      !viewportBounds ||
      (x >= viewportBounds.minX - reachX &&
        x <= viewportBounds.maxX + reachX &&
        y >= viewportBounds.minY - reachY &&
        y <= viewportBounds.maxY + reachY)
    for (const { node: id, side } of continuingEnds(graph)) {
      const node = nodeById.get(id)
      const segments = nodePositions[id]
      if (node && segments && !collapse.nodes.has(id) && !crossedAt(id)) {
        const atStart = drawnAtStart(node, side, idForwardOf.get(id) ?? true)
        if (linkedTips.get(id)?.has(atStart)) {
          linkedLooseEnds += 1
        } else {
          const run = nodeStrokeRuns.get(id) ?? { start: 0, count: 0 }
          const strokes = nodeStrokes.slice(run.start, run.start + run.count)
          const end = looseEndAt(id, segments, atStart, strokes)
          if (end && inBounds(end.tip)) {
            looseEnds.push({
              ...end,
              angle: Math.atan2(
                (end.tip.y - end.inward.y) * yToX,
                end.tip.x - end.inward.x,
              ),
            })
          }
        }
      }
    }
  }

  const alongNodes = linksAlongNodes(
    [...nodeStrokes, ...besideLinks].map(stroke => ({
      points: stroke.points.map(onScreen),
      halfWidth: stroke.thickness,
      faded: stroke.faded === true,
      walk: stroke.walk,
    })),
    judgedLinks,
  )
  for (const k of alongNodes) {
    edgeCurves[k] = { ...edgeCurves[k]!, along: true }
  }

  return {
    nodeStrokes,
    nodeStrokeRuns,
    arrows,
    arrowRuns,
    ...(looseEnds.length > 0 ? { looseEnds } : {}),
    ...(linkedLooseEnds > 0 ? { linkedLooseEnds } : {}),
    edgeCurves,
    edgeCurveRuns,
    collapsed: collapse,
    ...(raised ? { raised } : {}),
    ...(graph.hiddenSites?.length
      ? {
          hiddenSites: placedHiddenSites(
            graph,
            nodePositions,
            !!stranded,
            version,
          ),
        }
      : {}),
    ...(graph.threadFold?.gaps
      ? { gaps: placedGaps(graph, nodePositions, !!stranded, version) }
      : {}),
    fadedAlpha: highlight?.fadedAlpha,
    laneOnly,
    nodeThicknessesVary: thinnestStroke < thickestStroke,
    ...(counted ? { countedLanes: true } : {}),
    ...(lined
      ? {
          casedLines: true as const,
          joints: nodeJoints(
            graph.nodes,
            nodePositions,
            { nodeStrokes, nodeStrokeRuns },
            axis,
            id => laneOnly.nodes.has(id),
            outOfView,
          ).filter(
            ({ x, y, halfWidth }) =>
              !viewportBounds ||
              isPolylineInBounds(
                [
                  { x, y },
                  { x, y },
                ],
                viewportBounds,
                halfWidth * worldPerScreenPx,
                (halfWidth * worldPerScreenPx) / yToX,
              ),
          ),
        }
      : {}),
    pathRibbons,
  }
}
