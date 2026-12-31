// @vitest-environment jsdom

import { COMPRESSED_KEY } from './bubbleSpreads'
import { FACET_TITLE_PX } from './facetGrid'
import { figureSvg } from './figure'
import { figureData } from './figureData'
import { figureScene } from './figureScene'
import { EXON_COLOR } from './genes/exonOutline'
import { siteGenes as genesOnSites } from './genes/siteGenes'
import { gfaGraph } from './gfa/gfaTables'
import { tubeMapLayout } from './layout/tubeMapLayout'
import { walkRows } from './layout/walkRows'
import { layoutModeByValue } from './layoutModes'
import { anchorGraph } from './pathAnchoring'
import { graphBackbone } from './reference'
import * as geometryBuilder from './renderer/GeometryBuilder'
import { LANE_HEADS_AGAINST_KEY } from './renderer/laneHeads'
import { maxOf, minOf } from './util/minMax'
import { version } from './version'

import type { GraphSpec } from './grammar/spec'

const GFA = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\ta1\t+\t0M
L\ta1\t+\tv3\t+\t0M
W\tref\t0\tchr\t0\t9\t>v1>v2>v3
W\talt\t1\tchr\t0\t13\t>v1>a1>v3
W\talt\t2\tchr\t0\t9\t<v3<v2<v1`

const graph = anchorGraph(gfaGraph(GFA), 'ref')
const layout = layoutModeByValue('ordered').run(graph, undefined)!
const walks = [
  { name: 'ref#0#chr' },
  { name: 'alt#1#chr' },
  { name: 'alt#2#chr' },
]

test('a figure is one standalone SVG of the drawing', () => {
  const svg = figureSvg(graph, layout, { spec: { width: 600 } })
  expect(svg).toMatch(
    /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="600"/,
  )
  expect(svg).toContain('<path d="M')
  expect(svg).not.toContain('rgba(')
})

test('lifted walks are keyed above the drawing, one short entry each', () => {
  const svg = figureSvg(graph, layout, {
    spec: { width: 600, walks: walks.slice(0, 2) },
  })
  expect(svg).toMatch(/<tspan font-weight="bold">ref[^<]*<\/tspan>/)
})

test('the faded key calls the faded nodes other haplotypes, or no walk where a path visits none of some', () => {
  const ref = [{ name: 'ref#0#chr' }]
  expect(
    figureSvg(graph, layout, { spec: { width: 600, walks: ref } }),
  ).toContain('other haplotypes')
  const loose = anchorGraph(
    gfaGraph(`${GFA}\nS\tx1\tA\nL\tv3\t+\tx1\t+\t0M`),
    'ref',
  )
  const looseLayout = layoutModeByValue('ordered').run(loose, undefined)!
  expect(
    figureSvg(loose, looseLayout, { spec: { width: 600, walks: ref } }),
  ).toContain('other haplotypes, or no walk')
})

test("a lifted walk's scale is keyed by a gradient whose id holds none of its name, so a name with a quote still writes an SVG that parses", () => {
  const quoted = anchorGraph(gfaGraph(`${GFA}\nP\ta"b\tv1+,a1+,v3+\t*`), 'ref')
  const svg = figureSvg(
    quoted,
    layoutModeByValue('ordered').run(quoted, undefined)!,
    { spec: { width: 600, walks: [{ name: 'a"b' }] } },
  )
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
  expect(parsed.querySelector('parsererror')).toBeNull()
  const gradient = parsed.querySelector('linearGradient')
  expect(gradient?.id).toMatch(/^[\w-]+$/)
  expect(svg).toContain(`fill="url(#${gradient?.id})"`)
  expect(svg).toContain('a&quot;b')
})

test('a figure lays its drawing out once where the key leaves its pane as it was, and again only where the key takes room from it', () => {
  const built = vi.spyOn(geometryBuilder, 'buildGeometry')
  const builds = (
    drawn: Parameters<typeof figureSvg>[1],
    o: Parameters<typeof figureSvg>[2],
  ) => {
    built.mockClear()
    const svg = figureSvg(graph, drawn, o)
    return {
      builds: built.mock.calls.length,
      height: Number(/ height="(\d+)"/.exec(svg)?.[1]),
    }
  }
  expect(builds(layout, { spec: { width: 600 } }).builds).toBe(1)
  expect(
    builds(layout, {
      spec: { width: 600 },
      view: { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 },
    }).builds,
  ).toBe(1)
  expect(
    builds(layout, { spec: { width: 600, walks, facet: { field: 'walk' } } })
      .builds,
  ).toBe(walks.length)
  const square = {
    nodePositions: {
      'v1+': [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
      ],
      'v2+': [
        { x: 100, y: 0 },
        { x: 100, y: 100 },
      ],
      'v3+': [
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      'a1+': [
        { x: 0, y: 100 },
        { x: 0, y: 50 },
      ],
    },
  }
  expect(builds(square, { spec: { width: 600, height: 400 } })).toEqual({
    builds: 2,
    height: 400,
  })
  built.mockRestore()
})

test('a scene names each walk it was asked to lift that the graph holds none of among its fallbacks, with the name stated', () => {
  const asked = [
    { name: 'ref#0#chr' },
    { name: 'alt#1#chrTYPO' },
    { name: 'alt#1#chrTYPO' },
    { name: 'alt#2#chr' },
    { name: 'HG002#1#chr' },
  ]
  const unmatched = (spec: GraphSpec) =>
    figureScene(graph, layout, { spec })
      .fallbacks.filter(fallback => fallback.code === 'walk-unmatched')
      .map(fallback => fallback.stated)
  expect(unmatched({ walks: asked })).toEqual([
    'alt#1#chrTYPO',
    'alt#1#chrTYPO',
    'HG002#1#chr',
  ])
  expect(unmatched({ walks })).toEqual([])
  expect(unmatched({})).toEqual([])
  expect(unmatched({ walks: [{ name: 'none#0#chr' }] })).toEqual(['none#0#chr'])
})

test('a key too wide for the figure wraps onto more lines above the drawing', () => {
  const svg = figureSvg(graph, layout, { spec: { width: 200, walks } })
  const header = svg.slice(0, svg.indexOf('<svg y="'))
  const keys = [
    ...header.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\)"/g),
  ].map(m => ({ x: Number(m[1]), y: Number(m[2]) }))
  expect(header).toContain(LANE_HEADS_AGAINST_KEY)
  expect(keys).toHaveLength(walks.length + 1)
  expect(new Set(keys.map(k => k.y)).size).toBeGreaterThan(1)
  expect(maxOf(keys.map(k => k.x))).toBeLessThan(200)
  const drawingAt = Number(/<svg y="([\d.]+)"/.exec(svg)![1])
  expect(drawingAt).toBeGreaterThanOrEqual(maxOf(keys.map(k => k.y)) + 16)
})

test('by sample, a sample takes a row and its haplotypes the columns', () => {
  const svg = figureSvg(graph, layout, {
    spec: { width: 600, walks, facet: { field: 'sample' } },
  })
  const panels = [...svg.matchAll(/<svg x="(\d+)" y="(\d+)"/g)].map(m => [
    Number(m[1]),
    Number(m[2]),
  ])
  expect(panels).toHaveLength(3)
  const [ref, one, two] = panels
  expect(ref![0]).toBe(0)
  expect(one![0]).toBe(0)
  expect(two![0]).toBeGreaterThan(0)
  expect(one![1]).toBe(two![1])
  expect(one![1]).toBeGreaterThan(ref![1]!)
  expect(svg).not.toContain('reversed')
})

const backbone = graphBackbone(graph)!.contigs[0]!.refName
const genes = [
  {
    name: 'GENE1',
    refName: backbone,
    start: 1,
    end: 8,
    strand: 1,
    exons: [
      { start: 1, end: 3 },
      { start: 5, end: 8 },
    ],
  },
]

// the screen x of every point the drawing's paths visit
function inkSpan(svg: string) {
  const xs = [...svg.matchAll(/<path d="([^"]+)"/g)].flatMap(m =>
    [...m[1]!.matchAll(/[ML](-?[\d.]+) /g)].map(p => Number(p[1])),
  )
  return maxOf(xs) - minOf(xs)
}

// A popped bubble is a sliver of the window it was cut from, and only a
// layout whose x is reference bp fits to the window at all
test('fitted to the drawing, a figure ignores how wide the window was', () => {
  const region = { refName: 'chr', start: 0, end: 900 }
  const anchored = layoutModeByValue('anchored').run(graph, region)!
  expect(anchored.referenceAxis).toBe(true)
  const data = { region: 'chr:0-900' }
  const windowed = figureSvg(graph, anchored, { spec: { width: 600, data } })
  const fitted = figureSvg(graph, anchored, {
    spec: { width: 600, data, frame: 'drawing' },
  })
  expect(inkSpan(fitted)).toBeGreaterThan(3 * inkSpan(windowed))
})

test("the ramp spans a view's colour domain where it states one", () => {
  const spec: GraphSpec = {
    width: 600,
    data: { region: 'chr:0-9' },
    nodes: { encoding: { color: { field: 'position' } } },
  }
  expect(
    figureSvg(graph, layout, {
      spec: {
        ...spec,
        nodes: {
          encoding: {
            color: {
              field: 'position',
              scale: { domainMin: 0, domainMax: 900 },
            },
          },
        },
      },
    }),
  ).not.toBe(figureSvg(graph, layout, { spec }))
})

test('the ramp key names the sample and contig, or what the host says, over the span it runs', () => {
  const spec: GraphSpec = {
    width: 600,
    data: { region: 'ref#0#chr:0-9' },
    nodes: { encoding: { color: { field: 'position' } } },
  }
  const svg = figureSvg(graph, layout, { spec })
  expect(svg).toContain('position on ref chr')
  expect(svg).toContain('<text y="28">1-9 (9 bp)</text>')
  expect(
    figureSvg(graph, layout, {
      spec: { ...spec, labels: { reference: { value: 'hg38 chr6' } } },
    }),
  ).toContain('position on hg38 chr6')
})

test('genes.encoding.color draws and keys each gene in its own colour, over nodes of one colour as a fill and over the reference ramp as an outline', () => {
  const drawn = (color: GraphSpec['nodes'], scaled: boolean) =>
    figureSvg(graph, layout, {
      spec: {
        width: 600,
        nodes: color,
        genes: {
          encoding: {
            color: scaled
              ? {
                  field: 'gene',
                  scale: { domain: ['GENE1'], range: ['#d62728'] },
                  legend: { title: 'Operon' },
                }
              : { value: '#d62728' },
          },
        },
      },
      genes,
    })
  const plain = drawn({ encoding: { color: { value: '#cccccc' } } }, true)
  expect(plain).toContain('stroke="#d62728"')
  expect(plain).toContain('stroke="#961b1c"')
  expect(plain).not.toContain(EXON_COLOR)
  expect(plain).toMatch(/Operon<\/[^]*>GENE1<\/text>/)
  const ramp = drawn({ encoding: { color: { field: 'position' } } }, false)
  expect(ramp).toContain('stroke="#d62728"')
  expect(ramp).not.toContain('stroke="#961b1c"')
})

test('genes outline their exons, are named under their pins and keyed', () => {
  const svg = figureSvg(graph, layout, { spec: { width: 600 }, genes })
  expect(svg).toContain('mask="url(#exons0)"')
  expect(svg).toContain(
    '<tspan font-style="italic" font-weight="600">GENE1</tspan>',
  )
  expect(svg).toContain('>exon</text>')
  expect(figureSvg(graph, layout, { spec: { width: 600 } })).not.toContain(
    '>exon<',
  )
})

test("a site's genes are drawn on its node, named and keyed with no gene on the reference read", () => {
  const exons = [
    { start: 1, end: 2 },
    { start: 4, end: 5 },
  ]
  const siteGenes = genesOnSites(
    new Map([
      [
        'a1+',
        [
          {
            carrier: { path: 'alt#1#chr', start: 0, bp: 6 },
            genes: [
              {
                name: 'GSTT1',
                refName: 'chr',
                start: 1,
                end: 5,
                strand: 1,
                exons,
              },
            ],
          },
        ],
      ],
    ]),
  )
  const spec: GraphSpec = { width: 600 }
  const svg = figureSvg(graph, layout, { spec, siteGenes })
  expect(svg).toContain('mask="url(#exons0)"')
  expect(svg).toMatch(
    /<tspan font-style="italic" font-weight="600">GSTT1<\/tspan>, \d+ hap\./,
  )
  expect(svg).toContain('>exon</text>')
  const uncounted = figureSvg(graph, layout, {
    spec: { ...spec, labels: { carriers: { show: false } } },
    siteGenes,
  })
  expect(uncounted).toMatch(
    /<tspan font-style="italic" font-weight="600">GSTT1<\/tspan></,
  )
  expect(uncounted).not.toContain('hap.')
  expect(figureData(graph, layout, { spec, siteGenes }).pins.gene).toEqual([
    'GSTT1',
  ])
  const hidden = { ...spec, genes: { show: false } }
  expect(figureSvg(graph, layout, { spec: hidden, siteGenes })).toBe(
    figureSvg(graph, layout, { spec: hidden }),
  )
  expect(
    figureData(graph, layout, { spec: hidden, siteGenes }).pins.gene,
  ).toEqual([])
})

test('a walk-rows key too wide for the figure wraps entry by entry', () => {
  const svg = figureSvg(graph, layout, {
    spec: { width: 200 },
    walkRows: walkRows(graph, undefined)!,
  })
  const header = svg.slice(0, svg.indexOf('<svg y="'))
  const keys = [
    ...header.matchAll(/<g transform="translate\(([\d.]+) ([\d.]+)\)"/g),
  ].map(m => ({ x: Number(m[1]), y: Number(m[2]) }))
  expect(keys.length).toBeGreaterThan(1)
  expect(new Set(keys.map(k => k.y)).size).toBeGreaterThan(1)
  expect(maxOf(keys.map(k => k.x))).toBeLessThan(200)
})

test('walk rows in a strip sit under the drawing, labelled and keyed', () => {
  const plain = figureSvg(graph, layout, { spec: { width: 600 } })
  const rows = walkRows(graph, undefined)!
  const svg = figureSvg(graph, layout, {
    spec: { width: 600, walks: [{ name: 'alt#1#chr' }] },
    walkStrip: {
      rows,
      rowGenes: new Map([
        [
          rows.rows[0]!.name,
          [{ name: 'ALTGENE', start: 0, end: 6, exons: [] }],
        ],
      ]),
      rowGeneGaps: { untracked: 1, unread: 0 },
    },
  })
  const height = (s: string) => Number(/height="(\d+)"/.exec(s)![1])
  expect(height(svg)).toBeGreaterThan(height(plain))
  expect(svg.match(/data-testid="graph-walk-row"/g)).toHaveLength(2)
  expect(svg).toContain('<title>ALTGENE</title>')
  expect(svg).toMatch(/font-weight="600">alt#1<\/text>/)
  expect(svg).toMatch(/>gene<\/text>/)
  expect(svg).toMatch(
    /<linearGradient id="strip-\d+-ink" gradientUnits="userSpaceOnUse"/,
  )
})

test("a figure handed a spec and no rows reads the strip rows.show asks for off the graph, kept and ordered as rows says, where it drew none and said nothing; a strip a host hands is drawn as handed, and a host's pane at its view draws only that", () => {
  const rowCount = (svg: string) =>
    svg.match(/data-testid="graph-walk-row"/g)?.length ?? 0
  const shown = (rows: GraphSpec['rows']) =>
    figureSvg(graph, layout, { spec: { width: 600, rows } })
  expect(rowCount(shown(undefined))).toBe(0)
  expect(rowCount(shown({ kept: ['alt#2'] }))).toBe(0)
  expect(rowCount(shown({ show: true }))).toBe(2)
  const kept = shown({ show: true, kept: ['alt#2'] })
  expect(rowCount(kept)).toBe(1)
  expect(kept).toMatch(/>alt#2<\/text>/)
  expect(kept).not.toMatch(/>alt#1<\/text>/)
  const handed = walkRows(graph, undefined)!
  expect(
    rowCount(
      figureSvg(graph, layout, {
        spec: { width: 600, rows: { show: true } },
        walkStrip: { rows: { ...handed, rows: handed.rows.slice(0, 1) } },
      }),
    ),
  ).toBe(1)
  expect(
    rowCount(
      figureSvg(graph, layout, {
        spec: { width: 600, height: 300, rows: { show: true } },
        view: { scaleX: 3, scaleY: 3, translateX: 40, translateY: 120 },
      }),
    ),
  ).toBe(0)
})

test('the walk-rows key names the boxes by the annotation given', () => {
  const rows = walkRows(graph, undefined)!
  const svg = figureSvg(graph, layout, {
    spec: { width: 600 },
    walkRows: rows,
    rowGenes: new Map([
      [rows.rows[0]!.name, [{ name: 'ALTTE', start: 0, end: 6, exons: [] }]],
    ]),
    rowGeneGaps: { untracked: 1, unread: 0 },
    rowAnnotation: 'TE',
  })
  expect(svg).toMatch(/>TE<\/text>/)
  expect(svg).toMatch(/>no TE track for 1 row<\/text>/)
})

test('the SVG names the version that drew it and the spec it drew', () => {
  const spec: GraphSpec = {
    width: 600,
    data: { url: 'walks.gfa' },
    layout: { mode: 'ordered' },
  }
  const svg = figureSvg(graph, layout, { spec })
  const metadata = /<metadata>(.*?)<\/metadata>/.exec(svg)![1]!
  expect(JSON.parse(metadata.replaceAll('&quot;', '"'))).toEqual({
    generator: `@jbrowse/bandage-core@${version}`,
    spec,
  })
})

// A change to what a figure draws shows here as a diff of the saved figure,
// to be accepted with `vitest -u` when it is meant
test('one figure draws as it did', async () => {
  const svg = figureSvg(graph, layout, {
    spec: { width: 600, walks, facet: { field: 'sample' } },
    genes,
  })
  await expect(
    svg.replace(/bandage-core@[^&]+/, 'bandage-core@VERSION'),
  ).toMatchFileSnapshot('__snapshots__/figure_walks.svg')
})

test('a figure keys the arches it draws as skipping part of the reference, by the arch alone, however short', () => {
  const skipped = anchorGraph(
    gfaGraph(`${GFA}\nL\tv1\t+\tv3\t+\t0M\nW\tdel\t1\tchr\t0\t7\t>v1>v3`),
    'ref',
  )
  const skippedLayout = layoutModeByValue('ordered').run(skipped, undefined)!
  for (const width of [600, 120]) {
    const svg = figureSvg(skipped, skippedLayout, {
      spec: { width, layout: { mode: 'ordered' } },
    })
    expect(svg).toMatch(
      /<g transform="translate\(0 9\)"><path d="M0,3C4,-6 14,-6 18,3" fill="none"[^>]*\/><\/g><text[^>]*>skips part of ref chr</,
    )
    // dots in the key as in the drawing, whose link beside it is a line
    expect(svg).toContain('stroke-dasharray="0 5"')
    expect(svg).toMatch(/d="(M[\d.]+ [\d.]+h0){3,}" [^>]*stroke-width="2"/)
    expect(svg).toMatch(/d="M\S+ \S+C[^"h]*" [^>]*stroke-width="1"/)
  }
  const plain = figureSvg(graph, layout, { spec: { width: 600 } })
  expect(plain).not.toMatch(/skips part of [^<]+/)
})

test("at a host's frame a figure draws that pane: its height, the drawing where the frame puts it, and the key of what it shows", () => {
  const skipped = anchorGraph(
    gfaGraph(`${GFA}\nL\tv1\t+\tv3\t+\t0M\nW\tdel\t1\tchr\t0\t7\t>v1>v3`),
    'ref',
  )
  const skippedLayout = layoutModeByValue('ordered').run(skipped, undefined)!
  const frame = { scaleX: 3, scaleY: 3, translateX: 40, translateY: 120 }
  const framed = figureSvg(skipped, skippedLayout, {
    spec: { width: 600, height: 300 },
    view: frame,
  })
  expect(framed).toMatch(/<svg y="\d+(\.\d+)?" width="600" height="300">/)
  const [first] = skippedLayout.nodePositions['v1+']!
  expect(framed).toContain(
    `M${+(first!.x * 3 + 40).toFixed(1)} ${+(first!.y * 3 + 120).toFixed(1)}L`,
  )
  expect(framed).toMatch(/skips part of [^<]+/)
  const past = figureSvg(skipped, skippedLayout, {
    spec: { width: 600, height: 300 },
    view: { ...frame, translateX: -10_000 },
  })
  expect(past).not.toMatch(/skips part of [^<]+/)
  expect(figureSvg(skipped, skippedLayout, { spec: { width: 600 } })).toMatch(
    /skips part of [^<]+/,
  )
})

test('a figure keys a layout whose lengths are compressed as not to scale, once', () => {
  const compressed = figureSvg(
    graph,
    { ...layout, compressed: true },
    { spec: { width: 600 } },
  )
  expect(compressed).toMatch(
    new RegExp(`<text y="13">${COMPRESSED_KEY}</text>`),
  )
  expect(compressed.split(COMPRESSED_KEY)).toHaveLength(2)
  expect(figureSvg(graph, layout, { spec: { width: 600 } })).not.toContain(
    COMPRESSED_KEY,
  )
  const panels = figureSvg(
    graph,
    { ...layout, compressed: true },
    {
      spec: {
        width: 600,
        walks: walks.slice(0, 2),
        facet: { field: 'sample' },
      },
    },
  )
  expect(panels.split(COMPRESSED_KEY)).toHaveLength(2)
  expect(panels.indexOf(COMPRESSED_KEY)).toBeLessThan(
    panels.indexOf('<svg x="'),
  )
})

test('a figure split into panels keys the skips once, above the grid, only when a panel draws one', () => {
  const skipped = anchorGraph(
    gfaGraph(
      `${GFA}\nL\tv1\t+\tv3\t+\t0M\nW\tdel\t1\tchr\t0\t7\t>v1>v3\nW\tdel\t2\tchr\t0\t7\t>v1>v3`,
    ),
    'ref',
  )
  const skippedLayout = layoutModeByValue('ordered').run(skipped, undefined)!
  const svg = figureSvg(skipped, skippedLayout, {
    spec: {
      width: 600,
      walks: [{ name: 'ref#0#chr' }, { name: 'del#1#chr' }],
      facet: { field: 'sample' },
    },
  })
  expect(svg.match(/skips part of [^<]+/g)).toHaveLength(1)
  const keyAt = svg.search(/skips part of [^<]+/)
  expect(keyAt).toBeLessThan(svg.indexOf('<svg x="'))
  expect(
    minOf([...svg.matchAll(/<svg x="\d+" y="(\d+)"/g)].map(m => Number(m[1]))),
  ).toBeGreaterThan(FACET_TITLE_PX)

  const allTake = figureSvg(skipped, skippedLayout, {
    spec: {
      width: 600,
      walks: [{ name: 'del#1#chr' }, { name: 'del#2#chr' }],
      facet: { field: 'walk' },
    },
  })
  expect(allTake).toContain('<svg x="')
  expect(allTake.match(/skips part of [^<]+/g)).toHaveLength(1)
  expect(
    figureSvg(graph, layout, {
      spec: { width: 600, walks, facet: { field: 'sample' } },
    }),
  ).not.toMatch(/skips part of [^<]+/)
})

// R walks three reference nodes; A leaves it for a 75 kb loop the cut did not
// load, a placeholder, and comes back
const UNLOADED = `S\tr1\t*\tLN:i:20000
S\tr2\t*\tLN:i:30000
S\tr3\t*\tLN:i:25000
S\tp1\t*\tLN:i:75000\tnl:i:1
L\tr1\t+\tr2\t+\t0M
L\tr2\t+\tr3\t+\t0M
L\tr1\t+\tp1\t+\t0M
L\tp1\t+\tr3\t+\t0M
W\tR\t0\tchr\t0\t75000\t>r1>r2>r3
W\tA\t1\tchr\t0\t120000\t>r1>p1>r3`

// the reference's lengths stood beside the variants as if they were theirs:
// "539 bp" beside a curl at SV-del-100k+ that was a 3 kb skip
test("a figure writes the length of every node but the reference's by default, and a placeholder's alone with node lengths off", () => {
  const unloaded = anchorGraph(gfaGraph(UNLOADED), 'R')
  const unloadedLayout = layoutModeByValue('anchored').run(unloaded, undefined)!
  const svg = figureSvg(unloaded, unloadedLayout)
  expect(svg).toContain('length only: sequence not read</text>')
  expect(svg).not.toContain('yet')
  const written = (nodeLengths?: boolean) =>
    [
      ...figureSvg(unloaded, unloadedLayout, {
        spec: {
          width: 900,
          ...(nodeLengths === undefined
            ? {}
            : { labels: { lengths: { show: nodeLengths } } }),
        },
      }).matchAll(/>(\d+ kb)<\/text>/g),
    ].map(m => m[1])
  expect(written()).toEqual(['75 kb'])
  expect(written(false)).toEqual(['75 kb'])
  expect(written(true)).toEqual(['75 kb'])
})

// two haplotypes' 75 kb placeholders, laid on one loop 30 px over the
// reference: one length names it, and none where the loop is too short to
// hold the length
test('a figure writes one length for two placeholders drawn on one loop, none where the loop is too short to hold it, and its key counts the rest', () => {
  const twin = anchorGraph(
    gfaGraph(
      `${UNLOADED}\nS\tp2\t*\tLN:i:75000\tnl:i:1\nL\tr1\t+\tp2\t+\t0M\nL\tp2\t+\tr3\t+\t0M`,
    ),
    'R',
  )
  const laid = layoutModeByValue('anchored').run(twin, undefined)!
  const ids = Object.keys(laid.nodePositions)
  const [start] = laid.nodePositions[ids.find(id => id.startsWith('r2'))!]!
  const drawn = (units: number) =>
    figureSvg(twin, {
      ...laid,
      nodePositions: {
        ...laid.nodePositions,
        ...Object.fromEntries(
          ids
            .filter(id => id.startsWith('p'))
            .map(id => [
              id,
              [
                { x: start!.x, y: start!.y - 30 },
                { x: start!.x + units, y: start!.y - 30 },
              ],
            ]),
        ),
      },
    })
  const leader =
    /<line [^>]*stroke="#18181c" stroke-width="0.8" stroke-opacity="0.6"\/>/
  const loop = drawn(6000)
  expect([...loop.matchAll(/>75 kb<\/text>/g)]).toHaveLength(1)
  expect(loop).not.toMatch(leader)
  expect(loop).toContain('>1 unlabelled, 75 kb<')
  const speck = drawn(30)
  expect(speck).not.toMatch(/>75 kb<\/text>/)
  expect(speck).not.toMatch(leader)
  expect(speck).toContain('>2 unlabelled, each 75 kb<')
})

// at 1600 px the two named genes' pins lie apart enough that both keep their
// names
test("a lifted walk's own copy of a gene is named with its haplotype, and a gene with no symbol beside one that has is named nowhere", () => {
  const gene = (name: string, refName: string, start: number, end: number) => ({
    name,
    refName,
    start,
    end,
    strand: 1,
    exons: [{ start, end }],
  })
  const drawn = [
    gene('REFG', 'ref#0#chr', 0, 9),
    gene('LOC100130417', 'ref#0#chr', 2, 5),
    gene('OWNG', 'alt#1#chr', 4, 10),
  ]
  const lifted = {
    genes: drawn,
    spec: { walks: [{ name: 'alt#1#chr' }], width: 1600 },
  }
  const svg = figureSvg(graph, layout, lifted)
  expect(svg).toContain('>OWNG · alt#1</tspan>')
  expect(svg).toContain('>REFG</tspan>')
  expect(svg).not.toContain('>LOC100130417</tspan>')
  const d = figureData(graph, layout, lifted)
  expect(d.pins.gene).toEqual(['REFG', 'LOC100130417', 'OWNG'])
  expect(d.pins.label).toEqual(['REFG', null, 'OWNG · alt#1'])
  expect(
    d.labels.text.filter((_, i) => d.labels.kind[i] === 'gene').sort(),
  ).toEqual(['OWNG · alt#1', 'REFG'])
})

// A 1 bp SNP, a 1 bp deletion and a 2 bp insertion beside a 300 bp allele, on
// a straight reference at 1 bp a layout unit: at a 1200 px figure the three
// small ones are under 3 px and the allele is over a hundred
const SITES = [
  `S\tr1\t${'A'.repeat(1000)}`,
  'S\tr2\tC',
  `S\tr3\t${'A'.repeat(500)}`,
  'S\tr4\tG',
  `S\tr5\t${'A'.repeat(498)}`,
  `S\tr6\t${'A'.repeat(400)}`,
  `S\tr7\t${'A'.repeat(300)}`,
  'S\ta1\tT',
  'S\ti1\tTT',
  `S\tb1\t${'T'.repeat(300)}`,
  'L\tr1\t+\tr2\t+\t0M',
  'L\tr2\t+\tr3\t+\t0M',
  'L\tr3\t+\tr4\t+\t0M',
  'L\tr4\t+\tr5\t+\t0M',
  'L\tr5\t+\tr6\t+\t0M',
  'L\tr6\t+\tr7\t+\t0M',
  'L\tr1\t+\ta1\t+\t0M',
  'L\ta1\t+\tr3\t+\t0M',
  'L\tr3\t+\tr5\t+\t0M',
  'L\tr5\t+\ti1\t+\t0M',
  'L\ti1\t+\tr6\t+\t0M',
  'L\tr5\t+\tb1\t+\t0M',
  'L\tb1\t+\tr7\t+\t0M',
  'W\tref\t0\tchr\t0\t2700\t>r1>r2>r3>r4>r5>r6>r7',
  'W\tw\t1\tchr\t0\t*\t>r1>a1>r3>r5>i1>r6>r7',
  'W\tw\t2\tchr\t0\t*\t>r1>r2>r3>r5>b1>r7',
].join('\n')

const at = (x0: number, x1: number, y = 0) => [
  { x: x0, y },
  { x: x1, y },
]

const sites = anchorGraph(gfaGraph(SITES), 'ref')
const sitesLayout = {
  nodePositions: {
    'r1+': at(0, 1000),
    'r2+': at(1000, 1001),
    'r3+': at(1001, 1501),
    'r4+': at(1501, 1502),
    'r5+': at(1502, 2000),
    'r6+': at(2000, 2400),
    'r7+': at(2400, 2700),
    'a1+': at(1000, 1001, 20),
    'i1+': at(2000, 2002, 20),
    'b1+': at(2000, 2400, 40),
  },
}

test.each([
  ['bare', undefined, '__snapshots__/figure_lod_off.svg'],
  [
    'with two walks lifted',
    [{ name: 'w#1#chr' }, { name: 'w#2#chr' }],
    '__snapshots__/figure_lod_off_lifted.svg',
  ],
])(
  'with small sites drawn as nodes, a figure %s draws every node',
  async (_, lifted, file) => {
    const svg = figureSvg(sites, sitesLayout, {
      spec: {
        ...(lifted ? { walks: lifted } : {}),
        sites: { small: { show: true } },
      },
    })
    await expect(
      svg.replace(/bandage-core@[^&]+/, 'bandage-core@VERSION'),
    ).toMatchFileSnapshot(file)
  },
)

test('by default a figure folds its small sites and draws the allele, with no key line for what it folded', () => {
  // the 1 bp allele and the 2 bp insertion laid beside the reference, so
  // they are drawn small
  const beside = {
    nodePositions: {
      ...sitesLayout.nodePositions,
      'a1+': at(1000, 1001, 1),
      'i1+': at(2000, 2002, 1),
    },
  }
  const folded = figureSvg(sites, beside)
  const drawn = figureSvg(sites, beside, {
    spec: { sites: { small: { show: true } } },
  })
  expect(folded).not.toMatch(/not drawn|too small/)
  expect(drawn).not.toMatch(/not drawn|too small/)
  expect(folded).not.toMatch(/Tick/)
  const strokes = (svg: string) =>
    svg
      .match(/ d="[^"]*"/g)
      ?.join('')
      .match(/M/g)?.length ?? 0
  expect(strokes(folded)).toBeLessThan(strokes(drawn))
  expect(folded).not.toContain('<line x1="9" x2="9"')
})

// A 5 bp loop the cut did not load, a placeholder, between 10 kb flanks: at
// a 1200 px figure it is well under SMALL_SITE_PX
const SMALL_LOOP = [
  `S\tr1\t${'A'.repeat(10_000)}`,
  'S\tr2\tC',
  `S\tr3\t${'A'.repeat(10_000)}`,
  'S\tp1\t*\tLN:i:5\tnl:i:1',
  'L\tr1\t+\tr2\t+\t0M',
  'L\tr2\t+\tr3\t+\t0M',
  'L\tr1\t+\tp1\t+\t0M',
  'L\tp1\t+\tr3\t+\t0M',
  'W\tR\t0\tchr\t0\t20001\t>r1>r2>r3',
  'W\tA\t1\tchr\t0\t*\t>r1>p1>r3',
].join('\n')
const smallLoopLayout = {
  nodePositions: {
    'r1+': [
      { x: 0, y: 0 },
      { x: 10_000, y: 0 },
    ],
    'r2+': [
      { x: 10_000, y: 0 },
      { x: 10_001, y: 0 },
    ],
    'r3+': [
      { x: 10_001, y: 0 },
      { x: 20_001, y: 0 },
    ],
    'p1+': [
      { x: 9000, y: 1000 },
      { x: 11_001, y: 1000 },
    ],
  },
}

test('a figure writes no length for a placeholder it folded, and writes it with small sites drawn as nodes', () => {
  const loop = anchorGraph(gfaGraph(SMALL_LOOP), 'R')
  expect(loop.nodes.find(n => n.id === 'p1+')?.placeholder).toBe(true)
  const lengths = (svg: string) =>
    [...svg.matchAll(/>(\d+ bp)<\/text>/g)].map(m => m[1])
  expect(
    lengths(
      figureSvg(loop, smallLoopLayout, {
        spec: { sites: { small: { show: true } } },
      }),
    ),
  ).toEqual(['5 bp'])
  const folded = figureSvg(loop, smallLoopLayout)
  expect(lengths(folded)).toEqual([])
})

test('a figure outlines no exon on a node it folded, and outlines it with small sites drawn as nodes', () => {
  const allele = anchorGraph(
    gfaGraph(
      [
        `S\tr1\t${'A'.repeat(10_000)}`,
        'S\tr2\tC',
        `S\tr3\t${'A'.repeat(10_000)}`,
        'S\ta1\tT',
        'L\tr1\t+\tr2\t+\t0M',
        'L\tr2\t+\tr3\t+\t0M',
        'L\tr1\t+\ta1\t+\t0M',
        'L\ta1\t+\tr3\t+\t0M',
        'W\tR\t0\tchr\t0\t20001\t>r1>r2>r3',
        'W\tA\t1\tchr\t0\t20001\t>r1>a1>r3',
      ].join('\n'),
    ),
    'R',
  )
  const laid = {
    nodePositions: {
      'r1+': at(0, 10_000),
      'r2+': at(10_000, 10_001),
      'r3+': at(10_001, 20_001),
      'a1+': at(10_000, 10_001, 2),
    },
  }
  const onAllele = [
    {
      name: 'ONA1',
      refName: 'A#1#chr',
      start: 10_000,
      end: 10_001,
      strand: 1,
      exons: [{ start: 10_000, end: 10_001 }],
    },
  ]
  const masks = (svg: string) => svg.match(/<mask /g)?.length ?? 0
  expect(
    masks(
      figureSvg(allele, laid, {
        genes: onAllele,
        spec: { sites: { small: { show: true } } },
      }),
    ),
  ).toBe(1)
  expect(masks(figureSvg(allele, laid, { genes: onAllele }))).toBe(0)
})

describe('a figure draws each part its spec shows, and leaves out each it hides', () => {
  const twice = anchorGraph(
    gfaGraph(`${GFA}\nW\tother\t1\tchr\t0\t13\t>v1>a1>v3`),
    'ref',
  )
  const twiceLayout = layoutModeByValue('ordered').run(twice, undefined)!
  const height = (svg: string) => Number(/height="(\d+)"/.exec(svg)![1])

  test('genes.show: false draws no gene the host read', () => {
    const svg = figureSvg(graph, layout, {
      spec: { width: 600, genes: { show: false } },
      genes,
    })
    expect(svg).not.toContain('GENE1')
    expect(svg).not.toContain('>exon<')
  })

  test('legend.show: false draws no key, and an overlaid key lies over the drawing on a backing', () => {
    const spec: GraphSpec = { width: 600, walks: walks.slice(0, 2) }
    const column = figureSvg(graph, layout, { spec, genes })
    expect(column).toContain('>exon</text>')
    const hidden = figureSvg(graph, layout, {
      spec: { ...spec, legend: { show: false } },
      genes,
    })
    expect(hidden).not.toContain('>exon</text>')
    expect(hidden).not.toMatch(/<tspan font-weight="bold">ref/)
    expect(hidden).toContain('<svg y="0" ')
    const over = figureSvg(graph, layout, {
      spec: { ...spec, legend: { placement: 'overlay' } },
      genes,
    })
    expect(over).toContain('<svg y="0" ')
    expect(over).toContain('>exon</text>')
    expect(over.indexOf('>exon</text>')).toBeGreaterThan(
      over.indexOf('<svg y="0" '),
    )
    expect(over).toMatch(
      /<rect width="[\d.]+" height="[\d.]+" fill="#fff" fill-opacity="0.85"\/>/,
    )
    expect(height(over)).toBeLessThan(height(column))
  })

  test('labels.reference.field names the reference by its walk or its assembly', () => {
    const spec: GraphSpec = {
      width: 600,
      data: { region: 'ref#0#chr:0-9' },
      nodes: { encoding: { color: { field: 'position' } } },
    }
    const named = (field: 'walk' | 'assembly') =>
      figureSvg(graph, layout, {
        spec: { ...spec, labels: { reference: { field } } },
      })
    expect(named('walk')).toContain('position on ref#0#chr')
    expect(named('assembly')).toContain('position on ref<')
  })

  test('paths.show draws each path in its own colour and keys it', () => {
    const plain = figureSvg(graph, layout, { spec: { width: 600 } })
    const striped = figureSvg(graph, layout, {
      spec: { width: 600, paths: { show: true } },
    })
    expect(striped).not.toBe(plain)
    expect(striped).toMatch(/>alt#1<\/text>/)
    expect(striped).toMatch(/>alt#2<\/text>/)
    expect(plain).not.toMatch(/>alt#1<\/text>/)
  })

  test('bubbles.show marks each bubble over its nodes and keys it', () => {
    const svg = figureSvg(twice, twiceLayout, {
      spec: { width: 600, bubbles: { show: true } },
    })
    expect(svg).toContain('#5b6b7a')
    expect(
      figureSvg(twice, twiceLayout, { spec: { width: 600 } }),
    ).not.toContain('#5b6b7a')
  })

  test('the axis is the scale bar along a reference axis', () => {
    const region = { refName: 'chr', start: 0, end: 900 }
    const anchored = layoutModeByValue('anchored').run(graph, region)!
    const spec: GraphSpec = { width: 600, data: { region: 'chr:0-900' } }
    expect(
      figureSvg(graph, anchored, { spec: { ...spec, axis: { show: true } } }),
    ).toMatch(/ of [^<]*<\/text>/)
    expect(figureSvg(graph, anchored, { spec })).not.toMatch(
      /bp of [^<]*<\/text>/,
    )
  })

  test('rows.ribbons and rows.blocks draw between and over the walk rows of a strip', () => {
    const rows = walkRows(twice, undefined, undefined, { visits: true })!
    const strip = (spec: GraphSpec) =>
      figureSvg(twice, twiceLayout, {
        spec: { width: 600, ...spec },
        walkStrip: { rows },
      })
    const both = strip({
      rows: { ribbons: { show: true }, blocks: { show: true } },
    })
    expect(both).toContain('class="walk-row-ribbons"')
    expect(both).toContain('class="walk-row-blocks"')
    const plain = strip({})
    expect(plain).not.toContain('walk-row-ribbons')
    expect(plain).not.toContain('walk-row-blocks')
  })

  test("frame: 'view' draws at the host's view transform, and without one draws fitted to the cut and is named", () => {
    const spec: GraphSpec = { width: 600, height: 300, frame: 'view' }
    expect(withoutSpec(figureSvg(graph, layout, { spec }))).toBe(
      withoutSpec(
        figureSvg(graph, layout, { spec: { ...spec, frame: 'cut' } }),
      ),
    )
    expect(figureScene(graph, layout, { spec }).fallbacks).toContainEqual(
      expect.objectContaining({
        path: 'frame',
        code: 'needs-view',
        level: 'inapplicable',
        stated: 'view',
        drew: 'cut',
      }),
    )
    expect(
      figureSvg(graph, layout, {
        spec,
        view: { scaleX: 3, scaleY: 3, translateX: 40, translateY: 120 },
      }),
    ).toMatch(/<svg y="\d+(\.\d+)?" width="600" height="300">/)
  })
})

const withoutSpec = (svg: string) =>
  svg.replace(/<metadata>.*?<\/metadata>/s, '')

test('a figure that draws nodes facets by walk or sample: a sample table column, which sections a host’s walk rows, draws one drawing and is named, where it was refused', () => {
  const lifted: GraphSpec = {
    width: 600,
    walks,
    data: { samples: { url: 'samples.tsv' } },
  }
  const spec: GraphSpec = { ...lifted, facet: { field: 'superpopulation' } }
  expect(withoutSpec(figureSvg(graph, layout, { spec }))).toBe(
    withoutSpec(figureSvg(graph, layout, { spec: lifted })),
  )
  expect(figureScene(graph, layout, { spec }).fallbacks).toContainEqual(
    expect.objectContaining({
      path: 'facet.field',
      code: 'needs-walk-rows',
      level: 'inapplicable',
    }),
  )
})

test('a scale bar asked of a layout whose x is not reference bp is named, and one whose x is draws it', () => {
  const spec: GraphSpec = { width: 600, axis: { show: true } }
  expect(layout.referenceAxis).toBe(false)
  expect(withoutSpec(figureSvg(graph, layout, { spec }))).toBe(
    withoutSpec(figureSvg(graph, layout, { spec: { width: 600 } })),
  )
  expect(figureScene(graph, layout, { spec }).fallbacks).toContainEqual(
    expect.objectContaining({
      path: 'axis.show',
      code: 'needs-reference-axis',
      level: 'inapplicable',
    }),
  )
  const anchored = layoutModeByValue('anchored').run(graph, undefined)!
  expect(
    figureScene(graph, anchored, { spec }).fallbacks.map(f => f.code),
  ).not.toContain('needs-reference-axis')
})

test('a figure of a tube map paints each tube in its stated colour', () => {
  const forked = gfaGraph(
    'S\t1\tACGT\nS\t2\tA\nS\t3\tC\nS\t4\tGGTT\nL\t1\t+\t2\t+\t0M\nL\t1\t+\t3\t+\t0M\nL\t2\t+\t4\t+\t0M\nL\t3\t+\t4\t+\t0M\nP\ta\t1+,2+,4+\t*\nP\tb\t1+,3+,4+\t*',
  )
  const spec = {
    layout: { mode: 'tubemap' },
    tubes: {
      encoding: {
        color: {
          field: 'walk',
          scale: {
            type: 'ordinal',
            domain: ['a', 'b'],
            range: ['#ff0000', '#00ff00'],
          },
        },
      },
    },
  } satisfies GraphSpec
  const svg = figureSvg(forked, tubeMapLayout(forked, spec)!, { spec })
  expect(svg).toMatch(/#ff0000|rgba?\(255, ?0, ?0/)
  expect(svg).toMatch(/#00ff00|rgba?\(0, ?255, ?0/)
})

test('a figure of rows lined up slides them, says so, and holds the one slid left', () => {
  const extra = anchorGraph(
    gfaGraph(
      [
        'H\tVN:Z:1.1',
        'S\t1\t*\tLN:i:20000',
        'S\t2\t*\tLN:i:60000',
        'S\t3\t*\tLN:i:30000',
        'W\tR\t0\tchr\t0\t80000\t>1>2',
        'W\tA\t1\ta\t0\t110000\t>1>3>2',
      ].join('\n'),
    ),
    'R#0#chr',
  )
  const drawn = (align?: 'shared') => {
    const svg = figureSvg(
      extra,
      layoutModeByValue('walkrows').run(extra, undefined)!,
      {
        spec: { width: 900, rows: { align, ribbons: { show: true } } },
        walkRows: walkRows(extra, undefined, undefined, { visits: true }),
      },
    )
    const ribbon = [...svg.matchAll(/<polygon points="([^"]+)"/g)]
      .at(-1)![1]!
      .split(' ')
      .map(point => Number(point.split(',')[0]))
    return { svg, ribbon }
  }
  const [a0, , , b0] = drawn('shared').ribbon
  expect(b0).toBeCloseTo(a0!, 3)
  expect(drawn('shared').svg).toContain('rows slide to line up')
  expect(drawn().svg).not.toContain('rows slide to line up')
  expect(drawn().ribbon[3]! - drawn().ribbon[0]!).toBeGreaterThan(100)
  expect(minOf(drawn('shared').ribbon)).toBeGreaterThan(0)
})
