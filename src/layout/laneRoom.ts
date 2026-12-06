import { MIN_WALK_LANE_PX } from '../nodeWidths'
import { pathOrigin } from '../pathAnchoring'
import { ASSUMED_FIT } from './fitAssumptions'
import {
  depthWidthPx,
  fitScale,
  isReference,
  movedOut,
  referenceIndex,
} from './referenceClearance'

import type { Graph, GraphNode, NodeSegment } from '../types'
import type { FitSize } from './fitAssumptions'
import type { Extent } from './referenceClearance'

type Positions = Record<string, NodeSegment[]>

interface Point {
  x: number
  y: number
}

// The walks a host draws as lanes, which the layout leaves room beside the
// reference's band for
export interface ShownWalks {
  // as the spec's walks name them
  walks: readonly string[]
  // the narrowest a lane is drawn, in px
  lanePx?: number
}

// how far past the band's edge, in px, a lane beside it runs: a lane's width,
// which an exon's outline round the band fits inside
const GAP_PX = MIN_WALK_LANE_PX

// how many times a node is pushed again where a push left it near another
// stretch of the band, as on the inside of a bend
const PASSES = 3

// how near the band, as a share of the room a node needs, the middle of a
// step between two of its points may come: a step round the outside of a bend
// cuts in, and one that crosses another stretch of the band comes nearer
const CHORD_SHARE = 0.5

export const shownWalksKey = (shown: ShownWalks | undefined) =>
  shown ? `${shown.walks.join('\n')}|${shown.lanePx ?? ''}` : ''

// How many of the shown walks each node carries, how many lanes they make,
// and which side of the band each node's walks run on: the spec's names
// matched to the graph's walks as the resolver's walkNamesMatched matches
// them, a name in full or the one walk it begins, in the lift's
// order, the reference first, each lane laid toward the left of the
// reference's way the further down that order it comes
function lanesOf(graph: Graph, shown: ShownWalks) {
  const held = new Set((graph.paths ?? []).map(p => pathOrigin(p.name).name))
  const matched = shown.walks.flatMap(name => {
    const origin = pathOrigin(name).name
    const begun = [...held].filter(h => h.startsWith(`${name}#`))
    return held.has(origin) ? [origin] : begun.length === 1 ? begun : []
  })
  const order = [
    ...new Set(
      matched.sort(
        (a, b) =>
          Number(b === graph.referencePath) - Number(a === graph.referencePath),
      ),
    ),
  ]
  const slot = new Map(
    order.map((origin, i) => [origin, i - (order.length - 1) / 2]),
  )
  const walksOn = new Map<string, Set<string>>()
  for (const path of graph.paths ?? []) {
    const origin = pathOrigin(path.name).name
    if (slot.has(origin)) {
      for (const id of path.nodeIds) {
        const on = walksOn.get(id) ?? new Set<string>()
        on.add(origin)
        walksOn.set(id, on)
      }
    }
  }
  return {
    count: order.length,
    on: (id: string) => walksOn.get(id)?.size ?? 0,
    side: (id: string) =>
      Math.sign(
        [...(walksOn.get(id) ?? [])].reduce(
          (sum, origin) => sum + slot.get(origin)!,
          0,
        ),
      ),
  }
}

// how far a point `d` from the band moves out to clear `need`, keeping the
// order of the points within `fade` beyond it
const pushedTo = (d: number, need: number, fade: number) =>
  d < need + fade ? need + (fade * d) / (need + fade) : d

const widest = (halves: number[]) => halves.reduce((a, b) => Math.max(a, b), 0)

// Every node off the reference whose lanes would touch the band of lanes on
// the reference nodes beside it, laid a lane's width clear of the band's
// edge, at the fit to `fit` as clearOfReference sizes its gap. The band is
// as wide as the shown walks on each reference node pack, and the node as
// wide as its own; a node already that far off stays where it is, so this
// only ever pushes out, and a node no shown walk takes is drawn faded under
// the lanes and stays too. Nodes linked to each other move as one run: to
// the side their walks' lanes run on in the band where all of the run lies
// on the band, so the lanes leave it without crossing the others, else to the
// side most of the run is on. A run the push would carry into another stretch
// of the band stays put. With no walks shown nothing moves.
export function roomBesideLanes(
  graph: Graph,
  positions: Positions,
  extent: Extent,
  fit: FitSize = ASSUMED_FIT,
  shown?: ShownWalks,
): Positions {
  const lanes = shown && lanesOf(graph, shown)
  const drawn = graph.nodes.filter(n => (positions[n.id]?.length ?? 0) > 0)
  const reference = drawn.filter(isReference)
  const off = drawn.filter(n => !isReference(n))
  return lanes && lanes.count > 0 && reference.length > 0 && off.length > 0
    ? spaced(graph, positions, reference, off, {
        scale: fitScale(extent, fit),
        ...lanes,
        lanePx: shown.lanePx ?? MIN_WALK_LANE_PX,
      })
    : positions
}

function spaced(
  graph: Graph,
  positions: Positions,
  reference: GraphNode[],
  off: GraphNode[],
  lanes: {
    scale: number
    count: number
    on: (id: string) => number
    side: (id: string) => number
    lanePx: number
  },
) {
  const { scale, count, on, lanePx } = lanes
  const widthPx = depthWidthPx(graph)
  const half = (node: GraphNode) => {
    const width = widthPx(node)
    return (
      Math.max(width, on(node.id) * Math.max(width / count, lanePx)) / 2 / scale
    )
  }
  const segments = reference.flatMap(node => {
    const line = positions[node.id]!
    const h = half(node)
    return line.length === 1
      ? [{ a: line[0]!, b: line[0]!, half: h }]
      : line.slice(1).map((b, i) => ({ a: line[i]!, b, half: h }))
  })
  const gap = GAP_PX / scale
  const reach =
    widest(segments.map(s => s.half)) +
    gap +
    widest(off.filter(node => on(node.id) > 0).map(half))
  const nearest = referenceIndex(segments, reach, reach)
  type Hit = NonNullable<ReturnType<typeof nearest>>
  const needOf = (node: GraphNode) => {
    const own = half(node)
    return (hit: Hit) => hit.segment.half + gap + own
  }
  const crowded = off
    .filter(node => on(node.id) > 0)
    .flatMap(node => {
      const need = needOf(node)
      const line = positions[node.id]!
      const hits = line.map(nearest)
      return hits.some(hit => hit && hit.d < need(hit) * (1 - 1e-6))
        ? [
            {
              node,
              line,
              hits,
              need,
              onBand: hits.every(hit => hit && hit.d < need(hit)),
              lean: hits.reduce(
                (sum, hit, i) =>
                  sum +
                  (hit
                    ? (line[i]!.x - hit.q.x) * hit.normal.x +
                      (line[i]!.y - hit.q.y) * hit.normal.y
                    : 0),
                0,
              ),
            },
          ]
        : []
    })
  const sides = groupSides(
    graph,
    crowded.map(c => ({
      id: c.node.id,
      lean: c.lean,
      lanes: c.onBand ? lanes.side(c.node.id) : undefined,
    })),
  )
  const placed = crowded.map(({ node, line, hits, need }) => {
    const { side, turned, group } = sides.get(node.id)!
    const within = (p: Point, share: number) => {
      const hit = nearest(p)
      return hit && hit.d < need(hit) * share ? hit : undefined
    }
    const near = (p: Point) => within(p, 1 - 1e-6)
    let out = line.map((p, i) => {
      const hit = hits[i]
      return hit && hit.d < need(hit) + gap
        ? movedOut(
            p,
            hit,
            side,
            pushedTo(hit.d, need(hit), gap),
            turned ? Infinity : need(hit),
          )
        : p
    })
    let nears = out.map(near)
    for (let pass = 1; pass < PASSES && nears.some(Boolean); pass++) {
      out = out.map((p, i) => {
        const hit = nears[i]
        return hit ? movedOut(p, hit, side, need(hit), need(hit)) : p
      })
      nears = out.map(near)
    }
    const clear = out.every(
      (p, i) =>
        !nears[i] &&
        (i === 0 ||
          !within(
            { x: (p.x + out[i - 1]!.x) / 2, y: (p.y + out[i - 1]!.y) / 2 },
            CHORD_SHARE,
          )),
    )
    return { id: node.id, out, clear, group }
  })
  const stuck = new Set(placed.filter(p => !p.clear).map(p => p.group))
  const moved = placed.filter(p => !stuck.has(p.group))
  return moved.length > 0
    ? {
        ...positions,
        ...Object.fromEntries(moved.map(p => [p.id, p.out])),
      }
    : positions
}

// The side of the band each crowded node goes to, and the run it is in: one
// side for each run of crowded nodes linked to each other, so a run never
// crosses the band partway along: the side its walks' lanes run on where every node of the run lies on
// the band all along and the lanes lean one way, `turned` then, since what
// lies on the wrong side crosses over; else the side most of the run is on
function groupSides(
  graph: Graph,
  crowded: readonly { id: string; lean: number; lanes?: number }[],
) {
  const root = new Map(crowded.map(c => [c.id, c.id]))
  const find = (id: string) => {
    let at = id
    while (root.get(at) !== at) {
      at = root.get(at)!
    }
    return at
  }
  for (const edge of graph.edges) {
    if (root.has(edge.from) && root.has(edge.to)) {
      root.set(find(edge.from), find(edge.to))
    }
  }
  const groups = new Map<
    string,
    { lean: number; lanes: number; all: boolean }
  >()
  for (const c of crowded) {
    const key = find(c.id)
    const group = groups.get(key) ?? { lean: 0, lanes: 0, all: true }
    groups.set(key, {
      lean: group.lean + c.lean,
      lanes: group.lanes + (c.lanes ?? 0),
      all: group.all && c.lanes !== undefined,
    })
  }
  return new Map(
    crowded.map(c => {
      const { lean, lanes, all } = groups.get(find(c.id))!
      const turned = all && lanes !== 0
      return [
        c.id,
        {
          side: turned ? Math.sign(lanes) : lean < 0 ? -1 : 1,
          turned,
          group: find(c.id),
        },
      ]
    }),
  )
}
