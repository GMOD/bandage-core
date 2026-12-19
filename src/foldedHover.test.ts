import { foldedNodeLines, linkShareText, nodeShareText } from './foldedHover'
import { loadGraph } from './pipeline'
import { foldThreads } from './threadFold'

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

// a fold under `belowBp` of the walks over ref#0#chr, with the segments and
// links given
function foldedToy(lines: readonly string[], belowBp: number) {
  const fold = foldThreads(
    loadGraph(lines.join('\n'), 'toy', { referencePath: 'ref#0#chr' }),
    belowBp,
  )
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return fold.graph
}

const throughNode = (graph: Graph, path: string, node: string) =>
  graph
    .paths!.find(p => p.name === path)!
    .nodeIds.includes(nodeNamed(graph, node).id)

// h1 reads c, 100 bp, backwards between a and d: a run under 200 bp that the
// fold drops, so its thread steps from a to d and has no stop on b~c
test("a node's hover counts a haplotype that reads it only in a run the fold drops, which adds no stop to its thread", () => {
  const graph = foldedToy(
    [
      'S\ta\t*\tLN:i:1000',
      'S\tb\t*\tLN:i:1000',
      'S\tc\t*\tLN:i:100',
      'S\td\t*\tLN:i:1000',
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\tc\t+\td\t+\t0M',
      'L\ta\t+\tc\t-\t0M',
      'L\tc\t-\td\t+\t0M',
      'W\tref\t0\tchr\t0\t3100\t>a>b>c>d',
      'W\th1\t1\tchr\t0\t2100\t>a<c>d',
      'W\th2\t1\tchr\t0\t3100\t>a>b>c>d',
    ],
    200,
  )
  expect(foldedNodeLines(graph, nodeNamed(graph, 'b~c'))).toEqual([
    '3 haplotypes',
    'all of the haplotypes drawn',
    '1 haplotype runs through this opposite to ref: h1#1',
    '2 haplotypes run through this as ref does: h2#1, ref',
  ])
  expect(throughNode(graph, 'h1#1#chr', 'b~c')).toBe(false)
})

// z has no length: h1 reads it by stepping it, its 50 bp of x after z folded
// onto that step, and h2, which leaves the reference past a for 500 bp of y,
// does not
test("a zero-length node's hover counts the haplotypes whose threads step it", () => {
  const graph = foldedToy(
    [
      'S\ta\t*\tLN:i:1000',
      'S\tz\t*\tLN:i:0',
      'S\tb\t*\tLN:i:1000',
      'S\tx\t*\tLN:i:50',
      'S\ty\t*\tLN:i:500',
      'L\ta\t+\tz\t+\t0M',
      'L\tz\t+\tb\t+\t0M',
      'L\tz\t+\tx\t+\t0M',
      'L\tx\t+\tb\t+\t0M',
      'L\ta\t+\ty\t+\t0M',
      'L\ty\t+\tb\t+\t0M',
      'W\tref\t0\tchr\t0\t2000\t>a>z>b',
      'W\th1\t1\tchr\t0\t2050\t>a>z>x>b',
      'W\th2\t1\tchr\t0\t2500\t>a>y>b',
    ],
    200,
  )
  expect(foldedNodeLines(graph, nodeNamed(graph, 'z'))).toEqual([
    '2 haplotypes',
    '67% of the 3 haplotypes drawn',
    'h1#1, ref',
  ])
  expect(throughNode(graph, 'h1#1#chr', 'z')).toBe(true)
})

// h1 reads only z, of no length, which folds into z~c with c's 100 bp: its
// thread steps z~c and reads none of it
test("a node's hover leaves out a haplotype that steps it only at a zero-length piece of it", () => {
  const graph = foldedToy(
    [
      'S\ta\t*\tLN:i:1000',
      'S\tz\t*\tLN:i:0',
      'S\tc\t*\tLN:i:100',
      'L\ta\t+\tz\t+\t0M',
      'L\tz\t+\tc\t+\t0M',
      'W\tref\t0\tchr\t0\t1100\t>a>z>c',
      'W\th1\t1\tchr\t0\t0\t>z',
      'W\th2\t1\tchr\t0\t1100\t>a>z>c',
    ],
    200,
  )
  expect(foldedNodeLines(graph, nodeNamed(graph, 'z~c'))).toEqual([
    '2 haplotypes',
    '67% of the 3 haplotypes drawn',
    'h2#1, ref',
  ])
  expect(throughNode(graph, 'h1#1#chr', 'z~c')).toBe(true)
})
