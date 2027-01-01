import type { Fold, PlacedSite } from '../levelOfDetail'
import type { NodeSegment } from '../types'
import type { BezierCurve } from '../util/geometry'
import type { NodeJoint } from './nodeJoints'

// Everything the renderer draws is a stroke or a triangle stated in layout
// units plus a screen-px weight, and the renderer projects it at draw time.
// A `faded` item is off the lifted walks: it carries its ink opaque, and the
// renderer paints every faded item into one layer under the rest and lays that
// down at FADED_ALPHA, so where faded strokes overlap they keep one tone.
// Nodes used to arrive as a triangle mesh with per-vertex normals, built for a
// GPU backend that was never wired; stroking the polyline instead is 20-40x
// faster on Canvas2D and needs no mesh at all
// (jbrowse-plugin-graphgenomeviewer's
// agent-docs/reference/GRAPH_SCALE_AND_LOD.md).

export const NODE_MARKS = [
  'node',
  'run',
  'placeholder',
  'skip',
  'lane',
  'site',
  'tick',
  'stripe',
] as const
export const LINK_MARKS = ['link', 'run', 'deletion', 'lane', 'stripe'] as const
export const ARROW_MARKS = ['link', 'lane'] as const
export const TIP_MARKS = ['tip'] as const

export type NodeMark = (typeof NODE_MARKS)[number]
export type LinkMark = (typeof LINK_MARKS)[number]
export type ArrowMark = (typeof ARROW_MARKS)[number]
export type TipMark = (typeof TIP_MARKS)[number]

// One stroke per edge, or one per path crossing it under paths.show.
export interface EdgeCurveBatch {
  curves: BezierCurve[]
  mark: LinkMark
  // half-width in css px
  thickness: number
  color: number
  walk?: number
  // a path's stripe (paths.show): the path's index among the graph's
  path?: number
  // a slot across the band, at the node it leaves
  pass?: number
  visit?: number
  walkPass?: number
  normal?: LaneSlide['normal']
  offsetX?: number
  endNormal?: LaneSlide['normal']
  endOffsetX?: number
  // a stroke of a link that skips reference sequence (deletionEdges())
  skip?: boolean
  // a skip's span on screen as built, 0 where it falls back to a plain link;
  // skips paint longest first
  span?: number
  // a skip drawn as an arch, as a graph with walks draws every one
  arch?: true
  // drawn as round dots, as every skip is but a lifted walk's lane along one
  // and one under a px across, which falls back to a plain link
  dotted?: true
  // a skip over one of two blocks that walks on it read in swapped order
  // (GraphEdge.swapped): `all` of them, which makes it no deletion, or `some`
  swapped?: 'all' | 'some'
  // a skip a lifted walk takes where the reference bends, painted under the
  // nodes, whose own lanes it
  // would otherwise cover where it crosses them on its way clear, or on a
  // picked cut a link that turns strand and names no stretch
  under?: true
  // a stroke of a link between two reference nodes reading one as the
  // reference does and the other against it
  turn?: boolean
  // such a link lifted into an arch off the stretch of reference it would
  // lie along where the layout holds the reference straight
  turnArc?: true
  // it goes on past its lane by a skip's arch
  turnSkip?: true
  // its lane's stretch shares reference with another lane's
  turnShared?: true
  // a stroke of a link the nodes would hide (linksAlongNodes)
  along?: boolean
  faded?: true
}

export interface LaneSlide {
  normal: { nx: number; ny: number }
  offsetX: number
}

// A node's polyline, or one lengthwise stripe of it under paths.show.
export interface NodeStroke {
  points: { x: number; y: number }[]
  mark: NodeMark
  piece?: { from: number; to: number }
  // half-width in css px
  thickness: number
  color: number
  walk?: number
  // a path's stripe (paths.show): the path's index among the graph's
  path?: number
  // a slot across the band
  pass?: number
  visit?: number
  walkPass?: number
  normals?: { nx: number; ny: number }[]
  offsetX?: number
  // a lane offset at each point, where it varies along the node
  offsets?: number[]
  placeholder?: true
  // the raised line of a deletion that runs past the window (openSkips.ts)
  openSkip?: true
  // drawn as round dots, as that line is but where a lifted walk's lane is on it
  dotted?: true
  faded?: true
  // a stretch of a step (threads.reversed 'step'), lifted off the band: its
  // points run the way the walk reads them
  stepped?: true
  // on a collapsed site's stroke: that it is the site's band, the haplotypes
  // a step of it stands for, and on its pale stretch the ink of its solid one;
  // or the length a tick across the band or a lane through it marks, and that
  // it marks a group of lengths within the fold's threshold of it
  band?: true
  step?: number
  pale?: number
  tick?: number
  group?: true
}

// One head per edge: its tip at (x, y) in layout units and its screen angle,
// with the size in css px applied after the transform, so a head is the same
// size at every zoom.
export interface Arrowhead {
  x: number
  y: number
  angle: number
  length: number
  halfWidth: number
  // drawn as an open chevron, its two arms this thick, and not a solid head
  chevronPx?: number
  color: number
  walk?: number
  pass?: number
  node?: string
  against?: boolean
  // one of the few heads threads.reversed 'step' draws (inversionSteps.ts)
  step?: true
  halo?: boolean
  faded?: true
}

// a line's end whose sequence leads on outside the loaded region, its line
// coming to `tip` from `inward`
export interface LooseEnd {
  node: string
  inward: { x: number; y: number }
  tip: { x: number; y: number }
  // the screen angle the line runs out to its tip at, as an arrowhead's
  angle: number
  // css px
  halfWidth: number
  color: number
  faded?: true
}

// A contiguous run of one batch array.
export interface Run {
  start: number
  count: number
}

export interface RenderBatch {
  // the alpha the faded layer is laid down at where the lift states one
  // (WalkLift.fadedAlpha); FADED_ALPHA without
  fadedAlpha?: number
  nodeStrokes: NodeStroke[]
  // node id -> its run of `nodeStrokes`
  nodeStrokeRuns: Map<string, Run>
  arrows: Arrowhead[]
  looseEnds?: LooseEnd[]
  // the ends that go on past what was loaded but a drawn link meets
  linkedLooseEnds?: number
  // graph edge index -> its run of `arrows`
  arrowRuns: Map<number, Run>
  edgeCurves: EdgeCurveBatch[]
  // graph edge index -> its run of `edgeCurves`, so a renderer can find the
  // strokes belonging to one edge without re-deriving the path fan-out
  edgeCurveRuns: Map<number, Run>
  // the small sites folded at this scale, which draw nothing
  collapsed?: Fold
  // the lines of the deletions that run past the window which a lift's lanes
  // moved from where the layout set them (raisedSkips.ts), by node id
  raised?: Readonly<Record<string, NodeSegment[]>>
  // the sites a fold hid before the drawing, placed on the reference it draws
  // (placedHiddenSites), whether or not small sites fold at this scale
  hiddenSites?: readonly PlacedSite[]
  // the ends of walks at a gap in an assembly, placed as those are
  gaps?: readonly PlacedSite[]
  // the reference nodes and links inside a folded site that, with walks
  // lifted, are drawn only by the lanes crossing it
  laneOnly?: { nodes: ReadonlySet<string>; edges: ReadonlySet<number> }
  // whether the node strokes, hollow ones aside, differ in thickness across
  // the whole drawing, those of nodes a viewport culled included
  nodeThicknessesVary?: boolean
  // whether any link is drawn as a ribbon per walk, not as one stroke
  pathRibbons?: boolean
  // whether each lane is as wide as its walk's haplotype count says
  // (nodeWidths.ts countLanes), so a lane's width says nothing of its node
  countedLanes?: boolean
  // under threads.mark 'line': each lifted walk's line, a lane stroke, is
  // drawn over a casing LINE_CASING_PX wider each side in the paper's colour,
  // so it reads over a node of any colour
  casedLines?: true
  // under threads.mark 'line', where one reference node meets the next: a
  // cut JOINT_GAP_PX wide in the paper's colour across the nodes' ink, under
  // the lines and their casings (nodeJoints.ts)
  joints?: NodeJoint[]
}

export interface TransformUniform {
  scaleX: number
  scaleY: number
  translateX: number
  translateY: number
  // Backing-store pixels per css pixel, from render-core's `getDpr()`. Every
  // other field here is already multiplied by it, because a position goes
  // through the transform; a THICKNESS does not, so the renderer applies the
  // ratio to every stroke weight itself. render-core's own marks carry the
  // same quantity as a `devicePixelRatio` shader uniform, for the same reason.
  //
  // Required rather than defaulted: a caller that omits it draws a picture that
  // is right on one class of display and wrong on the other, and reports
  // nothing either way. Every screen-metric constant in the geometry builder is
  // quoted in css px — the path-stripe floor, the arrowhead, both
  // thicknesses.
  dpr: number
}

export interface Renderer {
  resize(width: number, height: number): void
  uploadGeometry(batch: RenderBatch): void
  // Highlights are draw-time colour overrides, absolute rather than
  // incremental: each call states the whole set, so nothing has to be restored
  // and nothing goes stale when a rebuild renumbers the batch.
  setNodeHighlights(factors: ReadonlyMap<string, number>): void
  setEdgeHighlight(edgeIndex: number | null, factor: number): void
  updateTransform(transform: TransformUniform): void
  render(clearColor: [number, number, number, number]): void
  releaseOffscreenTargets(): void
  dispose(): void
}
