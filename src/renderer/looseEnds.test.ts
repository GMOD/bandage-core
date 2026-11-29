import { fragmentRuns } from '@gmod/gfa-tabix'

import { hostedTables } from '../../test_data/hosted/hostedTables'
import { figureData } from '../figureData'
import { departureTable } from '../gfa/departures'
import { END_KINDS } from '../gfa/walkRuns'
import { LOOSE_END_KEY, drawnMarks, graphKey } from '../graphKey'
import { layoutModeByValue } from '../layoutModes'
import { foldThreadRuns } from '../threadFoldRuns'
import { buildGeometry } from './GeometryBuilder'
import { breakStrokes } from './looseEnds'

import type { EndKind } from '../gfa/walkRuns'
import type { Graph, GraphNode, LayoutResult, NodeSegment } from '../types'
import type { RenderBatch } from './types'

const drawing = (
  graph: Graph,
  nodePositions: Record<string, NodeSegment[]>,
  more: { contigLength?: number; hiddenEdges?: ReadonlySet<number> } = {},
) =>
  buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    colorScheme: 'uniform',
    contigThickness: 6,
    connectorThickness: 2,
    drawPaths: false,
    ...more,
  })

const tips = (batch: RenderBatch) =>
  (batch.looseEnds ?? []).map(end => ({
    node: end.node,
    ...end.points.at(-1)!,
  }))

// where each link that meets `node` is drawn to it
const linkEnds = (graph: Graph, batch: RenderBatch, node: string) =>
  graph.edges.flatMap((edge, i) => {
    const run = batch.edgeCurveRuns.get(i)
    const curves = run ? batch.edgeCurves[run.start]?.curves : undefined
    const first = curves?.[0]
    const last = curves?.at(-1)
    return first && last && (edge.from === node || edge.to === node)
      ? [
          edge.from === node
            ? { x: first.x0, y: first.y0 }
            : { x: last.x1, y: last.y1 },
        ]
      : []
  })

const away = (
  segments: readonly NodeSegment[],
  from: { x: number; y: number },
) => {
  const gap = (p: NodeSegment) => Math.hypot(p.x - from.x, p.y - from.y)
  const [first, last] = [segments[0]!, segments.at(-1)!]
  return gap(first) > gap(last) ? first : last
}

// HLA class II, chr6:32,484,416-32,514,438, for eight haplotypes, with walk
// p's last end said to be `kind`: `beyond`, a departure that rejoins the
// reference 50 kb past the read with 5 kb of its own sequence, which goes on
// past what was loaded; `nowhere`, its record ending 5 kb past its last step
// on the reference, a true end
function endingAs(kind: EndKind, p: number) {
  const { refName, tables } = hostedTables('hla-ii-default')
  const runs = fragmentRuns(tables, refName, [])
  const { after } = runs.walks
  const atP = (value: number) => (v: number, q: number) => (q === p ? value : v)
  return {
    ...runs,
    walks: {
      ...runs.walks,
      tailBp: runs.walks.tailBp.map(atP(kind === 'nowhere' ? 5000 : 0)),
      after: {
        kinds: after.kinds.map(atP(END_KINDS.indexOf(kind))),
        pos: after.pos.map(
          atP(kind === 'beyond' ? runs.drawn.end + 50_000 : Number.NaN),
        ),
        ownBp: after.ownBp.map(atP(5000)),
        missingBp: after.missingBp.map(atP(0)),
        reversed: after.reversed.map(atP(0)),
      },
    },
  }
}

function folded(kind: EndKind, p: number) {
  const fold = foldThreadRuns(endingAs(kind, p), 236)
  const layout = fold.folded
    ? layoutModeByValue('ordered').run(fold.graph, undefined)
    : undefined
  return fold.folded && layout ? { graph: fold.graph, layout } : undefined
}

const continuing = (graph: Graph) =>
  graph.nodes.filter(node => node.continuesPastRead).map(node => node.id)

const offReference = (graph: Graph, batch: RenderBatch) => {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  return tips(batch).filter(tip => !byId.get(tip.node)?.stable)
}

const p = Array.from({ length: 8 }, (_, q) => q).find(q => {
  const fold = folded('beyond', q)
  return !!fold && continuing(fold.graph).length > 0
})!

test('a walk that departs past the read gets one break, at the end of its own sequence away from the link that joins it to the reference', () => {
  const { graph, layout } = folded('beyond', p)!
  const [open, ...others] = continuing(graph)
  const batch = drawing(graph, layout.nodePositions)
  const [link, ...moreLinks] = linkEnds(graph, batch, open!)
  expect([others, moreLinks]).toEqual([[], []])
  expect(offReference(graph, batch)).toEqual([
    { node: open, ...away(layout.nodePositions[open!]!, link!) },
  ])
})

test('the same walk ending inside the window, its record stopping there, draws nothing off the reference marked', () => {
  const { graph, layout } = folded('nowhere', p)!
  expect(continuing(graph)).toEqual([])
  expect(offReference(graph, drawing(graph, layout.nodePositions))).toEqual([])
})

const reference = (start: number, id: string): GraphNode => ({
  id,
  name: id.slice(0, -1),
  length: 1000,
  depth: 2,
  stable: { refName: 'chr', start, rank: 0 },
})

const line = (x0: number, x1: number, y = 0): NodeSegment[] => [
  { x: x0, y },
  { x: x1, y },
]

// r1 and r2 the reference from its first base; `stops` a node a walk's record
// ends on; `goes` a fold's node whose end goes on past the read
const ends: Graph = {
  name: 'ends',
  nodes: [
    reference(0, 'r1+'),
    reference(1000, 'r2+'),
    { id: 'stops+', name: 'stops', length: 400, depth: 1 },
    {
      id: 'goes+',
      name: 'goes',
      length: 400,
      depth: 1,
      continuesPastRead: 'end',
    },
  ],
  edges: [
    { from: 'r1+', to: 'r2+' },
    { from: 'r1+', to: 'stops+' },
    { from: 'r2+', to: 'goes+' },
  ],
  paths: [
    { name: 'ref', nodeIds: ['r1+', 'r2+'] },
    { name: 'y#1#chr', nodeIds: ['r1+', 'stops+'] },
    { name: 'z#1#chr', nodeIds: ['r1+', 'r2+', 'goes+'] },
  ],
}
const endsAt = {
  'r1+': line(0, 1000),
  'r2+': line(1000, 2000),
  'stops+': line(1000, 1400, 300),
  'goes+': line(2000, 2400, 300),
}

test('a node a walk ends on is not marked; a fold node is marked at the end it says goes on, linked or not', () => {
  expect(tips(drawing(ends, endsAt, { contigLength: 2000 }))).toEqual([
    { node: 'goes+', x: 2400, y: 300 },
  ])
  expect(
    tips(
      drawing(ends, endsAt, { contigLength: 2000, hiddenEdges: new Set([2]) }),
    ),
  ).toEqual([{ node: 'goes+', x: 2400, y: 300 }])
  const near = { ...endsAt, 'goes+': line(2000, 2003, 300) }
  expect(tips(drawing(ends, near, { contigLength: 2000 }))).toEqual([
    { node: 'goes+', x: 2003, y: 300 },
  ])
})

test('the reference gets a break at each end of the read short of its contig, and none at its first base or its last', () => {
  const shifted: Graph = {
    ...ends,
    nodes: [
      reference(5000, 'r1+'),
      reference(6000, 'r2+'),
      ...ends.nodes.slice(2),
    ],
  }
  const referenceTips = (g: Graph, contigLength?: number) =>
    tips(drawing(g, endsAt, { contigLength })).filter(
      tip => tip.node !== 'goes+',
    )
  expect(referenceTips(shifted, 9000)).toEqual([
    { node: 'r1+', x: 0, y: 0 },
    { node: 'r2+', x: 2000, y: 0 },
  ])
  expect(referenceTips(shifted, 7000)).toEqual([{ node: 'r1+', x: 0, y: 0 }])
  expect(referenceTips(shifted, undefined)).toEqual([
    { node: 'r1+', x: 0, y: 0 },
  ])
  expect(referenceTips(ends, 9000)).toEqual([{ node: 'r2+', x: 2000, y: 0 }])
  expect(referenceTips(ends, 2000)).toEqual([])
})

test('a departure from past the cut is marked at the end of its own step it comes in by, one held at both ends is not', () => {
  const tailed = (leavePos: number): Graph => ({
    name: 'tail',
    nodes: [
      reference(0, 'r1+'),
      reference(1000, 'r2+'),
      { id: 't+', name: 't', length: 40, depth: 1 },
    ],
    edges: [
      { from: 'r1+', to: 'r2+' },
      { from: 't+', to: 'r2+' },
    ],
    paths: [{ name: 'ref', nodeIds: ['r1+', 'r2+'] }],
    departures: {
      ...departureTable([
        {
          name: 'y#1#chr',
          hapStart: 1000,
          ownBp: 40,
          missingBp: 0,
          leavePos,
          leaveReversed: false,
          leavePasses: 1,
          rejoinPos: 1000,
          rejoinReversed: false,
          rejoinPasses: 1,
          fromSteps: true,
        },
      ]),
      offsets: Int32Array.of(0, 1),
      steps: Int32Array.of(2),
      reversed: Uint8Array.of(0),
    },
  })
  const at = { ...endsAt, 't+': line(960, 1000, 200) }
  expect(tips(drawing(tailed(-93_000), at, { contigLength: 2000 }))).toEqual([
    { node: 't+', x: 960, y: 200 },
  ])
  expect(tips(drawing(tailed(500), at, { contigLength: 2000 }))).toEqual([])
})

test('the key names the break while one is drawn, and the figure lists it and draws it', () => {
  const layout: LayoutResult = { nodePositions: endsAt }
  const keyed = (g: Graph) =>
    graphKey(g, layout, {
      marks: drawnMarks([drawing(g, endsAt, { contigLength: 2000 })]),
      drawsNodes: true,
    }).flatMap(section => section.entries)
  expect(
    keyed(ends).find(entry => entry.text === LOOSE_END_KEY)?.swatch,
  ).toEqual({ kind: 'looseEnd' })
  const none = {
    ...ends,
    nodes: ends.nodes.map(({ id, name, length, depth, stable }) => ({
      id,
      name,
      length,
      depth,
      stable,
    })),
  }
  expect(keyed(none).map(entry => entry.text)).not.toContain(LOOSE_END_KEY)
  const { looseEnds, meta } = figureData(ends, layout, {
    width: 800,
    height: 400,
    contigLength: 2000,
  })
  expect([looseEnds.node, looseEnds.x, looseEnds.y]).toEqual([
    ['goes+'],
    [2400],
    [300],
  ])
  expect(meta.graphKey.text).toContain(LOOSE_END_KEY)
})

test('a break is two slashes either side of its tip, reaching past the stroke on both sides', () => {
  const [a, b] = breakStrokes(line(0, 100), 2, 1)
  expect(a!.from.x + a!.to.x).toBeCloseTo(2 * 97.5, 6)
  expect(b!.from.x + b!.to.x).toBeCloseTo(2 * 102.5, 6)
  expect(Math.abs(a!.to.y - a!.from.y)).toBeCloseTo(12, 6)
})
