import { hostedRuns, hostedTables } from '../test_data/hosted/hostedTables'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { turnMidpoints } from './drawnInk'
import { laidOutGraph } from './figureData'
import { departureTable } from './gfa/departures'
import { GRAPH_DEFAULTS } from './grammar/defaults'
import { drawnMarks, graphKey } from './graphKey'
import {
  inversionLabelCandidates,
  inversionLabelText,
  labelledNodeLengths,
  labelledNodeShares,
} from './graphLabels'
import {
  notInFileText,
  placeholderHoverText,
  placeholderWalk,
} from './hoverText'
import { layoutLabels } from './labelLayout'
import { drawnHollowTurns, hollowTurns } from './layout/hollowTurns'
import { passesUncounted } from './nodeWidths'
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
import { walkLift } from './walkHighlight'
import { walkKey } from './walkKey'

import type { Departure } from './gfa/departures'
import type { GraphTables } from './gfa/graphTables'
import type { PathEnd, WalkRunsTables } from './gfa/walkRuns'
import type { GraphSpec } from './grammar/spec'
import type { ThreadEvent } from './threadFold'
import type { Graph } from './types'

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
const threadsOf = ({ graph }: { graph: Graph }, haplotype = HAP) => {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  return (graph.paths ?? [])
    .filter(path => path.members?.some(member => member.startsWith(haplotype)))
    .map(path =>
      path.nodeIds
        .map(id => {
          const node = byId.get(id)!
          return node.notInFile
            ? `${node.placeholder ? 'hollow' : 'solid'} ${node.length}`
            : node.stable?.rank === 0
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

test('HG01123#1 across the 17q21.31 inversion is one thread through two hollow nodes of the contig the file holds no step of, and turns', () => {
  const fold = folded(cutOf())
  expect(threadsOf(fold)).toEqual([
    '43998270+1451173 hollow 167005 46292325+152145 allele 35021 45585730+706448 allele 29400 45578419+7311 hollow 176036 46489282+511025',
  ])
  const hollow = fold.graph.nodes.filter(node => node.notInFile)
  expect(
    hollow.map(node => [node.length, node.placeholder, node.walkedBy]),
  ).toEqual([
    [167_005, true, ['HG01123#1']],
    [176_036, true, ['HG01123#1']],
  ])
  // into the first hollow node forward, out of it against the reference
  const [first] = hollow
  expect(
    fold.graph.edges
      .filter(edge => edge.from === first!.id || edge.to === first!.id)
      .map(edge => `${edge.fromStrand}${edge.toStrand}`)
      .sort(),
  ).toEqual(['++', '+-'])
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
// contig than it has, or than the file lacks
function departureOff(from: number, field: 'ownBp' | 'missingBp', by: number) {
  const { tables } = hostedTables(NAME)
  const departures = tables.departures
  const k = departures.missingBp.findIndex(
    (bp, i) =>
      departures.names[i] === HAP && departures.leavePos[i] === from && bp > 0,
  )
  const changed = departures[field].slice()
  changed[k] = changed[k]! + by
  return { ...tables, departures: { ...departures, [field]: changed } }
}

// the runs with fragment `after`'s next stating `by` bp more of the contig
// than it has, or than the file lacks, than `after` states
function runsOff(after: number, field: 'ownBp' | 'missingBp', by: number) {
  const runs = hostedRuns(NAME)
  const { walks } = runs
  const p = walks.names.findIndex(
    (name, i) => name === HAP && walks.after.missingBp[i]! > 0 && i === after,
  )
  const before = walks.before[field].slice()
  before[p + 1]! += by
  return {
    ...runs,
    walks: { ...walks, before: { ...walks.before, [field]: before } },
  }
}

const APART = [
  '43998270+1451173',
  '46292325+152145 allele 35021 45585730+706448 allele 29400 45578419+7311 hollow 176036 46489282+511025',
]

test("a gap whose departure's own bp are 1 bp off the contig between the records, or whose two ends state its bp differently, leaves the records apart, cut or runs", () => {
  for (const by of [1, -1]) {
    expect(
      threadsOf(folded(cutOf(departureOff(45_449_443, 'ownBp', by)))).sort(),
    ).toEqual(APART)
    for (const field of ['ownBp', 'missingBp'] as const) {
      expect(threadsOf(foldedRuns(runsOff(1, field, by))).sort()).toEqual(APART)
    }
  }
})

test("a departure stating more bp missing than its own leaves the records apart; one stating less joins them through a node, hollow where the file holds less of it than the fold's threshold", () => {
  expect(
    threadsOf(folded(cutOf(departureOff(45_449_443, 'missingBp', 1)))).sort(),
  ).toEqual(APART)
  const joined = folded(cutOf(departureOff(45_449_443, 'missingBp', -1)))
  expect(threadsOf(joined)).toEqual([
    '43998270+1451173 hollow 167005 46292325+152145 allele 35021 45585730+706448 allele 29400 45578419+7311 hollow 176036 46489282+511025',
  ])
  expect(
    joined.graph.nodes.filter(n => n.notInFile).map(n => n.notInFile),
  ).toEqual([
    [{ haplotype: 'HG01123#1', bp: 167_005, missingBp: 167_004 }],
    [{ haplotype: 'HG01123#1', bp: 176_036, missingBp: 176_036 }],
  ])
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
    departsAcross(departing({ kind: 'beyond' }), before, last, first, 500),
  ).toBe(false)
  // the same own bp at both ends, and those the records hold between them
  expect(
    departsAcross(departing(), { ...before, ownBp: 501 }, last, first, 500),
  ).toBe(false)
  expect(departsAcross(departing(), before, last, first, 501)).toBe(false)
  // part of it in the graph, as both ends state
  expect(
    departsAcross(
      departing({ missingBp: 200 }),
      { ...before, missingBp: 200 },
      last,
      first,
      500,
    ),
  ).toBe(true)
  // an end on a node the reference passes more than once is placed by the
  // writer, so it states no departure to join across
  expect(
    departsAcross(
      departing({ placementChoice: true }),
      before,
      last,
      first,
      500,
    ),
  ).toBe(false)
  expect(
    departsAcross(
      departing(),
      { ...before, placementChoice: true },
      last,
      first,
      500,
    ),
  ).toBe(false)
})

test('a gap of any size is joined where the departure both ends state holds what the records hold off the reference at their facing ends and the contig between, and is otherwise a hop under the fold or nothing', () => {
  const ends = {
    after: departing(),
    before: departing({ pos: 200, reversed: false }),
    last: { pos: 200, against: false },
    first: { pos: 1000, against: true },
  }
  expect(recordJoin(ends, 500, 500, 400)).toBe('gap')
  // 200 bp of it stepped off the reference at the facing ends
  expect(recordJoin(ends, 300, 500, 400)).toBe('gap')
  // a gap under the fold's threshold, the departure's own bp over it
  expect(recordJoin(ends, 300, 500, 450)).toBe('gap')
  expect(recordJoin(ends, 500, 520, 400)).toBeUndefined()
  expect(recordJoin(ends, 0, 500, 400)).toBeUndefined()
  expect(recordJoin(ends, 500, 500, 600)).toBe('hop')
  // own bp under the fold, all of them in the graph: left out as any
  // difference under it is
  const inGraph = {
    ...ends,
    after: departing({ missingBp: 0 }),
    before: departing({ pos: 200, reversed: false, missingBp: 0 }),
  }
  expect(recordJoin(inGraph, 500, 500, 600)).toBe('hop')
  expect(recordJoin(inGraph, 500, 500, 400)).toBe('gap')
})

test('a hollow node of the contig the file holds no step of hovers as not in the file, and is no walk a Load could read', () => {
  const node = folded(cutOf()).graph.nodes.find(n => n.notInFile)!
  expect(placeholderHoverText(node)).toBe(
    'HG01123#1: 167 kb here, left out of graph',
  )
  expect(placeholderWalk(node)).toBeUndefined()
})

test('a node holding more than three stretches the file lacks some of hovers with three and how many more, and one the file holds all of says nothing of it', () => {
  const node = folded(cutOf()).graph.nodes.find(n => n.notInFile)!
  const stretch = (haplotype: string, missingBp: number) => ({
    haplotype,
    bp: 2000,
    missingBp,
  })
  expect(
    notInFileText({
      ...node,
      notInFile: [
        stretch('a#1', 2000),
        stretch('b#1', 500),
        stretch('c#1', 0),
        stretch('d#1', 2000),
        stretch('e#1', 2000),
        stretch('f#1', 2000),
      ],
    }),
  ).toBe(
    'a#1: 2.0 kb here, left out of graph; b#1: 2,000 bp here, 500 bp of it left out of graph; d#1: 2.0 kb here, left out of graph; 2 more haplotypes',
  )
  expect(notInFileText({ ...node, notInFile: [stretch('c#1', 0)] })).toBe(
    undefined,
  )
})

test('beside a hollow node of the contig the file holds no step of, shares are stated and passes are counted, as its walks are loaded', () => {
  const fold = folded(cutOf())
  expect(
    labelledNodeShares(fold.graph, { shares: { show: true } }).texts.size,
  ).toBeGreaterThan(0)
  expect(passesUncounted(fold.graph)).toBe(false)
})

test("a lifted thread's key counts its hollow nodes as not in the file, and nothing as not read yet", () => {
  const { graph } = folded(cutOf())
  const path = graph.paths?.find(p => p.members?.some(m => m.startsWith(HAP)))
  const walk = walkLift(
    graph,
    drawnSpec(graph, {
      walks: [{ name: path!.name, encoding: { color: { field: 'progress' } } }],
    }),
  )?.walks[0]
  expect(walk && [walk.unloadedBp, walk.notInFileBp]).toEqual([
    0,
    167_005 + 176_036,
  ])
  const { gaps } = walkKey(walk!)
  expect(gaps).toContain('343 kb left out of graph')
  expect(gaps).not.toContain('not read')
})

const STRESS = { mode: 'force', engine: 'stress' } as const

// a fold of `tables` under `belowBp` laid out by the stress engine, which
// holds the reference straight, and drawn at a 1200 by 600 px fit, its nodes
// encoded as `nodes` states and otherwise plain: its links drawn as turns,
// where each hollow node lies against the band, and its key
async function drawnFold(
  tables: GraphTables,
  reference: string,
  belowBp: number,
  nodes: GraphSpec['nodes'] = {},
) {
  const { graph, layout } = await laidOutGraph(tables, 'cut', {
    layout: STRESS,
    data: { reference },
    transform: [{ type: 'fold', threshold: belowBp }],
  })
  const spec = drawnSpec(graph, { layout: STRESS, nodes })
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
  const key = graphKey(graph, layout, {
    spec,
    marks: drawnMarks([batch]),
  })
  const keyRows = key.flatMap(section =>
    section.entries.map(entry => entry.key),
  )
  // the key's sections that hold a row
  const keySections = key.flatMap(section =>
    section.entries.length > 0 ? [section.id] : [],
  )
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
  // where each hollow node lies against the band: the mean y of its points
  // less the mean y of the reference's, up the screen below 0
  const layoutBandY = mean(
    graph.nodes
      .filter(n => n.stable?.rank === 0)
      .flatMap(n => layout.nodePositions[n.id] ?? [])
      .map(p => p.y),
  )
  const sideOf = (id: string) =>
    Math.sign(
      mean((layout.nodePositions[id] ?? []).map(p => p.y)) - layoutBandY,
    )
  return {
    graph,
    batch,
    bows,
    labels,
    bandY,
    keyRows,
    keySections,
    sideOf,
    events: events.folded ? events.events : [],
  }
}

const mean = (values: readonly number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length

test('a walk turning strand through hollow nodes draws them as the keyed turn: into the run read backwards over the band, out of it under, both links of each a turn, at 21.5 kb as at 200 kb where it turns with nothing between', async () => {
  const { graph, batch, keyRows, sideOf } = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    BELOW,
  )
  const turns = hollowTurns(graph)
  const lengthOf = (id: string) => graph.nodes.find(n => n.id === id)!.length
  expect(
    turns.map(t => [
      lengthOf(t.node),
      t.over ? 'over' : 'under',
      sideOf(t.node),
    ]),
  ).toEqual([
    [167_005, 'over', -1],
    [176_036, 'under', 1],
  ])
  const turnArcs = batch.edgeCurves.filter(stroke => stroke.turnArc)
  // one stroke per link: the two links of each hollow node, and no other
  expect(turnArcs).toHaveLength(2 * turns.length)
  expect(keyRows).toContain('turn')
  // the same walk at 200 kb, joined across the gaps under the fold, turns on
  // two links of the reference, keyed the same
  const wide = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    200_000,
  )
  expect(hollowTurns(wide.graph)).toEqual([])
  expect(wide.batch.edgeCurves.filter(stroke => stroke.turnArc)).toHaveLength(2)
  expect(wide.keyRows).toContain('turn')
})

type ToyDeparture = Departure

// Tables of reference `ref#0#chr` over `nodes`, 1 kb each laid end to end in
// their order, and walk records over them, each a contig range and steps, a
// reversed step behind a dash, with the departures between them
function toyTables(
  names: readonly string[],
  records: readonly (readonly [
    name: string,
    start: number,
    end: number,
    steps: string,
  ])[],
  departures: readonly ToyDeparture[],
): GraphTables {
  const at = new Map(names.map((name, i) => [name, i]))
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
      lengths: Int32Array.from(names, () => 1000),
      refs: Int32Array.from(names, () => 0),
      starts: Float64Array.from(names, (_, i) => 1000 * i),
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
      refStarts: Float64Array.from(flat, step => 1000 * nodeOf(step)),
    },
    departures: departureTable([...departures]),
    revisited: 0,
  }
}

// h1 is two records of contig ctg1, a forward to the end of a and c d forward
// from c's start, 300 bp of the contig between them that the file holds no
// step of, as one departure states it
function forwardGap(): GraphTables {
  const names = ['a', 'c', 'd']
  return {
    nodes: {
      names,
      lengths: Int32Array.of(1000, 1000, 1000),
      refs: Int32Array.of(0, 0, 0),
      starts: Float64Array.of(0, 1000, 2000),
      ranks: Int32Array.of(0, 0, 0),
      refNames: ['ref#0#chr'],
    },
    links: {
      from: Int32Array.of(0, 1),
      to: Int32Array.of(1, 2),
      strands: Uint8Array.of(0, 0),
    },
    walks: {
      names: ['ref#0#chr', 'h1#1#ctg1', 'h1#1#ctg1'],
      starts: Float64Array.of(0, 0, 1300),
      ends: Float64Array.of(3000, 1000, 3300),
      offsets: Int32Array.of(0, 3, 4, 6),
      steps: Int32Array.of(0, 1, 2, 0, 1, 2),
      reversed: new Uint8Array(6),
      refStarts: Float64Array.of(0, 1000, 2000, 0, 1000, 2000),
    },
    departures: departureTable([
      {
        name: 'h1#1#ctg1',
        hapStart: 1000,
        ownBp: 300,
        missingBp: 300,
        leavePos: 1000,
        leaveReversed: false,
        leavePasses: 1,
        rejoinPos: 1000,
        rejoinReversed: false,
        rejoinPasses: 1,
        fromSteps: false,
      },
    ]),
    revisited: 0,
  }
}

test('a hollow node on the other side of the band from its turn draws no turn', async () => {
  const { graph, layout } = await laidOutGraph(
    hostedTables(NAME).tables,
    'cut',
    {
      layout: STRESS,
      data: { reference: 'GRCh38#0#chr17' },
      transform: [{ type: 'fold', threshold: BELOW }],
    },
  )
  const positions = layout.nodePositions
  expect(drawnHollowTurns(graph, positions)).toHaveLength(2)
  const [into] = hollowTurns(graph)
  const bandY = mean(
    graph.nodes
      .filter(n => n.stable?.rank === 0)
      .flatMap(n => positions[n.id] ?? [])
      .map(p => p.y),
  )
  const flipped = {
    ...positions,
    [into!.node]: positions[into!.node]!.map(p => ({
      ...p,
      y: 2 * bandY - p.y,
    })),
  }
  expect(drawnHollowTurns(graph, flipped).map(t => t.node)).not.toContain(
    into!.node,
  )
})

test('the turn arcs round the inversion bow out by their chord, a third of it up to 80 px, so the pair reads as an eye round the stretch, where the walk turns on two links of the reference with nothing between; a short turn keeps the low arch', async () => {
  // at 200 kb the gaps fold under the threshold and the walk turns on two
  // links of the reference; at 21.5 kb it turns through its hollow nodes,
  // which lie over and under the band themselves
  const { bows } = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    200_000,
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

test('a gap joined forward to forward is a hollow node and no turn', async () => {
  const { graph, batch, keyRows } = await drawnFold(
    forwardGap(),
    'ref#0#chr',
    200,
  )
  expect(graph.nodes.filter(n => n.notInFile).map(n => n.length)).toEqual([300])
  expect(hollowTurns(graph)).toEqual([])
  expect(batch.edgeCurves.filter(stroke => stroke.turnArc)).toEqual([])
  expect(keyRows).not.toContain('turn')
  expect(keyRows).toContain('not-in-file')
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

// The hosted HPRC walk file's cuts at the loci where a haplotype's change of
// 1 kb or more crosses sequence the file holds no step of, for those
// haplotypes alone, as the pangenome page reads them (`<name>.tables.json.gz`,
// test_data/hosted): each folds at the page's 1 kb as the full cut of the same
// haplotypes does
const LOCI = {
  // HG03017#2 leaves and rejoins GRCh38 at 13,506,579 across 62,760 bp of its
  // contig, all of it between two of its walk records
  'chr7-loop': 'GRCh38#0#chr7',
  // HG03139#2 leaves at 133,419,104 and rejoins 116 kb back at 133,303,117
  // across 115,754 bp, all of it between two records
  'chr10-jump': 'GRCh38#0#chr10',
  // HG03209#1 leaves at 205,057,655 and rejoins at 205,057,319 across 16,449
  // bp, 371 bp of it stepped at the first record's end and 16,078 bp between
  // the records
  'chr2-replaced': 'GRCh38#0#chr2',
  // HG00128#2 leaves and rejoins at 32,285,590 across 33,782 bp, 14,378 of
  // them not in the file, 1,020 and 1,032 bp stepped at the facing ends and
  // the rest in the graph but past the cut's 1 kb of context; HG00140#2
  // carries a 25.5 kb allele in the graph at the same site, and HG00642#1
  // 33,222 bp read against the reference, none of it in the file
  'chr16-partial': 'GRCh38#0#chr16',
} as const

const atLocus = (name: keyof typeof LOCI) =>
  folded(
    loadGraph(hostedTables(name).tables, 'cut', { referencePath: LOCI[name] }),
    1000,
  )

const notInFileOf = (graph: Graph) =>
  graph.nodes
    .filter(node => node.notInFile)
    .map(node => ({
      bp: node.length,
      hollow: node.placeholder === true,
      notInFile: node.notInFile,
      hover: notInFileText(node),
      hollowHover: placeholderHoverText(node),
    }))

test('HG03017#2 at chr7:13.5 Mb, whose 62,760 bp the file holds no step of, draws a hollow loop: one thread through a hollow node whose links leave and rejoin the reference at 13,506,579, keyed and hovered as not in the file', async () => {
  const fold = atLocus('chr7-loop')
  expect(threadsOf(fold, 'HG03017#2')).toEqual([
    expect.stringMatching(/ hollow 62760 /),
  ])
  expect(notInFileOf(fold.graph)).toEqual([
    {
      bp: 62_760,
      hollow: true,
      notInFile: [{ haplotype: 'HG03017#2', bp: 62_760, missingBp: 62_760 }],
      hover: 'HG03017#2: 63 kb here, left out of graph',
      hollowHover: 'HG03017#2: 63 kb here, left out of graph',
    },
  ])
  const gap = fold.graph.nodes.find(node => node.notInFile)!
  const byId = new Map(fold.graph.nodes.map(node => [node.id, node]))
  const feet = fold.graph.edges
    .filter(edge => edge.from === gap.id || edge.to === gap.id)
    .map(edge => {
      const other = byId.get(edge.from === gap.id ? edge.to : edge.from)!
      return other.stable!.start + (edge.to === gap.id ? other.length : 0)
    })
  expect(feet).toEqual([13_506_579, 13_506_579])
  expect(eventsOf(fold).length).toBe(0)
  expect(
    fold.events.map(e => `${e.kind} ${e.form} ${e.refStart}-${e.refEnd}`),
  ).toEqual(['insertion length-only 13506579-13506579'])
  const { batch, keyRows, sideOf } = await drawnFold(
    hostedTables('chr7-loop').tables,
    LOCI['chr7-loop'],
    1000,
  )
  expect(
    batch.nodeStrokes.filter(stroke => stroke.placeholder && stroke.notInFile),
  ).not.toEqual([])
  expect(keyRows).toContain('not-in-file')
  // off the band, as a loop
  expect(sideOf(gap.id)).not.toBe(0)
})

test('a hollow node of sequence not in the file is as thick as the haplotypes on it, as any node is, and the key keys thickness: at chr7:13.5 Mb HG03017#2 alone walks the 62,760 bp loop, thinner than the reference two walk', async () => {
  const { graph, batch, keySections } = await drawnFold(
    hostedTables('chr7-loop').tables,
    LOCI['chr7-loop'],
    1000,
    { encoding: { strokeWidth: GRAPH_DEFAULTS.nodes.encoding.strokeWidth } },
  )
  const gap = graph.nodes.find(node => node.notInFile)!
  const reference = graph.nodes.filter(node => node.stable?.rank === 0)
  expect([gap.depth, ...new Set(reference.map(node => node.depth))]).toEqual([
    1, 2,
  ])
  // the widest stroke drawn for a node: a hollow node's rim, round its fill
  const widest = (id: string) => {
    const run = batch.nodeStrokeRuns.get(id)
    return run
      ? maxOf(
          batch.nodeStrokes
            .slice(run.start, run.start + run.count)
            .map(stroke => stroke.thickness),
        )
      : undefined
  }
  const referenceWidths = reference.flatMap(node => widest(node.id) ?? [])
  expect(referenceWidths).not.toEqual([])
  expect(widest(gap.id)).toBeLessThan(minOf(referenceWidths))
  expect(batch.nodeThicknessesVary).toBe(true)
  expect(keySections).toContain('node-width')
})

test('HG03139#2 at chr10:133.41 Mb, which goes back 116 kb over the reference across 115,754 bp the file holds no step of, draws through a hollow node and claims no deletion', () => {
  const fold = atLocus('chr10-jump')
  expect(threadsOf(fold, 'HG03139#2')).toEqual([
    expect.stringMatching(/ hollow 115754 /),
  ])
  expect(notInFileOf(fold.graph).map(n => [n.bp, n.hollow, n.hover])).toEqual([
    [115_754, true, 'HG03139#2: 116 kb here, left out of graph'],
  ])
  expect(
    fold.events.map(e => `${e.kind} ${e.form} ${e.refStart}-${e.refEnd}`),
  ).toEqual(['other length-only 133303117-133419104'])
  expect(deletionEdges(fold.graph)).toEqual([])
})

test("HG03209#1 at chr2:205.04 Mb, 371 of whose 16,449 bp the first record steps in the graph and 16,078 the file holds no step of, is one thread through a node of all 16,449 bp, hollow since the file holds less of it than the fold's 1 kb threshold, whose hover says to the bp how much is not in the file", () => {
  const fold = atLocus('chr2-replaced')
  expect(threadsOf(fold, 'HG03209#1')).toEqual([
    expect.stringMatching(/ hollow 16449 /),
  ])
  expect(notInFileOf(fold.graph)).toEqual([
    {
      bp: 16_449,
      hollow: true,
      notInFile: [{ haplotype: 'HG03209#1', bp: 16_449, missingBp: 16_078 }],
      hover: 'HG03209#1: 16,449 bp here, 16,078 bp of it left out of graph',
      hollowHover:
        'HG03209#1: 16,449 bp here, 16,078 bp of it left out of graph',
    },
  ])
  expect(
    fold.events.map(e => `${e.kind} ${e.form} ${e.refStart}-${e.refEnd}`),
  ).toEqual(['other length-only 205057319-205057655'])
})

test("HG00128#2 at chr16:32.28 Mb, 14,378 of whose 33,782 bp the file holds no step of, is one thread through a solid node of all 33,782 bp, which holds the steps at its records' facing ends; it folds apart from HG00140#2's allele in the graph at the same site, and HG00642#1's, none of it in the file, is hollow", () => {
  const fold = atLocus('chr16-partial')
  expect(threadsOf(fold, 'HG00128#2')).toEqual([
    expect.stringMatching(/ solid 33782 /),
  ])
  expect(notInFileOf(fold.graph).map(n => [n.bp, n.hollow, n.hover])).toEqual([
    [
      33_782,
      false,
      'HG00128#2: 33,782 bp here, 14,378 bp of it left out of graph',
    ],
    [33_222, true, 'HG00642#1: 33 kb here, left out of graph'],
  ])
  expect(threadsOf(fold, 'HG00140#2')).toEqual([
    expect.stringMatching(/ allele 25524 /),
  ])
  expect(
    fold.events
      .filter(e => e.refStart === 32_285_590)
      .map(e => `${e.kind} ${e.form} x${e.haplotypes}`)
      .sort(),
  ).toEqual(['insertion detour x1', 'insertion length-only x1'])
})

test.each(Object.keys(LOCI) as (keyof typeof LOCI)[])(
  'the fold of %s read as runs draws the same threads and events as its cut',
  name => {
    const cut = atLocus(name)
    const runs = foldedRuns(hostedRuns(name), 1000)
    const all = ({ graph }: { graph: Graph }) => threadsOf({ graph }, '')
    expect(all(runs).sort()).toEqual(all(cut).sort())
    expect(
      runs.events.map(e => `${e.kind} ${e.form} ${e.refStart}-${e.refEnd}`),
    ).toEqual(
      cut.events.map(e => `${e.kind} ${e.form} ${e.refStart}-${e.refEnd}`),
    )
  },
)

test("a gap whose departure ends on a node the reference passes more than once is not joined: its place is the writer's choice", () => {
  const placed = (passes: number) => {
    const tables = forwardGap()
    const leavePasses = tables.departures.leavePasses.slice()
    leavePasses[0] = passes
    return folded(
      loadGraph(
        { ...tables, departures: { ...tables.departures, leavePasses } },
        'cut',
        { referencePath: 'ref#0#chr' },
      ),
      200,
    ).graph.nodes.filter(node => node.notInFile).length
  }
  expect([placed(1), placed(2)]).toEqual([1, 0])
})
