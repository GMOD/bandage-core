import { gfaGraph } from '../gfa/gfaTables'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { FADED_ALPHA, packAbgr } from './colorBits'
import { drawnSpec } from './specFixtures.fixture'
import {
  LANE_LINE_PX,
  LINE_BUNDLE_RIM_PX,
  LINE_CASING_PX,
  LINE_PITCH_PX,
} from './walkLanes'

import type { GraphSpec } from '../grammar/spec'

// ref walks v1 v2 v3; alt walks v1 a1 v3, leaving the reference for a1;
// no lifted walk takes u1
const GFA = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\ta1\tTTTTTT
S\tu1\tTT
L\tv2\t+\tu1\t+\t0M
L\tu1\t+\tv3\t+\t0M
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
  'u1+': [
    { x: 30, y: -10 },
    { x: 40, y: -10 },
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
  // lines: the node first, in its colour as drawn unlifted and wide enough
  // for the bundle of lines and a rim either side, then each walk's line
  const [node, ...over] = strokesOf(lines, 'v1+')
  expect(node!.walk).toBeUndefined()
  expect(own!.thickness).toBe(NODE_PX / 2)
  expect(node).toMatchObject({
    color: own!.color,
    thickness: LINE_PITCH_PX + LINE_BUNDLE_RIM_PX,
  })
  expect(over.map(s => [s.walk, s.thickness])).toEqual([
    [0, LANE_LINE_PX / 2],
    [1, LANE_LINE_PX / 2],
  ])
  // side by side about the node's middle, a casing's width apart, so their
  // casings touch and none of the node's colour shows between them
  const ys = over.map(s => s.points[0]!.y)
  expect(Math.abs(ys[0]! - ys[1]!)).toBeCloseTo(
    LANE_LINE_PX + 2 * LINE_CASING_PX,
  )
  expect(ys[0]! + ys[1]!).toBeCloseTo(0)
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

test("under threads.mark 'line' a node off the reference is thin and light: one a lifted walk takes at most 8 px in light grey under its line, one none takes 4 px and paler, and the batch asks for the lines' casings", () => {
  // v1, v2 and v3 on the reference, as an rGFA's tags place them
  const starts: Record<string, number> = { v1: 0, v2: 4, v3: 6 }
  const anchored = {
    ...graph,
    nodes: graph.nodes.map(n => {
      const start = starts[n.name]
      return start === undefined
        ? n
        : { ...n, stable: { refName: 'ref#0#chr', start, rank: 0 } }
    }),
  }
  const spec = specOf({ mark: 'line' })
  // zoomed in far enough that the small site of v2 and a1 does not fold
  const lines = buildGeometry({
    axis: { scaleX: 20, scaleY: 20 },
    nodePositions: positions,
    graph: anchored,
    nodeById: new Map(anchored.nodes.map(n => [n.id, n])),
    spec,
    highlight: walkLift(anchored, spec),
  })
  expect(lines.casedLines).toBe(true)
  expect(build(specOf()).casedLines).toBeUndefined()
  // a reference node keeps its colour, as wide as its lanes and a rim
  expect(strokesOf(lines, 'v2+')[0]).toMatchObject({
    thickness: LINE_PITCH_PX + LINE_BUNDLE_RIM_PX,
    color: packAbgr(0x33, 0x66, 0xcc, 255),
  })
  const [taken, line] = strokesOf(lines, 'a1+')
  expect(taken).toMatchObject({
    thickness: 4,
    color: packAbgr(200, 200, 200, 255),
  })
  expect(taken!.faded).toBeUndefined()
  // the walk's line down the middle of it
  expect(line).toMatchObject({ walk: 1, thickness: LANE_LINE_PX / 2 })
  expect(line!.points.map(p => p.y)).toEqual(taken!.points.map(p => p.y))
  // faded, in the grey that shows as #e6e6e6 once laid down over white
  const grey = Math.round(255 - 25 / FADED_ALPHA)
  expect(strokesOf(lines, 'u1+')).toMatchObject([
    { thickness: 2, color: packAbgr(grey, grey, grey, 255), faded: true },
  ])
})

test("under threads.mark 'line' the batch cuts the nodes' ink where each reference node meets the next, and lanes cut none", () => {
  const starts: Record<string, number> = { v1: 0, v2: 4, v3: 6 }
  const anchored = {
    ...graph,
    nodes: graph.nodes.map(n => {
      const start = starts[n.name]
      return start === undefined
        ? n
        : { ...n, stable: { refName: 'ref#0#chr', start, rank: 0 } }
    }),
  }
  // the reference's nodes 10 px apart, their ink overlapping, zoomed in
  // far enough that the small site of v2 and a1 does not fold
  const near = {
    ...positions,
    'v2+': [
      { x: 10.5, y: 0 },
      { x: 18, y: 0 },
    ],
    'v3+': [
      { x: 18.5, y: 0 },
      { x: 30, y: 0 },
    ],
  }
  const at = (spec: ReturnType<typeof specOf>) =>
    buildGeometry({
      axis: { scaleX: 20, scaleY: 20 },
      nodePositions: near,
      graph: anchored,
      nodeById: new Map(anchored.nodes.map(n => [n.id, n])),
      spec,
      highlight: walkLift(anchored, spec),
    })
  const cuts = at(specOf({ mark: 'line' })).joints!
  expect(cuts.map(j => [j.x, j.y, j.halfWidth])).toEqual([
    [10.25, 0, LINE_PITCH_PX + LINE_BUNDLE_RIM_PX],
    [18.25, 0, LINE_PITCH_PX + LINE_BUNDLE_RIM_PX],
  ])
  expect(at(specOf()).joints).toBeUndefined()
})
