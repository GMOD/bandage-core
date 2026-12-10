import { figureData, laidOutGraph } from './figureData'
import { loopNameTexts, walkLoops } from './graphLabels'
import { nodeTableFromText } from './nodeTable'

import type { Graph, GraphNode, GraphPath } from './types'

const backbone = (id: string, start: number): GraphNode => ({
  id,
  length: 100,
  name: id,
  depth: 1,
  stable: { refName: 'ref', start, rank: 0 },
})

const off = (id: string, length: number): GraphNode => ({
  id,
  name: id,
  length,
  depth: 1,
})

const walk = (sample: string, steps: string[], more: Partial<GraphPath> = {}) =>
  ({
    name: `${sample}#1#chr`,
    sample,
    haplotype: 1,
    nodeIds: ['a', ...steps, 'b'],
    ...more,
  }) satisfies GraphPath

const graphOf = (nodes: GraphNode[], paths: GraphPath[]) =>
  ({ nodes, edges: [], paths }) satisfies Pick<
    Graph,
    'nodes' | 'edges' | 'paths'
  >

const A = backbone('a', 0)
const B = backbone('b', 100)

test('a loop names the walks stepping on exactly its nodes, each once', () => {
  const [loop] = walkLoops(
    graphOf(
      [A, B, off('x', 5000)],
      [walk('DW', ['x']), walk('HA', ['x']), walk('DW', ['x'])],
    ),
  )
  expect(loop?.walks.map(w => w.sample)).toEqual(['DW', 'HA', 'DW'])
  expect(loopNameTexts(loop!, { field: 'sample', max: 3 })).toEqual([
    'DW, HA',
    '2 samples',
  ])
})

test('past `max` names, the rest are counted, then all are', () => {
  const [loop] = walkLoops(
    graphOf(
      [A, B, off('x', 5000)],
      ['s1', 's2', 's3', 's4'].map(s => walk(s, ['x'])),
    ),
  )
  expect(loopNameTexts(loop!, { field: 'sample', max: 2 })).toEqual([
    's1, s2 +2',
    '4 samples',
  ])
})

test('a walk whose own loop the drawn one stands for is counted as similar, never named', () => {
  const [loop] = walkLoops(
    graphOf(
      [A, B, off('x', 5000), off('y', 4000), off('z', 100)],
      [walk('long', ['x', 'y']), walk('near', ['x', 'z'])],
    ),
  )
  expect(loop?.walks.map(w => w.sample)).toEqual(['long'])
  expect(loop?.similar.map(w => w.sample)).toEqual(['near'])
  expect(loopNameTexts(loop!, { field: 'sample', max: 3 })).toEqual([
    'long +1 similar',
  ])
})

test('a thread folding several walks is counted, and a bundled route names its members', () => {
  const [loop] = walkLoops(
    graphOf(
      [A, B, off('x', 5000)],
      [
        walk('fold', ['x'], { count: 5 }),
        walk('route', ['x'], { members: ['m1#1#chr', 'm2#2#chr'] }),
      ],
    ),
  )
  expect(loopNameTexts(loop!, { field: 'haplotype', max: 3 })).toEqual([
    'm1#1, m2#2 +5 similar',
    '2 haplotypes +5 similar',
  ])
})

test('a loop only folds and near walks take writes no names', () => {
  const [loop] = walkLoops(
    graphOf([A, B, off('x', 5000)], [walk('fold', ['x'], { count: 3 })]),
  )
  expect(loopNameTexts(loop!, { field: 'sample', max: 3 })).toEqual([])
})

test('a walk stepping on the loop backwards is named with those stepping on it forwards', () => {
  const [loop] = walkLoops(
    graphOf(
      [A, B, off('x', 5000), off('y', 4000)],
      [
        walk('on', ['x', 'y']),
        { name: 'back#1#chr', sample: 'back', nodeIds: ['b', 'y', 'x', 'a'] },
      ],
    ),
  )
  expect(loopNameTexts(loop!, { field: 'sample', max: 3 })).toEqual([
    'on, back',
    '2 samples',
  ])
})

test('a similar walk of a sample already named is not counted again', () => {
  const [loop] = walkLoops(
    graphOf(
      [A, B, off('x', 5000), off('y', 4000), off('z', 100)],
      [
        walk('DW', ['x', 'y']),
        { ...walk('DW', ['x', 'z']), name: 'DW#2#chr', haplotype: 2 },
      ],
    ),
  )
  expect(loopNameTexts(loop!, { field: 'sample', max: 3 })).toEqual(['DW'])
  expect(loopNameTexts(loop!, { field: 'haplotype', max: 3 })).toEqual([
    'DW#1 +1 similar',
  ])
})

const MOTH = [
  'S\ta\t*\tLN:i:20000',
  'S\tb\t*\tLN:i:20000',
  'S\tx\t*\tLN:i:30000',
  'S\ty\t*\tLN:i:30000',
  'L\ta\t+\tb\t+\t0M',
  'L\ta\t+\tx\t+\t0M',
  'L\tx\t+\tb\t+\t0M',
  'L\tb\t+\ty\t+\t0M',
  'L\ty\t+\ta\t+\t0M',
  'W\tref\t0\tchr\t0\t40000\t>a>b',
  'W\ts1\t1\tchr\t0\t70000\t>a>x>b',
  'W\ts2\t1\tchr\t0\t70000\t>a>x>b',
].join('\n')

const labelRows = (d: ReturnType<typeof figureData>) =>
  d.labels.kind.map((kind, i) => ({
    kind,
    text: d.labels.text[i],
    color: d.labels.color[i],
  }))

test('a loop named by its walks writes in the colour a node table column gives it, and the table reaches nodeInfo', async () => {
  const spec = {
    data: { reference: 'ref', nodes: { url: 'alleles.tsv' } },
    nodes: { encoding: { color: { field: 'allele' } } },
    labels: { lengths: { show: false }, loops: { field: 'sample' as const } },
  }
  const table = nodeTableFromText('node\tallele\nx\tins\n')
  const { graph, layout } = await laidOutGraph(MOTH, 'moth', spec, table)
  const d = figureData(graph, layout, { spec })
  const named = labelRows(d).find(row => row.text === 's1, s2')
  expect(named?.color).toMatch(/^#[0-9a-f]{6}$/)
  expect(d.nodeInfo).toHaveProperty('allele')
})

test("a loop whose nodes have no value in the colouring column is named in the lengths' ink", async () => {
  const spec = {
    data: { reference: 'ref', nodes: { url: 'alleles.tsv' } },
    nodes: { encoding: { color: { field: 'allele' } } },
    labels: { lengths: { show: false }, loops: { field: 'sample' as const } },
  }
  const table = nodeTableFromText('node\tallele\na\tref\n')
  const { graph, layout } = await laidOutGraph(MOTH, 'moth', spec, table)
  const named = labelRows(figureData(graph, layout, { spec })).find(
    row => row.text === 's1, s2',
  )
  expect(named?.color).toBe('')
})

test('with lengths off and no labels.loops.field, a loop writes nothing, a name of its nodes included', async () => {
  const spec = {
    data: { reference: 'ref', nodes: { url: 'names.tsv' } },
    labels: { lengths: { show: false }, nodes: { field: 'label' } },
  }
  const table = nodeTableFromText('node\tlabel\nx\tINS\n')
  const { graph, layout } = await laidOutGraph(MOTH, 'moth', spec, table)
  const rows = labelRows(figureData(graph, layout, { spec }))
  expect(
    rows.filter(row => row.kind === 'length' || row.kind === 'loop'),
  ).toEqual([])
})
