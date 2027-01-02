import { fragmentRuns } from '@gmod/gfa-tabix'
import { APART_BP } from '@jbrowse/graph-fold'
import { expect, test } from 'vitest'

import { foldedNodeLines } from './foldedHover'
import { loadGraph } from './pipeline'
import { stepReferenceGaps } from './referenceGaps'
import { foldThreads } from './threadFold'
import { departure, toyTables } from './threadFoldGaps.fixture'
import { foldThreadRuns } from './threadFoldRuns'

import type { ReferenceGaps } from './referenceGaps'

// ref over a to e, 1 kb each, or over a to c alone. h1 goes from the end of a to
// the start of d, h2 the same way read from its other end, and h3 skips nothing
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

test('nothing is said of a walk that skips a gap of the reference', () => {
  expect(said(whole)).toEqual(['skips 2 kb, 2 haplotypes'])
  expect(said(whole, [[1000, 3000]])).toEqual([])
  expect(said(whole, [[2000, 3000]])).toEqual([])
  expect(said(whole, [[1000, 3000]], { ownBp: 1900 })).toEqual([])
})

test('sequence as long as the gap it fills is still said', () => {
  expect(said(whole, [[1000, 3000]], { ownBp: 2000 })).toEqual([
    'skips 2 kb, adds 2 kb, 2 haplotypes',
  ])
})

test('a skip under half N is said, unless the fold hides its known bases', () => {
  const under = [[2010, 3000]] as const
  expect(said(whole, under)).toEqual(['skips 2 kb, 2 haplotypes'])
  expect(said(whole, under, { belowBp: 1011 })).toEqual([])
  expect(said(whole, [[4000, 5000]])).toEqual(['skips 2 kb, 2 haplotypes'])
})

test('a skip with one side in the window goes by the whole of it', () => {
  expect(said(oneSide)).toEqual(['skips 3 kb, 1 haplotype'])
  expect(said(oneSide, [[2500, 4000]])).toEqual([])
  expect(said(oneSide, [[3000, 4000]])).not.toEqual([])
})

// h1 leaves at the end of a for base 9000, past the window, and h4 skips b
test('a walk drawn on to a gap counts on no reference that it skips, and is said to be drawn there', () => {
  const tables = toyTables(
    ['a', 'b', 'c', 'd'],
    [
      ['ref#0#chr', 0, 4000, 'a b c d'],
      ['h1#1#ctg1', 0, 1000, 'a'],
      ['h3#1#ctg1', 0, 4000, 'a b c d'],
      ['h4#1#ctg1', 0, 3000, 'a c d'],
    ],
    [
      departure({
        hapStart: 1000,
        leavePos: 1000,
        rejoinPos: 9000,
        ownBp: 0,
        missingBp: 0,
      }),
    ],
  )
  const referenceGaps = [[4500, 9000]] as const
  const runs = foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 600, {
    referenceGaps,
  })
  const cut = foldThreads(
    loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
    600,
    { referenceGaps },
  )
  for (const fold of [runs, cut]) {
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    const { nodes, edges } = fold.graph
    expect(
      nodes.map(({ walkedBy, drawnAcrossBy, depth }) => [
        walkedBy,
        drawnAcrossBy,
        depth,
      ]),
    ).toEqual([
      [['ref', 'h1#1', 'h3#1', 'h4#1'], undefined, 4],
      [['ref', 'h3#1'], ['h1#1'], 2],
      [['ref', 'h3#1', 'h4#1'], ['h1#1'], 3],
    ])
    const nameOf = new Map(nodes.map(({ id, name }) => [id, name]))
    expect(
      edges.map(edge => [
        nameOf.get(edge.from),
        nameOf.get(edge.to),
        edge.passes,
      ]),
    ).toEqual([
      ['a', 'b', 2],
      ['b', 'c~d', 2],
      ['a', 'c~d', 1],
    ])
    expect(fold.events.map(event => event.label)).toEqual([
      'skips 1 kb, 1 of 2 spanning haplotypes',
    ])
    expect(foldedNodeLines(fold.graph, nodes[1]!)).toContain(
      '1 more is drawn through this but skips it, up to a gap in ref',
    )
  }
})

// h1 skips b, most of it N, h4 skips c and d, and h5 skips b and c, which are under
// half N
test('a walk counts on no gap that the read folded away in one of its stretches', () => {
  const tables = toyTables(
    ['a', 'b', 'c', 'd', 'e'],
    [
      ['ref#0#chr', 0, 5000, 'a b c d e'],
      ['h1#1#ctg1', 0, 4000, 'a c d e'],
      ['h3#1#ctg1', 0, 5000, 'a b c d e'],
      ['h4#1#ctg1', 0, 3000, 'a b e'],
      ['h5#1#ctg1', 0, 3000, 'a d e'],
    ],
    [],
  )
  const unfolded = fragmentRuns(tables, 'ref#0#chr', [])
  const { offsets } = unfolded.walks
  const h1 = unfolded.walks.names.findIndex(name => name.startsWith('h1'))
  const k = offsets[h1]!
  // h1 in one stretch over a to e, its skip of b listed as folded away
  const kept = (_: number, i: number) => i !== k + 1
  const stretches = {
    ...unfolded.stretches,
    starts: unfolded.stretches.starts.filter(kept),
    bp: unfolded.stretches.bp
      .map((bp, i) => (i === k ? 5000 : bp))
      .filter(kept),
    against: unfolded.stretches.against.filter(kept),
    offBefore: unfolded.stretches.offBefore.filter(kept),
    loaded: unfolded.stretches.loaded.filter(kept),
  }
  const count = stretches.starts.length
  const folded = {
    ...unfolded,
    walks: {
      ...unfolded.walks,
      offsets: offsets.map((o, p) => (p > h1 ? o - 1 : o)),
    },
    stretches,
    foldedAway: {
      kind: 'changes' as const,
      threshold: 1100,
      apart: APART_BP,
      from: Array.from({ length: count }, (_, i) => (i > k ? 1 : 0)),
      to: Array.from({ length: count }, (_, i) => (i >= k ? 1 : 0)),
      order: [0],
      starts: [1000],
      skippedBp: [1000],
      addedBp: [0],
    },
  }
  const counts = (runs: Parameters<typeof foldThreadRuns>[0]) => {
    const fold = foldThreadRuns(runs, 1100, { referenceGaps: [[1000, 1900]] })
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    return fold.graph.nodes.map(({ walkedBy, drawnAcrossBy }) => [
      walkedBy,
      drawnAcrossBy,
    ])
  }
  expect(counts(folded)).toEqual(counts(unfolded))
  expect(counts(unfolded)[1]).toEqual([['ref', 'h3#1', 'h4#1'], ['h1#1']])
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

test('nothing is said of a gap of the reference beside an inversion, and the inversion stays', () => {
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
  expect(walked.steps[0]!.slice(0, 6)).toEqual([
    'n0',
    'n1',
    'n2',
    'n3',
    'n4',
    'n5',
  ])
  expect(walked.steps[0]).toHaveLength(steps.length + 1)
  expect(reads).toBeLessThan(tracks.length * steps.length * 5)
})
