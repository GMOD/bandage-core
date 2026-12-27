import { fragmentRuns } from '@gmod/gfa-tabix'

import { foldedNodeTitle } from './foldedHover'
import { loadGraph } from './pipeline'
import { foldThreads } from './threadFold'
import { departure, toyTables } from './threadFoldGaps.fixture'
import { foldThreadRuns } from './threadFoldRuns'

import type { Departure } from './gfa/departures'
import type { MovedCopies, MovedCopy } from './skippedReference'

type Walk = readonly [name: string, steps: string]

// ref over a to e, 10 kb each, c in three nodes with 900 bp in the middle one,
// and x, 3 kb off it. A contig's records lie 200 bp apart
const NODES = 'a b c1 c2 c3 d e'.split(' ')
const REF = NODES.join(' ')
const LENGTHS: Record<string, number> = { c1: 5000, c2: 900, c3: 4100, x: 3000 }
const bpOf = (steps: string, lengths = LENGTHS) =>
  steps
    .split(' ')
    .reduce((bp, step) => bp + (lengths[step.replace('-', '')] ?? 10_000), 0)

function folded(
  walks: readonly Walk[],
  {
    reference = REF,
    belowBp = 1000,
    departures = [],
    lengths: other = {},
    trimmed = {},
    movedCopies,
  }: {
    reference?: string
    belowBp?: number
    departures?: Partial<Departure>[]
    lengths?: Record<string, number>
    // bp of ref past the read's sides
    trimmed?: { before?: number; after?: number }
    movedCopies?: MovedCopies
  } = {},
) {
  const nodes = [...NODES, 'x']
  const lengths = { ...LENGTHS, ...other }
  const at = new Map<string, number>()
  const tables = toyTables(
    nodes,
    [['ref#0#chr', reference] as const, ...walks].map(([name, steps]) => {
      const start = at.get(name) ?? 0
      const end = start + bpOf(steps, lengths)
      at.set(name, end + 200)
      return [name, start, end, steps] as const
    }),
    departures.map(over => departure({ name: 'h1#1#c1', ...over })),
    Object.fromEntries(nodes.map(node => [node, bpOf(node, lengths)])),
  )
  const paths = walks.length + 1
  tables.walks.trimmedBefore = new Float64Array(paths)
  tables.walks.trimmedAfter = new Float64Array(paths)
  tables.walks.trimmedBefore[0] = trimmed.before ?? 0
  tables.walks.trimmedAfter[0] = trimmed.after ?? 0
  const x = NODES.length
  tables.nodes.refs[x] = -1
  tables.nodes.ranks[x] = 1
  tables.walks.steps.forEach((node, k) => {
    tables.walks.refStarts![k] =
      node === x ? Number.NaN : tables.nodes.starts[node]!
  })
  return [
    foldThreads(
      loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
      belowBp,
      { movedCopies },
    ),
    foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), belowBp, {
      movedCopies,
    }),
  ].map(fold => {
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    return fold
  })
}

// what the folds of a cut and of its runs each say of the reference skipped
function said(walks: readonly Walk[], window?: Parameters<typeof folded>[1]) {
  const [cut, runs] = folded(walks, window).map(({ events }) =>
    events.flatMap(({ lacking, label }) =>
      lacking === undefined ? [] : [label],
    ),
  )
  expect(cut).toEqual(runs)
  return cut
}

// h1#1 skips b and c
const SKIPS: Walk = ['h1#1#c1', 'a d e']

test('reference that no other walk of a haplotype has is deleted, whoever else has it', () => {
  expect(said([SKIPS, ['h1#2#c1', REF]])).toEqual([
    'deletion 20 kb, 1 haplotype',
  ])
})

test('nor does a second copy of what is beside it change that', () => {
  expect(said([['h1#1#c1', 'a a d e']])).toEqual([
    'deletion 20 kb, 1 haplotype',
  ])
})

test.each<[string, Walk[]]>([
  ['another contig', [SKIPS, ['h1#1#c2', 'b c1 c2 c3']]],
  ['another contig, reversed', [SKIPS, ['h1#1#c2', '-c3 -c2 -c1 -b']]],
  ['another pass of the contig', [['h1#1#c1', `a d ${REF.slice(2)}`]]],
  [
    'another contig but for less than the fold draws',
    [SKIPS, ['h1#1#c2', 'b c1 c3']],
  ],
])('it is skipped where the haplotype has it on %s', (_, walks) => {
  expect(said(walks)).toEqual(['skips 20 kb, has it elsewhere, 1 haplotype'])
})

test('where it has some of it, how much is said, and nothing under what the fold draws', () => {
  expect(said([SKIPS, ['h1#1#c2', 'b']])).toEqual([
    'skips 20 kb, has 10 kb of it elsewhere, 1 haplotype',
  ])
  const little: Walk[] = [SKIPS, ['h1#1#c2', 'c2']]
  expect(said(little)).toEqual(['deletion 20 kb, 1 haplotype'])
  expect(said(little, { belowBp: 500 })).toEqual([
    'skips 20 kb, has 900 bp of it elsewhere, 1 haplotype',
  ])
  // half of it is no deletion, though a fold of 12 kb draws neither half
  expect(said([SKIPS, ['h1#1#c2', 'b']], { belowBp: 12_000 })).toEqual([
    'skips 20 kb, has it elsewhere, 1 haplotype',
  ])
})

test('those that lack it are counted first, and then the others together', () => {
  // enough haplotypes as ref that few are in pieces
  const asRef = [1, 2, 3].map((n): Walk => [`r${n}#1#c1`, REF])
  const whole: Walk[] = [
    ['h2#1#c1', 'a d e'],
    ['h2#1#c2', 'b c1 c2 c3'],
  ]
  const part: Walk[] = [
    ['h3#1#c1', 'a d e'],
    ['h3#1#c2', 'b'],
  ]
  expect(said([SKIPS, ...whole, ...asRef])).toEqual([
    'deletion 20 kb, 1 haplotype; 1 more skips it and has it elsewhere',
  ])
  expect(said([SKIPS, ...whole, ...part, ...asRef])).toEqual([
    'deletion 20 kb, 1 haplotype; 2 more skip it and have some of it elsewhere',
  ])
  // where none lacks it, how much they have
  expect(said([...whole, ...part, ...asRef])).toEqual([
    'skips 20 kb, has 10 kb to 20 kb of it elsewhere, 2 haplotypes',
  ])
  // the turn of h4#1 at d leaves it beside b and c, whatever it has of them
  expect(
    said([SKIPS, ['h4#1#c1', 'a -d e'], ['h4#1#c2', 'b'], ...asRef]),
  ).toEqual(['deletion 20 kb, 1 haplotype; 1 more skips it'])
})

test('where the read holds one side, it is skipped', () => {
  expect(
    said([['h1#1#c1', 'a']], {
      reference: 'a b',
      departures: [
        {
          hapStart: 10_000,
          ownBp: 0,
          missingBp: 0,
          leavePos: 10_000,
          rejoinPos: 30_000,
        },
      ],
    }),
  ).toEqual(['skips 20 kb, 1 haplotype'])
})

// b and c are 20 kb, with 10 kb read before them and 20 kb after. At C4 a view of
// chr6:31,990,000-32,035,000 holds the skip and not the copy 12 kb before it
test("where the read ends within the skip's length of it and ref goes on, it is skipped", () => {
  expect(said([SKIPS], { trimmed: { before: 1 } })).toEqual([
    'skips 20 kb, 1 haplotype',
  ])
  expect(said([SKIPS], { trimmed: { after: 1 } })).toEqual([
    'deletion 20 kb, 1 haplotype',
  ])
  expect(said([['h1#1#c1', 'a x d e']], { trimmed: { before: 1 } })).toEqual([
    'skips 20 kb, adds 3 kb, 1 haplotype',
  ])
  // what the read does hold is said all the same
  expect(
    said([SKIPS, ['h1#1#c2', 'b c1 c2 c3']], { trimmed: { before: 1 } }),
  ).toEqual(['skips 20 kb, has it elsewhere, 1 haplotype'])
})

test('where the contig changes strand at one side, it is skipped', () => {
  // beside an inversion of d
  expect(said([['h1#1#c1', 'a -d e']])).toEqual(['skips 20 kb, 1 haplotype'])
  // over two breaks with a turn between them, which the fold does not draw
  expect(
    said(
      [
        ['h1#1#c1', 'a'],
        ['h1#1#c1', '-c2'],
        ['h1#1#c1', 'd e'],
      ],
      {
        departures: [
          {
            hapStart: 10_000,
            leavePos: 10_000,
            rejoinPos: 25_900,
            rejoinReversed: true,
          },
          {
            hapStart: 11_100,
            leavePos: 25_000,
            leaveReversed: true,
            rejoinPos: 30_000,
          },
        ].map(over => ({ ownBp: 200, missingBp: 200, ...over })),
      },
    ),
  ).toEqual(['skips 20 kb, 1 haplotype'])
})

test("a haplotype's own sequence is in place of what it lacks, and else is added", () => {
  const own: Walk = ['h1#1#c1', 'a x d e']
  const title = (walks: Walk[]) => {
    const { graph } = folded(walks)[0]!
    return foldedNodeTitle(
      graph,
      graph.nodes.find(n => n.length === 3000)!,
    )
  }
  expect(said([own])).toEqual(['3 kb in place of 20 kb, 1 haplotype'])
  expect(title([own])).toBe('3,000 bp, in place of ref chr:10,001-30,000')
  const both: Walk[] = [own, ['h1#1#c2', 'b c1 c2 c3']]
  expect(said(both)).toEqual([
    'skips 20 kb, has it elsewhere, adds 3 kb, 1 haplotype',
  ])
  expect(title(both)).toBe('3,000 bp, between ref chr:10,000 and 30,001')
  // what it replaces is under what the fold draws
  const { events } = folded([
    ['h1#1#c1', 'a b c1 x c3 d e'],
    ['h1#1#c2', 'c2'],
  ])[0]!
  expect(events.map(event => event.label)).toContain(
    '3 kb in place of 900 bp, 1 haplotype',
  )
})

// c1 and c2, 5,900 bp, are skipped
test("where one piece of a haplotype's own of the size of what it skips lies beside it, that is said", () => {
  const like: Record<string, number> = { x: 5850 }
  const beside = (steps: string, lengths = like) =>
    said(
      [
        ['h1#1#c1', steps],
        ['r1#1#c1', REF],
      ],
      { lengths },
    )
  const label = ['skips 5.9 kb, has as much of its own beside it, 1 haplotype']
  expect(beside('a b x c3 d e')).toEqual([
    '5.8 kb in place of 5.9 kb, 1 haplotype',
  ])
  // before it, or after, no further off than it is long
  expect(beside('a b c3 x d e')).toEqual(label)
  expect(beside('a b c3 d x e')).toEqual(['deletion 5.9 kb, 1 haplotype'])
  // 2% is 118 bp
  expect(beside('a b c3 x d e', { x: 5780 })).toEqual([
    'deletion 5.9 kb, 1 haplotype',
  ])
  expect(
    said(
      [
        ['h1#1#c1', 'a b c3 x d e'],
        ['h2#1#c1', 'a b c3 d e'],
        ['h3#1#c1', 'a b c3 x d e'],
      ],
      { lengths: like },
    ),
  ).toEqual([
    'deletion 5.9 kb, 1 haplotype; 2 more skip it and have as much of their own beside it',
  ])
})

test('of two blocks read in swapped order, those that skip one and have it on another contig are not counted as lacking it', () => {
  expect(
    said([
      ['h1#1#c1', 'a c1 c2 c3 b d e'],
      ['h2#1#c1', 'a c1 c2 c3 d e'],
      ['h3#1#c1', 'a c1 c2 c3 d e'],
      ['h3#1#c2', 'b'],
    ]),
  ).toEqual([
    'deletion 10 kb, 1 haplotype; swapped with the 10 kb after it, 1 haplotype',
    '10 kb swapped with the 10 kb before it, 1 haplotype',
  ])
})

// What the folds say of every event
function labels(walks: readonly Walk[], window?: Parameters<typeof folded>[1]) {
  const [cut, runs] = folded(walks, window).map(({ events }) =>
    events.map(({ label }) => label),
  )
  expect(cut).toEqual(runs)
  return cut
}

const named = (
  [start, end]: [number, number],
  copies: [number, number][],
): MovedCopy => ({
  start,
  end,
  copies: copies.map(([from, to]) => ({ start: from, end: to })),
  haplotypes: ['h1#1'],
})

// c1 and c2, 5,900 bp, are skipped, and x lies 4,100 bp on
test('given a list, it says who has near by what they skip, and no length does', () => {
  const walks: Walk[] = ['h1#1#c1', 'h2#1#c1'].map(name => [
    name,
    'a b c3 x d e',
  ])
  const list = [named([20_000, 25_900], [])]
  const one =
    'deletion 5.9 kb, 1 haplotype; 1 more skips it and has as much of its own beside it'
  expect(said(walks)).toEqual(['deletion 5.9 kb, 2 haplotypes'])
  expect(said(walks, { movedCopies: list })).toEqual([one])
  const like = { lengths: { x: 5850 } }
  expect(said(walks, like)).toEqual([
    'skips 5.9 kb, has as much of its own beside it, 2 haplotypes',
  ])
  expect(said(walks, { ...like, movedCopies: list })).toEqual([one])
  expect(said(walks, { ...like, movedCopies: [] })).toEqual([
    'deletion 5.9 kb, 2 haplotypes',
  ])
  // it sees past the edges of the read
  expect(said([SKIPS], { trimmed: { before: 1 }, movedCopies: [] })).toEqual([
    'deletion 20 kb, 1 haplotype',
  ])
})

test('one that it names lacks no part of the stretch, however short, and of another that skips under 1 kb the lengths tell', () => {
  const walks: Walk[] = ['h1#1#c1', 'h2#1#c1'].map(name => [
    name,
    'a b c1 c3 x d e',
  ])
  const short = {
    belowBp: 500,
    lengths: { c3: 500 },
    movedCopies: [named([20_000, 26_400], [])],
  }
  expect(said(walks, short)).toEqual([
    'deletion 900 bp, 1 haplotype; 1 more skips it and has as much of its own beside it',
  ])
  expect(
    said(walks, { ...short, lengths: { ...short.lengths, x: 890 } }),
  ).toEqual(['skips 900 bp, has as much of its own beside it, 2 haplotypes'])
})

test('where it has a part of what is skipped, nothing is said of the rest', () => {
  const has = (end: number) =>
    said([SKIPS], { movedCopies: [named([10_000, end], [])] })
  expect(has(20_000)).toEqual(['skips 20 kb, 1 haplotype'])
  // but for less than the fold draws
  expect(has(29_100)).toEqual([
    'skips 20 kb, has as much of its own beside it, 1 haplotype',
  ])
  expect(has(10_900)).toEqual(['deletion 20 kb, 1 haplotype'])
})

test('a copy that the list places is added, and not gained, nor in place of what is skipped there', () => {
  const added: Walk = ['h1#1#c1', REF.replace(' d', ' x d')]
  const at = [named([1_000, 4_000], [[30_000, 30_000]])]
  expect(labels([added])).toEqual(['insertion 3 kb, 1 haplotype'])
  expect(labels([added], { movedCopies: at })).toEqual([
    'adds 3 kb, 1 haplotype',
  ])
  // which is true of another that adds as much there
  expect(labels([added, ['h2#1#c1', added[1]]], { movedCopies: at })).toEqual([
    'adds 3 kb, 2 haplotypes',
  ])
  // elsewhere it is no copy
  expect(
    labels([added], {
      movedCopies: [named([1_000, 4_000], [[31_000, 31_000]])],
    }),
  ).toEqual(['insertion 3 kb, 1 haplotype'])

  const inPlace: Walk[] = [['h1#1#c1', 'a b c1 x c3 d e']]
  const there = { movedCopies: [named([1_000, 4_000], [[25_000, 25_900]])] }
  expect(labels(inPlace)).toEqual(['3 kb in place of 900 bp, 1 haplotype'])
  expect(labels(inPlace, there)).toEqual([
    'skips 900 bp, adds 3 kb, 1 haplotype',
  ])
  const { graph } = folded(inPlace, there)[0]!
  expect(
    foldedNodeTitle(
      graph,
      graph.nodes.find(n => n.length === 3000)!,
    ),
  ).toBe('3,000 bp, between ref chr:25,000 and 25,901')
})

test('nor is it in place of a skip that lies inside the place of the copy, but for less than the fold draws', () => {
  const instead = (...copy: [number, number]) =>
    labels([['h1#1#c1', 'a x d e']], {
      movedCopies: [named([1_000, 4_000], [copy])],
    })
  const added = ['skips 20 kb, adds 3 kb, 1 haplotype']
  const lost = ['3 kb in place of 20 kb, 1 haplotype']
  expect(instead(10_000, 30_000)).toEqual(added)
  expect(instead(10_999, 29_001)).toEqual(added)
  expect(instead(11_000, 30_000)).toEqual(lost)
  expect(instead(10_000, 29_000)).toEqual(lost)
})

test('where a list cannot be read, no haplotype is said to have lost or gained', () => {
  const unread = { movedCopies: 'unread' } as const
  expect(labels([SKIPS], unread)).toEqual(['skips 20 kb, 1 haplotype'])
  expect(labels([['h1#1#c1', 'a x d e']], unread)).toEqual([
    'skips 20 kb, adds 3 kb, 1 haplotype',
  ])
  expect(labels([['h1#1#c1', 'a b x c1 c2 c3 d e']], unread)).toEqual([
    'adds 3 kb, 1 haplotype',
  ])
})
