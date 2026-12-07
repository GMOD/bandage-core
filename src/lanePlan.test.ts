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

// fifty reference nodes of 100 bp, so a walk away for 250 bp or more gives
// its place up; `snp` is a 1 bp allele of r3, `arm` 600 bp in place of r8 to
// r13, and `x` 10 bp
const reference = Array.from({ length: 50 }, (_, i) =>
  node(`r${i}`, 100, i * 100),
)
const ids = reference.map(n => n.id)
const graph: Graph = {
  name: 'g',
  nodes: [...reference, node('snp', 1), node('arm', 600), node('x', 10)],
  edges: [],
}
const along = { route: [ids] }
const snp = { route: [[...ids.slice(0, 3), 'snp', ...ids.slice(4)]] }
const arm = { route: [[...ids.slice(0, 8), 'arm', ...ids.slice(14)]] }
const plan = (...walks: { route: string[][] }[]) => lanePlan(graph, walks)!
const at = (walks: ReturnType<typeof plan>, id: string) => [
  ...walks.slots.get(id)!,
]

test('a walk away on a long arm gives its lane up, and the walks left close up, keeping their order', () => {
  const p = plan(along, arm, along)
  expect(at(p, 'r0')).toEqual([
    [0, -1],
    [1, 0],
    [2, 1],
  ])
  expect(at(p, 'r10')).toEqual([
    [0, -0.5],
    [2, 0.5],
  ])
  expect(at(p, 'arm')).toEqual([[1, 0]])
  expect(p.wide.get('r10')).toBe(2)
  expect(p.wide.get('r8')).toBe(3)
})

test('a walk away on a site keeps its lane, and no other lane moves', () => {
  const p = plan(along, snp, along)
  for (const id of ['r2', 'r3', 'r4']) {
    expect(at(p, id)).toEqual([
      [0, -1],
      [1, 0],
      [2, 1],
    ])
  }
  expect(at(p, 'snp')).toEqual([[1, 0]])
  expect(plan(along, along, snp).slots.get('snp')!.get(2)).toBe(1)
})

test('a short gap between a walk’s records, or a start or end inside the region, keeps its lane as a short departure does', () => {
  const gapped = { route: [ids.slice(0, 10), ids.slice(11)] }
  const late = { route: [ids.slice(1)] }
  const early = { route: [ids.slice(0, -1)] }
  const allele = { route: [['snp', ...ids.slice(1)]] }
  for (const [walk, id] of [
    [gapped, 'r10'],
    [late, 'r0'],
    [early, 'r49'],
    [allele, 'r0'],
  ] as const) {
    expect(at(plan(along, walk, along), id)).toEqual([
      [0, -1],
      [1, 0],
      [2, 1],
    ])
  }
  expect(at(plan(along, allele, along), 'snp')).toEqual([[1, 0]])
  const away = { route: [ids.slice(0, 10), ids.slice(14)] }
  expect(at(plan(along, away, along), 'r11')).toEqual([
    [0, -0.5],
    [2, 0.5],
  ])
})

test('an arm node one walk reaches on a short arm and another on a long one lays its lanes side by side', () => {
  const short = { route: [[...ids.slice(0, 5), 'x', ...ids.slice(6)]] }
  const long = { route: [[...ids.slice(0, 5), 'x', 'arm', ...ids.slice(15)]] }
  expect(at(plan(along, short, long), 'x')).toEqual([
    [1, -0.5],
    [2, 0.5],
  ])
})

test('with no reference there is nothing to plan the lanes along', () => {
  const plain = {
    ...graph,
    nodes: graph.nodes.map(n => ({ ...n, stable: undefined })),
  }
  expect(lanePlan(plain, [along, arm])).toBeUndefined()
})
