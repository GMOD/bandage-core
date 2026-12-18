import { hostedRuns, hostedTables } from '../test_data/hosted/hostedTables'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { laidOutGraph } from './figureData'
import { departureTable } from './gfa/departures'
import { drawnMarks, graphKey } from './graphKey'
import { labelledNodeShares } from './graphLabels'
import { placeholderHoverText, placeholderWalk } from './hoverText'
import { drawnHollowTurns, hollowTurns } from './layout/hollowTurns'
import { passesUncounted } from './nodeWidths'
import { drawingBounds, fitTransform, loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { drawnSpec } from './renderer/specFixtures.fixture'
import {
  departsAcross,
  foldThreads,
  recordJoin,
  threadFoldInput,
} from './threadFold'
import { foldThreadRuns } from './threadFoldRuns'
import { axisScaleOf } from './viewport'
import { walkLift } from './walkHighlight'
import { walkKey } from './walkKey'

import type { GraphTables } from './gfa/graphTables'
import type { PathEnd, WalkRunsTables } from './gfa/walkRuns'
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
const threadsOf = ({ graph }: { graph: Graph }) => {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  return (graph.paths ?? [])
    .filter(path => path.members?.some(member => member.startsWith(HAP)))
    .map(path =>
      path.nodeIds
        .map(id => {
          const node = byId.get(id)!
          return node.notInFile
            ? `hollow ${node.length}`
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
      '46292325+152145 allele 35021 45585730+706448 allele 29400 45578419+7311 hollow 176036 46489282+511025',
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

test('a hollow node of the contig the file holds no step of hovers as not in the file, and is no walk a Load could read', () => {
  const node = folded(cutOf()).graph.nodes.find(n => n.notInFile)!
  expect(placeholderHoverText(node)).toBe(
    'HG01123#1: 167 kb here, not in the file',
  )
  expect(placeholderWalk(node)).toBeUndefined()
})

test('beside a hollow node of the contig the file holds no step of, shares are stated, and widths by walks draw one width so the node reads as hollow and not as a line', () => {
  const fold = folded(cutOf())
  expect(
    labelledNodeShares(fold.graph, { shares: { show: true } }).texts.size,
  ).toBeGreaterThan(0)
  expect(passesUncounted(fold.graph)).toBe(true)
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
  expect(gaps).toContain('343 kb not in the file')
  expect(gaps).not.toContain('not read')
})

const STRESS = { mode: 'force', engine: 'stress' } as const

// a fold of `tables` under `belowBp` laid out by the stress engine, which
// holds the reference straight, and drawn at a 1200 by 600 px fit: its links
// drawn as turns, where each hollow node lies against the band, and its key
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
  const spec = drawnSpec(graph, { layout: STRESS })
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
  const keyRows = graphKey(graph, layout, {
    spec,
    marks: drawnMarks([batch]),
  }).flatMap(section => section.entries.map(entry => entry.key))
  // where each hollow node lies against the band: the mean y of its points
  // less the mean y of the reference's, up the screen below 0
  const bandY = mean(
    graph.nodes
      .filter(n => n.stable?.rank === 0)
      .flatMap(n => layout.nodePositions[n.id] ?? [])
      .map(p => p.y),
  )
  const sideOf = (id: string) =>
    Math.sign(mean((layout.nodePositions[id] ?? []).map(p => p.y)) - bandY)
  return { graph, batch, keyRows, sideOf }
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
