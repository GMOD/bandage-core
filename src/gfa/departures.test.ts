import { departureKind as walksDepartureKind } from '@gmod/gfa-tabix'

import { loadGraph } from '../pipeline'
import { drawnSpec } from '../renderer/specFixtures.fixture'
import { walkLift } from '../walkHighlight'
import { walkKey } from '../walkKey'
import { walksThrough } from '../walksThrough'
import {
  departureAt,
  departureKind,
  departureTable,
  departureOwnText,
  gapParts,
} from './departures'
import { gfaGraph, gfaTables } from './gfaTables'
import { graphFromTables, graphTablesGFA } from './graphTables'

import type { Departure } from './departures'
import type { GraphTables } from './graphTables'

const S = (...ids: number[]) => ids.map(id => `S\t${id}\t*\tLN:i:1000`)
const L = (...pairs: [number, number][]) =>
  pairs.map(([a, b]) => `L\t${a}\t+\t${b}\t+\t0M`)
const W = (
  name: string,
  start: number,
  end: number,
  steps: string,
  ...tags: string[]
) =>
  [
    `W\t${name.replaceAll('#', '\t')}\t${start}\t${end}\t${steps}`,
    ...tags,
  ].join('\t')
const gfa = (...lines: (string | string[])[]) => `${lines.flat().join('\n')}\n`

const REFERENCE = 'GRCh38#0#chr1'

// A departure of HG002#1 from 2000 to 3000 on the reference, with 1 kb of
// its own between, unless `d` says otherwise
const departure = (d: Partial<Departure> = {}): Departure => ({
  name: 'HG002#1#chr1',
  hapStart: 2000,
  ownBp: 1000,
  missingBp: 0,
  leavePos: 2000,
  leaveReversed: false,
  leavePasses: 1,
  rejoinPos: 3000,
  rejoinReversed: false,
  rejoinPasses: 1,
  fromSteps: false,
  ...d,
})

// HG002#1 in two fragments, chr1:0-2000 and 3000-5000 of its contig, with the
// bp the cut trimmed off either side of the gap and the departures over it
function twoFragments(
  departures: Departure[],
  trimmed: { after?: number; before?: number } = {},
): GraphTables {
  const tables = gfaTables(
    gfa(
      'H\tVN:Z:1.1',
      S(1, 2, 3, 4, 5),
      L([1, 2], [2, 3], [3, 4], [4, 5]),
      W(REFERENCE, 0, 5000, '>1>2>3>4>5'),
      W('HG002#1#chr1', 0, 2000, '>1>2'),
      W('HG002#1#chr1', 3000, 5000, '>4>5'),
    ),
  )
  return {
    ...tables,
    walks: {
      ...tables.walks,
      trimmedBefore: Float64Array.of(0, 0, trimmed.before ?? 0),
      trimmedAfter: Float64Array.of(0, trimmed.after ?? 0, 0),
    },
    departures: departureTable(departures),
  }
}

test('a departure table reads back the departures it was built of', () => {
  const list = [
    departure(),
    departure({
      name: 'HG003#2#chr1',
      leaveReversed: true,
      rejoinPasses: 3,
      fromSteps: true,
    }),
  ]
  const table = departureTable(list)
  expect(list.map((_, k) => departureAt(table, k))).toEqual(list)
  expect(Array.from(table.offsets)).toEqual([0, 0, 0])
  expect(departureTable().names).toEqual([])
})

test('a departure reads where its held steps break, and nothing where they run unbroken', () => {
  const table = {
    ...departureTable([departure(), departure()]),
    breakAt: Int32Array.of(-1, 2),
  }
  expect(departureAt(table, 0)).not.toHaveProperty('breakAt')
  expect(departureAt(table, 1).breakAt).toBe(2)
})

test("departureKind says what graph-walks' does", () => {
  const ends = [
    { leavePos: 2000, rejoinPos: 3000 },
    { leavePos: 3000, rejoinPos: 2000 },
    { leavePos: 2000, rejoinPos: 2000 },
  ].flatMap(pos =>
    [false, true].flatMap(leaveReversed =>
      [false, true].map(rejoinReversed =>
        departure({ ...pos, leaveReversed, rejoinReversed }),
      ),
    ),
  )
  expect(new Set(ends.map(d => departureKind(d)))).toEqual(
    new Set(['forward', 'back', 'adjacent', 'switch']),
  )
  for (const d of ends) {
    expect(departureKind(d)).toBe(walksDepartureKind(d))
  }
})

test("a walk-file cut's departures and trimmed bp stay off the GFA it writes", () => {
  const tables = twoFragments([departure({ missingBp: 600 })], { after: 400 })
  const graph = graphFromTables(tables, 'cut')
  expect(graph.departures).toBe(tables.departures)
  expect(graph.paths![1]).toMatchObject({ trimmedBefore: 0, trimmedAfter: 400 })
  const written = graphTablesGFA(tables)
  expect(written.split('\n').at(-2)).toBe('W\tHG002\t1\tchr1\t0\t2000\t>1>2')
  const { departures: _, ...plain } = graph
  expect(gfaGraph(written, 'cut')).toEqual({
    ...plain,
    paths: plain.paths!.map(
      ({ trimmedBefore: _b, trimmedAfter: _a, ...path }) => path,
    ),
  })
})

// gfa-to-tabix 2's cuts wrote what lay past a walk as `ws`/`we` tags
test('W-line tags are no reason to read a GFA as text', () => {
  const text = gfa(
    S(1, 2),
    W('A#1#c', 0, 1000, '>1', 'ws:Z:end'),
    W('B#1#c', 0, 1000, '>2'),
  )
  const tables = gfaTables(text)
  expect(tables.walks.names).toEqual(['A#1#c', 'B#1#c'])
  expect(graphFromTables(tables, 'cut')).toStrictEqual(gfaGraph(text, 'cut'))
})

test('a departure inside a piece explains no gap', () => {
  const inside = departure({
    hapStart: 1000,
    ownBp: 0,
    leavePos: 1000,
    rejoinPos: 1000,
    rejoinReversed: true,
  })
  expect(
    gapParts(2000, 3000, {}, [inside, departure({ missingBp: 1000 })]),
  ).toEqual([{ bp: 1000, cause: 'missing' }])
})

test('a lifted walk states the bp its departures say the graph lacks, and its bp off the reference as its own only where the walk file counts no node the reference passes twice', () => {
  const keyOf = (revisited: number) => {
    const graph = loadGraph(
      {
        ...twoFragments([departure({ missingBp: 300 })], { after: 400 }),
        revisited,
      },
      'cut',
      { referencePath: REFERENCE },
    )
    const [walk] = walkLift(
      graph,
      drawnSpec(graph, { walks: [{ name: 'HG002#1#chr1' }] }),
    )!.walks
    expect(walk).toMatchObject({ missingBp: 300, ownBp: 300 })
    return walkKey(walk!).gaps
  }
  expect(keyOf(0)).toBe(
    ', 300 bp left out of graph, 300 bp own sequence not drawn, 400 bp out of view',
  )
  expect(keyOf(2)).toBe(
    ", 300 bp left out of graph, 300 bp off GRCh38#0's path and not drawn, 400 bp out of view",
  )
  expect(keyOf(Number.NaN)).toBe(keyOf(2))
})

// HG002 and HG003 leave the reference after node 2 for node 6 and rejoin at
// node 4, each in two fragments with node 6 a departure's own step alone;
// HG004 takes node 6 in its one fragment and its departure repeats it; HG005
// has no walk in the cut
function departedThroughSix(): GraphTables {
  const tables = gfaTables(
    gfa(
      'H\tVN:Z:1.1',
      S(1, 2, 3, 4, 5, 6),
      L([1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 4]),
      W(REFERENCE, 0, 5000, '>1>2>3>4>5'),
      W('HG002#1#chr1', 0, 2000, '>1>2'),
      W('HG002#1#chr1', 3000, 5000, '>4>5'),
      W('HG003#1#chr1', 0, 2000, '>1>2'),
      W('HG003#1#chr1', 3000, 5000, '>4>5'),
      W('HG004#1#chr1', 0, 5000, '>1>2>6>4>5'),
    ),
  )
  const six = tables.nodes.names.indexOf('6')
  const names = ['HG002#1#chr1', 'HG003#1#chr1', 'HG004#1#chr1', 'HG005#1#chr1']
  return {
    ...tables,
    departures: {
      ...departureTable(
        names.map(name =>
          departure({ name, fromSteps: name === 'HG004#1#chr1' }),
        ),
      ),
      offsets: Int32Array.of(0, 1, 2, 3, 4),
      steps: Int32Array.of(six, six, six, six),
      reversed: new Uint8Array(4),
    },
  }
}

test("a node counts each shown walk that takes it as a departure's own step, once, and no walk not shown", () => {
  const graph = graphFromTables(departedThroughSix(), 'cut')
  expect(graph.nodes.find(node => node.name === '6')?.depth).toBe(3)
  expect(
    graph.edges
      .filter(e => e.from === '6+' || e.to === '6+')
      .map(e => [e.from, e.to, e.pathIds]),
  ).toEqual([
    ['2+', '6+', ['HG004#1#chr1', 'HG002#1#chr1', 'HG003#1#chr1']],
    ['6+', '4+', ['HG004#1#chr1', 'HG002#1#chr1', 'HG003#1#chr1']],
  ])
  expect(graph.nodes.find(node => node.name === '2')?.depth).toBe(4)
})

test('a node on fragments lists the walks that step on it', () => {
  const graph = graphFromTables(departedThroughSix(), 'cut')
  const two = graph.nodes.find(node => node.name === '2')!
  expect(walksThrough(graph, two)).toEqual([
    { name: REFERENCE, passes: 1 },
    { name: 'HG002#1#chr1', passes: 1 },
    { name: 'HG003#1#chr1', passes: 1 },
    { name: 'HG004#1#chr1', passes: 1 },
  ])
})

test('a node reached through departures lists each shown walk once, where its own step lies on its contig, and no walk not shown', () => {
  const graph = graphFromTables(departedThroughSix(), 'cut')
  const six = graph.nodes.find(node => node.name === '6')!
  expect(walksThrough(graph, six)).toEqual([
    { name: 'HG004#1#chr1', passes: 1 },
    { name: 'HG002#1#chr1', passes: 1 },
    { name: 'HG003#1#chr1', passes: 1 },
  ])
  expect(six.departureVisits).toEqual([
    { path: 'HG002#1#chr1', sample: 'HG002', start: 2000, strand: '+' },
    { path: 'HG003#1#chr1', sample: 'HG003', start: 2000, strand: '+' },
  ])
})

test("every node's walks are as many as its depth", () => {
  const graph = graphFromTables(departedThroughSix(), 'cut')
  for (const node of graph.nodes) {
    expect([node.name, walksThrough(graph, node).length]).toEqual([
      node.name,
      node.depth,
    ])
  }
})

// HG002 departs through 6 forward, so it takes 2+ to 6+ and 6+ to 4+, not
// the inversion links beside them
test("a departure's own steps take the links of their strands, not another link between the same nodes", () => {
  const tables = gfaTables(
    gfa(
      'H\tVN:Z:1.1',
      S(1, 2, 3, 4, 5, 6),
      L([1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 4]),
      'L\t2\t+\t6\t-\t0M',
      'L\t6\t-\t4\t+\t0M',
      W(REFERENCE, 0, 5000, '>1>2>3>4>5'),
      W('HG002#1#chr1', 0, 2000, '>1>2'),
      W('HG002#1#chr1', 3000, 5000, '>4>5'),
    ),
  )
  const graph = graphFromTables(
    {
      ...tables,
      departures: {
        ...departureTable([departure()]),
        offsets: Int32Array.of(0, 1),
        steps: Int32Array.of(tables.nodes.names.indexOf('6')),
        reversed: new Uint8Array(1),
      },
    },
    'cut',
  )
  expect(
    graph.edges
      .filter(e => e.from === '6+' || e.to === '6+')
      .map(e => [e.from, e.fromStrand, e.to, e.toStrand, e.pathIds]),
  ).toEqual([
    ['2+', '+', '6+', '+', ['HG002#1#chr1']],
    ['6+', '+', '4+', '+', ['HG002#1#chr1']],
    ['2+', '+', '6+', '-', undefined],
    ['4+', '-', '6+', '+', undefined],
  ])
})

// HG002's own steps 6 and 7 break after 6: 6 follows its leave step, 2, and 7
// leads to its rejoin step, 4, and the cut has no link that takes it from 6
// to 7
test("a departure's broken own steps take the links either side of the break, not one across it", () => {
  const tables = gfaTables(
    gfa(
      'H\tVN:Z:1.1',
      S(1, 2, 3, 4, 5, 6, 7),
      L([1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 7], [7, 4]),
      W(REFERENCE, 0, 5000, '>1>2>3>4>5'),
      W('HG002#1#chr1', 0, 2000, '>1>2'),
      W('HG002#1#chr1', 4000, 6000, '>4>5'),
    ),
  )
  const { names } = tables.nodes
  const graph = graphFromTables(
    {
      ...tables,
      departures: {
        ...departureTable([departure({ ownBp: 2000 })]),
        offsets: Int32Array.of(0, 2),
        steps: Int32Array.of(names.indexOf('6'), names.indexOf('7')),
        reversed: new Uint8Array(2),
        breakAt: Int32Array.of(1),
      },
    },
    'cut',
  )
  expect(
    graph.edges
      .filter(e => ['6+', '7+'].includes(e.from))
      .concat(graph.edges.filter(e => e.from === '2+' && e.to === '6+'))
      .map(e => [e.from, e.to, e.pathIds]),
  ).toEqual([
    ['6+', '7+', undefined],
    ['7+', '4+', ['HG002#1#chr1']],
    ['2+', '6+', ['HG002#1#chr1']],
  ])
})

test('a departure at a gap in the assembly gives how many N it holds, then what else the graph lacks there and what is known', () => {
  const at = (ownBp: number, missingBp: number) =>
    departureOwnText({ ownBp, missingBp, nBp: 100 }, 'mm39', 0)
  expect(at(100, 100)).toBe('gap in the assembly (100 N)')
  expect(at(122, 122)).toBe(
    'gap in the assembly (100 N), 22 bp left out of graph',
  )
  expect(at(17_114_000, 17_050_132)).toBe(
    'gap in the assembly (100 N), 17.1 Mb left out of graph, 64 kb of its own',
  )
})

test('a stretch of a walk that holds N is a gap in the assembly and not sequence left out of graph', () => {
  const at = (nBp?: number) =>
    gapParts(1000, 1122, {}, [
      departure({
        hapStart: 1000,
        ownBp: 122,
        missingBp: 122,
        ...(nBp ? { nBp } : {}),
      }),
    ])
  expect(at()).toEqual([{ bp: 122, cause: 'missing' }])
  expect(at(100)).toEqual([{ bp: 122, cause: 'assembly' }])
})
