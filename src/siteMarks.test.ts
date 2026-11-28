import { layoutModeByValue } from './layoutModes'
import { loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { siteStrokes } from './renderer/siteMarks'
import { foldThreads, threadLayers } from './threadFold'
import { walkLift } from './walkHighlight'

import type { NodeStroke } from './renderer/types'
import type { Graph, GraphNode, Sites } from './types'

// one site whose carriers' own sequence is 1,000 bp (three haplotypes), 1,010
// bp, 2,000 bp (two), 2,600 bp and 4,000 bp, between a and b
const OWN = { w: 1000, x: 1010, y: 2000, v: 2600, z: 4000 }
const CARRIERS = ['w', 'w', 'w', 'x', 'y', 'y', 'v', 'z'] as const
const SITE = [
  'S\ta\t*\tLN:i:5000',
  'S\tb\t*\tLN:i:5000',
  ...Object.entries(OWN).map(([name, bp]) => `S\t${name}\t*\tLN:i:${bp}`),
  'L\ta\t+\tb\t+\t0M',
  ...Object.keys(OWN).flatMap(name => [
    `L\ta\t+\t${name}\t+\t0M`,
    `L\t${name}\t+\tb\t+\t0M`,
  ]),
  'W\tref\t0\tchr\t0\t10000\t>a>b',
  ...CARRIERS.map(
    (own, h) => `W\th${h + 1}\t1\tchr\t0\t${10_000 + OWN[own]}\t>a>${own}>b`,
  ),
].join('\n')

const lengthsHeld = CARRIERS.map(own => OWN[own])

const foldOf = (sites?: Sites, belowBp = 500) => {
  const fold = foldThreads(
    loadGraph(SITE, 'site', { referencePath: 'ref#0#chr' }),
    belowBp,
    sites === undefined ? {} : { sites },
  )
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return fold.graph
}

const siteOf = (graph: Graph) =>
  graph.nodes.find((node): node is GraphNode => !!node.alleleLengths)

// the site's band laid straight at 1 bp a unit, a stretch of n haplotypes n
// px wide
const strokesOf = (node: GraphNode) =>
  siteStrokes({
    lengths: node.alleleLengths!,
    longest: node.length,
    segments: [
      { x: 0, y: 0 },
      { x: node.length, y: 0 },
    ],
    yToX: 1,
    worldPerScreenPx: 1,
    color: 1,
    widthOf: haplotypes => haplotypes,
    tickColor: 2,
  })

const steps = (strokes: NodeStroke[]) =>
  strokes.filter(stroke => stroke.step !== undefined)
const ticks = (strokes: NodeStroke[]) =>
  strokes.filter(stroke => stroke.tick !== undefined)

test('by default a site is one node at its longest carrier, holding each length its carriers have', () => {
  const graph = foldOf()
  const site = siteOf(graph)!
  expect(graph.threadFold?.sites).toBe('collapsed')
  expect(site.length).toBe(4000)
  expect(site.alleleLengths).toEqual([
    { length: 1000, haplotypes: 3, longest: 3 },
    { length: 1010, haplotypes: 1, longest: 1 },
    { length: 2000, haplotypes: 2, longest: 2 },
    { length: 2600, haplotypes: 1, longest: 1 },
    { length: 4000, haplotypes: 1, longest: 1 },
  ])
  expect(graph.nodes.filter(node => !node.stable)).toHaveLength(1)
})

test('open, a site is a node for each run of lengths within the threshold of each other, and no node holds lengths', () => {
  const graph = foldOf('open')
  expect(siteOf(graph)).toBeUndefined()
  expect(
    graph.nodes
      .filter(node => !node.stable)
      .map(node => node.length)
      .toSorted((a, b) => a - b),
  ).toEqual([1000, 2000, 2600, 4000])
})

test("the band's thickness at each point is the haplotypes at least that long", () => {
  const drawn = steps(strokesOf(siteOf(foldOf())!))
  for (const at of [
    0.5, 999.5, 1000.5, 1009.5, 1010.5, 1999.5, 2000.5, 2599.5, 2600.5, 3999.5,
  ]) {
    const covering = drawn.filter(
      stroke => stroke.points[0]!.x <= at && at <= stroke.points.at(-1)!.x,
    )
    expect([at, covering.map(stroke => stroke.thickness * 2)]).toEqual([
      at,
      [lengthsHeld.filter(bp => bp >= at).length],
    ])
  }
})

test('a tick crosses the band at each exact length a carrier has, and nowhere else', () => {
  const crossings = ticks(strokesOf(siteOf(foldOf())!))
  expect(crossings.map(stroke => stroke.tick)).toEqual([
    1000, 1010, 2000, 2600, 4000,
  ])
  for (const stroke of crossings) {
    for (const point of stroke.points) {
      expect(point.x).toBeCloseTo(stroke.tick!, 6)
    }
  }
})

test('the band is the same at any threshold under its shortest length, so at any zoom', () => {
  const at500 = siteOf(foldOf(undefined, 500))!
  const at900 = siteOf(foldOf(undefined, 900))!
  expect(at900.alleleLengths).toEqual(at500.alleleLengths)
  expect(at900.length).toBe(at500.length)
  expect(strokesOf(at900)).toEqual(strokesOf(at500))
})

test('a haplotype in two pieces at the site counts once, at its longer length', () => {
  const graph = foldThreads(
    loadGraph(`${SITE}\nW\th8\t1\tchr2\t0\t11000\t>a>w>b`, 'pieces', {
      referencePath: 'ref#0#chr',
    }),
    500,
  )
  const site = graph.folded ? siteOf(graph.graph) : undefined
  expect(site?.alleleLengths?.[0]).toEqual({
    length: 1000,
    haplotypes: 4,
    longest: 3,
  })
})

test('a figure draws the band in steps by depth and its ticks', () => {
  const graph = foldOf()
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const batch = buildGeometry({
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    colorScheme: 'uniform',
    contigThickness: 6,
    connectorThickness: 2,
    drawPaths: false,
    nodeWidth: 'depth',
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  const site = siteOf(graph)!
  const run = batch.nodeStrokeRuns.get(site.id)!
  const strokes = batch.nodeStrokes.slice(run.start, run.start + run.count)
  expect(steps(strokes).map(stroke => stroke.step)).toEqual([8, 5, 4, 2, 1])
  const widths = steps(strokes).map(stroke => stroke.thickness)
  expect(widths.toSorted((a, b) => b - a)).toEqual(widths)
  expect(new Set(widths).size).toBeGreaterThan(1)
  expect(ticks(strokes)).toHaveLength(5)
})

// the site with d, 2,000 bp, after b on the reference, which the three
// haplotypes of 1,000 bp skip, so they are a thread of their own
const SPLIT = [
  ...SITE.split('\n').filter(line => !line.startsWith('W')),
  'S\td\t*\tLN:i:2000',
  'L\tb\t+\td\t+\t0M',
  'W\tref\t0\tchr\t0\t12000\t>a>b>d',
  ...CARRIERS.map(
    (own, h) =>
      `W\th${h + 1}\t1\tchr\t0\t${12_000 + OWN[own]}\t>a>${own}>b${own === 'w' ? '' : '>d'}`,
  ),
].join('\n')

test("a lit thread's lane through a band steps down over its own haplotypes' lengths alone", () => {
  const fold = foldThreads(
    loadGraph(SPLIT, 'split', { referencePath: 'ref#0#chr' }),
    500,
  )
  const graph = fold.folded ? fold.graph : undefined
  const site = siteOf(graph!)!
  const layout = layoutModeByValue('ordered').run(graph!, undefined)!
  const lit = (walk: string) => {
    const batch = buildGeometry({
      graph: graph!,
      nodeById: new Map(graph!.nodes.map(n => [n.id, n])),
      nodePositions: layout.nodePositions,
      colorScheme: 'uniform',
      contigThickness: 6,
      connectorThickness: 2,
      drawPaths: false,
      nodeWidth: 'depth',
      highlight: walkLift(graph!, threadLayers(graph!, [{ walk }])),
      axis: { scaleX: 0.1, scaleY: 0.1 },
    })
    const run = batch.nodeStrokeRuns.get(site.id)!
    return steps(
      batch.nodeStrokes
        .slice(run.start, run.start + run.count)
        .filter(stroke => !stroke.faded),
    )
  }
  const band = layout.nodePositions[site.id]!
  const reach = (strokes: NodeStroke[]) =>
    Math.hypot(
      strokes.at(-1)!.points.at(-1)!.x - band[0]!.x,
      strokes.at(-1)!.points.at(-1)!.y - band[0]!.y,
    ) / Math.hypot(band.at(-1)!.x - band[0]!.x, band.at(-1)!.y - band[0]!.y)
  expect(lit('h1#1#chr').map(stroke => stroke.step)).toEqual([3])
  expect(reach(lit('h1#1#chr'))).toBeCloseTo(0.25, 2)
  expect(lit('h8#1#chr').map(stroke => stroke.step)).toEqual([5, 4, 2, 1])
  expect(reach(lit('h8#1#chr'))).toBeCloseTo(1, 2)
})

test('a site a host hands back as open folds as it does open, and every node of it names the site', () => {
  const band = siteOf(foldOf())!
  expect(band.site).toEqual({ leaves: 5000, rejoins: 5000 })
  const fold = foldThreads(
    loadGraph(SITE, 'site', { referencePath: 'ref#0#chr' }),
    500,
    { openSites: [band.site!] },
  )
  const graph = fold.folded ? fold.graph : undefined
  const branches = graph?.nodes.filter(node => !node.stable) ?? []
  expect(siteOf(graph!)).toBeUndefined()
  expect(branches.map(node => node.length).toSorted((a, b) => a - b)).toEqual([
    1000, 2000, 2600, 4000,
  ])
  expect(branches.every(node => node.site?.leaves === 5000)).toBe(true)
})
