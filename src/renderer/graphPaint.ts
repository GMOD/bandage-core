import { isBackbone, isLoadedBackbone } from '../anchoredNodes'
import { parseRegion } from '../gbzCut'
import { LINK_PX, SKIP_DOT_PX, nodeThickness } from '../grammar/channels'
import {
  LINK_ACCESSORS,
  NODE_ACCESSORS,
  fieldContext,
  nodeValue,
  onPositionContig,
  withTextColumn,
} from '../grammar/fields'
import {
  compileColorScale,
  compileUnitScale,
  compileWidthScale,
  cssAbgr,
} from '../grammar/scale'
import {
  countLaneWidthPx,
  countLanes,
  runWidthPx,
  walkLaneWidthPx,
} from '../nodeWidths'
import { rampContigOf } from '../reference'
import { rampPieces } from '../referenceRampCss'
import { distanceToSegment } from '../util/geometry'
import { maxOf } from '../util/minMax'
import { weakMemo } from '../util/weakMemo'
import { NOT_LOADED_COLOR, fadeAbgr } from './colorBits'

import type { FieldContext } from '../grammar/fields'
import type { FieldValue } from '../grammar/scale'
import type {
  ColorChannel,
  ResolvedGraphSpec,
  LinkField,
  NumberChannel,
} from '../grammar/spec'
import type { Run } from '../levelOfDetail'
import type { CountedLane } from '../nodeWidths'
import type { Graph, GraphEdge, GraphNode, NodeSegment } from '../types'
import type { AxisScale } from '../util/geometry'
import type { NodeInk } from '../util/hitDetection'
import type { RenderBatch } from './types'

export interface ReferenceRamp {
  start: number
  span: number
  midpoints: ReadonlyMap<string, number>
  // where the reference lies on several contigs, the one the ramp runs over
  positionContig?: string
}

// The ramp a position scale's domain spans over this graph's reference
export const rampOver = (
  graph: Graph,
  domain: { start: number; end: number },
): ReferenceRamp => ({
  start: domain.start,
  span: domain.end - domain.start,
  midpoints: graphFields(graph).midpoints,
  positionContig: graphFields(graph).positionContig,
})

// How far along the ramp a node sits, for a backbone node only: everything
// off the backbone is charcoal, wherever it branches
export function rampFraction(node: GraphNode, ramp: ReferenceRamp) {
  const mid = ramp.midpoints.get(node.id)
  return isBackbone(node) && onPositionContig(node, ramp) && mid !== undefined
    ? (mid - ramp.start) / ramp.span
    : undefined
}

const contexts = weakMemo<Graph, FieldContext>()

export const graphFields = (graph: Graph) =>
  contexts(graph, [], () => fieldContext(graph))

// The graph's fields, with `position` on the contig a spec's region names
// where the reference lies on several
function specFields(spec: ResolvedGraphSpec, graph: Graph) {
  const fields = graphFields(graph)
  const region = spec.data?.region
  return fields.positionContig === undefined || region === undefined
    ? fields
    : {
        ...fields,
        positionContig: rampContigOf(graph, parseRegion(region)),
      }
}

function numberPainter(channel: NumberChannel | undefined, fallback: number) {
  const px = compileWidthScale(channel?.scale)
  return channel?.field === undefined ? () => channel?.value ?? fallback : px
}

function linkPainter<T>(
  channel: { field?: LinkField } | undefined,
  scale: (value: FieldValue) => T,
  fields: FieldContext,
  stated: T | undefined,
) {
  const field = channel?.field
  return field === undefined
    ? () => stated
    : (edge: GraphEdge, index: number) =>
        scale(LINK_ACCESSORS[field](edge, index, fields))
}

const flatColor = (channel: ColorChannel | undefined) =>
  channel?.value === undefined ? undefined : cssAbgr(channel.value)

function compilePaint(spec: ResolvedGraphSpec, graph: Graph) {
  const nodeColor = spec.nodes?.encoding?.color
  const fields = withTextColumn(
    specFields(spec, graph),
    nodeColor?.scale?.type === 'ordinal' ? nodeColor.field : undefined,
  )
  const encoding = spec.nodes?.encoding
  const color = encoding?.color
  const colorField = color?.field
  const colorScale = compileColorScale(color?.scale)
  const flat = cssAbgr(color?.value ?? '') ?? NOT_LOADED_COLOR
  const widthChannel = encoding?.strokeWidth
  const thickness = nodeThickness(widthChannel)
  const widthPx = numberPainter(widthChannel, thickness)
  const linkChannel = spec.links?.encoding?.strokeWidth
  const linkPx = numberPainter(linkChannel, LINK_PX)
  const opacity = encoding?.opacity
  const opacityField = opacity?.field
  const nodeAlpha = compileUnitScale(opacity?.scale)
  const linkEncoding = spec.links?.encoding
  const linkColorAt = compileColorScale(linkEncoding?.color?.scale)
  const linkColor = linkPainter(
    linkEncoding?.color,
    linkColorAt,
    fields,
    flatColor(linkEncoding?.color),
  )
  const linkAlphaAt = compileUnitScale(linkEncoding?.opacity?.scale)
  const linkAlpha = linkPainter(
    linkEncoding?.opacity,
    linkAlphaAt,
    fields,
    linkEncoding?.opacity?.value,
  )
  const connector = linkChannel?.value ?? LINK_PX
  const deletionChannel = spec.deletions?.encoding?.strokeWidth
  const deletionWidthAt = compileWidthScale(deletionChannel?.scale)
  const deletionWidth = linkPainter(
    deletionChannel,
    deletionWidthAt,
    fields,
    deletionChannel?.value,
  )
  const threadChannel = spec.threads?.encoding?.strokeWidth
  const threadPx = numberPainter(threadChannel, countLaneWidthPx(1))
  const scale = color?.scale
  const positionDomain =
    colorField === 'position' &&
    scale?.domainMin !== undefined &&
    scale.domainMax !== undefined
      ? { start: scale.domainMin, end: scale.domainMax }
      : undefined
  const faded = (node: GraphNode, ink: number) =>
    opacityField === undefined
      ? opacity?.value === undefined
        ? ink
        : fadeAbgr(ink, opacity.value)
      : opacityField === 'lifted'
        ? ink
        : fadeAbgr(ink, nodeAlpha(NODE_ACCESSORS[opacityField](node, fields)))
  const colorOf = (node: GraphNode) =>
    node.placeholder
      ? NOT_LOADED_COLOR
      : faded(
          node,
          colorField === undefined
            ? flat
            : colorScale(nodeValue(node, colorField, fields)),
        )
  const widthOf = (node: GraphNode) =>
    widthPx(
      widthChannel?.field === undefined
        ? undefined
        : NODE_ACCESSORS[widthChannel.field](node, fields),
    )
  const linkWidthOf = (edge: GraphEdge, index: number) =>
    linkPx(
      linkChannel?.field === undefined
        ? undefined
        : LINK_ACCESSORS[linkChannel.field](edge, index, fields),
    )
  return {
    fields,
    tinted: colorField !== undefined,
    positionDomain,
    ramp: positionDomain && {
      ...rampOver(graph, positionDomain),
      positionContig: fields.positionContig,
    },
    color: colorOf,
    colorAt: colorScale,
    // a reference node the position ramp paints as the flat pieces of its
    // own span, each in the colour of its middle; none where it takes one
    pieces: (node: GraphNode) =>
      positionDomain && isLoadedBackbone(node) && onPositionContig(node, fields)
        ? rampPieces(
            { start: node.stable.start, bp: node.length },
            positionDomain,
          ).map(({ from, to }) => ({
            from,
            to,
            color: faded(
              node,
              colorScale(node.stable.start + (node.length * (from + to)) / 2),
            ),
          }))
        : [],
    width: widthOf,
    widthAt: widthPx,
    thickness,
    widest:
      graph.nodes.length > 0 ? maxOf(graph.nodes.map(widthOf)) : thickness,
    linkWidth: linkWidthOf,
    connector,
    // a link's ink, its own colour and opacity where the spec states them
    // over `fallback`, the ink the drawing gives a link it does not encode
    linkInk: (edge: GraphEdge, index: number, fallback: number) => {
      const ink = linkColor(edge, index) ?? fallback
      const alpha = linkAlpha(edge, index)
      return alpha === undefined ? ink : fadeAbgr(ink, alpha)
    },
    linkColorAt,
    linkAlphaAt,
    nodeAlphaAt: nodeAlpha,
    deletionWidthAt,
    flatLinkInk: (fallback: number) => {
      const alpha = linkEncoding?.opacity?.value
      const ink = flatColor(linkEncoding?.color) ?? fallback
      return alpha === undefined ? ink : fadeAbgr(ink, alpha)
    },
    deletionWidth: (edge: GraphEdge, index: number) =>
      deletionWidth(edge, index) ?? linkWidthOf(edge, index),
    // the dots a skip `width` px wide is drawn in: that wide where the spec
    // maps it or its link, and where every link is one width, wide enough to be
    // seen as dots
    skipDotPx: (width: number) =>
      deletionChannel || linkChannel?.field !== undefined
        ? width
        : Math.max(SKIP_DOT_PX, width),
    threadWidth: (count: number) =>
      threadPx(threadChannel?.field === undefined ? undefined : count),
    fadedAlpha:
      opacity?.field === 'lifted' ? compileUnitScale(opacity.scale)(0) : 1,
  }
}

export type GraphPaint = ReturnType<typeof compilePaint>

const paints = weakMemo<ResolvedGraphSpec, GraphPaint>()

/**
 * A resolved spec compiled against its graph: each node's colour and width,
 * each link's width and a thread's width by its count
 *
 * @category The graph spec
 */
export const graphPaint = (spec: ResolvedGraphSpec, graph: Graph) =>
  paints(spec, [graph], () => compilePaint(spec, graph))

const reachCache = weakMemo<
  RenderBatch['nodeStrokes'],
  ReadonlyMap<string, number>
>()

// how little further out than the rest a point is not worth measuring, in px
const REACH_SLACK_PX = 0.01

// How far a point lies from a line, and the segment it lies nearest to. It
// looks outward from segment `from` and stops at the first within `enough`. The
// next point along a stroke starts where this one ended, so of a band of lanes
// all but the outermost take a look or two each, not one a segment
function offLine(
  x: number,
  y: number,
  line: readonly NodeSegment[],
  from: number,
  enough: number,
) {
  let off = Infinity
  let at = from
  for (let n = 0; n < 2 * line.length && off > enough; n++) {
    const k = from + (n % 2 === 1 ? (n + 1) / 2 : -n / 2)
    const a = line[k]
    const b = line[k + 1]
    const d = a && b ? distanceToSegment(x, y, a.x, a.y, b.x, b.y) : Infinity
    at = d < off ? k : at
    off = Math.min(off, d)
  }
  return { off, at }
}

// How far from its node's line, as drawn, each node's strokes lie, in px, their
// own half-width included. A tick stands past the ink it crosses, and a step off
// the band is no part of it
function strokeReach(
  { nodeStrokes, nodeStrokeRuns, raised }: DrawnNodes,
  nodePositions: Record<string, NodeSegment[]>,
  { scaleX, scaleY }: Pick<AxisScale, 'scaleX' | 'scaleY'>,
) {
  return reachCache(nodeStrokes, [nodePositions, scaleX, scaleY], () => {
    const reach = new Map<string, number>()
    for (const [id, { start, count }] of nodeStrokeRuns) {
      const line = (raised?.[id] ?? nodePositions[id] ?? []).map(p => ({
        x: p.x * scaleX,
        y: p.y * scaleY,
      }))
      let most = 0
      let near = 0
      for (let i = start; i < start + count; i++) {
        const { points, thickness, mark, stepped } = nodeStrokes[i]!
        for (const p of mark === 'tick' || stepped ? [] : points) {
          const enough = most - thickness + REACH_SLACK_PX
          const { off, at } = offLine(
            p.x * scaleX,
            p.y * scaleY,
            line,
            near,
            enough,
          )
          near = at
          most =
            off > enough && Number.isFinite(off)
              ? Math.max(most, off + thickness)
              : most
        }
      }
      reach.set(id, most)
    }
    return reach
  })
}

type DrawnNodes = Pick<RenderBatch, 'nodeStrokes' | 'nodeStrokeRuns' | 'raised'>

// How far each node's ink reaches as a batch draws it at `axis`: lanes counted
// where walks fold into threads, a folded run reaching as far as the run, and
// with walks lifted at least as far as their lanes on the node are drawn. A
// walk through a repeat draws a thread a pass, and threads.mark 'line' widens a
// node to hold its lines, so no count of the walks says how wide that is
export function batchInk(
  graph: Graph,
  nodeById: ReadonlyMap<string, GraphNode> | undefined,
  spec: ResolvedGraphSpec,
  lift: { walks: readonly CountedLane[] } | undefined,
  batch: DrawnNodes & { collapsed?: { through?: ReadonlyMap<string, Run> } },
  nodePositions: Record<string, NodeSegment[]>,
  axis: Pick<AxisScale, 'scaleX' | 'scaleY'>,
): NodeInk {
  const ink = nodeInk(
    graph,
    nodeById,
    spec,
    graph.threadFold ? (lift?.walks ?? 0) : 0,
    batch.collapsed?.through,
  )
  if (!lift?.walks.length) {
    return ink
  }
  const reach = strokeReach(batch, nodePositions, axis)
  return {
    maxHalfWidthPx: Math.max(ink.maxHalfWidthPx, maxOf(reach.values())),
    halfWidthPx: id => Math.max(ink.halfWidthPx(id), reach.get(id) ?? 0),
  }
}

// How far each node's ink reaches from its centreline, for the hit test. With
// `lanes` lifted walks, their number or the walks where they state counts, it
// draws as that many lanes side by side; a reference node `through` a run of
// folded sites reaches as far as the run
export function nodeInk(
  graph: Graph,
  nodeById: ReadonlyMap<string, GraphNode> | undefined,
  spec: ResolvedGraphSpec,
  lanes: number | readonly CountedLane[] = 0,
  through?: ReadonlyMap<string, Run>,
): NodeInk {
  const paint = graphPaint(spec, graph)
  const laneCount = typeof lanes === 'number' ? lanes : lanes.length
  const counted = typeof lanes === 'number' ? undefined : countLanes(lanes)
  const reach = (width: number) =>
    counted
      ? Math.max(counted.band, width) / 2
      : laneCount > 0
        ? (walkLaneWidthPx(width, laneCount) * laneCount) / 2
        : width / 2
  const widthOf = (id: string) => {
    const node = nodeById?.get(id)
    return node ? paint.width(node) : undefined
  }
  return {
    maxHalfWidthPx: reach(paint.widest),
    halfWidthPx: id => {
      const own = widthOf(id) ?? paint.thickness
      const run = through?.get(id)
      return reach(run ? runWidthPx(run, own, widthOf) : own)
    },
  }
}
