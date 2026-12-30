// @vitest-environment jsdom

import { deletionDrawing, deletionEdges } from './deletionEdges'
import { gfaGraph } from './gfa/gfaTables'
import { anchorGraph } from './pathAnchoring'
import { Canvas2DRenderer } from './renderer/Canvas2DRenderer'
import { buildGeometry, drawnOf } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { recordingCanvas } from './renderer/recordingCanvas'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { curvePointAt } from './util/geometry'
import { findHoveredEdge } from './util/hitDetection'
import { maxOf, minOf } from './util/minMax'
import { walkLift } from './walkHighlight'

import type { BezierCurve } from './util/geometry'

// `keeping` walks run r1 r2 r3 and `skipping` ones r1 r3, every one lifted but
// the last `unlifted` of them; r2 is 400 px long, and the layout routes the
// skip 14 px over it
function lifted(
  keeping: number,
  skipping: number,
  { unlifted = 0, bow = 0, level = false } = {},
) {
  const names = [
    ...Array.from({ length: keeping }, (_, i) => ['k', i, '>r1>r2>r3']),
    ...Array.from({ length: skipping }, (_, i) => ['s', i, '>r1>r3']),
  ] as [string, number, string][]
  const graph = anchorGraph(
    gfaGraph(
      [
        `S\tr1\t${'A'.repeat(100)}`,
        `S\tr2\t${'C'.repeat(400)}`,
        `S\tr3\t${'G'.repeat(100)}`,
        'L\tr1\t+\tr2\t+\t0M',
        'L\tr2\t+\tr3\t+\t0M',
        'L\tr1\t+\tr3\t+\t0M',
        'W\tref\t0\tchr\t0\t600\t>r1>r2>r3',
        ...names.map(
          ([kind, i, walk]) => `W\t${kind}${i}\t1\tchr\t0\t*\t${walk}`,
        ),
      ].join('\n'),
    ),
    'ref',
  )
  const spec = drawnSpec(graph, {
    ...(level ? { layout: { mode: 'force', engine: 'stress' } } : {}),
    walks: graph
      .paths!.slice(0, graph.paths!.length - unlifted)
      .map(({ name }) => ({ name })),
  })
  const drawing = deletionDrawing(graph, deletionEdges(graph), true)
  const skip = drawing.shown[0]!.edgeIndex
  const at = (from: number, to: number) => [
    { x: from, y: 0 },
    { x: to, y: 0 },
  ]
  const nodePositions = {
    'r1+': at(0, 100),
    'r2+': [
      { x: 110, y: 0 },
      { x: 310, y: bow },
      { x: 510, y: 0 },
    ],
    'r3+': at(520, 620),
  }
  const deletionRoutes = {
    [skip]: [
      { x: 200, y: -14 },
      { x: 420, y: -14 },
    ],
  }
  const axis = { scaleX: 1, scaleY: 1 }
  const highlight = walkLift(graph, spec)
  const inputs = layoutGeometryInputs(
    { nodePositions, deletionRoutes },
    drawing,
  )
  const batch = buildGeometry({
    ...inputs,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    axis,
    highlight,
  })
  const strokesOf = (edge: number) => {
    const run = batch.edgeCurveRuns.get(edge)!
    return batch.edgeCurves.slice(run.start, run.start + run.count)
  }
  const nodeRun = batch.nodeStrokeRuns.get('r2+')!
  return {
    graph,
    spec,
    batch,
    skip,
    axis,
    inputs,
    skips: strokesOf(skip),
    kept: batch.nodeStrokes.slice(nodeRun.start, nodeRun.start + nodeRun.count),
  }
}

const middle = (curves: BezierCurve[]) =>
  curves
    .flatMap(c => Array.from({ length: 33 }, (_, k) => curvePointAt(c, k / 32)))
    .filter(p => p.x > 250 && p.x < 370)
    .map(p => p.y)

test.each([
  [1, 1],
  [1, 7],
  [6, 1],
])(
  'the lanes of walks skipping a stretch run clear above those of the walks that have it: %d with it beside the reference, %d without',
  (keeping, skipping) => {
    const { skips, kept } = lifted(keeping, skipping)
    const top = minOf(kept.flatMap(s => s.points.map(p => p.y - s.thickness)))
    expect(skips.length).toBe(skipping)
    for (const stroke of skips) {
      expect(maxOf(middle(stroke.curves)) + stroke.thickness).toBeLessThan(top)
    }
  },
)

test('a skip no lifted walk takes keeps the course the layout gave it', () => {
  const { skips } = lifted(3, 1, { unlifted: 1 })
  expect(minOf(middle(skips[0]!.curves))).toBeGreaterThan(-20)
})

test('a skip is left on its course where the stretch it skips bows clear of it, and rises only by what is wanting where that bows less', () => {
  const rise = (bow: number) =>
    -minOf(middle(lifted(3, 1, { bow }).skips[0]!.curves))
  const level = rise(0)
  expect(rise(120)).toBeLessThan(20)
  expect(rise(10)).toBeLessThan(level - 5)
  expect(rise(10)).toBeGreaterThan(level - 15)
  expect(rise(-120)).toBeLessThan(20)
})

test("a lifted skip's lanes are painted under the nodes, so where they cross the lanes of the walks that have the stretch those stay whole", () => {
  const { batch, skips } = lifted(1, 2)
  expect(skips.every(s => s.skip && s.under)).toBe(true)
  const { canvas, points } = recordingCanvas()
  const renderer = new Canvas2DRenderer(canvas)
  renderer.uploadGeometry(batch)
  renderer.updateTransform({
    scaleX: 1,
    scaleY: 1,
    translateX: 0,
    translateY: 0,
    dpr: 1,
  })
  renderer.render([1, 1, 1, 1])
  const top = minOf(points.map(p => p.y))
  const arch = points.findLastIndex(p => p.y === top)
  // where a lane of r2 starts, as last painted
  const stretch = points.findLastIndex(p => p.x === 110)
  expect(top).toBeLessThan(-15)
  expect(stretch).toBeGreaterThan(arch)
})

test("over a level reference a lifted skip's lanes are painted over the nodes, so each is seen to land on its own walk's lane", () => {
  const { skips } = lifted(1, 2, { level: true })
  expect(skips).toHaveLength(2)
  expect(skips.every(s => s.skip && !s.under)).toBe(true)
})

test('the pointer finds a link lifted walks take on each lane it is drawn as, and not past the outermost', () => {
  const { graph, batch, skip, axis, inputs, skips, spec } = lifted(1, 16)
  const drawn = drawnOf({ ...inputs, graph, spec, axis }, batch)
  const middles = skips.map(({ curves }) => curvePointAt(curves[1]!, 0.5))
  for (const { x, y } of middles) {
    expect(findHoveredEdge(drawn, x, y)).toBe(skip)
  }
  const ys = middles.map(({ y }) => y)
  // wider than the reach either side of the link's own course
  expect(maxOf(ys) - minOf(ys)).toBeGreaterThan(20)
  expect(findHoveredEdge(drawn, middles[0]!.x, minOf(ys) - 11)).toBeNull()
})
