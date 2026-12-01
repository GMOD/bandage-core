import {
  compactTables,
  cutWindowGFA,
  cutWindowTables,
  nodeLimitError,
} from './gbzWindow'
import { parseGFA } from './gfa-core/index'
import { convertGFAToGraph } from './gfa/gfaConverter'
import { gfaTables } from './gfa/gfaTables'
import { walkRowReadout } from './layout/walkRowDraw'
import { walkRows } from './layout/walkRows'
import { loadGraph } from './pipeline'

import type { CompactSubgraph, GBZBase } from '@gmod/gbz-base'

const tripped = (walkedBp: number) =>
  Object.assign(new Error('Subgraph size limit of 3 nodes exceeded'), {
    name: 'SubgraphLimitError',
    walkedBp,
  })

test('a tripped limit names a zoom from how far the walk got', () => {
  expect(nodeLimitError(tripped(1000), 3, 10_000)?.message).toMatch(
    /zoom in to about 800 bp/,
  )
  expect(nodeLimitError(tripped(0), 3, 10_000)?.message).toMatch(
    /zoom in to about 5,000 bp/,
  )
})

test('a tripped limit is marked as a window too large, not a failure', () => {
  expect(nodeLimitError(tripped(1000), 3, 10_000)).toMatchObject({
    regionTooLarge: true,
    fitsBp: 800,
  })
})

test('an error that is not the node limit passes through', () => {
  expect(nodeLimitError(new Error('network'), 3, 10_000)).toBeUndefined()
})

// handles are 2 * id, plus 1 read in reverse
const fwd = (id: number) => 2 * id
const rev = (id: number) => 2 * id + 1

test("a cut's typed arrays are the tables of the GFA it writes", () => {
  const cut: CompactSubgraph = {
    nodeIds: Int32Array.of(10, 11, 13),
    nodeSequences: ['ACGT', 'A', 'GG'],
    edges: Int32Array.of(fwd(10), fwd(11), fwd(11), rev(13), rev(10), fwd(13)),
    paths: [
      {
        name: 'GRCh38#0#chr6[100-107]',
        weight: undefined,
        cigar: undefined,
        steps: Int32Array.of(fwd(10), fwd(11), rev(13)),
      },
      {
        name: 'HG002#1#CM1.1[5-20]',
        weight: 3,
        cigar: undefined,
        steps: Int32Array.of(fwd(10), fwd(12), rev(99), fwd(12), rev(99)),
      },
    ],
  }
  const gfa = [
    'H\tVN:Z:1.1\tRS:Z:GRCh38',
    'S\t10\tACGT',
    'S\t11\tA',
    'S\t13\tGG',
    'L\t10\t+\t11\t+\t0M',
    'L\t11\t+\t13\t-\t0M',
    'L\t10\t-\t13\t+\t0M',
    'W\tGRCh38\t0\tchr6\t100\t107\t>10>11<13',
    'W\tHG002\t1\tCM1.1\t5\t20\t>10>12<99>12<99\tWT:i:3',
  ].join('\n')
  // a cut cannot count what the reference passes beyond it
  expect(compactTables(cut)).toEqual({
    ...gfaTables(gfa),
    revisited: Number.NaN,
  })
})

// GRCh38 over 10, 11 and 13 from 100, and a haplotype with 12 in 11's place
const replaced: CompactSubgraph = {
  nodeIds: Int32Array.of(10, 11, 12, 13),
  nodeSequences: ['ACGT', 'AAAAAA', 'TTT', 'GG'],
  edges: Int32Array.from(
    [
      [10, 11],
      [11, 13],
      [10, 12],
      [12, 13],
    ].flatMap(([from, to]) => [fwd(from!), fwd(to!)]),
  ),
  paths: [
    {
      name: 'GRCh38#0#chr6[100-112]',
      weight: undefined,
      cigar: undefined,
      steps: Int32Array.of(fwd(10), fwd(11), fwd(13)),
    },
    {
      name: 'HG002#1#CM1.1[5-14]',
      weight: undefined,
      cigar: undefined,
      steps: Int32Array.of(fwd(10), fwd(12), fwd(13)),
    },
  ],
}
const replacedGFA = [
  'H\tVN:Z:1.1\tRS:Z:GRCh38',
  'S\t10\tACGT',
  'S\t11\tAAAAAA',
  'S\t12\tTTT',
  'S\t13\tGG',
  'L\t10\t+\t11\t+\t0M',
  'L\t11\t+\t13\t+\t0M',
  'L\t10\t+\t12\t+\t0M',
  'L\t12\t+\t13\t+\t0M',
  'W\tGRCh38\t0\tchr6\t100\t112\t>10>11>13',
  'W\tHG002\t1\tCM1.1\t5\t14\t>10>12>13',
]

// a database whose every window is the fragments given, each a cut's GFA
const cutsOf = (...fragments: string[][]) =>
  ({
    paths: () => Promise.resolve([]),
    getSubgraphs: () =>
      Promise.resolve(
        fragments.map(lines => ({
          toGFA: () => Promise.resolve(`${lines.join('\n')}\n`),
          toCompactSubgraph: () => replaced,
        })),
      ),
  }) as unknown as GBZBase
const query = { sample: 'GRCh38', contig: 'chr6', haplotype: 0 }
const opts = { context: 0, snarls: 'contained', limit: 100 } as const
const window = { start: 105, end: 109 }

const readouts = (source: Parameters<typeof loadGraph>[0]) => {
  const graph = loadGraph(source, 'cut')
  const bars = walkRows(graph, window)!
  return {
    revisited: graph.revisited,
    rows: bars.rows.map(row => walkRowReadout(row, bars.reference)),
  }
}

test("a window's GFA and its tables call no bp a walk's own, as the cut cannot count the reference's passes past it", async () => {
  const db = cutsOf(replacedGFA)
  const text = await cutWindowGFA(db, query, 100, 112, opts)
  const tables = await cutWindowTables(db, query, 100, 112, opts)
  expect(text.split('\n')[0]).toBe('H\tVN:Z:1.1\tRS:Z:GRCh38\trv:Z:*')
  expect(typeof tables).toBe('object')
  expect(readouts(text)).toEqual(readouts(tables))
  expect(readouts(text)).toEqual({
    revisited: Number.NaN,
    rows: ["3 bp off GRCh38's path in place of GRCh38's 6 bp"],
  })
  expect(convertGFAToGraph(parseGFA(text)).revisited).toBeNaN()
  // the same lines from a file, which is a graph whole
  expect(readouts(replacedGFA.join('\n'))).toEqual({
    revisited: 0,
    rows: ["its own 3 bp in place of GRCh38's 6 bp"],
  })
})

test('a window over two reference fragments states no count either, as tables or as the text they cannot hold', async () => {
  const [header, ...records] = replacedGFA
  const second = [header!, 'S\t20\tCC', 'W\tGRCh38\t0\tchr6\t200\t202\t>20']
  const joined = await cutWindowTables(
    cutsOf(replacedGFA, second),
    query,
    100,
    202,
    opts,
  )
  expect(joined).toMatchObject({ revisited: Number.NaN })
  const untabled = await cutWindowTables(
    cutsOf(
      [
        header!,
        ...records.map(line =>
          line === 'S\t12\tTTT' ? `${line}\tdp:i:4` : line,
        ),
      ],
      second,
    ),
    query,
    100,
    202,
    opts,
  )
  expect(typeof untabled).toBe('string')
  expect(loadGraph(untabled, 'cut').revisited).toBeNaN()
})
