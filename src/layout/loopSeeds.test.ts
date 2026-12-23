import { laidOutGraph } from '../figureData'
import { layoutEngine } from '../layoutEngines'
import { forceLayout } from '../pipeline'
import { read } from '../renderer/inversionWindows.fixture'
import { maxOf, minOf } from '../util/minMax'
import { loopSeeds } from './loopSeeds'

import type { GraphEdge, LayoutResult } from '../types'
import type { LayoutNode } from './referenceSeeds'

const line = (count: number, prefix = ''): LayoutNode[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}${i + 1}+`,
    name: `${prefix}${i + 1}`,
    length: 50,
    depth: 1,
    stable: { refName: 'ref', start: i * 100, rank: 0 },
    x: i * 100,
    y: 0,
  }))

const chain = (nodes: LayoutNode[]): GraphEdge[] =>
  nodes.slice(1).map((n, i) => ({ from: nodes[i]!.id, to: n.id }))

const moved = (nodes: LayoutNode[], edges: GraphEdge[]) =>
  loopSeeds(nodes, edges)
    .filter((n, i) => n.y !== nodes[i]!.y)
    .map(n => n.id)

const nodes = line(6)

test('an inverted stretch is seeded off the line, from either of its links and however short', () => {
  const into: GraphEdge = { from: '2+', to: '4+', toStrand: '-' }
  const out: GraphEdge = { from: '3+', fromStrand: '-', to: '5+' }
  for (const links of [[into], [out], [into, out]]) {
    expect(moved(nodes, [...chain(nodes), ...links])).toEqual(['3+', '4+'])
  }
  expect(
    moved(nodes, [...chain(nodes), { from: '2+', to: '3+', toStrand: '-' }]),
  ).toEqual(['3+'])
})

test('a stretch a link goes back over is seeded off the line, whichever way round the link is spelled', () => {
  const back: GraphEdge = { from: '4+', to: '3+' }
  const spelledBack: GraphEdge = {
    from: '3+',
    fromStrand: '-',
    to: '4+',
    toStrand: '-',
  }
  for (const link of [back, spelledBack]) {
    expect(moved(nodes, [...chain(nodes), link])).toEqual(['3+', '4+'])
  }
  expect(moved(nodes, [...chain(nodes), { from: '3+', to: '3+' }])).toEqual([
    '3+',
  ])
})

test('a ring of every node keeps its first on the line', () => {
  expect(moved(nodes, [...chain(nodes), { from: '6+', to: '1+' }])).toEqual([
    '2+',
    '3+',
    '4+',
    '5+',
    '6+',
  ])
})

test('stretches that cover every node between them keep its first on the line', () => {
  const twice = [
    { from: '3+', to: '1+' },
    { from: '6+', to: '4+' },
  ]
  expect(moved(nodes, [...chain(nodes), ...twice])).toEqual([
    '2+',
    '3+',
    '4+',
    '5+',
    '6+',
  ])
})

test('a plain chain and one with a skip get their own nodes back', () => {
  expect(loopSeeds(nodes, chain(nodes))).toBe(nodes)
  const skip = [...chain(nodes), { from: '2+', to: '5+' }]
  expect(loopSeeds(nodes, skip)).toBe(nodes)
})

test('a connected part with a node off the line is left alone, and one beside it is not', () => {
  const allele: LayoutNode = {
    id: 'a+',
    name: 'a',
    length: 50,
    depth: 1,
    stable: { refName: 'alt', start: 0, rank: 1 },
    x: 0,
    y: 30,
  }
  const back = { from: '4+', to: '3+' }
  const held = [...chain(nodes), back, { from: '1+', to: 'a+' }]
  expect(loopSeeds([...nodes, allele], held)).toEqual([...nodes, allele])

  const other = line(3, 'x')
  expect(
    moved(
      [...nodes, allele, ...other],
      [...held, ...chain(other), { from: 'x2+', to: 'x2+' }],
    ),
  ).toEqual(['x2+'])
})

const shape = (layout: Pick<LayoutResult, 'nodePositions'>) => {
  const points = Object.values(layout.nodePositions).flat()
  const xs = points.map(p => p.x)
  const ys = points.map(p => p.y)
  return (maxOf(ys) - minOf(ys)) / (maxOf(xs) - minOf(xs))
}

test('FMMM opens the inversion of an HPRC window with nothing else off its reference', async () => {
  for (const name of ['chr12-86.85', 'chr21-40.03', 'chrX-101.61']) {
    const { graph, spec } = read(name)
    const { result } = await forceLayout(
      graph,
      { ...spec, layout: { mode: 'force', engine: 'fmmm' } },
      layoutEngine,
      { width: 860, height: 300 },
    )
    expect(shape(result)).toBeGreaterThan(0.1)
  }
})

test('FMMM opens an inversion, a tandem duplication two halves swapped, and two duplications end to end, with nothing off the reference', async () => {
  const gfa = (links: string[], alt: string) =>
    [
      'H\tVN:Z:1.1',
      ...['a', 'b', 'c', 'd'].map(n => `S\t${n}\t*\tLN:i:3000`),
      'L\ta\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\tc\t+\td\t+\t0M',
      ...links,
      'W\tREF\t0\tchr1\t0\t12000\t>a>b>c>d',
      `W\tALT\t1\tchr1\t0\t12000\t${alt}`,
    ].join('\n')
  const graphs = [
    gfa(['L\ta\t+\tc\t-\t0M', 'L\tb\t-\td\t+\t0M'], '>a<c<b>d'),
    gfa(['L\tc\t+\tb\t+\t0M'], '>a>b>c>b>c>d'),
    gfa(['L\td\t+\ta\t+\t0M'], '>c>d>a>b'),
    gfa(['L\tb\t+\ta\t+\t0M', 'L\td\t+\tc\t+\t0M'], '>a>b>a>b>c>d>c>d'),
  ]
  for (const text of graphs) {
    const { layout } = await laidOutGraph(text, 'g', {
      width: 860,
      height: 300,
      layout: { mode: 'force', engine: 'fmmm' },
    })
    expect(shape(layout)).toBeGreaterThan(0.1)
  }
})
