import { isBackbone } from '../anchoredNodes'
import { NODE_PX, depthSqrtScale } from '../grammar/channels'
import { compileWidthScale } from '../grammar/scale'
import { MIN_WALKS_PX, meanDepth } from '../nodeWidths'
import { disjointSets } from '../util/disjointSets'
import { groupBy, pushTo } from '../util/groups'
import { ASSUMED_FIT, fitRoom } from './fitAssumptions'

import type { Graph, GraphNode, NodeSegment } from '../types'
import type { FitSize } from './fitAssumptions'

type Positions = Record<string, NodeSegment[]>

interface Extent {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

interface Point {
  x: number
  y: number
}

interface Segment {
  a: Point
  b: Point
}

const GAP_PX = 2

const EPSILON = 1e-9

function isReference(node: GraphNode) {
  return isBackbone(node) && !node.placeholder
}

// The width a node of each depth draws at by depth, the sqrt scale the
// resolver gives a by-depth width at the node width core ships, or by walks
// where its floor there is wider, or that width where no node has a depth
function depthWidthPx(graph: Graph) {
  const mean = meanDepth(graph)
  const px = compileWidthScale(depthSqrtScale(mean, NODE_PX))
  return (node: GraphNode) =>
    mean > 0 ? Math.max(px(node.depth), MIN_WALKS_PX) : NODE_PX
}

function widest(nodes: GraphNode[], px: (node: GraphNode) => number) {
  let most = 0
  for (const node of nodes) {
    most = Math.max(most, px(node) / 2)
  }
  return most
}

// The px the middle of a line stands from the middle of the reference where
// their ink is GAP_PX apart, each at its widest
export function clearancePx(graph: Graph) {
  const px = depthWidthPx(graph)
  return (
    widest(graph.nodes.filter(isReference), px) +
    widest(
      graph.nodes.filter(n => !isReference(n)),
      px,
    ) +
    GAP_PX
  )
}

export function fitScale(extent: Extent, fit: FitSize) {
  if (fit.pxPerUnit !== undefined) {
    return fit.pxPerUnit
  }
  const room = fitRoom(fit)
  const w = extent.maxX - extent.minX
  const h = extent.maxY - extent.minY
  return Math.min(
    w > 0 ? room.width / w : Infinity,
    h > 0 ? room.height / h : Infinity,
  )
}

// where on `s` its point nearest `p` lies, from 0 at `s.a` to 1 at `s.b`
function alongNearest(s: Segment, p: Point) {
  const dx = s.b.x - s.a.x
  const dy = s.b.y - s.a.y
  const length2 = dx * dx + dy * dy
  return length2 > 0
    ? Math.max(
        0,
        Math.min(1, ((p.x - s.a.x) * dx + (p.y - s.a.y) * dy) / length2),
      )
    : 0
}

function distanceTo(s: Segment, p: Point) {
  const u = alongNearest(s, p)
  return Math.hypot(
    p.x - (s.a.x + u * (s.b.x - s.a.x)),
    p.y - (s.a.y + u * (s.b.y - s.a.y)),
  )
}

function nearestOn(s: Segment, p: Point) {
  const dx = s.b.x - s.a.x
  const dy = s.b.y - s.a.y
  const u = alongNearest(s, p)
  const q = { x: s.a.x + u * dx, y: s.a.y + u * dy }
  const length = Math.sqrt(dx * dx + dy * dy)
  const normal =
    length > 0 ? { x: -dy / length, y: dx / length } : { x: 0, y: 1 }
  return { q, normal, d: Math.hypot(p.x - q.x, p.y - q.y) }
}

function cellKey(gx: number, gy: number) {
  return `${gx},${gy}`
}

function referenceIndex(segments: Segment[], cell: number) {
  const grid = new Map<string, Segment[]>()
  for (const s of segments) {
    const x0 = Math.floor(Math.min(s.a.x, s.b.x) / cell)
    const x1 = Math.floor(Math.max(s.a.x, s.b.x) / cell)
    const y0 = Math.floor(Math.min(s.a.y, s.b.y) / cell)
    const y1 = Math.floor(Math.max(s.a.y, s.b.y) / cell)
    for (let gx = x0; gx <= x1; gx++) {
      for (let gy = y0; gy <= y1; gy++) {
        pushTo(grid, cellKey(gx, gy), s)
      }
    }
  }
  // the cells around a point hold every segment within a cell of it
  return (p: Point, reach = cell) => {
    let nearest: Segment | undefined
    let least = reach
    const gx0 = Math.floor(p.x / cell)
    const gy0 = Math.floor(p.y / cell)
    for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) {
      for (let gy = gy0 - 1; gy <= gy0 + 1; gy++) {
        for (const s of grid.get(cellKey(gx, gy)) ?? []) {
          const d = distanceTo(s, p)
          if (d < least) {
            least = d
            nearest = s
          }
        }
      }
    }
    return nearest && nearestOn(nearest, p)
  }
}

function movedOut(
  p: NodeSegment,
  hit: ReturnType<typeof nearestOn>,
  side: number,
  d: number,
) {
  const { q, normal } = hit
  const along =
    hit.d > EPSILON
      ? { x: (p.x - q.x) / hit.d, y: (p.y - q.y) / hit.d }
      : { x: normal.x * side, y: normal.y * side }
  const across = (along.x * normal.x + along.y * normal.y) * side
  const out =
    across < 0
      ? {
          x: along.x - 2 * across * normal.x * side,
          y: along.y - 2 * across * normal.y * side,
        }
      : along
  return { ...p, x: q.x + out.x * d, y: q.y + out.y * d }
}

// The nodes off the reference in the pieces links join them into, a piece that
// stands out of the reference's ink left out: it runs down to the reference at
// its feet, and moved off it there it hung on the bare links
function piecesInInk(
  graph: Graph,
  off: GraphNode[],
  standsOut: (node: GraphNode) => boolean,
) {
  const { find, join } = disjointSets<string>()
  const ids = new Set(off.map(n => n.id))
  for (const { from, to } of graph.edges) {
    if (ids.has(from) && ids.has(to)) {
      join(from, to)
    }
  }
  return [...groupBy(off, n => find(n.id)).values()]
    .filter(piece => !piece.some(standsOut))
    .flat()
}

// Every piece off the reference that would lie in the reference's ink laid
// clear of it, at the fit to `fit`: widths are screen px and positions layout units, so the gap is
// sized for the pane the host fits the drawing into, and a larger pane or a
// closer zoom only widens it. A point within the clearance moves out by it. A node lying across the line goes to the side
// most of it is on. A node the push would carry into another stretch of the
// reference's ink, where the drawing folds back on itself, stays put.
export function clearOfReference(
  graph: Graph,
  positions: Positions,
  extent: Extent,
  fit: FitSize = ASSUMED_FIT,
): Positions {
  const drawn = graph.nodes.filter(n => (positions[n.id]?.length ?? 0) > 0)
  const reference = drawn.filter(isReference)
  const off = drawn.filter(n => !isReference(n))
  const clearance = clearancePx(graph) / fitScale(extent, fit)
  const landing = clearance * (1 - 1e-6)
  const pushed: Positions = { ...positions }
  if (reference.length > 0 && off.length > 0 && clearance > 0) {
    const segments = reference.flatMap(node => {
      const line = positions[node.id]!
      return line.length === 1
        ? [{ a: line[0]!, b: line[0]! }]
        : line.slice(1).map((b, i) => ({ a: line[i]!, b }))
    })
    const nearest = referenceIndex(segments, clearance)
    const standsOut = (node: GraphNode) =>
      positions[node.id]!.some(p => !nearest(p, landing))
    for (const node of piecesInInk(graph, off, standsOut)) {
      const line = positions[node.id]!
      const hits = line.map(p => nearest(p))
      let lean = 0
      hits.forEach((hit, i) => {
        lean += hit
          ? (line[i]!.x - hit.q.x) * hit.normal.x +
            (line[i]!.y - hit.q.y) * hit.normal.y
          : 0
      })
      const side = lean < 0 ? -1 : 1
      const moved = line.map((p, i) => {
        const hit = hits[i]
        return hit ? movedOut(p, hit, side, hit.d + clearance) : p
      })
      const clear = (p: Point) => !nearest(p, landing)
      pushed[node.id] = moved.every(
        (p, i) =>
          clear(p) &&
          (i === 0 ||
            clear({
              x: (p.x + moved[i - 1]!.x) / 2,
              y: (p.y + moved[i - 1]!.y) / 2,
            })),
      )
        ? moved
        : line
    }
  }
  return pushed
}
