import { WalkFile } from '@gmod/gfa-tabix'

import { drawnSpec } from '../renderer/specFixtures.fixture'
import { walkLift } from '../walkHighlight'
import { walkKey } from '../walkKey'
import { departureAt } from './departures'
import { graphFromTables } from './graphTables'

import type { GraphTables } from './graphTables'

// Walk format 8 files built by test_data/walks8/build.sh from the GFAs beside
// them, cut by graph-walks 7 as the plugin and panbandage cut them, on chr1 of
// the reference the name ends in
async function cutOf(name: string, start: number, end: number, context = 0) {
  const reader = new WalkFile({
    walksPath: `test_data/walks8/${name}.walks.gz`,
  })
  const { graph, kept, fragments, departures } = await reader.getCutForRange(
    `${name.split('.').at(-1)}#0#chr1`,
    start,
    end,
    { context },
  )
  const tables = graph.tables(kept, fragments, departures)
  const drawn = graphFromTables(tables)
  return {
    departuresOf: (walk: string) =>
      tables.departures.names.flatMap((of, k) =>
        of === walk ? [departureAt(tables.departures, k)] : [],
      ),
    gapsOf: (walk: string) =>
      (
        walkLift(drawn, drawnSpec(drawn, { walks: [{ name: walk }] }))?.walks ??
        []
      ).map(lifted => walkKey(lifted).gaps),
  }
}

// - skip.GRCh38.gfa: HG002 steps from chr1:20 to 80 with nothing between
// - follow.GRCh38.gfa and rejoin.GRCh38.gfa: HG002#1 leaves at 1500 for 4 kb
//   of its own and rejoins at 4000
// - revisit.GRCh38.gfa: the reference passes node 7 twice, and HG002 leaves it
//   for node 11
test.each([
  ['skip.GRCh38', 40, 60, 0, 'HG002#1#ctg', [20, 80, 0, 1]],
  ['skip.GRCh38', 31, 60, 1000, 'HG002#1#ctg', [20, 80, 0, 1]],
  ['follow.GRCh38', 2000, 3000, 0, 'HG002#1#chr1', [1500, 4000, 4000, 1]],
  ['follow.GRCh38', 2000, 3000, 1000, 'HG002#1#chr1', [1500, 4000, 4000, 1]],
  ['rejoin.GRCh38', 1000, 1500, 500, 'HG002#1#chr1', [1500, 4000, 4000, 1]],
  ['rejoin.GRCh38', 1500, 2000, 500, 'HG002#1#chr1', [1500, 4000, 4000, 1]],
  ['revisit.GRCh38', 4000, 5000, 0, 'HG002#1#chr1', [4500, 5000, 500, 2]],
] as const)(
  'a cut of %s over %i-%i with %i bp of context holds the one departure of %s across it',
  async (name, start, end, context, walk, departure) => {
    const { departuresOf } = await cutOf(name, start, end, context)
    expect(
      departuresOf(walk).map(d => [
        d.leavePos,
        d.rejoinPos,
        d.ownBp,
        d.leavePasses,
      ]),
    ).toEqual([departure])
  },
)

// records.GRCh38.gfa: HG002's contig is three W lines, 0-2000 and 4000-7000
// on the reference with 2500-3200 between on a node it has no step on, so
// 1300 bp of the 2 kb between are in no W line. HG003 jumps from 1500 to
// 9000 and back from 10000 to 1500.
test('a lifted walk states what the departures across its gap say: bp the graph lacks, own bp the cut did not read, where the walk goes on', async () => {
  const split = await cutOf('records.GRCh38', 1500, 3500)
  expect(split.departuresOf('HG002#1#chr1')).toMatchObject([
    { leavePos: 2000, rejoinPos: 3000, ownBp: 2000, missingBp: 1300 },
  ])
  expect(split.gapsOf('HG002#1')).toEqual([
    ', 1.3 kb left out of graph, 700 bp own sequence not drawn',
  ])
  const away = await cutOf('records.GRCh38', 1000, 3000)
  expect(away.gapsOf('HG003#1')).toEqual([', 1 kb out of view'])
})

// orient.GRCh38.gfa: GRCh38 over chr1:0-10,000 in 1 kb nodes 1-10, each
// haplotype modelled on a window of the HPRC v2.1 audit:
// - HG01960#1, H-8p23: forward into the window, then its contig's next W line,
//   500 bp on, walks it reversed from the right flank
// - HG00097#1, H-8p23: inverted between forward flanks outside the cut, by a
//   departure that switches strand at either end
// - HG01123#1, R1M-06: a whole forward pass, 500 bp of its own, then a second
//   pass that ends inside the window
test('a cut holds each departure of a walk that crosses it more than once', async () => {
  const { departuresOf, gapsOf } = await cutOf(
    'orient.GRCh38',
    2000,
    8000,
    1000,
  )
  const ends = (walk: string) =>
    departuresOf(walk).map(d => [d.leavePos, d.rejoinPos, d.ownBp, d.missingBp])
  expect(ends('HG01960#1#a')).toEqual([
    [4000, 9000, 500, 500],
    [4000, 1000, 0, 0],
  ])
  expect(ends('HG00097#1#b')).toEqual([
    [1000, 9000, 0, 0],
    [2000, 9000, 0, 0],
  ])
  expect(ends('HG01123#1#d')).toEqual([[9000, 4000, 500, 0]])
  expect(gapsOf('HG01960#1')).toEqual([', 500 bp left out of graph'])
})

// strand.R.gfa, graph-walks' fixture: R walks >1<2<3>4, 10 bp each, and A
// walks >1>3>2>1. A cut of the first 10 bp holds R's step on 1 alone and A's
// steps on 3 and 2, which the tables place on the reference
test('a reference node a haplotype brings into a cut takes the strand the reference steps it on', async () => {
  const reader = new WalkFile({
    walksPath: 'test_data/walks8/strand.R.walks.gz',
  })
  const tablesOf = async (end: number) => {
    const { graph, kept, fragments, departures } = await reader.getCutForRange(
      'R#0#chr',
      0,
      end,
      { context: 0 },
    )
    return graph.tables(kept, fragments, departures)
  }
  const strands = (tables: GraphTables) =>
    graphFromTables(tables).nodes.map(
      node => `${node.name}${node.stable?.strand ?? '?'}`,
    )
  const first = await tablesOf(10)
  expect(Array.from(first.nodes.reversed ?? [])).toEqual([0, 1, 1])
  expect(strands(first)).toEqual(['1+', '2-', '3-'])
  const { reversed: _, ...unstated } = first.nodes
  expect(strands({ ...first, nodes: unstated })).toEqual(['1+', '2?', '3?'])
  const whole = await tablesOf(40)
  const { reversed: __, ...walked } = whole.nodes
  expect(strands(whole)).toEqual(['1+', '2-', '3-', '4+'])
  expect(graphFromTables(whole)).toStrictEqual(
    graphFromTables({ ...whole, nodes: walked }),
  )
})
