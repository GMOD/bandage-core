import { isBackbone } from '../anchoredNodes'
import { strandSides } from '../util/geometry'

import type { Graph, GraphEdge, NodeSegment } from '../types'

type Side = 'start' | 'end'

interface Neighbour {
  id: string
  side: Side
  passes: number
}

// Each segment of a node's line is drawn as this many pieces of its curve
export const CURVE_PIECES = 6

const sideKey = (id: string, side: Side) => `${side}:${id}`

// The two node ends a link joins, read as the layout draws each node, start
// to end in its id's own strand
function linkSides(edge: GraphEdge) {
  const sides = strandSides(edge)
  return [
    { id: edge.from, side: sides.from },
    { id: edge.to, side: sides.to },
  ] as const
}

function neighboursOf(graph: Graph) {
  const byEnd = new Map<string, Neighbour[]>()
  for (const edge of graph.edges) {
    const [a, b] = linkSides(edge)
    const passes = edge.passes ?? 0
    for (const [here, there] of [
      [a, b],
      [b, a],
    ] as const) {
      const key = sideKey(here.id, here.side)
      const list = byEnd.get(key) ?? []
      list.push({ id: there.id, side: there.side, passes })
      byEnd.set(key, list)
    }
  }
  return byEnd
}

const endPoint = (line: readonly NodeSegment[], side: Side) =>
  side === 'start' ? line[0] : line.at(-1)

const reflect = (about: NodeSegment, from: NodeSegment) => ({
  x: 2 * about.x - from.x,
  y: 2 * about.y - from.y,
})

function turnAt(a: NodeSegment, b: NodeSegment, c: NodeSegment) {
  const u = Math.atan2(b.y - a.y, b.x - a.x)
  const v = Math.atan2(c.y - b.y, c.x - b.x)
  const t = Math.abs(v - u)
  return t > Math.PI ? 2 * Math.PI - t : t
}

// The point past a node's end its curve heads for: the end of the neighbour
// most haplotypes take there, the straightest on a tie, else the line's own
// last step carried on
function beyond(
  line: readonly NodeSegment[],
  side: Side,
  neighbours: readonly Neighbour[] | undefined,
  positions: Record<string, NodeSegment[]>,
) {
  const here = endPoint(line, side)!
  const inner = side === 'start' ? line[1]! : line.at(-2)!
  let best: { point: NodeSegment; passes: number; turn: number } | undefined
  for (const n of neighbours ?? []) {
    const other = positions[n.id]
    const point = other && endPoint(other, n.side)
    if (point) {
      const turn = turnAt(inner, here, point)
      if (
        !best ||
        n.passes > best.passes ||
        (n.passes === best.passes && turn < best.turn)
      ) {
        best = { point, passes: n.passes, turn }
      }
    }
  }
  return best?.point ?? reflect(here, inner)
}

// the centripetal knot interval: the square root of the distance
const knot = (a: NodeSegment, b: NodeSegment) =>
  Math.max(Math.sqrt(Math.hypot(b.x - a.x, b.y - a.y)), 1e-6)

// Centripetal Catmull-Rom between p1 and p2 at u in [0, 1], in Barry and
// Goldman's form: it passes through every point and makes no cusp or loop
// within a segment however unevenly the points are spaced
function catmullRom(
  p0: NodeSegment,
  p1: NodeSegment,
  p2: NodeSegment,
  p3: NodeSegment,
  u: number,
) {
  const t1 = knot(p0, p1)
  const t2 = t1 + knot(p1, p2)
  const t3 = t2 + knot(p2, p3)
  const t = t1 + (t2 - t1) * u
  const mix = (a: NodeSegment, b: NodeSegment, ta: number, tb: number) => ({
    x: (a.x * (tb - t) + b.x * (t - ta)) / (tb - ta),
    y: (a.y * (tb - t) + b.y * (t - ta)) / (tb - ta),
  })
  const a1 = mix(p0, p1, 0, t1)
  const a2 = mix(p1, p2, t1, t2)
  const a3 = mix(p2, p3, t2, t3)
  return mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2)
}

function curveThrough(
  line: readonly NodeSegment[],
  before: NodeSegment,
  after: NodeSegment,
) {
  const points = [before, ...line, after]
  const curve: NodeSegment[] = []
  for (let i = 1; i + 2 < points.length; i++) {
    for (let k = 0; k < CURVE_PIECES; k++) {
      curve.push(
        k === 0
          ? { ...points[i]! }
          : catmullRom(
              points[i - 1]!,
              points[i]!,
              points[i + 1]!,
              points[i + 2]!,
              k / CURVE_PIECES,
            ),
      )
    }
  }
  curve.push({ ...line.at(-1)! })
  return curve
}

// A force layout's node lines drawn as one smooth curve along each route: a
// line passes through every point the layout placed and keeps its two ends,
// so links, marks and hit tests meet it where they met the layout, and at
// each end it heads for the neighbour most haplotypes take, so a thread
// bends through a join rather than turning a corner at it. The layout is
// unchanged; every segment becomes CURVE_PIECES pieces. Where the layout holds
// the reference level, `level`, its nodes carry straight on at their ends: one
// heading for an insertion most haplotypes have dipped toward it, and its exons
// with it.
export function smoothPositions(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  { level = false }: { level?: boolean } = {},
) {
  const byEnd = neighboursOf(graph)
  const held = new Set(
    level ? graph.nodes.filter(isBackbone).map(n => n.id) : [],
  )
  const neighboursAt = (id: string, side: Side) =>
    held.has(id) ? undefined : byEnd.get(sideKey(id, side))
  return Object.fromEntries(
    Object.entries(positions).map(([id, line]) => [
      id,
      line.length < 2
        ? line.map(p => ({ ...p }))
        : curveThrough(
            line,
            beyond(line, 'start', neighboursAt(id, 'start'), positions),
            beyond(line, 'end', neighboursAt(id, 'end'), positions),
          ),
    ]),
  )
}
