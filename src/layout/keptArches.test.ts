import { maxOf, minOf } from '../util/minMax'
import { ASSUMED_FIT, fitRoom } from './fitAssumptions'
import { KEPT_ARCH, keptArches, keptSiteArches } from './keptArches'

import type { Graph, NodeSegment } from '../types'

const node = (id: string, start: number, rank = 0) => ({
  id,
  name: id,
  length: 1000,
  depth: 1,
  stable: { refName: 'chr1', start, rank },
})

// a reference 1000 layout units long, laid along y = 0 across the pane
const graph: Graph = {
  name: 'arches',
  nodes: [node('r0', 0), node('r1', 1000), node('a', 0, 1)],
  edges: [
    { from: 'r0', to: 'r1' },
    { from: 'r0', to: 'r1' },
    { from: 'r0', to: 'a' },
    { from: 'a', to: 'r1' },
  ],
}
const positions: Record<string, NodeSegment[]> = {
  r0: [
    { x: 0, y: 0 },
    { x: 500, y: 0 },
  ],
  r1: [
    { x: 500, y: 0 },
    { x: 1000, y: 0 },
  ],
  a: [
    { x: 500, y: 3 },
    { x: 501, y: 3 },
  ],
}
const perPx = 1000 / fitRoom(ASSUMED_FIT).width
// a teardrop the engine stands on its feet: 4 px wide, 9 px tall, under
const teardrop = [
  { x: 500, y: 0 },
  { x: 498, y: 9 * perPx },
  { x: 502, y: 9 * perPx },
  { x: 500.5, y: 0 },
]
const wide = [
  { x: 100, y: 0 },
  { x: 250, y: -40 },
  { x: 400, y: 0 },
]

test('a kept skip narrower than the arch base draws as an open arch over the reference, and a wider one keeps its course', () => {
  const { deletionRoutes } = keptArches(
    graph,
    positions,
    { 0: teardrop, 1: wide },
    [0, 1],
    [],
    perPx,
  )
  const arch = deletionRoutes[0]!
  const xs = arch.map(p => p.x)
  expect((maxOf(xs) - minOf(xs)) / perPx).toBeCloseTo(KEPT_ARCH.basePx)
  expect(minOf(arch.map(p => p.y)) / perPx).toBeCloseTo(-KEPT_ARCH.risePx)
  expect(arch.every(p => p.y <= 1e-9)).toBe(true)
  expect(arch[0]!.y).toBeCloseTo(0)
  expect(arch.at(-1)!.y).toBeCloseTo(0)
  expect(deletionRoutes[1]).toBe(wide)
})

test('a kept allele under half what it bypasses arches as one, its opening route rising and its closing route falling, its nodes at the top', () => {
  const { deletionRoutes, nodePositions } = keptArches(
    graph,
    positions,
    {
      2: [
        { x: 500, y: 0 },
        { x: 500, y: 2 },
      ],
      3: [
        { x: 501, y: 2 },
        { x: 500.5, y: 0 },
      ],
    },
    [],
    [{ nodes: ['a'], opens: 2, closes: 3 }],
    perPx,
  )
  const up = deletionRoutes[2]!
  const down = deletionRoutes[3]!
  expect(up[0]!.y).toBe(0)
  expect(up.at(-1)).toEqual(down[0])
  expect(down.at(-1)!.y).toBeCloseTo(0)
  expect(up.at(-1)!.y / perPx).toBeCloseTo(-KEPT_ARCH.risePx)
  expect(nodePositions.a![0]).toEqual(up.at(-1))
  expect(nodePositions.r0).toBe(positions.r0)
})

test('a kept allele under half what it bypasses arches over it from foot to foot where it spans more than the base', () => {
  const across = 40 * perPx
  const { deletionRoutes } = keptArches(
    graph,
    positions,
    {
      2: [
        { x: 500, y: 0 },
        { x: 520, y: 30 },
      ],
      3: [
        { x: 520, y: 30 },
        { x: 500 + across, y: 0 },
      ],
    },
    [],
    [{ nodes: ['a'], opens: 2, closes: 3 }],
    perPx,
  )
  const up = deletionRoutes[2]!
  const down = deletionRoutes[3]!
  expect(up[0]!.x).toBeCloseTo(500)
  expect(down.at(-1)!.x).toBeCloseTo(500 + across)
  expect(up.at(-1)!.y / perPx).toBeCloseTo(-KEPT_ARCH.risePx)
})

test('two kept skips side by side each take under the base, so they draw as two arches and not an M', () => {
  // middles 10 px apart
  const at = (x: number) => [
    { x, y: 0 },
    { x: x + 0.5, y: 0 },
  ]
  const { deletionRoutes } = keptArches(
    graph,
    positions,
    { 0: at(500), 1: at(500 + 10 * perPx) },
    [0, 1],
    [],
    perPx,
  )
  const a = deletionRoutes[0]!
  const b = deletionRoutes[1]!
  expect(a.at(-1)!.x).toBeLessThan(b[0]!.x)
})

test('a kept deletion landing three times draws its links as one open arch over its landings, rising from the reference and falling back to it', () => {
  // a 1 bp allele entered from the ends of r0 and r1 and leaving into r2,
  // its node set by keptCapsules at the top over the middle of its landings
  const three: Graph = {
    name: 'three',
    nodes: [node('r0', 0), node('r1', 1000), node('r2', 2000), node('d', 0, 1)],
    edges: [
      { from: 'r0', to: 'r1' },
      { from: 'r1', to: 'r2' },
      { from: 'r0', to: 'd' },
      { from: 'r1', to: 'd' },
      { from: 'd', to: 'r2' },
    ],
  }
  const top = { x: 1500, y: -KEPT_ARCH.risePx }
  const laid = {
    r0: [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ],
    r1: [
      { x: 1000, y: 0 },
      { x: 1001, y: 0 },
    ],
    r2: [
      { x: 1001, y: 0 },
      { x: 2000, y: 0 },
    ],
    d: [top, { ...top }],
  }
  const routes = keptSiteArches(three, laid, {}, new Set(['d']), new Set(), 1)
  // two rising halves and one falling half, from foot to foot of an arch
  // the base wide about the node's place, its top the node's
  expect(routes[2]).toEqual(routes[3])
  expect(routes[2]![0]!.x).toBeCloseTo(1500 - KEPT_ARCH.basePx / 2)
  expect(routes[2]![0]!.y).toBeCloseTo(0)
  expect(routes[2]!.at(-1)!.y).toBeCloseTo(-KEPT_ARCH.risePx)
  expect(routes[4]![0]!.y).toBeCloseTo(-KEPT_ARCH.risePx)
  expect(routes[4]!.at(-1)!.x).toBeCloseTo(1500 + KEPT_ARCH.basePx / 2)
  expect(routes[4]!.at(-1)!.y).toBeCloseTo(0)
  // nor one keptArches arched already
  expect(
    keptSiteArches(three, laid, {}, new Set(['d']), new Set(['d']), 1),
  ).toEqual({})
})
