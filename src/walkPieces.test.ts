import { fragmentRuns } from '@gmod/gfa-tabix'

import { deletionDrawing, deletionEdges } from './deletionEdges'
import { laidOutGraph } from './figureData'
import { pieceGapLines } from './foldedHover'
import { walkSpecOf } from './grammar/resolve'
import { drawnMarks, graphKey } from './graphKey'
import { drawingBounds, fitTransform, loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { abgrHex } from './renderer/colorBits'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { foldThreads, threadLayers, threadPicks } from './threadFold'
import {
  departure,
  pointGap,
  toyTables,
  turnedGap,
} from './threadFoldGaps.fixture'
import { foldThreadRuns } from './threadFoldRuns'
import { axisScaleOf } from './viewport'
import { oklab } from './walkEncoding'
import { walkLift } from './walkHighlight'

import type { GraphTables } from './gfa/graphTables'
import type { Graph } from './types'
import type { WalkLayer } from './walkEncoding'

const STRESS = { mode: 'force', engine: 'stress' } as const

// `tables` folded under `belowBp`, `picks` lifted as a host lifts them on a
// folded graph (threadLayers), each layer as the plugin states it, and the
// graph drawn at a 1200 by 600 px fit: the lift, and the key's walk entries
async function picked(
  tables: GraphTables,
  picks: readonly WalkLayer[],
  belowBp = 200,
) {
  const { graph, layout } = await laidOutGraph(tables, 'cut', {
    layout: STRESS,
    data: { reference: 'ref#0#chr' },
    transform: [{ type: 'fold', threshold: belowBp }],
  })
  const layers = threadLayers(graph, picks)
  const spec = drawnSpec(
    graph,
    { layout: STRESS, walks: layers.map(walkSpecOf) },
    threadPicks(layers),
  )
  const lift = walkLift(graph, spec, threadPicks(layers))!
  const fit = fitTransform(drawingBounds(layout, {}), 1200, 600, false)!
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      layout,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    highlight: lift,
    axis: axisScaleOf(fit.scale, false),
  })
  const walkEntries = graphKey(graph, layout, {
    spec,
    lift,
    marks: drawnMarks([batch]),
  })
    .flatMap(section => section.entries)
    .filter(entry => entry.walk)
  return { graph, lift, walkEntries }
}

const nameOf = (graph: Graph, id: string) =>
  graph.nodes.find(node => node.id === id)?.name
const idOf = (graph: Graph, name: string) =>
  graph.nodes.find(node => node.name === name)!.id

// each lane's field, colour at each node by node name and progress there, in
// contig order, which is the order of their progress
const lanes = (graph: Graph, lift: ReturnType<typeof walkLift>) =>
  (lift?.walks ?? [])
    .map(walk => ({
      field: walk.encoding.field,
      colors: new Map(
        [...walk.colors].map(([id, ink]) => [nameOf(graph, id), abgrHex(ink)]),
      ),
      progress: Object.fromEntries(
        [...walk.progress].map(([id, t]): [string, number] => [
          nameOf(graph, id) ?? id,
          Math.round(t * 1000) / 1000,
        ]),
      ),
      first: [...walk.progress.values()][0] ?? 0,
    }))
    .toSorted((a, b) => a.first - b.first)

const lightness = (hex: string | undefined) => oklab(hex ?? '')[0]

// h1, picked alone, is two records of ctg1 under a 200 bp fold: 0-1,000 over
// a, then 300 bp the graph lacks, then 1,300-3,300 over b and c, which the
// fold draws as one node, b~c. 33.0.1 drew the two pieces in one flat colour
const PICKS: { how: string; picks: WalkLayer[] }[] = [
  { how: 'as core picks its colour', picks: [{ walk: 'h1#1#ctg1' }] },
  {
    how: 'as the plugin states its family',
    picks: [{ walk: 'h1#1#ctg1', color: { scheme: 'blue' } }],
  },
]

test.each(PICKS)(
  'the pieces of a walk picked alone shade light to dark on its contig’s one scale, the colour moving across the 300 bp between them as far as it runs, $how',
  async ({ picks }) => {
    const { graph, lift } = await picked(pointGap(), picks)
    const [first, second] = lanes(graph, lift)
    expect(lift.walks).toHaveLength(2)
    expect(first!.field).toBe('progress')
    expect(second!.field).toBe('progress')
    // midpoints along ctg1's 0-3,300: a at 500, b~c at 2,300
    expect(first!.progress).toEqual({ a: 0.152 })
    expect(second!.progress).toEqual({ 'b~c': 0.697 })
    expect(first!.colors.get('a')).not.toBe(second!.colors.get('b~c'))
    expect(lightness(first!.colors.get('a'))).toBeGreaterThan(
      lightness(second!.colors.get('b~c')),
    )
    const scale = lift.walks[0]!.contigScale
    expect(scale).toEqual({
      walk: 'h1#1#ctg1',
      contig: 'ctg1',
      start: 0,
      end: 3300,
    })
    expect(lift.walks[1]!.contigScale).toBe(scale)
  },
)

test('the pieces of a walk picked alone take one key row: the haplotype, a bar of the scale and the stretch of the contig it runs over, with how many pieces in its hover', async () => {
  const { walkEntries } = await picked(pointGap(), [{ walk: 'h1#1#ctg1' }])
  expect(
    walkEntries.map(({ strong, text, under, hover, swatch }) => ({
      strong,
      text,
      under,
      hover,
      kind: swatch?.kind,
    })),
  ).toEqual([
    {
      strong: 'h1#1',
      text: '',
      under: 'ctg1:0.0-3.3 kb (3.3 kb)',
      hover: '2 pieces here',
      kind: 'scale',
    },
  ])
})

// h1 as HG02583#1 at GSTT1: forward over a to 1,000 on ctg1, then 15,804 bp
// the graph lacks, then from 16,804 back over c, 2,159 bp, and on over d to
// 23,963
test('at a turn, the piece after the gap is darker than the one before it, its node read backwards, c, in one colour at its place on the contig, before the colour of d', async () => {
  const { graph, lift } = await picked(turnedGap(), [{ walk: 'h1#1#ctg1' }])
  const [first, second] = lanes(graph, lift)
  expect([first!.field, second!.field]).toEqual(['progress', 'progress'])
  // midpoints along ctg1's 0-23,963: a at 500, c at 17,884, d at 21,463
  expect(first!.progress).toEqual({ a: 0.021 })
  expect(second!.progress).toEqual({ c: 0.746, d: 0.896 })
  expect(lightness(first!.colors.get('a'))).toBeGreaterThan(
    lightness(second!.colors.get('c')),
  )
  expect(lightness(second!.colors.get('c'))).toBeGreaterThan(
    lightness(second!.colors.get('d')),
  )
})

// turnedGap with h3 as two records of ctg3 that leave as h1's do, after a
// with 15,804 bp the graph lacks, but rejoin forward at d: the fold draws h1's
// first piece and h3's as one thread of 2 haplotypes, as it draws HG02583#1's
// first piece at GSTT1, and h1's second piece alone
const sharedTurn = () =>
  toyTables(
    ['a', 'b', 'c', 'd'],
    [
      ['ref#0#chr', 0, 9159, 'a b c d'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h1#1#ctg1', 16_804, 23_963, '-c d'],
      ['h2#1#ctg1', 0, 9159, 'a b c d'],
      ['h3#1#ctg3', 0, 1000, 'a'],
      ['h3#1#ctg3', 16_804, 21_804, 'd'],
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
      departure({
        name: 'h3#1#ctg3',
        hapStart: 1000,
        ownBp: 15_804,
        missingBp: 15_804,
        leavePos: 1000,
        rejoinPos: 4159,
      }),
    ],
    { c: 2159, d: 5000 },
  )

test('a pick whose first piece shares its thread with another haplotype shades on its own contig all the same, keyed once, with its own gap in the hover', async () => {
  const { graph, lift, walkEntries } = await picked(sharedTurn(), [
    { walk: 'h1#1#ctg1' },
  ])
  const [first, second] = lanes(graph, lift)
  expect(
    lift.walks
      .map(walk => `${walk.count} ${walk.encoding.field}`)
      .toSorted((a, b) => a.localeCompare(b)),
  ).toEqual(['1 progress', '2 progress'])
  expect(first!.progress).toEqual({ a: 0.021 })
  expect(second!.progress).toEqual({ c: 0.746, d: 0.896 })
  expect(walkEntries.map(entry => [entry.strong, entry.under])).toEqual([
    ['h1#1', 'ctg1:0-24 kb (24 kb)'],
  ])
  expect(pieceGapLines(graph, lift.walks, idOf(graph, 'a'))).toEqual([
    "15,804 bp of h1#1's contig is not in the graph here",
  ])
})

test('a hover on the node a piece ends at, or the next starts at, says how much of the contig between them the graph lacks, and other nodes say nothing', async () => {
  const cases: { tables: GraphTables; ends: string[]; line: string }[] = [
    {
      tables: pointGap(),
      ends: ['a', 'b~c'],
      line: "300 bp of h1#1's contig is not in the graph here",
    },
    {
      tables: turnedGap(),
      ends: ['a', 'c'],
      line: "15,804 bp of h1#1's contig is not in the graph here",
    },
  ]
  for (const { tables, ends, line } of cases) {
    const { graph, lift } = await picked(tables, [{ walk: 'h1#1#ctg1' }])
    expect(
      graph.nodes.map(node => [
        node.name,
        pieceGapLines(graph, lift.walks, node.id),
      ]),
    ).toEqual(
      graph.nodes.map(node => [
        node.name,
        ends.includes(node.name) ? [line] : [],
      ]),
    )
  }
})

// h1 and h2 each walk a, b and c whole, and h3 is two records of ctg3
const threeHaplotypes = () =>
  toyTables(
    ['a', 'b', 'c'],
    [
      ['ref#0#chr', 0, 3000, 'a b c'],
      ['h1#1#ctg1', 0, 3000, 'a b c'],
      ['h2#1#ctg2', 0, 3000, 'a b c'],
      ['h3#1#ctg3', 0, 1000, 'a'],
      ['h3#1#ctg3', 1300, 3300, 'b c'],
    ],
    [],
  )

test('a walk in one piece shades along itself as before, and two walks picked, one of them in pieces, each take one flat colour with no shared scale, as before', async () => {
  const one = await picked(threeHaplotypes(), [{ walk: 'h1#1#ctg1' }])
  expect(one.lift.walks.map(w => [w.encoding.field, w.contigScale])).toEqual([
    ['progress', undefined],
  ])
  expect(one.walkEntries.map(e => e.text)).not.toContain(', 2 pieces here')
  const two = await picked(threeHaplotypes(), [
    { walk: 'h1#1#ctg1' },
    { walk: 'h3#1#ctg3' },
  ])
  expect(two.lift.walks.map(w => [w.encoding.field, w.contigScale])).toEqual([
    ['walk', undefined],
    ['walk', undefined],
    ['walk', undefined],
  ])
  expect(
    pieceGapLines(two.graph, two.lift.walks, idOf(two.graph, 'a')),
  ).toEqual([])
})

test('a fold of the cut and a fold of the runs each state, on the threads of a walk in pieces, the bp the graph lacks at their facing ends', () => {
  const cases: {
    tables: GraphTables
    states: [string, number | undefined, number | undefined][]
  }[] = [
    {
      tables: pointGap(),
      states: [
        ['a', undefined, 300],
        ['b~c', 300, undefined],
      ],
    },
    {
      tables: turnedGap(),
      states: [
        ['a', undefined, 15_804],
        ['c d', 15_804, undefined],
      ],
    },
  ]
  for (const { tables, states } of cases) {
    for (const fold of [
      foldThreads(
        loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
        200,
      ),
      foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 200),
    ]) {
      if (!fold.folded) {
        throw new Error(fold.reason)
      }
      const { graph } = fold
      expect(
        (graph.paths ?? [])
          .filter(path => path.name.startsWith('h1#'))
          .map((path): [string, number | undefined, number | undefined] => [
            path.nodeIds.map(id => nameOf(graph, id)).join(' '),
            path.memberMissing?.['h1#1#ctg1']?.before,
            path.memberMissing?.['h1#1#ctg1']?.after,
          ])
          .toSorted(([a], [b]) => a.localeCompare(b)),
      ).toEqual(states)
    }
  }
})
