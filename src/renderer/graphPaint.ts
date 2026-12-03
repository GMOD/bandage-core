import { isBackbone, isLoadedBackbone } from '../anchoredNodes'
import { LINK_PX, isDepthLinear, nodeThickness } from '../grammar/channels'
import { LINK_ACCESSORS, NODE_ACCESSORS, fieldContext } from '../grammar/fields'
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
import { rampPieces } from '../referenceRampCss'
import { weakMemo } from '../util/weakMemo'
import { FADED_ALPHA, NOT_LOADED_COLOR } from './colorBits'

import type { FieldContext } from '../grammar/fields'
import type { GraphSpec, NumberChannel } from '../grammar/spec'
import type { Run } from '../levelOfDetail'
import type { CountedLane } from '../nodeWidths'
import type { Graph, GraphEdge, GraphNode } from '../types'
import type { NodeInk } from '../util/hitDetection'

export interface ReferenceRamp {
  start: number
  span: number
  midpoints: ReadonlyMap<string, number>
}

// The ramp a position scale's domain spans over this graph's reference
export const rampOver = (
  graph: Graph,
  domain: { start: number; end: number },
): ReferenceRamp => ({
  start: domain.start,
  span: domain.end - domain.start,
  midpoints: graphFields(graph).midpoints,
})

// How far along the ramp a node sits, for a backbone node only: everything
// off the backbone is charcoal, wherever it branches
export function rampFraction(node: GraphNode, ramp: ReferenceRamp) {
  const mid = ramp.midpoints.get(node.id)
  return isBackbone(node) && mid !== undefined
    ? (mid - ramp.start) / ramp.span
    : undefined
}

export type WidthKind = 'walks' | 'depth' | 'frequency' | 'uniform' | 'field'

const contexts = weakMemo<Graph, FieldContext>()

export const graphFields = (graph: Graph) =>
  contexts(graph, [], () => fieldContext(graph))

export const widthKindOf = (channel: NumberChannel | undefined): WidthKind =>
  channel?.field === undefined
    ? 'uniform'
    : isDepthLinear(channel)
      ? 'walks'
      : channel.field === 'depth' && channel.scale?.type === 'sqrt'
        ? 'depth'
        : channel.field === 'frequency'
          ? 'frequency'
          : 'field'

function numberPainter(channel: NumberChannel | undefined, fallback: number) {
  const px = compileWidthScale(channel?.scale)
  return channel?.field === undefined ? () => channel?.value ?? fallback : px
}

function compilePaint(spec: GraphSpec, graph: Graph) {
  const fields = graphFields(graph)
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
  const threadChannel = spec.threads?.encoding?.strokeWidth
  const threadPx = numberPainter(threadChannel, countLaneWidthPx(1))
  const scale = color?.scale
  const positionDomain =
    colorField === 'position' &&
    scale?.domainMin !== undefined &&
    scale.domainMax !== undefined
      ? { start: scale.domainMin, end: scale.domainMax }
      : undefined
  const colorOf = (node: GraphNode) =>
    node.placeholder
      ? NOT_LOADED_COLOR
      : colorField === undefined
        ? flat
        : colorScale(NODE_ACCESSORS[colorField](node, fields))
  const widthOf = (node: GraphNode) =>
    widthPx(
      widthChannel?.field === undefined
        ? undefined
        : NODE_ACCESSORS[widthChannel.field](node, fields),
    )
  return {
    fields,
    tinted: colorField !== undefined,
    positionDomain,
    ramp: positionDomain && rampOver(graph, positionDomain),
    color: colorOf,
    // a reference node the position ramp paints as the flat pieces of its
    // own span, each in the colour of its middle; none where it takes one
    pieces: (node: GraphNode) =>
      positionDomain && isLoadedBackbone(node)
        ? rampPieces(
            { start: node.stable.start, bp: node.length },
            positionDomain,
          ).map(({ from, to }) => ({
            from,
            to,
            color: colorScale(
              node.stable.start + (node.length * (from + to)) / 2,
            ),
          }))
        : [],
    width: widthOf,
    widthAt: widthPx,
    widthKind: widthKindOf(widthChannel),
    thickness,
    widest:
      widthChannel?.value ?? widthChannel?.scale?.range?.at(-1) ?? thickness,
    linkWidth: (edge: GraphEdge, index: number) =>
      linkPx(
        linkChannel?.field === undefined
          ? undefined
          : LINK_ACCESSORS[linkChannel.field](edge, index, fields),
      ),
    linkKind: widthKindOf(linkChannel),
    connector: linkChannel?.value ?? LINK_PX,
    threadWidth: (count: number) =>
      threadPx(threadChannel?.field === undefined ? undefined : count),
    fadedAlpha:
      opacity?.field === 'lifted'
        ? compileUnitScale(opacity.scale)(0)
        : (opacity?.value ?? FADED_ALPHA),
  }
}

export type GraphPaint = ReturnType<typeof compilePaint>

const paints = weakMemo<GraphSpec, GraphPaint>()

// The resolved spec compiled once against a graph: each node's colour and
// width, each link's width, a thread's width by its count, and the widths a
// drawing falls back to where a node or link is not at hand
export const graphPaint = (spec: GraphSpec, graph: Graph) =>
  paints(spec, [graph], () => compilePaint(spec, graph))

// How far each node's ink reaches from its centreline, for the hit test: the
// widths the geometry draws with, from the same compiled scale. With `lanes`
// lifted walks, their number or the walks themselves where they may state
// counts, the node draws as that many side-by-side lanes, which can reach
// further than the node's own width. A reference node inside a run of folded
// sites, `through` the batch's collapsed.through, reaches as far as the run
// is drawn.
export function nodeInk(
  graph: Graph,
  nodeById: ReadonlyMap<string, GraphNode> | undefined,
  spec: GraphSpec,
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
