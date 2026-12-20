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
import { edgeHoverText } from './hoverText'
import { layoutLabels } from './labelLayout'
import { drawingBounds, fitTransform, loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { keyMotif } from './renderer/keyMotifs'
import { drawnSpec } from './renderer/specFixtures.fixture'
import {
  departsAcross,
  foldThreads,
  recordJoin,
  threadFoldInput,
} from './threadFold'
import { foldThreadRuns } from './threadFoldRuns'
import { turnRise } from './util/edgeCurves'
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
// step of. Its chains of reference nodes that no walk, departure or link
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

test('HG01123#1 across the 17q21.31 inversion is one thread that leaves at 45.45 Mb, runs back from 46.44 Mb and goes on at 46.49 Mb, the gaps of its contig the graph leaves out drawn as no node, each held by the link across it', () => {
  const fold = folded(cutOf())
  expect(threadsOf(fold)).toEqual([
    '43998270+1451173 46292325+152145 allele 35021 45585730+706448 allele 29400 45578419+7311 46489282+511025',
  ])
  expect(fold.graph.nodes.filter(n => n.placeholder)).toEqual([])
  const byId = new Map(fold.graph.nodes.map(n => [n.id, n]))
  const across = fold.graph.edges
    .filter(e => e.ownNotInGraph)
    .map(e => [
      byId.get(e.from)?.stable?.start,
      e.fromStrand,
      byId.get(e.to)?.stable?.start,
      e.toStrand,
      e.ownNotInGraph,
    ])
  // each spelled as the walk steps it, so its head follows the walk
  expect(across).toEqual([
    [
      43_998_270,
      '+',
      46_292_325,
      '-',
      [{ haplotype: 'HG01123#1', bp: 167_005 }],
    ],
    [
      45_578_419,
      '-',
      46_489_282,
      '+',
      [{ haplotype: 'HG01123#1', bp: 176_036 }],
    ],
  ])
  const hover = (e: GraphEdge) => edgeHoverText(e, undefined).notInGraph
  expect(fold.graph.edges.filter(e => e.ownNotInGraph).map(hover)).toEqual([
    ['HG01123#1: 167 kb of its sequence here is not in the graph'],
    ['HG01123#1: 176 kb of its sequence here is not in the graph'],
  ])
})

test('the fold keeps the inversion and claims no deletion beside it, where the walk crosses sequence the file holds no step of', () => {
  const events = eventsOf(folded(cutOf()))
  expect(events).toContain('inversion inversion 45578419-46444470')
  expect(events.filter(event => event.startsWith('deletion'))).toEqual([])
})

test('the joined track holds every bp of the contig from its first record to its last, the gaps as length-only nodes', () => {
  const input = threadFoldInput(cutOf(), BELOW)
  if (input.reason !== undefined) {
    throw new Error(input.reason)
  }
  const nodes = new Map(input.nodes.map(node => [node.name, node]))
  const [track] = input.tracks.filter(t => t.name.startsWith(HAP))
  const bp = track!.sequence.reduce(
    (sum, step) => sum + nodes.get(step.replace(/^-/, ''))!.sequenceLength,
    0,
  )
  expect([track!.start, track!.end, bp]).toEqual([
    1_189_904,
    4_449_382,
    4_449_382 - 1_189_904,
  ])
  expect(
    input.nodes.filter(node => 'lengthOnly' in node && node.lengthOnly),
  ).toEqual([
    {
      name: `${HAP}:2641584-2808588`,
      sequenceLength: 167_005,
      lengthOnly: true,
    },
    {
      name: `${HAP}:3754771-3930806`,
      sequenceLength: 176_036,
      lengthOnly: true,
    },
  ])
})

test('the fold of the same window read as runs draws the same thread and events', () => {
  const cut = folded(cutOf())
  const runs = foldedRuns(hostedRuns(NAME))
  expect(threadsOf(runs)).toEqual(threadsOf(cut))
  expect(eventsOf(runs)).toEqual(eventsOf(cut))
})

// the fixture with the departure out of `from` stating `by` bp more of the
// contig than the file lacks
function missingOff(from: number, by: number) {
  const { tables } = hostedTables(NAME)
  const departures = tables.departures
  const k = departures.missingBp.findIndex(
    (bp, i) =>
      departures.names[i] === HAP && departures.leavePos[i] === from && bp > 0,
  )
  const missingBp = departures.missingBp.slice()
  missingBp[k] = missingBp[k]! + by
  return { ...tables, departures: { ...departures, missingBp } }
}

function runsMissingOff(after: number, by: number) {
  const runs = hostedRuns(NAME)
  const { walks } = runs
  const p = walks.names.findIndex(
    (name, i) => name === HAP && walks.after.missingBp[i]! > 0 && i === after,
  )
  const before = walks.before.missingBp.slice()
  before[p + 1]! += by
  return {
    ...runs,
    walks: { ...walks, before: { ...walks.before, missingBp: before } },
  }
}

test('a gap 1 bp off what its departure says the file lacks leaves the records apart, cut or runs', () => {
  for (const by of [1, -1]) {
    const apart = [
      '43998270+1451173',
      '46292325+152145 allele 35021 45585730+706448 allele 29400 45578419+7311 46489282+511025',
    ]
    expect(threadsOf(folded(cutOf(missingOff(45_449_443, by)))).sort()).toEqual(
      apart,
    )
    expect(threadsOf(foldedRuns(runsMissingOff(1, by))).sort()).toEqual(apart)
  }
})

const departing = (o: Partial<PathEnd> = {}): PathEnd => ({
  kind: 'elsewhere',
  pos: 1000,
  reversed: true,
  ownBp: 500,
  missingBp: 500,
  ...o,
})

test("a gap is joined only where each end states the other record's step on the reference, its place and its strand", () => {
  const last = { pos: 200, against: false }
  const first = { pos: 1000, against: true }
  const before = departing({ pos: 200, reversed: false })
  expect(departsAcross(departing(), before, last, first, 500)).toBe(true)
  expect(
    departsAcross(departing({ pos: 1001 }), before, last, first, 500),
  ).toBe(false)
  expect(
    departsAcross(departing({ reversed: false }), before, last, first, 500),
  ).toBe(false)
  expect(
    departsAcross(departing(), { ...before, pos: 199 }, last, first, 500),
  ).toBe(false)
  expect(
    departsAcross(departing(), { ...before, reversed: true }, last, first, 500),
  ).toBe(false)
  expect(
    departsAcross(departing(), { ...before, missingBp: 499 }, last, first, 500),
  ).toBe(false)
  expect(
    departsAcross(departing({ missingBp: 499 }), before, last, first, 500),
  ).toBe(false)
  expect(
    departsAcross(departing({ kind: 'beyond' }), before, last, first, 500),
  ).toBe(false)
})

test('a gap is joined only with nothing off the reference at the facing ends, and is otherwise a hop under the fold or nothing', () => {
  const ends = {
    after: departing(),
    before: departing({ pos: 200, reversed: false }),
    last: { pos: 200, against: false },
    first: { pos: 1000, against: true },
  }
  expect(recordJoin(ends, 500, 500, 400)).toBe('gap')
  expect(recordJoin(ends, 500, 520, 400)).toBeUndefined()
  expect(recordJoin(ends, 500, 500, 600)).toBe('hop')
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

test('the links into and out of the run read backwards are turn arcs, and the key has the turn row and the thickness row and no hollow row, at 21.5 kb as at 200 kb where the gaps are under the fold', async () => {
  for (const belowBp of [BELOW, 200_000]) {
    const { graph, batch, keyRows } = await drawnFold(
      hostedTables(NAME).tables,
      'GRCh38#0#chr17',
      belowBp,
    )
    expect(graph.nodes.filter(n => n.placeholder)).toEqual([])
    // one stroke per link: the two that turn, and no other
    expect(batch.edgeCurves.filter(stroke => stroke.turnArc)).toHaveLength(2)
    expect(keyRows).toEqual(expect.arrayContaining(['turns', 'node-width']))
    expect(keyRows).not.toContain('not-shown')
    expect(keyRows).not.toContain('skips')
  }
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

// h1 across an inversion of b and c, its nodes named against their order so
// that loadGraph spells each link that turns the other way round from the
// walk: forward to the end of e, reversed from the end of b to the start of c,
// forward from the start of a, 300 bp of the contig the file holds no step of
// at each turn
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

test('the turn arcs round the inversion bow out by their chord, a third of it up to 80 px, so the pair reads as an eye round the stretch; a short turn keeps the low arch', async () => {
  const { bows } = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    BELOW,
  )
  expect(bows).toHaveLength(2)
  for (const { chord, peak } of bows) {
    expect(chord).toBeGreaterThan(300)
    expect(peak).toBeGreaterThanOrEqual(Math.min(chord / 4, 79))
  }
  // a third of the chord, up to 80 px, and never lower than the low arch a
  // turn kept before: a node's half width, clear of the band by a level
  expect([34, 45, 150, 300].map(turnRise)).toEqual([12, 15, 50, 80])
})

test('the eye round the inversion is named on its arch over the band with how many of the haplotypes shown carry it, and a turn the fold reports no inversion for is not', async () => {
  const { graph, labels, bandY, batch } = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    BELOW,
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

test('the key draws a turn as the eye the picture does: the band, an arch over it and one under', () => {
  const motif = keyMotif({ kind: 'turn', ink: 0 })
  expect(motif.blocks.map(b => b.width)).toEqual([motif.width])
  const sides = motif.strokes.map(s =>
    Math.sign(s.points.reduce((sum, p) => sum + p.y, 0)),
  )
  expect(sides.sort((a, b) => a - b)).toEqual([-1, 1])
  expect(motif.width).toBeGreaterThanOrEqual(30)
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
        after: departing({
          pos: 2000,
          reversed: false,
          ownBp: 300,
          missingBp: 300,
        }),
        before: departing({
          pos: 1000,
          reversed: false,
          ownBp: 300,
          missingBp: 300,
        }),
        last: { pos: 1000, against: false },
        first: { pos: 2000, against: false },
      },
      300,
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
        after: departing({
          pos: 1000,
          reversed: false,
          ownBp: 300,
          missingBp: 300,
        }),
        before: departing({
          pos: 1000,
          reversed: false,
          ownBp: 300,
          missingBp: 300,
        }),
        last: { pos: 1000, against: false },
        first: { pos: 1000, against: false },
      },
      300,
      300,
      200,
    ),
  ).toBeUndefined()
})

// h1 is two records of contig ctg1: forward to the end of a, and from the end
// of c, 100 bp, back to its start and on forward over d, 300 bp of the contig
// between them that the file holds no step of, as one departure states it.
// So HG02583#1 was at chr22:23.97 Mb, where its two records were joined and
// the node it reads back over said "463 haplotypes" with 464 walking it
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

test.each([
  [
    50,
    [
      ['a', 0, 1000, all],
      ['b', 1000, 1000, ['h2#1', 'ref']],
      ['c', 2000, 100, all],
      ['d', 2100, 1000, all],
    ],
    ['a', 'c', 'd'],
  ],
  [
    200,
    [
      ['a', 0, 1000, all],
      ['b~c', 1000, 1100, all],
      ['d', 2100, 1000, all],
    ],
    ['a', 'd'],
  ],
])(
  'a haplotype whose records are joined across a gap is among the walkers of each reference node it reads, also of the one it reads back over after the gap, under %i bp',
  (belowBp, walked, stops) => {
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
    ).toEqual(walked)
    // h1 is one thread, and under 200 bp its run back over c is dropped, so
    // it has no stop on b~c
    const nameOf = new Map(fold.graph.nodes.map(n => [n.id, n.name]))
    expect(
      fold.graph
        .paths!.filter(path => path.name.startsWith('h1#'))
        .map(path => path.nodeIds.map(id => nameOf.get(id))),
    ).toEqual([stops])
  },
)

test('a link across a gap is spelled the way the walk steps it, so its head follows the walk, where loadGraph would spell it the other way', async () => {
  const { graph, batch } = await drawnFold(invertedGaps(), 'ref#0#chr', 200)
  const startOf = new Map(graph.nodes.map(n => [n.id, n.stable?.start]))
  expect(
    graph.edges
      .filter(e => e.ownNotInGraph)
      .map(e => [
        startOf.get(e.from),
        e.fromStrand,
        startOf.get(e.to),
        e.toStrand,
      ]),
  ).toEqual([
    [0, '+', 2000, '-'],
    [2000, '-', 4000, '+'],
  ])
  expect(batch.edgeCurves.filter(stroke => stroke.turnArc)).toHaveLength(2)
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
