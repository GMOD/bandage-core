import { GRAPH_DEFAULTS } from '../grammar/defaults'
import { forceLayout } from '../pipeline'
import { graphPaint } from '../renderer/graphPaint'
import { drawnSpec } from '../renderer/specFixtures.fixture'
import { ASSUMED_FIT, fitRoom } from './fitAssumptions'
import { createForceLayoutCache } from './forceCache'
import { clearOfReference } from './referenceClearance'

import type { LayoutEngineKind } from '../layoutEngines'
import type { EngineSettings } from '../pipeline'
import type { Graph, GraphNode, NodeSegment } from '../types'

const stable = (start: number, rank: number) => ({
  refName: rank === 0 ? 'chr1' : 'alt',
  start,
  rank,
})

const backboneNode = (i: number): GraphNode => ({
  id: `b${i}+`,
  name: `b${i}`,
  length: 100,
  depth: 9,
  stable: stable(i * 100, 0),
})

const allele = (i: number, start: number): GraphNode => ({
  id: `a${i}+`,
  name: `a${i}`,
  length: 1,
  depth: 1,
  stable: stable(start, 1),
})

const flat = (x0: number, x1: number, y: number): NodeSegment[] => [
  { x: x0, y },
  { x: x1, y },
]

function backbone(count: number) {
  const nodes = Array.from({ length: count }, (_, i) => backboneNode(i))
  const positions = Object.fromEntries(
    nodes.map((n, i) => [n.id, flat(i * 100, i * 100 + 100, 0)]),
  )
  return { nodes, positions }
}

function extentOf(positions: Record<string, NodeSegment[]>) {
  return Object.values(positions)
    .flat()
    .reduce(
      (e, p) => ({
        minX: Math.min(e.minX, p.x),
        minY: Math.min(e.minY, p.y),
        maxX: Math.max(e.maxX, p.x),
        maxY: Math.max(e.maxY, p.y),
      }),
      { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
    )
}

// how far the reference's ink and a node's must stay apart, in layout units
// at the fit the clearance is sized for, with a drawing `width` units wide
function inkReach(graph: Graph, node: GraphNode, width: number) {
  const spec = drawnSpec(graph, {
    nodes: {
      encoding: { strokeWidth: { field: 'depth', scale: { type: 'sqrt' } } },
    },
  })
  const paint = graphPaint(spec, graph)
  const half = (n: GraphNode) => paint.width(n) / 2
  const reference = graph.nodes.filter(n => n.stable?.rank === 0)
  const widestReference = reference.reduce((w, n) => Math.max(w, half(n)), 0)
  return ((widestReference + half(node)) * width) / fitRoom(ASSUMED_FIT).width
}

test('an allele drawn on the reference line is laid beside it, clear of its ink, where the layout bent it', () => {
  const { nodes, positions } = backbone(30)
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = { ...positions, [a.id]: flat(1050, 1051, 0.3) }
  const out = clearOfReference(graph, laid, extentOf(laid))
  const reach = inkReach(graph, a, 3000)
  for (const p of out[a.id]!) {
    expect(p.y).toBeGreaterThan(reach)
    expect(p.y).toBeLessThan(2 * reach)
  }
  const [start, end] = out[a.id]!
  expect(start!.x).toBeCloseTo(1050)
  expect(end!.x).toBeCloseTo(1051)
})

test('the reference does not move', () => {
  const { nodes, positions } = backbone(30)
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = { ...positions, [a.id]: flat(1050, 1051, -0.3) }
  const out = clearOfReference(graph, laid, extentOf(laid))
  for (const n of nodes) {
    expect(out[n.id]).toEqual(positions[n.id])
  }
  expect(out[a.id]![0]!.y).toBeLessThan(-inkReach(graph, a, 3000))
})

test('thousands of alleles denser than the pixels along the reference all clear its ink, in their order along it and across it', () => {
  const { nodes, positions } = backbone(30)
  const alleles = Array.from({ length: 3000 }, (_, i) => allele(i, i))
  const graph: Graph = { name: 'g', nodes: [...nodes, ...alleles], edges: [] }
  const laid = {
    ...positions,
    ...Object.fromEntries(
      alleles.map((a, i) => [a.id, flat(i, i + 0.5, 0.2 + (i % 3) * 0.2)]),
    ),
  }
  const out = clearOfReference(graph, laid, extentOf(laid))
  const reach = inkReach(graph, alleles[0]!, 3000)
  alleles.forEach((a, i) => {
    const [start, end] = out[a.id]!
    expect(start!.y).toBeGreaterThan(reach)
    expect(start!.x).toBeCloseTo(i)
    expect(end!.x).toBeCloseTo(i + 0.5)
  })
  const depths = alleles.slice(0, 3).map(a => out[a.id]![0]!.y)
  expect(depths[0]!).toBeLessThan(depths[1]!)
  expect(depths[1]!).toBeLessThan(depths[2]!)
})

test('a loop that stands out of the ink runs down to the reference, and a piece that lies in it is laid beside it', () => {
  const { nodes, positions } = backbone(30)
  const loop = [allele(0, 1000), allele(1, 1050), allele(2, 1100)]
  const inInk = allele(3, 2000)
  const graph: Graph = {
    name: 'g',
    nodes: [...nodes, ...loop, inInk],
    edges: [
      { from: loop[0]!.id, to: loop[1]!.id },
      { from: loop[1]!.id, to: loop[2]!.id },
    ],
  }
  const laid = {
    ...positions,
    [loop[0]!.id]: [
      { x: 1000, y: 1 },
      { x: 1000, y: 150 },
    ],
    [loop[1]!.id]: flat(1000, 1100, 200),
    [loop[2]!.id]: [
      { x: 1100, y: 150 },
      { x: 1100, y: 1 },
    ],
    [inInk.id]: flat(2000, 2001, 1),
  }
  const out = clearOfReference(graph, laid, extentOf(laid))
  for (const { id } of loop) {
    expect(out[id]).toEqual(laid[id])
  }
  expect(out[inInk.id]![0]!.y).toBeGreaterThan(inkReach(graph, inInk, 3000))
})

test('a node lying across the line goes to the side most of it is on', () => {
  const { nodes, positions } = backbone(30)
  const a: GraphNode = { ...allele(0, 1000), length: 40 }
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = {
    ...positions,
    [a.id]: [
      { x: 1000, y: -0.1 },
      { x: 1010, y: 0.4 },
      { x: 1020, y: 0.5 },
    ],
  }
  const out = clearOfReference(graph, laid, extentOf(laid))
  for (const p of out[a.id]!) {
    expect(p.y).toBeGreaterThan(inkReach(graph, a, 3000))
  }
})

test('a node the push would carry into another stretch of the reference, where the drawing folds back, stays where the layout put it', () => {
  const { nodes, positions } = backbone(30)
  const fold: GraphNode = { ...backboneNode(30), stable: stable(3000, 0) }
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, fold, a], edges: [] }
  const laid = {
    ...positions,
    [fold.id]: flat(3000, 0, 20),
    [a.id]: flat(1050, 1051, 0.3),
  }
  const out = clearOfReference(graph, laid, extentOf(laid))
  expect(out[a.id]).toEqual(laid[a.id])
})

async function laidBy(engine: LayoutEngineKind) {
  const { nodes, positions } = backbone(30)
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = { ...positions, [a.id]: flat(1050, 1051, 0.3) }
  const { result } = await forceLayout(graph, { layout: { engine } }, () =>
    Promise.resolve({ result: { nodePositions: laid }, duration: 0 }),
  )
  return { graph, a, laid, out: result.nodePositions }
}

test('the stress engine, which lays the reference straight, has an allele on the line laid beside it', async () => {
  const { graph, a, out } = await laidBy('stress')
  for (const p of out[a.id]!) {
    expect(p.y).toBeGreaterThan(inkReach(graph, a, 3000))
  }
})

test('FMMM, which bends the reference, has every node left where it laid it', async () => {
  const { laid, out } = await laidBy('fmmm')
  expect(out).toEqual(laid)
})

// how far the allele lands off the reference line, of the 3000-unit backbone
function allelePushed(fit?: { width: number; height: number }) {
  const { nodes, positions } = backbone(30)
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = { ...positions, [a.id]: flat(1050, 1051, 0.3) }
  const out = clearOfReference(graph, laid, extentOf(laid), fit)
  return out[a.id]![0]!.y - 0.3
}

test('the clearance is sized for the fit a host passes: wider in layout units in a narrower pane, the same in px', () => {
  const narrow = allelePushed({ width: 900, height: 280 })
  const assumed = allelePushed({ width: 1200, height: 280 })
  expect(narrow).toBeGreaterThan(assumed)
  expect((narrow * (900 - 80)) / 3000).toBeCloseTo(
    (assumed * (1200 - 80)) / 3000,
  )
})

test('a tall pane narrows the clearance only where its height binds the fit', () => {
  expect(allelePushed({ width: 1200, height: 800 })).toBe(
    allelePushed({ width: 1200, height: 280 }),
  )
})

test('with no fit the clearance is sized for the assumed one', () => {
  expect(allelePushed()).toBe(allelePushed(ASSUMED_FIT))
})

async function laidAt(
  settings: Parameters<typeof forceLayout>[1],
  fit?: { width: number; height: number },
) {
  const { nodes, positions } = backbone(30)
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = { ...positions, [a.id]: flat(1050, 1051, 0.3) }
  const { result } = await forceLayout(
    graph,
    settings,
    () => Promise.resolve({ result: { nodePositions: laid }, duration: 0 }),
    fit,
  )
  return {
    laid,
    out: result.nodePositions,
    pushed: result.nodePositions[a.id]![0]!.y,
  }
}

test('FMMM leaves every node where it was laid', async () => {
  const { laid, out } = await laidAt({
    layout: { engine: 'fmmm', quality: 2, linear: false, spread: 'auto' },
  })
  expect(out).toEqual(laid)
})

test('the stress engine lays an allele clear of the reference at the fit forceLayout is given: further in layout units for a narrower pane, the same in px', async () => {
  const stress: EngineSettings = { layout: { engine: 'stress' } }
  const narrow = (await laidAt(stress, { width: 900, height: 280 })).pushed
  const assumed = (await laidAt(stress)).pushed
  expect(narrow).toBeGreaterThan(assumed)
  expect(((narrow - 0.3) * (900 - 80)) / 3000).toBeCloseTo(
    ((assumed - 0.3) * (1200 - 80)) / 3000,
  )
})

test('a pane whose height binds the fit widens the clearance in layout units by the fit it gives', () => {
  const { nodes, positions } = backbone(30)
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = { ...positions, [a.id]: flat(1050, 1051, 0.3) }
  const tall = { minX: 0, maxX: 3000, minY: 0, maxY: 1500 }
  const pushed = (height: number) =>
    clearOfReference(graph, laid, tall, { width: 1200, height })[a.id]![0]!.y -
    0.3
  expect(pushed(280) / pushed(800)).toBeCloseTo(
    (1200 - 80) / 3000 / ((280 - 80) / 1500),
  )
})

test("a figure that states no size is laid out for its own 1200 by 800 pane, which where the drawing's height binds is no 280 px track's", () => {
  const { nodes, positions } = backbone(30)
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = { ...positions, [a.id]: flat(1050, 1051, 0.3) }
  const tall = { minX: 0, maxX: 3000, minY: 0, maxY: 1500 }
  const pushed = (fit: { width: number; height: number }) =>
    clearOfReference(graph, laid, tall, fit)[a.id]![0]!.y
  expect(pushed(GRAPH_DEFAULTS)).toBe(pushed({ width: 1200, height: 800 }))
  expect(pushed(GRAPH_DEFAULTS)).not.toBe(pushed({ width: 1200, height: 280 }))
})

test("through the cache a stress layout is forceLayout's at the fit it is asked for", async () => {
  const { nodes, positions } = backbone(30)
  const a = allele(0, 1050)
  const graph: Graph = { name: 'g', nodes: [...nodes, a], edges: [] }
  const laid = { ...positions, [a.id]: flat(1050, 1051, 0.3) }
  const engine = () =>
    Promise.resolve({ result: { nodePositions: laid }, duration: 0 })
  const stress: EngineSettings = { layout: { engine: 'stress' } }
  const narrow = { width: 900, height: 280 }
  const cached = await createForceLayoutCache().layout(
    graph,
    stress,
    engine,
    narrow,
  )
  const direct = await forceLayout(graph, stress, engine, narrow)
  expect(cached.result.nodePositions).toEqual(direct.result.nodePositions)
  expect(cached.result.nodePositions).not.toEqual(
    (await forceLayout(graph, stress, engine)).result.nodePositions,
  )
})
