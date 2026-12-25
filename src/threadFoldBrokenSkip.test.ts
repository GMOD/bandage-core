import { fragmentRuns } from '@gmod/gfa-tabix'

import { figureSvg } from './figure'
import { layoutModeByValue } from './layoutModes'
import { loadGraph } from './pipeline'
import { foldThreads } from './threadFold'
import { departure, toyTables } from './threadFoldGaps.fixture'
import { foldThreadRuns } from './threadFoldRuns'

import type { Departure } from './gfa/departures'
import type { ThreadEvent } from './threadFold'

// ref over a to e, 1 kb each. h1's contig leaves the end of a for the start of d
// across 300 bp its walk records lack, which skips b and c
const skip = (
  over: Partial<Departure> = {},
  nodes = ['a', 'b', 'c', 'd', 'e'],
) =>
  toyTables(
    nodes,
    [
      ['ref#0#chr', 0, nodes.length * 1000, nodes.join(' ')],
      ['h1#1#ctg1', 50_000, 51_000, 'a'],
      ...(nodes.includes('d')
        ? [['h1#1#ctg1', 51_300, 53_300, 'd e'] as const]
        : []),
    ],
    [departure({ hapStart: 51_000, leavePos: 1000, rejoinPos: 3000, ...over })],
  )
const PAST = ['a', 'b', 'c']

const deletions = (events: readonly ThreadEvent[]) =>
  events
    .filter(
      e => e.kind === 'deletion' && e.paths.some(p => p.startsWith('h1#1')),
    )
    .map(e => `${e.refStart}-${e.refEnd}`)

// the deletions of h1 a fold under 600 bp of the cut names, and of its runs
function drawn(tables: ReturnType<typeof skip>) {
  const cut = foldThreads(
    loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
    600,
  )
  const runs = foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 600)
  if (!cut.folded || !runs.folded) {
    throw new Error('not folded')
  }
  return {
    cut: deletions(cut.events),
    runs: deletions(runs.events),
    breaks: [
      cut.graph.threadFold?.breaks ?? [],
      runs.graph.threadFold?.breaks ?? [],
    ],
    gaps: [
      cut.graph.threadFold?.gaps?.length ?? 0,
      runs.graph.threadFold?.gaps?.length ?? 0,
    ],
  }
}

const NONE = { cut: [], runs: [], breaks: [[], []], gaps: [0, 0] }
const SKIPPED = { ...NONE, cut: ['1000-3000'], runs: ['1000-3000'] }
// no deletion, and h1 breaks off at each base for the 300 bp the graph lacks
const stopsAt = (...bases: number[]) => {
  const breaks = bases.map(at => ({ haplotype: 'h1#1', at, missingBp: 300 }))
  return { ...NONE, breaks: [breaks, breaks] }
}

test('reference skipped across a break between two alignments is no deletion', () => {
  expect(drawn(skip())).toEqual(stopsAt(1000, 3000))
})

test('one that a single alignment steps over is', () => {
  const tables = toyTables(
    ['a', 'b', 'c', 'd', 'e'],
    [
      ['ref#0#chr', 0, 5000, 'a b c d e'],
      ['h1#1#ctg1', 50_000, 53_000, 'a d e'],
    ],
    [],
  )
  expect(drawn(tables)).toEqual(SKIPPED)
})

// h1 goes from a to c over b, `bp` long, across a break, read either way
const across = (bp: number, against: boolean) =>
  toyTables(
    ['a', 'b', 'c'],
    [
      ['ref#0#chr', 0, 2000 + bp, 'a b c'],
      ['h1#1#ctg1', 50_000, 51_000, against ? '-c' : 'a'],
      ['h1#1#ctg1', 51_300, 52_300, against ? '-a' : 'c'],
    ],
    [
      departure({
        hapStart: 51_000,
        leavePos: against ? 1000 + bp : 1000,
        leaveReversed: against,
        rejoinPos: against ? 1000 : 1000 + bp,
        rejoinReversed: against,
      }),
    ],
    { b: bp },
  )

const threadsOf = (tables: ReturnType<typeof toyTables>) =>
  [
    foldThreads(loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }), 600),
    foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 600),
  ].map(fold =>
    fold.folded
      ? (fold.graph.paths ?? []).filter(p => p.name.startsWith('h1#1')).length
      : 0,
  )

test.each([false, true])(
  'a break that skips any reference leaves the contig in two threads, read reversed: %s',
  against => {
    for (const bp of [1, 599, 600]) {
      expect(threadsOf(across(bp, against))).toEqual([2, 2])
    }
  },
)

test('one that skips none leaves it one thread', () => {
  expect(threadsOf(skip({ rejoinPos: 1000 }, ['a', 'd', 'e']))).toEqual([1, 1])
})

test('a skip over what a graph clipped out of the contig is none, however long that is', () => {
  // the contig's records, `bp` apart, under a fold of 20 kb
  const clipped = (bp: number) => {
    const tables = toyTables(
      ['a', 'b', 'c'],
      [
        ['ref#0#chr', 0, 130_000, 'a b c'],
        ['h1#1#ctg1', 0, 40_000, 'a'],
        ['h1#1#ctg1', 40_000 + bp, 80_000 + bp, 'c'],
      ],
      [
        departure({
          hapStart: 40_000,
          ownBp: bp,
          missingBp: bp,
          leavePos: 40_000,
          rejoinPos: 90_000,
        }),
      ],
      { a: 40_000, b: 50_000, c: 40_000 },
    )
    const cut = foldThreads(
      loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
      20_000,
    )
    const runs = foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 20_000)
    if (!cut.folded || !runs.folded) {
      throw new Error('not folded')
    }
    return [cut, runs].map(fold => ({
      deletions: deletions(fold.events),
      missing: fold.graph.threadFold?.breaks?.map(b => b.missingBp),
    }))
  }
  for (const bp of [1, 9999, 10_000, 19_999]) {
    const stopped = { deletions: [], missing: [bp, bp] }
    expect(clipped(bp)).toEqual([stopped, stopped])
  }
})

test('ends stated against another sequence than the one drawn are not read', () => {
  const graph = loadGraph(skip(), 'cut', { referencePath: 'ref#0#chr' })
  const paths = graph.paths?.map(path =>
    path.ends
      ? { ...path, ends: { ...path.ends, refName: 'ref#0#other' } }
      : path,
  )
  const fold = foldThreads({ ...graph, paths }, 600)
  expect(fold.folded && deletions(fold.events)).toEqual(SKIPPED.cut)
})

test('it is judged whole, so one that runs past the window is none at either end', () => {
  expect(drawn(skip({ rejoinPos: 900_000 }, PAST))).toEqual(stopsAt(1000))
  expect(
    drawn(
      toyTables(
        PAST,
        [
          ['ref#0#chr', 0, 3000, 'a b c'],
          ['h1#1#ctg1', 51_300, 52_300, 'c'],
        ],
        [departure({ hapStart: 51_000, leavePos: -900_000, rejoinPos: 2000 })],
      ),
    ),
  ).toEqual(stopsAt(2000))
})

test('one that a single alignment steps over is still drawn where it runs past the window', () => {
  const kept = drawn(skip({ rejoinPos: 900_000, ownBp: 0, missingBp: 0 }, PAST))
  expect(kept.cut).toEqual(['1000-3000'])
  expect(kept.runs).toEqual(kept.cut)
})

test('nor where less than the threshold of it is in view', () => {
  expect(
    drawn(
      toyTables(
        ['b', 'a', 'c'],
        [
          ['ref#0#chr', 0, 2500, 'b a c'],
          ['h1#1#ctg1', 50_000, 52_000, 'b a'],
        ],
        [departure({ hapStart: 52_000, leavePos: 2000, rejoinPos: 900_000 })],
        { c: 500 },
      ),
    ),
  ).toEqual(NONE)
})

// the same graph with the nodes of `names` stored on the other strand, so the
// reference and every walk step them the other way round
function stored(tables: ReturnType<typeof skip>, names: readonly string[]) {
  const turned = new Set(names.map(name => tables.nodes.names.indexOf(name)))
  const { nodes, links, walks } = tables
  return {
    ...tables,
    nodes: {
      ...nodes,
      reversed: Uint8Array.from(nodes.names, (_, i) => (turned.has(i) ? 1 : 0)),
    },
    links: {
      ...links,
      strands: links.strands.map(
        (strands, k) =>
          strands ^
          (turned.has(links.from[k]!) ? 1 : 0) ^
          (turned.has(links.to[k]!) ? 2 : 0),
      ),
    },
    walks: {
      ...walks,
      reversed: walks.reversed.map(
        (reversed, k) => reversed ^ (turned.has(walks.steps[k]!) ? 1 : 0),
      ),
    },
  }
}

test('nodes the reference reads reversed change nothing', () => {
  for (const names of [['a'], ['d'], ['a', 'd'], ['a', 'b', 'c', 'd', 'e']]) {
    expect(drawn(stored(skip(), names))).toEqual(stopsAt(1000, 3000))
  }
})

// h1 reads the reference reversed on either side of the skip: from e and d to a
const reversedSkip = toyTables(
  ['a', 'b', 'c', 'd', 'e'],
  [
    ['ref#0#chr', 0, 5000, 'a b c d e'],
    ['h1#1#ctg1', 50_000, 52_000, '-e -d'],
    ['h1#1#ctg1', 52_300, 53_300, '-a'],
  ],
  [
    departure({
      hapStart: 52_000,
      leavePos: 3000,
      leaveReversed: true,
      rejoinPos: 1000,
      rejoinReversed: true,
    }),
  ],
)

test('it holds for a contig that reads the reference reversed', () => {
  expect(drawn(reversedSkip)).toEqual(stopsAt(3000, 1000))
})

test('where the graph lacks the threshold or more past the skip, or the assembly has a gap there, that is still said', () => {
  const past = (over: Partial<Departure>) =>
    drawn(skip({ rejoinPos: 900_000, ...over }, PAST))
  const lacking = past({ ownBp: 700, missingBp: 700 })
  expect(lacking.cut).toEqual([])
  expect(lacking.breaks.map(b => b.length)).toEqual([1, 1])
  const gap = past({ nBp: 100 })
  expect(gap.cut).toEqual([])
  expect(gap.gaps).toEqual([1, 1])
})

test('an inversion beside a break is not taken for a skip where the reference reads a node reversed', () => {
  const tables = stored(
    toyTables(
      ['a', 'b', 'c', 'd', 'e'],
      [
        ['ref#0#chr', 0, 5000, 'a b c d e'],
        ['h1#1#ctg1', 0, 4000, 'a b c d'],
        ['h1#1#ctg1', 4300, 5300, '-b'],
      ],
      [
        departure({
          hapStart: 4000,
          leavePos: 4000,
          rejoinPos: 2000,
          rejoinReversed: true,
        }),
      ],
    ),
    ['d'],
  )
  const fold = foldThreads(
    loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
    600,
  )
  expect(
    (fold.graph.paths ?? []).filter(p => p.name.startsWith('h1#1')),
  ).toHaveLength(1)
})

test("across a break a contig's own sequence is not said to be in place of the reference, however long either is", () => {
  const stated = (over: Partial<Departure>) => {
    const tables = skip({ rejoinPos: 900_000, ...over }, PAST)
    return [
      foldThreads(
        loadGraph(tables, 'cut', { referencePath: 'ref#0#chr' }),
        600,
      ),
      foldThreadRuns(fragmentRuns(tables, 'ref#0#chr', []), 600),
    ].map(fold =>
      fold.folded
        ? fold.events
            .filter(e => e.paths.some(p => p.startsWith('h1#1')))
            .map(e => e.label)
        : undefined,
    )
  }
  for (const over of [
    { ownBp: 19_000 },
    { ownBp: 700 },
    { ownBp: 19_000, rejoinPos: 3001 },
    { ownBp: 57_908, missingBp: 7, rejoinPos: 90_000_000 },
  ]) {
    expect(stated(over)).toEqual([[], []])
  }
  // the same sequence on one alignment is said to be there
  const whole = stated({ ownBp: 19_000, missingBp: 0 })
  for (const labels of whole) {
    expect(labels).toEqual([expect.stringMatching(/^skips 899 kb, adds 19 kb/)])
  }
})

test("a figure's key says where a thread breaks off beside its scale, where that takes no room from the drawing", () => {
  const { graph } = foldThreads(
    loadGraph(skip(), 'cut', { referencePath: 'ref#0#chr' }),
    600,
  )
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const spec = { width: 900, height: 300 }
  const told = figureSvg(graph, layout, { spec })
  const { breaks, ...threadFold } = graph.threadFold!
  expect(breaks).toHaveLength(2)
  const untold = figureSvg({ ...graph, threadFold }, layout, { spec })
  const line =
    /<g transform="translate\([\d.]+ [\d.]+\)"[^>]*><text[^>]*>1 haplotype breaks off [^<]*: 300 bp of it is left out<\/text><\/g>/
  expect(told).toMatch(line)
  expect(told.replace(line, '')).toBe(untold)
})
