import { gfaGraph } from '../gfa/gfaTables'
import { anchorGraph } from '../pathAnchoring'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { FADED_ALPHA, abgrAlpha } from './colorBits'
import { drawnSpec } from './specFixtures.fixture'

import type { Graph } from '../types'
import type { WalkLift } from '../walkHighlight'

// the alpha a stroke shows with, its faded layer's included
const shown = (stroke: { color: number; faded?: true }) =>
  abgrAlpha(stroke.color) * (stroke.faded ? FADED_ALPHA : 1)

// ref walks v1 v2 v3; alt walks v1 a1 v3. Lifting alt out fades v2 and the
// links it alone uses; lifting both gives each a lane of its own.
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

const specOf = (
  drawn: Graph,
  nodePx: number,
  linkPx: number,
  walks: string[] = [],
) =>
  drawnSpec(drawn, {
    nodes: { encoding: { strokeWidth: { value: nodePx } } },
    links: { encoding: { strokeWidth: { value: linkPx } } },
    walks: walks.map(name => ({ name })),
  })

const lift = (...walks: string[]) => walkLift(graph, specOf(graph, 5, 2, walks))

function build(highlight?: ReturnType<typeof walkLift>, drawPaths = false) {
  return buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions: positions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: drawPaths
      ? { ...specOf(graph, 5, 2), paths: { show: true } }
      : specOf(graph, 5, 2),
    highlight,
  })
}

test('a lifted walk keeps its nodes and fades the rest', () => {
  const plain = build()
  const lifted = build(lift('alt#1#chr'))
  const alphaOf = (batch: typeof plain, id: string) =>
    shown(batch.nodeStrokes[batch.nodeStrokeRuns.get(id)!.start]!)
  expect(alphaOf(lifted, 'a1+')).toBe(alphaOf(plain, 'a1+'))
  expect(alphaOf(lifted, 'v1+')).toBe(alphaOf(plain, 'v1+'))
  expect(alphaOf(lifted, 'v2+')).toBeLessThan(alphaOf(plain, 'v2+') / 3)
})

test("a lifted walk's links carry its lane colour, the others fade", () => {
  const plain = build()
  const one = lift('alt#1#chr')!
  const lifted = build(one)
  const strokeOf = (batch: typeof plain, edge: number) =>
    batch.edgeCurves[batch.edgeCurveRuns.get(edge)!.start]!
  expect(strokeOf(lifted, 2).color).toBe(one.walks[0]!.colors.get('v1+'))
  expect(strokeOf(lifted, 0).thickness).toBe(strokeOf(plain, 0).thickness)
  expect(shown(strokeOf(lifted, 0))).toBeLessThan(shown(strokeOf(plain, 0)) / 2)
})

test('two lifted walks each keep a lane, missing where a walk does not go', () => {
  const both = lift('ref#0#chr', 'alt#1#chr')!
  const batch = build(both)
  const lanesOf = (id: string) => {
    const { start, count } = batch.nodeStrokeRuns.get(id)!
    return batch.nodeStrokes.slice(start, start + count)
  }
  const [ref, alt] = both.walks
  expect(lanesOf('v1+').map(s => s.color)).toEqual([
    ref!.colors.get('v1+'),
    alt!.colors.get('v1+'),
  ])
  expect(lanesOf('v2+').map(s => s.color)).toEqual([ref!.colors.get('v2+')])
  expect(lanesOf('a1+').map(s => s.color)).toEqual([alt!.colors.get('a1+')])
  // the lanes sit either side of the node's centreline
  const [a, b] = lanesOf('v1+')
  expect(a!.points[0]!.y).toBeLessThan(0)
  expect(b!.points[0]!.y).toBeGreaterThan(0)
})

// Painted per path, a node is one stroke per walk through it rather than one
// stroke, and that branch never read the highlight: v2 kept its full ink
// beside links that had faded.
test('a node painted in path stripes fades off the lifted walk too', () => {
  const plain = build(undefined, true)
  const lifted = build(lift('alt#1#chr'), true)
  const alphasOf = (batch: typeof plain, id: string) => {
    const { start, count } = batch.nodeStrokeRuns.get(id)!
    return batch.nodeStrokes
      .slice(start, start + count)
      .map(stroke => shown(stroke))
  }
  expect(alphasOf(plain, 'v1+')).toHaveLength(2)
  expect(alphasOf(lifted, 'v1+')).toEqual(alphasOf(plain, 'v1+'))
  for (const [i, alpha] of alphasOf(lifted, 'v2+').entries()) {
    expect(alpha).toBeLessThan(alphasOf(plain, 'v2+')[i]! / 3)
  }
})

// the alt bubble: v1 a1 v3 and the links among them, as an open bubble is
test('a focus with no walks keeps its nodes and links as drawn, the rest fades', () => {
  const plain = build()
  const focus = {
    walks: [],
    nodeIds: new Set(['v1+', 'a1+', 'v3+']),
    edgeIndexes: new Set([2, 3]),
    names: new Set<string>(),
  }
  const focused = build(focus)
  const strokesOf = (batch: typeof plain, id: string) => {
    const { start, count } = batch.nodeStrokeRuns.get(id)!
    return batch.nodeStrokes.slice(start, start + count)
  }
  expect(strokesOf(focused, 'a1+')).toEqual(strokesOf(plain, 'a1+'))
  expect(shown(strokesOf(focused, 'v2+')[0]!)).toBeLessThan(
    shown(strokesOf(plain, 'v2+')[0]!) / 3,
  )
  const edgeOf = (batch: typeof plain, edge: number) =>
    batch.edgeCurves[batch.edgeCurveRuns.get(edge)!.start]!
  expect(edgeOf(focused, 2)).toEqual(edgeOf(plain, 2))
  expect(shown(edgeOf(focused, 0))).toBeLessThan(shown(edgeOf(plain, 0)) / 2)
  const ribbons = build(focus, true)
  const plainRibbons = build(undefined, true)
  expect(edgeOf(ribbons, 2).color).toBe(edgeOf(plainRibbons, 2).color)
})

// inv crosses the reference's nodes end first
const INVERTED = `${GFA}
W\tinv\t1\tchr\t0\t9\t<v3<v2<v1`

test('a walk running against the reference draws a whole lane beside it', () => {
  const anchored = anchorGraph(gfaGraph(INVERTED), 'ref')
  const both = walkLift(
    anchored,
    specOf(anchored, 5, 2, ['ref#0#chr', 'inv#1#chr']),
  )!
  const batch = buildGeometry({
    axis: { scaleX: 2, scaleY: 2 },
    nodePositions: positions,
    graph: anchored,
    nodeById: new Map(anchored.nodes.map(n => [n.id, n])),
    spec: specOf(anchored, 5, 2),
    highlight: both,
  })
  const { start, count } = batch.nodeStrokeRuns.get('v2+')!
  const lanes = batch.nodeStrokes.slice(start, start + count)
  expect(lanes.map(l => l.points.length)).toEqual([2, 2])
  expect(lanes.map(l => l.color)).toEqual(
    both.walks.map(w => w.colors.get('v2+')),
  )
})

// v1 drawn backwards and bent, so its start faces v2 and its two ends turn
// different ways
test("a lifted walk's link fans out across the end it leaves from", () => {
  const bent = {
    ...positions,
    'v1+': [
      { x: 10, y: 0 },
      { x: 0, y: 0 },
      { x: 0, y: -10 },
    ],
  }
  const batch = buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions: bent,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: specOf(graph, 5, 2),
    highlight: lift('ref#0#chr', 'alt#1#chr'),
  })
  const lane = batch.edgeCurves[batch.edgeCurveRuns.get(0)!.start]!.curves[0]!
  expect(lane.x0).toBeCloseTo(10)
  expect(lane.y0).not.toBeCloseTo(0)
})

test("a deletion's link ends in an arrowhead until a walk is lifted, whose lane takes its stroke", () => {
  const skip = gfaGraph(`${GFA}
L\tv1\t+\tv3\t+\t0M
W\tdel\t1\tchr\t0\t7\t>v1>v3`)
  const deletion = skip.edges.findIndex(e => e.from === 'v1+' && e.to === 'v3+')
  const draw = (highlight?: WalkLift) =>
    buildGeometry({
      // the skip spans 60 px, long enough for its head
      axis: { scaleX: 2, scaleY: 2 },
      nodePositions: positions,
      graph: skip,
      nodeById: new Map(skip.nodes.map(n => [n.id, n])),
      spec: specOf(skip, 5, 2),
      deletions: new Map([[deletion, ['v2+']]]),
      highlight,
    })
  expect(draw().arrowRuns.get(deletion)?.count).toBe(1)
  const batch = draw(walkLift(skip, specOf(skip, 5, 2, ['del#1#chr'])))
  expect(batch.edgeCurveRuns.get(deletion)!.count).toBe(1)
  // neither the link walked nor one no lifted walk takes
  expect(batch.arrows.filter(a => a.walk === undefined)).toEqual([])
})

test('a lifted walk leaving a one-point node draws its link', () => {
  const batch = buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions: { ...positions, 'v1+': [{ x: 10, y: 0 }] },
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: specOf(graph, 5, 2),
    highlight: lift('alt#1#chr'),
  })
  expect(batch.edgeCurveRuns.get(2)).toBeDefined()
})

// v2 stands upright, so its lanes sit across x where v1's sit across y
test("a lifted walk's link joins its own lane at both nodes", () => {
  const upright = {
    ...positions,
    'v2+': [
      { x: 20, y: 0 },
      { x: 20, y: 10 },
    ],
  }
  const both = lift('ref#0#chr', 'alt#1#chr')!
  const batch = buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions: upright,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: specOf(graph, 20, 2),
    highlight: both,
  })
  const laneOf = (id: string) =>
    batch.nodeStrokes[batch.nodeStrokeRuns.get(id)!.start]!.points
  const link = batch.edgeCurves[batch.edgeCurveRuns.get(0)!.start]!.curves
  const gap = (a: { x: number; y: number }, x: number, y: number) =>
    Math.hypot(a.x - x, a.y - y)
  expect(gap(laneOf('v1+').at(-1)!, link[0]!.x0, link[0]!.y0)).toBeLessThan(1)
  expect(gap(laneOf('v2+')[0]!, link.at(-1)!.x1, link.at(-1)!.y1)).toBeLessThan(
    1,
  )
})

// v2 a stretch the cut did not load, drawn as one line with no lanes
test("a lifted walk's link ends on the line of a node drawn without lanes", () => {
  const unloaded = {
    ...graph,
    nodes: graph.nodes.map(n =>
      n.id === 'v2+' ? { ...n, placeholder: true as const } : n,
    ),
  }
  const batch = buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions: {
      ...positions,
      'v2+': [
        { x: 20, y: 0 },
        { x: 20, y: 10 },
      ],
    },
    graph: unloaded,
    nodeById: new Map(unloaded.nodes.map(n => [n.id, n])),
    spec: specOf(unloaded, 20, 2),
    highlight: walkLift(
      unloaded,
      specOf(unloaded, 20, 2, ['ref#0#chr', 'alt#1#chr']),
    ),
  })
  const last =
    batch.edgeCurves[batch.edgeCurveRuns.get(0)!.start]!.curves.at(-1)!
  expect(Math.hypot(last.x1 - 20, last.y1)).toBeLessThan(1)
})

test("a lifted walk's link ends on the point of a node drawn as one point", () => {
  const batch = buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions: { ...positions, 'v2+': [{ x: 20, y: 0 }] },
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: specOf(graph, 20, 2),
    highlight: lift('ref#0#chr', 'alt#1#chr'),
  })
  const last =
    batch.edgeCurves[batch.edgeCurveRuns.get(0)!.start]!.curves.at(-1)!
  expect(Math.hypot(last.x1 - 20, last.y1)).toBeLessThan(1)
})

test('a lifted node other walks share draws grey at its own width under its lanes, and only then', () => {
  const strokesOf = (batch: ReturnType<typeof build>, id: string) => {
    const { start, count } = batch.nodeStrokeRuns.get(id)!
    return batch.nodeStrokes.slice(start, start + count)
  }
  const plain = build()
  const alone = build(lift('alt#1#chr'))
  const underlay = strokesOf(alone, 'v1+').filter(s => s.faded)
  expect(underlay).toHaveLength(1)
  expect(underlay[0]!.thickness).toBe(strokesOf(plain, 'v1+')[0]!.thickness)
  expect(strokesOf(alone, 'a1+').some(s => s.faded)).toBe(false)
  const both = build(lift('ref#0#chr', 'alt#1#chr'))
  expect(both.nodeStrokes.some(s => s.faded)).toBe(false)
})
