import { fragmentRuns } from '@gmod/gfa-tabix'

import { hostedTables } from '../../test_data/hosted/hostedTables'
import { figureData } from '../figureData'
import { departureTable } from '../gfa/departures'
import { END_KINDS } from '../gfa/walkRuns'
import { mergedChains } from '../graphTransform'
import { layoutModeByValue } from '../layoutModes'
import { foldThreadRuns } from '../threadFoldRuns'
import { buildGeometry } from './GeometryBuilder'
import { continuingEnds, tipArms, tipStroke } from './looseEnds'
import { drawnSpec } from './specFixtures.fixture'

import type { EndKind } from '../gfa/walkRuns'
import type { Graph, GraphNode, NodeSegment } from '../types'
import type { RenderBatch } from './types'

const r3 = (v: number) => Math.round(v * 1000) / 1000 + 0

const round = (pt: { x: number; y: number }) => ({ x: r3(pt.x), y: r3(pt.y) })

const drawing = (
  graph: Graph,
  nodePositions: Record<string, NodeSegment[]>,
  more: {
    hiddenEdges?: ReadonlySet<number>
  } = {},
) =>
  buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: drawnSpec(graph),
    ...more,
  })

const tips = (batch: RenderBatch) =>
  (batch.looseEnds ?? []).map(end => ({
    node: end.node,
    ...end.tip,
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
  const gap = (at: NodeSegment) => Math.hypot(at.x - from.x, at.y - from.y)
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

// the fold's nodes of sequence off the reference that go on past the read. The
// deletions of other walks here that run past the edge each end on a node of
// 0 bp, `endingOnly`
const holdsOwn = (node: GraphNode | undefined) =>
  !!node && !node.stable && node.length > 0

const continuing = (graph: Graph) =>
  graph.nodes
    .filter(node => node.continuesPastRead && holdsOwn(node))
    .map(node => node.id)

const endingOnly = (graph: Graph) =>
  graph.nodes
    .filter(node => node.continuesPastRead && !node.stable && node.length === 0)
    .map(node => node.id)

const offReference = (graph: Graph, batch: RenderBatch) => {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  return tips(batch).filter(tip => holdsOwn(byId.get(tip.node)))
}

const p = Array.from({ length: 8 }, (_, q) => q).find(q => {
  const fold = folded('beyond', q)
  return !!fold && continuing(fold.graph).length > 0
})!

test('a walk that departs past the read gets one mark, at the end of its own sequence away from the link that joins it to the reference', () => {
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

test('a deletion that runs past the edge ends on a node of 0 bp, walked by its haplotypes and marked at the end away from its link', () => {
  const { graph, layout } = folded('nowhere', p)!
  const batch = drawing(graph, layout.nodePositions)
  const ending = endingOnly(graph)
  expect(ending.length).toBeGreaterThan(0)
  for (const id of ending) {
    const [link, ...more] = linkEnds(graph, batch, id)
    expect(more).toEqual([])
    expect(graph.nodes.find(node => node.id === id)!.depth).toBeGreaterThan(0)
    expect(tips(batch).filter(tip => tip.node === id)).toEqual([
      { node: id, ...away(layout.nodePositions[id]!, link!) },
    ])
  }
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
  expect(tips(drawing(ends, endsAt))).toEqual([
    { node: 'goes+', x: 2400, y: 300 },
  ])
  expect(tips(drawing(ends, endsAt, { hiddenEdges: new Set([2]) }))).toEqual([
    { node: 'goes+', x: 2400, y: 300 },
  ])
  const near = { ...endsAt, 'goes+': line(2000, 2003, 300) }
  expect(tips(drawing(ends, near))).toEqual([
    { node: 'goes+', x: 2003, y: 300 },
  ])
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
  expect(tips(drawing(tailed(-93_000), at))).toEqual([
    { node: 't+', x: 960, y: 200 },
  ])
  expect(tips(drawing(tailed(500), at))).toEqual([])
})

test('an end the data says goes on gets no mark where a drawn link meets it, and is counted; hidden, the link no longer stops it', () => {
  const linkedEnd: Graph = {
    ...ends,
    nodes: ends.nodes.map(node =>
      node.id === 'goes+' ? { ...node, continuesPastRead: 'start' } : node,
    ),
  }
  const met = drawing(linkedEnd, endsAt)
  expect(tips(met)).toEqual([])
  expect(met.linkedLooseEnds).toBe(1)
  const unlinked = drawing(linkedEnd, endsAt, { hiddenEdges: new Set([2]) })
  expect(tips(unlinked)).toEqual([{ node: 'goes+', x: 2000, y: 300 }])
  expect(unlinked.linkedLooseEnds).toBeUndefined()
})

// an ordered or row layout draws every node left to right whichever way its
// id reads it, and its links join whichever ends face each other
test('in a layout that does not record which way it drew a node, the mark goes on the end its data names as the drawn links show that node laid', () => {
  const turned: Graph = {
    name: 'turned',
    nodes: [
      reference(0, 'r1+'),
      reference(1000, 'r2+'),
      {
        id: 'turned+',
        name: 'turned',
        length: 400,
        depth: 1,
        continuesPastRead: 'start',
      },
    ],
    edges: [
      { from: 'r1+', to: 'r2+' },
      { from: 'r2+', to: 'turned+', toStrand: '-' },
    ],
    paths: [{ name: 'ref', nodeIds: ['r1+', 'r2+'] }],
  }
  const at = { ...endsAt, 'turned+': line(2000, 2400, 300) }
  expect(tips(drawing(turned, at))).toEqual([
    { node: 'turned+', x: 2400, y: 300 },
  ])
})

const departure = ({
  leavePos,
  rejoinPos,
  steps,
  reversed,
  breakAt,
}: {
  leavePos: number
  rejoinPos: number
  steps: number[]
  reversed: number[]
  breakAt?: number
}) => ({
  ...departureTable([
    {
      name: 'y#1#chr',
      hapStart: 1000,
      ownBp: 40 * steps.length,
      missingBp: 0,
      leavePos,
      leaveReversed: false,
      leavePasses: 1,
      rejoinPos,
      rejoinReversed: false,
      rejoinPasses: 1,
      fromSteps: true,
    },
  ]),
  offsets: Int32Array.of(0, steps.length),
  steps: Int32Array.from(steps),
  reversed: Uint8Array.from(reversed),
  ...(breakAt === undefined ? {} : { breakAt: Int32Array.of(breakAt) }),
})

test('a departure entering its step reversed is marked at the end it comes in by, away from its link to the reference', () => {
  const graph: Graph = {
    name: 'reversed',
    nodes: [
      reference(0, 'r1+'),
      reference(1000, 'r2+'),
      { id: 't+', name: 't', length: 40, depth: 1 },
    ],
    edges: [
      { from: 'r1+', to: 'r2+' },
      { from: 't+', fromStrand: '-', to: 'r2+' },
    ],
    paths: [{ name: 'ref', nodeIds: ['r1+', 'r2+'] }],
    departures: departure({
      leavePos: -93_000,
      rejoinPos: 1000,
      steps: [2],
      reversed: [1],
    }),
  }
  const at = { ...endsAt, 't+': line(960, 1000, 200) }
  expect(tips(drawing(graph, at))).toEqual([{ node: 't+', x: 960, y: 200 }])
})

test('a departure rejoining past the cut is marked at the end its last step leaves by', () => {
  const graph: Graph = {
    name: 'rejoins',
    nodes: [
      reference(0, 'r1+'),
      reference(1000, 'r2+'),
      { id: 't+', name: 't', length: 40, depth: 1 },
    ],
    edges: [
      { from: 'r1+', to: 'r2+' },
      { from: 'r1+', to: 't+' },
    ],
    paths: [{ name: 'ref', nodeIds: ['r1+', 'r2+'] }],
    departures: departure({
      leavePos: 1000,
      rejoinPos: 95_000,
      steps: [2],
      reversed: [0],
    }),
  }
  const at = { ...endsAt, 't+': line(1000, 1040, 200) }
  expect(tips(drawing(graph, at))).toEqual([{ node: 't+', x: 1040, y: 200 }])
})

test('a departure from past the cut whose steps break in two is marked where it comes in and either side of the break, where the first piece leaves off and the second takes up', () => {
  const graph: Graph = {
    name: 'broken',
    nodes: [
      reference(0, 'r1+'),
      reference(1000, 'r2+'),
      { id: 'a+', name: 'a', length: 40, depth: 1 },
      { id: 'b+', name: 'b', length: 40, depth: 1 },
    ],
    edges: [
      { from: 'r1+', to: 'r2+' },
      { from: 'b+', to: 'r2+' },
    ],
    paths: [{ name: 'ref', nodeIds: ['r1+', 'r2+'] }],
    departures: departure({
      leavePos: -93_000,
      rejoinPos: 1000,
      steps: [2, 3],
      reversed: [0, 0],
      breakAt: 1,
    }),
  }
  const at = {
    ...endsAt,
    'a+': line(1000, 1040, 200),
    'b+': line(1500, 1540, 200),
  }
  expect(tips(drawing(graph, at))).toEqual([
    { node: 'a+', x: 1000, y: 200 },
    { node: 'a+', x: 1040, y: 200 },
    { node: 'b+', x: 1500, y: 200 },
  ])
})

test('merging chains keeps a departure apart where its steps break, though a link joins the two pieces into one chain, so the break is still marked either side', () => {
  const graph: Graph = {
    name: 'broken in a chain',
    nodes: [
      reference(0, 'r1+'),
      reference(1000, 'r2+'),
      { id: 'a+', name: 'a', length: 40, depth: 1 },
      { id: 'b+', name: 'b', length: 40, depth: 1 },
    ],
    edges: [
      { from: 'r1+', to: 'r2+' },
      { from: 'a+', to: 'b+' },
      { from: 'b+', to: 'r2+' },
    ],
    paths: [{ name: 'ref', nodeIds: ['r1+', 'r2+'] }],
    departures: departure({
      leavePos: -93_000,
      rejoinPos: 1000,
      steps: [2, 3],
      reversed: [0, 0],
      breakAt: 1,
    }),
  }
  expect(continuingEnds(mergedChains(graph))).toEqual([
    { node: 'a+', side: 'start' },
    { node: 'a+', side: 'end' },
    { node: 'b+', side: 'start' },
  ])
})

// HLA class II for eight haplotypes, with the ends named: `beyond` a walk that
// leaves the reference 50 kb past the read before it (or rejoins it 50 kb past
// the read after it) with 5 kb of its own sequence, `nowhere` a record that
// starts (or stops) 5 kb of its own sequence away from the reference
function withEnds(
  changes: readonly { walk: number; at: 'before' | 'after'; kind: EndKind }[],
) {
  const { refName, tables } = hostedTables('hla-ii-default')
  const runs = fragmentRuns(tables, refName, [])
  const changed = (at: 'before' | 'after', walk: number) =>
    changes.find(change => change.walk === walk && change.at === at)?.kind
  const ended = (at: 'before' | 'after') => {
    const end = runs.walks[at]
    const past =
      at === 'before' ? runs.drawn.start - 50_000 : runs.drawn.end + 50_000
    return {
      kinds: end.kinds.map((v, walk) => {
        const kind = changed(at, walk)
        return kind ? END_KINDS.indexOf(kind) : v
      }),
      pos: end.pos.map((v, walk) => {
        const kind = changed(at, walk)
        return kind === 'beyond' ? past : kind ? Number.NaN : v
      }),
      ownBp: end.ownBp.map((v, walk) => (changed(at, walk) ? 5000 : v)),
      missingBp: end.missingBp.map((v, walk) => (changed(at, walk) ? 0 : v)),
      reversed: end.reversed.map((v, walk) => (changed(at, walk) ? 0 : v)),
    }
  }
  const ownBpAt = (at: 'before' | 'after') => (v: number, walk: number) =>
    changed(at, walk) === 'nowhere' ? 5000 : changed(at, walk) ? 0 : v
  const fold = foldThreadRuns(
    {
      ...runs,
      walks: {
        ...runs.walks,
        leadBp: runs.walks.leadBp.map(ownBpAt('before')),
        tailBp: runs.walks.tailBp.map(ownBpAt('after')),
        before: ended('before'),
        after: ended('after'),
      },
    },
    236,
  )
  const layout = fold.folded
    ? layoutModeByValue('ordered').run(fold.graph, undefined)
    : undefined
  return fold.folded && layout ? { graph: fold.graph, layout } : undefined
}

const sidesGoingOn = (graph: Graph) =>
  graph.nodes.flatMap(node =>
    node.continuesPastRead && holdsOwn(node)
      ? [[node.id, node.continuesPastRead]]
      : [],
  )

test("a walk that leaves the reference past the read before it gets one mark, at its first step's end away from the link that joins it to the reference", () => {
  const q = Array.from({ length: 8 }, (_, k) => k).find(
    k =>
      sidesGoingOn(withEnds([{ walk: k, at: 'before', kind: 'beyond' }])!.graph)
        .length > 0,
  )!
  const { graph, layout } = withEnds([
    { walk: q, at: 'before', kind: 'beyond' },
  ])!
  const [open, ...others] = continuing(graph)
  const batch = drawing(graph, layout.nodePositions)
  const [link, ...moreLinks] = linkEnds(graph, batch, open!)
  expect([others, moreLinks]).toEqual([[], []])
  expect(offReference(graph, batch)).toEqual([
    { node: open, ...away(layout.nodePositions[open!]!, link!) },
  ])
})

// A record that stops ends its lane at its last reference step, its own
// sequence past that not drawn, so a lane ending off the reference is one
// going on past the read
test('walks whose records stop beside one going on past the read end their lanes on the reference and mark nothing; only the walk going on is marked', () => {
  const alone = withEnds([{ walk: p, at: 'after', kind: 'beyond' }])!
  const others = Array.from({ length: 8 }, (_, k) => k)
    .filter(k => k !== p)
    .map(k => ({ walk: k, at: 'after' as const, kind: 'nowhere' as const }))
  const among = withEnds([{ walk: p, at: 'after', kind: 'beyond' }, ...others])!
  const byId = new Map(among.graph.nodes.map(node => [node.id, node]))
  const stoppingOff = (among.graph.paths ?? []).filter(path => {
    const last = byId.get(path.nodeIds.at(-1) ?? '')
    return !!last && !last.stable && !last.continuesPastRead
  })
  expect(stoppingOff).toEqual([])
  expect(sidesGoingOn(among.graph)).toHaveLength(1)
  expect(sidesGoingOn(among.graph)).toEqual(sidesGoingOn(alone.graph))
})

// HLA class II for eight haplotypes, the read holding the reference's steps
// past the stretch it drew on neither side, on its left, or on both
function referenceTrimmed(before: number, after: number) {
  const { refName, tables } = hostedTables('hla-ii-default')
  const runs = fragmentRuns(tables, refName, [])
  const at = runs.walks.names.indexOf(runs.refName)
  const fold = foldThreadRuns(
    {
      ...runs,
      walks: {
        ...runs.walks,
        trimmedBefore: runs.walks.trimmedBefore.map((v, q) =>
          q === at ? before : v,
        ),
        trimmedAfter: runs.walks.trimmedAfter.map((v, q) =>
          q === at ? after : v,
        ),
      },
    },
    236,
  )
  return fold.folded ? fold.graph : undefined
}

const referenceSides = (graph: Graph) =>
  graph.nodes.flatMap(node =>
    node.stable && node.continuesPastRead
      ? [[node.stable.start, node.continuesPastRead]]
      : [],
  )

test("the reference's line says it goes on at each end the read holds its steps past, at the first and last base drawn, and nowhere it does not", () => {
  const none = referenceTrimmed(0, 0)!
  const starts = none.nodes.flatMap(n => (n.stable ? [n.stable.start] : []))
  const first = starts.reduce((low, x) => Math.min(low, x), Infinity)
  const last = starts.reduce((high, x) => Math.max(high, x), -Infinity)
  expect(referenceSides(none)).toEqual([])
  expect(referenceSides(referenceTrimmed(500, 0)!)).toEqual([[first, 'start']])
  expect(referenceSides(referenceTrimmed(500, 700)!)).toEqual([
    [first, 'start'],
    [last, 'end'],
  ])
})

test("a tip's apex is the line's tip and its arms run back along the line at its own weight within bounds, nothing past the tip", () => {
  const [left, apex, right] = tipArms(
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    0.5,
    1,
  )!.map(round)
  const back = r3(100 - 5 * Math.cos((32.5 * Math.PI) / 180))
  expect(apex).toEqual({ x: 100, y: 0 })
  expect([left!.x, right!.x]).toEqual([back, back])
  expect(left!.y).toBe(-right!.y)
  expect(Math.hypot(left!.x - 100, left!.y)).toBeCloseTo(5, 2)
  expect([tipStroke(0.25), tipStroke(0.75), tipStroke(5)]).toEqual([1, 1.5, 2])
})

test('a tip on a thick line reaches past its sides at the same opening, its apex still on the tip', () => {
  const [left, apex, right] = tipArms(
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    3,
    1,
  )!.map(round)
  expect(apex).toEqual({ x: 100, y: 0 })
  expect([left!.y, right!.y].map(Math.abs)).toEqual([5.15, 5.15])
  expect(
    Math.atan2(Math.abs(left!.y), 100 - left!.x) * (180 / Math.PI),
  ).toBeCloseTo(32.5, 1)
})

test('a drawing with ends hidden marks none, and a batch names its ends by the tips it holds alone, in no tip or stop of its own', () => {
  const { graph, layout } = folded('beyond', p)!
  const batchOf = (show: boolean) =>
    buildGeometry({
      axis: { scaleX: 1, scaleY: 1 },
      nodePositions: layout.nodePositions,
      graph,
      nodeById: new Map(graph.nodes.map(n => [n.id, n])),
      spec: drawnSpec(graph, { ends: { show } }),
    })
  expect(batchOf(false).looseEnds).toBeUndefined()
  const shown = batchOf(true)
  expect(shown.looseEnds?.length).toBeGreaterThan(0)
  expect(Object.keys(shown)).not.toContain('lineEnds')
})

test("the figure's data lists each drawn tip, its apex on the line's tip, and none with line ends stopped", () => {
  const { graph, layout } = folded('beyond', p)!
  const tipped = figureData(graph, layout, {
    spec: { width: 800, height: 600 },
  })
  expect(tipped.tips.node.length).toBeGreaterThan(0)
  expect(
    tipped.tips.width.every(w => w >= 1 && w <= 2) &&
      tipped.tips.side.every(s => s > 0),
  ).toBe(true)
  expect(
    figureData(graph, layout, {
      spec: { width: 800, height: 600, ends: { show: false } },
    }).tips.node,
  ).toEqual([])
})
