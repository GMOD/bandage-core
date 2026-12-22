import { exonInnerPx } from '../genes/exonOutline'
import { gfaGraph } from '../gfa/gfaTables'
import { layoutModeByValue } from '../layoutModes'
import { anchorGraph } from '../pathAnchoring'
import { distanceToSegment } from '../util/geometry'
import { findHoveredNode } from '../util/hitDetection'
import { maxOf, minOf } from '../util/minMax'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { batchInk } from './graphPaint'
import { drawnSpec } from './specFixtures.fixture'

import type { GraphSpec } from '../grammar/spec'
import type { Graph, NodeSegment } from '../types'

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

// A skip moved clear of the lanes under it is measured off the line it is drawn
// along: off the one the layout set, the pointer found it in the clear above
test('the ink of a raised open skip reaches as far as its lanes and no further', () => {
  const joined = (from: string, to: string) => ({
    from,
    to,
    fromStrand: '+' as const,
    toStrand: '+' as const,
  })
  const open: Graph = {
    name: 'open',
    nodes: [
      ...[0, 1, 2].map(i => ({
        id: `r${i}+`,
        name: `r${i}`,
        length: 10_000,
        depth: 9,
        stable: { refName: 'chr', start: i * 10_000, rank: 0 },
      })),
      {
        id: 'skip+',
        name: 'skip',
        length: 0,
        depth: 2,
        replaces: { start: 10_000, end: 57_000 },
        continuesPastRead: 'end',
      },
    ],
    edges: [joined('r0+', 'r1+'), joined('r1+', 'r2+'), joined('r0+', 'skip+')],
    paths: [
      { name: 'REF#1#c', nodeIds: ['r0+', 'r1+', 'r2+'] },
      { name: 'SKIP#1#c', nodeIds: ['r0+', 'skip+'] },
    ],
  }
  const layout = layoutModeByValue('ordered').run(open, undefined)!
  const spec = drawnSpec(open, {
    nodes: { encoding: { strokeWidth: { value: 40 } } },
    links: { encoding: { strokeWidth: { value: 30 } } },
    walks: [{ name: 'SKIP#1' }, { name: 'REF#1' }],
  })
  const lift = walkLift(open, spec)!
  const nodeById = new Map(open.nodes.map(n => [n.id, n]))
  const flat = { scaleX: 1, scaleY: 1, pixelRows: true }
  const batch = buildGeometry({
    nodePositions: layout.nodePositions,
    graph: open,
    nodeById,
    spec,
    highlight: lift,
    axis: flat,
  })
  const line = batch.raised!['skip+']!
  const { start, count } = batch.nodeStrokeRuns.get('skip+')!
  const drawn = maxOf(
    batch.nodeStrokes
      .slice(start, start + count)
      .map(s => Math.abs(s.points[0]!.y - line[0]!.y) + s.thickness),
  )
  const own = batchInk(open, nodeById, spec, undefined, batch, {}, flat)
  const ink = batchInk(
    open,
    nodeById,
    spec,
    lift,
    batch,
    layout.nodePositions,
    flat,
  )
  expect(ink.halfWidthPx('skip+')).toBeCloseTo(
    Math.max(drawn, own.halfWidthPx('skip+')),
  )
})
