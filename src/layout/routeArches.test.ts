import { ROUTE_ID, stressLayout } from '@jbrowse/graph-stress-layout'

import { forceLayout, loadGraph } from '../pipeline'
import { maxOf, minOf } from '../util/minMax'
import { ASSUMED_FIT } from './fitAssumptions'
import { fitScale } from './referenceClearance'
import { archFlatRoutes } from './routeArches'

import type { EngineRequest, EngineSettings } from '../pipeline'
import type { Graph, NodeSegment } from '../types'

const bases = (bp: number) => 'A'.repeat(bp)

// 200 reference nodes of 100 bp, each followed by a SNP, and `alt` leaving out
// the middle 40%: the cut is too branched for the engine to lay as a few runs,
// so a layout unit is a small share of a px, as on an unfolded cut, and the
// skip's route is laid as long as what it skips
function skipping() {
  const count = 200
  const lines: string[] = []
  const reference: string[] = []
  const alt: string[] = []
  for (let i = 0; i < count; i++) {
    lines.push(
      `S\tb${i}\t${bases(100)}`,
      `S\tv${i}\tC`,
      `S\ta${i}\tG`,
      `L\tb${i}\t+\tv${i}\t+\t0M`,
      `L\tb${i}\t+\ta${i}\t+\t0M`,
    )
    if (i + 1 < count) {
      lines.push(
        `L\tv${i}\t+\tb${i + 1}\t+\t0M`,
        `L\ta${i}\t+\tb${i + 1}\t+\t0M`,
      )
    }
    reference.push(`>b${i}>v${i}`)
    if (i <= 60 || i >= 140) {
      alt.push(`>b${i}${i === 60 ? `>v${i}` : `>a${i}`}`)
    }
  }
  return loadGraph(
    [
      ...lines,
      'L\tv60\t+\tb140\t+\t0M',
      `W\tGRCh38\t0\tchr1\t0\t*\t${reference.join('')}`,
      `W\talt\t1\tc\t0\t*\t${alt.join('')}`,
    ].join('\n'),
    'skipping',
  )
}

const settings: EngineSettings = {
  layout: { quality: 2, linear: false, spread: 'auto', engine: 'stress' },
}

const engine = (req: EngineRequest) =>
  Promise.resolve({ result: stressLayout(req), duration: 0 })

const ys = (points: readonly NodeSegment[]) => points.map(p => p.y)

// How far above the reference's line a set of points reaches at its highest,
// in px at the assumed fit, and the reference's span there
async function riseOf(graph: Graph, of: (r: LaidOut) => NodeSegment[]) {
  const { result } = await forceLayout(graph, settings, engine)
  const reference = graph.nodes
    .filter(n => n.name.startsWith('b'))
    .flatMap(n => result.nodePositions[n.id] ?? [])
  const xs = reference.map(p => p.x)
  const extent = {
    minX: minOf(xs),
    maxX: maxOf(xs),
    minY: minOf(ys(reference)),
    maxY: maxOf(ys(reference)),
  }
  const scale = fitScale(extent, ASSUMED_FIT)
  const band = (extent.minY + extent.maxY) / 2
  return {
    rise: (band - minOf(ys(of(result)))) * scale,
    span: (extent.maxX - extent.minX) * scale,
  }
}

type LaidOut = Awaited<ReturnType<typeof forceLayout>>['result']

test('under stress a skip of 40% of an unfolded cut arches over the band, a quarter of the span it skips high, where its route lay along it', async () => {
  const graph = skipping()
  const skip = graph.edges.findIndex(
    e =>
      graph.nodes.find(n => n.id === e.from)?.name === 'v60' &&
      graph.nodes.find(n => n.id === e.to)?.name === 'b140',
  )
  const { rise, span } = await riseOf(graph, r => r.deletionRoutes![skip]!)
  // the route spans the 40% of the reference between v60 and b140; the
  // engine's seed, capped in layout units, rose 6 px
  expect(rise).toBeGreaterThan(0.8 * 0.25 * 0.4 * span)
  expect(rise).toBeLessThanOrEqual(150 + 1e-6)
})

// A deletion of `skipped` bp between two reference nodes of `flank` bp, the
// route it is drawn along and the one the stress engine laid, and how far each
// strays off the chord between the ends of the two nodes, as a share of the chord
async function shortSkip(flank: number, skipped: number) {
  const graph = loadGraph(
    [
      `S\tl\t${bases(flank)}`,
      `S\td\t${bases(skipped)}`,
      `S\tr\t${bases(flank)}`,
      'L\tl\t+\td\t+\t0M',
      'L\td\t+\tr\t+\t0M',
      'L\tl\t+\tr\t+\t0M',
      'W\tGRCh38\t0\tchr1\t0\t*\t>l>d>r',
      'W\talt\t1\tc\t0\t*\t>l>r',
    ].join('\n'),
    'short',
  )
  let laid: NodeSegment[] = []
  const { result } = await forceLayout(graph, settings, async req => {
    const run = await engine(req)
    laid = Object.entries(run.result.nodePositions)
      .filter(([node]) => node.startsWith(ROUTE_ID))
      .flatMap(([, line]) => line)
    return run
  })
  const id = (name: string) => graph.nodes.find(n => n.name === name)!.id
  const skip = graph.edges.findIndex(
    e => e.from === id('l') && e.to === id('r'),
  )
  const left = result.nodePositions[id('l')]!
  const right = result.nodePositions[id('r')]!
  const a = left.reduce((m, p) => (p.x > m.x ? p : m))
  const b = right.reduce((m, p) => (p.x < m.x ? p : m))
  const route = result.deletionRoutes![skip]!
  const slope = (b.y - a.y) / (b.x - a.x)
  const stray = (line: NodeSegment[]) =>
    maxOf(line.map(p => Math.abs(p.y - (a.y + slope * (p.x - a.x))))) /
    (b.x - a.x)
  return { drawn: stray(route), laid: stray(laid) }
}

test.each([
  [1000, 1],
  [9850, 300],
])(
  'under stress a %d bp flank either side of a %d bp deletion keeps the route the engine bows',
  async (flank, skipped) => {
    const { drawn, laid } = await shortSkip(flank, skipped)
    expect(laid).toBeGreaterThan(0.15)
    expect(drawn).toBeCloseTo(laid, 3)
  },
)

test('a layout that does not hold the reference straight keeps a flat route as laid', async () => {
  const graph = skipping()
  const skip = graph.edges.findIndex(
    e =>
      graph.nodes.find(n => n.id === e.from)?.name === 'v60' &&
      graph.nodes.find(n => n.id === e.to)?.name === 'b140',
  )
  // the stress engine's flat route, under a spec that names FMMM
  const { result } = await forceLayout(
    graph,
    { layout: { ...settings.layout, engine: 'fmmm' } },
    engine,
  )
  const route = ys(result.deletionRoutes![skip]!)
  const reference = graph.nodes
    .filter(n => n.name.startsWith('b'))
    .flatMap(n => result.nodePositions[n.id] ?? [])
  const span = maxOf(reference.map(p => p.x)) - minOf(reference.map(p => p.x))
  expect(maxOf(route) - minOf(route)).toBeLessThan(0.02 * span)
})

// The unfolded cut of skipping(), but `alt` replaces the middle 40% with a
// 30 bp allele of three nodes, padded to the 8 kb it replaces, which the
// engine lays on the band; and another walk leaves that allele midway for a
// 30 kb node of its own, as at chr15:23.21-23.31 Mb
function leftMidway() {
  const count = 200
  const lines: string[] = []
  const reference: string[] = []
  const alt: string[] = []
  const other: string[] = []
  for (let i = 0; i < count; i++) {
    lines.push(
      `S\tb${i}\t${bases(100)}`,
      `S\tv${i}\tC`,
      `S\ta${i}\tG`,
      `L\tb${i}\t+\tv${i}\t+\t0M`,
      `L\tb${i}\t+\ta${i}\t+\t0M`,
    )
    if (i + 1 < count) {
      lines.push(
        `L\tv${i}\t+\tb${i + 1}\t+\t0M`,
        `L\ta${i}\t+\tb${i + 1}\t+\t0M`,
      )
    }
    reference.push(`>b${i}>v${i}`)
    if (i <= 60 || i >= 140) {
      const step = `>b${i}${i === 60 ? `>v${i}` : `>a${i}`}`
      alt.push(i === 140 ? `>x1>x2>x3${step}` : step)
      other.push(i === 140 ? `>x1>x2>y${step}` : step)
    }
  }
  return loadGraph(
    [
      ...lines,
      ...['x1', 'x2', 'x3'].map(id => `S\t${id}\t${bases(10)}`),
      `S\ty\t${bases(30000)}`,
      'L\tv60\t+\tx1\t+\t0M',
      'L\tx1\t+\tx2\t+\t0M',
      'L\tx2\t+\tx3\t+\t0M',
      'L\tx3\t+\tb140\t+\t0M',
      'L\tx2\t+\ty\t+\t0M',
      'L\ty\t+\tb140\t+\t0M',
      `W\tGRCh38\t0\tchr1\t0\t*\t${reference.join('')}`,
      `W\talt\t1\tc\t0\t*\t${alt.join('')}`,
      `W\tother\t1\tc\t0\t*\t${other.join('')}`,
    ].join('\n'),
    'midway',
  )
}

test('under stress an allele another walk leaves midway is not arched over the band, which would leave that link hanging from it', async () => {
  const graph = leftMidway()
  const { result } = await forceLayout(graph, settings, engine)
  const named = (name: string) =>
    result.nodePositions[graph.nodes.find(n => n.name === name)!.id]!
  const reference = graph.nodes
    .filter(n => n.name.startsWith('b'))
    .flatMap(n => result.nodePositions[n.id] ?? [])
  const band = minOf(ys(reference))
  const span = maxOf(reference.map(p => p.x)) - minOf(reference.map(p => p.x))
  const allele = ['x1', 'x2', 'x3'].flatMap(named)
  expect(band - minOf(ys(allele))).toBeLessThan(0.01 * span)
})

describe('archFlatRoutes', () => {
  const reference = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [
      `r${i}`,
      [
        { x: i * 100, y: 0 },
        { x: i * 100 + 100, y: 0 },
      ],
    ]),
  )
  const extent = { minX: 0, maxX: 1000, minY: 0, maxY: 0 }
  // px per unit at the fit
  const scale = fitScale(extent, ASSUMED_FIT)
  const along = (y: number) =>
    Array.from({ length: 11 }, (_, k) => ({ x: 300 + k * 30, y }))
  const arm = { routes: [0], nodes: [], anchors: ['r2', 'r6'] }

  test('a route on the band rises a quarter of the chord between its anchors, at its middle', () => {
    const { deletionRoutes } = archFlatRoutes(
      reference,
      { 0: along(0) },
      [arm],
      [],
      extent,
      ASSUMED_FIT,
    )
    const route = deletionRoutes[0]!
    // r2 ends at 300 and r6 starts at 600: a chord of 300, so a rise of 75
    expect(minOf(ys(route))).toBeCloseTo(-75, 5)
    expect(route[5]).toEqual({ x: 450, y: -75 })
    expect(route[0]!.y).toBeCloseTo(0, 9)
  })

  test('a route off the band keeps its course', () => {
    const off = along(-20 / scale)
    expect(
      archFlatRoutes(reference, { 0: off }, [arm], [], extent, ASSUMED_FIT)
        .deletionRoutes[0],
    ).toBe(off)
  })

  test("a padded allele on the band rises with its feet's routes, its node on the arch between them", () => {
    const padded = {
      routes: [0, 1],
      nodes: ['x'],
      anchors: ['r2', 'r6'],
    }
    const { nodePositions, deletionRoutes } = archFlatRoutes(
      {
        ...reference,
        x: [
          { x: 440, y: 0 },
          { x: 460, y: 0 },
        ],
      },
      {
        0: [
          { x: 300, y: 0 },
          { x: 440, y: 0 },
        ],
        1: [
          { x: 460, y: 0 },
          { x: 600, y: 0 },
        ],
      },
      [padded],
      [],
      extent,
      ASSUMED_FIT,
    )
    expect(maxOf(ys(nodePositions.x!))).toBeLessThan(-70)
    expect(deletionRoutes[0]![1]!.y).toBe(nodePositions.x![0]!.y)
    expect(nodePositions.r3).toBe(reference.r3)
  })

  test('a padded allele a link joins to a node neither its own nor an anchor keeps its course, with its feet', () => {
    const padded = { routes: [0, 1], nodes: ['x'], anchors: ['r2', 'r6'] }
    const nodes = {
      ...reference,
      x: [
        { x: 440, y: 0 },
        { x: 460, y: 0 },
      ],
      y: [
        { x: 460, y: 0 },
        { x: 480, y: 0 },
      ],
    }
    const feet = {
      0: [
        { x: 300, y: 0 },
        { x: 440, y: 0 },
      ],
      1: [
        { x: 460, y: 0 },
        { x: 600, y: 0 },
      ],
    }
    const own = [
      { from: 'r2', to: 'x' },
      { from: 'x', to: 'r6' },
    ]
    const arch = (links: { from: string; to: string }[]) =>
      archFlatRoutes(nodes, feet, [padded], links, extent, ASSUMED_FIT)
    expect(arch(own).nodePositions.x).not.toBe(nodes.x)
    const open = arch([...own, { from: 'x', to: 'y' }])
    expect(open.nodePositions.x).toBe(nodes.x)
    expect(open.deletionRoutes[0]).toBe(feet[0])
    expect(open.deletionRoutes[1]).toBe(feet[1])
  })

  test('a route more than 8 px off its chord at the fit keeps its course, however long the chord', () => {
    const wide = { ...arm, anchors: ['r0', 'r9'] }
    const route = Array.from({ length: 11 }, (_, k) => ({
      x: 100 + k * 80,
      y: k === 5 ? 9 / scale : 0,
    }))
    expect(
      archFlatRoutes(reference, { 0: route }, [wide], [], extent, ASSUMED_FIT)
        .deletionRoutes[0],
    ).toBe(route)
  })

  test('a route a sixth of its arch off its chord keeps its course, under 8 px off, as the engine bows skips of 55-93 px at chr15:23.2 Mb', () => {
    // r2 ends at 300 and r4 starts at 400: an arch of 25, and a bow of 5 px
    const short = { ...arm, anchors: ['r2', 'r4'] }
    const bowed = Array.from({ length: 11 }, (_, k) => ({
      x: 300 + k * 10,
      y: k === 5 ? 5 / scale : 0,
    }))
    expect(5 / scale).toBeGreaterThan(25 / 6)
    expect(
      archFlatRoutes(reference, { 0: bowed }, [short], [], extent, ASSUMED_FIT)
        .deletionRoutes[0],
    ).toBe(bowed)
  })

  test('a padded allele drawn as a bar between its feet keeps its course, where clearOfReference sets it in a lane of its own, as at chr15:23.27 Mb', () => {
    const padded = { routes: [0, 1], nodes: ['x'], anchors: ['r2', 'r6'] }
    // x runs over a fifth of the 300 between r2 and r6, as the folded 4,737 bp
    // insertion at chr15:64,272,784 ran over 20% of its chord
    const nodes = {
      ...reference,
      x: [
        { x: 420, y: 0 },
        { x: 480, y: 0 },
      ],
    }
    const feet = {
      0: [
        { x: 300, y: 0 },
        { x: 420, y: 0 },
      ],
      1: [
        { x: 480, y: 0 },
        { x: 600, y: 0 },
      ],
    }
    const kept = archFlatRoutes(nodes, feet, [padded], [], extent, ASSUMED_FIT)
    expect(kept.nodePositions.x).toBe(nodes.x)
    expect(kept.deletionRoutes[0]).toBe(feet[0])
  })

  test('a route short of its anchors, or past them, rises over the same chord however finely they are sampled', () => {
    const route = Array.from({ length: 11 }, (_, k) => ({
      x: 250 + k * 40,
      y: 0,
    }))
    const rises = [
      reference,
      {
        ...reference,
        r2: [
          { x: 200, y: 0 },
          { x: 240, y: 0 },
          { x: 280, y: 0 },
          { x: 300, y: 0 },
        ],
        r6: [
          { x: 600, y: 0 },
          { x: 620, y: 0 },
          { x: 700, y: 0 },
        ],
      },
    ].map(nodes =>
      ys(
        archFlatRoutes(nodes, { 0: route }, [arm], [], extent, ASSUMED_FIT)
          .deletionRoutes[0]!,
      ),
    )
    expect(rises[1]).toEqual(rises[0])
    // r2 ends at 300 and r6 starts at 600: the middle of the chord at 450
    // rises 75, and the points short of 300 and past 600 stay
    expect(rises[0]![5]).toBeCloseTo(-75, 5)
    expect(rises[0]![0]).toBe(0)
    expect(rises[0]![10]).toBe(0)
  })

  test('a short route keeps its course, its arch too low to see', () => {
    const short = Array.from({ length: 5 }, (_, k) => ({
      x: 300 + k * (1 / scale),
      y: 0,
    }))
    const near = {
      ...reference,
      r3: [
        { x: 300 + 4 / scale, y: 0 },
        { x: 400, y: 0 },
      ],
    }
    const anchored = { ...arm, anchors: ['r2', 'r3'] }
    expect(
      archFlatRoutes(near, { 0: short }, [anchored], [], extent, ASSUMED_FIT)
        .deletionRoutes[0],
    ).toBe(short)
  })

  test('the rise stops at 150 px at the fit', () => {
    const wide = { ...arm, anchors: ['r0', 'r9'] }
    const route = Array.from({ length: 11 }, (_, k) => ({
      x: 100 + k * 80,
      y: 0,
    }))
    const { deletionRoutes } = archFlatRoutes(
      reference,
      { 0: route },
      [wide],
      [],
      extent,
      ASSUMED_FIT,
    )
    expect(-minOf(ys(deletionRoutes[0]!)) * scale).toBeCloseTo(150, 5)
  })
})
