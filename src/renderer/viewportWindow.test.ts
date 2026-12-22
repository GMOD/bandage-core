import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { laidOutGraph } from '../figureData'
import { figureFit, figureScene } from '../figureScene'
import { gfaGraph } from '../gfa/gfaTables'
import { axisScaleOf } from '../viewport'
import { buildGeometry } from './GeometryBuilder'
import { drawnSpec } from './specFixtures.fixture'

import type { GraphSpec } from '../grammar/spec'
import type { Bounds } from '../pipeline'
import type { EdgeCurveBatch, RenderBatch } from './types'

// A build for a window draws there what a build of the whole drawing does
const spec: GraphSpec = { layout: { mode: 'force' } }
const PANE = { width: 1000, height: 600 }

const laneKeys = (batch: RenderBatch, kept: (s: EdgeCurveBatch) => boolean) =>
  Array.from(batch.edgeCurveRuns).flatMap(([edge, { start, count }]) =>
    batch.edgeCurves
      .slice(start, start + count)
      .filter(s => s.walk !== undefined && kept(s))
      .map(s => `${edge} ${s.walk} ${s.pass}`),
  )

test("a window draws every lifted walk's lane with an end in it, one drawn along a run of folded sites off its link's own course among them", async () => {
  const { graph, layout } = await laidOutGraph(
    readFileSync(
      join(__dirname, '../../test_data/cactus/cactus_240_280.gfa'),
      'utf8',
    ),
    'cactus',
    spec,
  )
  const walks = (graph.paths ?? []).slice(0, 3).map(({ name }) => ({ name }))
  const { bounds, geometry, lift } = figureScene(graph, layout, {
    spec: { ...spec, walks },
  })
  const scale = figureFit(bounds, PANE.width, PANE.height, false).scale * 20
  const axis = axisScaleOf(scale, false)
  const whole = geometry(lift, axis)
  const half = { x: PANE.width / 2 / scale, y: PANE.height / 2 / scale }
  let compared = 0
  for (const [{ x, y }] of Object.values(layout.nodePositions) as [
    { x: number; y: number },
  ][]) {
    const inWindow = (px: number, py: number) =>
      Math.abs(px - x) <= half.x && Math.abs(py - y) <= half.y
    const expected = laneKeys(whole, ({ curves }) =>
      curves.some(c => inWindow(c.x0, c.y0) || inWindow(c.x1, c.y1)),
    )
    const drawn = laneKeys(
      geometry(lift, axis, {
        minX: x - half.x,
        maxX: x + half.x,
        minY: y - half.y,
        maxY: y + half.y,
      }),
      () => true,
    )
    expect(drawn).toEqual(expect.arrayContaining(expected))
    compared += expected.length
  }
  expect(compared).toBeGreaterThan(0)
})

// a link from `a` to `f`, laid along the four nodes between them
test('a link that runs on out of the window is painted over the nodes that would hide it wherever the window is', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  const graph = gfaGraph(
    [
      ...ids.map(id => `S\t${id}\t*\tLN:i:100`),
      ...ids.slice(1).map((id, i) => `L\t${ids[i]}\t+\t${id}\t+\t0M`),
      'L\ta\t+\tf\t+\t0M',
    ].join('\n'),
  )
  const long = graph.edges.length - 1
  const build = (viewportBounds?: Bounds) =>
    buildGeometry({
      nodePositions: Object.fromEntries(
        graph.nodes.map(({ id }, i) => [
          id,
          [
            { x: i * 100, y: 0 },
            { x: i * 100 + 100, y: 0 },
          ],
        ]),
      ),
      graph,
      nodeById: new Map(graph.nodes.map(n => [n.id, n])),
      spec: drawnSpec(graph),
      axis: { scaleX: 1, scaleY: 1 },
      stranded: true,
      ...(viewportBounds && { viewportBounds }),
    })
  const over = ({ edgeCurves, edgeCurveRuns }: RenderBatch) =>
    edgeCurves[edgeCurveRuns.get(long)!.start]!.along
  expect(over(build())).toBe(true)
  for (let minX = 60; minX < 500; minX += 40) {
    const window = build({ minX, maxX: minX + 80, minY: -20, maxY: 20 })
    expect(over(window)).toBe(true)
    // the nodes it is judged by out of the window are not drawn there
    expect(window.nodeStrokeRuns.size).toBeLessThan(4)
    expect(window.nodeStrokes).toHaveLength(window.nodeStrokeRuns.size)
  }
})
