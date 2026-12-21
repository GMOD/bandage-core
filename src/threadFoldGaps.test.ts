import { fragmentRuns } from '@gmod/gfa-tabix'

import { hostedRuns, hostedTables } from '../test_data/hosted/hostedTables'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { turnMidpoints } from './drawnInk'
import { laidOutGraph } from './figureData'
import { departureTable } from './gfa/departures'
import { drawnMarks, graphKey } from './graphKey'
import {
  inversionLabelCandidates,
  inversionLabelText,
  labelledNodeLengths,
} from './graphLabels'
import { layoutLabels } from './labelLayout'
import { drawingBounds, fitTransform, loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { keyMotif } from './renderer/keyMotifs'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { foldThreads, recordJoin, threadFoldInput } from './threadFold'
import { foldThreadRuns } from './threadFoldRuns'
import { TURN_LANE_PX } from './util/edgeCurves'
import { curvePointAt } from './util/geometry'
import { maxOf, minOf } from './util/minMax'
import { axisScaleOf } from './viewport'

import type { Departure } from './gfa/departures'
import type { GraphTables } from './gfa/graphTables'
import type { PathEnd, WalkRunsTables } from './gfa/walkRuns'
import type { ThreadEvent } from './threadFold'
import type { Graph, GraphEdge } from './types'

// chr17:43,999,280-46,999,280 as the hosted HPRC walk file cuts it for
// HG01123#1 alone, which carries the 17q21.31 inversion as three records of
// contig JAGYYZ020000049.1: 1,189,904-2,641,583 forward to GRCh38 45,449,443,
// 2,808,588-3,754,770 reversed from 46,444,470 back to 45,578,419, and
// 3,930,806-4,449,382 forward from 46,489,282. The departures between them
// turn strand across 167,005 and 176,036 bp of the contig the file holds no
// step of, so under a fold below that they stay three pieces, and at 200 kb
// they are one thread. Its chains of reference nodes that no walk, departure or link
// tells apart are one node each, so the file is small; it folds as the full
// cut and the full runs do at 5, 21.5 and 200 kb
const NAME = 'chr17-inversion'
const HAP = 'HG01123#1#JAGYYZ020000049.1'
const BELOW = 21_500

const cutOf = (tables: GraphTables = hostedTables(NAME).tables) =>
  loadGraph(tables, 'cut', { referencePath: 'GRCh38#0#chr17' })

function folded(graph: Graph, belowBp = BELOW) {
  const fold = foldThreads(graph, belowBp)
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return fold
}

function foldedRuns(runs: WalkRunsTables, belowBp = BELOW) {
  const fold = foldThreadRuns(runs, belowBp)
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return fold
}

// a fold's threads of the haplotype, each its steps as what they are: a
// reference node's place and length, a hollow node's length, an allele's
const threadsOf = ({ graph }: { graph: Graph }) => {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  return (graph.paths ?? [])
    .filter(path => path.members?.some(member => member.startsWith(HAP)))
    .map(path =>
      path.nodeIds
        .map(id => {
          const node = byId.get(id)!
          return node.stable?.rank === 0
            ? `${node.stable.start}+${node.length}`
            : `allele ${node.length}`
        })
        .join(' '),
    )
}

const eventsOf = ({ events }: { events: ThreadEvent[] }) =>
  events
    .filter(event => event.paths.some(path => path.startsWith(HAP)))
    .map(e => `${e.kind} ${e.form} ${e.refStart}-${e.refEnd}`)

const PIECES = [
  '43998270+1451173',
  '46292325+152145 allele 35021 45585730+706448 allele 29400 45578419+7311',
  '46489282+511025',
]

test('HG01123#1 across the 17q21.31 inversion is three pieces at 21.5 kb, apart across the 167,005 and 176,036 bp of its contig the file holds no step of, with no link across either gap', () => {
  const fold = folded(cutOf())
  expect(threadsOf(fold).toSorted()).toEqual(PIECES)
  expect(fold.graph.nodes.filter(n => n.placeholder)).toEqual([])
  expect(fold.graph.edges.filter(e => e.ownNotInGraph)).toEqual([])
})

test('at 200 kb, where both gaps are under the fold, HG01123#1 is one thread that leaves at 45.45 Mb, runs back from 46.44 Mb and goes on at 46.49 Mb, and the fold keeps the inversion; neither fold claims a deletion beside the gaps', () => {
  const whole = folded(cutOf(), 200_000)
  expect(threadsOf(whole)).toEqual([
    '43998270+1451173 45578419+866051 46489282+511025',
  ])
  expect(eventsOf(whole)).toEqual(['inversion inversion 45578419-46444470'])
  expect(
    eventsOf(folded(cutOf())).filter(event => event.startsWith('deletion')),
  ).toEqual([])
})

test('the records are three tracks with no length-only node at 21.5 kb, and one track at 200 kb that counts both gaps as its unaligned bp', () => {
  const tracks = (belowBp: number) => {
    const input = threadFoldInput(cutOf(), belowBp)
    if (input.reason !== undefined) {
      throw new Error(input.reason)
    }
    expect(input.nodes.filter(node => 'lengthOnly' in node)).toEqual([])
    return input.tracks
      .filter(t => t.name.startsWith(HAP))
      .map(t => [t.start, t.end, t.unalignedBp])
  }
  expect(tracks(BELOW)).toEqual([
    [1_189_904, 2_641_583, undefined],
    [2_808_588, 3_754_770, undefined],
    [3_930_806, 4_449_382, undefined],
  ])
  expect(tracks(200_000)).toEqual([[1_189_904, 4_449_382, 167_005 + 176_036]])
})

test('the fold of the same window read as runs draws the same thread and events at 200 kb, and at 21.5 kb, where the one haplotype is three pieces, leaves the window to the cut', () => {
  const cut = folded(cutOf(), 200_000)
  const runs = foldedRuns(hostedRuns(NAME), 200_000)
  expect(threadsOf(runs)).toEqual(threadsOf(cut))
  expect(eventsOf(runs)).toEqual(eventsOf(cut))
  expect(foldThreadRuns(hostedRuns(NAME), BELOW)).toEqual({
    folded: false,
    reason:
      'the 2 haplotypes here are in 4 pieces, more than 1.5 a haplotype, so the window is cut rather than folded from runs',
  })
})

const departing = (o: Partial<PathEnd> = {}): PathEnd => ({
  kind: 'elsewhere',
  pos: 1000,
  reversed: true,
  ownBp: 500,
  missingBp: 500,
  ...o,
})

test('records are joined only across less than the fold threshold, and a gap of it or more leaves them apart whichever way the walk turns across it', () => {
  const turned = {
    after: departing(),
    before: departing({ pos: 200, reversed: false }),
  }
  const same = {
    after: departing({ reversed: false }),
    before: departing({ pos: 200, reversed: false }),
  }
  for (const ends of [turned, same]) {
    expect(recordJoin(ends, 500, 600)).toBe('hop')
    expect(recordJoin(ends, 500, 500)).toBeUndefined()
    expect(recordJoin(ends, 500, 400)).toBeUndefined()
  }
})

const STRESS = { mode: 'force', engine: 'stress' } as const

// a fold of `tables` under `belowBp` laid out by the stress engine, which
// holds the reference straight, nodes as thick as the haplotypes through
// them, and drawn at a 1200 by 600 px fit: its strokes, and its key's sections
// that hold an entry
async function drawnFold(
  tables: GraphTables,
  reference: string,
  belowBp: number,
) {
  const { graph, layout } = await laidOutGraph(tables, 'cut', {
    layout: STRESS,
    data: { reference },
    transform: [{ type: 'fold', threshold: belowBp }],
  })
  const spec = drawnSpec(graph, {
    layout: STRESS,
    nodes: {
      encoding: {
        strokeWidth: { field: 'depth', scale: { type: 'linear' } },
      },
    },
  })
  const fit = fitTransform(drawingBounds(layout, {}), 1200, 600, false)!
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      layout,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    axis: axisScaleOf(fit.scale, false),
  })
  // each turn arc's chord and how far its course strays off it, in screen px
  const scale = fit.scale
  const bows = batch.edgeCurves
    .filter(stroke => stroke.turnArc)
    .map(({ curves }) => {
      const a = { x: curves[0]!.x0 * scale, y: curves[0]!.y0 * scale }
      const b = { x: curves.at(-1)!.x1 * scale, y: curves.at(-1)!.y1 * scale }
      const chord = Math.hypot(b.x - a.x, b.y - a.y)
      const peak = maxOf(
        curves.flatMap(c =>
          Array.from({ length: 33 }, (_, k) => {
            const p = curvePointAt(c, k / 32)
            return (
              Math.abs(
                (b.x - a.x) * (a.y - p.y * scale) -
                  (a.x - p.x * scale) * (b.y - a.y),
              ) / chord
            )
          }),
        ),
      )
      return { chord, peak }
    })
  const events = foldThreads(
    loadGraph(tables, 'cut', { referencePath: reference }),
    belowBp,
  )
  const keyRows = graphKey(graph, layout, {
    spec,
    marks: drawnMarks([batch]),
  }).flatMap(section => (section.entries.length ? [section.id] : []))
  // its labels as a host lays them out on that 1200 by 600 px pane
  const labels = layoutLabels({
    paneWidth: 1200,
    canvasHeight: 600,
    axisScale: axisScaleOf(fit.scale, false),
    translateX: fit.translateX,
    translateY: fit.translateY,
    contigThickness: 6,
    legendSize: { width: 0, height: 0 },
    drawnRowLabels: [],
    bubbleHalos: [],
    genePins: [],
    labelsNodeSizes: true,
    nodeLengths: labelledNodeLengths(graph),
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    graph,
    drawnInk: batch,
    alleleDeletions: [],
    positionsVersion: 0,
    folded: undefined,
  })
  const bandY = (() => {
    const ys = batch.nodeStrokes.flatMap(stroke => stroke.points.map(p => p.y))
    return ((minOf(ys) + maxOf(ys)) / 2) * fit.scale + fit.translateY
  })()
  return {
    graph,
    batch,
    bows,
    labels,
    bandY,
    keyRows,
    events: events.folded ? events.events : [],
  }
}

test('at 200 kb the links into and out of the run read backwards are turn arcs, and the key has the turn row, the skip row and the thickness row and no hollow row; at 21.5 kb the three pieces draw no turn', async () => {
  const at = (belowBp: number) =>
    drawnFold(hostedTables(NAME).tables, 'GRCh38#0#chr17', belowBp)
  const { graph, batch, keyRows } = await at(200_000)
  expect(graph.nodes.filter(n => n.placeholder)).toEqual([])
  // one stroke per link: the two that turn, and no other
  expect(batch.edgeCurves.filter(stroke => stroke.turnArc)).toHaveLength(2)
  expect(keyRows).toEqual(expect.arrayContaining(['turns', 'node-width']))
  expect(keyRows).not.toContain('not-shown')
  // each link also skips reference at its end of the stretch, and goes on
  // there by a skip's arch, which the key names
  expect(keyRows).toContain('skips')
  const apart = await at(BELOW)
  expect(apart.batch.edgeCurves.filter(stroke => stroke.turnArc)).toEqual([])
  expect(apart.keyRows).not.toContain('turns')
})

type ToyDeparture = Departure

// Tables of reference `ref#0#chr` over `nodes`, 1 kb each unless `lengths`
// says otherwise, laid end to end in their order, and walk records over them,
// each a contig range and steps, a reversed step behind a dash, with the
// departures between them
function toyTables(
  names: readonly string[],
  records: readonly (readonly [
    name: string,
    start: number,
    end: number,
    steps: string,
  ])[],
  departures: readonly ToyDeparture[],
  lengths: Readonly<Record<string, number>> = {},
): GraphTables {
  const at = new Map(names.map((name, i) => [name, i]))
  const bp = names.map(name => lengths[name] ?? 1000)
  const starts = bp.map((_, i) => bp.slice(0, i).reduce((a, b) => a + b, 0))
  const steps = records.map(([, , , route]) => route.split(' '))
  const flat = steps.flat()
  const nodeOf = (step: string) => at.get(step.replace(/^-/, ''))!
  const links = new Map<string, [number, number, number]>()
  for (const route of steps) {
    route.slice(1).forEach((step, k) => {
      const from = route[k]!
      links.set(`${from} ${step}`, [
        nodeOf(from),
        nodeOf(step),
        (from.startsWith('-') ? 1 : 0) | (step.startsWith('-') ? 2 : 0),
      ])
    })
  }
  const offsets = [0]
  for (const route of steps) {
    offsets.push(offsets.at(-1)! + route.length)
  }
  return {
    nodes: {
      names: [...names],
      lengths: Int32Array.from(bp),
      refs: Int32Array.from(names, () => 0),
      starts: Float64Array.from(starts),
      ranks: Int32Array.from(names, () => 0),
      refNames: ['ref#0#chr'],
    },
    links: {
      from: Int32Array.from(links.values(), ([from]) => from),
      to: Int32Array.from(links.values(), ([, to]) => to),
      strands: Uint8Array.from(links.values(), ([, , strands]) => strands),
    },
    walks: {
      names: records.map(([name]) => name),
      starts: Float64Array.from(records, ([, start]) => start),
      ends: Float64Array.from(records, ([, , end]) => end),
      offsets: Int32Array.from(offsets),
      steps: Int32Array.from(flat, nodeOf),
      reversed: Uint8Array.from(flat, step => (step.startsWith('-') ? 1 : 0)),
      refStarts: Float64Array.from(flat, step => starts[nodeOf(step)]!),
    },
    departures: departureTable([...departures]),
    revisited: 0,
  }
}

const departure = (o: Partial<ToyDeparture>): ToyDeparture => ({
  name: 'h1#1#ctg1',
  hapStart: 0,
  ownBp: 300,
  missingBp: 300,
  leavePos: 0,
  leaveReversed: false,
  leavePasses: 1,
  rejoinPos: 0,
  rejoinReversed: false,
  rejoinPasses: 1,
  fromSteps: false,
  ...o,
})

// h1 is two records of contig ctg1, forward to the end of a and forward from
// the start of c, 300 bp of the contig between them that the file holds no
// step of and b skipped, as one departure states it: 1,000 bp of the reference
// replaced by 300 bp the graph leaves out, as HG03139#2's 116 kb at
// chr10:133.41 Mb
const forwardGap = () =>
  toyTables(
    ['a', 'b', 'c'],
    [
      ['ref#0#chr', 0, 3000, 'a b c'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h1#1#ctg1', 1300, 2300, 'c'],
    ],
    [departure({ hapStart: 1000, leavePos: 1000, rejoinPos: 2000 })],
  )

// h1 as forwardGap, but rejoining where it left, at the end of a: 300 bp
// inserted that the graph leaves out, as HG03017#2's 62.8 kb at chr7:13.5 Mb
const pointGap = () =>
  toyTables(
    ['a', 'b', 'c'],
    [
      ['ref#0#chr', 0, 3000, 'a b c'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h1#1#ctg1', 1300, 3300, 'b c'],
    ],
    [departure({ hapStart: 1000, leavePos: 1000, rejoinPos: 1000 })],
  )

// h1 across an inversion of b and c as three records: forward to the end of
// e, reversed from the end of b to the start of c, forward from the start of
// a, 300 bp of the contig the file holds no step of at each turn
const invertedGaps = () =>
  toyTables(
    ['e', 'd', 'c', 'b', 'a'],
    [
      ['ref#0#chr', 0, 5000, 'e d c b a'],
      ['h1#1#ctg1', 0, 1000, 'e'],
      ['h1#1#ctg1', 1300, 3300, '-b -c'],
      ['h1#1#ctg1', 3600, 4600, 'a'],
    ],
    [
      departure({
        hapStart: 1000,
        leavePos: 1000,
        rejoinPos: 4000,
        rejoinReversed: true,
      }),
      departure({
        hapStart: 3300,
        leavePos: 2000,
        leaveReversed: true,
        rejoinPos: 4000,
      }),
    ],
  )

test('the links into and out of the inversion share one flat lane over the stretch read backwards, a level clear of the band however long it is', async () => {
  const { bows, batch, keyRows } = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    200_000,
  )
  expect(bows).toHaveLength(2)
  for (const { chord, peak } of bows) {
    expect(chord).toBeGreaterThan(300)
    expect(peak).toBeCloseTo(TURN_LANE_PX, 5)
  }
  // the link out also skips reference at the stretch's edge: the two share
  // the lane's flat top, which ends where the stretch does, and each keeps
  // its own feet, the link out's a skip's arch away from the lane's end
  const lanes = batch.edgeCurves.filter(stroke => stroke.turnArc)
  // the lane's top is its link's level curve highest up the screen: a link
  // also lies level along the band from its own foot to the lane's side
  const [a, b] = lanes.map(stroke => {
    const top = stroke.curves
      .filter(c => c.y0 === c.y1 && c.cy0 === c.y0 && c.cy1 === c.y0)
      .reduce((high, c) => (c.y0 < high.y0 ? c : high))
    return [top.x0, top.x1].sort((p, q) => p - q)
  })
  expect(a).toEqual(b)
  const feet = lanes.map(stroke =>
    [stroke.curves[0]!.x0, stroke.curves.at(-1)!.x1].sort((p, q) => p - q),
  )
  expect(Math.abs(feet[0]![0]! - feet[1]![0]!)).toBeGreaterThan(10)
  expect(Math.abs(feet[0]![1]! - feet[1]![1]!)).toBeGreaterThan(10)
  // each of the two also skips reference at one end, and goes on there by a
  // skip's arch, which the key names
  expect(lanes.every(stroke => stroke.turnSkip)).toBe(true)
  expect(keyRows).toContain('skips')
})

test('the inversion is named over its lane with how many of the haplotypes shown carry it, and a turn the fold reports no inversion for is not', async () => {
  const { graph, labels, bandY, batch } = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    200_000,
  )
  const named = labels.sizes.filter(l => l.text.startsWith('inversion'))
  // the fixture shows HG01123#1 alone beside GRCh38
  expect(named.map(l => l.text)).toEqual(['inversion, 1 of 1 hap.'])
  expect(named[0]!.y).toBeLessThan(bandY)
  expect(
    graph.edges
      .filter(e => e.inversion)
      .map(e => [e.inversion!.into, e.inversion!.haplotypes, e.inversion!.of]),
  ).toEqual(
    expect.arrayContaining([
      [true, 1, 1],
      [false, 1, 1],
    ]),
  )
  // the same turns, the fold reporting no inversion there: drawn, keyed, and
  // named nowhere
  const unreported = {
    ...graph,
    edges: graph.edges.map(({ inversion: _, ...edge }) => edge),
  }
  expect(
    inversionLabelCandidates({
      turns: turnMidpoints(batch, axisScaleOf(1, false)),
      edges: unreported.edges,
      axis: axisScaleOf(1, false),
      translateX: 0,
      translateY: 0,
      width: 1e9,
      height: 1e9,
    }),
  ).toEqual([])
  expect(inversionLabelText(8, 463)).toBe('inversion, 8 of 463 hap.')
})

test('the key draws an inversion as the picture does: the band, one lane over it and a head on the lane pointing back', () => {
  const motif = keyMotif({ kind: 'turn', ink: 0 })
  expect(motif.blocks.map(b => b.width)).toEqual([motif.width])
  const [lane, head] = motif.strokes
  expect(motif.strokes).toHaveLength(2)
  // nothing under the band, the lane flat between its legs, and the whole
  // within the 14 px a key row gives a motif
  const band = motif.blocks[0]!
  const ys = motif.strokes.flatMap(s => s.points.map(p => p.y))
  expect(maxOf(ys)).toBeLessThanOrEqual(band.y)
  expect(minOf(ys)).toBeGreaterThanOrEqual(-7)
  expect(band.y + band.height).toBeLessThanOrEqual(7)
  expect(lane!.points[1]!.y).toBe(lane!.points[2]!.y)
  // the head's tip is its leftmost point, on the lane
  const tip = head!.points[1]!
  expect(head!.points.every(p => p.x >= tip.x)).toBe(true)
  expect(tip.y).toBe(lane!.points[1]!.y)
})

// A link the same way across b, which the drawing holds no node beside, reads
// as b deleted: the records stay apart, as on 32.0.0, cut or runs
test('a gap the same way across the fold threshold or more of the reference leaves the records apart, since one link across it would read as a deletion of it', async () => {
  const { graph, batch, keyRows, events } = await drawnFold(
    forwardGap(),
    'ref#0#chr',
    200,
  )
  expect(graph.edges.filter(e => e.ownNotInGraph)).toEqual([])
  expect(graph.paths!.filter(p => p.name.startsWith('h1#'))).toHaveLength(2)
  expect(deletionEdges(graph)).toEqual([])
  expect(events.filter(e => e.kind === 'deletion')).toEqual([])
  expect(batch.edgeCurves.filter(stroke => stroke.turnArc)).toEqual([])
  expect(keyRows).not.toContain('skips')
  expect(
    recordJoin(
      {
        after: departing({ pos: 2000, reversed: false, missingBp: 300 }),
        before: departing({ pos: 1000, reversed: false, missingBp: 300 }),
      },
      300,
      200,
    ),
  ).toBeUndefined()
})

// A link the same way across a gap that rejoins where it left would lie along
// the reference, an unbroken thread where the haplotype holds sequence the
// graph leaves out, as HG03017#2's 62.8 kb at chr7:13,506,579: the records
// stay apart, as on 32.0.0, cut or runs
test('a gap the same way that rejoins where it left leaves the records apart, since one link across it would read as the reference', async () => {
  const { graph, batch, keyRows, events } = await drawnFold(
    pointGap(),
    'ref#0#chr',
    200,
  )
  expect(graph.edges.filter(e => e.ownNotInGraph)).toEqual([])
  expect(graph.paths!.filter(p => p.name.startsWith('h1#'))).toHaveLength(2)
  expect(deletionEdges(graph)).toEqual([])
  expect(events.filter(e => e.kind === 'deletion')).toEqual([])
  expect(batch.edgeCurves.filter(stroke => stroke.turnArc)).toEqual([])
  expect(keyRows).not.toContain('turns')
  expect(keyRows).not.toContain('skips')
  expect(
    recordJoin(
      {
        after: departing({ reversed: false, missingBp: 300 }),
        before: departing({ reversed: false, missingBp: 300 }),
      },
      300,
      200,
    ),
  ).toBeUndefined()
})

// h1 is two records of contig ctg1: forward to the end of a, and from the end
// of c, 100 bp, back to its start and on forward over d, 300 bp of the contig
// between them that the file holds no step of, as one departure states it
const backwardsAfterGap = () =>
  toyTables(
    ['a', 'b', 'c', 'd'],
    [
      ['ref#0#chr', 0, 3100, 'a b c d'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h1#1#ctg1', 1300, 2400, '-c d'],
      ['h2#1#ctg1', 0, 3100, 'a b c d'],
    ],
    [
      departure({
        hapStart: 1000,
        leavePos: 1000,
        rejoinPos: 2100,
        rejoinReversed: true,
      }),
    ],
    { c: 100 },
  )

const all = ['h1#1', 'h2#1', 'ref']

test.each([50, 200])(
  'a haplotype whose records a gap of the threshold or more parts is two pieces, among the walkers of each reference node it reads, also of the one it reads back over after the gap, under %i bp',
  belowBp => {
    const fold = foldThreads(
      loadGraph(backwardsAfterGap(), 'cut', { referencePath: 'ref#0#chr' }),
      belowBp,
    )
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    expect(
      fold.graph.nodes.map(node => [
        node.name,
        node.stable?.start,
        node.length,
        node.walkedBy?.toSorted(),
      ]),
    ).toEqual([
      ['a', 0, 1000, all],
      ['b', 1000, 1000, ['h2#1', 'ref']],
      ['c', 2000, 100, all],
      ['d', 2100, 1000, all],
    ])
    const nameOf = new Map(fold.graph.nodes.map(n => [n.id, n.name]))
    expect(
      fold.graph
        .paths!.filter(path => path.name.startsWith('h1#'))
        .map(path => path.nodeIds.map(id => nameOf.get(id)).join(' '))
        .toSorted(),
    ).toEqual(['a', 'c d'])
  },
)

// h1 as HG02583#1 at chr22:23.97 Mb: two records of contig ctg1, forward to
// the end of a, then from the end of c, 2,159 bp, back to its start and on
// forward over d, with 15,804 bp of the contig between them that the file
// holds no step of, as one departure states it
const turnedGap = () =>
  toyTables(
    ['a', 'b', 'c', 'd'],
    [
      ['ref#0#chr', 0, 9159, 'a b c d'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h1#1#ctg1', 16_804, 23_963, '-c d'],
      ['h2#1#ctg1', 0, 9159, 'a b c d'],
    ],
    [
      departure({
        hapStart: 1000,
        ownBp: 15_804,
        missingBp: 15_804,
        leavePos: 1000,
        rejoinPos: 4159,
        rejoinReversed: true,
      }),
    ],
    { c: 2159, d: 5000 },
  )

test('two records a gap of 1 kb or more parts, the walk turning strand across it, stay two pieces under a 1 kb fold, cut or runs, with no length-only node and no link across the gap; the run read backwards inside the second is drawn', () => {
  const tables = turnedGap()
  const cut = loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' })
  const input = threadFoldInput(cut, 1000)
  if (input.reason !== undefined) {
    throw new Error(input.reason)
  }
  expect(input.nodes.filter(node => 'lengthOnly' in node)).toEqual([])
  expect(
    input.tracks
      .filter(t => t.name.startsWith('h1#'))
      .map(t => t.sequence.join(' ')),
  ).toEqual(['a', '-c d'])
  for (const fold of [
    foldThreads(cut, 1000),
    foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 1000),
  ]) {
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    const nameOf = new Map(fold.graph.nodes.map(n => [n.id, n.name]))
    const link = (e: GraphEdge) =>
      `${nameOf.get(e.from)}${e.fromStrand} ${nameOf.get(e.to)}${e.toStrand}`
    expect(
      fold.graph
        .paths!.filter(path => path.name.startsWith('h1#'))
        .map(path => path.nodeIds.map(id => nameOf.get(id)).join(' '))
        .toSorted(),
    ).toEqual(['a', 'c d'])
    expect(fold.graph.edges.filter(e => e.ownNotInGraph)).toEqual([])
    expect(fold.graph.edges.map(link)).toEqual([
      'a+ b+',
      'b+ c+',
      'c+ d+',
      'c- d+',
    ])
    expect(fold.events.map(e => `${e.kind} ${e.refStart}-${e.refEnd}`)).toEqual(
      ['inversion 2000-4159'],
    )
  }
})

test('an inversion read as three records across gaps of the threshold or more draws as three pieces, with no link across either gap', async () => {
  const { graph, batch } = await drawnFold(invertedGaps(), 'ref#0#chr', 200)
  expect(graph.paths!.filter(p => p.name.startsWith('h1#'))).toHaveLength(3)
  expect(graph.edges.filter(e => e.ownNotInGraph)).toEqual([])
  expect(batch.edgeCurves.filter(stroke => stroke.turnArc)).toEqual([])
})

// h1 reads b to d backwards and h2 c to e, two inversions that overlap, so
// each one's turns land inside the other's stretch; c and d fold to one node
const overlappingInversions = () =>
  toyTables(
    ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    [
      ['ref#0#chr', 0, 7000, 'a b c d e f g'],
      ['h1#1#ctg1', 0, 7000, 'a -d -c -b e f g'],
      ['h2#1#ctg1', 0, 7000, 'a b -e -d -c f g'],
    ],
    [],
  )

test("of two inversions that overlap, each one's turns are its own, one into it and one out, counted for the one haplotype that walks them, and none takes the other's name", async () => {
  const { graph } = await drawnFold(overlappingInversions(), 'ref#0#chr', 200)
  const startOf = new Map(graph.nodes.map(n => [n.id, n.stable?.start]))
  const turns = new Map<number, string[]>()
  for (const e of graph.edges) {
    if (e.inversion) {
      const { event, into, haplotypes, bp } = e.inversion
      const ends = [startOf.get(e.from), startOf.get(e.to)]
        .toSorted((a, b) => (a ?? 0) - (b ?? 0))
        .join('-')
      turns.set(event, [
        ...(turns.get(event) ?? []),
        `${into ? 'into' : 'out'} ${ends} ${haplotypes} hap. ${bp} bp`,
      ])
    }
  }
  expect([...turns.values()].map(t => t.toSorted())).toEqual([
    ['into 0-2000 1 hap. 3000 bp', 'out 1000-4000 1 hap. 3000 bp'],
    ['into 1000-4000 1 hap. 3000 bp', 'out 2000-5000 1 hap. 3000 bp'],
  ])
})
