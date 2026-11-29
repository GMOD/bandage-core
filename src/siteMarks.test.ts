import { foldedNodeLines } from './foldedHover'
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
import { paleInk, plainSiteStrokes, siteStrokes } from './renderer/siteMarks'
import {
  PLAIN_SITE,
  STEPPED_SITE,
  drawnSiteEncoding,
  siteEncodingOf,
} from './siteEncoding'
import { foldThreads, threadLayers } from './threadFold'
import {
  SITE_BAND_KEY,
  SITE_PALE_KEY,
  SITE_RANGE_KEY,
  SITE_STEPS_KEY,
  SITE_TICK_KEY,
  lengthLabelKey,
  siteGroupTickKey,
  siteOffKey,
} from './threadKey'
import { walkLift } from './walkHighlight'

import type { NodeWidth } from './nodeWidths'
import type { NodeStroke } from './renderer/types'
import type { SiteEncoding } from './siteEncoding'
import type { Graph, GraphNode, Sites } from './types'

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

type Band = 'stepped' | 'plain'

const encodingOf = (band?: Band) =>
  band === undefined
    ? {}
    : { encoding: { site: band === 'plain' ? PLAIN_SITE : STEPPED_SITE } }

const TICKS: SiteEncoding['ticks'] = { field: 'lengths' }

const foldOf = (sites?: Sites, belowBp = 500, band?: Band) => {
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
    ticks,
  }: { nodeWidth?: NodeWidth; lit?: string[]; ticks?: boolean },
) {
  const folded = siteEncodingOf(graph.threadFold?.encoding?.site)
  const { ticks: _ticks, ...unticked } = folded
  const encoding =
    ticks === undefined
      ? undefined
      : { site: ticks ? { ...unticked, ticks: TICKS } : unticked }
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const batch = buildGeometry({
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    colorScheme: 'uniform',
    contigThickness: 6,
    connectorThickness: 2,
    drawPaths: false,
    nodeWidth,
    ...(encoding ? { encoding } : {}),
    ...(lit.length > 0
      ? {
          highlight: walkLift(
            graph,
            threadLayers(
              graph,
              lit.map(walk => ({ walk })),
            ),
          ),
        }
      : {}),
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  const site = siteOf(graph)!
  const run = batch.nodeStrokeRuns.get(site.id)!
  const entries = graphKey(graph, layout, {
    marks: drawnMarks([batch]),
    referenceName: 'GRCh38 chr',
    lengthLabels: true,
    nodeWidth,
    ...(encoding ? { encoding } : {}),
  }).flatMap(section => section.entries)
  return {
    layout,
    site,
    line: layout.nodePositions[site.id]!,
    strokes: batch.nodeStrokes.slice(run.start, run.start + run.count),
    entries,
    key: entries.map(entry => entry.text),
    marks: drawnMarks([batch]),
    drawnSite: drawnSiteEncoding(graph, nodeWidth, encoding),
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
  expect(graph.threadFold?.sites).toBe('collapsed')
  expect(graph.threadFold?.encoding).toEqual({ site: PLAIN_SITE })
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
  const drawn = steps(strokesOf(siteOf(foldOf(undefined, 500, 'stepped'))!))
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
  const site = siteOf(foldOf(undefined, 500, 'plain'))!
  expect(site.length).toBe(4000)
  const body = plainSiteStrokes({
    groups: site.siteGroups!,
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
  const { strokes, key } = drawSite(foldOf(undefined, 500, 'stepped'), {})
  expect(steps(strokes).map(stroke => stroke.step)).toEqual([8, 5, 4, 2, 1])
  const widths = steps(strokes).map(stroke => stroke.thickness)
  expect(widths.toSorted((a, b) => b - a)).toEqual(widths)
  expect(new Set(widths).size).toBeGreaterThan(1)
  expect(key).toEqual(
    expect.arrayContaining([
      SITE_BAND_KEY,
      SITE_STEPS_KEY,
      siteOffKey('GRCh38 chr'),
    ]),
  )
  expect(key).not.toContain(SITE_PALE_KEY)
})

test('where node width does not count haplotypes, a stepped band draws plain, and the key has no thickness for it', () => {
  for (const nodeWidth of ['uniform', 'depth'] as const) {
    const { strokes, key } = drawSite(foldOf(undefined, 500, 'stepped'), {
      nodeWidth,
    })
    expect([nodeWidth, steps(strokes)]).toEqual([nodeWidth, []])
    expect(strokes.map(stroke => !!stroke.pale)).toEqual([false, true])
    expect(new Set(strokes.map(stroke => stroke.thickness)).size).toBe(1)
    expect(key).not.toContain(SITE_STEPS_KEY)
    expect(key).toEqual(expect.arrayContaining([SITE_BAND_KEY, SITE_PALE_KEY]))
  }
})

test('a plain band draws as two body strokes split at its shortest group, and its key says pale', () => {
  const { strokes, line, key } = drawSite(foldOf(undefined, 500, 'plain'), {})
  expect(key).toContain('pale: not every haplotype this long')
  expect(strokes.map(stroke => !!stroke.pale)).toEqual([false, true])
  expect(alongShare(strokes[0]!, line)).toBeCloseTo(1000 / 4000, 6)
  expect(alongShare(strokes[1]!, line)).toBeCloseTo(3000 / 4000, 6)
  expect(key).toEqual(
    expect.arrayContaining([
      SITE_BAND_KEY,
      SITE_PALE_KEY,
      SITE_RANGE_KEY,
      siteOffKey('GRCh38 chr'),
    ]),
  )
  expect(key).not.toContain(SITE_STEPS_KEY)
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

const splitFold = (band?: Band) => {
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

test.each(['stepped', 'plain'] as const)(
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
  expect(foldOf().threadFold?.encoding?.site?.ticks).toBeUndefined()
  for (const band of ['stepped', 'plain'] as const) {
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
  const plain = drawSite(foldOf(undefined, 500, 'plain'), { ticks: true })
  const groups = plain.site.siteGroups!
  expect(ticksOn(plain.strokes)).toHaveLength(groups.length - 1)
  expect(ticksOn(plain.strokes).map(stroke => stroke.tick)).toEqual([
    1000, 2000, 2600,
  ])
  expect(plain.key).toContain(siteGroupTickKey(500))
  const stepped = drawSite(foldOf(undefined, 500, 'stepped'), { ticks: true })
  expect(ticksOn(stepped.strokes).map(stroke => stroke.tick)).toEqual([
    1000, 1010, 2000, 2600, 4000,
  ])
  expect(stepped.key).toContain(SITE_TICK_KEY)
  for (const off of [
    drawSite(foldOf(), {}),
    drawSite(foldOf(), { ticks: false }),
  ]) {
    expect(off.key).not.toContain(SITE_TICK_KEY)
  }
  const folded = foldThreads(
    loadGraph(SITE, 'site', { referencePath: 'ref#0#chr' }),
    500,
    { encoding: { site: { ...STEPPED_SITE, ticks: TICKS } } },
  )
  const graph = folded.folded ? folded.graph : foldOf()
  expect(graph.threadFold?.encoding?.site?.ticks).toEqual(TICKS)
  expect(ticksOn(drawSite(graph, {}).strokes)).toHaveLength(5)
})

test.each(['stepped', 'plain'] as const)(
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
  for (const band of ['stepped', 'plain'] as const) {
    for (const nodeWidth of ['walks', 'uniform'] as const) {
      for (const ticks of [false, true]) {
        const drawn = drawSite(splitFold(band), { nodeWidth, ticks })
        const stated = siteStatements(drawn.drawnSite).flatMap(statement => {
          const row = SITE_CHANNEL_KEYS.find(
            r => r.channel === statement.channel && r.field === statement.field,
          )
          return statement.channel === 'thickness' &&
            statement.field === 'haplotypes'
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

test('a site encoding with no thickness stated is the plain band, ticks kept, and a stated thickness is kept as stated', () => {
  expect(siteEncodingOf(undefined)).toEqual(PLAIN_SITE)
  expect(siteEncodingOf({})).toEqual(PLAIN_SITE)
  expect(siteEncodingOf({ ticks: TICKS })).toEqual({
    ...PLAIN_SITE,
    ticks: TICKS,
  })
  expect(siteEncodingOf(STEPPED_SITE)).toEqual(STEPPED_SITE)
  expect(siteEncodingOf({ thickness: { field: 'haplotypes' } })).toEqual({
    thickness: { field: 'haplotypes' },
  })
  const unstated = drawSite(foldOf(), {})
  const plain = drawSite(foldOf(undefined, 500, 'plain'), {})
  expect(unstated.site.length).toBe(plain.site.length)
  expect(unstated.strokes).toEqual(plain.strokes)
  expect(unstated.key).toEqual(plain.key)
  expect(
    steps(drawSite(foldOf(undefined, 500, 'stepped'), {}).strokes),
  ).not.toEqual([])
})

test('a site encoding reads a value it does not know as unset', () => {
  expect(
    siteEncodingOf({
      thickness: { field: 'width' },
      lightness: { field: 'haplotypes' },
      ticks: { field: 'every' },
    }),
  ).toEqual(PLAIN_SITE)
  expect(siteEncodingOf('stepped')).toEqual(PLAIN_SITE)
  expect(siteEncodingOf({ ...PLAIN_SITE, ticks: TICKS })).toEqual({
    ...PLAIN_SITE,
    ticks: TICKS,
  })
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

test('the key follows the marks drawn: a band only where one is, whichever sites are open', () => {
  const twoSites = (openSites: { leaves: number; rejoins: number }[]) => {
    const fold = foldThreads(
      loadGraph(TWO, 'two', { referencePath: 'ref#0#chr' }),
      500,
      { openSites },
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
  const one = drawSite(twoSites([bands[0]!]), {}).key
  expect(one).toEqual(
    expect.arrayContaining([SITE_BAND_KEY, siteOffKey('GRCh38 chr')]),
  )
  const none = twoSites(bands)
  expect(none.nodes.some(node => node.alleleLengths)).toBe(false)
  const layout = layoutModeByValue('ordered').run(none, undefined)!
  const batch = buildGeometry({
    graph: none,
    nodeById: new Map(none.nodes.map(n => [n.id, n])),
    nodePositions: layout.nodePositions,
    colorScheme: 'uniform',
    contigThickness: 6,
    connectorThickness: 2,
    drawPaths: false,
    nodeWidth: 'walks',
    axis: { scaleX: 0.1, scaleY: 0.1 },
  })
  const key = graphKey(none, layout, {
    marks: drawnMarks([batch]),
    referenceName: 'GRCh38 chr',
    lengthLabels: true,
  }).flatMap(section => section.entries)
  expect(key.map(entry => entry.text)).toContain(siteOffKey('GRCh38 chr'))
  expect(key.map(entry => entry.text)).not.toContain(SITE_BAND_KEY)
  expect(key.map(entry => entry.text)).not.toContain(SITE_STEPS_KEY)
})

test('a graph with walks that writes lengths beside its lines says what a length is, folded or not, and not where it writes none or draws only the reference', () => {
  const keyText = (graph: Graph, lengthLabels: boolean) => {
    const layout = layoutModeByValue('ordered').run(graph, undefined)!
    const batch = buildGeometry({
      graph,
      nodeById: new Map(graph.nodes.map(n => [n.id, n])),
      nodePositions: layout.nodePositions,
      colorScheme: 'uniform',
      contigThickness: 6,
      connectorThickness: 2,
      drawPaths: false,
      nodeWidth: 'walks',
      axis: { scaleX: 0.1, scaleY: 0.1 },
    })
    return graphKey(graph, layout, {
      marks: drawnMarks([batch]),
      referenceName: 'GRCh38 chr',
      lengthLabels,
    }).flatMap(section => section.entries.map(entry => entry.text))
  }
  const length = 'length: sequence off GRCh38 chr'
  expect(lengthLabelKey('GRCh38 chr')).toBe(length)
  const unfolded = loadGraph(SITE, 'site', { referencePath: 'ref#0#chr' })
  for (const [name, graph] of [
    ['plain', foldOf()],
    ['stepped', foldOf(undefined, 500, 'stepped')],
    ['open', foldOf('open')],
    ['unfolded', unfolded],
  ] as const) {
    expect([name, keyText(graph, true).includes(length)]).toEqual([name, true])
    expect([name, keyText(graph, false).includes(length)]).toEqual([
      name,
      false,
    ])
  }
  expect(keyText(foldOf(), true)).toContain(SITE_RANGE_KEY)
  const referenceOnly = loadGraph(
    [
      'S\ta\t*\tLN:i:5000',
      'S\tb\t*\tLN:i:5000',
      'L\ta\t+\tb\t+\t0M',
      'W\tref\t0\tchr\t0\t10000\t>a>b',
      'W\th1\t1\tchr\t0\t10000\t>a>b',
    ].join('\n'),
    'reference only',
    { referencePath: 'ref#0#chr' },
  )
  expect(keyText(referenceOnly, true)).not.toContain(length)
})

test("every entry of the key for a fold's sites is at most eight words, with no full stop or semicolon", () => {
  const entries = [
    ...drawSite(foldOf(undefined, 500, 'stepped'), { ticks: true }).entries,
    ...drawSite(foldOf(undefined, 500, 'plain'), { ticks: true }).entries,
  ].filter(entry => entry.key.startsWith('site-'))
  expect(new Set(entries.map(entry => entry.key))).toEqual(
    new Set([
      'site-band',
      'site-steps',
      'site-pale',
      'site-tick',
      'site-off',
      'site-range',
    ]),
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
  expect(foldedNodeLines(graph, siteOf(graph)!).slice(0, 6)).toEqual([
    '8 haplotypes',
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
  const variation = (band: Band) => {
    const fold = foldThreads(
      loadGraph(AWAY, 'away', { referencePath: 'ref#0#chr' }),
      500,
      encodingOf(band),
    )
    return fold.folded
      ? fold.graph.paths?.find(path => path.count === 3)?.variation
      : undefined
  }
  expect(variation('stepped')).toBe('3 haplotypes: no smaller differences')
  expect(variation('plain')).toBe(
    '3 haplotypes: 0 bp to 100 bp of smaller differences not drawn, in each',
  )
})

test('a band of several groups keeps its range label, placed ahead of the rest', () => {
  const graph = foldOf(undefined, 500, 'plain')
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const site = siteOf(graph)!
  const candidates = sizeLabelCandidates({
    nodePositions: layout.nodePositions,
    nodeLengths: new Map(graph.nodes.map(node => [node.id, node.length])),
    nodeById: new Map(graph.nodes.map(node => [node.id, node])),
    pxPerBp: 0.1,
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
    { openSites: [band.site!] },
  )
  const graph = fold.folded ? fold.graph : undefined
  const branches = graph?.nodes.filter(node => !node.stable) ?? []
  expect(siteOf(graph!)).toBeUndefined()
  expect(branches.map(node => node.length).toSorted((a, b) => a - b)).toEqual([
    1000, 2000, 2600, 4000,
  ])
  expect(branches.every(node => node.site?.leaves === 5000)).toBe(true)
})
