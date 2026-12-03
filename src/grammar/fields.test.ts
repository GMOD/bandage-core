import {
  LINK_ACCESSORS,
  NODE_ACCESSORS,
  SITE_ACCESSORS,
  fieldContext,
  nodePositionSpan,
  rowValue,
} from './fields'

import type { Graph } from '../types'

const graph: Graph = {
  name: 'g',
  nodes: [
    {
      id: 'a+',
      name: 'a',
      length: 10,
      depth: 2,
      stable: { refName: 'chr1', start: 100, rank: 0 },
    },
    {
      id: 'b+',
      name: 'b',
      length: 5,
      depth: 1,
      stable: { refName: 'chr1', start: 110, rank: 1 },
      alleleLengths: [
        { length: 5, haplotypes: 2, longest: 2 },
        { length: 9, haplotypes: 1, longest: 1 },
      ],
    },
  ],
  edges: [{ from: 'a+', to: 'b+', passes: 3 }],
  paths: [
    { name: 'HG1#1#c', nodeIds: ['a+', 'b+'] },
    { name: 'HG1#2#c', nodeIds: ['a+'] },
  ],
}

test('a node reads each field as the tables name it', () => {
  const context = fieldContext(graph, { nodes: new Set(['a+']) })
  const [a, b] = graph.nodes
  const read = (node: typeof a) =>
    Object.fromEntries(
      Object.entries(NODE_ACCESSORS).map(([field, of]) => [
        field,
        of(node!, context),
      ]),
    )
  expect(read(a)).toMatchObject({
    node: 'a+',
    order: 0,
    depth: 2,
    length: 10,
    rank: 0,
    frequency: 1,
    lifted: 1,
  })
  expect(read(b)).toMatchObject({
    order: 1,
    rank: 1,
    position: undefined,
    frequency: 0.5,
    lifted: 0,
  })
})

test('position is an interval along a reference node, none off it', () => {
  expect(nodePositionSpan(graph.nodes[0]!)).toEqual({ start: 100, end: 110 })
  expect(nodePositionSpan(graph.nodes[1]!)).toBeUndefined()
})

test('a link reads its ends and the passes along it', () => {
  const context = fieldContext(graph)
  const edge = graph.edges[0]!
  expect(LINK_ACCESSORS.from(edge, 0, context)).toBe('a+')
  expect(LINK_ACCESSORS.depth(edge, 0, context)).toBe(3)
  expect(LINK_ACCESSORS.lifted(edge, 0, context)).toBe(1)
})

test('a site reaches as many haplotypes as are at least that long', () => {
  const node = graph.nodes[1]!
  expect(SITE_ACCESSORS.haplotypes({ node })).toBe(3)
  expect(SITE_ACCESSORS.reaching({ node, bp: 7 })).toBe(1)
})

test('a row reads its own fields, and a sample table column by its sample', () => {
  const path = graph.paths![1]!
  expect(rowValue(path, 'sample')).toBe('HG1')
  expect(rowValue(path, 'haplotype')).toBe('HG1#2')
  expect(
    rowValue(
      path,
      'superpopulation',
      new Map([['HG1', { superpopulation: 'EUR' }]]),
    ),
  ).toBe('EUR')
})
