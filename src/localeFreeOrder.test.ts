import { superbubblesFromGraph } from './bubbles/superbubbles'
import { gfaGraph } from './gfa/gfaTables'
import { sampleRowLayout } from './layout/sampleRowLayout'
import { anchorGraph } from './pathAnchoring'
import { walkLabelsOf } from './pathColors'
import { bundleRoutes } from './tubeMap/bundle'

import type { Graph, GraphNode } from './types'

// A browser in a Czech locale sorts CHM13 after every HG name, and R's V8 has
// no Intl at all, so a tie broken by the host's collation draws differently
// from one reader to the next. Each sort here runs with no Intl and with
// localeCompare refusing to answer.
function withoutLocale<T>(run: () => T) {
  vi.stubGlobal('Intl', undefined)
  const asked = vi
    .spyOn(String.prototype, 'localeCompare')
    .mockImplementation(() => {
      throw new Error('a tie was broken by the host locale')
    })
  try {
    return run()
  } finally {
    asked.mockRestore()
    vi.unstubAllGlobals()
  }
}

test('sample rows that carry the same bp come out in one order whatever the host locale', () => {
  const samples = ['NA18508', 'HG00423', 'CHM13', 'HG005']
  const graph = gfaGraph(
    [
      'H\tVN:Z:1.0',
      'S\ts1\t*\tLN:i:1000\tSN:Z:GRCh38#0#chr6\tSO:i:0\tSR:i:0',
      'S\ts2\t*\tLN:i:1000\tSN:Z:GRCh38#0#chr6\tSO:i:1000\tSR:i:0',
      ...samples.flatMap((sample, i) => [
        `S\ta${i}\t*\tLN:i:50\tSN:Z:${sample}#1#chr6\tSO:i:0\tSR:i:1`,
        `L\ts1\t+\ta${i}\t+\t0M`,
        `L\ta${i}\t+\ts2\t+\t0M`,
      ]),
    ].join('\n'),
    'rows',
  )
  expect(
    withoutLocale(() => sampleRowLayout(graph))!
      .rowLabels!.slice(1)
      .map(r => r.label),
  ).toEqual(['CHM13', 'HG005', 'HG00423', 'NA18508'])
})

test("one route's groups sit side by side in one order whatever the host locale", () => {
  const graph = anchorGraph(
    gfaGraph(
      [
        'S\t1\tACGT',
        'S\t2\tGG',
        'S\t3\tTTTT',
        'L\t1\t+\t2\t+\t0M',
        'L\t2\t+\t3\t+\t0M',
        'L\t1\t+\t3\t+\t0M',
        'P\tref\t1+,3+\t*',
        'P\tA#1#c\t1+,2+,3+\t*',
        'P\tA#2#c\t1+,2+,3+\t*',
        'P\tC#1#c\t1+,2+,3+\t*',
      ].join('\n'),
    ),
    'ref',
  )
  const group = (walk: string) => (walk.startsWith('C') ? 'beta' : 'Gamma')
  expect(
    withoutLocale(() => bundleRoutes(graph, group)).paths!.map(p => p.name),
  ).toEqual(['ref', 'A#1#c', 'C#1#c'])
})

test('a walk label repeated across records takes its ordinals without the host locale', () => {
  expect([
    ...withoutLocale(() =>
      walkLabelsOf([
        { name: 'b', label: 'HG005' },
        { name: 'c', label: 'CHM13' },
        { name: 'a', label: 'HG005' },
      ]),
    ),
  ]).toEqual([
    ['c', 'CHM13'],
    ['b', 'HG005'],
    ['a', 'HG005 (2)'],
  ])
})

const alt = (name: string): GraphNode => ({
  id: `${name}+`,
  name,
  length: 2,
  depth: 1,
  stable: { refName: 'alt', start: 0, rank: 1 },
})

// beta, Gamma and xy off the reference, each pair holding two alleles, inside
// a frame x..y with a way round them by z
const mixedCase: Graph = {
  name: 'g',
  nodes: ['x', 'beta', 'a1', 'a2', 'Gamma', 'b1', 'b2', 'xy', 'z', 'y'].map(
    alt,
  ),
  edges: [
    ['x', 'beta'],
    ['beta', 'a1'],
    ['beta', 'a2'],
    ['a1', 'Gamma'],
    ['a2', 'Gamma'],
    ['Gamma', 'b1'],
    ['Gamma', 'b2'],
    ['b1', 'xy'],
    ['b2', 'xy'],
    ['xy', 'y'],
    ['x', 'z'],
    ['z', 'y'],
  ].map(([from, to]) => ({
    from: `${from}+`,
    to: `${to}+`,
    fromStrand: '+' as const,
    toStrand: '+' as const,
  })),
  anchoredBy: 'tags',
}

const span = {
  refName: 'chr',
  start: 10,
  end: 15,
  segmentCount: 0,
  pathCount: 0,
  inversion: false,
  shortestAlleleLength: 0,
  longestAlleleLength: 0,
  segments: '',
  shortestAllele: undefined,
  longestAllele: undefined,
}

// The host's collator put beta>Gamma first, as it ignores letter case; by
// character code G comes before b
test('two superbubbles that tie are read and ordered without Intl', () => {
  expect(
    withoutLocale(() => superbubblesFromGraph(mixedCase, span)).map(b => b.key),
  ).toEqual(['Gamma>xy', 'beta>Gamma'])
})
