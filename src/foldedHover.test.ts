import { foldedNodeLines, linkShareText, nodeShareText } from './foldedHover'
import { loadGraph } from './pipeline'

import type { Graph } from './types'

const TEXT = [
  'S\ta\t*\tLN:i:1000',
  'S\tb\t*\tLN:i:100',
  'S\tc\t*\tLN:i:1000',
  'S\td\t*\tLN:i:300',
  'L\ta\t+\tb\t+\t0M',
  'L\tb\t+\tc\t+\t0M',
  'L\ta\t+\tc\t+\t0M',
  'L\ta\t+\td\t+\t0M',
  'L\td\t+\tc\t+\t0M',
  'W\tref\t0\tchr\t0\t2100\t>a>b>c',
  'W\th1\t1\tchr\t0\t2000\t>a>c',
  'W\th2\t1\tchr\t0\t2100\t>a>b>c',
  'W\th3\t1\tchr\t0\t2300\t>a>d>c',
].join('\n')

const nodeNamed = (graph: Graph, name: string) =>
  graph.nodes.find(node => node.name === name)!

const linkFrom = (graph: Graph, from: string, to: string) =>
  graph.edges.find(
    edge =>
      edge.from === nodeNamed(graph, from).id &&
      edge.to === nodeNamed(graph, to).id,
  )!

test("a node's hover states its share of the haplotypes drawn under how many walk it, and a link's the share that take it", () => {
  const graph = loadGraph(TEXT, 'shares.gfa')
  expect(foldedNodeLines(graph, nodeNamed(graph, 'b')).slice(0, 2)).toEqual([
    '2 haplotypes',
    '50% of the 4 haplotypes drawn',
  ])
  expect(nodeShareText(graph, nodeNamed(graph, 'd'))).toBe(
    '25% of the 4 haplotypes drawn',
  )
  expect(foldedNodeLines(graph, nodeNamed(graph, 'a')).slice(0, 2)).toEqual([
    '4 haplotypes',
    'all of the haplotypes drawn',
  ])
  expect(
    [
      ['a', 'c'],
      ['a', 'b'],
      ['d', 'c'],
    ].map(([from, to]) => linkShareText(graph, linkFrom(graph, from!, to!))),
  ).toEqual([
    '25% of the 4 haplotypes drawn',
    '50% of the 4 haplotypes drawn',
    '25% of the 4 haplotypes drawn',
  ])
})

test("a route bundled for several walks counts each walk it stands for in a link's share", () => {
  const graph = loadGraph(TEXT, 'shares.gfa')
  const bundled = {
    ...graph,
    paths: graph.paths!.map(path =>
      path.name === 'h2#1#chr'
        ? { ...path, members: ['h2#1#chr', 'h4#1#chr'] }
        : path,
    ),
  }
  expect(linkShareText(bundled, linkFrom(bundled, 'a', 'b'))).toBe(
    '60% of the 5 haplotypes drawn',
  )
})

test('no share is stated where a walk has steps the cut did not load, since a haplotype may then walk a node no loaded step says it does', () => {
  const graph = loadGraph(TEXT, 'shares.gfa')
  const abridged = {
    ...graph,
    paths: graph.paths!.map(path =>
      path.name === 'h3#1#chr' ? { ...path, abridgedSteps: 4 } : path,
    ),
  }
  expect(foldedNodeLines(abridged, nodeNamed(abridged, 'b'))[1]).not.toMatch(
    /drawn$/,
  )
  expect(linkShareText(abridged, linkFrom(abridged, 'a', 'c'))).toBe(undefined)
})
