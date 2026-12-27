import { fragmentRuns } from '@gmod/gfa-tabix'

import { foldedCut } from './foldedCut'
import { loadGraph } from './pipeline'
import { departure, toyTables } from './threadFoldGaps.fixture'
import { foldThreadRuns } from './threadFoldRuns'

import type { Departure } from './gfa/departures'
import type { MovedCopy } from './skippedReference'

type Walk = readonly [name: string, steps: string]

interface Read {
  reference?: string
  belowBp?: number
  departures?: Departure[]
  movedCopies?: MovedCopy[]
}

// ref over a to e, 10 kb each, and x, 3 kb off it. A contig's records lie 200 bp apart
const NODES = 'a b c d e x'.split(' ')
const bpOf = (step: string) => (step.endsWith('x') ? 3000 : 10_000)

// What a fold of the cut and a fold of its runs both say of the walks
function said(
  walks: readonly Walk[],
  {
    reference = 'a b c d e',
    belowBp = 1000,
    departures = [],
    movedCopies,
  }: Read = {},
) {
  const at = new Map<string, number>()
  const tables = toyTables(
    NODES,
    [['ref#0#chr', reference] as const, ...walks].map(([name, steps]) => {
      const start = at.get(name) ?? 0
      const end = steps.split(' ').reduce((bp, s) => bp + bpOf(s), start)
      at.set(name, end + 200)
      return [name, start, end, steps] as const
    }),
    departures,
    Object.fromEntries(NODES.map(node => [node, bpOf(node)])),
  )
  const x = NODES.indexOf('x')
  tables.nodes.refs[x] = -1
  tables.nodes.ranks[x] = 1
  tables.walks.refStarts = tables.walks.refStarts!.map((start, k) =>
    tables.walks.steps[k] === x ? Number.NaN : start,
  )
  const graph = loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' })
  const { threadEvents } = foldedCut(graph, belowBp, { movedCopies })
  const runs = fragmentRuns(tables, 'ref#0#chr', [])
  const fold = foldThreadRuns(runs, belowBp, { movedCopies })
  expect(threadEvents).toEqual(fold.folded && fold.events)
  return threadEvents
    ?.map(event => event.label)
    .filter(label => !label.startsWith('walk end'))
}

// h1#1 skips b and c
const SKIPS: Walk = ['h1#1#c1', 'a d e']

test.each<[string, Walk[]]>([
  ['nowhere', []],
  ['on another contig', [['h1#1#c2', 'b c']]],
  ['in part', [['h1#1#c2', 'b']]],
])(
  'a skip is said to be one where its haplotype has the stretch %s',
  (_, more) => {
    expect(said([SKIPS, ...more])).toEqual(['skips 20 kb, 1 haplotype'])
  },
)

test('what a walk adds is said to be added, after what it skips', () => {
  expect(said([['h1#1#c1', 'a b x c d e']])).toEqual(['adds 3 kb, 1 haplotype'])
  expect(said([['h1#1#c1', 'a x d e']])).toEqual([
    'skips 20 kb, adds 3 kb, 1 haplotype',
  ])
})

test('a skip has one label at every zoom, however little is read beside it, and with one end in view', () => {
  const reads: [Walk, Read][] = [
    [SKIPS, { belowBp: 500 }],
    [SKIPS, { belowBp: 19_000 }],
    [['h1#1#c1', 'a d'], { reference: 'a b c d' }],
    [
      ['h1#1#c1', 'a'],
      {
        reference: 'a b',
        departures: [
          departure({
            name: 'h1#1#c1',
            hapStart: 10_000,
            ownBp: 0,
            missingBp: 0,
            leavePos: 10_000,
            rejoinPos: 30_000,
          }),
        ],
      },
    ],
  ]
  const label = 'skips 20 kb, 1 haplotype'
  const listed = (end: number) => ({
    movedCopies: [{ start: 10_000, end, haplotypes: ['h1#1'] }],
  })
  for (const [walk, read] of reads) {
    expect(said([walk], read)).toEqual([label])
    expect(said([walk], { ...read, ...listed(30_000) })).toEqual([
      `${label}; it has as much of its own beside it`,
    ])
    // half of the skip, which is all of it that the last read shows
    expect(said([walk], { ...read, ...listed(20_000) })).toEqual([label])
  }
})

test('given a list, a skip says how many of its haplotypes are on it', () => {
  const walks = ['h1#1#c1', 'h2#1#c1', 'h3#1#c1'].map((name): Walk => [
    name,
    'a d e',
  ])
  const listed = (
    haplotypes: string[],
    [start, end] = [10_000, 30_000],
    belowBp = 1000,
  ) => said(walks, { movedCopies: [{ start, end, haplotypes }], belowBp })
  const label = 'skips 20 kb, 3 haplotypes'
  const one = [`${label}; 1 of them has as much of its own beside it`]
  expect(listed(['h9#1'])).toEqual([label])
  expect(listed(['h2#1'])).toEqual(one)
  expect(listed(['h2#1', 'h3#1'])).toEqual([
    `${label}; 2 of them have as much of their own beside it`,
  ])
  expect(listed(['h1#1', 'h2#1', 'h3#1'])).toEqual([
    `${label}; all of them have as much of their own beside it`,
  ])
  // the stretch holds the skip but for less than the fold draws
  expect(listed(['h2#1'], [10_999, 40_000])).toEqual(one)
  expect(listed(['h2#1'], [11_000, 40_000])).toEqual([label])
  // and more than half of it, however much the fold hides
  expect(listed(['h2#1'], [19_999, 40_000], 15_000)).toEqual(one)
  expect(listed(['h2#1'], [20_000, 40_000], 15_000)).toEqual([label])
})

test('the list says nothing where a walk adds sequence, which can be the copy, or turns the stretch round', () => {
  const movedCopies = [{ start: 10_000, end: 30_000, haplotypes: ['h1#1'] }]
  expect(said([['h1#1#c1', 'a x d e']], { movedCopies })).toEqual([
    'skips 20 kb, adds 3 kb, 1 haplotype',
  ])
  expect(said([['h1#1#c1', 'a -c -b d e']], { movedCopies })).toEqual([
    'inversion 20 kb, 1 haplotype',
  ])
})
