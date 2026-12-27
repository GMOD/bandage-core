import { fragmentRuns } from '@gmod/gfa-tabix'
import { expect, test } from 'vitest'

import { loadGraph } from './pipeline'
import { stepReferenceGaps } from './referenceGaps'
import { foldThreads } from './threadFold'
import { departure, toyTables } from './threadFoldGaps.fixture'
import { foldThreadRuns } from './threadFoldRuns'

import type { ReferenceGaps } from './referenceGaps'

// ref over a to e, 1 kb each, or over a to c alone. h1 goes from the end of a to
// the start of d, h2 the same way read from its other end, and h3 lacks nothing
const whole = toyTables(
  ['a', 'b', 'c', 'd', 'e'],
  [
    ['ref#0#chr', 0, 5000, 'a b c d e'],
    ['h1#1#ctg1', 0, 3000, 'a d e'],
    ['h2#1#ctg1', 0, 3000, '-e -d -a'],
    ['h3#1#ctg1', 0, 5000, 'a b c d e'],
  ],
  [],
)
const oneSide = toyTables(
  ['a', 'b', 'c'],
  [
    ['ref#0#chr', 0, 3000, 'a b c'],
    ['h1#1#ctg1', 0, 1000, 'a'],
    ['h3#1#ctg1', 0, 3000, 'a b c'],
  ],
  [
    departure({
      hapStart: 1000,
      leavePos: 1000,
      rejoinPos: 4000,
      ownBp: 0,
      missingBp: 0,
    }),
  ],
)

function said(
  tables: ReturnType<typeof toyTables>,
  referenceGaps?: ReferenceGaps,
  { belowBp = 600, ownBp = 0 } = {},
) {
  const runs = fragmentRuns(tables, 'ref#0#chr', [])
  // each of h1's and h2's skips, with sequence of their own in its place
  runs.stretches.offBefore = runs.stretches.offBefore.map((_, k) =>
    runs.walks.offsets.includes(k) ? 0 : ownBp,
  )
  const fold = foldThreadRuns(runs, belowBp, { referenceGaps })
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  const labels = fold.events.map(event => event.label)
  // the cut of the same window says the same, where the tables hold all of it
  const cut = foldThreads(
    loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
    belowBp,
    { referenceGaps },
  )
  expect(
    ownBp > 0 || (cut.folded && cut.events.map(event => event.label)),
  ).toEqual(ownBp > 0 || labels)
  return labels
}

test('a walk that skips a gap of the reference is said to lack nothing', () => {
  expect(said(whole)).toEqual(['deletion 2 kb, 2 haplotypes'])
  expect(said(whole, [[1000, 3000]])).toEqual([])
  expect(said(whole, [[2000, 3000]])).toEqual([])
  expect(said(whole, [[1000, 3000]], { ownBp: 1900 })).toEqual([])
})

test('sequence as long as the gap it fills is still said', () => {
  expect(said(whole, [[1000, 3000]], { ownBp: 2000 })).toEqual([
    '2 kb in place of 2 kb, 2 haplotypes',
  ])
})

test('reference under half N is lacked, unless the fold hides its known bases', () => {
  const under = [[2010, 3000]] as const
  expect(said(whole, under)).toEqual(['deletion 2 kb, 2 haplotypes'])
  expect(said(whole, under, { belowBp: 1011 })).toEqual([])
  expect(said(whole, [[4000, 5000]])).toEqual(['deletion 2 kb, 2 haplotypes'])
})

test('a skip with one side in the window goes by the whole of it', () => {
  expect(said(oneSide)).toEqual(['skips 3 kb, 1 haplotype'])
  expect(said(oneSide, [[2500, 4000]])).toEqual([])
  expect(said(oneSide, [[3000, 4000]])).not.toEqual([])
})

// h1 reads b turned round between a and d, and h2 the same from its other end
const turned = toyTables(
  ['a', 'b', 'c', 'd', 'e'],
  [
    ['ref#0#chr', 0, 5000, 'a b c d e'],
    ['h1#1#ctg1', 0, 4000, 'a -b d e'],
    ['h2#1#ctg1', 0, 4000, '-e -d b -a'],
  ],
  [],
)

test('a gap of the reference beside an inversion is not lacked, and the inversion stays', () => {
  expect(said(turned)).toEqual([
    'inversion 1 kb, 2 haplotypes',
    'skips 1 kb, 2 haplotypes',
  ])
  expect(said(turned, [[2000, 3000]])).toEqual(['inversion 1 kb, 2 haplotypes'])
})

test('a walk that the window holds one side of the turn of is left as it is', () => {
  const half = toyTables(
    ['a', 'b', 'c', 'd', 'e'],
    [
      ['ref#0#chr', 0, 5000, 'a b c d e'],
      ['h1#1#ctg1', 0, 3000, '-b d e'],
    ],
    [],
  )
  expect(said(half, [[2000, 3000]])).toEqual(said(half))
})

test('where nobody can say if the reference is N, a skip is said to be one', () => {
  expect(said(whole, 'unread')).toEqual(['skips 2 kb, 2 haplotypes'])
})

test('a wide view with a gap does not read the whole reference for each stretch', () => {
  let reads = 0
  const reference = Array.from({ length: 2000 }, (_, i) => ({
    step: `n${i}`,
    get start() {
      reads++
      return i * 1000
    },
    end: (i + 1) * 1000,
  }))
  // 50 walks that skip every fifth node, one of which is N, so 400 stretches each
  const steps = reference.flatMap(({ step }, i) => (i % 5 === 4 ? [] : [step]))
  const tracks = Array.from({ length: 50 }, () => steps)
  const none = () => new Float64Array(tracks.length)
  const end = () => ({
    kinds: new Uint8Array(tracks.length),
    pos: none(),
    ownBp: none(),
    missingBp: none(),
  })
  const walked = stepReferenceGaps(
    tracks,
    { before: end(), after: end() },
    { reference, lengths: new Map(), drawn: { start: 0, end: 2_000_000 } },
    600,
    [[4000, 5000]],
  )
  expect(walked[0]!.slice(0, 6)).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5'])
  expect(walked[0]).toHaveLength(steps.length + 1)
  expect(reads).toBeLessThan(tracks.length * steps.length * 5)
})
