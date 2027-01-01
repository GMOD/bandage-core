import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { hostedTables } from '../test_data/hosted/hostedTables'
import { isBackbone } from './anchoredNodes'
import { deletionEdges } from './deletionEdges'
import { figureData, laidOutGraph } from './figureData'
import { foldedCut } from './foldedCut'
import { labelledHaplotypes } from './graphLabels'
import { nodeHaplotypes } from './nodeWidths'
import { loadGraph } from './pipeline'
import { cutAtRegion, withSkipsOver } from './regionEdge'
import { departure, toyTables } from './threadFoldGaps.fixture'
import { maxOf, minOf } from './util/minMax'
import { walkHighlight } from './walkHighlight'

import type { Departure } from './gfa/departures'
import type { GfaTables } from './gfa/graphTables'
import type { GraphSpec } from './grammar/spec'
import type { Graph } from './types'

const MHC = readFileSync(
  join(__dirname, '../test_data/hosted/mhc-class2.gfa'),
  'utf8',
)

const drawn = async (source: string | GfaTables, spec: GraphSpec) => {
  const { graph, whole, layout } = await laidOutGraph(source, 'cut', spec)
  return { graph, whole, data: figureData(graph, layout, { spec }) }
}

const ends = (graph: Graph) => {
  const reference = graph.nodes.filter(isBackbone).filter(n => !n.pastEdge)
  return [
    minOf(reference.map(n => n.stable.start)),
    maxOf(reference.map(n => n.stable.start + n.length)),
  ]
}

const texts = (data: Awaited<ReturnType<typeof drawn>>['data']) =>
  data.labels.text
const keyed = (data: Awaited<ReturnType<typeof drawn>>['data']) =>
  data.meta.graphKey.key

// HPRC release 2 at RHD, read for chr1:25,255,001-25,345,000 with 1 kb past
// each end. HG01884#1 reads 25,329,028-25,362,422 backwards, so the read follows
// it 16.4 kb past where the reference, HG00097#1 and HG00099#1 stop
const RHD: GraphSpec = {
  data: { region: 'GRCh38#0#chr1:25255000-25345000' },
  width: 1440,
}

test('the reference is drawn as far as every haplotype was read, and not on along the one that turns past it', async () => {
  const { graph, whole, data } = await drawn(
    hostedTables('rhd-edge').tables,
    RHD,
  )
  expect(ends(whole)).toEqual([25_253_874, 25_362_422])
  expect(ends(graph)).toEqual([25_253_874, 25_346_038])
  // of what lies past, 1 bp for the inversion's link to lead to
  const stubs = graph.nodes.filter(n => n.pastEdge)
  expect(stubs.map(n => [n.stable!.start, n.length])).toEqual([[25_362_392, 1]])
  // and the inversion's rail runs on past the end of the reference drawn
  const lastX = data.nodes.x.reduce((a, b) => Math.max(a, b))
  const rail = data.edges.x0
    .concat(data.edges.x1)
    .reduce((a, b) => Math.max(a, b))
  expect((rail - lastX) * data.meta.scaleX).toBeGreaterThan(20)
  expect(texts(data)).toContainEqual(expect.stringMatching(/^inversion/))
  expect(keyed(data)).toContain('turn')
})

test('no count, length or place changes inside the region', async () => {
  const { graph, whole } = await drawn(hostedTables('rhd-edge').tables, RHD)
  const inside = whole.nodes.filter(
    n => isBackbone(n) && n.stable.start < 25_346_038,
  )
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  expect(inside).toHaveLength(4048)
  for (const node of inside) {
    expect(byId.get(node.id)).toEqual(node)
    expect(nodeHaplotypes(byId.get(node.id)!, graph)).toBe(
      nodeHaplotypes(node, whole),
    )
  }
})

test('a walk that goes past the edge and comes back is a record each side of it, each where it lies on its contig', () => {
  const whole = loadGraph(hostedTables('rhd-edge').tables, 'rhd')
  const graph = cutAtRegion(whole)
  const name = 'HG01884#1#CM086402.1'
  const lengthOf = new Map(whole.nodes.map(n => [n.id, n.length]))
  const before = whole.paths!.find(p => p.name === name)!
  const records = graph.paths!.filter(p => p.name === name)
  expect(records).toHaveLength(2)
  const at = (step: number) =>
    before.start! +
    before.nodeIds.slice(0, step).reduce((bp, id) => bp + lengthOf.get(id)!, 0)
  for (const { start, nodeIds } of records) {
    const first = before.nodeIds.indexOf(nodeIds[0]!)
    expect(start).toBe(at(first))
    expect(before.nodeIds.slice(first, first + nodeIds.length)).toEqual(nodeIds)
  }
  // the others' walks are as read
  expect(graph.paths!.filter(p => p.name !== name)).toEqual(
    whole.paths!.filter(p => p.name !== name),
  )
  // lit, it is one walk with what was left out between
  const lit = walkHighlight(graph, name)!
  expect(lit.route).toHaveLength(2)
  expect(lit.extent!.start).toBe(before.start)
})

// chr1:109,680,001-109,700,000, 2.4 kb short of where the three haplotypes
// that skip GSTM1 from 109,683,912 rejoin the reference, at 109,702,357
test('a skip that ends past the region is drawn as one that never comes down, with how much it skips and who by', async () => {
  const { graph, data } = await drawn(hostedTables('gstm1-edge').tables, {
    data: { region: 'GRCh38#0#chr1:109680000-109700000' },
    width: 1440,
  })
  const skip = graph.nodes.find(n => n.replaces)!
  expect(skip).toMatchObject({
    length: 0,
    depth: 3,
    replaces: { start: 109_683_912, end: 109_702_357 },
    continuesPastRead: 'end',
  })
  expect(nodeHaplotypes(skip, graph)).toBe(3)
  expect(data.nodes.mark).toContain('skip')
  expect(data.tips.node).toEqual([skip.id])
  expect(texts(data)).toContain('skips 18.4 kb')
  expect(keyed(data)).toEqual(expect.arrayContaining(['open-skip', 'line-end']))
})

const lineOf = ({ nodes }: Awaited<ReturnType<typeof drawn>>['data']) => {
  const at = (mark: (m: string) => boolean) =>
    nodes.x.filter((_, i) => mark(nodes.mark[i]!))
  return { skip: at(m => m === 'skip'), all: at(m => m !== 'skip') }
}

// chr1:25,290,001-25,300,000, inside the 70.3 kb that HG00099#1 and HG00126#1
// skip from 25,265,418 to 25,335,744: the cut holds no step of theirs
test.each([[undefined], [1000]])(
  'a skip that starts and ends past the region runs over all of it, down at neither end (folded under %s)',
  async threshold => {
    const { graph, data } = await drawn(hostedTables('rhd-inside').tables, {
      data: { region: 'GRCh38#0#chr1:25290000-25300000' },
      width: 1440,
      ...(threshold ? { transform: [{ type: 'fold', threshold }] } : {}),
    })
    const skip = graph.nodes.find(n => n.replaces)!
    expect(skip).toMatchObject({
      length: 0,
      depth: 2,
      replaces: { start: 25_265_418, end: 25_335_744 },
      continuesPastRead: 'both',
      walkedBy: ['HG00099#1', 'HG00126#1'],
    })
    expect(nodeHaplotypes(skip, graph)).toBe(2)
    expect(
      graph.edges.filter(e => e.from === skip.id || e.to === skip.id),
    ).toEqual([])
    const { skip: line, all } = lineOf(data)
    expect(minOf(line)).toBeCloseTo(minOf(all))
    expect(maxOf(line)).toBeCloseTo(maxOf(all))
    // a tip at each end
    expect(data.tips.node.filter(id => id === skip.id)).toHaveLength(2)
    // of the haplotypes counted, those that take it among them
    expect(texts(data)).toContain(
      threshold ? 'skips 70.3 kb, 2 hap.' : 'skips 70.3 kb',
    )
    expect(labelledHaplotypes(graph).of).toBe(
      graph.threadFold ? graph.threadFold.haplotypes + 2 : 0,
    )
    expect(keyed(data)).toContain('open-skip')
  },
)

// chr6:32,510,001-32,600,000 of the release 2 rGFA, where a skip of 86,041 bp
// starts at 32,486,343, 24 kb left of the region, and the last segments run on
// to 32,617,326
const AT_MHC = 'GRCh38#0#chr6:32510000-32600000'

test('a skip that starts left of the region does not start in it, and end nodes are cut at the edge', async () => {
  const { graph, data } = await drawn(MHC, {
    data: { region: AT_MHC },
    width: 1440,
  })
  expect(ends(graph)).toEqual([32_510_000, 32_600_000])
  expect(
    deletionEdges(graph).filter(
      ({ start, end }) => start < 32_510_000 || end > 32_600_000,
    ),
  ).toEqual([])
  expect(
    graph.nodes.flatMap(n => (n.replaces ? [n.replaces] : [])),
  ).toContainEqual({ start: 32_486_343, end: 32_572_384 })
  expect(texts(data)).toContain('skips 86 kb')
  expect(texts(data)).not.toContain('86 kb')
  // the widths of the nodes are all one, which the key does not list
  expect(keyed(data)).not.toContain('width')
})

test.each([[undefined], [1000]])(
  'with no walks too, a skip past both ends of the region lands on neither (folded under %s)',
  async threshold => {
    const { graph, data } = await drawn(MHC, {
      data: { region: 'GRCh38#0#chr6:32520000-32560000' },
      width: 1440,
      ...(threshold ? { transform: [{ type: 'fold', threshold }] } : {}),
    })
    expect(ends(graph)).toEqual([32_520_000, 32_560_000])
    expect(graph.nodes.filter(n => n.pastEdge)).toEqual([])
    expect(
      graph.nodes.filter(n => n.continuesPastRead === 'both'),
    ).toMatchObject([{ replaces: { start: 32_486_343, end: 32_572_384 } }])
    expect(texts(data)).toContain('skips 86 kb')
  },
)

test('the bp a spec states to keep past the region are drawn', async () => {
  const { graph } = await drawn(MHC, {
    data: { region: AT_MHC, context: 2000 },
  })
  expect(ends(graph)).toEqual([32_508_000, 32_602_000])
})

test('a folded graph ends the same way', async () => {
  const { graph, data } = await drawn(MHC, {
    data: { region: AT_MHC },
    transform: [{ type: 'fold', threshold: 1000 }],
    width: 1440,
  })
  expect(ends(graph)).toEqual([32_510_000, 32_600_000])
  expect(texts(data)).toContain('skips 86 kb')
})

const s = (name: string, start: number, length: number, rank = 0) =>
  `S\t${name}\t*\tLN:i:${length}\tSN:Z:${rank ? name : 'chr'}\tSO:i:${start}\tSR:i:${rank}`
const l = (from: string, to: string, strands = '++') =>
  `L\t${from}\t${strands[0]}\t${to}\t${strands[1]}\t0M`
const ROW = ['a', 'b', 'c', 'd', 'e']
const row = [
  ...ROW.map((name, i) => s(name, i * 1000, 1000)),
  ...ROW.slice(1).map((name, i) => l(ROW[i]!, name)),
]
const toy = (...lines: string[]) =>
  loadGraph([...row, ...lines].join('\n'), 't')
const names = (graph: Graph) => graph.nodes.map(n => n.name)
type Region = Parameters<typeof cutAtRegion>[1] & {}

test('nothing past the region, and the graph is handed back as it was', () => {
  const graph = toy()
  expect(cutAtRegion(graph)).toBe(graph)
  expect(cutAtRegion(graph, { start: 0, end: 5000 })).toBe(graph)
  expect(cutAtRegion(graph, { start: 9000, end: 9500 })).toBe(graph)
  const once = cutAtRegion(graph, { start: 1500, end: 3500 })
  expect(names(once)).toEqual(['b', 'c', 'd'])
  // a segment cut back turns no link of its own into a skip
  expect(deletionEdges(once)).toEqual([])
  expect(cutAtRegion(once, { start: 1500, end: 3500 })).toBe(once)
})

test('the edge is where the reference is stepped, wherever its walk says it starts', () => {
  // the segments are tagged from 0, and the walk line counts from 700,000
  const walked = (reference: string) =>
    loadGraph(
      [
        ...row,
        `W\tR\t0\tchr\t700000\t703000\t${reference}`,
        'W\tA\t1\tchr\t0\t5000\t>a>b>c>d>e',
      ]
        .join('\n')
        .replaceAll('SN:Z:chr\t', 'SN:Z:R#0#chr\t'),
      't',
    )
  const whole = walked('>a>b>c>d>e')
  expect(cutAtRegion(whole)).toBe(whole)
  expect(names(cutAtRegion(walked('>a>b>c')))).toEqual(['a', 'b', 'c'])
})

test('an allele with an end past the edge has the tip there, and one all past it is left out', () => {
  const graph = cutAtRegion(
    toy(
      s('in', 0, 700, 1),
      l('b', 'in'),
      l('in', 'e'),
      s('gone', 0, 700, 1),
      l('d', 'gone'),
      l('gone', 'e'),
      s('at', 0, 700, 1),
      l('c', 'at'),
      l('at', 'd'),
    ),
    { start: 0, end: 3500 },
  )
  expect(names(graph)).toEqual(['a', 'b', 'c', 'd', 'in', 'at'])
  expect(graph.nodes.find(n => n.name === 'in')).toMatchObject({
    continuesPastRead: 'end',
    landsPast: [4000],
  })
})

test('an allele too small to draw, in place of reference past the edge, is the skip it leaves', () => {
  const graph = cutAtRegion(
    toy(s('x', 0, 5, 1), l('b', 'x'), l('x', 'e')),
    { start: 0, end: 3500 },
    { smallBp: 100 },
  )
  expect(names(graph)).not.toContain('x')
  expect(graph.nodes.at(-1)!.replaces).toEqual({ start: 2000, end: 4000 })
})

test('a turn, or a jump back, that leads past the edge keeps the end it leads to as a stub', () => {
  const turned = cutAtRegion(toy(l('b', 'e', '+-')), { start: 0, end: 3500 })
  expect(turned.nodes.find(n => n.name === 'e')).toMatchObject({
    length: 1,
    pastEdge: true,
    stable: { start: 4000 },
    unclipped: { start: 4000, length: 1000 },
  })
  // joined to the drawing as the reference runs on into it: apart, it is laid
  // out below, and a view inside a long inversion has no arrow
  expect(
    turned.edges.map(e =>
      [e.from, e.to]
        .map(id => turned.nodes.find(n => n.id === id)!.name)
        .join('>'),
    ),
  ).toContain('d>e')
  const back = cutAtRegion(toy(l('e', 'c')), { start: 0, end: 3500 })
  expect(names(back)).toContain('e')
})

// A way from a place on the reference before the region to one after it, in a
// graph with no walks. Only a link is a skip over all of the region: nothing
// says of a piece off the reference whether it is sequence or a gap in an
// assembly, nor that any haplotype takes two pieces one after the other. At
// dog chr14:2,047,732 a piece of 119 bp, 100 of them N and none of them in the
// graph, stood over "skips 592 kb", and at rice chr11:28,982,169 one of 103 kb
// over "skips 99.9 kb"
const WAYS: [string, number, string[]][] = [
  ['a link', 0, [l('a', 'e')]],
  ['one piece', 300, [s('x', 0, 300, 1), l('a', 'x'), l('x', 'e')]],
  [
    'two pieces, one read backwards',
    500,
    [
      s('x', 0, 300, 1),
      s('y', 0, 200, 2),
      l('a', 'x'),
      l('x', 'y', '+-'),
      l('y', 'e', '-+'),
    ],
  ],
]
const oversOf = (graph: Graph, region: Region, smallBp?: number) =>
  cutAtRegion(graph, region, smallBp === undefined ? {} : { smallBp })
    .nodes.filter(n => n.continuesPastRead === 'both' && n.replaces)
    .map(n => n.replaces)
const REGIONS = [
  { start: 1500, end: 3500 },
  { start: 1000, end: 4000 },
]

test('a link over all of the region is a skip that runs over all of the drawing, folded or not', () => {
  const graph = loadGraph([row, WAYS[0]![2]].flat().join('\n'), 't')
  for (const region of REGIONS) {
    expect(oversOf(graph, region)).toEqual([{ start: 1000, end: 4000 }])
    expect(oversOf(graph, region, 1000)).toEqual([{ start: 1000, end: 4000 }])
  }
})

test.each(WAYS.slice(1))(
  'a way over all of the region by %s with %s bp of its own is no skip, whatever is folded',
  (_, own, lines) => {
    const graph = loadGraph([row, lines].flat().join('\n'), 't')
    for (const region of REGIONS) {
      for (const smallBp of [undefined, 1, own, own + 1, 10_000]) {
        expect(oversOf(graph, region, smallBp)).toEqual([])
      }
    }
    // with its feet on the very edge it is kept, as the allele it is
    expect(names(cutAtRegion(graph, REGIONS[1]))).toContain('x')
  },
)

test('an allele that meets the reference inside the region, or past one edge of it alone, is no skip over it', () => {
  for (const [from, to] of [
    ['a', 'd'],
    ['b', 'e'],
    ['d', 'e'],
  ] as const) {
    const cut = cutAtRegion(toy(s('x', 0, 300, 1), l(from, 'x'), l('x', to)), {
      start: 1500,
      end: 3500,
    })
    expect(cut.nodes.some(n => n.continuesPastRead === 'both')).toBe(false)
  }
})

// A haplotype the cut holds no step of between two places on the reference is
// drawn as skipping all of it where the walk file states a skip and nothing
// more: a jump forward, all of its own sequence in the graph, and that sequence
// what the fold leaves out. At human chr21:15,360,271 HG00253#2 stood over
// "skips 1.27 Mb", all of it sequence the graph lacks, which is not known to be
// skipped
const RECORDS: Parameters<typeof toyTables>[1] = [
  ['ref#0#chr', 0, 6000, 'a b c d e f'],
  ['h2#1#ctg1', 0, 6000, 'a b c d e f'],
]
const over = (
  stated: Partial<Departure>[],
  belowBp: number,
  gaps: [number, number][] = [],
) => {
  const tables = toyTables(
    ['a', 'b', 'c', 'd', 'e', 'f'],
    RECORDS,
    stated.map(o =>
      departure({
        name: 'h1#1#ctg1',
        hapStart: 1000,
        ownBp: 0,
        missingBp: 0,
        leavePos: 0,
        rejoinPos: 6000,
        ...o,
      }),
    ),
  )
  const graph = loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' })
  return withSkipsOver(graph, graph, belowBp, gaps)
    .nodes.filter(n => n.length === 0 && n.replaces)
    .map(n => [n.replaces, n.depth, n.walkedBy])
}
const SKIPPED = [[{ start: 0, end: 6000 }, 1, ['h1#1']]]

test.each<[string, Partial<Departure>, number, boolean]>([
  ['carries nothing of its own, nothing folded', {}, 0, true],
  ['carries a base of its own, nothing folded', { ownBp: 1 }, 0, false],
  ['carries less than the fold draws', { ownBp: 99 }, 100, true],
  ['carries as much as the fold draws', { ownBp: 100 }, 100, false],
  ['carries as much as it stands over', { ownBp: 6000 }, 100, false],
  [
    'carries little, some of it sequence the graph lacks',
    { ownBp: 50, missingBp: 20 },
    100,
    false,
  ],
  [
    'carries only sequence the graph lacks',
    { ownBp: 6000, missingBp: 6000 },
    100,
    false,
  ],
  ['comes back turned round', { rejoinReversed: true }, 100, false],
  ['jumps back', { leavePos: 6000, rejoinPos: 0 }, 100, false],
  ['leaves inside the region', { leavePos: 1000 }, 100, false],
  ['comes back inside the region', { rejoinPos: 5000 }, 100, false],
  ['has steps in the cut', { name: 'h2#1#ctg1' }, 100, false],
  ['skips as much as the fold draws', {}, 6000, true],
  ['skips less than the fold draws', {}, 6001, false],
])(
  'a haplotype that %s is drawn as skipping all of the region, or not',
  (_, stated, belowBp, skips) => {
    expect(over([stated], belowBp)).toEqual(skips ? SKIPPED : [])
  },
)

// AMY1's line said 382 haplotypes, which were 247 of them counted once for
// each contig that takes the skip
test('a haplotype that skips all of the region by two of its contigs is counted once', () => {
  expect(over([{}, { name: 'h1#1#ctg2' }, { name: 'h3#2#ctg1' }], 100)).toEqual(
    [[{ start: 0, end: 6000 }, 2, ['h1#1', 'h3#2']]],
  )
  // and once where two skips a fold draws as one are merged
  expect(
    over(
      [{}, { name: 'h1#1#ctg2', leavePos: -50 }, { name: 'h3#2#ctg1' }],
      100,
    ),
  ).toEqual([[{ start: 0, end: 6000 }, 2, ['h1#1', 'h3#2']]])
})

test('a haplotype whose record holds no step of the cut is drawn as skipping all of the region', () => {
  const tables = toyTables(['a', 'b', 'c', 'd', 'e', 'f'], RECORDS, [
    departure({ ownBp: 0, missingBp: 0, rejoinPos: 6000 }),
  ])
  const graph = loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' })
  const read = {
    ...graph,
    paths: [...graph.paths!, { name: 'h1#1#ctg1', nodeIds: [] }],
  }
  expect(
    withSkipsOver(graph, read, 100).nodes.flatMap(n => n.replaces ?? []),
  ).toEqual([{ start: 0, end: 6000 }])
})

// Where the reference is N nothing is said of who lacks it, as a fold draws a
// walk over a gap in the reference on it: at human chr1:223,558,935 463
// haplotypes stood over "skips 50 kb", all of it N in GRCh38
test.each<[string, [number, number][], boolean]>([
  ['no N', [], true],
  ['N for under half of it', [[1000, 3999]], true],
  ['N for half of it', [[1000, 4000]], false],
  ['N for all of it', [[0, 6000]], false],
])(
  'a skip over all of the region, of reference with %s, is drawn or not',
  (_, gaps, skips) => {
    expect(over([{}], 100, gaps)).toEqual(skips ? SKIPPED : [])
  },
)

test('a fold of a cut is given the runs of N its skips over all of the region are held to', () => {
  const tables = toyTables(['a', 'b', 'c', 'd', 'e', 'f'], RECORDS, [
    departure({
      name: 'h1#1#ctg1',
      hapStart: 1000,
      ownBp: 0,
      missingBp: 0,
      leavePos: 0,
      rejoinPos: 6000,
    }),
  ])
  const graph = loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' })
  const overs = (referenceGaps: [number, number][]) => {
    const cut = foldedCut(graph, 100, { referenceGaps })
    expect(cut.foldedBelowBp).toBe(100)
    return cut.graph.nodes.filter(n => n.replaces).map(n => n.replaces)
  }
  expect(overs([])).toEqual([{ start: 0, end: 6000 }])
  expect(overs([[0, 6000]])).toEqual([])
})

// The same rule for a skip with one foot in the region, where nothing is
// folded: h1 steps a and b and leaves at 2,000 for a place past all that was
// read. A drawing that leaves out what is too small to show (smallBp) is no
// fold, and shows each step the cut holds
const pastEnd = (o: Partial<Departure>, ownSteps = 0) => {
  const tables = toyTables(
    ['a', 'b', 'c', 'd', 'e', 'f', 'x'],
    [...RECORDS, ['h1#1#ctg1', 0, 2000, 'a b']],
    [
      departure({
        name: 'h1#1#ctg1',
        hapStart: 2000,
        ownBp: 0,
        missingBp: 0,
        leavePos: 2000,
        rejoinPos: 9000,
        ...o,
      }),
    ],
    { x: 0 },
  )
  tables.nodes.ranks[6] = 1
  const graph = loadGraph(
    {
      ...tables,
      departures: {
        ...tables.departures,
        offsets: Int32Array.from([0, ownSteps]),
        steps: Int32Array.from({ length: ownSteps }, () => 6),
        reversed: new Uint8Array(ownSteps),
      },
    },
    'cut',
    { referencePath: 'ref#0#chr' },
  )
  return [undefined, 500].map(smallBp =>
    cutAtRegion(graph, undefined, { smallBp })
      .nodes.filter(n => n.length === 0 && n.replaces)
      .map(n => [n.replaces, n.continuesPastRead]),
  )
}
const PAST = [[{ start: 2000, end: 9000 }, 'end']]

test.each<[string, Partial<Departure>, number, boolean]>([
  ['carries nothing of its own', {}, 0, true],
  ['carries sequence of its own too small to show', { ownBp: 300 }, 0, false],
  [
    'carries sequence the graph lacks',
    { ownBp: 300, missingBp: 300 },
    0,
    false,
  ],
  ['comes back turned round', { rejoinReversed: true }, 0, false],
  ['has a step of its own in the cut, of no bp', {}, 1, false],
])(
  'a haplotype that leaves the region by its end and %s is drawn as skipping past it, or not',
  (_, stated, ownSteps, skips) => {
    expect(pastEnd(stated, ownSteps)).toEqual(skips ? [PAST, PAST] : [[], []])
  },
)

// and for a skip over all of it: h1 has no step in the cut
test.each<[string, Partial<Departure>, boolean]>([
  ['carries nothing of its own', {}, true],
  ['carries sequence of its own too small to show', { ownBp: 300 }, false],
])(
  'with nothing folded, a haplotype that %s is drawn as skipping all of the region, or not',
  (_, stated, skips) => {
    const tables = toyTables(['a', 'b', 'c', 'd', 'e', 'f'], RECORDS, [
      departure({
        name: 'h1#1#ctg1',
        hapStart: 1000,
        ownBp: 0,
        missingBp: 0,
        leavePos: -1000,
        rejoinPos: 7000,
        ...stated,
      }),
    ])
    const graph = loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' })
    for (const smallBp of [undefined, 500]) {
      expect(
        cutAtRegion(graph, undefined, { smallBp })
          .nodes.filter(n => n.length === 0 && n.replaces)
          .map(n => [n.replaces, n.depth, n.walkedBy]),
      ).toEqual(skips ? [[{ start: -1000, end: 7000 }, 1, ['h1#1']]] : [])
    }
  },
)
