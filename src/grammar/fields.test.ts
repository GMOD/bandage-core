import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { haplotypeCount } from '../nodeWidths'
import { loadGraph } from '../pipeline'
import { maxOf, minOf } from '../util/minMax'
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
  edges: [{ from: 'a+', to: 'b+', passes: 3, pathIds: ['HG1#1#c'] }],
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
    haplotypes: 2,
    length: 10,
    rank: 0,
    frequency: 1,
    lifted: 1,
  })
  expect(read(b)).toMatchObject({
    order: 1,
    haplotypes: 1,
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
  expect(LINK_ACCESSORS.haplotypes(edge, 0, context)).toBe(1)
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

test("haplotypes counts each haplotype once where depth counts every pass, so frequency is never above 1: a node of C4's repeat that 89 haplotypes pass 170 times read 191%", () => {
  const c4 = loadGraph(
    gunzipSync(readFileSync('test_data/syng/c4.syng.gfa.gz')).toString(),
    'c4',
  )
  const context = fieldContext(c4)
  const of = (field: 'depth' | 'haplotypes' | 'frequency') =>
    c4.nodes.map(node => Number(NODE_ACCESSORS[field](node, context)))
  const repeat = c4.nodes.findIndex(node => node.depth === 170)
  expect(haplotypeCount(c4)).toBe(89)
  expect(of('depth')[repeat]).toBe(170)
  expect(of('haplotypes')[repeat]).toBe(89)
  expect(of('frequency')[repeat]).toBe(1)
  expect(170 / 89).toBeCloseTo(1.91)
  expect(maxOf(of('frequency'))).toBe(1)
  expect(minOf(of('frequency'))).toBeGreaterThan(0)
  expect(of('haplotypes').every((n, i) => n <= of('depth')[i]!)).toBe(true)
  const links = c4.edges.map((edge, i) => ({
    depth: Number(LINK_ACCESSORS.depth(edge, i, context)),
    haplotypes: Number(LINK_ACCESSORS.haplotypes(edge, i, context)),
  }))
  expect(maxOf(links.map(link => link.depth))).toBe(170)
  expect(maxOf(links.map(link => link.haplotypes))).toBe(89)
  expect(links.every(link => link.haplotypes <= link.depth)).toBe(true)
})

test('a graph without walks has no haplotypes to count, and a frequency only where a tag states one, which stands as stated over any count', () => {
  const tagged: Graph = {
    name: 'tagged',
    nodes: [
      { id: 'a+', name: 'a', length: 10, depth: 30, frequency: 0.25 },
      { id: 'b+', name: 'b', length: 10, depth: 12 },
    ],
    edges: [{ from: 'a+', to: 'b+' }],
  }
  const context = fieldContext(tagged)
  expect(
    tagged.nodes.map(node => NODE_ACCESSORS.haplotypes(node, context)),
  ).toEqual([undefined, undefined])
  expect(
    tagged.nodes.map(node => NODE_ACCESSORS.frequency(node, context)),
  ).toEqual([0.25, undefined])
  const stated = { ...tagged.nodes[0]!, frequency: 1.2 }
  expect(NODE_ACCESSORS.frequency(stated, fieldContext(graph))).toBe(1.2)
  expect(
    LINK_ACCESSORS.haplotypes(tagged.edges[0]!, 0, context),
  ).toBeUndefined()
})
