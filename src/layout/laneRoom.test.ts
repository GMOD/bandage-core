import { MIN_WALK_LANE_PX } from '../nodeWidths'
import { ASSUMED_FIT, fitRoom } from './fitAssumptions'
import { roomBesideLanes } from './laneRoom'

import type { Graph, GraphNode, NodeSegment } from '../types'

const node = (id: string, rank: number, start: number): GraphNode => ({
  id: `${id}+`,
  name: id,
  length: 100,
  depth: 1,
  stable: { refName: rank === 0 ? 'chr1' : 'alt', start, rank },
})

const flat = (x0: number, x1: number, y: number): NodeSegment[] => [
  { x: x0, y },
  { x: (x0 + x1) / 2, y },
  { x: x1, y },
]

// A reference of 30 nodes along y = 0, 3000 units wide, the walk `alt`
// leaving it for an arm of its own in place of the eleventh node
function detour(armY: number) {
  const reference = Array.from({ length: 30 }, (_, i) =>
    node(`r${i}`, 0, i * 100),
  )
  const arm = node('arm', 1, 1000)
  const positions: Record<string, NodeSegment[]> = {
    ...Object.fromEntries(
      reference.map((n, i) => [n.id, flat(i * 100, i * 100 + 100, 0)]),
    ),
    [arm.id]: flat(1000, 1100, armY),
  }
  const ids = reference.map(n => n.id)
  const graph: Graph = {
    name: 'g',
    nodes: [...reference, arm],
    edges: [],
    referencePath: 'ref#0#chr1',
    paths: [
      { name: 'ref#0#chr1', nodeIds: ids },
      {
        name: 'alt#1#chr1',
        nodeIds: [...ids.slice(0, 10), arm.id, ...ids.slice(11)],
      },
    ],
  }
  const extent = { minX: 0, minY: armY, maxX: 3000, maxY: 0 }
  return { graph, positions, arm, extent }
}

// px per layout unit at the assumed fit, for a drawing 3000 units wide
const PX = fitRoom(ASSUMED_FIT).width / 3000

// the band on the reference node the arm runs beside carries one lane, as
// does the arm: half a node each, as wide as a lane, and a lane's gap
const NEED_PX = 3 + MIN_WALK_LANE_PX + 3

const shown = { walks: ['ref#0#chr1', 'alt#1#chr1'] }

test('an arm a shown walk takes beside the band, nearer than its lanes allow, is laid a lane gap clear of the band, and its shape kept', () => {
  const { graph, positions, arm, extent } = detour(4)
  const out = roomBesideLanes(graph, positions, extent, ASSUMED_FIT, shown)
  for (const p of out[arm.id]!) {
    expect(p.y * PX).toBeGreaterThanOrEqual(NEED_PX - 1e-6)
    expect(p.y * PX).toBeLessThan(NEED_PX + MIN_WALK_LANE_PX)
  }
  expect(out[arm.id]!.map(p => p.x)).toEqual([1000, 1050, 1100])
  for (const n of graph.nodes.filter(other => other.id !== arm.id)) {
    expect(out[n.id]).toBe(positions[n.id])
  }
})

test('an arm lying on the band goes to the side its walk’s lane runs on in the band', () => {
  const { graph, positions, arm, extent } = detour(-1)
  const out = roomBesideLanes(graph, positions, extent, ASSUMED_FIT, shown)
  for (const p of out[arm.id]!) {
    expect(p.y * PX).toBeGreaterThanOrEqual(NEED_PX - 1e-6)
  }
})

test('an arm already clear of the band, or one no shown walk takes, stays where the layout put it', () => {
  const clear = detour(2 * (NEED_PX / PX))
  expect(
    roomBesideLanes(
      clear.graph,
      clear.positions,
      clear.extent,
      ASSUMED_FIT,
      shown,
    ),
  ).toBe(clear.positions)
  const near = detour(4)
  const out = roomBesideLanes(
    near.graph,
    near.positions,
    near.extent,
    ASSUMED_FIT,
    {
      walks: ['ref#0#chr1'],
    },
  )
  expect(out[near.arm.id]).toBe(near.positions[near.arm.id])
})

test('an arm the push would carry onto another stretch of the band stays put', () => {
  const { graph, positions, arm, extent } = detour(4)
  const between = (NEED_PX / PX) * 0.8
  const folded = {
    ...positions,
    ...Object.fromEntries(
      [-3, -2, -1, 1, 2, 3].map((k, i) => [
        `r${20 + i}+`,
        flat(1000, 1100, k * between),
      ]),
    ),
  }
  const out = roomBesideLanes(graph, folded, extent, ASSUMED_FIT, shown)
  expect(out[arm.id]).toBe(positions[arm.id])
})

test('with no walks shown, or none the graph holds, nothing moves', () => {
  const { graph, positions, extent } = detour(4)
  expect(roomBesideLanes(graph, positions, extent, ASSUMED_FIT)).toBe(positions)
  expect(
    roomBesideLanes(graph, positions, extent, ASSUMED_FIT, {
      walks: ['other#1#chr1'],
    }),
  ).toBe(positions)
  const plain = { ...graph, paths: undefined }
  expect(roomBesideLanes(plain, positions, extent, ASSUMED_FIT, shown)).toBe(
    positions,
  )
})
