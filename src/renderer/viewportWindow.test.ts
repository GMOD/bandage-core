import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { laidOutGraph } from '../figureData'
import { figureFit, figureScene } from '../figureScene'
import { axisScaleOf } from '../viewport'

import type { GraphSpec } from '../grammar/spec'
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
