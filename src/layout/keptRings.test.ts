import { KEPT_ARCH } from './keptArches'
import { deletionLike, keptRings, keptSites } from './keptRings'

import type { Graph, NodeSegment } from '../types'

const node = (id: string, length: number, start: number, rank = 0) => ({
  id,
  name: id,
  length,
  depth: 1,
  stable: { refName: 'chr1', start, rank },
})

// 1 Mb of reference over 1000 layout units, 1 unit a px: an insertion of
// 60 kb at 400 kb, 60 px to scale but under a 20 px ring's 63 px round; one
// of 30 kb whose own nodes, two, are each under a px; and a 1 bp allele
// bypassing 100 kb from 700 to 800 kb, a deletion
const graph: Graph = {
  name: 'kept',
  nodes: [
    node('r0', 400_000, 0),
    node('r1', 300_000, 400_000),
    node('r2', 100_000, 700_000),
    node('r3', 200_000, 800_000),
    node('ins', 60_000, 0, 1),
    node('a', 20_000, 0, 2),
    node('b', 10_000, 20_000, 2),
    node('del', 1, 0, 3),
  ],
  edges: [
    { from: 'r0', to: 'r1' },
    { from: 'r1', to: 'r2' },
    { from: 'r2', to: 'r3' },
    { from: 'r0', to: 'ins' },
    { from: 'ins', to: 'r1' },
    { from: 'r1', to: 'a' },
    { from: 'a', to: 'b' },
    { from: 'b', to: 'r2' },
    { from: 'r1', to: 'del' },
    { from: 'del', to: 'r3' },
  ],
}
const line = (x0: number, x1: number, y = 0): NodeSegment[] => [
  { x: x0, y },
  { x: x1, y },
]
const positions = {
  r0: line(0, 400),
  r1: line(400, 700),
  r2: line(700, 800),
  r3: line(800, 1000),
  ins: line(395, 405, 20),
  a: line(698, 699, 3),
  b: line(699, 700, 3),
  del: line(740, 760, 30),
}

test('a kept site is a deletion where its own bp are under half the reference between where it lands', () => {
  const sites = keptSites(graph, 'chr1').map(s => [
    s.nodes,
    s.lo,
    s.hi,
    deletionLike(s),
  ])
  expect(sites).toContainEqual([['ins'], 400_000, 400_000, false])
  expect(sites).toContainEqual([['a', 'b'], 700_000, 700_000, false])
  expect(sites).toContainEqual([['del'], 700_000, 800_000, true])
})

test('after layout a kept deletion is drawn with its nodes at the top of an arch over the middle of where it lands', () => {
  const out = keptRings(graph, positions, new Set(), 1)
  expect(out.del).toEqual([
    { x: 750, y: -KEPT_ARCH.risePx },
    { x: 750, y: -KEPT_ARCH.risePx },
  ])
  expect(out.ins).toBe(positions.ins)
  // what keptArches arched already keeps its place
  expect(keptRings(graph, positions, new Set(['del']), 1).del).toBe(
    positions.del,
  )
})
