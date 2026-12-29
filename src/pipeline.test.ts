import { readFileSync } from 'node:fs'

import { isBackbone } from './anchoredNodes'
import { spreadFor } from './bubbleSpreads'
import { departureTable } from './gfa/departures'
import {
  drawnLengthFor,
  drawnNodeLength,
  layoutScaling,
  loopsOf,
} from './layout/drawnScale'
import { ASSUMED_FIT } from './layout/fitAssumptions'
import { KEPT_CAPSULE } from './layout/keptArches'
import { CURVE_PIECES } from './layout/smoothPositions'
import { layoutEngine } from './layoutEngines'
import {
  drawingBounds,
  engineKey,
  engineRequest,
  engineSettingsOf,
  fitTransform,
  forceLayout,
  layoutExtent,
  loadGraph,
  keptLoopFloor,
  loopFloor,
} from './pipeline'

import type { BubbleSpread } from './bubbleSpreads'
import type { FitSize } from './layout/fitAssumptions'
import type { EngineSettings } from './pipeline'
import type { Graph, GraphNode, NodeSegment } from './types'

test('padTop moves the drawing down by the room it adds', () => {
  const bounds = { minX: 0, minY: 0, w: 100, h: 100 }
  const plain = fitTransform(bounds, 280, 280, false)!
  const padded = fitTransform(bounds, 280, 302, false, { padTop: 62 })!
  expect(padded.scale).toBe(plain.scale)
  expect(padded.translateY).toBe(plain.translateY + 22)
})

const graph: Graph = {
  name: 'pair',
  nodes: [
    { id: 'a', name: 'a', length: 1000, depth: 1 },
    { id: 'b', name: 'b', length: 1000, depth: 1 },
  ],
  edges: [{ from: 'a', to: 'b' }],
}
const engine: EngineSettings = {
  layout: { quality: 2, linear: false, spread: 'auto' },
}

test('spacing and component separation scale what the engine is handed', () => {
  const plain = engineRequest(graph, layoutScaling(graph), engine).options
  const spaced = engineRequest(graph, layoutScaling(graph), {
    layout: { ...engine.layout, spacing: 3, separation: 2 },
  }).options
  expect(spaced.edgeLength).toBe(plain.edgeLength * 3)
  expect(spaced.componentSeparation).toBe(
    (plain.componentSeparation as number) * 2,
  )
})

test('a layout at another spacing is cached apart', () => {
  const keyed = (settings: EngineSettings) =>
    engineKey(graph, { ...engine, ...settings })
  expect(keyed({ layout: { ...engine.layout, spacing: 2 } })).not.toBe(
    engineKey(graph, engine),
  )
  expect(keyed({ layout: { ...engine.layout, spacing: 1 } })).toBe(
    engineKey(graph, engine),
  )
  expect(keyed({ layout: { ...engine.layout, separation: 2 } })).not.toBe(
    engineKey(graph, engine),
  )
  expect(keyed({ deletions: { show: false } })).not.toBe(
    engineKey(graph, engine),
  )
  expect(keyed({ deletions: { show: true } })).toBe(engineKey(graph, engine))
})

test('a stress layout sized for another fit is cached apart, and one with none is the assumed fit', () => {
  const stress: EngineSettings = {
    layout: { ...engine.layout, engine: 'stress' },
  }
  expect(engineKey(graph, stress, { width: 900, height: 280 })).not.toBe(
    engineKey(graph, stress),
  )
  expect(engineKey(graph, stress, { width: 1200, height: 600 })).not.toBe(
    engineKey(graph, stress),
  )
  expect(engineKey(graph, stress, ASSUMED_FIT)).toBe(engineKey(graph, stress))
  expect(engineKey(graph, stress, { width: 0, height: 0 })).toBe(
    engineKey(graph, stress),
  )
})

test('a force layout draws its nodes start to end', async () => {
  const { result } = await forceLayout(graph, engine, () =>
    Promise.resolve({
      result: {
        nodePositions: {
          a: [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
          ],
          b: [
            { x: 20, y: 0 },
            { x: 30, y: 0 },
          ],
        },
      },
      duration: 0,
    }),
  )
  expect(result.stranded).toBe(true)
})

test('a force layout of a graph folded to threads draws each node as a curve through the points placed, and any other graph as placed', async () => {
  const laid = (g: Graph) =>
    forceLayout(g, engine, () =>
      Promise.resolve({
        result: {
          nodePositions: {
            a: [
              { x: 0, y: 0 },
              { x: 10, y: 0 },
            ],
            b: [
              { x: 20, y: 5 },
              { x: 30, y: 15 },
            ],
          },
        },
        duration: 0,
      }),
    )
  const folded = await laid({
    ...graph,
    threadFold: {
      belowBp: 50,
      haplotypes: 1,
      walks: 1,
      stepless: 0,
      departing: [],
    },
  })
  const plain = await laid(graph)
  const lengths = (positions: Record<string, NodeSegment[]>) =>
    Object.values(positions).map(line => line.length)
  expect(
    lengths(folded.result.nodePositions).every(
      n => n > 2 && (n - 1) % CURVE_PIECES === 0,
    ),
  ).toBe(true)
  expect(lengths(plain.result.nodePositions).some(n => n <= 2)).toBe(true)
})

const anchored: Graph = {
  name: 'backbone',
  nodes: [0, 1, 2].map(i => ({
    id: `r${i}`,
    name: `r${i}`,
    length: 1000,
    depth: 1,
    stable: { refName: 'chr1', start: i * 1000, rank: 0 },
  })),
  edges: [
    { from: 'r0', to: 'r1' },
    { from: 'r1', to: 'r2' },
  ],
}

// FMMM drew the seeded backbone in waves, its coarsest level buckling a chain
// seeded at a quarter of the length it balances at; stress reads seeds as
// positions
test('an anchored graph seeds FMMM four times as far out as stress', () => {
  const seeds = (e: 'fmmm' | 'stress') =>
    engineRequest(anchored, layoutScaling(anchored), {
      layout: { ...engine.layout, engine: e },
    }).graph.nodes.map(n => [n.x, n.y])
  const stress = seeds('stress')
  expect(stress.some(([x]) => x! > 0)).toBe(true)
  expect(seeds('fmmm')).toEqual(stress.map(([x, y]) => [x! * 4, y! * 4]))
})

test('only a graph with no reference asks FMMM for iterations scaled to it', () => {
  const unanchored: Graph = {
    ...anchored,
    nodes: anchored.nodes.map(({ stable, ...node }) => node),
  }
  const iterations = (cut: Graph) =>
    engineRequest(cut, layoutScaling(cut), engine).options.iterations
  expect(iterations(unanchored)).toBe('scaled')
  expect(iterations(anchored)).toBeUndefined()
})

test("an engine no build has is the graph's own to the seeds, the request and the cache key alike", () => {
  const written = JSON.parse(
    '{ "layout": { "engine": "Stress" } }',
  ) as EngineSettings
  expect(engineSettingsOf(written, anchored).engine).toBe('stress')
  const request = (settings: EngineSettings) =>
    engineRequest(anchored, layoutScaling(anchored), settings)
  const own: EngineSettings = { layout: { ...engine.layout, engine: 'stress' } }
  const unknown: EngineSettings = {
    layout: { ...engine.layout, ...written.layout },
  }
  expect(request(unknown)).toEqual(request(own))
  expect(engineKey(anchored, unknown)).toBe(engineKey(anchored, own))
})

// Seeded at drawn length, FMMM bent the 571 bp gap's reference into waves
// 7% of its length deep
test('FMMM draws a seeded reference close to straight', async () => {
  const gap571 = loadGraph(
    readFileSync('test_data/hprc_gap571.gfa', 'utf8'),
    'gap571',
    { referencePath: 'GRCh38' },
  )
  const { result } = await forceLayout(
    gap571,
    { layout: { engine: 'fmmm' } },
    layoutEngine,
  )
  const line = gap571.nodes
    .filter(isBackbone)
    .sort((a, b) => a.stable.start - b.stable.start)
    .flatMap(node => result.nodePositions[node.id] ?? [])
  const first = line[0]!
  const last = line.at(-1)!
  const length = Math.hypot(last.x - first.x, last.y - first.y)
  let deepest = 0
  for (const p of line) {
    deepest = Math.max(
      deepest,
      Math.abs(
        (last.x - first.x) * (first.y - p.y) -
          (first.x - p.x) * (last.y - first.y),
      ) / length,
    )
  }
  expect(deepest / length).toBeLessThan(0.04)
})

// HPRC chr1:103,618,800-103,620,300: HG00099#1 rejoins the reference inside
// the window from 30 kb of its own sequence that left it 7 kb before the cut,
// and the fit to every node drew the window's reference at a quarter of the
// pane
function tailedGraph(
  leavePos: number,
  walks: string[][] = [],
  rejoinPos = 1000,
): Graph {
  const departures = departureTable([
    {
      name: 'HG00099#1#c',
      hapStart: 0,
      ownBp: 20_000,
      missingBp: 0,
      leavePos,
      leaveReversed: false,
      leavePasses: 1,
      rejoinPos,
      rejoinReversed: false,
      rejoinPasses: 1,
      fromSteps: false,
    },
  ])
  return {
    name: 'tailed',
    nodes: [
      ...[0, 1, 2].map(i => ({
        id: `r${i}`,
        name: `r${i}`,
        length: 1000,
        depth: 1,
        stable: { refName: 'GRCh38#0#chr1', start: i * 1000, rank: 0 },
      })),
      { id: 't0', name: 't0', length: 10_000, depth: 1 },
      { id: 't1', name: 't1', length: 10_000, depth: 1 },
    ],
    edges: [
      { from: 'r0', to: 'r1' },
      { from: 'r1', to: 'r2' },
      { from: 't0', to: 't1' },
      { from: 't1', to: 'r1' },
    ],
    paths: [
      { name: 'GRCh38#0#chr1', nodeIds: ['r0', 'r1', 'r2'] },
      ...walks.map((nodeIds, i) => ({ name: `HG0000${i}#1#c`, nodeIds })),
    ],
    referencePath: 'GRCh38#0#chr1',
    departures: {
      ...departures,
      offsets: Int32Array.of(0, 2),
      steps: Int32Array.of(3, 4),
      reversed: Uint8Array.of(0, 0),
    },
  }
}

async function stressBounds(tailed: Graph) {
  const { result } = await forceLayout(
    tailed,
    { layout: { engine: 'stress' } },
    layoutEngine,
  )
  const reference = Object.fromEntries(
    ['r0', 'r1', 'r2'].map(id => [id, result.nodePositions[id]!]),
  )
  return {
    fit: drawingBounds(result),
    nodes: layoutExtent(result.nodePositions),
    reference: layoutExtent(reference),
  }
}

test('the fit frames the cut without a departure running off past its end', async () => {
  const { fit, nodes, reference } = await stressBounds(tailedGraph(-6000))
  expect(nodes.maxX - nodes.minX).toBeGreaterThan(
    2 * (reference.maxX - reference.minX),
  )
  expect(fit.minX).toBe(reference.minX)
  expect(fit.w).toBe(reference.maxX - reference.minX)
})

test('the fit frames the cut without a departure that rejoins past its end', async () => {
  const { fit, nodes, reference } = await stressBounds(
    tailedGraph(500, [], 9000),
  )
  expect(nodes.maxX - nodes.minX).toBeGreaterThan(
    2 * (reference.maxX - reference.minX),
  )
  expect(fit.minX).toBe(reference.minX)
  expect(fit.w).toBe(reference.maxX - reference.minX)
})

test('the fit leaves out the steps of a departure past the cut wherever the cut lists them', async () => {
  const tailed = tailedGraph(-6000)
  const tailsFirst = {
    ...tailed,
    nodes: [...tailed.nodes.slice(3), ...tailed.nodes.slice(0, 3)],
    departures: { ...tailed.departures!, steps: Int32Array.of(0, 1) },
  }
  expect(await stressBounds(tailsFirst)).toEqual(await stressBounds(tailed))
})

test('the fit frames a departure that leaves and rejoins on the cut', async () => {
  const { fit, nodes } = await stressBounds(tailedGraph(2500))
  expect(fit).toEqual({
    minX: nodes.minX,
    minY: nodes.minY,
    w: nodes.maxX - nodes.minX,
    h: nodes.maxY - nodes.minY,
  })
})

test('the fit frames the steps of a departure a walk carries', async () => {
  const { fit, nodes } = await stressBounds(tailedGraph(-6000, [['t0', 't1']]))
  expect(fit.w).toBe(nodes.maxX - nodes.minX)
})

// 20 kb of reference then 199 nodes of 500 bp, a 1 bp allele beside each
// join, and a 100 kb run of a haplotype's own leaving and rejoining the middle
function looped(anchor: boolean): Graph {
  const node = (id: string, length: number, start: number, rank: number) => ({
    id,
    name: id,
    length,
    depth: 1,
    ...(anchor ? { stable: { refName: 'chr1', start, rank } } : {}),
  })
  const reference = Array.from({ length: 200 }, (_, i) =>
    i === 0
      ? node('r0', 20_000, 0, 0)
      : node(`r${i}`, 500, 19_500 + i * 500, 0),
  )
  const alleles = reference
    .slice(1)
    .map((_, i) => node(`a${i}`, 1, 20_000 + i * 500, 1))
  return {
    name: 'looped',
    nodes: [...reference, ...alleles, node('own', 100_000, 69_500, 1)],
    edges: [
      ...alleles.flatMap((a, i) => [
        { from: `r${i}`, to: `r${i + 1}` },
        { from: `r${i}`, to: a.id },
        { from: a.id, to: `r${i + 1}` },
      ]),
      { from: 'r99', to: 'own' },
      { from: 'own', to: 'r100' },
    ],
  }
}

const arcLength = (line: NodeSegment[] = []) =>
  line
    .slice(1)
    .reduce(
      (sum, p, i) => sum + Math.hypot(p.x - line[i]!.x, p.y - line[i]!.y),
      0,
    )

async function ownDrawn(
  g: Graph,
  bubbleSpread: 'auto' | 'compress',
  fit?: FitSize,
) {
  const { result } = await forceLayout(
    g,
    { layout: { spread: bubbleSpread } },
    layoutEngine,
    fit,
  )
  return arcLength(result.nodePositions.own)
}

const requested = (nodes: GraphNode[]) =>
  nodes.reduce((sum, n) => sum + n.length, 0) / 1000

const loopFloorOf = (g: Graph, fit?: FitSize) =>
  loopFloor(fit) *
  requested(layoutScaling(g, spreadFor('compress')).nodes.filter(isBackbone))

test('under compress a 100 kb run off the reference draws at least the loop floor, and still shorter than its bp', async () => {
  const g = looped(true)
  const compressed = await ownDrawn(g, 'compress')
  expect(compressed).toBeGreaterThanOrEqual(loopFloorOf(g))
  expect(compressed).toBeLessThan((await ownDrawn(g, 'auto')) / 2)
})

test('under the proportional spread a loop a cut fold kept that draws short is a capsule, at least the length of its size and to scale where that is longer, and one longer or with no fold draws its own length', async () => {
  // 2 kb insertions every 200 kb of 10 Mb of reference: 0.2 px each drawn
  // to scale
  const node = (id: string, length: number, start: number, rank: number) => ({
    id,
    name: id,
    length,
    depth: 1,
    stable: { refName: 'chr1', start, rank },
  })
  const backbone = Array.from({ length: 50 }, (_, i) =>
    node(`r${i}`, 200_000, i * 200_000, 0),
  )
  const insertions = backbone.slice(1).map((_, i) => node(`a${i}`, 2000, 0, 1))
  // a 300 kb one, 34 px to scale, under KEPT_CAPSULE's 38, and a 600 kb one,
  // 67 px, over it
  const big = node('big', 300_000, 0, 2)
  const long = node('long', 600_000, 0, 3)
  const g: Graph = {
    name: 'kept',
    nodes: [...backbone, ...insertions, big, long],
    edges: [
      ...insertions.flatMap((a, i) => [
        { from: `r${i}`, to: `r${i + 1}` },
        { from: `r${i}`, to: a.id },
        { from: a.id, to: `r${i + 1}` },
      ]),
      { from: 'r20', to: 'big' },
      { from: 'big', to: 'r21' },
      { from: 'r30', to: 'long' },
      { from: 'long', to: 'r31' },
    ],
  }
  // each insertion's drawn length, and the reference's, in the layout's units
  const drawn = async (laid: Graph) => {
    const { nodePositions } = (
      await forceLayout(laid, { layout: { engine: 'stress' } }, layoutEngine)
    ).result
    return {
      shortest: insertions.reduce(
        (least, a) => Math.min(least, arcLength(nodePositions[a.id])),
        Infinity,
      ),
      big: arcLength(nodePositions.big),
      long: arcLength(nodePositions.long),
      reference: backbone.reduce(
        (sum, r) => sum + arcLength(nodePositions[r.id]),
        0,
      ),
    }
  }
  const drawnPx = (length: number, reference: number) =>
    length / (keptLoopFloor() * reference)
  const least = KEPT_CAPSULE.sizes[0].lengthPx
  const plain = await drawn(g)
  expect(drawnPx(plain.shortest, plain.reference)).toBeLessThan(least / 2)
  const kept = await drawn({
    ...g,
    // over the 300 kb and 600 kb sites, so the pick, not the plain fold,
    // keeps them
    variantFold: { belowBp: 700_000, columnBp: 800_000 },
  })
  // the capsule is laid along the drawn reference, a little shorter than the
  // pane the plan sizes it for
  const shortest = drawnPx(kept.shortest, kept.reference)
  expect(shortest).toBeGreaterThan(0.9 * least)
  expect(shortest).toBeLessThan(1.2 * least)
  // 300 kb against 10 Mb of reference, to scale
  const bigShare = kept.big / kept.reference
  expect(bigShare).toBeGreaterThan(0.9 * 0.03)
  expect(bigShare).toBeLessThan(1.2 * 0.03)
  // drawn longer than a capsule may be, it keeps its length (to the engine's
  // segment, a few %)
  expect(
    kept.long / kept.reference / (plain.long / plain.reference),
  ).toBeCloseTo(1, 1)
})

test('a kept allele under half the reference it bypasses is laid out as a skip, both its links routed and its node never lifted to a capsule', async () => {
  // a 1 bp allele from r9 to r11, bypassing r10's 100 kb of 10 Mb, 11 px
  // across the pane
  const node = (id: string, length: number, start: number, rank: number) => ({
    id,
    name: id,
    length,
    depth: 1,
    stable: { refName: 'chr1', start, rank },
  })
  const backbone = Array.from({ length: 100 }, (_, i) =>
    node(`r${i}`, 100_000, i * 100_000, 0),
  )
  // 2 kb insertions beside it, every other junction, as a cut's kept sites
  // split the reference into runs: a few hundred, as on whole chromosomes,
  // where the engine's 5-unit floor draws the 1 bp allele under a px
  const insertions = Array.from({ length: 45 }, (_, i) =>
    node(`a${i}`, 2000, 0, 2),
  )
  const g: Graph = {
    name: 'deleted',
    nodes: [...backbone, ...insertions, node('del', 1, 0, 1)],
    edges: [
      ...backbone.slice(1).map((r, i) => ({ from: `r${i}`, to: r.id })),
      ...insertions.flatMap((a, i) => [
        { from: `r${50 + i}`, to: a.id },
        { from: a.id, to: `r${51 + i}` },
      ]),
      { from: 'r9', to: 'del' },
      { from: 'del', to: 'r11' },
    ],
    variantFold: { belowBp: 1_000_000, columnBp: 1_200_000 },
  }
  const { result } = await forceLayout(
    g,
    { layout: { engine: 'stress' } },
    layoutEngine,
  )
  const opens = g.edges.findIndex(e => e.to === 'del')
  const closes = g.edges.findIndex(e => e.from === 'del')
  expect(result.deletionRoutes![opens]).toBeDefined()
  expect(result.deletionRoutes![closes]).toBeDefined()
  const reference = backbone.reduce(
    (sum, r) => sum + arcLength(result.nodePositions[r.id]),
    0,
  )
  expect(arcLength(result.nodePositions.del)).toBeLessThan(
    keptLoopFloor() * KEPT_CAPSULE.sizes[0].lengthPx * reference,
  )
})

test('a site the plain fold keeps is laid out the same with and without the pick: no capsule, no arch, none of its nodes left out and none of its links rerouted', async () => {
  const node = (id: string, length: number, start: number, rank: number) => ({
    id,
    name: id,
    length,
    depth: 1,
    stable: { refName: 'chr1', start, rank },
  })
  const backbone = Array.from({ length: 100 }, (_, i) =>
    node(`r${i}`, 100_000, i * 100_000, 0),
  )
  // the pick's 2 kb insertions, under the fold's 1 Mb
  const insertions = Array.from({ length: 45 }, (_, i) =>
    node(`a${i}`, 2000, 0, 2),
  )
  // a 5 kb allele entered after r9 and after r10 and leaving before r22: it
  // lands over 1.2 Mb, at or over the fold's size, so the plain fold keeps it
  // the cut as the pick folds it, and as the plain fold does, without the
  // pick's insertions
  const graphWith = (variantFold: Graph['variantFold']): Graph => {
    const added = variantFold?.columnBp ? insertions : []
    return {
      name: 'plain',
      nodes: [...backbone, ...added, node('plain', 5000, 0, 1)],
      edges: [
        ...backbone.slice(1).map((r, i) => ({ from: `r${i}`, to: r.id })),
        ...added.flatMap((a, i) => [
          { from: `r${50 + i}`, to: a.id },
          { from: a.id, to: `r${51 + i}` },
        ]),
        { from: 'r9', to: 'plain' },
        { from: 'r10', to: 'plain' },
        { from: 'plain', to: 'r22' },
      ],
      variantFold,
    }
  }
  const drawn = async (variantFold: Graph['variantFold']) => {
    const g = graphWith(variantFold)
    const { result } = await forceLayout(
      g,
      { layout: { engine: 'stress' } },
      layoutEngine,
    )
    const reference = backbone.reduce(
      (sum, r) => sum + arcLength(result.nodePositions[r.id]),
      0,
    )
    const links = g.edges.flatMap((e, k) =>
      e.from === 'plain' || e.to === 'plain' ? [k] : [],
    )
    return {
      share: arcLength(result.nodePositions.plain) / reference,
      capsule: result.kept?.capsules.plain,
      arched: result.kept?.arches.includes('plain') ?? false,
      routed: links.filter(k => result.deletionRoutes?.[k]),
    }
  }
  const picked = await drawn({ belowBp: 1_000_000, columnBp: 1_200_000 })
  const plain = await drawn({ belowBp: 1_000_000 })
  for (const laid of [picked, plain]) {
    expect(laid.capsule).toBeUndefined()
    expect(laid.arched).toBe(false)
    expect(laid.routed).toEqual([])
    expect(laid.share).toBeGreaterThan(0)
  }
  expect(picked.share / plain.share).toBeCloseTo(1, 1)
})

test('the loop floor is sized for the fit a host passes: a narrower pane holds a longer share of the reference, the same in px', () => {
  const narrow = { width: 900, height: 280 }
  expect(loopFloor()).toBe(loopFloor(ASSUMED_FIT))
  expect(loopFloor(narrow)).toBeGreaterThan(loopFloor())
  expect(loopFloor(narrow) * (900 - 80)).toBeCloseTo(loopFloor() * (1200 - 80))
})

test('under compress a run off the reference draws at least the loop floor of the fit it was laid out for', async () => {
  const g = looped(true)
  const narrow = { width: 900, height: 280 }
  expect(await ownDrawn(g, 'compress', narrow)).toBeGreaterThanOrEqual(
    loopFloorOf(g, narrow),
  )
  expect(await ownDrawn(g, 'compress', narrow)).toBeGreaterThan(
    await ownDrawn(g, 'compress'),
  )
})

test('a force layout with no fit is the one at the assumed fit', async () => {
  const g = looped(true)
  const laidOut = (fit?: FitSize) =>
    forceLayout(g, { layout: { spread: 'compress' } }, layoutEngine, fit)
  expect((await laidOut()).result.nodePositions).toEqual(
    (await laidOut(ASSUMED_FIT)).result.nodePositions,
  )
})

test('a layout under compress says its lengths are compressed, and one under a proportional spread does not', async () => {
  const g = looped(true)
  const laidOut = (bubbleSpread: BubbleSpread) =>
    forceLayout(g, { layout: { spread: bubbleSpread } }, layoutEngine)
  expect((await laidOut('compress')).result.compressed).toBe(true)
  for (const spread of ['auto', 'open', 'wide'] as const) {
    expect((await laidOut(spread)).result.compressed).toBeUndefined()
  }
})

test('with no reference to hide under, compress pulls a 100 kb run in by its law alone', async () => {
  expect(await ownDrawn(looped(false), 'compress')).toBeLessThan(
    loopFloorOf(looped(true)) / 2,
  )
})

test('the loop floor leaves the reference, and every proportional spread, as they were', () => {
  const g = looped(true)
  const backbone = (floor: number) =>
    layoutScaling(g, spreadFor('compress'), floor).nodes.filter(isBackbone)
  expect(backbone(loopFloor())).toEqual(backbone(0))
  for (const spread of ['auto', 'open', 'wide']) {
    expect(layoutScaling(g, spreadFor(spread), loopFloor())).toEqual(
      layoutScaling(g, spreadFor(spread)),
    )
  }
})

// looped's reference with three loops off it: 99.8 kb in one run of two
// nodes, 50 kb in one run of one, and 22.3 kb in three runs that a skip from
// the first to the last cuts apart
function loops(): Graph {
  const g = looped(true)
  const node = (id: string, length: number, start: number) => ({
    id,
    name: id,
    length,
    depth: 1,
    stable: { refName: 'chr1', start, rank: 1 },
  })
  return {
    ...g,
    nodes: [
      ...g.nodes.filter(n => n.id !== 'own'),
      node('lead', 10_000, 39_500),
      node('long', 89_842, 39_500),
      node('half', 50_000, 69_500),
      node('x1', 200, 119_500),
      node('x2', 7432, 119_500),
      node('x3', 14_664, 119_500),
    ],
    edges: [
      ...g.edges.filter(e => e.from !== 'own' && e.to !== 'own'),
      { from: 'r39', to: 'lead' },
      { from: 'lead', to: 'long' },
      { from: 'long', to: 'r40' },
      { from: 'r99', to: 'half' },
      { from: 'half', to: 'r100' },
      { from: 'r139', to: 'x1' },
      { from: 'x1', to: 'x2' },
      { from: 'x2', to: 'x3' },
      { from: 'x3', to: 'r140' },
      { from: 'x1', to: 'x3' },
    ],
  }
}

const compressed = (g: Graph) =>
  layoutScaling(g, spreadFor('compress'), loopFloor()).nodes

const requestedOf = (g: Graph, ids: string[]) =>
  requested(compressed(g).filter(n => ids.includes(n.id)))

test('under compress a 99.8 kb loop of one run draws longer than a 22 kb loop of three', async () => {
  const { result } = await forceLayout(
    loops(),
    { layout: { spread: 'compress' } },
    layoutEngine,
  )
  const drawnOf = (ids: string[]) =>
    ids.reduce((sum, id) => sum + arcLength(result.nodePositions[id]), 0)
  expect(drawnOf(['lead', 'long'])).toBeGreaterThan(drawnOf(['x1', 'x2', 'x3']))
})

test('under compress the nodes of a run in a loop split its line by bp', async () => {
  const { result } = await forceLayout(
    loops(),
    { layout: { spread: 'compress' } },
    layoutEngine,
  )
  expect(
    arcLength(result.nodePositions.long) / arcLength(result.nodePositions.lead),
  ).toBeCloseTo(89_842 / 10_000, 0)
})

// looped's 100 kb run with a 1 bp node leading it, in the same run
function ledByOneBp(): Graph {
  const g = looped(true)
  return {
    ...g,
    nodes: [
      ...g.nodes,
      {
        id: 'tiny',
        name: 'tiny',
        length: 1,
        depth: 1,
        stable: { refName: 'chr1', start: 69_500, rank: 1 },
      },
    ],
    edges: [
      ...g.edges.filter(e => e.to !== 'own'),
      { from: 'r99', to: 'tiny' },
      { from: 'tiny', to: 'own' },
    ],
  }
}

test("under compress a 1 bp node in a run of a loop takes its drawn length's share of the run, not its bp share", async () => {
  const g = ledByOneBp()
  const { result } = await forceLayout(
    g,
    { layout: { engine: 'fmmm', spread: 'compress' } },
    layoutEngine,
  )
  const drawn = (id: string) => arcLength(result.nodePositions[id])
  const held = layoutScaling(g, spreadFor('compress')).nodes
  const heldOf = (id: string) => held.find(n => n.id === id)!.length
  const asked = heldOf('tiny') / heldOf('own')
  expect(drawn('tiny') / drawn('own') / asked).toBeCloseTo(1, 2)
})

const offReference = (id: string, length: number, start: number) => ({
  id,
  name: id,
  length,
  depth: 1,
  stable: { refName: 'chr1', start, rank: 1 },
})

// looped's reference with its 100 kb run cut into a chain of five, and two
// nodes off the reference that link only to each other
function chained(): Graph {
  const g = looped(true)
  const chain = ['c0', 'c1', 'c2', 'c3', 'c4']
  return {
    ...g,
    nodes: [
      ...g.nodes.filter(n => n.id !== 'own'),
      ...chain.map(id => offReference(id, 20_000, 69_500)),
      offReference('i0', 3000, 0),
      offReference('i1', 3000, 0),
    ],
    edges: [
      ...g.edges.filter(e => e.from !== 'own' && e.to !== 'own'),
      ...['r99', ...chain].map((from, i) => ({
        from,
        to: chain[i] ?? 'r100',
      })),
      { from: 'i0', to: 'i1' },
    ],
  }
}

const loopIds = (g: Graph) => loopsOf(g).map(loop => loop.map(n => n.id))

test('a loop holds every node off the reference its links reach, along a chain of any length', () => {
  expect(loopIds(chained())).toContainEqual(['c0', 'c1', 'c2', 'c3', 'c4'])
})

test('nodes off the reference that no link joins to it are no loop', () => {
  expect(loopIds(chained()).flat()).not.toContain('i0')
  expect(loopIds(chained()).flat()).not.toContain('i1')
})

test("under compress every node of a loop asks the engine for at least the engine's 5-unit minimum", () => {
  const g = ledByOneBp()
  const inLoops = new Set(loopIds(g).flat())
  expect(inLoops.has('tiny')).toBe(true)
  for (const asked of compressed(g).filter(n => inLoops.has(n.id))) {
    expect(asked.length).toBeGreaterThanOrEqual(5 * 1000)
  }
})

// looped's reference with two loops off it: 99.8 kb in one run, and 22.3 kb
// that 100 SNP bubbles cut into 301 runs
function beaded(): Graph {
  const g = looped(true)
  const bubbles = 100
  const piece = Math.floor((22_300 - 2 * bubbles) / (bubbles + 1))
  const runs = Array.from({ length: bubbles + 1 }, (_, k) => k)
  return {
    ...g,
    nodes: [
      ...g.nodes.filter(n => n.id !== 'own'),
      offReference('long', 99_800, 69_500),
      ...runs.flatMap(k => [
        offReference(`p${k}`, piece, 19_500),
        ...(k < bubbles
          ? [offReference(`s${k}`, 1, 19_500), offReference(`t${k}`, 1, 19_500)]
          : []),
      ]),
    ],
    edges: [
      ...g.edges.filter(e => e.from !== 'own' && e.to !== 'own'),
      { from: 'r99', to: 'long' },
      { from: 'long', to: 'r100' },
      { from: 'r39', to: 'p0' },
      { from: `p${bubbles}`, to: 'r40' },
      ...runs.slice(0, -1).flatMap(k => [
        { from: `p${k}`, to: `s${k}` },
        { from: `p${k}`, to: `t${k}` },
        { from: `s${k}`, to: `p${k + 1}` },
        { from: `t${k}`, to: `p${k + 1}` },
      ]),
    ],
  }
}

test('under compress a 99.8 kb loop of one run asks the engine for more than a 22.3 kb loop that variation cuts into a few hundred runs', () => {
  const g = beaded()
  const cut = g.nodes.filter(n => /^[pst]\d/.test(n.id)).map(n => n.id)
  expect(cut).toHaveLength(301)
  expect(requestedOf(g, ['long'])).toBeGreaterThan(requestedOf(g, cut))
})

test('under compress a loop asks the engine for more length the more bp it holds, however many runs it is cut into', () => {
  const g = loops()
  const long = requestedOf(g, ['lead', 'long'])
  const half = requestedOf(g, ['half'])
  expect(long).toBeGreaterThan(half)
  expect(half).toBeGreaterThan(requestedOf(g, ['x1', 'x2', 'x3']))
})

test('under compress a loop of one run still draws at least the loop floor', () => {
  const g = loops()
  expect(requestedOf(g, ['half'])).toBeGreaterThanOrEqual(loopFloorOf(g))
  expect(requestedOf(g, ['lead', 'long'])).toBeGreaterThanOrEqual(
    loopFloorOf(g),
  )
})

test('the runs of a loop split its length by bp', () => {
  const [x1, x2, x3] = ['x1', 'x2', 'x3'].map(id => requestedOf(loops(), [id]))
  expect(x2! / x1!).toBeCloseTo(7432 / 200, 1)
  expect(x3! / x1!).toBeCloseTo(14_664 / 200, 1)
})

test("under compress the reference asks for its law's own length beside loops", () => {
  const g = loops()
  const law = drawnLengthFor(g, spreadFor('compress').law)
  expect(
    compressed(g)
      .filter(isBackbone)
      .map(n => n.length),
  ).toEqual(
    g.nodes.filter(isBackbone).map(n => Math.round(law(n.length) * 1000)),
  )
})

test('every proportional spread hands the engine the bp of each loop and its runs', () => {
  const g = loops()
  for (const spread of ['auto', 'open', 'wide']) {
    expect(layoutScaling(g, spreadFor(spread), loopFloor()).nodes).toBe(g.nodes)
  }
})

test("on a picked cut, a site a plain fold would also keep is drawn at least the plain fold's floor, and other nodes keep theirs", () => {
  const node = (id: string, length: number, start: number, rank: number) => ({
    id,
    name: id,
    length,
    depth: 1,
    stable: { refName: 'chr1', start, rank },
  })
  const g: Graph = {
    name: 'floors',
    nodes: [
      node('r0', 1_000_000, 0, 0),
      node('plain', 10, 0, 1),
      node('picked', 10, 0, 2),
    ],
    edges: [],
  }
  const { nodes, opts } = layoutScaling(
    g,
    spreadFor('auto'),
    0,
    undefined,
    0.001,
    new Map(),
    {
      nodes: new Set(['plain']),
      units: 12,
    },
  )
  const drawn = (id: string) =>
    drawnNodeLength(opts, nodes.find(n => n.id === id)!.length)
  expect(drawn('plain')).toBeCloseTo(12)
  expect(drawn('picked')).toBeCloseTo(5)
})
