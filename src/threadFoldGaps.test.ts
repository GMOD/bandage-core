import { fragmentRuns } from '@gmod/gfa-tabix'

import { hostedRuns, hostedTables } from '../test_data/hosted/hostedTables'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { turnMidpoints } from './drawnInk'
import { laidOutGraph } from './figureData'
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
import { haplotypeStructures } from './structures/structures'
import { foldThreads, recordJoin, threadFoldInput } from './threadFold'
import {
  departure,
  pointGap,
  toyTables,
  turnedGap,
} from './threadFoldGaps.fixture'
import { foldThreadRuns } from './threadFoldRuns'
import { curvePointAt } from './util/geometry'
import { maxOf, minOf } from './util/minMax'
import { axisScaleOf } from './viewport'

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

test('at 21.5 kb the middle piece, which its contig enters and leaves on the other strand, is an inversion that ends where the walk turns', () => {
  expect(
    eventsOf(folded(cutOf())).filter(event => event.startsWith('inversion')),
  ).toEqual(['inversion inversion 45578419-46444470'])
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
  folds = true,
) {
  const { graph, layout } = await laidOutGraph(tables, 'cut', {
    layout: STRESS,
    data: { reference },
    transform: folds ? [{ type: 'fold', threshold: belowBp }] : [],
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

test('the links into and out of the inversion share one rail over the stretch read backwards, and each goes on past it by the arch of a skip where it also skips reference', async () => {
  const { batch, keyRows } = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    200_000,
  )
  const rails = batch.edgeCurves.filter(stroke => stroke.turnArc)
  expect(rails).toHaveLength(2)
  // one level line, the same for both, as long as the stretch the two share
  const [a, b] = rails.map(({ curves }) => {
    expect(curves).toHaveLength(1)
    const [rail] = curves
    expect(rail!.y1).toBe(rail!.y0)
    return [rail!.x0, rail!.x1].sort((p, q) => p - q)
  })
  expect(a).toEqual(b)
  // each of the two also skips reference at one end of the stretch, and goes
  // on there by a skip's arch, which the key names
  expect(batch.edgeCurves.filter(stroke => stroke.turnSkip)).toHaveLength(2)
  expect(keyRows).toContain('skips')
})

test('the inversion is named over its rail with its length and how many of the haplotypes shown carry it, and by the word alone where the fold reports no inversion for it', async () => {
  const { graph, labels, bandY, batch } = await drawnFold(
    hostedTables(NAME).tables,
    'GRCh38#0#chr17',
    200_000,
  )
  const named = labels.sizes.filter(l => l.text.startsWith('inversion'))
  // the fixture shows HG01123#1 alone beside GRCh38, and it reads
  // 45,578,419-46,444,470 reversed
  expect(named.map(l => l.text)).toEqual(['inversion, 866 kb, 1 of 1 hap.'])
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
  // named by the word alone, with no count to give
  const unreported = {
    ...graph,
    edges: graph.edges.map(({ inversion: _, ...edge }) => edge),
  }
  const wordOnly = inversionLabelCandidates({
    turns: turnMidpoints(batch, axisScaleOf(1, false)),
    edges: unreported.edges,
    axis: axisScaleOf(1, false),
    translateX: 0,
    translateY: 0,
    width: 1e9,
    height: 1e9,
  })
  expect(wordOnly).toHaveLength(1)
  expect(wordOnly[0]!.id).toMatch(/^inversion:rail:/)
  expect(inversionLabelText(8, 463)).toBe('inversion, 8 of 463 hap.')
})

test('the key draws an inversion as the picture does: the band, a rail over it that does not touch it, and a head on the rail pointing back', () => {
  const motif = keyMotif({ kind: 'turn', ink: 0 })
  expect(motif.blocks.map(b => b.width)).toEqual([motif.width])
  const [rail, head] = motif.strokes
  expect(motif.strokes).toHaveLength(2)
  const band = motif.blocks[0]!
  // the rail level, over the band and clear of it, and the whole within the
  // 14 px a key row gives a motif
  expect(rail!.points).toHaveLength(2)
  expect(rail!.points[0]!.y).toBe(rail!.points[1]!.y)
  expect(rail!.points[0]!.y).toBeLessThan(band.y - 2)
  const ys = motif.strokes.flatMap(s => s.points.map(p => p.y))
  expect(minOf(ys)).toBeGreaterThanOrEqual(-7)
  expect(band.y + band.height).toBeLessThanOrEqual(7)
  // the head's tip is its leftmost point, on the rail
  const tip = head!.points[1]!
  expect(head!.points.every(p => p.x >= tip.x)).toBe(true)
  expect(tip.y).toBe(rail!.points[0]!.y)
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

// walks over a reference that reads `reference`, the ref's own path first
const BP: Record<string, number> = {
  a: 10_000,
  b: 4000,
  c: 8000,
  d: 4000,
  e: 10_000,
}
const walksOver = (reference: string, walks: readonly string[]) =>
  toyTables(
    reference.split(' '),
    [reference, ...walks].map((steps, i) => [
      i === 0 ? 'ref#0#chr' : `h${i}#1#ctg1`,
      0,
      steps.split(' ').reduce((bp, step) => bp + BP[step.replace('-', '')]!, 0),
      steps,
    ]),
    [],
    BP,
  )

// the same, a haplotype's contigs apart by |
const contigsOver = (reference: string, haplotypes: readonly string[]) =>
  toyTables(
    reference.split(' '),
    [reference, ...haplotypes].flatMap((walks, i) =>
      walks
        .split(' | ')
        .map((steps, k): [string, number, number, string] => [
          i === 0 ? 'ref#0#chr' : `h${i}#1#ctg${k + 1}`,
          0,
          steps
            .split(' ')
            .reduce((bp, step) => bp + BP[step.replace('-', '')]!, 0),
          steps,
        ]),
    ),
    [],
    BP,
  )

const inversionNames = async (tables: GraphTables, folds: boolean) => {
  const { labels } = await drawnFold(tables, 'ref#0#chr', 200, folds)
  return labels.sizes.map(l => l.text).filter(t => t.startsWith('inversion'))
}

const REFERENCE = 'a b c d e'
describe.each([
  ['folded to threads', true],
  ['with its walks unfolded', false],
])('an inversion %s', (_, folds) => {
  test('drawn by one link counts the haplotypes that take it, where as many read the stretch backwards', async () => {
    expect(
      await inversionNames(
        walksOver(REFERENCE, ['-b c d e', '-b c d e', '-b c d e', REFERENCE]),
        folds,
      ),
    ).toEqual([expect.stringMatching(/^inversion, 3 /)])
  })

  test('has no count where its link is taken by haplotypes that read the stretch forwards', async () => {
    // c between two copies of d facing each other, as chr5:70.64-70.66 Mb of the
    // hosted HPRC graph is
    expect(
      await inversionNames(
        walksOver(REFERENCE, ['-d -c d e', '-d -c d e', '-d c d e']),
        folds,
      ),
    ).toEqual(['inversion'])
  })

  test('has no count where a contig that carries it is stored against the reference', async () => {
    expect(
      await inversionNames(
        walksOver(REFERENCE, ['-b c d e', '-b c d e', '-e -d -c b']),
        folds,
      ),
    ).toEqual(['inversion'])
  })

  test('has no count where haplotypes that take none of its links read the stretch backwards, inside a larger one', async () => {
    // as at rice chr6:15.00 Mb, whose links are taken by the 4 of 47 that turn
    // the stretch back
    expect(
      await inversionNames(
        walksOver(REFERENCE, [
          ...Array.from({ length: 5 }, () => '-e -d -c -b -a'),
          '-e -d c -b -a',
          REFERENCE,
        ]),
        folds,
      ),
    ).toEqual(['inversion, 8 kb'])
  })
})

test.each(['a b -d | -c e', 'a b | -d -c e'])(
  'an inversion counts a haplotype whose contigs break at one end of it, %s, like one that takes both its links',
  async broken => {
    expect(
      await inversionNames(
        contigsOver(REFERENCE, ['a b -d -c e', 'a b -d -c e', broken]),
        true,
      ),
    ).toEqual([expect.stringMatching(/^inversion, 12 kb, 3 /)])
  },
)

test('an inversion has no length where its links also turn over what its walks lack', async () => {
  // as at dog chr15:17.12 Mb: walks leave a, or p 100 bp past it, read c backwards
  // and stop there. Both links go in, over b and c, 16 kb, and b is lacking or not
  const turned = async (...ends: string[]) => {
    const bp: Record<string, number> = { ...BP, a: 8000, p: 100, b: 6000 }
    bp.c = 10_000
    const reference = 'a p b c d e'
    const tables = toyTables(
      reference.split(' '),
      [reference, ...ends.flatMap(end => [`a ${end}`, `a p ${end}`])].map(
        (steps, i) => [
          i === 0 ? 'ref#0#chr' : `h${i}#1#ctg1`,
          0,
          steps
            .split(' ')
            .reduce((sum, step) => sum + bp[step.replace('-', '')]!, 0),
          steps,
        ],
      ),
      [],
      bp,
    )
    return inversionNames(tables, true)
  }
  expect(await turned('-c')).toEqual([expect.not.stringMatching(/kb/)])
  expect(await turned('-c -b')).toEqual([expect.stringMatching(/16 kb/)])
  // c alone, and b and c
  expect(
    await inversionNames(walksOver(REFERENCE, ['a b -c d e', REFERENCE]), true),
  ).toEqual(['inversion, 8 kb, 1 of 2 hap.'])
  expect(
    await inversionNames(
      walksOver(REFERENCE, ['a -c -b d e', REFERENCE]),
      true,
    ),
  ).toEqual(['inversion, 12 kb, 1 of 2 hap.'])
})

test('an inversion of a block moved as well counts those who carry it', async () => {
  expect(
    await inversionNames(
      walksOver(REFERENCE, ['a b d -c', 'a b d -c', REFERENCE]),
      true,
    ),
  ).toEqual([expect.stringMatching(/^inversion, 2 /)])
})

// h1 as FVB_NJ at mouse chr19:39.77-39.97 Mb: one contig that stops at the end of
// a and goes on at the start of d, 122 bp on, `nBp` of them N
const skipOver = (nBp?: number) =>
  toyTables(
    ['a', 'b', 'c', 'd'],
    [
      ['ref#0#chr', 0, 4000, 'a b c d'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h1#1#ctg1', 1122, 2122, 'd'],
    ],
    [
      departure({
        hapStart: 1000,
        ownBp: 122,
        missingBp: 122,
        leavePos: 1000,
        rejoinPos: 3000,
        ...(nBp ? { nBp } : {}),
      }),
    ],
  )

// The same, in a view that ends inside the reference it skips
const skipPast = (nBp?: number) =>
  toyTables(
    ['a', 'b', 'c'],
    [
      ['ref#0#chr', 0, 3000, 'a b c'],
      ['h1#1#ctg1', 0, 1000, 'a'],
    ],
    [
      departure({
        hapStart: 1000,
        ownBp: 122,
        missingBp: 122,
        leavePos: 1000,
        rejoinPos: 9000,
        ...(nBp ? { nBp } : {}),
      }),
    ],
  )

describe.each([
  [
    'the cut',
    (tables: GraphTables) =>
      foldThreads(
        loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
        500,
      ),
  ],
  [
    'the runs',
    (tables: GraphTables) =>
      foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 500),
  ],
])(
  'a contig that skips reference over a break under the threshold, folded from %s',
  (_, fold) => {
    const drawn = (nBp?: number) => {
      const drawing = fold(skipOver(nBp))
      if (!drawing.folded) {
        throw new Error(drawing.reason)
      }
      return {
        events: drawing.events.map(e => `${e.kind} ${e.refStart}-${e.refEnd}`),
        pieces: drawing.graph.paths!.filter(p => p.name.startsWith('h1#'))
          .length,
        breaks: drawing.graph.threadFold?.breaks,
        gaps: drawing.graph.threadFold?.gaps,
      }
    }

    test('is two pieces with no deletion, as no one alignment steps over it, and the fold says where', () => {
      expect(drawn()).toEqual({
        events: [],
        pieces: 2,
        breaks: [1000, 3000].map(at => ({
          haplotype: 'h1#1',
          at,
          missingBp: 122,
        })),
        gaps: undefined,
      })
    })

    test('is two pieces with no deletion where the break holds N, and the fold says where', () => {
      const { events, pieces, breaks, gaps } = drawn(100)
      expect(events).toEqual([])
      expect(pieces).toBe(2)
      expect(breaks).toBeUndefined()
      expect(gaps?.map(g => [g.start, g.haplotype]).toSorted()).toEqual([
        [1000, 'h1#1'],
        [3000, 'h1#1'],
      ])
    })
  },
)

test('a window whose haplotypes are in more pieces only by short breaks, or gaps in their assemblies, is still folded from its runs', () => {
  const stop = (hapStart: number, leavePos: number, nBp?: number) =>
    departure({
      hapStart,
      ownBp: 122,
      missingBp: 122,
      leavePos,
      rejoinPos: leavePos + 1000,
      ...(nBp ? { nBp } : {}),
    })
  const tables = (nBp?: number) =>
    toyTables(
      ['a', 'b', 'c', 'd', 'e'],
      [
        ['ref#0#chr', 0, 5000, 'a b c d e'],
        ['h1#1#ctg1', 0, 1000, 'a'],
        ['h1#1#ctg1', 1122, 2122, 'c'],
        ['h1#1#ctg1', 2244, 3244, 'e'],
      ],
      [stop(1000, 1000, nBp), stop(2122, 3000, nBp)],
    )
  const fold = (nBp?: number) =>
    foldThreadRuns(fragmentRuns(tables(nBp), 'ref#0#chr', []), 500)
  const deletions = (nBp?: number) =>
    foldedEvents(fold(nBp)).filter(e => e.startsWith('deletion'))
  expect(deletions()).toEqual([])
  expect(deletions(100)).toEqual([])
})

function foldedEvents(fold: ReturnType<typeof foldThreadRuns>) {
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return fold.events.map(e => `${e.kind} ${e.refStart}-${e.refEnd}`)
}

test.each([
  ['with both sides in view', skipOver],
  ['with one side past the view', skipPast],
])(
  'haplotype structures call reference skipped across a gap in the assembly no deletion, %s, and say why the haplotype is not counted',
  (_, tables) => {
    const structures = (nBp?: number) =>
      haplotypeStructures(
        loadGraph(tables(nBp), 'cut', { referencePath: 'ref#0#chr' }),
        500,
      )
    const deletions = (nBp?: number) =>
      structures(nBp)?.variants.filter(v => v.kind === 'deletion').length
    expect(deletions()).toBe(1)
    expect(deletions(100)).toBe(0)
    expect(structures(100)?.notCounted).toEqual([
      { haplotypeName: 'h1#1', because: 'assemblyGap' },
    ])
  },
)

// h1 turned round over all of the view, then on from past its end, as AKR_J at mouse
// chr7:4.2-5.2 Mb: `nBp` of the bases between are N
const turnedRound = (nBp?: number) =>
  toyTables(
    ['b', 'c', 'd'],
    [
      ['ref#0#chr', 0, 3000, 'b c d'],
      ['h1#1#ctg1', 0, 3000, '-d -c -b'],
    ],
    [
      departure({
        hapStart: 3000,
        ownBp: 122,
        missingBp: 122,
        leavePos: 0,
        leaveReversed: true,
        rejoinPos: 9000,
        ...(nBp ? { nBp } : {}),
      }),
    ],
  )

test('haplotype structures call no inversion by where a contig goes past a gap in its assembly', () => {
  const inversions = (nBp?: number) =>
    haplotypeStructures(
      loadGraph(turnedRound(nBp), 'cut', { referencePath: 'ref#0#chr' }),
      500,
    )
      ?.variants.filter(v => v.kind === 'inversion')
      .map(v => [v.start, v.end])
  expect(inversions()).toEqual([[0, 9000]])
  expect(inversions(100)).toEqual([])
})
