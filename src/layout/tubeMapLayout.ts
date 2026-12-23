import { forward, isReverse, layoutTubeMap } from '@jbrowse/tubemap-core'

import { hasOneContigBackbone, isBackbone } from '../anchoredNodes'
import { rowValue } from '../grammar/fields'
import { compileColorScale, unlessStated } from '../grammar/scale'
import { pathOrigin } from '../pathAnchoring'
import { pathCssColor, pathGreyCssColor } from '../pathColors'
import { abgrToCssRgba } from '../renderer/colorBits'
import { stepVisits } from '../stepVisits'
import { bundleRoutes } from '../tubeMap/bundle'
import { stepName, tubeMapReads } from '../tubeMap/reads'
import { ownStrand, strandSides } from '../util/geometry'
import { addTo, groupBy } from '../util/groups'
import { maxOf, minOf } from '../util/minMax'
import { referenceWalkName } from './walkRows'

import type { SampleTable } from '../grammar/fields'
import type { ColorChannel, ResolvedGraphSpec } from '../grammar/spec'
import type { TubeMapFold } from '../tubeMap/fold'
import type {
  Graph,
  GraphNode,
  GraphPath,
  LayoutResult,
  NodeSegment,
} from '../types'
import type {
  InputNode,
  InputTrack,
  LayoutNode,
  TubeMapLayout,
  TubeMapSpec,
} from '@jbrowse/tubemap-core'

// The sequenceTubeMap drawing of a graph's paths: every P or W line a tube,
// every node a box the tubes pass through, laid out by @jbrowse/tubemap-core.
// The canvas draws none of it; TubeMapOverlay draws the shapes, and
// nodePositions is each box's centreline, for the hit test, the fit and the
// labels.
//
// Two x axes. `own` is the tube map's: columns in node order, a node as wide as
// log2 of its length, which is the compact picture sequenceTubeMap draws.
// `reference` pins each column to the reference bp its backbone node covers,
// so the tubes line up with the linear view's other tracks; the overlay makes
// room for the curves between columns when it draws (tubeMapWarp.ts).

// A column of the tube map: the nodes at one `order`, the tube x they were
// drawn over, and under the reference axis the reference bp they stand for.
export interface TubeMapColumn {
  order: number
  x0: number
  x1: number
  bp0: number
  bp1: number
}

export interface TubeMapDrawing {
  layout: TubeMapLayout
  // each path's tube colour, in the order the graph states its paths
  pathColors: string[]
  // tube y minus this is the drawing's y, so the drawing starts at 0
  yOffset: number
  // set on the reference axis, sorted by order
  columns?: TubeMapColumn[]
  // set when the cut was folded before layout (fold.ts): the drawing's node
  // ids are the folded graph's, not the cut's
  fold?: TubeMapFold
  // the graph the boxes address: the one laid out, each merged run one node
  graph: Graph
  // box to the nodes it stands for, in run order, where that is more than one
  members: Map<string, string[]>
  // whether a stretch a walk runs right to left through a box draws heads
  arrows: boolean
}

export interface PathStep {
  node: GraphNode
  strand: '+' | '-'
}

// Each path's steps, with the strand it reads each segment on: its visit's
// (stepVisits.ts), which a walk cut into pieces reads across its pieces in the
// order of the paths, as trimToWindow's trimVisits does, and the node's own
// strand where no visit is filed.
export function pathSteps(graph: Graph): PathStep[][] {
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const visits = graph.pathVisits
  const paths = graph.paths ?? []
  const visited =
    visits && stepVisits(visits, paths, id => nodeById.get(id)?.name)
  return paths.map((path, p) =>
    path.nodeIds.flatMap((id, i) => {
      const node = nodeById.get(id)
      const at = visited?.[p]?.[i] ?? -1
      return node
        ? [
            {
              node,
              strand:
                at >= 0 && visits ? visits.strand(at) : ownStrand(node.id),
            },
          ]
        : []
    }),
  )
}

// A tube map track per path, the reference first: the layout straightens
// track 0 and orders every other node around it. A step reads its node in
// reverse where the path walks the segment against the strand the node is
// drawn in.
export function tubeMapTracks(graph: Graph, routes = false): InputTrack[] {
  const steps = pathSteps(graph)
  const tracks = (graph.paths ?? []).flatMap((path, index) => {
    const sequence = steps[index]!.map(s => stepName(s.node, s.strand))
    return sequence.length > 0
      ? [
          {
            id: index,
            name: path.name,
            sequence,
            sourceTrackID: 0,
            type: 'haplotype' as const,
            ...(path.members
              ? { count: path.members.length }
              : routes
                ? { count: 1 }
                : {}),
          },
        ]
      : []
  })
  const name = referenceWalkName(graph)
  const reference = tracks.findIndex(t => pathOrigin(t.name).name === name)
  if (reference > 0) {
    for (const moved of tracks.splice(reference, 1)) {
      tracks.unshift(moved)
    }
  }
  return tracks
}

function tubeMapNodes(graph: Graph): InputNode[] {
  return graph.nodes.map(n => ({
    name: n.id,
    seq: '',
    sequenceLength: Math.max(1, n.length),
  }))
}

export function hasTubeMapPaths(graph: Graph) {
  return (graph.paths?.length ?? 0) > 0
}

// Tubes narrow as paths are added, so ninety haplotypes stack about as tall as
// forty at full width rather than filling a screen and a half each.
const STACK_PX = 600
const MIN_TUBE_PX = 3
const MAX_TUBE_PX = 15

function tubeWidth(trackCount: number) {
  return Math.max(
    MIN_TUBE_PX,
    Math.min(MAX_TUBE_PX, Math.floor(STACK_PX / Math.max(1, trackCount))),
  )
}

interface BoxRuns {
  // box to the nodes it stands for, in the order the layout draws them
  members: Map<string, string[]>
  // the nodes the layout draws against their own strand
  flipped: Set<string>
}

// tubemap-core names the nodes each box stands for as steps, `-` before one it
// draws against the node's own strand
function boxRuns(layout: TubeMapLayout): BoxRuns {
  const members = new Map<string, string[]>()
  const flipped = new Set<string>()
  layout.nodes.forEach(node => {
    if (node.members.length > 1) {
      members.set(node.name, node.members.map(forward))
    }
    for (const step of node.members.filter(isReverse)) {
      flipped.add(forward(step))
    }
  })
  return { members, flipped }
}

const opposite = { start: 'end', end: 'start' } as const
const otherStrand = { '+': '-', '-': '+' } as const

// The graph as its boxes draw it: each merged run one node, as long as its
// members together and starting where the first of them on the reference
// does, the links inside the run gone and the rest moved onto the side of the
// box they reach
function boxGraph(graph: Graph, { members, flipped }: BoxRuns): Graph {
  if (members.size === 0) {
    return graph
  }
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const boxOf = new Map<string, string>()
  const inner = new Set<string>()
  // a node's side as the layout draws the node
  const drawn = (id: string, side: 'start' | 'end') =>
    flipped.has(id) ? opposite[side] : side
  for (const [box, run] of members) {
    run.forEach((id, i) => {
      boxOf.set(id, box)
      const next = run[i + 1]
      if (next !== undefined) {
        inner.add(`${id}:${drawn(id, 'end')}\t${next}:${drawn(next, 'start')}`)
      }
    })
  }
  const absorbed = new Set(
    [...boxOf].filter(([id, box]) => id !== box).map(([id]) => id),
  )
  const nodes = graph.nodes.flatMap(node => {
    const run = members.get(node.id)
    if (!run) {
      return absorbed.has(node.id) ? [] : [node]
    }
    const parts = run.map(id => nodeById.get(id)!)
    const starts = parts.flatMap(p => (p.stable ? [p.stable.start] : []))
    return [
      {
        ...node,
        length: parts.reduce((sum, p) => sum + p.length, 0),
        stable: node.stable && {
          ...node.stable,
          start: starts.reduce((least, s) => Math.min(least, s), Infinity),
        },
      },
    ]
  })
  // the strand a link leaving the box reads it with, to leave from the side
  // of the box that its member's `side` is on
  const leaving = (id: string, box: string, side: 'start' | 'end') =>
    drawn(box, drawn(id, side)) === 'end'
      ? ownStrand(box)
      : otherStrand[ownStrand(box)]
  const edges = graph.edges.flatMap(edge => {
    const sides = strandSides(edge)
    const from = `${edge.from}:${sides.from}`
    const to = `${edge.to}:${sides.to}`
    if (inner.has(`${from}\t${to}`) || inner.has(`${to}\t${from}`)) {
      return []
    }
    const fromBox = boxOf.get(edge.from)
    const toBox = boxOf.get(edge.to)
    return [
      {
        ...edge,
        ...(fromBox === undefined
          ? {}
          : {
              from: fromBox,
              fromStrand: leaving(edge.from, fromBox, sides.from),
            }),
        ...(toBox === undefined
          ? {}
          : {
              to: toBox,
              toStrand: otherStrand[leaving(edge.to, toBox, sides.to)],
            }),
      },
    ]
  })
  const absorbedNames = new Set(
    [...absorbed].map(id => nodeById.get(id)?.name ?? id),
  )
  return {
    ...graph,
    nodes,
    edges,
    paths: graph.paths?.map(path => ({
      ...path,
      nodeIds: path.nodeIds.filter(id => !absorbed.has(id)),
      refStarts: undefined,
    })),
    pathVisits: graph.pathVisits?.filter(
      () => true,
      segment => !absorbedNames.has(segment),
    ),
  }
}

const WALK_END = ''

function addNeighbour(
  side: Map<string, Set<string>>,
  node: string,
  neighbour: string | undefined,
) {
  if (neighbour !== undefined) {
    addTo(side, node, neighbour)
  }
}

// Read without neighbours' strands, so it finds every pair tubemap-core's
// merge joins, and some it does not
function mergesPlaceholder(graph: Graph, walks: readonly InputTrack[]) {
  const placeholders = new Set(
    graph.nodes.flatMap(node => (node.placeholder ? [node.id] : [])),
  )
  const after = new Map<string, Set<string>>()
  const before = new Map<string, Set<string>>()
  if (placeholders.size > 0) {
    for (const { sequence, type } of walks) {
      const end = type === 'haplotype' ? WALK_END : undefined
      sequence.forEach((step, i) => {
        const node = forward(step)
        const previous = i > 0 ? forward(sequence[i - 1]!) : end
        const next = i < sequence.length - 1 ? forward(sequence[i + 1]!) : end
        const reversed = isReverse(step)
        addNeighbour(after, node, reversed ? previous : next)
        addNeighbour(before, node, reversed ? next : previous)
      })
    }
  }
  return [...after].some(([node, next]) => {
    const [successor] = next
    return (
      next.size === 1 &&
      successor !== undefined &&
      successor !== WALK_END &&
      before.get(successor)?.size === 1 &&
      placeholders.has(node) !== placeholders.has(successor)
    )
  })
}

// A tube's value for the field its colour is by: a row field or a sample
// table column of the walk it carries, or how many walks it stands for
function tubeValue(path: GraphPath, field: string, samples?: SampleTable) {
  const walk = { ...path, name: pathOrigin(path.name).name }
  return field === 'count'
    ? (path.members?.length ?? 1)
    : rowValue(walk, field, samples)
}

const nominal = (values: readonly (string | number | undefined)[]) =>
  [...new Set(values.flatMap(v => (v === undefined ? [] : [String(v)])))].sort()

// Each tube's colour where the spec colours the tubes: one value, or the
// field over its scale, nominal fields taking a hue per value in order
function statedTubeColors(
  paths: readonly GraphPath[],
  channel: ColorChannel,
  samples?: SampleTable,
) {
  const field = channel.field
  const values = paths.map(path =>
    field === undefined ? undefined : tubeValue(path, field, samples),
  )
  const counted = field === 'count'
  const numbers = values.flatMap(v => (typeof v === 'number' ? [v] : []))
  const scale = compileColorScale(
    counted
      ? {
          ...unlessStated(channel.scale ?? {}, {
            domainMin: minOf(numbers),
            domainMax: maxOf(numbers),
          }),
          scheme: 'depth',
          ...channel.scale,
        }
      : {
          type: 'ordinal',
          domain: nominal(values),
          scheme: 'wheel',
          ...channel.scale,
        },
  )
  return values.map(value => channel.value ?? abgrToCssRgba(scale(value)))
}

interface TubeMapWidths {
  nodes: NonNullable<NonNullable<TubeMapSpec['nodes']>['encoding']>['width']
  tubes: NonNullable<
    NonNullable<TubeMapSpec['tubes']>['encoding']
  >['strokeWidth']
}

// The spec's two widths as tubemap-core reads them, each scale with the keys
// its type reads; `px` is a walk's width where the spec states none
function widthsOf(spec: ResolvedGraphSpec, px: number): TubeMapWidths {
  const box = spec.nodes?.encoding?.width ?? { scale: { type: 'log' } }
  const tube = spec.tubes?.encoding?.strokeWidth
  const boxType = box.scale?.type ?? 'linear'
  return {
    nodes:
      box.value !== undefined
        ? { value: box.value }
        : boxType === 'linear'
          ? {
              scale: {
                type: 'linear',
                ...(box.scale?.domain ? { domain: box.scale.domain } : {}),
                ...(box.scale?.range ? { range: box.scale.range } : {}),
              },
            }
          : boxType === 'identity'
            ? { scale: { type: 'identity' } }
            : { scale: { type: 'log' } },
    tubes:
      tube?.value !== undefined
        ? { value: tube.value }
        : tube?.scale?.type === 'log'
          ? {
              field: 'count',
              scale: { type: 'log', invalid: tube.scale.invalid ?? px },
            }
          : {
              field: 'count',
              scale: {
                type: 'linear',
                domain: tube?.scale?.domain ?? [0, 1],
                range: tube?.scale?.range ?? [0, px],
              },
            },
  }
}

function tubeMapSpecOf(
  spec: ResolvedGraphSpec,
  { merge, px }: { merge: boolean; px: number },
): TubeMapSpec {
  const widths = widthsOf(spec, px)
  return {
    transform: (spec.transform ?? []).flatMap(step =>
      step.type === 'unstrand' || (step.type === 'merge' && merge)
        ? [{ type: step.type }]
        : [],
    ),
    nodes: { encoding: { width: widths.nodes } },
    tubes: { encoding: { strokeWidth: widths.tubes } },
  }
}

export interface TubeMapOptions {
  // the sample table a host read for data.samples, whose columns the tubes
  // may be coloured and grouped by
  samples?: SampleTable
}

// The walks as the spec's tubes stat them: a tube per route under `route`,
// each route's walks split by the tubes' colour, and ordered route by route
// under sort `route`
function routed(graph: Graph, spec: ResolvedGraphSpec, samples?: SampleTable) {
  const tubes = spec.tubes
  const field = tubes?.encoding?.color?.field
  const groupOf = (walk: string) =>
    field === undefined || field === 'count'
      ? ''
      : String(rowValue({ name: walk, nodeIds: [] }, field, samples) ?? '')
  return tubes?.stat === 'route'
    ? bundleRoutes(graph, groupOf, true)
    : tubes?.sort === 'route'
      ? bundleRoutes(graph, groupOf, false)
      : graph
}

function runTubeMap(given: Graph, spec: ResolvedGraphSpec, o: TubeMapOptions) {
  const graph = routed(given, spec, o.samples)
  const paths = graph.paths ?? []
  const tracks = tubeMapTracks(graph, spec.tubes?.stat === 'route')
  const reads = graph.reads
    ? tubeMapReads(graph, graph.reads, paths.length)
    : []
  const tubeColor = reads.length > 0 ? pathGreyCssColor : pathCssColor
  const colorChannel = spec.tubes?.encoding?.color
  const pathColors = colorChannel
    ? statedTubeColors(paths, colorChannel, o.samples)
    : paths.map((_, i) => tubeColor(i, paths.length))
  // a bundle is as many tubes wide as walks it stands for, each as wide as
  // one tube of the walks unbundled
  const bundled = paths.some(p => p.members)
  const walks = paths.reduce((n, p) => n + (p.members?.length ?? 1), 0)
  const layout = layoutTubeMap(
    tubeMapNodes(graph),
    tracks,
    reads,
    tubeMapSpecOf(spec, {
      merge:
        !graph.nodes.some(node => node.copyOf) &&
        !mergesPlaceholder(graph, [...tracks, ...reads]),
      px: tubeWidth(bundled ? walks : tracks.length),
    }),
  )
  if (!layout) {
    return undefined
  }
  const runs = boxRuns(layout)
  return {
    layout,
    pathColors,
    members: runs.members,
    graph: boxGraph(graph, runs),
    arrows: spec.tubes?.arrows?.show ?? true,
  }
}

// Drawn nodes only: an unreached one has no x.
function drawnNodes(layout: TubeMapLayout) {
  return layout.nodes.filter(node => node.order >= 0)
}

function centreline(node: LayoutNode, yOffset: number, x0: number, x1: number) {
  const y = node.y + node.contentHeight / 2 - yOffset
  return [
    { x: x0, y },
    { x: x1, y },
  ]
}

function extentOf(layout: TubeMapLayout, yOffset: number) {
  return {
    minY: layout.bounds.minY - yOffset,
    maxY: layout.bounds.maxY - yOffset,
  }
}

/**
 * The tube map as the resolved spec draws it: its tubes' stat, sort, colour,
 * width and arrows, and its boxes' width
 *
 * @category The graph spec
 */
export function tubeMapLayout(
  graph: Graph,
  spec: ResolvedGraphSpec = {},
  o: TubeMapOptions = {},
): LayoutResult | undefined {
  const run = hasTubeMapPaths(graph) ? runTubeMap(graph, spec, o) : undefined
  if (!run) {
    return undefined
  }
  const { layout, ...drawing } = run
  const yOffset = layout.bounds.minY
  const nodePositions: Record<string, NodeSegment[]> = {}
  for (const node of drawnNodes(layout)) {
    nodePositions[node.name] = centreline(
      node,
      yOffset,
      node.x,
      node.x + node.pixelWidth,
    )
  }
  const { minY, maxY } = extentOf(layout, yOffset)
  return {
    nodePositions,
    tubeMap: { layout, yOffset, ...drawing },
    pixelRows: true,
    extent: {
      minX: layout.bounds.minX,
      maxX: layout.bounds.maxX,
      minY,
      maxY,
    },
  }
}

// Each column's reference bp: the span of its backbone nodes, or a point where the previous column ended for a
// column of inserted sequence alone. Clamped to run left to right, so an
// inversion the reference walks backwards cannot fold the axis over.
function tubeMapColumns(graph: Graph, layout: TubeMapLayout): TubeMapColumn[] {
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const byOrder = groupBy(drawnNodes(layout), node => node.order)
  const columns: TubeMapColumn[] = []
  let end = -Infinity
  for (const order of [...byOrder.keys()].sort((a, b) => a - b)) {
    const nodes = byOrder.get(order)!
    let bp0 = Infinity
    let bp1 = -Infinity
    for (const node of nodes) {
      const graphNode = nodeById.get(node.name)
      if (graphNode && isBackbone(graphNode)) {
        bp0 = Math.min(bp0, graphNode.stable.start)
        bp1 = Math.max(bp1, graphNode.stable.start + graphNode.length)
      }
    }
    if (bp0 === Infinity) {
      bp0 = bp1 = end
    }
    if (bp0 < end) {
      bp0 = end
      bp1 = Math.max(end, bp1)
    }
    end = Math.max(end, bp1)
    columns.push({
      order,
      x0: nodes.reduce((least, n) => Math.min(least, n.x), Infinity),
      x1: nodes.reduce(
        (most, n) => Math.max(most, n.x + n.pixelWidth),
        -Infinity,
      ),
      bp0,
      bp1,
    })
  }
  // columns before the first backbone node take its start
  const first = columns.find(c => c.bp0 !== -Infinity)
  for (const column of columns) {
    if (column.bp0 === -Infinity) {
      column.bp0 = column.bp1 = first?.bp0 ?? 0
    }
  }
  return columns
}

export function hasTubeMapBackbone(graph: Graph) {
  return hasTubeMapPaths(graph) && hasOneContigBackbone(graph)
}

/**
 * The tube map along the reference as the resolved spec draws it, as
 * `tubeMapLayout` does
 *
 * @category The graph spec
 */
export function tubeMapReferenceLayout(
  graph: Graph,
  spec: ResolvedGraphSpec = {},
  o: TubeMapOptions = {},
): LayoutResult | undefined {
  const run = hasTubeMapBackbone(graph) ? runTubeMap(graph, spec, o) : undefined
  if (!run) {
    return undefined
  }
  const { layout, ...drawing } = run
  const columns = tubeMapColumns(drawing.graph, layout)
  const byOrder = new Map(columns.map(c => [c.order, c]))
  const yOffset = layout.bounds.minY
  const nodePositions: Record<string, NodeSegment[]> = {}
  for (const node of drawnNodes(layout)) {
    const column = byOrder.get(node.order)!
    nodePositions[node.name] = centreline(node, yOffset, column.bp0, column.bp1)
  }
  return {
    nodePositions,
    tubeMap: { layout, yOffset, columns, ...drawing },
    referenceAxis: true,
    pixelRows: true,
    extent: extentOf(layout, yOffset),
  }
}
