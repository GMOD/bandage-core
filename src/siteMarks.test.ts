import { foldedNodeLines } from './foldedHover'
import { NODE_PX } from './grammar/channels'
import { walkSpecOf } from './grammar/resolve'
import {
  SITE_CHANNEL_KEYS,
  drawnMarks,
  graphKey,
  siteStatements,
} from './graphKey'
import { sizeLabelCandidates } from './graphLabels'
import { layoutModeByValue } from './layoutModes'
import { loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { FADED_ALPHA, fadeAbgr } from './renderer/colorBits'
import {
  paleInk,
  plainSiteStrokes,
  sharedLength,
  siteStrokes,
} from './renderer/siteMarks'
import { drawnSpec } from './renderer/specFixtures.fixture'
import {
  PLAIN_SITE,
  STEPPED_SITE,
  drawnSiteEncoding,
  siteEncodingOf,
} from './siteEncoding'
import { foldThreads, threadLayers } from './threadFold'
import { SITE_PALE_KEY, SITE_TICK_KEY, siteGroupTickKey } from './threadKey'
import { walkLift } from './walkHighlight'

import type { FoldStep, GraphSpec } from './grammar/spec'
import type { NodeStroke } from './renderer/types'
import type { SiteEncoding } from './siteEncoding'
import type { Graph, GraphNode } from './types'

// one site whose carriers' own sequence is 1,000 bp (three haplotypes), 1,010
// bp, 2,000 bp (two), 2,600 bp and 4,000 bp, between a and b
const OWN = { w: 1000, x: 1010, y: 2000, v: 2600, z: 4000 }
const CARRIERS = ['w', 'w', 'w', 'x', 'y', 'y', 'v', 'z'] as const
const SITE = [
  'S\ta\t*\tLN:i:5000',
  'S\tb\t*\tLN:i:5000',
  ...Object.entries(OWN).map(([name, bp]) => `S\t${name}\t*\tLN:i:${bp}`),
  'L\ta\t+\tb\t+\t0M',
  ...Object.keys(OWN).flatMap(name => [
    `L\ta\t+\t${name}\t+\t0M`,
    `L\t${name}\t+\tb\t+\t0M`,
  ]),
  'W\tref\t0\tchr\t0\t10000\t>a>b',
  ...CARRIERS.map(
    (own, h) => `W\th${h + 1}\t1\tchr\t0\t${10_000 + OWN[own]}\t>a>${own}>b`,
  ),
].join('\n')

const lengthsHeld = CARRIERS.map(own => OWN[own])

const BAND_ENCODINGS = {
  reaching: STEPPED_SITE,
  haplotypes: PLAIN_SITE,
} satisfies Record<string, SiteEncoding>

const NODE_WIDTHS = {
  walks: { field: 'depth', scale: { type: 'linear' } },
  depth: { field: 'depth', scale: { type: 'sqrt' } },
  uniform: { value: NODE_PX },
} satisfies Record<
  string,
  NonNullable<NonNullable<GraphSpec['nodes']>['encoding']>['strokeWidth']
>

const encodingOf = (band?: keyof typeof BAND_ENCODINGS) =>
  band === undefined ? {} : { encoding: BAND_ENCODINGS[band] }

const foldOf = (
  sites?: FoldStep['sites'],
  belowBp = 500,
  band?: keyof typeof BAND_ENCODINGS,
) => {
  const fold = foldThreads(
    loadGraph(SITE, 'site', { referencePath: 'ref#0#chr' }),
    belowBp,
    {
      ...(sites === undefined ? {} : { sites }),
      ...encodingOf(band),
    },
  )
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return fold.graph
}

const siteOf = (graph: Graph) =>
  graph.nodes.find((node): node is GraphNode => !!node.alleleLengths)

const straight = (node: GraphNode) => [
  { x: 0, y: 0 },
  { x: node.length, y: 0 },
]

// the site's band laid straight at 1 bp a unit, a stretch of n haplotypes n
// px wide
const strokesOf = (node: GraphNode) =>
  siteStrokes({
    lengths: node.alleleLengths!,
    longest: node.length,
    segments: straight(node),
    yToX: 1,
    color: 1,
    widthOf: haplotypes => haplotypes,
  })

const steps = (strokes: NodeStroke[]) =>
  strokes.filter(stroke => stroke.step !== undefined)

// the site's node drawn by buildGeometry in an ordered layout, with any
// threads lit, and the strokes on it
function drawSite(
  graph: Graph,
  {
    nodeWidth = 'walks',
    lit = [],
    ticks = false,
  }: { nodeWidth?: keyof typeof NODE_WIDTHS; lit?: string[]; ticks?: boolean },
) {
  const spec = drawnSpec(graph, {
    nodes: { encoding: { strokeWidth: NODE_WIDTHS[nodeWidth] } },
    sites: { ticks: { show: ticks } },
    walks: threadLayers(
      graph,
      lit.map(walk => ({ walk })),
    ).map(walkSpecOf),
  })
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const batch = buildGeometry({
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    spec,
    ...(lit.length > 0 ? { highlight: walkLift(graph, spec) } : {}),
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  const site = siteOf(graph)!
  const run = batch.nodeStrokeRuns.get(site.id)!
  const entries = graphKey(graph, layout, {
    marks: drawnMarks([batch]),
    referenceName: 'GRCh38 chr',
    spec,
  }).flatMap(section => section.entries)
  return {
    layout,
    site,
    line: layout.nodePositions[site.id]!,
    strokes: batch.nodeStrokes.slice(run.start, run.start + run.count),
    entries,
    key: entries.map(entry => entry.text),
    marks: drawnMarks([batch]),
    drawnSite: drawnSiteEncoding(graph, spec),
  }
}

// how far a stroke runs along its node's chord, as a share of the chord
function alongShare(
  stroke: NodeStroke,
  line: readonly { x: number; y: number }[],
) {
  const dx = line.at(-1)!.x - line[0]!.x
  const dy = line.at(-1)!.y - line[0]!.y
  const chord = Math.hypot(dx, dy)
  const first = stroke.points[0]!
  const last = stroke.points.at(-1)!
  return (
    Math.abs(((last.x - first.x) * dx + (last.y - first.y) * dy) / chord) /
    chord
  )
}

test('by default a site is one node at its longest carrier, holding each length its carriers have and the groups it draws open', () => {
  const graph = foldOf()
  const site = siteOf(graph)!
  expect(graph.threadFold?.sites).toBeUndefined()
  expect(graph.threadFold?.encoding).toEqual(PLAIN_SITE)
  expect(site.length).toBe(4000)
  expect(site.alleleLengths).toEqual([
    { length: 1000, haplotypes: 3, longest: 3 },
    { length: 1010, haplotypes: 1, longest: 1 },
    { length: 2000, haplotypes: 2, longest: 2 },
    { length: 2600, haplotypes: 1, longest: 1 },
    { length: 4000, haplotypes: 1, longest: 1 },
  ])
  expect(site.siteGroups).toEqual([
    { length: 1000, minLength: 1000, maxLength: 1010 },
    { length: 2000, minLength: 2000, maxLength: 2000 },
    { length: 2600, minLength: 2600, maxLength: 2600 },
    { length: 4000, minLength: 4000, maxLength: 4000 },
  ])
  expect(graph.nodes.filter(node => !node.stable)).toHaveLength(1)
})

test('open, a site is a node for each group of lengths, and no node holds lengths', () => {
  const graph = foldOf('open')
  expect(siteOf(graph)).toBeUndefined()
  expect(
    graph.nodes
      .filter(node => !node.stable)
      .map(node => node.length)
      .toSorted((a, b) => a - b),
  ).toEqual([1000, 2000, 2600, 4000])
})

test("the stepped band's thickness at each point is the haplotypes at least that long", () => {
  const drawn = steps(strokesOf(siteOf(foldOf(undefined, 500, 'reaching'))!))
  for (const at of [
    0.5, 999.5, 1000.5, 1009.5, 1010.5, 1999.5, 2000.5, 2599.5, 2600.5, 3999.5,
  ]) {
    const covering = drawn.filter(
      stroke => stroke.points[0]!.x <= at && at <= stroke.points.at(-1)!.x,
    )
    expect([at, covering.map(stroke => stroke.thickness * 2)]).toEqual([
      at,
      [lengthsHeld.filter(bp => bp >= at).length],
    ])
  }
})

test("the plain band is laid at its longest group's length, its whole width, solid to its shortest group and pale past it", () => {
  const site = siteOf(foldOf(undefined, 500, 'haplotypes'))!
  expect(site.length).toBe(4000)
  const body = plainSiteStrokes({
    groups: site.siteGroups!,
    shared: sharedLength(site),
    longest: site.length,
    segments: straight(site),
    yToX: 1,
    color: 1,
    width: 8,
    lightness: true,
  })
  expect(
    body.map(stroke => [
      stroke.points[0]!.x,
      stroke.points.at(-1)!.x,
      stroke.thickness,
      stroke.color,
      !!stroke.pale,
    ]),
  ).toEqual([
    [0, 1000, 4, 1, false],
    [1000, 4000, 4, paleInk(1), true],
  ])
  expect(paleInk(1)).not.toBe(1)
  const one = plainSiteStrokes({
    groups: [{ length: 1000, minLength: 990, maxLength: 1010 }],
    shared: 990,
    longest: 1000,
    segments: [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
    ],
    yToX: 1,
    color: 1,
    width: 8,
    lightness: true,
  })
  expect(one.map(stroke => !!stroke.pale)).toEqual([false])
})

test('the band is the same at any threshold under its shortest length, so at any zoom', () => {
  const at500 = siteOf(foldOf(undefined, 500))!
  const at900 = siteOf(foldOf(undefined, 900))!
  expect(at900.alleleLengths).toEqual(at500.alleleLengths)
  expect(at900.length).toBe(at500.length)
  expect(strokesOf(at900)).toEqual(strokesOf(at500))
})

test('a haplotype in two pieces at the site counts once, at its longer length', () => {
  const graph = foldThreads(
    loadGraph(`${SITE}\nW\th8\t1\tchr2\t0\t11000\t>a>w>b`, 'pieces', {
      referencePath: 'ref#0#chr',
    }),
    500,
  )
  const site = graph.folded ? siteOf(graph.graph) : undefined
  expect(site?.alleleLengths?.[0]).toEqual({
    length: 1000,
    haplotypes: 4,
    longest: 3,
  })
})

test('a figure draws the stepped band in steps by the haplotypes at least so long where node width counts them', () => {
  const { strokes, key } = drawSite(foldOf(undefined, 500, 'reaching'), {})
  expect(steps(strokes).map(stroke => stroke.step)).toEqual([8, 5, 4, 2, 1])
  const widths = steps(strokes).map(stroke => stroke.thickness)
  expect(widths.toSorted((a, b) => b - a)).toEqual(widths)
  expect(new Set(widths).size).toBeGreaterThan(1)
  expect(key).not.toContain(SITE_PALE_KEY)
})

test('where node width does not count haplotypes, a stepped band draws plain, and the key has no thickness for it', () => {
  for (const nodeWidth of ['uniform', 'depth'] as const) {
    const { strokes, key } = drawSite(foldOf(undefined, 500, 'reaching'), {
      nodeWidth,
    })
    expect([nodeWidth, steps(strokes)]).toEqual([nodeWidth, []])
    expect(strokes.map(stroke => !!stroke.pale)).toEqual([false, true])
    expect(new Set(strokes.map(stroke => stroke.thickness)).size).toBe(1)
    expect(key).toContain(SITE_PALE_KEY)
  }
})

test('a plain band draws as two body strokes split at its shortest group, and its key keys the pale stretch by a bar of both inks', () => {
  const { strokes, line, key, entries } = drawSite(
    foldOf(undefined, 500, 'haplotypes'),
    {},
  )
  expect(entries.find(entry => entry.key === 'site-pale')).toEqual({
    key: 'site-pale',
    text: 'pale: fewer haplotypes this long',
    swatch: {
      kind: 'width',
      solid: strokes[0]!.color,
      ink: strokes[1]!.color,
      px: 2 * strokes[1]!.thickness,
    },
  })
  expect(strokes.map(stroke => !!stroke.pale)).toEqual([false, true])
  expect(alongShare(strokes[0]!, line)).toBeCloseTo(1000 / 4000, 6)
  expect(alongShare(strokes[1]!, line)).toBeCloseTo(3000 / 4000, 6)
  expect(key).toContain(SITE_PALE_KEY)
})

test('with a walk lifted, the key draws the pale stretch as faint as the band it fades', () => {
  const graph = foldOf(undefined, 500, 'haplotypes')
  const { strokes, marks } = drawSite(graph, { lit: ['ref#0#chr'] })
  const pale = strokes.find(stroke => stroke.pale !== undefined)!
  expect(pale.faded).toBe(true)
  expect(marks.paleBand).toEqual({
    ink: fadeAbgr(pale.color, FADED_ALPHA),
    solid: fadeAbgr(pale.pale!, FADED_ALPHA),
    px: 2 * pale.thickness,
  })
})

// the site with d, 2,000 bp, after b on the reference, which the three
// haplotypes of 1,000 bp skip, so they are a thread of their own
const SPLIT = [
  ...SITE.split('\n').filter(line => !line.startsWith('W')),
  'S\td\t*\tLN:i:2000',
  'L\tb\t+\td\t+\t0M',
  'W\tref\t0\tchr\t0\t12000\t>a>b>d',
  ...CARRIERS.map(
    (own, h) =>
      `W\th${h + 1}\t1\tchr\t0\t${12_000 + OWN[own]}\t>a>${own}>b${own === 'w' ? '' : '>d'}`,
  ),
].join('\n')

const splitFold = (band?: keyof typeof BAND_ENCODINGS) => {
  const fold = foldThreads(
    loadGraph(SPLIT, 'split', { referencePath: 'ref#0#chr' }),
    500,
    encodingOf(band),
  )
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  return fold.graph
}

const lanesOn = (strokes: NodeStroke[]) =>
  strokes.filter(stroke => stroke.walk !== undefined && !stroke.faded)

test.each(['reaching', 'haplotypes'] as const)(
  "a lit thread through a %s band is a lane of one width in its own slot the band's whole length, over the band in grey, and two lit threads two lanes",
  band => {
    const graph = splitFold(band)
    const one = drawSite(graph, { lit: ['h1#1#chr'] })
    const lane = lanesOn(one.strokes)
    expect(lane.length).toBeGreaterThan(0)
    expect(new Set(lane.map(stroke => stroke.thickness)).size).toBe(1)
    expect(
      lane.reduce((sum, stroke) => sum + alongShare(stroke, one.line), 0),
    ).toBeCloseTo(1, 6)
    expect(
      one.strokes.filter(stroke => stroke.faded && stroke.band).length,
    ).toBeGreaterThan(0)
    const two = lanesOn(
      drawSite(graph, { lit: ['h1#1#chr', 'h8#1#chr'] }).strokes,
    )
    expect(new Set(two.map(stroke => stroke.walk))).toEqual(new Set([0, 1]))
    for (const walk of [0, 1]) {
      expect(
        new Set(
          two
            .filter(stroke => stroke.walk === walk)
            .map(stroke => stroke.thickness),
        ).size,
      ).toBe(1)
    }
    const slot = (walk: number) => {
      const first = two.find(stroke => stroke.walk === walk)!
      return JSON.stringify([
        first.points[0],
        first.offsetX,
        first.offsets?.[0],
      ])
    }
    expect(slot(0)).not.toBe(slot(1))
  },
)

test('a band off the lit thread keeps its shape, faded', () => {
  const graph = foldOf()
  const unlit = drawSite(graph, {}).strokes
  const faded = drawSite(graph, { lit: ['ref#0#chr'] }).strokes
  expect(faded.every(stroke => stroke.faded)).toBe(true)
  expect(faded.map(stroke => [stroke.step, stroke.thickness])).toEqual(
    unlit.map(stroke => [stroke.step, stroke.thickness]),
  )
})

const ticksOn = (strokes: NodeStroke[]) =>
  strokes.filter(stroke => stroke.tick !== undefined)

test('by default no band draws a tick across it, stepped or plain, at any node width, lit or not', () => {
  expect(drawSite(foldOf(), {}).drawnSite.ticks).toBe(false)
  for (const band of ['reaching', 'haplotypes'] as const) {
    for (const nodeWidth of ['walks', 'uniform'] as const) {
      for (const lit of [[], ['h1#1#chr'], ['h1#1#chr', 'h8#1#chr']]) {
        const { strokes, line } = drawSite(splitFold(band), { nodeWidth, lit })
        expect(strokes.length).toBeGreaterThan(0)
        for (const stroke of strokes) {
          expect([
            band,
            nodeWidth,
            lit,
            alongShare(stroke, line) > 1e-6,
          ]).toEqual([band, nodeWidth, lit, true])
        }
      }
    }
  }
})

test('with ticks on, a plain band ticks each group short of its end, a stepped band each length, and the key says what a tick is', () => {
  const plain = drawSite(foldOf(undefined, 500, 'haplotypes'), { ticks: true })
  const groups = plain.site.siteGroups!
  expect(ticksOn(plain.strokes)).toHaveLength(groups.length - 1)
  expect(ticksOn(plain.strokes).map(stroke => stroke.tick)).toEqual([
    1000, 2000, 2600,
  ])
  expect(plain.key).toContain(siteGroupTickKey(500))
  const stepped = drawSite(foldOf(undefined, 500, 'reaching'), { ticks: true })
  expect(ticksOn(stepped.strokes).map(stroke => stroke.tick)).toEqual([
    1000, 1010, 2000, 2600, 4000,
  ])
  for (const { strokes } of [plain, stepped]) {
    expect(strokes.map(stroke => stroke.mark)).toEqual(
      strokes.map(stroke => (stroke.tick === undefined ? 'site' : 'tick')),
    )
  }
  expect(stepped.key).toContain(SITE_TICK_KEY)
  for (const off of [
    drawSite(foldOf(), {}),
    drawSite(foldOf(), { ticks: false }),
  ]) {
    expect(off.key).not.toContain(SITE_TICK_KEY)
  }
})

test.each(['reaching', 'haplotypes'] as const)(
  "with ticks on, a lit lane through a %s band ticks the lengths its thread's haplotypes have there, the band's end a little inside it, and a faded band keeps its ticks",
  band => {
    const graph = splitFold(band)
    const { strokes, site } = drawSite(graph, {
      lit: ['h1#1#chr', 'h8#1#chr'],
      ticks: true,
    })
    const laneTicks = (walk: number) =>
      ticksOn(strokes)
        .filter(stroke => stroke.walk === walk)
        .map(stroke => stroke.tick)
    expect(laneTicks(0).length + laneTicks(1).length).toBeGreaterThan(0)
    expect(site.threadLengths).toEqual({
      'h1#1#chr': [1000],
      'h4#1#chr': [1010, 2000, 2600, 4000],
    })
    const faded = drawSite(splitFold(band), { lit: ['ref#0#chr'], ticks: true })
    expect(ticksOn(faded.strokes).length).toBeGreaterThan(0)
  },
)

test('every channel a drawn site encoding states, where a drawn band varies in it, has one key entry, and every such entry a statement', () => {
  for (const band of ['reaching', 'haplotypes'] as const) {
    for (const nodeWidth of ['walks', 'uniform'] as const) {
      for (const ticks of [false, true]) {
        const drawn = drawSite(splitFold(band), { nodeWidth, ticks })
        const stated = siteStatements(drawn.drawnSite).flatMap(statement => {
          const row = SITE_CHANNEL_KEYS.find(
            r => r.channel === statement.channel && r.field === statement.field,
          )
          return statement.channel === 'strokeWidth'
            ? []
            : row === undefined || row.varies(drawn.marks)
              ? [`${statement.channel}:${statement.field}`]
              : []
        })
        const keyed = drawn.entries.flatMap(entry => {
          const row = SITE_CHANNEL_KEYS.find(r => r.key === entry.key)
          return row ? [`${row.channel}:${row.field}`] : []
        })
        expect([band, nodeWidth, ticks, keyed.toSorted()]).toEqual([
          band,
          nodeWidth,
          ticks,
          stated.toSorted(),
        ])
      }
    }
  }
})

test('each channel of a site encoding takes its own default: the plain band where no strokeWidth is stated, and a band pale past its shortest haplotypes unless lightness is null', () => {
  expect(siteEncodingOf(undefined)).toEqual(PLAIN_SITE)
  expect(siteEncodingOf({})).toEqual(PLAIN_SITE)
  expect(siteEncodingOf({ strokeWidth: { field: 'haplotypes' } })).toEqual(
    PLAIN_SITE,
  )
  expect(siteEncodingOf({ lightness: { legend: { title: 'short' } } })).toEqual(
    PLAIN_SITE,
  )
  expect(siteEncodingOf(STEPPED_SITE)).toEqual({
    strokeWidth: { field: 'reaching' },
    lightness: { field: 'reaching' },
  })
  expect(siteEncodingOf({ lightness: null })).toEqual({
    strokeWidth: { field: 'haplotypes' },
    lightness: null,
  })
  for (const stated of [undefined, {}, STEPPED_SITE, { lightness: null }]) {
    expect(siteEncodingOf(siteEncodingOf(stated))).toEqual(
      siteEncodingOf(stated),
    )
  }
  const unstated = drawSite(foldOf(), {})
  const plain = drawSite(foldOf(undefined, 500, 'haplotypes'), {})
  expect(unstated.site.length).toBe(plain.site.length)
  expect(unstated.strokes).toEqual(plain.strokes)
  expect(unstated.key).toEqual(plain.key)
  expect(
    steps(drawSite(foldOf(undefined, 500, 'reaching'), {}).strokes),
  ).not.toEqual([])
})

// a second site, between b and c: 800 bp on four haplotypes and 3,000 on four
const TWO = [
  ...SITE.split('\n').filter(line => !line.startsWith('W')),
  'S\tc\t*\tLN:i:5000',
  'S\tp\t*\tLN:i:800',
  'S\tq\t*\tLN:i:3000',
  'L\tb\t+\tc\t+\t0M',
  'L\tb\t+\tp\t+\t0M',
  'L\tp\t+\tc\t+\t0M',
  'L\tb\t+\tq\t+\t0M',
  'L\tq\t+\tc\t+\t0M',
  'W\tref\t0\tchr\t0\t15000\t>a>b>c',
  ...CARRIERS.map((own, h) => {
    const second = h < 4 ? 'p' : 'q'
    return `W\th${h + 1}\t1\tchr\t0\t${15_000 + OWN[own] + (h < 4 ? 800 : 3000)}\t>a>${own}>b>${second}>c`
  }),
].join('\n')

test("the key follows the marks drawn: a band's pale stretch only where one is, whichever sites are open", () => {
  const twoSites = (sites: { leaves: number; rejoins: number }[]) => {
    const fold = foldThreads(
      loadGraph(TWO, 'two', { referencePath: 'ref#0#chr' }),
      500,
      { sites },
    )
    if (!fold.folded) {
      throw new Error(fold.reason)
    }
    return fold.graph
  }
  const bands = twoSites([]).nodes.flatMap(node =>
    node.alleleLengths && node.site ? [node.site] : [],
  )
  expect(bands).toHaveLength(2)
  const one = drawSite(twoSites([bands[0]!]), {})
  expect(one.marks.paleBand).toBeDefined()
  expect(one.key).toContain(SITE_PALE_KEY)
  const none = twoSites(bands)
  expect(none.nodes.some(node => node.alleleLengths)).toBe(false)
  const layout = layoutModeByValue('ordered').run(none, undefined)!
  const spec = drawnSpec(none, {
    nodes: { encoding: { strokeWidth: NODE_WIDTHS.walks } },
  })
  const batch = buildGeometry({
    graph: none,
    nodeById: new Map(none.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    spec,
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  const key = graphKey(none, layout, {
    marks: drawnMarks([batch]),
    referenceName: 'GRCh38 chr',
    spec,
  }).flatMap(section => section.entries)
  expect(key.map(entry => entry.text)).not.toContain(SITE_PALE_KEY)
})

test("every entry of the key for a fold's sites is at most eight words, with no full stop or semicolon", () => {
  const entries = [
    ...drawSite(foldOf(undefined, 500, 'reaching'), { ticks: true }).entries,
    ...drawSite(foldOf(undefined, 500, 'haplotypes'), { ticks: true }).entries,
  ].filter(entry => entry.key.startsWith('site-'))
  expect(new Set(entries.map(entry => entry.key))).toEqual(
    new Set(['site-pale', 'site-tick']),
  )
  for (const { text } of entries) {
    expect([text, text.split(' ').length <= 8, /[.;]/.test(text)]).toEqual([
      text,
      true,
      false,
    ])
  }
})

test("a band's hover gives each length its haplotypes have, the most carried first, eight at most", () => {
  const graph = foldOf()
  expect(foldedNodeLines(graph, siteOf(graph)!).slice(0, 7)).toEqual([
    '8 haplotypes',
    '89% of the 9 haplotypes drawn',
    '1,000 bp: 3 haplotypes',
    '2,000 bp: 2 haplotypes',
    '1,010 bp: 1 haplotype',
    '2,600 bp: 1 haplotype',
    '4,000 bp: 1 haplotype',
  ])
  const many = Array.from({ length: 10 }, (_, k) => 1000 + 100 * k)
  const wide = [
    'S\ta\t*\tLN:i:5000',
    'S\tb\t*\tLN:i:5000',
    ...many.map((bp, k) => `S\tm${k}\t*\tLN:i:${bp}`),
    'L\ta\t+\tb\t+\t0M',
    ...many.flatMap((_, k) => [
      `L\ta\t+\tm${k}\t+\t0M`,
      `L\tm${k}\t+\tb\t+\t0M`,
    ]),
    'W\tref\t0\tchr\t0\t10000\t>a>b',
    ...many.map(
      (bp, k) => `W\th${k + 1}\t1\tchr\t0\t${10_000 + bp}\t>a>m${k}>b`,
    ),
  ].join('\n')
  const fold = foldThreads(
    loadGraph(wide, 'wide', { referencePath: 'ref#0#chr' }),
    50,
  )
  const band = fold.folded ? siteOf(fold.graph) : undefined
  const lines = fold.folded && band ? foldedNodeLines(fold.graph, band) : []
  expect(lines.filter(line => line.includes(' bp: '))).toHaveLength(8)
  expect(lines).toContain('and 2 more lengths')
})

// one site of three haplotypes, of 600, 700 and 1,600 bp
const AWAY = [
  'S\ta\t*\tLN:i:5000',
  'S\tb\t*\tLN:i:5000',
  'S\tp\t*\tLN:i:600',
  'S\tq\t*\tLN:i:700',
  'S\tr\t*\tLN:i:1600',
  'L\ta\t+\tb\t+\t0M',
  ...['p', 'q', 'r'].flatMap(own => [
    `L\ta\t+\t${own}\t+\t0M`,
    `L\t${own}\t+\tb\t+\t0M`,
  ]),
  'W\tref\t0\tchr\t0\t10000\t>a>b',
  'W\th1\t1\tchr\t0\t10600\t>a>p>b',
  'W\th2\t1\tchr\t0\t10700\t>a>q>b',
  'W\th3\t1\tchr\t0\t11600\t>a>r>b',
].join('\n')

test('what a thread through a band leaves out is what its haplotypes differ by from the band as drawn', () => {
  const variation = (band: keyof typeof BAND_ENCODINGS) => {
    const fold = foldThreads(
      loadGraph(AWAY, 'away', { referencePath: 'ref#0#chr' }),
      500,
      encodingOf(band),
    )
    return fold.folded
      ? fold.graph.paths?.find(path => path.count === 3)?.variation
      : undefined
  }
  expect(variation('reaching')).toBe('3 haplotypes: no smaller differences')
  expect(variation('haplotypes')).toBe(
    '3 haplotypes: 0 bp to 100 bp of smaller differences not drawn, in each',
  )
})

test('a band of several groups keeps its range label, placed ahead of the rest', () => {
  const graph = foldOf(undefined, 500, 'haplotypes')
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const site = siteOf(graph)!
  const candidates = sizeLabelCandidates({
    nodePositions: layout.nodePositions,
    nodeLengths: new Map(graph.nodes.map(node => [node.id, node.length])),
    nodeById: new Map(graph.nodes.map(node => [node.id, node])),
    axis: { scaleX: 0.1, scaleY: 0.1 },
    translateX: 0,
    translateY: 300,
    width: 4000,
    height: 600,
  })
  expect(candidates.find(c => c.id === site.id)?.kept).toBe(true)
})

test('a site a host hands back as open folds as it does open, and every node of it names the site', () => {
  const band = siteOf(foldOf())!
  expect(band.site).toEqual({ leaves: 5000, rejoins: 5000 })
  const fold = foldThreads(
    loadGraph(SITE, 'site', { referencePath: 'ref#0#chr' }),
    500,
    { sites: [band.site!] },
  )
  const graph = fold.folded ? fold.graph : undefined
  const branches = graph?.nodes.filter(node => !node.stable) ?? []
  expect(siteOf(graph!)).toBeUndefined()
  expect(branches.map(node => node.length).toSorted((a, b) => a - b)).toEqual([
    1000, 2000, 2600, 4000,
  ])
  expect(branches.every(node => node.site?.leaves === 5000)).toBe(true)
})
