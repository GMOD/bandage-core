import {
  MIN_WALKS_PX,
  haplotypeCount,
  nodeFrequency,
  nodeHaplotypes,
  walkLaneWidthPx,
  withFrequencies,
} from './nodeWidths'
import { loadGraph } from './pipeline'
import { graphPaint, nodeInk } from './renderer/graphPaint'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { foldThreads } from './threadFold'

import type { GraphSpec } from './grammar/spec'
import type { Graph, GraphNode } from './types'

const node: GraphNode = { id: 'a+', name: 'a', length: 10, depth: 1 }
const byId = new Map([[node.id, node]])
const single: Graph = { name: 'g', nodes: [node], edges: [] }

const byFrequency: GraphSpec = {
  nodes: { encoding: { strokeWidth: { field: 'frequency' } } },
}
const byWalks: GraphSpec = {
  nodes: {
    encoding: { strokeWidth: { field: 'depth', scale: { type: 'linear' } } },
  },
}
const byDepth: GraphSpec = {
  nodes: {
    encoding: { strokeWidth: { field: 'depth', scale: { type: 'sqrt' } } },
  },
}

test('a node with no lifted walks reaches half its width', () => {
  const ink = nodeInk(single, byId, drawnSpec(single))
  expect(ink.halfWidthPx('a+')).toBe(3)
  expect(ink.maxHalfWidthPx).toBe(3)
})

test('the farthest any node reaches is half the widest node drawn, not the last px of a stated range', () => {
  const deep: GraphNode = { id: 'b+', name: 'b', length: 10, depth: 5 }
  const graph: Graph = { name: 'g', nodes: [node, deep], edges: [] }
  const thinning: GraphSpec = {
    nodes: {
      encoding: {
        strokeWidth: {
          field: 'depth',
          scale: { type: 'linear', range: [18, 1] },
        },
      },
    },
  }
  const ink = nodeInk(
    graph,
    new Map(graph.nodes.map(n => [n.id, n])),
    drawnSpec(graph, thinning),
  )
  expect(ink.halfWidthPx('b+')).toBeGreaterThan(ink.halfWidthPx('a+'))
  expect(ink.maxHalfWidthPx).toBe(ink.halfWidthPx('b+'))
})

test('lifted walks reach as far as the lanes are drawn', () => {
  // three 4 px lanes where the node is 6 px wide
  expect(walkLaneWidthPx(6, 3)).toBe(4)
  const ink = nodeInk(single, byId, drawnSpec(single), 3)
  expect(ink.halfWidthPx('a+')).toBe(6)
  expect(ink.maxHalfWidthPx).toBe(6)
})

test('lanes that fit inside the node leave its width as the reach', () => {
  const ink = nodeInk(
    single,
    byId,
    drawnSpec(single, { nodes: { encoding: { strokeWidth: { value: 12 } } } }),
    2,
  )
  expect(ink.halfWidthPx('a+')).toBe(6)
})

function graphOf(nodes: GraphNode[], walks: string[]): Graph {
  return {
    name: 'g',
    nodes,
    edges: [],
    paths: walks.map(name => ({ name, nodeIds: [] })),
  }
}

test('a node every haplotype passes draws full width by frequency, however often each passes, where a repeat every haplotype walks twice drew twice the width', () => {
  const nodes = [
    { id: 'a+', name: 'a', length: 10, depth: 5 },
    { id: 'b+', name: 'b', length: 10, depth: 2 },
    { id: 'c+', name: 'c', length: 10, depth: 8 },
  ]
  // two records of HG002#1 are one haplotype
  const g: Graph = {
    name: 'g',
    nodes,
    edges: [],
    paths: [
      { name: 'HG002#1#a', nodeIds: ['a+', 'c+', 'c+'] },
      { name: 'HG002#1#b', nodeIds: ['a+', 'b+'] },
      { name: 'HG002#2#a', nodeIds: ['a+', 'b+', 'c+', 'c+'] },
      { name: 'GRCh38#0#chr1', nodeIds: ['a+', 'c+', 'c+'] },
      { name: 'CHM13#0#chr1', nodeIds: ['a+', 'c+', 'c+'] },
    ],
  }
  expect(haplotypeCount(g)).toBe(4)
  expect(nodes.map(n => nodeHaplotypes(n, g))).toEqual([4, 2, 4])
  expect(nodes.map(n => nodeFrequency(n, g))).toEqual([1, 0.5, 1])
  const ink = nodeInk(
    g,
    new Map(nodes.map(n => [n.id, n])),
    drawnSpec(g, byFrequency),
  )
  expect(ink.halfWidthPx('a+')).toBe(3)
  expect(ink.halfWidthPx('b+')).toBe(1.5)
  expect(ink.halfWidthPx('c+')).toBe(3)
})

test('by frequency a thread fold shares each node among its haplotypes, not its threads', () => {
  const toy = loadGraph(
    [
      'S\ta\t*\tLN:i:1000',
      'S\ts\t*\tLN:i:1',
      'S\tt\t*\tLN:i:1',
      'S\tb\t*\tLN:i:2000',
      'S\tc\t*\tLN:i:1000',
      'L\ta\t+\ts\t+\t0M',
      'L\ta\t+\tt\t+\t0M',
      'L\ts\t+\tb\t+\t0M',
      'L\tt\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\ts\t+\tc\t+\t0M',
      'L\tt\t+\tc\t+\t0M',
      'W\tref\t0\tchr\t0\t4001\t>a>s>b>c',
      'W\th1\t1\tchr\t0\t4001\t>a>t>b>c',
      'W\th2\t1\tchr\t0\t2001\t>a>t>c',
      'W\th3\t1\tchr\t0\t2001\t>a>t>c',
    ].join('\n'),
    'toy',
    { referencePath: 'ref#0#chr' },
  )
  const fold = foldThreads(toy, 500)
  expect(fold.graph.paths).toHaveLength(3)
  expect(haplotypeCount(fold.graph)).toBe(haplotypeCount(toy))
  const ink = (g: Graph) =>
    nodeInk(g, new Map(g.nodes.map(n => [n.id, n])), drawnSpec(g, byFrequency))
  const aOf = (g: Graph) => g.nodes.find(n => n.name === 'a')!.id
  expect(ink(fold.graph).halfWidthPx(aOf(fold.graph))).toBe(
    ink(toy).halfWidthPx(aOf(toy)),
  )
})

test('an AF tag wins over the walks, and a rare allele keeps a hairline', () => {
  const g = graphOf([], ['x#1#c', 'y#1#c'])
  const width = graphPaint(drawnSpec(g, byFrequency), g).width
  expect(width({ ...node, depth: 2, frequency: 0.25 })).toBe(1.5)
  expect(width({ ...node, frequency: 0.001 })).toBeCloseTo(0.3)
})

test('with no walks and no AF tag a node draws at the base width', () => {
  const g = graphOf([node], [])
  expect(graphPaint(drawnSpec(g, byFrequency), g).width(node)).toBe(6)
})

test('a frequency table sets the segments it names', () => {
  const g = withFrequencies(
    graphOf([node, { ...node, id: 'b+', name: 'b' }], []),
    { b: 0.5 },
  )
  expect(g.nodes.map(n => n.frequency)).toEqual([undefined, 0.5])
})

// The layout clears alleles off the reference by the widths depth draws it
// at, or the least a node by walks is where that is wider
// (layout/referenceClearance.ts), so walks must draw no node wider
test('a node by walks is never wider than by depth or its own floor, so the clearance the layout leaves holds', () => {
  for (const depths of [
    [9, 9, 1, 8],
    [72, 9, 1, 3],
    [1, 1, 1, 1],
    [2, 30, 30, 1],
  ]) {
    const graph = {
      name: 'g',
      nodes: depths.map((depth, i) => ({
        id: `${i}+`,
        name: `${i}`,
        length: 100 * (i + 1),
        depth,
      })),
      edges: [],
      paths: [{ name: 'w#1#c', nodeIds: ['0+'] }],
    }
    const walks = graphPaint(drawnSpec(graph, byWalks), graph).width
    const depth = graphPaint(drawnSpec(graph, byDepth), graph).width
    for (const each of graph.nodes) {
      expect(walks(each)).toBeLessThanOrEqual(
        Math.max(depth(each), MIN_WALKS_PX) + 1e-9,
      )
    }
  }
})
