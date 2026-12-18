import { stressLayout } from '@jbrowse/graph-stress-layout'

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
      archFlatRoutes(reference, { 0: off }, [arm], extent, ASSUMED_FIT)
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
      extent,
      ASSUMED_FIT,
    )
    expect(maxOf(ys(nodePositions.x!))).toBeLessThan(-70)
    expect(deletionRoutes[0]![1]!.y).toBe(nodePositions.x![0]!.y)
    expect(nodePositions.r3).toBe(reference.r3)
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
      extent,
      ASSUMED_FIT,
    )
    expect(-minOf(ys(deletionRoutes[0]!)) * scale).toBeCloseTo(150, 5)
  })
})
