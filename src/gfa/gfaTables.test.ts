import { readFileSync } from 'node:fs'

import { gfaGraph, gfaTables } from './gfaTables'
import { graphFromTables, graphTablesGFA } from './graphTables'

// A GFA's tables, written back as GFA, read as the same graph
function expectSameGraph(text: string) {
  const tables = gfaTables(text)
  const fromTables = graphFromTables(tables, 'cut')
  const rewritten = gfaGraph(graphTablesGFA(tables), 'cut')
  expect(rewritten).toStrictEqual(fromTables)
  expect([...(rewritten.pathVisits?.keys() ?? [])]).toEqual([
    ...(fromTables.pathVisits?.keys() ?? []),
  ])
}

const gfa = (...lines: (string | string[])[]) => `${lines.flat().join('\n')}\n`

test('a gbz-base cut reads as the text converts', () => {
  expectSameGraph(
    gfa(
      'H\tVN:Z:1.1\tRS:Z:GRCh38',
      'S\t10\tACGT',
      'S\t11\tA',
      'S\t12\tCC',
      'S\t13\tGGGG',
      'L\t10\t+\t11\t+\t0M',
      'L\t10\t+\t12\t+\t0M',
      'L\t11\t+\t13\t+\t0M',
      'L\t12\t+\t13\t+\t0M',
      'L\t13\t-\t10\t-\t0M',
      'W\tGRCh38\t0\tchr6\t100\t109\t>10>11>13',
      'W\tHG002\t1\tCM1.1\t5\t15\t>10>12>13',
      'W\tHG002\t2\tCM2.1\t0\t10\t<13<11<10',
      'W\tHG002\t1\tCM1.1\t40\t49\t>10>11>13',
    ),
  )
})

test('ids that are not plain decimal, undeclared segments and CRLF', () => {
  expectSameGraph(
    [
      'S\t007\tAC\r',
      'S\t7\tA\r',
      'S\tseg_a\t*\tLN:i:30\r',
      'S\t12345678901234567890\tAAA\r',
      'L\t007\t+\t7\t-\t*\r',
      'L\t7\t-\tghost\t+\t*\r',
      'W\tS1\t1\tc\t*\t*\t>007<7>seg_a>12345678901234567890>99\r',
      'W\tS2\t0\tc#x\t3\t*\t<seg_a>7\r',
    ].join('\n'),
  )
})

const overlapped = (...walks: string[]) =>
  gfaGraph(
    gfa(
      ['a', 'b', 'c', 'd'].map(name => `S\t${name}\t*\tLN:i:1000`),
      'L\ta\t+\tb\t+\t500M',
      'L\tb\t+\tc\t+\t0M',
      'L\td\t-\tc\t-\t70M',
      'L\tc\t+\td\t+\t900M',
      'L\ta\t+\td\t+\t*',
      walks,
    ),
  ).walkOverlaps

test('a graph counts the walks that cross an overlapping link, read either way round, and the most bp its first statement shares', () => {
  expect(
    overlapped(
      'W\tref\t0\tchr1\t0\t2500\t>a>b>c>d',
      'W\talt\t1\tc1\t0\t1500\t>a>d',
      'P\tback\td-,c-\t*',
    ),
  ).toEqual({ walks: 2, largestBp: 500 })
  expect(overlapped('P\tback\td-,c-\t*')).toEqual({ walks: 1, largestBp: 70 })
})

test('overlaps no walk crosses go uncounted, as on an assembly graph without walks', () => {
  expect(overlapped()).toBeUndefined()
  expect(overlapped('W\talt\t1\tc1\t0\t1500\t>a>d>b')).toBeUndefined()
})

test("a P line whose name states the range its path spans, overlaps once, sits where a W line's columns put it", () => {
  const placed = (...walks: string[]) => {
    const { paths } = gfaGraph(
      gfa(
        ['a', 'b', 'c', 'd'].map(name => `S\t${name}\t*\tLN:i:1000`),
        'L\ta\t+\tb\t+\t500M',
        'L\tb\t+\tc\t+\t0M',
        'L\td\t-\tc\t-\t70M',
        walks,
      ),
    )
    return paths?.map(({ start, end, contig }) => ({ start, end, contig }))
  }
  const columns = placed(
    'W\tref\t0\tchr1\t10000\t13430\t>a>b>c>d',
    'W\talt\t1\tc1\t5000\t6930\t<d<c',
  )
  expect(columns).toEqual([
    { start: 10000, end: 13430, contig: 'chr1' },
    { start: 5000, end: 6930, contig: 'c1' },
  ])
  for (const range of [
    (start: number, end: number) => `:${start}-${end}`,
    (start: number, end: number) => `[${start}-${end}]`,
  ]) {
    expect(
      placed(
        `P\tref#0#chr1${range(10000, 13430)}\ta+,b+,c+,d+\t*`,
        `P\talt#1#c1${range(5000, 6930)}\td-,c-\t*`,
      ),
    ).toEqual(columns)
  }
})

test('an rGFA keeps its stable coordinates', () => {
  expectSameGraph(readFileSync('test_data/ecoli_rgfa_slice.gfa', 'utf8'))
  expectSameGraph(
    gfa(
      'S\ts1\t*\tLN:i:5\tSN:Z:chr1:1-100\tSO:i:0\tSR:i:0',
      'S\ts2\t*\tLN:i:5\tSN:Z:chr1:1-100',
    ),
  )
})

test('a backbone segment a link first reads reversed is still drawn forward', () => {
  const text = gfa(
    'S\t1\t*\tLN:i:10\tSN:Z:chr1\tSO:i:0\tSR:i:0',
    'S\t2\t*\tLN:i:10\tSN:Z:chr1\tSO:i:10\tSR:i:0',
    'S\t3\t*\tLN:i:5\tSN:Z:alt\tSO:i:0\tSR:i:1',
    'L\t1\t+\t2\t-\t0M',
    'L\t1\t+\t2\t+\t0M',
    'L\t1\t+\t3\t-\t0M',
  )
  expectSameGraph(text)
  expect(graphFromTables(gfaTables(text)).nodes.map(n => n.id)).toEqual([
    '1+',
    '2+',
    '3-',
  ])
})

test('a link stated twice, either way round, is one edge, its first statement', () => {
  const text = gfa(
    'S\t1\tA',
    'S\t2\tC',
    'S\t3\tG',
    'L\t1\t+\t2\t+\t0M',
    'L\t2\t-\t1\t-\t0M',
    'L\t1\t+\t2\t+\t*',
    'L\t2\t+\t3\t-\t0M',
    'L\t3\t+\t2\t-\t0M',
    'L\t1\t+\t2\t-\t0M',
  )
  expectSameGraph(text)
  expect(
    graphFromTables(gfaTables(text)).edges.map(
      e => `${e.from}${e.fromStrand}${e.to}${e.toStrand}`,
    ),
  ).toEqual(['1++2++', '2++3--', '1++2+-'])
})

test('every GFA reads into tables: P lines, GFA2, a segment declared twice, and the tags a drawing reads', () => {
  const base = ['S\t1\tA', 'S\t2\tC', 'L\t1\t+\t2\t+\t0M']
  const graphOf = (extra: string) => gfaGraph(gfa(base, extra))
  expect(graphOf('P\tp1\t1+,2+\t*').paths?.map(p => p.name)).toEqual(['p1'])
  expect(graphOf('S\t1\tG').nodes.map(n => n.name)).toEqual(['1', '2'])
  expect(graphOf('S\t3\tA\tSM:Z:K12.1').nodes[2]!.samples).toEqual(['K12.1'])
  expect(graphOf('S\t3\tA\tdp:i:4').nodes[2]!.depth).toBe(4)
  expect(graphOf('S\t3\t4\t*').nodes[2]!.length).toBe(4)
  expect(graphOf('E\te1\t2+\t1-\t0\t1$\t0\t1\t*').edges).toHaveLength(2)
  expect(graphOf('W\tS1\t1\tc\t0\t2\t>').paths).toBeUndefined()
})

test("a GFA's tables count the segments its reference's walks pass more than once", () => {
  const segments = ['a', 'b', 'c', 'd'].map(
    (id, i) =>
      `S\t${id}\t*\tLN:i:10\tSN:Z:GRCh38#0#chr1\tSO:i:${i * 10}\tSR:i:0`,
  )
  expect(
    gfaTables(
      gfa(
        segments,
        'W\tHG1\t1\tc\t0\t40\t>c>c>d>d',
        'W\tGRCh38\t0\tchr1\t0\t40\t>a>b>a>b>b',
        'W\tGRCh38\t0\tchr1\t50\t70\t>c>d',
        'W\tGRCh38\t0\tchr1\t80\t90\t<c',
      ),
    ).revisited,
  ).toBe(3)
  expect(
    gfaTables(gfa(segments, 'W\tGRCh38\t0\tchr1\t0\t40\t>a>b>c>d')).revisited,
  ).toBe(0)
  expect(gfaTables(gfa(segments)).revisited).toBeNaN()
})

test('a GFA of P lines counts the segments its reference passes more than once as its W lines would', () => {
  const graph = gfaGraph(
    gfa(
      'S\ta\tAAAA',
      'S\tb\tCC',
      'P\tGRCh38#0#chr1\ta+,b+,a-\t*',
      'P\tHG1#1#c\tb+,b+\t*',
    ),
  )
  expect(graph.revisited).toBe(1)
})

test.each(['chr1:100-106', 'grch38#1#chr6:100-106', 'grch38#1#chr6:101-106'])(
  'the P line %s is written back under the name it has',
  name => {
    const text = gfa(
      'S\ta\tACGT',
      'S\tb\tAC',
      'L\ta\t+\tb\t+\t0M',
      `P\t${name}\ta+,b+\t*`,
    )
    expect(graphTablesGFA(gfaTables(text)).split('\n').at(-1)).toBe(
      `P\t${name}\ta+,b+\t*`,
    )
    expectSameGraph(text)
  },
)
