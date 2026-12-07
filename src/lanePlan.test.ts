import { lanePlan } from './lanePlan'

import type { Graph, GraphNode } from './types'

const node = (id: string, length: number, start?: number): GraphNode => ({
  id,
  name: id,
  length,
  depth: 1,
  ...(start === undefined
    ? {}
    : { stable: { refName: 'chr1', start, rank: 0 } }),
})

// fifty reference nodes of 100 bp; `snp` replaces r3 with a 1 bp allele,
// `arm` replaces r8 to r13 with a 600 bp arm of its own
const reference = Array.from({ length: 50 }, (_, i) =>
  node(`r${i}`, 100, i * 100),
)
const ids = reference.map(n => n.id)
const graph: Graph = {
  name: 'g',
  nodes: [...reference, node('snp', 1), node('arm', 600)],
  edges: [],
}
const along = { route: [ids] }
const snp = { route: [[...ids.slice(0, 3), 'snp', ...ids.slice(4)]] }
const arm = { route: [[...ids.slice(0, 8), 'arm', ...ids.slice(14)]] }

test('a walk away on a long arm gives its lane up, and the walks left close up, keeping their order', () => {
  const plan = lanePlan(graph, [along, arm, along])!
  expect([...plan.get('r0')!]).toEqual([
    [0, -1],
    [1, 0],
    [2, 1],
  ])
  expect([...plan.get('r10')!]).toEqual([
    [0, -0.5],
    [2, 0.5],
  ])
  expect([...plan.get('arm')!]).toEqual([[1, 0]])
})

test('a walk away on a site keeps its lane, and no other lane moves', () => {
  const plan = lanePlan(graph, [along, snp, along])!
  for (const id of ['r2', 'r3', 'r4']) {
    expect([...plan.get(id)!]).toEqual([
      [0, -1],
      [1, 0],
      [2, 1],
    ])
  }
  expect([...plan.get('snp')!]).toEqual([[1, 0]])
  const outer = lanePlan(graph, [along, along, snp])!
  expect(outer.get('snp')!.get(2)).toBe(1)
})

test('with no reference there is nothing to plan the lanes along', () => {
  const plain = {
    ...graph,
    nodes: graph.nodes.map(n => ({ ...n, stable: undefined })),
  }
  expect(lanePlan(plain, [along, arm])).toBeUndefined()
})
