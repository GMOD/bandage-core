import { exonInnerPx } from '../genes/exonOutline'
import { gfaGraph } from '../gfa/gfaTables'
import { anchorGraph } from '../pathAnchoring'
import { distanceToSegment } from '../util/geometry'
import { findHoveredNode } from '../util/hitDetection'
import { maxOf, minOf } from '../util/minMax'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { batchInk } from './graphPaint'
import { drawnSpec } from './specFixtures.fixture'

import type { GraphSpec } from '../grammar/spec'
import type { NodeSegment } from '../types'

// a repeat unit `u` the reference walks twice and the other walk three times
const graph = anchorGraph(
  gfaGraph(
    [
      ...['a', 'u', 'v', 'b'].map(id => `S\t${id}\t*\tLN:i:100`),
      'L\ta\t+\tu\t+\t0M',
      'L\tu\t+\tv\t+\t0M',
      'L\tv\t+\tu\t+\t0M',
      'L\tv\t+\tb\t+\t0M',
      'P\tref#0#chr1\ta+,u+,v+,u+,v+,b+\t*',
      'P\talt#1#c\ta+,u+,v+,u+,v+,u+,v+,b+\t*',
    ].join('\n'),
  ),
  'ref',
)
const nodePositions: Record<string, NodeSegment[]> = {
  'a+': [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ],
  'u+': [
    { x: 100, y: 0 },
    { x: 200, y: 0 },
  ],
  'v+': [
    { x: 200, y: 40 },
    { x: 100, y: 40 },
  ],
  'b+': [
    { x: 200, y: 0 },
    { x: 300, y: 0 },
  ],
}
const axis = { scaleX: 2, scaleY: 2 }

// how far a point is from a line at `axis`, measured against every segment
const distancePx = (p: NodeSegment, line: readonly NodeSegment[]) =>
  2 *
  minOf(
    line
      .slice(1)
      .map((b, i) =>
        distanceToSegment(p.x, p.y, line[i]!.x, line[i]!.y, b.x, b.y),
      ),
  )

describe.each<[string, GraphSpec]>([
  ['lanes', {}],
  ["threads.mark 'line'", { threads: { mark: 'line' } }],
])('the ink of a node walks pass more than once, under %s', (_, given) => {
  const stated: GraphSpec = {
    ...given,
    walks: [{ name: 'ref#0#chr1' }, { name: 'alt#1#c' }],
  }
  const spec = drawnSpec(graph, stated)
  const lift = walkLift(graph, spec)!
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const batch = buildGeometry({
    nodePositions,
    graph,
    nodeById,
    spec,
    highlight: lift,
    axis,
  })
  const ink = batchInk(graph, nodeById, spec, lift, batch, nodePositions, axis)
  const { start, count } = batch.nodeStrokeRuns.get('u+')!
  const strokes = batch.nodeStrokes.slice(start, start + count)
  // how far off the node's level line its strokes are drawn, in px
  const drawnPx = maxOf(
    strokes.flatMap(s =>
      s.points.map(p => Math.abs(p.y) * axis.scaleY + s.thickness),
    ),
  )

  test('it reaches as far as its threads are drawn', () => {
    expect(drawnPx).toBeGreaterThan(5)
    expect(ink.halfWidthPx('u+')).toBeGreaterThanOrEqual(drawnPx)
  })

  test('the pointer finds the node on its outermost thread', () => {
    const outer = strokes
      .filter(s => s.walk !== undefined)
      .reduce((a, b) =>
        Math.abs(b.points[0]!.y) > Math.abs(a.points[0]!.y) ? b : a,
      )
    const y = (outer.points[0]!.y + outer.points.at(-1)!.y) / 2
    expect(
      findHoveredNode(
        { nodePositions, axis, version: 0, collapsed: batch.collapsed },
        150,
        y,
        ink,
      ),
    ).toBe('u+')
  })

  test('an exon outline on it clears every thread', () => {
    expect(exonInnerPx(ink.halfWidthPx, lift)('u+') / 2).toBeGreaterThan(
      drawnPx,
    )
  })
})

test('on a bent node the reach is that of its outermost point', () => {
  const arc = Array.from({ length: 40 }, (_, i) => ({
    x: 150 + 60 * Math.cos((i / 39) * 1.5 * Math.PI),
    y: 60 * Math.sin((i / 39) * 1.5 * Math.PI),
  }))
  const bent = { ...nodePositions, 'u+': arc }
  const spec = drawnSpec(graph, {
    walks: [{ name: 'ref#0#chr1' }, { name: 'alt#1#c' }],
  })
  const lift = walkLift(graph, spec)!
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const batch = buildGeometry({
    nodePositions: bent,
    graph,
    nodeById,
    spec,
    highlight: lift,
    axis,
  })
  const { start, count } = batch.nodeStrokeRuns.get('u+')!
  const drawnPx = maxOf(
    batch.nodeStrokes
      .slice(start, start + count)
      .filter(s => s.mark !== 'tick' && !s.stepped)
      .flatMap(s => s.points.map(p => distancePx(p, arc) + s.thickness)),
  )
  const ink = batchInk(graph, nodeById, spec, lift, batch, bent, axis)
  expect(drawnPx).toBeGreaterThan(5)
  expect(Math.abs(ink.halfWidthPx('u+') - drawnPx)).toBeLessThan(0.02)
})
