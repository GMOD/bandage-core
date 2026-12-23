import { departureTable } from './gfa/departures'
import { gfaGraph, gfaTables } from './gfa/gfaTables'
import { graphFromTables } from './gfa/graphTables'
import { anchorGraph } from './pathAnchoring'
import { drawnSpec } from './renderer/specFixtures.fixture'
import {
  NO_VALUE_COLOR,
  encodedColor,
  encodingStops,
  resolveEncoding,
  schemeColor,
} from './walkEncoding'
import { facetLifts, walkHighlight, walkLift } from './walkHighlight'
import { walkKey, walkPosition } from './walkKey'

import type { GraphGap } from './gfa/departures'
import type { GraphSpec } from './grammar/spec'
import type { Graph } from './types'

// ref walks v1 v2 v3; alt walks v1 a1 v3, taking a1 in place of v2. The a1->v3
// link is written the other way round in the file, so the walk's step has to
// find it against the edge's direction.
const GFA = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\ta1\t+\t0M
L\tv3\t-\ta1\t-\t0M
W\tref\t0\tchr\t0\t9\t>v1>v2>v3
W\talt\t1\tchr\t0\t13\t>v1>a1>v3`

const graph = anchorGraph(gfaGraph(GFA), 'ref')

test('a walk lifts its nodes, its links either way round, and its bp', () => {
  const h = walkHighlight(graph, 'alt#1#chr')!
  expect([...h.nodeIds]).toEqual(['v1+', 'a1+', 'v3+'])
  expect([...h.edgeIndexes].sort((a, b) => a - b)).toEqual([2, 3])
  expect(h).toMatchObject({ steps: 3, bp: 13 })
})

test('the reference walk is marked, and a stranger is undefined', () => {
  expect(walkHighlight(graph, 'ref#0#chr')!.reference).toBe(true)
  expect(walkHighlight(graph, 'nobody')).toBeUndefined()
})

// `odgi extract` leaves the extracted range on each P record's name. The anchor
// name has it stripped, so the reference walk has to be found the same way.
const ODGI = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\ta1\t+\t0M
L\ta1\t+\tv3\t+\t0M
P\tK12#1#chr:1000-1009\tv1+,v2+,v3+\t*
P\tSakai#1#chr:2000-2013\tv1+,a1+,v3+\t*`

test('a reference path whose name carries a range is the reference walk', () => {
  const extracted = anchorGraph(gfaGraph(ODGI), 'K12')
  const h = walkHighlight(extracted, 'Sakai#1#chr:2000-2013')!
  expect(h).toMatchObject({ bp: 13, reference: false })
  expect(walkHighlight(extracted, 'K12#1#chr:1000-1009')!.reference).toBe(true)
})

// vg names each piece of a cut walk `sample#hap#contig#start[from-to]`, and the
// walk's row stands for all of them, so lifting it takes every piece
const FRAGMENTS = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\ta1\t+\t0M
P\tK12#1#chr\tv1+,v2+,v3+\t*
P\tSakai#1#chr#0[0-4]\tv1+,a1+\t*
P\tSakai#1#chr#20[20-23]\tv3+\t*`

test('a walk cut into pieces lifts them all under any piece name', () => {
  const cut = anchorGraph(gfaGraph(FRAGMENTS), 'K12')
  const h = walkHighlight(cut, 'Sakai#1#chr#0[0-4]')!
  expect(h.bp).toBe(13)
  expect([...h.nodeIds].sort()).toEqual(['a1+', 'v1+', 'v3+'])
})

// inv crosses v1 v2 v3 backwards
const WALKS = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\ta1\t+\t0M
L\ta1\t+\tv3\t+\t0M
W\tref\t0\tchr\t0\t9\t>v1>v2>v3
W\talt\t1\tchr\t0\t13\t>v1>a1>v3
W\tinv\t1\tchr\t0\t9\t<v3<v2<v1`

const walks = anchorGraph(gfaGraph(WALKS), 'ref')

test('walks lifted together each take one flat colour, the reference grey', () => {
  const lift = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [
        { name: 'alt#1#chr' },
        { name: 'ref#0#chr' },
        { name: 'inv#1#chr' },
      ],
      data: { region: 'chr:0-9' },
    }),
  )!
  expect(lift.walks.map(w => [w.name, w.encoding])).toEqual([
    ['ref#0#chr', { field: 'walk', scheme: 'grey' }],
    ['alt#1#chr', { field: 'walk', scheme: 'blue' }],
    ['inv#1#chr', { field: 'walk', scheme: 'red' }],
  ])
  const [ref] = lift.walks
  expect(new Set(ref!.colors.values()).size).toBe(1)
  expect(lift.nodeIds).toEqual(new Set(['v1+', 'v2+', 'v3+', 'a1+']))
})

test('a walk lifted alone shades light to dark along itself', () => {
  const [ref] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [{ name: 'ref#0#chr' }],
      data: { region: 'chr:0-9' },
    }),
  )!.walks
  expect(ref!.encoding).toEqual({ field: 'progress', scheme: 'grey' })
  expect(ref!.colors.get('v1+')).toBe(schemeColor('grey', 2 / 9))
  expect(ref!.colors.get('v3+')).toBe(schemeColor('grey', 7.5 / 9))
  // inv crosses the same nodes from v3, so it shades the other way
  const [inv] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [{ name: 'inv#1#chr' }],
      data: { region: 'chr:0-9' },
    }),
  )!.walks
  expect(inv!.colors.get('v3+')).toBe(schemeColor('blue', 1.5 / 9))
  expect(inv!.colors.get('v1+')).toBe(schemeColor('blue', 7 / 9))
})

test('a walk cut past the region shades over its own stretch across the region, not the whole cut', () => {
  // the cut runs 0-9 and the region 4-9: v2 (4-6) and v3 (6-9) span it, so
  // progress runs from v2's start to v3's end, and v1, before the region,
  // takes the ramp's lightest end
  const [ref] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [{ name: 'ref#0#chr' }],
      data: { region: 'chr:4-9' },
    }),
  )!.walks
  expect(ref!.colors.get('v2+')).toBe(schemeColor('grey', 1 / 5))
  expect(ref!.colors.get('v3+')).toBe(schemeColor('grey', 3.5 / 5))
  expect(ref!.colors.get('v1+')).toBe(schemeColor('grey', 0))
})

test("a reference node across the region's edge counts for the part inside, at the end the walk enters it by", () => {
  const lifted = (name: string) =>
    walkLift(
      walks,
      drawnSpec(walks, {
        walks: [{ name }],
        data: { region: 'chr:5-9' },
      }),
    )!.walks[0]!
  // ref enters the region 1 bp into v2 (4-6) and leaves at v3's end: v2's
  // middle, bp 5, is where the stretch starts
  const ref = lifted('ref#0#chr')
  expect(ref.colors.get('v2+')).toBe(schemeColor('grey', 0))
  expect(ref.colors.get('v3+')).toBe(schemeColor('grey', 2.5 / 4))
  // inv runs v3 then v2 backwards: it enters at bp 9 and leaves at bp 5,
  // 4 bp of its 9 in, so v3's middle is 1.5 of those 4 and v2's middle the end
  const inv = lifted('inv#1#chr')
  expect(inv.colors.get('v3+')).toBe(schemeColor('blue', 1.5 / 4))
  expect(inv.colors.get('v2+')).toBe(schemeColor('blue', 1))
})

test("a walk's shading over a region is the same where the reference named is not the file's first walk, and reads the nodes against it", () => {
  const lines = WALKS.split('\n')
  const invFirst = anchorGraph(
    gfaGraph([...lines.slice(0, 8), lines[10], lines[8], lines[9]].join('\n')),
    'ref',
  )
  expect(invFirst.nodes.map(node => node.id)).toEqual([
    'v1-',
    'v2-',
    'v3-',
    'a1-',
  ])
  const shades = (graph: Graph, name: string) => {
    const { colors } = walkLift(
      graph,
      drawnSpec(graph, { walks: [{ name }], data: { region: 'chr:5-9' } }),
    )!.walks[0]!
    return new Map([...colors].map(([id, color]) => [id.slice(0, -1), color]))
  }
  for (const name of ['ref#0#chr', 'inv#1#chr']) {
    expect(shades(invFirst, name)).toEqual(shades(walks, name))
  }
})

test('a stated value paints a walk that colour, the reference too, and its key', () => {
  const lift = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [
        { name: 'ref#0#chr', encoding: { color: { value: '#5c5c5c' } } },
        { name: 'alt#1#chr', encoding: { color: { value: '#2a9fd0' } } },
        { name: 'inv#1#chr' },
      ],
      data: { region: 'chr:0-9' },
    }),
  )!
  expect(lift.walks.map(w => [w.name, w.encoding])).toEqual([
    ['ref#0#chr', { field: 'walk', scheme: 'grey', value: '#5c5c5c' }],
    ['alt#1#chr', { field: 'walk', scheme: 'blue', value: '#2a9fd0' }],
    ['inv#1#chr', { field: 'walk', scheme: 'red' }],
  ])
  const [ref, alt] = lift.walks
  expect(new Set(ref!.colors.values())).toEqual(
    new Set([
      encodedColor({ field: 'walk', scheme: 'grey', value: '#5c5c5c' }),
    ]),
  )
  expect(new Set(alt!.colors.values()).size).toBe(1)
  expect(encodingStops(alt!.encoding)).toEqual([
    {
      offset: 0,
      color: 'rgb(42, 159, 208)',
      abgr: [...alt!.colors.values()][0],
    },
  ])
})

test('a walk lifted alone with a stated value is that one colour', () => {
  const [ref] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [{ name: 'ref#0#chr', encoding: { color: { value: '#abc' } } }],
      data: { region: 'chr:0-9' },
    }),
  )!.walks
  expect(ref!.encoding).toEqual({
    field: 'walk',
    scheme: 'grey',
    value: '#abc',
  })
  expect(encodingStops(ref!.encoding)[0]!.color).toBe('rgb(170, 187, 204)')
})

test.each([
  ['#ff0000ff', 'rgb(255, 0, 0)'],
  ['#f00f', 'rgb(255, 0, 0)'],
  ['rgb(255, 0, 0)', 'rgb(255, 0, 0)'],
  ['hsl(0, 100%, 50%)', 'rgb(255, 0, 0)'],
  ['#ff000080', `rgba(255, 0, 0, ${128 / 255})`],
])(
  'a walk stated as %s is keyed in the colour its lane draws',
  (value, css) => {
    const [alt] = walkLift(
      walks,
      drawnSpec(walks, {
        walks: [{ name: 'alt#1#chr', encoding: { color: { value } } }],
        data: { region: 'chr:0-9' },
      }),
    )!.walks
    expect(alt!.encoding).toMatchObject({ field: 'walk', value })
    expect([...new Set(alt!.colors.values())]).toEqual([
      encodingStops(alt!.encoding)[0]!.abgr,
    ])
    expect(encodingStops(alt!.encoding).map(s => s.color)).toEqual([css])
  },
)

test('a walk states where its stretch sits on its own contig, from its record', () => {
  const lift = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [
        { name: 'alt#1#chr', encoding: { color: { field: 'position' } } },
      ],
      data: { region: 'chr:0-9' },
    }),
  )!
  expect(lift.walks[0]!.range).toEqual({ contig: 'chr', start: 0, end: 13 })
  expect(lift.referenceDomain).toEqual({ start: 0, end: 9 })
})

test("a walk of several records ends at the furthest end, not the last record's", () => {
  const listedLateFirst = `${WALKS.split('\nW\t')[0]}
W\tref\t0\tchr\t0\t9\t>v1>v2>v3
W\tsplit\t1\tchr\t4\t10\t>a1
W\tsplit\t1\tchr\t0\t13\t>v1>a1>v3`
  const g = anchorGraph(gfaGraph(listedLateFirst), 'ref')
  const lift = walkLift(
    g,
    drawnSpec(g, {
      walks: [{ name: 'split#1#chr' }],
      data: { region: 'chr:0-9' },
    }),
  )!
  expect(lift.walks[0]!.range).toEqual({ contig: 'chr', start: 0, end: 13 })
})

test("a walk's range starts at a stated stretch before its first record", () => {
  const loaded = anchorGraph(
    gfaGraph(`${WALKS.split('\nW\t')[0]}
W\tref\t0\tchr\t0\t9\t>v1>v2>v3
W\tlate\t1\tchr\t4\t13\t>a1>v3`),
    'ref',
  )
  const stretch: GraphGap['segments'][number] = {
    kind: 'steps',
    bp: 4,
    missingBp: 0,
    before: Number.NaN,
    after: Number.NaN,
    nodes: ['v1+'],
    reversed: [false],
  }
  const g = {
    ...loaded,
    gaps: [
      { name: 'late#1#chr', edge: 1, start: 0, end: 4, segments: [stretch] },
    ],
  }
  const lift = walkLift(
    g,
    drawnSpec(g, {
      walks: [{ name: 'late#1#chr' }],
      data: { region: 'chr:0-9' },
    }),
  )!
  expect(lift.walks[0]!.range).toEqual({ contig: 'chr', start: 0, end: 13 })
})

test('one colour for the walk paints it flat', () => {
  const [alt] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [{ name: 'alt#1#chr', encoding: { color: { field: 'walk' } } }],
    }),
  )!.walks
  const blue = encodedColor({ field: 'walk', scheme: 'blue' })
  expect(new Set(alt!.colors.values())).toEqual(new Set([blue]))
})

test('flat lanes past the four families take each one deeper, then paler', () => {
  const nth = (picked: number) =>
    resolveEncoding({ walk: 'w' }, false, picked, false)
  expect(nth(0)).toEqual({ field: 'walk', scheme: 'blue' })
  expect(nth(4)).toEqual({ field: 'walk', scheme: 'blue', shade: 0.85 })
  expect(nth(9)).toEqual({ field: 'walk', scheme: 'red', shade: 0.2 })
  const twelve = Array.from({ length: 12 }, (_, i) => encodedColor(nth(i)))
  expect(new Set(twelve).size).toBe(12)
  expect(encodingStops(nth(4))[0]!.abgr).toBe(twelve[4])
  expect(
    resolveEncoding({ walk: 'w', color: { scheme: 'green' } }, false, 4, false),
  ).toEqual({ field: 'walk', scheme: 'green' })
})

test('progress runs pale to deep along the walk', () => {
  const [alt] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [
        {
          name: 'alt#1#chr',
          encoding: {
            color: { field: 'progress', scale: { scheme: 'green' } },
          },
        },
      ],
    }),
  )!.walks
  // a1 is 4 + 3 bp into alt's 13
  expect(alt!.progress.get('a1+')).toBeCloseTo(7 / 13)
  expect(alt!.colors.get('a1+')).toBe(schemeColor('green', 7 / 13))
})

test('a stranger lifts nothing, and a repeat lifts once', () => {
  const lift = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [
        { name: 'nobody' },
        { name: 'alt#1#chr' },
        {
          name: 'alt#1#chr',
          encoding: { color: { scale: { scheme: 'purple' } } },
        },
      ],
    }),
  )!
  expect(lift.walks.map(w => w.encoding)).toEqual([
    { field: 'progress', scheme: 'blue' },
  ])
  expect(
    walkLift(walks, drawnSpec(walks, { walks: [{ name: 'nobody' }] })),
  ).toBeUndefined()
})

test('the rainbow is only for reference position: by another field it is refused', () => {
  expect(() =>
    drawnSpec(walks, {
      walks: [
        {
          name: 'alt#1#chr',
          encoding: {
            color: { field: 'progress', scale: { scheme: 'rainbow' } },
          },
        },
      ],
    }),
  ).toThrow(/rainbow only beside field position/)
})

test('reference position is charcoal off the reference, and may take the rainbow', () => {
  const [alt, inv] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [
        { name: 'alt#1#chr', encoding: { color: { field: 'position' } } },
        {
          name: 'inv#1#chr',
          encoding: {
            color: { field: 'position', scale: { scheme: 'rainbow' } },
          },
        },
      ],
      data: { region: 'chr:0-9' },
    }),
  )!.walks
  expect(alt!.encoding.scheme).toBe('blue')
  expect(alt!.colors.get('a1+')).toBe(NO_VALUE_COLOR)
  expect(inv!.colors.get('v1+')).toBe(schemeColor('rainbow', 2 / 9))
})

test('a facet lifts each walk alone on the shared scale, unless its layer states its own', () => {
  const stated: GraphSpec = {
    walks: [
      { name: 'ref#0#chr' },
      {
        name: 'alt#1#chr',
        encoding: { color: { scale: { scheme: 'green' } } },
      },
    ],
  }
  const [ref, alt] = facetLifts(
    walks,
    walkLift(walks, drawnSpec(walks, stated))!,
    stated,
  )
  expect(ref!.walks.map(w => w.encoding)).toEqual([
    { field: 'progress', scheme: 'red' },
  ])
  expect(alt!.walks[0]!.encoding).toEqual({
    field: 'progress',
    scheme: 'green',
  })
  expect(alt!.nodeIds).toEqual(new Set(['v1+', 'a1+', 'v3+']))
  expect(alt!.walks[0]!.colors.get('a1+')).toBe(schemeColor('green', 7 / 13))
})

test("a facet's panels follow the spec's walks, the reference wherever it is named", () => {
  const stated: GraphSpec = {
    walks: [{ name: 'alt#1#chr' }, { name: 'ref#0#chr' }],
  }
  const lift = walkLift(walks, drawnSpec(walks, stated))!
  expect(lift.walks.map(w => w.name)).toEqual(['ref#0#chr', 'alt#1#chr'])
  expect(
    facetLifts(walks, lift, stated).map(panel => panel.walks[0]!.name),
  ).toEqual(['alt#1#chr', 'ref#0#chr'])
})

test('a walk key states no length against the reference and no reversed bp, writes the stretch a shading lane runs over, and leaves a flat one to hover', () => {
  const [inv] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [{ name: 'inv#1#chr' }],
      data: { region: 'chr:0-9' },
    }),
  )!.walks
  expect(walkKey(inv!)).toEqual({
    gaps: '',
    shades: true,
    scale: 'chr:1-9 (9 bp)',
    hover: undefined,
  })
  const [alt] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [{ name: 'alt#1#chr', encoding: { color: { field: 'walk' } } }],
    }),
  )!.walks
  expect(walkKey(alt!)).toEqual({
    gaps: '',
    shades: false,
    scale: undefined,
    hover: 'chr:1-13 (13 bp)',
  })
  const [onReference] = walkLift(
    walks,
    drawnSpec(walks, {
      walks: [
        { name: 'alt#1#chr', encoding: { color: { field: 'position' } } },
      ],
      data: { region: 'chr:0-9' },
    }),
  )!.walks
  expect(walkKey(onReference!, { name: 'chr1', start: 0, end: 9 }).scale).toBe(
    'chr1:1-9 (9 bp)',
  )
})

test("a node's position on a walk is its stretch on the walk's own contig", () => {
  const [alt, inv] = walkLift(
    walks,
    drawnSpec(walks, { walks: [{ name: 'alt#1#chr' }, { name: 'inv#1#chr' }] }),
  )!.walks
  expect(walkPosition(alt!, 'a1+', 6)).toEqual({ onWalk: true, at: 'chr:5-10' })
  expect(walkPosition(inv!, 'v1+', 4)).toEqual({ onWalk: true, at: 'chr:6-9' })
  expect(walkPosition(inv!, 'a1+', 6)).toEqual({
    onWalk: false,
    at: undefined,
  })
})

test('a walk in a tagged walk cut is not the reference walk', () => {
  const gfa = [
    'S\t1\t*\tLN:i:10\tSN:Z:GRCh38#0#chr1\tSO:i:100\tSR:i:0',
    'S\t2\t*\tLN:i:5',
    'S\t3\t*\tLN:i:10\tSN:Z:GRCh38#0#chr1\tSO:i:110\tSR:i:0',
    'L\t1\t+\t3\t+\t0M',
    'L\t1\t+\t2\t+\t0M',
    'L\t2\t+\t3\t+\t0M',
    'W\tGRCh38\t0\tchr1\t100\t120\t>1>3',
    'W\tHG1\t1\tctg\t0\t25\t>1>2>3',
  ].join('\n')
  const looped = anchorGraph(gfaGraph(gfa), undefined)
  const name = looped.paths!.find(p => p.name.startsWith('HG1'))!.name
  const walk = walkHighlight(looped, name)!
  expect(walk.reference).toBe(false)
})

const REPEAT = `${GFA}
L\tv2\t+\tv1\t+\t0M
L\ta1\t+\tv1\t+\t0M
W\tdup\t1\tchr\t0\t8\t>v1>v2>v1
W\tdup\t1\tchr\t8\t21\t>a1>v1>v2>v3`

test('a walk counts its passes through each node over all its pieces', () => {
  const h = walkHighlight(anchorGraph(gfaGraph(REPEAT), 'ref'), 'dup#1#chr')!
  expect(Object.fromEntries(h.passes)).toEqual({
    'v1+': 3,
    'v2+': 2,
    'a1+': 1,
    'v3+': 1,
  })
  expect(h.mostPasses).toBe(3)
  expect(h.route).toEqual([
    ['v1+', 'v2+', 'v1+'],
    ['a1+', 'v1+', 'v2+', 'v3+'],
  ])
  expect(walkHighlight(graph, 'ref#0#chr')!.mostPasses).toBe(1)
})

test('a repeat shades each pass at its own place along the walk', () => {
  const repeat = anchorGraph(gfaGraph(REPEAT), 'ref')
  const [, dup] = walkLift(
    repeat,
    drawnSpec(repeat, {
      walks: [
        { name: 'ref#0#chr' },
        {
          name: 'dup#1#chr',
          encoding: {
            color: { field: 'progress', scale: { scheme: 'orange' } },
          },
        },
      ],
    }),
  )!.walks
  const passes = dup!.passProgress.get('v1+')!
  expect(passes.map(t => t * 23)).toEqual([2, 8, 18])
  expect(dup!.passColors.get('v1+')).toEqual(
    passes.map(t => encodedColor(dup!.encoding, t)),
  )
  expect(dup!.colors.get('v1+')).toBe(dup!.passColors.get('v1+')![0])
})

// ref walks the repeat v1 twice, at 0 and 6; tail walks it once, after v2
const COPIES = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv1\t+\t0M
L\tv1\t+\tv3\t+\t0M
W\tref\t0\tchr\t0\t13\t>v1>v2>v1>v3
W\ttail\t1\tchr\t0\t9\t>v2>v1>v3`

test('each pass through a collapsed repeat takes its own copy on the reference', () => {
  const copies = anchorGraph(gfaGraph(COPIES), 'ref')
  const [ref, tail] = walkLift(
    copies,
    drawnSpec(copies, {
      walks: [
        {
          name: 'ref#0#chr',
          encoding: {
            color: { field: 'position', scale: { scheme: 'rainbow' } },
          },
        },
        {
          name: 'tail#1#chr',
          encoding: {
            color: { field: 'position', scale: { scheme: 'rainbow' } },
          },
        },
      ],
      data: { region: 'chr:0-13' },
    }),
  )!.walks
  const at = (w: typeof ref, mids: number[]) =>
    mids.map(mid => encodedColor(w!.encoding, mid / 13))
  expect(ref!.passColors.get('v1+')).toEqual(at(ref, [2, 8]))
  expect(tail!.passColors.get('v1+')).toEqual(at(tail, [8]))
})

test('walks lifted together shade no darker than mid-lightness, alone they do', () => {
  const [, alt] = walkLift(
    graph,
    drawnSpec(graph, {
      walks: [
        { name: 'ref#0#chr', encoding: { color: { field: 'progress' } } },
        { name: 'alt#1#chr', encoding: { color: { field: 'progress' } } },
      ],
    }),
  )!.walks
  const [alone] = walkLift(
    graph,
    drawnSpec(graph, { walks: [{ name: 'alt#1#chr' }] }),
  )!.walks
  expect(alt!.encoding.darkest).toBeGreaterThan(0.5)
  expect(alone!.encoding.darkest).toBeUndefined()
  const luma = (c: number) =>
    (c & 0xff) + ((c >> 8) & 0xff) + ((c >> 16) & 0xff)
  expect(luma(alt!.colors.get('v3+')!)).toBeGreaterThan(
    luma(alone!.colors.get('v3+')!),
  )
})

test('a floor on lightness keeps the light end and the flat colour', () => {
  expect(schemeColor('blue', 0, 0.55)).toBe(schemeColor('blue', 0))
  expect(schemeColor('blue', 1, 0.55)).not.toBe(schemeColor('blue', 1))
  expect(schemeColor('rainbow', 1, 0.55)).toBe(schemeColor('rainbow', 1))
})

test('ramps past the fourth walk split their family, the first taking the pale end', () => {
  const haplotypes = [1, 2, 3, 4, 5].map(i => `h${i}#1#chr`)
  const five = gfaGraph(
    [
      'S\tv1\tAAAA',
      'S\tv2\tCC',
      'L\tv1\t+\tv2\t+\t0M',
      ...haplotypes.map(h => `W\t${h.split('#')[0]}\t1\tchr\t0\t6\t>v1>v2`),
    ].join('\n'),
  )
  const lifted = (n: number) =>
    walkLift(
      five,
      drawnSpec(five, {
        walks: haplotypes
          .slice(0, n)
          .map(name => ({ name, encoding: { color: { field: 'progress' } } })),
      }),
    )!.walks
  expect(lifted(4).every(w => w.encoding.stretch === undefined)).toBe(true)
  const [first, , , , fifth] = lifted(5)
  expect([first!.encoding.scheme, fifth!.encoding.scheme]).toEqual([
    'blue',
    'blue',
  ])
  const stops = (w: typeof first) => encodingStops(w!.encoding).map(s => s.abgr)
  expect(stops(first)[0]).toBe(stops(lifted(4)[0])[0])
  expect(stops(first).filter(c => stops(fifth).includes(c))).toEqual([])
  expect(stops(first).at(-1)).not.toBe(stops(fifth)[0])
})

// GRCh38 reads r4 r5 r6 forward; HAPA reads r5 inverted between them, on the
// links r4+ r5- and r5- r6+ that join the same nodes as GRCh38's
const SELFIES = [
  'S\tr1\t*\tLN:i:2000\tSN:Z:GRCh38#0#chrS\tSO:i:0\tSR:i:0',
  'S\tr2\t*\tLN:i:2000\tSN:Z:GRCh38#0#chrS\tSO:i:2000\tSR:i:0',
  'S\tr3\t*\tLN:i:2000\tSN:Z:GRCh38#0#chrS\tSO:i:4000\tSR:i:0',
  'S\tr4\t*\tLN:i:2000\tSN:Z:GRCh38#0#chrS\tSO:i:6000\tSR:i:0',
  'S\tr5\t*\tLN:i:2000\tSN:Z:GRCh38#0#chrS\tSO:i:8000\tSR:i:0',
  'S\tr6\t*\tLN:i:2000\tSN:Z:GRCh38#0#chrS\tSO:i:10000\tSR:i:0',
  'S\ta\t*\tLN:i:2000',
  'S\tg\t*\tLN:i:2000',
  'S\th\t*\tLN:i:2000',
  'L\tr1\t+\tr2\t+\t0M',
  'L\tr2\t+\tr3\t+\t0M',
  'L\tr3\t+\tr4\t+\t0M',
  'L\tr4\t+\tr5\t+\t0M',
  'L\tr5\t+\tr6\t+\t0M',
  'L\tr1\t+\ta\t+\t0M',
  'L\ta\t+\ta\t+\t0M',
  'L\ta\t+\tr2\t+\t0M',
  'L\tr3\t+\tg\t-\t0M',
  'L\tg\t-\tg\t+\t0M',
  'L\tg\t+\tr4\t+\t0M',
  'L\tr4\t+\tr5\t-\t0M',
  'L\tr5\t-\tr6\t+\t0M',
  'L\tr2\t+\th\t+\t0M',
  'L\th\t+\th\t-\t0M',
  'W\tGRCh38\t0\tchrS\t0\t12000\t>r1>r2>r3>r4>r5>r6',
  'W\tHAPA\t1\tctgA\t0\t20000\t>r1>a>a>r2>r3<g>g>r4<r5>r6',
  'W\tHAPB\t1\tctgB\t0\t12000\t>r1>r2>h<h<r2<r1',
].join('\n')

const linksOf = (g: Graph, edges: Set<number>) =>
  [...edges]
    .map(i => g.edges[i]!)
    .map(
      e =>
        `${e.from.slice(0, -1)}${e.fromStrand} ${e.to.slice(0, -1)}${e.toStrand}`,
    )
    .sort()

test("a lifted walk's lane lies on the links it steps, not on another orientation's between the same nodes", () => {
  const selfies = anchorGraph(gfaGraph(SELFIES), 'GRCh38')
  const [reference, inverted] = walkLift(
    selfies,
    drawnSpec(selfies, {
      walks: [{ name: 'GRCh38#0#chrS' }, { name: 'HAPA#1#ctgA' }],
    }),
  )!.walks
  const referenceLinks = linksOf(selfies, reference!.edgeIndexes)
  expect(referenceLinks).toEqual(expect.arrayContaining(['r4+ r5+', 'r5+ r6+']))
  expect(referenceLinks).not.toContain('r4+ r5-')
  expect(referenceLinks).not.toContain('r5- r6+')
  expect(linksOf(selfies, inverted!.edgeIndexes)).toEqual(
    expect.arrayContaining(['r4+ r5-', 'r5- r6+']),
  )
  expect(linksOf(selfies, inverted!.edgeIndexes)).not.toContain('r4+ r5+')
})

// HAPA's record split into lit rows' lanes the way a host does: each renamed,
// members the row's walks, walk the record's own name or the one given
function rowLanes(rows: Record<string, string[]>, walk = 'HAPA#1#ctgA') {
  const selfies = anchorGraph(gfaGraph(SELFIES), 'GRCh38')
  return {
    ...selfies,
    paths: (selfies.paths ?? []).flatMap(path =>
      path.name === 'HAPA#1#ctgA'
        ? Object.entries(rows).map(([row, members]) => ({
            ...path,
            name: `HAPA#1#ctgA · ${row}`,
            members,
            walk,
          }))
        : [path],
    ),
  }
}

test("a lit row's lane reads its strands from the walk it follows", () => {
  const lanes = rowLanes({ 2: ['HAPA#1#ctgA'] })
  const [inverted] = walkLift(
    lanes,
    drawnSpec(lanes, { walks: [{ name: 'HAPA#1#ctgA · 2' }] }),
  )!.walks
  const links = linksOf(lanes, inverted!.edgeIndexes)
  expect(links).toEqual(expect.arrayContaining(['r4+ r5-', 'r5- r6+']))
  expect(links).not.toContain('r4+ r5+')
})

test("a lit row's lane without the walk it follows among its members reads its strands from that walk", () => {
  const lanes = rowLanes({ 2: ['HAPA#1#ctgA'], other: ['HAPC#1#ctgC'] })
  const [inverted] = walkLift(
    lanes,
    drawnSpec(lanes, { walks: [{ name: 'HAPA#1#ctgA · other' }] }),
  )!.walks
  const links = linksOf(lanes, inverted!.edgeIndexes)
  expect(links).toEqual(expect.arrayContaining(['r4+ r5-', 'r5- r6+']))
  expect(links).not.toContain('r4+ r5+')
})

test("a lit row's lane whose walk carries a range reads its strands from that walk", () => {
  const lanes = rowLanes({ 2: ['HAPA#1#ctgA'] }, 'HAPA#1#ctgA:0-20000')
  const [inverted] = walkLift(
    lanes,
    drawnSpec(lanes, { walks: [{ name: 'HAPA#1#ctgA · 2' }] }),
  )!.walks
  const links = linksOf(lanes, inverted!.edgeIndexes)
  expect(links).toEqual(expect.arrayContaining(['r4+ r5-', 'r5- r6+']))
  expect(links).not.toContain('r4+ r5+')
})

// up reads b after a, down reads them both reversed, b first: two links join
// a and b, a's end to b's start and b's end to a's start
const BOTH_WAYS = `S\ta\tAAAA
S\tb\tCC
L\ta\t+\tb\t+\t0M
L\tb\t+\ta\t+\t0M
W\tup\t0\tchr\t10\t16\t>a>b
W\tdown\t1\tchr\t10\t16\t<b<a
W\tround\t2\tchr\t10\t16\t>b>a`

test('two links between one pair of nodes each carry the walks that step them', () => {
  const both = anchorGraph(gfaGraph(BOTH_WAYS), 'up')
  const forward = both.edges.findIndex(e => e.from === 'a+' && e.to === 'b+')
  const back = both.edges.findIndex(e => e.from === 'b+' && e.to === 'a+')
  const lift = walkLift(
    both,
    drawnSpec(both, {
      walks: [
        { name: 'up#0#chr' },
        { name: 'down#1#chr' },
        { name: 'round#2#chr' },
      ],
    }),
  )!
  expect(lift.walks.map(w => [...w.edgeIndexes])).toEqual([
    [forward],
    [forward],
    [back],
  ])
})

// GRCh38 reads 1 2 3; A reads 1, then leaves for 8, which its departure
// steps reversed, and rejoins at 3. Two links join 1 and 8, and two join 8
// and 3, one for each way 8 can be read; the graph holds 8- 3+ as 3- 8+
function reversedDeparture() {
  const t = gfaTables(
    [
      'H\tVN:Z:1.1',
      ...[1, 2, 3, 8].map(id => `S\t${id}\t*\tLN:i:1000`),
      'L\t1\t+\t2\t+\t0M',
      'L\t2\t+\t3\t+\t0M',
      'L\t1\t+\t8\t+\t0M',
      'L\t1\t+\t8\t-\t0M',
      'L\t8\t+\t3\t+\t0M',
      'L\t8\t-\t3\t+\t0M',
      'W\tGRCh38\t0\tchr1\t0\t3000\t>1>2>3',
      'W\tA\t1\ta\t0\t1000\t>1',
      'W\tA\t1\ta\t2000\t3000\t>3',
    ].join('\n'),
  )
  return graphFromTables({
    ...t,
    departures: departureTable(),
    gaps: {
      names: ['A#1#a'],
      walks: Int32Array.of(1),
      edges: Uint8Array.of(0),
      starts: Float64Array.of(1000),
      ends: Float64Array.of(2000),
      segmentOffsets: Int32Array.of(0, 1),
      segments: {
        kinds: Uint8Array.of(0),
        bp: Float64Array.of(1000),
        missingBp: Float64Array.of(0),
        before: Float64Array.of(NaN),
        after: Float64Array.of(NaN),
        stepOffsets: Int32Array.of(0, 1),
        steps: Int32Array.of(t.nodes.names.indexOf('8')),
        reversed: Uint8Array.of(1),
      },
    },
  })
}

test("a lifted walk's departure takes the links its steps read their nodes on, where another link joins the same nodes the other way", () => {
  const departed = reversedDeparture()
  expect(
    linksOf(departed, walkHighlight(departed, 'A#1#a')!.edgeIndexes),
  ).toEqual(['1+ 8-', '3- 8+'])
})

test('a walk named by two of its pieces is lifted once, and a piece name finds the walk departures', () => {
  const segment = (id: string) => `S\t${id}\t${'A'.repeat(10)}`
  const pieced = anchorGraph(
    gfaGraph(
      [
        ...['a', 'b', 'c', 'd'].map(segment),
        'L\ta\t+\tb\t+\t0M',
        'L\tb\t+\tc\t+\t0M',
        'L\tc\t+\td\t+\t0M',
        'P\tREF#0#chr1\ta+,b+,c+,d+\t*',
        'P\tHG1#1#ctg:0-10\ta+\t*',
        'P\tHG1#1#ctg:30-40\td+\t*',
      ].join('\n'),
    ),
    'REF#0#chr1',
  )
  const lift = walkLift(
    pieced,
    drawnSpec(pieced, {
      walks: [{ name: 'HG1#1#ctg:0-10' }, { name: 'HG1#1#ctg:30-40' }],
    }),
  )!
  expect(lift.walks.map(walk => [...walk.nodeIds])).toEqual([['a+', 'd+']])
  const departing = {
    ...pieced,
    departures: departureTable([
      {
        name: 'HG1#1#ctg',
        hapStart: 10,
        ownBp: 20,
        missingBp: 5,
        leavePos: 10,
        leaveReversed: false,
        leavePasses: 1,
        rejoinPos: 30,
        rejoinReversed: false,
        rejoinPasses: 1,
        fromSteps: false,
      },
    ]),
  }
  expect(walkHighlight(departing, 'HG1#1#ctg:0-10')).toMatchObject({
    missingBp: 5,
    ownBp: 15,
  })
})

test("walks lifted under resolve.scale.color 'shared' take one scale: a hue each on one ordinal scale by walk, or one ramp over one domain, and the key's stops are the lanes'", () => {
  const liftOf = (spec: GraphSpec) =>
    walkLift(
      walks,
      drawnSpec(walks, {
        walks: [{ name: 'alt#1#chr' }, { name: 'inv#1#chr' }],
        data: { region: 'chr:0-9' },
        resolve: { scale: { color: 'shared' } },
        ...spec,
      }),
    )!
  const byWalk = liftOf({})
  const inks = byWalk.walks.map(walk => new Set(walk.colors.values()))
  expect(inks.map(set => set.size)).toEqual([1, 1])
  expect([...inks[0]!]).not.toEqual([...inks[1]!])
  expect(byWalk.walks.map(walk => walk.stops?.map(s => s.abgr))).toEqual(
    inks.map(set => [...set]),
  )
  const along = liftOf({
    walks: [
      { name: 'alt#1#chr', encoding: { color: { field: 'progress' } } },
      { name: 'inv#1#chr' },
    ],
  })
  expect(along.walks[0]!.stops).toEqual(along.walks[1]!.stops)
  expect(along.walks[0]!.stops).toHaveLength(7)
  const independent = liftOf({ resolve: { scale: { color: 'independent' } } })
  expect(independent.walks.map(walk => walk.stops?.map(s => s.abgr))).toEqual(
    independent.walks.map(walk => [...new Set(walk.colors.values())]),
  )
})

// ref and alt over five 1 kb segments, alt with 2 kb more in the middle, each
// on a contig of its own that starts where its W record says
const SPANNED = [
  ...['s1', 's2', 's3', 's4', 's5'].map(id => `S\t${id}\t*\tLN:i:1000`),
  'S\tins\t*\tLN:i:2000',
  ...['s1 s2', 's2 s3', 's3 s4', 's4 s5', 's2 ins', 'ins s3'].map(link => {
    const [from, to] = link.split(' ')
    return `L\t${from}\t+\t${to}\t+\t0M`
  }),
  'W\tref\t0\tchr\t10000\t15000\t>s1>s2>s3>s4>s5',
  'W\talt\t1\tctgA\t70000\t77000\t>s1>s2>ins>s3>s4>s5',
  'W\tinv\t1\tctgB\t30000\t35000\t<s5<s4<s3<s2<s1',
].join('\n')

test.each([
  // the ramp's ends are the region's: s2 to s4 on ref, with ins on alt
  ['chr:11000-14000', 'ref#0#chr', 'chr:11-14 kb (3 kb)'],
  ['chr:11000-14000', 'alt#1#ctgA', 'ctgA:71-76 kb (5 kb)'],
  // inv enters the region at s3's end and leaves it at s2's start, 1 kb from
  // its own end
  ['chr:11000-13000', 'inv#1#ctgB', 'ctgB:32-34 kb (2 kb)'],
])(
  'the key states the stretch the ramp runs over, the walk across %s: %s',
  (region, name, scale) => {
    const spanned = anchorGraph(gfaGraph(SPANNED), 'ref')
    const color = { field: 'progress' as const }
    const [walk] = walkLift(
      spanned,
      drawnSpec(spanned, {
        walks: [{ name, encoding: { color } }],
        data: { region },
      }),
    )!.walks
    const key = walkKey(walk!)
    expect(key.scale).toBe(scale)
    // the whole walk is still there on hover
    expect(key.hover).toMatch(/\((5|7) kb\)$/)
    expect(key.gaps).toBe('')
  },
)

test('a facet panel states the stretch its ramp runs over, and a cut that is the region states the walk', () => {
  const spanned = anchorGraph(gfaGraph(SPANNED), 'ref')
  const scaleOver = (region?: string) => {
    const spec: GraphSpec = {
      walks: [{ name: 'ref#0#chr' }],
      ...(region ? { data: { region } } : {}),
    }
    const drawn = drawnSpec(spanned, spec)
    const [panel] = facetLifts(spanned, walkLift(spanned, drawn)!, drawn)
    return walkKey(panel!.walks[0]!)
  }
  expect(scaleOver('chr:11000-14000').scale).toMatch(/\(3 kb\)$/)
  expect(scaleOver('chr:10000-15000')).toMatchObject({ hover: undefined })
  expect(scaleOver('chr:10000-15000').scale).toMatch(/\(5 kb\)$/)
  expect(scaleOver().scale).toMatch(/\(5 kb\)$/)
})
