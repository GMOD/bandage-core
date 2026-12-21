import { figureData, laidOutGraph } from './figureData'
import { soleRowValues } from './grammar/fields'
import { loopNameTexts, walkLoops } from './graphLabels'
import { nodeTableFromText } from './nodeTable'

import type { GraphSpec } from './grammar/spec'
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

const bySample = {
  data: { reference: 'ref' },
  nodes: { encoding: { color: { field: 'sample' as const } } },
  labels: { lengths: { show: false }, loops: { field: 'sample' as const } },
}

const colourOf = async (gfa: string, spec: object, text: string) => {
  const { graph, layout } = await laidOutGraph(gfa, 'loops', spec)
  return labelRows(figureData(graph, layout, { spec })).find(
    row => row.text === text,
  )?.color
}

const ONE = [
  'S\ta\t*\tLN:i:20000',
  'S\tb\t*\tLN:i:20000',
  'S\tx\t*\tLN:i:15000',
  'S\ty\t*\tLN:i:15000',
  'L\ta\t+\tb\t+\t0M',
  'L\ta\t+\tx\t+\t0M',
  'L\tx\t+\ty\t+\t0M',
  'L\ty\t+\tb\t+\t0M',
  'L\ta\t+\ty\t+\t0M',
  'W\tref\t0\tchr\t0\t40000\t>a>b',
  'W\ts1\t1\tchr\t0\t70000\t>a>x>y>b',
].join('\n')

test('a node walked by one sample alone has it as its sample field, and a node walked by several has none', async () => {
  const shared = `${ONE}\nW\ts2\t1\tchr\t0\t55000\t>a>y>b`
  const { graph } = await laidOutGraph(shared, 'loops', bySample)
  const sole = soleRowValues(graph, 'sample')
  expect(sole.get('x+')).toBe('s1')
  expect(sole.has('y+')).toBe(false)
  expect(sole.has('a+')).toBe(false)
})

test('a loop named by its walks takes the colour the nodes are given for its one sample, by default where the nodes are coloured by sample', async () => {
  expect(await colourOf(ONE, bySample, 's1')).toMatch(/^#[0-9a-f]{6}$/)
  const shared = `${ONE}\nW\ts2\t1\tchr\t0\t55000\t>a>y>b`
  expect(await colourOf(shared, bySample, 's1 +1 similar')).toBe(
    await colourOf(ONE, bySample, 's1'),
  )
})

test("a loop is named in the lengths' ink where the nodes are coloured by another field, its walks have two samples, or a value states its colour", async () => {
  const byLength = {
    ...bySample,
    nodes: { encoding: { color: { field: 'length' as const } } },
  }
  expect(await colourOf(ONE, byLength, 's1')).toBe('')
  const two = `${ONE}\nW\ts2\t1\tchr\t0\t70000\t>a>x>y>b`
  expect(await colourOf(two, bySample, 's1, s2')).toBe('')
  const stated = {
    ...byLength,
    labels: {
      ...bySample.labels,
      loops: {
        field: 'sample' as const,
        encoding: { color: { value: '#c00000' } },
      },
    },
  }
  expect(await colourOf(ONE, stated, 's1')).toBe('#c00000')
})

test('the node table reaches nodeInfo', async () => {
  const spec = { data: { reference: 'ref', nodes: { url: 'alleles.tsv' } } }
  const table = nodeTableFromText('node\tallele\nx\tins\n')
  const { graph, layout } = await laidOutGraph(MOTH, 'moth', spec, table)
  expect(figureData(graph, layout, { spec }).nodeInfo).toHaveProperty('allele')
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

test("a lifted walk's lane does not colour a loop's names", async () => {
  const lifted = { ...bySample, walks: [{ name: 's1#1' }] }
  const unlifted = await colourOf(ONE, bySample, 's1')
  const color = await colourOf(ONE, lifted, 's1')
  expect([undefined, '', unlifted]).toContain(color)
})

test('an ordinal domain of numbers measured from the nodes runs in numeric order', async () => {
  const gfa = [
    'S\ta\t*\tLN:i:2',
    'S\tb\t*\tLN:i:10',
    'S\tc\t*\tLN:i:9',
    'L\ta\t+\tb\t+\t0M',
    'L\tb\t+\tc\t+\t0M',
  ].join('\n')
  const spec = {
    nodes: {
      encoding: {
        color: {
          field: 'length' as const,
          scale: { type: 'ordinal' as const },
        },
      },
    },
  }
  const { graph, layout } = await laidOutGraph(gfa, 'ordinal', spec)
  expect(
    figureData(graph, layout, { spec }).meta.spec.nodes?.encoding?.color?.scale
      ?.domain,
  ).toEqual(['2', '9', '10'])
})

test('a node has no sole walker where a walk has steps the cut did not load, or names no sample', () => {
  const nodes = [A, B, off('x', 5000)]
  const whole = graphOf(nodes, [walk('s1', ['x'])])
  expect(soleRowValues(whole, 'sample').get('x')).toBe('s1')
  const abridged = graphOf(nodes, [walk('s1', ['x'], { abridgedSteps: 1 })])
  expect(soleRowValues(abridged, 'sample').size).toBe(0)
  const plain = graphOf(nodes, [{ name: 'path1', nodeIds: ['a', 'x', 'b'] }])
  expect(soleRowValues(plain, 'sample').size).toBe(0)
  expect(soleRowValues(plain, 'walk').get('x')).toBe('path1')
  const generic = graphOf(nodes, [
    { name: '_gbwt_ref#0#chr', nodeIds: ['a', 'x', 'b'] },
  ])
  expect(soleRowValues(generic, 'sample').size).toBe(0)
})

test('the resolved spec states the loop names’ colour where the nodes are coloured by their field, and a sample outside a stated domain names its loop in ink', async () => {
  const { graph, layout } = await laidOutGraph(ONE, 'loops', bySample)
  expect(
    figureData(graph, layout, { spec: bySample }).meta.spec.labels?.loops
      ?.encoding,
  ).toEqual({ color: { field: 'sample' } })
  const outside = {
    ...bySample,
    nodes: {
      encoding: {
        color: {
          field: 'sample' as const,
          scale: { domain: ['s9'], unknown: '#a3a3a3' },
        },
      },
    },
  }
  expect(await colourOf(ONE, outside, 's1')).toBe('')
})

test('loop names turned off by labels.loops.show, and a node table column a node field shadows, are named', async () => {
  const hidden = {
    ...bySample,
    labels: { loops: { show: false, field: 'sample' as const } },
  }
  const { graph, layout } = await laidOutGraph(ONE, 'loops', hidden)
  expect(
    figureData(graph, layout, { spec: hidden }).fallbacks.map(f => [
      f.path,
      f.code,
    ]),
  ).toContainEqual(['labels.loops.field', 'not-shown'])
  const tabled = { data: { reference: 'ref', nodes: { url: 't.tsv' } } }
  const shadowed = await laidOutGraph(
    ONE,
    'loops',
    tabled,
    nodeTableFromText('node\tsample\nx\tmine\n'),
  )
  expect(
    figureData(shadowed.graph, shadowed.layout, { spec: tabled }).fallbacks.map(
      f => f.code,
    ),
  ).toContain('column-shadowed')
})

test('a node table column of numbers is a linear scale over them, or an ordinal one in numeric order where the spec states that', async () => {
  const spec = {
    data: { nodes: { url: 'n.tsv' } },
    nodes: { encoding: { color: { field: 'grp' } } },
  }
  const gfa = ['S\ta\t*\tLN:i:2', 'S\tb\t*\tLN:i:10', 'S\tc\t*\tLN:i:9'].join(
    '\n',
  )
  const { graph, layout } = await laidOutGraph(
    gfa,
    'columns',
    spec,
    nodeTableFromText('node\tgrp\na\t2\nb\t10\nc\t9\n'),
  )
  const scaleOf = (stated: GraphSpec) =>
    figureData(graph, layout, { spec: stated }).meta.spec.nodes?.encoding?.color
      ?.scale
  expect(scaleOf(spec)).toMatchObject({
    type: 'linear',
    domainMin: 2,
    domainMax: 10,
  })
  expect(
    scaleOf({
      ...spec,
      nodes: {
        encoding: { color: { field: 'grp', scale: { type: 'ordinal' } } },
      },
    })?.domain,
  ).toEqual(['2', '9', '10'])
})
