import { gfaGraph } from '../gfa/gfaTables'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { drawnSpec } from './specFixtures.fixture'
import { LANE_LINE_PX } from './walkLanes'

import type { GraphSpec } from '../grammar/spec'

// ref walks v1 v2 v3; alt walks v1 a1 v3, leaving the reference for a1
const GFA = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\ta1\t+\t0M
L\ta1\t+\tv3\t+\t0M
W\tref\t0\tchr\t0\t9\t>v1>v2>v3
W\talt\t1\tchr\t0\t13\t>v1>a1>v3`

const graph = gfaGraph(GFA)
const positions = {
  'v1+': [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
  ],
  'v2+': [
    { x: 20, y: 0 },
    { x: 30, y: 0 },
  ],
  'v3+': [
    { x: 40, y: 0 },
    { x: 50, y: 0 },
  ],
  'a1+': [
    { x: 20, y: 10 },
    { x: 30, y: 10 },
  ],
}

const NODE_PX = 12

const specOf = (threads?: GraphSpec['threads']) =>
  drawnSpec(graph, {
    nodes: {
      encoding: {
        strokeWidth: { value: NODE_PX },
        color: { value: '#3366cc' },
      },
    },
    walks: [
      { name: 'ref', encoding: { color: { value: '#7b3294' } } },
      { name: 'alt', encoding: { color: { value: '#e66101' } } },
    ],
    ...(threads ? { threads } : {}),
  })

function build(spec: ReturnType<typeof specOf>) {
  return buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions: positions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    highlight: walkLift(graph, spec),
  })
}

const strokesOf = (batch: ReturnType<typeof build>, id: string) => {
  const run = batch.nodeStrokeRuns.get(id)!
  return batch.nodeStrokes.slice(run.start, run.start + run.count)
}

test("under threads.mark 'line' a lifted walk's node keeps its own colour and width, with a thin line per walk over it", () => {
  const plain = drawnSpec(graph, {
    nodes: {
      encoding: {
        strokeWidth: { value: NODE_PX },
        color: { value: '#3366cc' },
      },
    },
  })
  const unlifted = build(plain)
  const lanes = build(specOf())
  const lines = build(specOf({ mark: 'line' }))
  const [own] = strokesOf(unlifted, 'v1+')
  // lanes: the walks' colours in place of the node
  expect(strokesOf(lanes, 'v1+').every(s => s.walk !== undefined)).toBe(true)
  // lines: the node first, as drawn unlifted, then each walk's line over it
  const [node, ...over] = strokesOf(lines, 'v1+')
  expect(node!.walk).toBeUndefined()
  expect(node).toMatchObject({ color: own!.color, thickness: own!.thickness })
  expect(over.map(s => [s.walk, s.thickness])).toEqual([
    [0, LANE_LINE_PX / 2],
    [1, LANE_LINE_PX / 2],
  ])
  // side by side across the node, each off its middle
  expect(over[0]!.points[0]!.y).not.toBe(over[1]!.points[0]!.y)
  // where one walk leaves the reference, its line goes with it
  expect(strokesOf(lines, 'a1+').map(s => s.walk)).toEqual([undefined, 1])
  expect(strokesOf(lines, 'v2+').map(s => s.walk)).toEqual([undefined, 0])
})

test("under threads.mark 'line' a lifted walk's link draws plain, in its own ink, with the walk's line over it", () => {
  const lines = build(specOf({ mark: 'line' }))
  const ei = graph.edges.findIndex(e => e.from === 'v1+' && e.to === 'a1+')
  const run = lines.edgeCurveRuns.get(ei)!
  const strokes = lines.edgeCurves.slice(run.start, run.start + run.count)
  expect(strokes.map(s => [s.mark, s.walk])).toEqual([
    ['link', undefined],
    ['lane', 1],
  ])
  expect(strokes[0]!.faded).toBeUndefined()
  expect(strokes[1]!.thickness).toBe(LANE_LINE_PX / 2)
})
