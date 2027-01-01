import { readFileSync } from 'fs'
import { join } from 'path'

import { COMPRESSED_KEY } from './bubbleSpreads'
import { figureSvg } from './figure'
import {
  figureData,
  gfaFigureData,
  laidOutGraph,
  walkRowInks,
} from './figureData'
import { EXON_COLOR } from './genes/exonOutline'
import { genesOverNode } from './genes/geneNames'
import { genePins } from './genes/genePins'
import { gfaTables } from './gfa/gfaTables'
import { NODE_PX } from './grammar/channels'
import { LINK_ACCESSORS } from './grammar/fields'
import { laneFieldOf } from './grammar/resolve'
import { RAMP_KEY_STOPS } from './graphKey'
import { labelledNodeLengths } from './graphLabels'
import { layoutLabels } from './labelLayout'
import { liftedRowInks, rowInkAt } from './layout/rowInks'
import { walkRows } from './layout/walkRows'
import { layoutEngine } from './layoutEngines'
import { layoutModeByValue } from './layoutModes'
import { smallSitePx } from './levelOfDetail'
import { LABEL_PX } from './overlayLabels'
import { drawingBounds, fitTransform, forceLayout, loadGraph } from './pipeline'
import { graphBackbone } from './reference'
import { abgrHex } from './renderer/colorBits'
import { graphFields } from './renderer/graphPaint'
import { keyMotif } from './renderer/keyMotifs'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { maxOf, minOf } from './util/minMax'
import { axisScaleOf } from './viewport'
import { encodingStops } from './walkEncoding'
import { walkLift } from './walkHighlight'

import type { BubbleSpread } from './bubbleSpreads'
import type { GraphSpec, WalkSpec } from './grammar/spec'

const read = (name: string) =>
  readFileSync(join(__dirname, '..', 'test_data', name), 'utf8')

const K12 = 'K12#1#chr:1004500-1004961'
const IAI39 = 'IAI39#1#chr:2249412-2249872'

function lengths(table: Record<string, unknown[]>) {
  return new Set(Object.values(table).map(column => column.length))
}

test('every column of a table is one row long per row', async () => {
  const d = await gfaFigureData(read('ecoli_rgfa_slice.gfa'), 'ecoli', {
    layout: { mode: 'anchored' },
  })
  for (const table of [
    d.nodes,
    d.edges,
    d.arrows,
    d.sites ?? {},
    d.nodeInfo,
    d.rowLabels,
  ]) {
    expect(lengths(table).size).toBe(1)
  }
  expect(d.nodes.x.length).toBeGreaterThan(0)
})

test('an anchored layout states its reference axis and its rows', async () => {
  const d = await gfaFigureData(read('ecoli_rgfa_slice.gfa'), 'ecoli', {
    layout: { mode: 'anchored' },
  })
  expect(d.meta.referenceAxis).toBe(true)
  expect(d.meta.pixelRows).toBe(true)
  expect(d.rowLabels.label[0]).toMatch(/Reference/)
})

const listed = (column: string[] | undefined) =>
  (column ?? []).flatMap(ids => (ids ? ids.split(',') : []))

test('every node of the node table is drawn or listed as folded, never both, and with small sites drawn as nodes every one is drawn', async () => {
  const gfa = read('ecoli_pggb_subgraph.gfa')
  const d = await gfaFigureData(gfa, 'ecoli', {
    layout: { engine: 'fmmm' },
    width: 160,
  })
  const folded = listed(d.sites?.nodes)
  const drawn = new Set(d.nodes.node)
  expect(folded.length).toBeGreaterThan(0)
  expect(folded.filter(id => drawn.has(id))).toEqual([])
  expect(new Set([...drawn, ...folded])).toEqual(new Set(d.nodeInfo.node))
  const all = await gfaFigureData(gfa, 'ecoli', {
    layout: { engine: 'fmmm' },
    width: 160,
    sites: { small: { show: true } },
  })
  expect(new Set(all.nodes.node)).toEqual(new Set(all.nodeInfo.node))
  expect(all.sites).toBeUndefined()
})

test('the node table counts how often the reference walks each node', async () => {
  const gfa = [
    ...[100, 10, 20, 100].map((n, id) => `S\t${id}\t${'A'.repeat(n)}`),
    'P\tref#0#chr\t0+,1+,2+,1+,2+,3+\t*',
    'P\ta#1#c\t0+,3+\t*',
    ...['0 1', '1 2', '2 1', '2 3', '0 3'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
  ].join('\n')
  const d = await gfaFigureData(gfa, 'repeat', { layout: { engine: 'stress' } })
  const visits = Object.fromEntries(
    d.nodeInfo.name.map((name, i) => [name, d.nodeInfo.referenceVisits[i]]),
  )
  expect(visits).toEqual({ 0: 1, 1: 2, 2: 2, 3: 1 })
  expect(d.meta.referenceRamp).toEqual({ start: 0, end: 260 })
  expect(d.meta.deletions).toBe(1)
})

test('the node table places each reference node on the reference, and no node off it', async () => {
  const chain = Array.from({ length: 12 }, (_, i) => `c${i}`)
  const gfa = [
    ...[100, 10, 20, 100].map((n, id) => `S\t${id}\t${'A'.repeat(n)}`),
    ...chain.map(id => `S\t${id}\tAAAA`),
    'S\tlone\tAAAA',
    'P\tref#0#chr:1000-1210\t0+,1+,3+\t*',
    'P\ta#1#c\t0+,2+,3+\t*',
    `P\tb#1#c\t0+,${chain.map(id => `${id}+`).join(',')},3+\t*`,
    ...['0 1', '1 3', '0 2', '2 3', '0 c0', 'c11 3'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
    ...chain.slice(1).map((id, i) => `L\t${chain[i]}\t+\t${id}\t+\t0M`),
  ].join('\n')
  const d = await gfaFigureData(gfa, 'bubble', { layout: { engine: 'stress' } })
  const positions = Object.fromEntries(
    d.nodeInfo.name.map((name, i) => [name, d.nodeInfo.position[i]]),
  )
  expect(positions).toMatchObject({ 0: 1050, 1: 1105, 3: 1160 })
  expect(positions[2]).toBeNull()
  expect(positions.lone).toBeNull()
  for (const id of chain) {
    expect(positions[id]).toBeNull()
  }
})

test('a panel per walk, its walk lifted and the rest faded', async () => {
  const d = await gfaFigureData(read('ecoli_pggb_subgraph.gfa'), 'ecoli', {
    layout: { engine: 'stress' },
    walks: [{ name: K12 }, { name: IAI39 }],
    facet: { field: 'walk' },
  })
  expect(d.panels.panel).toEqual(['K12', 'IAI39'])
  expect(d.panels.key[1]).not.toMatch(/reversed/)
  const alphas = (panel: string) =>
    new Set(d.nodes.alpha.filter((_, i) => d.nodes.panel[i] === panel))
  expect(minOf(alphas('K12'))).toBeLessThan(1)
  expect(maxOf(alphas('K12'))).toBe(1)
})

test('each lifted walk is keyed with its colour stops as hex', async () => {
  const gfa = read('ecoli_pggb_subgraph.gfa')
  const d = await gfaFigureData(gfa, 'ecoli', {
    layout: { engine: 'stress' },
    walks: [{ name: K12 }, { name: IAI39 }],
  })
  expect(d.keys.walk).toEqual(['K12', 'IAI39'])
  expect(d.keys.panel).toEqual(['', ''])
  for (const stops of d.keys.stops) {
    expect(stops).toMatch(/^#[0-9a-f]{6}(,#[0-9a-f]{6})*$/)
  }
  expect(d.walkNames).toEqual(expect.arrayContaining([K12, IAI39]))
  expect(d.keys.name).toEqual([K12, IAI39])
  expect(d.keys.color).toEqual(d.keys.stops)
  expect(d.keys.field).toEqual(['walk', 'walk'])
  const ramped = await gfaFigureData(gfa, 'ecoli', {
    layout: { engine: 'stress' },
    walks: [{ name: K12, encoding: { color: { field: 'progress' } } }],
  })
  expect(ramped.keys.field).toEqual(['progress'])
  expect(ramped.keys.color).toEqual([''])
  expect(ramped.keys.contig).toEqual(['chr'])
  expect(ramped.keys.start).toEqual([1004500])
  expect(ramped.keys.end).toEqual([1004961])
  expect(d.threadKeys.note).toEqual([])
  const lifted = d.nodes.lane.filter(w => w !== null)
  expect(new Set(lifted)).toEqual(new Set([0, 1]))
  expect(d.nodes.offset.some(o => o !== 0)).toBe(true)
  const faceted = await gfaFigureData(gfa, 'ecoli', {
    layout: { engine: 'stress' },
    walks: [{ name: K12 }, { name: IAI39 }],
    facet: { field: 'walk' },
  })
  expect(faceted.keys.panel).toEqual(faceted.panels.panel)
  const walked = [...faceted.nodes.lane.keys()].filter(
    i => faceted.nodes.lane[i] !== null,
  )
  for (const i of walked) {
    expect(faceted.keys.panel[faceted.nodes.lane[i]!]).toBe(
      faceted.nodes.panel[i],
    )
  }
  expect(new Set(faceted.nodes.lane.filter(w => w !== null))).toEqual(
    new Set([0, 1]),
  )
})

test("a figure's force layout is sized for the figure's own width and height, and the figure's defaults where it states none", async () => {
  const text = read('ecoli_rgfa_slice.gfa')
  const atFit = async (fit?: { width: number; height: number }) =>
    (
      await forceLayout(
        loadGraph(text, 'ecoli'),
        { layout: { engine: 'stress' } },
        layoutEngine,
        fit,
      )
    ).result.nodePositions
  const laid = async (size: { width?: number; height?: number }) =>
    (
      await laidOutGraph(text, 'ecoli', {
        layout: { engine: 'stress' },
        ...size,
      })
    ).layout.nodePositions
  expect(await laid({ width: 900, height: 400 })).toEqual(
    await atFit({ width: 900, height: 400 }),
  )
  expect(await laid({})).toEqual(await atFit({ width: 1200, height: 800 }))
})

test('a gene is pinned, its exons polylines along the nodes under them', async () => {
  const { graph, layout } = await laidOutGraph(
    read('ecoli_rgfa_slice.gfa'),
    'ecoli',
    { layout: { engine: 'stress' } },
  )
  const { refName, start, end } = graphBackbone(graph)!.contigs[0]!
  const mid = Math.round((start + end) / 2)
  const d = figureData(graph, layout, {
    genes: [
      {
        name: 'geneA',
        refName,
        start,
        end: mid,
        strand: 1,
        exons: [{ start: start + 10, end: mid - 10 }],
      },
    ],
  })
  expect(d.pins.gene).toEqual(['geneA'])
  expect(d.pins.bp).toEqual([mid - start])
  expect(lengths(d.exons).size).toBe(1)
  const nodes = new Set(d.nodeInfo.node)
  expect(d.exons.node.every(n => nodes.has(n))).toBe(true)
  for (const stretch of new Set(d.exons.stretch)) {
    expect(d.exons.stretch.filter(s => s === stretch).length).toBeGreaterThan(1)
  }
  expect(figureData(graph, layout).pins.gene).toEqual([])
  expect(new Set(d.exons.color)).toEqual(new Set([EXON_COLOR]))
  expect(new Set(d.exons.fill)).toEqual(new Set([null]))

  const colored = figureData(graph, layout, {
    genes: [
      {
        name: 'geneA',
        refName,
        start,
        end: mid,
        strand: 1,
        exons: [{ start: start + 10, end: mid - 10 }],
      },
    ],
    spec: {
      nodes: { encoding: { color: { value: '#cccccc' } } },
      genes: {
        encoding: {
          color: {
            field: 'gene',
            scale: { domain: ['geneA'], range: ['#d62728'] },
          },
        },
      },
    },
  })
  expect(new Set(colored.exons.fill)).toEqual(new Set(['#d62728']))
  expect(new Set(colored.exons.color)).toEqual(new Set(['#961b1c']))
  const row = colored.meta.graphKey.text.indexOf('geneA')
  expect(colored.meta.graphKey.fill[row]).toBe('#d62728')
})

test('colours are css hex', async () => {
  const d = await gfaFigureData(read('ecoli_pggb_subgraph.gfa'), 'ecoli', {
    layout: { engine: 'stress' },
  })
  for (const color of [...d.nodes.color, ...d.edges.color]) {
    expect(color).toMatch(/^#[0-9a-f]{6}$/)
  }
})

test('a tube map has no tables yet', () => {
  const graph = loadGraph(read('ecoli_pggb_subgraph.gfa'), 'ecoli')
  const layout = layoutModeByValue('tubemap').run(graph, undefined)
  expect(layout?.tubeMap).toBeDefined()
  expect(() => figureData(graph, layout!)).toThrow(/tube map/)
})

test('a spec is refused its layout where no mode of that name draws nodes, and its engine where no build has it', async () => {
  const text = read('ecoli_pggb_subgraph.gfa')
  const laid = (spec: string) => gfaFigureData(text, 'ecoli', JSON.parse(spec))
  const noLayout = (layout: string) =>
    `a figure draws no "${layout}" layout: one of anchored, samplerows, ordered, force`
  await expect(laid('{ "layout": { "mode": "spiral" } }')).rejects.toThrow(
    'layout.mode takes one of',
  )
  await expect(laid('{ "layout": { "mode": "walkrows" } }')).rejects.toThrow(
    noLayout('walkrows'),
  )
  await expect(laid('{ "layout": { "mode": "tubemap" } }')).rejects.toThrow(
    noLayout('tubemap'),
  )
  await expect(laid('{ "layout": { "engine": "Stress" } }')).rejects.toThrow(
    'layout.engine takes one of "fmmm", "stress", not "Stress"',
  )
  const drawn = await laid(
    '{ "layout": { "mode": "ordered", "engine": "stress" } }',
  )
  expect(drawn.nodes.x.length).toBeGreaterThan(0)
})

test('a region read from a walk file is laid out from its tables as its GFA text is', async () => {
  const tables = gfaTables(DUP)
  expect(tables).toBeDefined()
  const laid = async (source: Parameters<typeof laidOutGraph>[0]) =>
    (
      await laidOutGraph(source, 'dup', {
        layout: { engine: 'stress' },
      })
    ).layout.nodePositions
  const fromTables = await laid(tables)
  expect(Object.keys(fromTables)).toHaveLength(3)
  expect(fromTables).toEqual(await laid(DUP))
})

const DUP = [
  'S\tv1\tAAAA',
  'S\tv2\tCC',
  'S\tv3\tGGG',
  'L\tv1\t+\tv2\t+\t0M',
  'L\tv2\t+\tv3\t+\t0M',
  'L\tv2\t+\tv1\t+\t0M',
  'W\tref\t0\tchr\t0\t9\t>v1>v2>v3',
  'W\tdup\t1\tchr\t0\t15\t>v1>v2>v1>v2>v3',
].join('\n')

test("a pass's name is as tall in the labels table as the figure writes it", async () => {
  const walks: WalkSpec[] = [
    { name: 'dup#1#chr', encoding: { color: { field: 'pass' } } },
  ]
  const { graph, layout } = await laidOutGraph(DUP, 'dup', {
    layout: { engine: 'stress' },
  })
  const d = figureData(graph, layout, { spec: { walks } })
  const passes = d.labels.kind.flatMap((kind, i) =>
    kind === 'pass' ? [{ text: d.labels.text[i], size: d.labels.size[i] }] : [],
  )
  expect(passes).toEqual([
    { text: 'pass 1', size: LABEL_PX },
    { text: 'pass 2', size: LABEL_PX },
  ])
  expect(figureSvg(graph, layout, { spec: { walks } })).toContain(
    `font-size="${LABEL_PX}" font-weight="bold" fill="${d.labels.color[d.labels.kind.indexOf('pass')]}" text-anchor="middle">pass 1<`,
  )
})

test("a walk's passes named by number name the passes in the pass column's numbering, from 0, the rest keeping their own", async () => {
  const { graph, layout } = await laidOutGraph(DUP, 'dup', {
    layout: { engine: 'stress' },
  })
  const d = figureData(graph, layout, {
    spec: {
      walks: [
        {
          name: 'dup#1#chr',
          encoding: { color: { field: 'pass' } },
          passes: [{ pass: 1, name: 'second copy' }],
        },
      ],
    },
  })
  expect(d.passes.pass).toEqual([0, 1])
  expect(d.passes.text.map(text => text.split(' · ')[0])).toEqual([
    'pass 1',
    'second copy',
  ])
  expect(new Set(d.nodes.pass.filter(pass => pass !== null))).toEqual(
    new Set([-1, 0, 1]),
  )
})

test('walks lifted together where one repeats key a thread per pass, apart from the walks', async () => {
  const d = await gfaFigureData(DUP, 'dup', {
    layout: { engine: 'stress' },
    walks: [{ name: 'ref#0#chr' }, { name: 'dup#1#chr' }],
  })
  expect(d.keys.walk).toHaveLength(2)
  expect(d.threadKeys).toEqual({
    panel: [''],
    note: ['a thread per pass through a node'],
  })
  const passes = d.nodes.slot.filter((_, i) => d.nodes.lane[i] === 1)
  expect(new Set(passes)).toEqual(new Set([0, 1]))
  const e = d.edges
  const lane = e.lane.findIndex(w => w === 0)
  const slide = (nx: number, ny: number, offset: number) => [
    nx * offset,
    ny * offset,
  ]
  const start = slide(e.nx[lane]!, e.ny[lane]!, e.offset[lane]!)
  const end = slide(e.nx1[lane]!, e.ny1[lane]!, e.offset1[lane]!)
  for (const v of [...start, ...end]) {
    expect(Number.isFinite(v)).toBe(true)
  }
  expect(Math.hypot(end[0]!, end[1]!)).toBeGreaterThan(0)
})

test('the node table gives each node the haplotypes through it and its share of them all, never above 1', async () => {
  const d = await gfaFigureData(read('ecoli_pggb_subgraph.gfa'), 'ecoli', {
    layout: { mode: 'anchored' },
    nodes: { encoding: { strokeWidth: { field: 'frequency' } } },
  })
  const frequency = d.nodeInfo.frequency as number[]
  expect(frequency.every(f => f > 0)).toBe(true)
  expect(maxOf(frequency)).toBe(1)
  expect(minOf(frequency)).toBeLessThan(1)
  const haplotypes = d.nodeInfo.haplotypes as number[]
  expect(frequency).toEqual(haplotypes.map(n => n / maxOf(haplotypes)))
  expect(haplotypes.every((n, i) => n <= Number(d.nodeInfo.depth[i]))).toBe(
    true,
  )
})

test('a frequency table names segments over what the walks give', async () => {
  const text = read('ecoli_pggb_subgraph.gfa')
  const name = text
    .split('\n')
    .find(l => l.startsWith('S\t'))!
    .split('\t')[1]!
  const d = await gfaFigureData(text, 'ecoli', {
    layout: { mode: 'anchored' },
    data: { frequencies: { [name]: 0.125 } },
  })
  expect(d.nodeInfo.frequency[d.nodeInfo.name.indexOf(name)]).toBe(0.125)
})

test('the skip key is there only when a drawn deletion stays a skip', async () => {
  const gfa = [
    ...[100, 10, 100].map((n, id) => `S\t${id}\t${'A'.repeat(n)}`),
    'P\tref#0#chr\t0+,1+,2+\t*',
    'P\ta#1#c\t0+,2+\t*',
    ...['0 1', '1 2', '0 2'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
  ].join('\n')
  const keyOf = async (walks?: string[]) => {
    const { graphKey } = (
      await gfaFigureData(gfa, 'skip', {
        layout: { engine: 'stress' },
        walks: walks?.map(name => ({ name })),
      })
    ).meta
    return graphKey.text.find((_, i) => graphKey.key[i] === 'deletion')
  }
  expect(await keyOf()).toMatch(/^skips part of .+$/)
  expect(await keyOf(['ref#0#chr'])).toMatch(/^skips part of .+$/)
  // lifted, the walk that skips is thinner there, which the key says
  expect(await keyOf(['a#1#c'])).toMatch(/^skips part of .+$/)
})

test("the figure data holds each motif swatch's blocks and strokes as keyMotif draws them, a row a point, for a reader to paint", async () => {
  const gfa = [
    ...[100, 10, 100].map((n, id) => `S\t${id}\t${'A'.repeat(n)}`),
    'P\tref#0#chr\t0+,1+,2+\t*',
    'P\ta#1#c\t0+,2+\t*',
    ...['0 1', '1 2', '0 2'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
  ].join('\n')
  const { graphKey, graphKeyMarks } = (
    await gfaFigureData(gfa, 'skip', { layout: { engine: 'stress' } })
  ).meta
  const row = graphKey.key.indexOf('deletion')
  const motif = keyMotif({ kind: 'skip', ink: 0 })
  expect(graphKey.motifWidth[row]).toBe(motif.width)
  const parts = (shape: string) =>
    graphKeyMarks.part.filter(
      (_, i) =>
        graphKeyMarks.key[i] === 'deletion' && graphKeyMarks.shape[i] === shape,
    )
  expect(new Set(parts('fill')).size).toBe(motif.blocks.length)
  expect(parts('fill')).toHaveLength(4 * motif.blocks.length)
  expect(parts('curve')).toHaveLength(4)
  const curve = graphKeyMarks.x.flatMap((x, i) =>
    graphKeyMarks.shape[i] === 'curve' ? [{ x, y: graphKeyMarks.y[i] }] : [],
  )
  expect(curve).toEqual(motif.strokes[0]!.points)
  expect(new Set(graphKeyMarks.dash)).toEqual(new Set(['0 5']))
})

test('the key says what a count of haplotypes is of only where the labels write one', async () => {
  const gfa = [
    'S\tr1\t*\tLN:i:50000',
    'S\tx\t*\tLN:i:20000',
    'S\tr2\t*\tLN:i:50000',
    ...['r1 x', 'x r2', 'r1 r2'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
    'W\tref\t0\tchr\t0\t100000\t>r1>r2',
    'W\th1\t1\tchr\t0\t120000\t>r1>x>r2',
  ].join('\n')
  const { graph, layout } = await laidOutGraph(gfa, 'shares', {
    layout: { mode: 'anchored' },
    data: { reference: 'ref#0#chr' },
  })
  const figure = (walks?: WalkSpec[]) => {
    const spec = { labels: { haplotypes: { show: true } }, walks }
    const d = figureData(graph, layout, { spec })
    const svg = figureSvg(graph, layout, { spec: { ...spec, width: 600 } })
    return {
      written: d.labels.text.some(text => text.includes(' hap.')),
      keyed: d.meta.graphKey.key.includes('haplotypes'),
      svg: svg.includes('hap.: '),
    }
  }
  expect(figure()).toEqual({ written: true, keyed: true, svg: true })
  expect(figure([{ name: 'h1#1#chr' }])).toEqual({
    written: false,
    keyed: false,
    svg: false,
  })
})

test('the key says a layout under compress is not to scale', async () => {
  const gfa = [
    ...[100, 10, 100].map((n, id) => `S\t${id}\t${'A'.repeat(n)}`),
    'P\tref#0#chr\t0+,1+,2+\t*',
    ...['0 1', '1 2'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
  ].join('\n')
  const keyOf = async (spread: BubbleSpread) =>
    (
      await gfaFigureData(gfa, 'chain', {
        layout: { engine: 'stress', spread },
      })
    ).meta.graphKey.text
  expect(await keyOf('compress')).toContain(COMPRESSED_KEY)
  expect(await keyOf('auto')).not.toContain(COMPRESSED_KEY)
})

test("walk row tiles take their lifted walk's colours as walk rows draw them", () => {
  const gfa = [
    'S\ta\tAAAAAAAAAA',
    'S\tb\tAAAAAAAAAA',
    'S\tx\tCCCCC',
    'S\tc\tAAAAAAAAAA',
    'W\tGRCh38\t0\tchr1\t1000\t1030\t>a>b>c',
    'W\tHG1\t1\tctg1\t500\t525\t>a>x>c',
    'W\tHG2\t1\tctg2\t0\t25\t<c<x<a',
  ].join('\n')
  const graph = loadGraph(gfa, 'test')
  const lift = walkLift(
    graph,
    drawnSpec(graph, {
      walks: [
        { name: 'HG1#1#ctg1', encoding: { color: { field: 'progress' } } },
        { name: 'GRCh38#0#chr1', encoding: { color: { field: 'position' } } },
      ],
    }),
  )!
  const keys = {
    name: lift.walks.map(w => w.name),
    stops: lift.walks.map(w =>
      encodingStops(w.encoding)
        .map(s => abgrHex(s.abgr))
        .join(','),
    ),
    field: lift.walks.map(w => laneFieldOf(w.encoding.field)),
    contig: lift.walks.map(w => w.range?.contig ?? null),
    start: lift.walks.map(w => w.range?.start ?? null),
    end: lift.walks.map(w => w.range?.end ?? null),
  }
  const bars = walkRows(graph)!
  const all = [bars.reference, ...bars.rows]
  const rows = {
    name: all.map(r => r.name),
    bp: all.map(r => r.bp),
    contig: all.map(r => r.axis?.contig ?? null),
    contigStart: all.map(r => r.axis?.start ?? null),
  }
  const hg1 = all.findIndex(r => r.name === 'HG1#1#ctg1')
  const hg2 = all.findIndex(r => r.name === 'HG2#1#ctg2')
  const inks = walkRowInks(keys, rows, {
    row: [hg1, hg1, hg2, 0],
    offset: [0, 7, 3, 3],
  })
  const ink = liftedRowInks(lift.walks)[0]!
  expect(inks.key[hg1]).toBe(keys.name.indexOf('HG1#1#ctg1'))
  expect(inks.key[0]).toBe(keys.name.indexOf('GRCh38#0#chr1'))
  expect(inks.key[hg2]).toBeNull()
  expect(inks.color).toEqual([
    rowInkAt(ink, all[hg1]!, 0),
    rowInkAt(ink, all[hg1]!, 7),
    null,
    null,
  ])
  // and a bar with a stretch away from the window drawn 2 bp wide at 5 bp
  // along it has a tile past the break at the contig's colour there
  const broken = walkRowInks(
    keys,
    rows,
    { row: [hg1], offset: [7] },
    undefined,
    { row: [hg1], at: [5], bp: [10], drawn: [2] },
  )
  expect(broken.color).toEqual([rowInkAt(ink, all[hg1]!, 15)])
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

test("the labels table places the canvas's labels: a placeholder's length always, every node's with lengths on", async () => {
  const { graph, layout } = await laidOutGraph(UNLOADED, 'unloaded', {
    layout: { mode: 'anchored' },
    data: { reference: 'R' },
  })
  const width = 900
  const height = 600
  const d = figureData(graph, layout, {
    spec: { width, height, labels: { lengths: { show: true } } },
  })
  const fit = fitTransform(drawingBounds(layout, {}), width, height, true)!
  const axis = axisScaleOf(fit.scale, true)
  const placed = layoutLabels({
    paneWidth: width,
    canvasHeight: height,
    axisScale: axis,
    translateX: fit.translateX,
    translateY: fit.translateY,
    contigThickness: 6,
    legendSize: { width: 0, height: 0 },
    drawnRowLabels: layout.rowLabels ?? [],
    bubbleHalos: [],
    genePins: [],
    nodePositions: layout.nodePositions,
    labelsNodeSizes: true,
    nodeLengths: labelledNodeLengths(graph, { lengths: { show: true } }),
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    graph,
    drawnInk: undefined,
    alleleDeletions: layout.alleleDeletions ?? [],
    positionsVersion: 0,
    folded: new Set(listed(d.sites?.nodes)),
  })
  expect(d.labels.text).toEqual(placed.sizes.map(l => l.text))
  expect(d.labels.kind[0]).toBe('placeholder')
  expect(d.labels.text[0]).toBe('75 kb')
  expect(d.labels.kind.slice(1).every(k => k === 'length')).toBe(true)
  d.labels.x.forEach((x, i) => {
    expect(x * axis.scaleX + fit.translateX).toBeCloseTo(placed.sizes[i]!.x)
    expect(d.labels.y[i]! * axis.scaleY + fit.translateY).toBeCloseTo(
      placed.sizes[i]!.y,
    )
  })
  const plain = figureData(graph, layout, {
    spec: { width, height, labels: { lengths: { show: false } } },
  })
  expect(plain.labels.text).toEqual(['75 kb'])
  const hollow = plain.meta.graphKey.key.indexOf('not-shown')
  expect(plain.meta.graphKey.swatch[hollow]).toBe('hollow')
  expect(plain.meta.graphKey.color[hollow]).toBe(
    plain.meta.inks.placeholderFill,
  )
  expect(plain.meta.graphKey.rim[hollow]).toBe(plain.meta.inks.placeholderRim)
})

test("a gene's name is labelled with its leader to its pin, and the inks are the canvas's", async () => {
  const { graph, layout } = await laidOutGraph(
    read('ecoli_rgfa_slice.gfa'),
    'ecoli',
    { layout: { mode: 'anchored' } },
  )
  const { refName, start, end } = graphBackbone(graph)!.contigs[0]!
  const d = figureData(graph, layout, {
    genes: [
      {
        name: 'geneA',
        refName,
        start,
        end,
        strand: 1,
        exons: [{ start: start + 10, end: end - 10 }],
      },
    ],
  })
  const gene = d.labels.kind.indexOf('gene')
  expect(d.labels.item[gene]).toBe('geneA')
  expect(d.labels.x1[gene]).not.toBeNull()
  expect(d.labels.y2[gene]).not.toBeNull()
  expect(d.meta.inks.exon).toBe(EXON_COLOR)
  expect(d.meta.inks.ramp).toHaveLength(RAMP_KEY_STOPS.length)
  const exon = d.meta.graphKey.key.indexOf('exon')
  expect(d.meta.graphKey.color[exon]).toBe(EXON_COLOR)
})

// a 1 bp SNP taken by one of three walks and a 1 bp deletion taken by two,
// each under the force layout's four node widths at a 1200 px fit of a 2 kb
// reference
test('the sites table lists each folded site, its nodes and links each once and none drawn, and meta states the mode and threshold', () => {
  const graph = loadGraph(
    [
      `S\tr1\t${'A'.repeat(1000)}`,
      'S\tr2\tC',
      `S\tr3\t${'A'.repeat(500)}`,
      'S\tr4\tG',
      `S\tr5\t${'A'.repeat(500)}`,
      'S\ta1\tT',
      'L\tr1\t+\tr2\t+\t0M',
      'L\tr2\t+\tr3\t+\t0M',
      'L\tr3\t+\tr4\t+\t0M',
      'L\tr4\t+\tr5\t+\t0M',
      'L\tr1\t+\ta1\t+\t0M',
      'L\ta1\t+\tr3\t+\t0M',
      'L\tr3\t+\tr5\t+\t0M',
      'W\tref\t0\tchr\t0\t2002\t>r1>r2>r3>r4>r5',
      'W\tw\t1\tchr\t0\t*\t>r1>a1>r3>r5',
      'W\tw\t2\tchr\t0\t*\t>r1>r2>r3>r5',
    ].join('\n'),
    'sites',
  )
  const at = (x0: number, x1: number, y = 0) => [
    { x: x0, y },
    { x: x1, y },
  ]
  const layout = {
    nodePositions: {
      'r1+': at(0, 1000),
      'r2+': at(1000, 1001),
      'r3+': at(1001, 1501),
      'r4+': at(1501, 1502),
      'r5+': at(1502, 2002),
      'a1+': at(1000, 1001, 0.25),
    },
  }
  const d = figureData(graph, layout)
  const index = (from: string, to: string) =>
    graph.edges.findIndex(e => e.from === from && e.to === to)
  const into = index('r1+', 'a1+')
  const out = index('a1+', 'r3+')
  const skip = index('r3+', 'r5+')
  expect(d.sites).toEqual({
    site: [0, 1],
    refName: ['ref#0#chr', 'ref#0#chr'],
    start: [1000, 1501],
    end: [1001, 1502],
    bp: [2, 1],
    x: [1000.5, 1501.5],
    y: [0, 0],
    count: [1, 2],
    total: [3, 3],
    nodes: ['a1+', ''],
    links: [[into, out].join(','), `${skip}`],
    laneNodes: ['', ''],
    laneLinks: ['', ''],
  })
  const lifted = figureData(graph, layout, {
    spec: { walks: [{ name: 'w#1#chr' }, { name: 'w#2#chr' }] },
  })
  expect(lifted.sites?.laneNodes).toEqual(['r2+', 'r4+'])
  expect(lifted.sites?.laneLinks).toEqual(['', ''])
  expect(lifted.nodes.node).not.toContain('r2+')
  expect(lifted.nodes.node).not.toContain('r4+')
  const links = (d.sites?.links ?? []).flatMap(ids =>
    ids.split(',').map(Number),
  )
  const byIndex = (a: number, b: number) => a - b
  expect(links.toSorted(byIndex)).toEqual([into, out, skip].toSorted(byIndex))
  expect(d.nodes.node).not.toContain('a1+')
  for (const edge of links) {
    expect(d.edges.edge).not.toContain(edge)
  }
  expect(d.meta.smallSites?.mode).toBe('hidden')
  expect(d.meta.smallSites?.px).toBe(smallSitePx(NODE_PX))
  // the fold's threshold, over every site folded
  expect(d.meta.smallSites?.bp).toBeGreaterThan(
    (d.sites?.bp ?? []).reduce((a, b) => Math.max(a, b), 0),
  )
  expect(d.meta.graphKey.text).not.toContainEqual(
    expect.stringMatching(/not drawn/),
  )
  expect(d.meta.notDrawn).toBe(
    `1 node and 1 skip under ${d.meta.smallSites?.bp} bp not drawn`,
  )
  const nodes = figureData(graph, layout, {
    spec: { sites: { small: { show: true } } },
  })
  expect(nodes.sites).toBeUndefined()
  expect(nodes.meta.smallSites).toBeUndefined()
  expect(Object.keys(nodes)).not.toContain('sites')
  expect(Object.keys(nodes.meta)).not.toContain('smallSites')
  expect(nodes.nodes.node).toContain('a1+')
  expect(nodes.meta.graphKey.text).not.toContainEqual(
    expect.stringMatching(/not drawn/),
  )
  expect(nodes.meta.notDrawn).toMatch(/^1 skip under [\d,]+ bp not drawn$/)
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

test('the labels table holds no length for a placeholder the figure folded, and holds it with small sites drawn as nodes', () => {
  const loop = loadGraph(SMALL_LOOP, 'loop', { referencePath: 'R' })
  const drawn = figureData(loop, smallLoopLayout, {
    spec: {
      sites: { small: { show: true } },
      labels: { lengths: { show: false } },
    },
  })
  expect(drawn.labels.text).toEqual(['5 bp'])
  expect(drawn.labels.item).toEqual(['p1+'])
  const folded = figureData(loop, smallLoopLayout, {
    spec: { labels: { lengths: { show: false } } },
  })
  expect(listed(folded.sites?.nodes)).toEqual(['p1+'])
  expect(folded.labels.text).toEqual([])
})

test('a gene on a folded allele is still pinned and listed over its node, with no exon outlined where its node is not drawn', () => {
  const graph = loadGraph(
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
    'allele',
    { referencePath: 'R' },
  )
  const at = (x0: number, x1: number, y = 0) => [
    { x: x0, y },
    { x: x1, y },
  ]
  const layout = {
    nodePositions: {
      'r1+': at(0, 10_000),
      'r2+': at(10_000, 10_001),
      'r3+': at(10_001, 20_001),
      'a1+': at(10_000, 10_001, 2),
    },
  }
  const genes = [
    {
      name: 'ONA1',
      refName: 'A#1#chr',
      start: 10_000,
      end: 10_001,
      strand: 1,
      exons: [{ start: 10_000, end: 10_001 }],
    },
  ]
  const walks = [{ name: 'A#1#chr' }]
  const d = figureData(graph, layout, { genes, spec: { walks } })
  expect(listed(d.sites?.nodes)).toContain('a1+')
  expect(d.nodes.node).not.toContain('a1+')
  expect(d.pins.gene).toEqual(['ONA1'])
  expect(d.exons.node).not.toContain('a1+')
  const pins = genePins(graph, genes, layout.nodePositions, false)
  expect(genesOverNode(pins, 'a1+')).toEqual(['ONA1 · A#1'])
  const drawn = figureData(graph, layout, {
    genes,
    spec: { walks, sites: { small: { show: true } } },
  })
  expect(drawn.pins).toEqual(d.pins)
  expect(drawn.exons.node).toContain('a1+')
})

test('a link turning strand against the reference is marked turn on its rows, as the canvas paints it over the nodes, and no other link is', () => {
  const graph = loadGraph(
    [
      `S\tA\t${'A'.repeat(10)}`,
      `S\tB\t${'C'.repeat(10)}`,
      `S\tC\t${'G'.repeat(10)}`,
      'L\tA\t+\tB\t-\t0M',
      'L\tB\t-\tC\t+\t0M',
      'L\tA\t+\tC\t-\t0M',
      'W\tR\t0\tchr\t0\t30\t>A<B>C',
      'W\tT\t1\tchr\t0\t20\t>A<C',
    ].join('\n'),
    'turn',
    { referencePath: 'R' },
  )
  const layout = {
    nodePositions: Object.fromEntries(
      graph.nodes.map((n, i) => [
        n.id,
        [
          { x: 20 * i, y: 0 },
          { x: 20 * i + 10, y: 0 },
        ],
      ]),
    ),
  }
  const named = (id: string) => id.slice(0, -1)
  const turning = graph.edges.findIndex(
    e => [named(e.from), named(e.to)].sort().join() === 'A,C',
  )
  expect(turning).toBeGreaterThanOrEqual(0)
  for (const walks of [undefined, [{ name: 'R#0#chr' }]]) {
    const d = figureData(graph, layout, {
      spec: { walks, sites: { small: { show: true } } },
    })
    expect(d.edges.turn).toHaveLength(d.edges.edge.length)
    const turned = new Set(d.edges.edge.filter((_, i) => d.edges.turn[i]))
    expect([...turned]).toEqual([turning])
  }
})

test('a plain link whose ends lie apart along a node is marked along on its rows, as the canvas paints it over the nodes, and no other link is', () => {
  const graph = loadGraph(
    [
      `S\tA\t${'A'.repeat(10)}`,
      `S\tX\t${'C'.repeat(10)}`,
      `S\tY\t${'G'.repeat(10)}`,
      `S\tZ\t${'T'.repeat(10)}`,
      `S\tD\t${'A'.repeat(10)}`,
      'L\tA\t+\tD\t+\t0M',
      'L\tA\t+\tX\t+\t0M',
      'L\tX\t+\tY\t+\t0M',
      'L\tY\t+\tZ\t+\t0M',
      'L\tX\t+\tZ\t+\t0M',
      'L\tZ\t+\tD\t+\t0M',
      'W\tR\t0\tchr\t0\t20\t>A>D',
      'W\tT\t1\tchr\t0\t*\t>A>X>Z>D',
      'W\tU\t1\tchr\t0\t*\t>A>X>Y>Z>D',
    ].join('\n'),
    'along',
    { referencePath: 'R' },
  )
  const laid: Record<string, [number, number, number]> = {
    A: [0, 10, 0],
    X: [10, 20, 20],
    Y: [20, 30, 20],
    Z: [30, 40, 20],
    D: [40, 50, 0],
  }
  const named = (id: string) => id.slice(0, -1)
  const layout = {
    nodePositions: Object.fromEntries(
      graph.nodes.map(n => {
        const [x0, x1, y] = laid[named(n.id)]!
        return [
          n.id,
          [
            { x: x0, y },
            { x: x1, y },
          ],
        ]
      }),
    ),
  }
  const skipping = graph.edges.findIndex(
    e => named(e.from) === 'X' && named(e.to) === 'Z',
  )
  expect(skipping).toBeGreaterThanOrEqual(0)
  for (const walks of [undefined, [{ name: 'T#1#chr' }]]) {
    const d = figureData(graph, layout, {
      spec: { walks, sites: { small: { show: true } } },
    })
    expect(d.edges.along).toHaveLength(d.edges.edge.length)
    const along = new Set(d.edges.edge.filter((_, i) => d.edges.along[i]))
    expect([...along]).toEqual([skipping])
  }
})

test('with walks lifted across a folded site, a gene on a reference node the lanes alone draw there is outlined nowhere, in the exons table or the figure', () => {
  const graph = loadGraph(
    [
      `S\tr1\t${'A'.repeat(10_000)}`,
      'S\tr2\tC',
      `S\tr3\t${'A'.repeat(10_000)}`,
      'L\tr1\t+\tr2\t+\t0M',
      'L\tr2\t+\tr3\t+\t0M',
      'L\tr1\t+\tr3\t+\t0M',
      'W\tR\t0\tchr\t0\t20001\t>r1>r2>r3',
      'W\tA\t1\tchr\t0\t20000\t>r1>r3',
    ].join('\n'),
    'skip',
    { referencePath: 'R' },
  )
  const at = (x0: number, x1: number, y = 0) => [
    { x: x0, y },
    { x: x1, y },
  ]
  const layout = {
    nodePositions: {
      'r1+': at(0, 10_000),
      'r2+': at(10_000, 10_001),
      'r3+': at(10_001, 20_001),
    },
  }
  const genes = [
    {
      name: 'ONR2',
      refName: 'R#0#chr',
      start: 10_000,
      end: 10_001,
      strand: 1,
      exons: [{ start: 10_000, end: 10_001 }],
    },
  ]
  const walks = [{ name: 'R#0#chr' }, { name: 'A#1#chr' }]
  const d = figureData(graph, layout, { genes, spec: { walks } })
  expect(listed(d.sites?.laneNodes)).toEqual(['r2+'])
  expect(d.nodes.node).not.toContain('r2+')
  expect(d.pins.gene).toEqual(['ONR2'])
  expect(d.exons.node).toEqual([])
  const drawn = figureData(graph, layout, {
    genes,
    spec: { walks, sites: { small: { show: true } } },
  })
  expect(new Set(drawn.exons.node)).toEqual(new Set(['r2+']))
  const outlined = (smallSites: 'hidden' | 'nodes') =>
    (
      /<mask[\s\S]*?<\/mask>/.exec(
        figureSvg(graph, layout, {
          genes,
          spec: { walks, sites: { small: { show: smallSites === 'nodes' } } },
        }),
      )?.[0] ?? ''
    ).match(/<path /g)?.length
  // the outline and what it leaves open
  expect(outlined('nodes')).toBe(2)
  expect(outlined('hidden')).toBeUndefined()
})

test("each exon row gives its panel and the px its outline clears, the width of the SVG figure's inner strokes, past the lifted lanes on the node", () => {
  const graph = loadGraph(
    [
      `S\tr1\t${'A'.repeat(10_000)}`,
      `S\tr2\t${'A'.repeat(10_000)}`,
      'L\tr1\t+\tr2\t+\t0M',
      'W\tR\t0\tchr\t0\t20000\t>r1>r2',
      'W\tA\t1\tchr\t0\t20000\t>r1>r2',
      'W\tB\t1\tchr\t0\t20000\t>r1>r2',
    ].join('\n'),
    'skip',
    { referencePath: 'R' },
  )
  const layout = {
    nodePositions: {
      'r1+': [
        { x: 0, y: 0 },
        { x: 10_000, y: 0 },
      ],
      'r2+': [
        { x: 10_000, y: 0 },
        { x: 20_000, y: 0 },
      ],
    },
  }
  const genes = [
    {
      name: 'G',
      refName: 'R#0#chr',
      start: 2_000,
      end: 18_000,
      strand: 1,
      exons: [{ start: 2_000, end: 18_000 }],
    },
  ]
  const innerStrokes = (spec: GraphSpec) =>
    new Set(
      [
        ...(
          /<mask[\s\S]*?<\/mask>/.exec(
            figureSvg(graph, layout, { genes, spec }),
          )?.[0] ?? ''
        ).matchAll(/stroke="#000" stroke-width="([\d.]+)"/g),
      ].map(m => Number(m[1])),
    )
  const plain = figureData(graph, layout, { genes, spec: {} })
  const walks = [{ name: 'R#0#chr' }, { name: 'A#1#chr' }, { name: 'B#1#chr' }]
  const lifted = figureData(graph, layout, { genes, spec: { walks } })
  expect(new Set(lifted.exons.panel)).toEqual(new Set(['']))
  expect(minOf(lifted.exons.inner)).toBeGreaterThan(maxOf(plain.exons.inner))
  expect(new Set(lifted.exons.inner)).toEqual(innerStrokes({ walks }))
  expect(new Set(plain.exons.inner)).toEqual(innerStrokes({}))
  const faceted = figureData(graph, layout, {
    genes,
    spec: { walks, facet: { field: 'walk' } },
  })
  expect(new Set(faceted.exons.panel)).toEqual(new Set(faceted.panels.panel))
  expect(faceted.exons.panel.length).toBe(
    lifted.exons.panel.length * faceted.panels.panel.length,
  )
})

const rowsWhere =
  (keep: (i: number) => boolean) =>
  <V>(column: readonly V[]) =>
    column.filter((_, i) => keep(i))

test('each row names the painter that drew it, and a position ramp draws a reference node as pieces each with its own interval', async () => {
  const { graph, layout } = await laidOutGraph(UNLOADED, 'unloaded', {
    layout: { mode: 'anchored' },
    data: { reference: 'R' },
  })
  const plain = figureData(graph, layout)
  expect(new Set(plain.nodes.mark)).toEqual(new Set(['node', 'placeholder']))
  expect(new Set(plain.edges.mark)).toEqual(new Set(['link']))
  expect(new Set(plain.tips.mark)).toEqual(
    new Set(plain.tips.node.length ? ['tip'] : []),
  )
  const r1 = rowsWhere(i => plain.nodes.node[i] === 'r1+')
  const strokes = r1(plain.nodes.stroke)
  const pieces = [...new Set(strokes)].map(stroke => {
    const i = strokes.indexOf(stroke)
    return [
      r1(plain.nodes.start)[i],
      r1(plain.nodes.end)[i],
      r1(plain.nodes.position)[i],
    ]
  })
  expect(pieces.length).toBeGreaterThan(1)
  expect(pieces[0]![0]).toBe(0)
  expect(pieces.at(-1)![1]).toBe(20000)
  pieces.forEach(([start, end, position], k) => {
    expect(position).toBe((Number(start) + Number(end)) / 2)
    expect(k === 0 || pieces[k - 1]![1] === start).toBe(true)
  })
  const hollow = plain.nodes.mark.indexOf('placeholder')
  expect(plain.nodes.position[hollow]).toBeNull()
  expect(plain.nodes.start[hollow]).toBeNull()

  const striped = figureData(graph, layout, { spec: { paths: { show: true } } })
  expect(new Set(striped.nodes.mark)).toEqual(
    new Set(['stripe', 'placeholder']),
  )
  expect(new Set(striped.edges.mark)).toEqual(new Set(['stripe']))
})

test("a lane row carries the progress and position its lane's colour reads at that visit, and an edge row its link's depth and skipped bp", async () => {
  const { graph, layout } = await laidOutGraph(UNLOADED, 'unloaded', {
    layout: { mode: 'anchored' },
    data: { reference: 'R' },
  })
  const d = figureData(graph, layout, {
    spec: { walks: [{ name: 'R#0#chr' }, { name: 'A#1#chr' }] },
  })
  const a = rowsWhere(i => d.nodes.walk[i] === 'A#1#chr')
  expect(new Set(a(d.nodes.mark))).toEqual(new Set(['lane']))
  const at = (node: string) => a(d.nodes.node).indexOf(node)
  expect(a(d.nodes.progress)[at('r1+')]).toBeCloseTo(10000 / 120000)
  expect(a(d.nodes.position)[at('r1+')]).toBe(10000)
  expect([a(d.nodes.start)[at('r3+')], a(d.nodes.end)[at('r3+')]]).toEqual([
    50000, 75000,
  ])
  expect(a(d.nodes.progress)[at('r3+')]).toBeCloseTo(107500 / 120000)
  const unlifted = d.nodes.walk.indexOf(null)
  expect(d.nodes.progress[unlifted]).toBeNull()
  const r = rowsWhere(i => d.edges.walk[i] === 'R#0#chr')
  expect(new Set(r(d.edges.mark))).toEqual(new Set(['lane']))
  expect(r(d.edges.position)[r(d.edges.from).indexOf('r2+')]).toBe(35000)

  const fields = graphFields(graph)
  d.edges.edge.forEach((edge, i) => {
    const link = graph.edges[edge]!
    expect(d.edges.depth[i]).toBe(LINK_ACCESSORS.depth(link, edge, fields))
    expect(d.edges.haplotypes[i]).toBe(
      LINK_ACCESSORS.haplotypes(link, edge, fields),
    )
    expect(d.edges.skipped[i]).toBe(LINK_ACCESSORS.skipped(link, edge, fields))
  })
})

test('a skip is drawn as a deletion, its rows carrying the reference bp it skips', async () => {
  const gfa = [
    ...[100, 10, 100].map((n, id) => `S\t${id}\t${'A'.repeat(n)}`),
    'P\tref#0#chr\t0+,1+,2+\t*',
    'P\ta#1#c\t0+,2+\t*',
    ...['0 1', '1 2', '0 2'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
  ].join('\n')
  const d = await gfaFigureData(gfa, 'skip', { layout: { engine: 'stress' } })
  const skips = rowsWhere(i => d.edges.mark[i] === 'deletion')
  expect(new Set(skips(d.edges.from))).toEqual(new Set(['0+']))
  expect(new Set(skips(d.edges.to))).toEqual(new Set(['2+']))
  expect(new Set(skips(d.edges.skipped))).toEqual(new Set([10]))
  const links = rowsWhere(i => d.edges.mark[i] === 'link')
  expect(new Set(links(d.edges.skipped))).toEqual(new Set([0]))
})

test('a walk named by its sample and haplotype is lifted as the walk it begins, and a name that begins no walk comes back among the fallbacks for a host to warn of', async () => {
  const { graph, layout } = await laidOutGraph(UNLOADED, 'unloaded', {
    layout: { mode: 'anchored' },
    data: { reference: 'R' },
  })
  const d = figureData(graph, layout, {
    spec: { walks: [{ name: 'A#1' }, { name: 'B#1' }] },
  })
  expect(d.keys.name).toEqual(['A#1#chr'])
  expect(
    d.fallbacks.filter(f => f.code === 'walk-unmatched').map(f => f.stated),
  ).toEqual(['B#1'])
})

test('the genes pinned are those genes.data.names lists, and none where genes.show is false', async () => {
  const { graph, layout } = await laidOutGraph(
    read('ecoli_rgfa_slice.gfa'),
    'ecoli',
    { layout: { engine: 'stress' } },
  )
  const { refName, start, end } = graphBackbone(graph)!.contigs[0]!
  const mid = Math.round((start + end) / 2)
  const gene = (name: string, from: number, to: number) => ({
    name,
    refName,
    start: from,
    end: to,
    strand: 1,
    exons: [{ start: from, end: to }],
  })
  const genes = [gene('geneA', start, mid), gene('geneB', mid, end)]
  const pinned = (spec: GraphSpec) =>
    figureData(graph, layout, { genes, spec }).pins.gene
  expect(pinned({})).toEqual(['geneA', 'geneB'])
  expect(pinned({ genes: { data: { names: ['geneB'] } } })).toEqual(['geneB'])
  expect(pinned({ genes: { show: false } })).toEqual([])
  expect(figureSvg(graph, layout, { genes })).toContain('geneA')
  expect(
    figureSvg(graph, layout, {
      genes,
      spec: { genes: { data: { names: ['geneB'] } } },
    }),
  ).not.toContain('geneA')
})

test("layout.along names the path the layout runs along, in place of data.reference's", async () => {
  const gfa = `S\ta\t*\tLN:i:1000
S\tb\t*\tLN:i:500
S\tc\t*\tLN:i:800
S\td\t*\tLN:i:1000
L\ta\t+\tb\t+\t0M
L\ta\t+\tc\t+\t0M
L\tb\t+\td\t+\t0M
L\tc\t+\td\t+\t0M
W\tref\t0\tchr\t0\t2500\t>a>b>d
W\th1\t1\tchr\t0\t2800\t>a>c>d`
  const xOf = async (spec: GraphSpec) => {
    const { layout } = await laidOutGraph(gfa, 'along', {
      layout: { mode: 'anchored', ...spec.layout },
      data: { reference: 'ref#0#chr' },
    })
    return layout.nodePositions['d+']?.[0]?.x
  }
  expect(await xOf({ layout: { along: 'h1#1#chr' } })).not.toBe(await xOf({}))
})

const RINGS = `S\ta\t*\tLN:i:400
S\tb\t*\tLN:i:300
S\tc\t*\tLN:i:500
S\td\t*\tLN:i:200
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tc\t+\ta\t+\t0M
L\tb\t+\td\t-\t0M
L\td\t-\tc\t+\t0M
P\tone\ta+,b+,c+\t*
P\ttwo\tc-,d+,b-\t*`

test('specs that differ only in their reference share the layout layout.along names, and each pins its genes on its own reference', async () => {
  const laid = (reference: string) =>
    laidOutGraph(RINGS, 'rings', {
      layout: { mode: 'force', along: 'one' },
      data: { reference },
    })
  const [one, two] = await Promise.all([laid('one'), laid('two')])
  expect(two.layout.nodePositions).toEqual(one.layout.nodePositions)
  expect(one.graph.referencePath).toBe('one')
  expect(two.graph.referencePath).toBe('two')
  const gene = { name: 'G', refName: 'two', start: 0, end: 100, strand: 1 }
  const [pin] = genePins(
    two.graph,
    [{ ...gene, exons: [{ start: 0, end: 100 }] }],
    two.layout.nodePositions,
    two.layout.stranded,
  )
  expect([...pin!.nodeIds]).toEqual(['c+'])
})

test('a gene on data.reference is named and outlined as its reference says, whichever walk layout.along lays the nodes out along', async () => {
  const spec = {
    width: 600,
    height: 400,
    layout: { mode: 'force' as const, along: 'one' },
    data: { reference: 'two' },
  }
  const { graph, layout } = await laidOutGraph(RINGS, 'rings', spec)
  const gene = {
    name: 'G',
    refName: 'two',
    start: 0,
    end: 100,
    strand: 1,
    exons: [{ start: 0, end: 100 }],
  }
  const d = figureData(graph, layout, { spec, genes: [gene] })
  expect(
    d.labels.kind.filter(
      (kind, i) => kind === 'gene' && d.labels.item[i] === 'G',
    ),
  ).toHaveLength(1)
  expect(new Set(d.exons.node)).toEqual(new Set(['c+']))
})

test('a drawing with no extent to fit, a reference of one node of no length, is drawn by figureData as by figureSvg, at the middle of the figure', async () => {
  const spec: GraphSpec = {
    layout: { mode: 'anchored' },
    width: 400,
    height: 200,
  }
  const { graph, layout } = await laidOutGraph(
    [
      'S\ts1\t*\tLN:i:0',
      'S\ts2\t*\tLN:i:107',
      'L\ts1\t+\ts2\t+\t0M',
      'P\tsm0#0#chr1\ts1+\t*',
    ].join('\n'),
    'point',
    spec,
  )
  expect(layout.nodePositions['s1+']).toEqual([
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ])
  const { nodes } = figureData(graph, layout, { spec })
  expect(nodes.node).toContain('s1+')
  expect(nodes.x.every(Number.isFinite)).toBe(true)
  expect(figureSvg(graph, layout, { spec })).toMatch(/<path [^>]*d="M ?200/)
})

test('bubbles.show gives each bubble its halo along the nodes inside it, a tick over a small one, its name and the key entry, as the figure draws them', async () => {
  const text = read('ecoli_rgfa_slice.gfa')
  const plain = await gfaFigureData(text, 'ecoli', {})
  expect(plain.halos.x).toEqual([])
  expect(plain.haloTicks.x).toEqual([])
  expect(plain.meta.halo).toBeUndefined()

  const d = await gfaFigureData(text, 'ecoli', { bubbles: { show: true } })
  expect(lengths(d.halos).size).toBe(1)
  expect(lengths(d.haloTicks).size).toBe(1)
  expect(d.halos.x.length + d.haloTicks.x.length).toBeGreaterThan(0)
  expect(d.meta.halo).toMatchObject({ color: '#5b6b7a', alpha: 0.22 })
  expect(d.meta.graphKey.swatch).toContain('halo')
  // every stroke is a node's own line, two points or more
  const strokes = new Map<number, number>()
  for (const stroke of d.halos.stroke) {
    strokes.set(stroke, (strokes.get(stroke) ?? 0) + 1)
  }
  expect([...strokes.values()].every(points => points >= 2)).toBe(true)
  const named = d.labels.kind.flatMap((kind, i) =>
    kind === 'bubble' ? [d.labels.item[i]!] : [],
  )
  expect(named.length).toBeGreaterThan(0)
  expect(named.every(name => d.halos.bubble.includes(name))).toBe(true)
  const { graph, layout } = await laidOutGraph(text, 'ecoli', {})
  const svg = figureSvg(graph, layout, { spec: { bubbles: { show: true } } })
  expect(svg.match(/stroke-opacity="0.22"/g)?.length).toBe(
    new Set(d.halos.bubble).size,
  )
})

test("paths.show names each stripe's path as the key does, in the key's colour", async () => {
  const d = await gfaFigureData(read('ecoli_pggb_subgraph.gfa'), 'ecoli', {
    paths: { show: true },
  })
  expect(d.pathKey.path.length).toBeGreaterThan(1)
  expect(new Set(d.pathKey.color).size).toBe(d.pathKey.color.length)
  const colorOf = new Map(d.pathKey.path.map((p, i) => [p, d.pathKey.color[i]]))
  for (const table of [d.nodes, d.edges]) {
    const stripes = table.mark.flatMap((mark, i) =>
      mark === 'stripe' ? [i] : [],
    )
    expect(stripes.length).toBeGreaterThan(0)
    for (const i of stripes) {
      expect(colorOf.get(table.path[i]!)).toBe(table.color[i])
    }
    expect(
      table.mark.every(
        (mark, i) => mark === 'stripe' || table.path[i] === null,
      ),
    ).toBe(true)
  }
  const plain = await gfaFigureData(
    read('ecoli_pggb_subgraph.gfa'),
    'ecoli',
    {},
  )
  expect(plain.pathKey.path).toEqual([])
})

describe('the heads that say a walk runs backwards', () => {
  const REF = 'W\tREF\t0\tchr1\t0\t12000\t>a>m1>m2>z'
  const SAME = 'W\tHG1\t1\tchr1\t0\t12000\t>a>m1>m2>z'
  const INVERTED = 'W\tHG2\t1\tchr1\t0\t12000\t>a<m2<m1>z'
  interface File {
    tagged?: boolean
    walks: string[]
    reference?: string
  }
  const TAGGED: File = { tagged: true, walks: [REF, SAME, INVERTED] }
  const FIRST: File = { walks: [REF, SAME, INVERTED] }
  const NAMED: File = { walks: [INVERTED, REF, SAME], reference: 'REF' }
  const headsOf = async (file: File, spec: GraphSpec) => {
    const text = [
      ...['a', 'm1', 'm2', 'z'].map(
        (name, i) =>
          `S\t${name}\t*\tLN:i:3000${file.tagged ? `\tSN:Z:REF#0#chr1\tSO:i:${3000 * i}\tSR:i:0` : ''}`,
      ),
      'L\ta\t+\tm1\t+\t0M',
      'L\tm1\t+\tm2\t+\t0M',
      'L\tm2\t+\tz\t+\t0M',
      'L\ta\t+\tm2\t-\t0M',
      'L\tm1\t-\tz\t+\t0M',
      ...file.walks,
    ].join('\n')
    const { arrows, nodes } = await gfaFigureData(text, 'inversion', {
      ...spec,
      data: { reference: file.reference },
    })
    const segment = (id: string | null | undefined) => id?.slice(0, -1)
    const middle = (name: string) => {
      const at = nodes.node.flatMap((id, i) =>
        segment(id) === name ? [i] : [],
      )
      const mean = (column: number[]) =>
        at.reduce((sum, i) => sum + column[i]!, 0) / at.length
      return { x: mean(nodes.x), y: mean(nodes.y) }
    }
    const [from, to] = [middle('a'), middle('z')]
    return arrows.mark.flatMap((mark, i) =>
      mark === 'lane'
        ? [
            {
              node: segment(arrows.node[i]),
              walk: arrows.walk[i],
              against: arrows.against[i],
              x: Math.round(arrows.x[i]!),
              y: Math.round(arrows.y[i]!),
              // 1 where the head points the way the reference runs, -1 back
              way: Math.sign(
                Math.cos(arrows.angle[i]!) * (to.x - from.x) +
                  Math.sin(arrows.angle[i]!) * (to.y - from.y),
              ),
            },
          ]
        : [],
    )
  }
  const WALKS = ['REF', 'HG1', 'HG2'].map(name => ({ name }))

  test.each([
    { name: 'tags', file: TAGGED },
    { name: 'the first walk', file: FIRST },
    { name: 'a walk named, after the inverted one', file: NAMED },
  ])(
    'are on the inverted walk alone and point back along a reference given by $name',
    async ({ file }) => {
      for (const layout of [
        { mode: 'anchored' },
        { engine: 'stress' },
      ] as const) {
        const heads = await headsOf(file, {
          layout,
          threads: { reversed: 'heads' },
          walks: WALKS,
        })
        expect(new Set(heads.map(head => head.node))).toEqual(
          new Set(['m1', 'm2']),
        )
        expect(new Set(heads.map(head => head.walk)).size).toBe(1)
        expect(new Set(heads.map(head => head.way))).toEqual(new Set([-1]))
      }
      expect(
        await headsOf(file, {
          layout: { mode: 'anchored' },
          walks: [{ name: 'REF' }, { name: 'HG1' }],
        }),
      ).toEqual([])
    },
  )

  test.each(['heads', 'step'] as const)(
    'land on the same spots whichever walk the file states first, under threads.reversed %s',
    async reversed => {
      const spec = {
        layout: { mode: 'anchored' },
        threads: { reversed },
        walks: WALKS,
      } as const
      const first = await headsOf(FIRST, spec)
      expect(first.length).toBeGreaterThan(0)
      expect(await headsOf(NAMED, spec)).toEqual(first)
      expect(await headsOf(TAGGED, spec)).toEqual(first)
    },
  )
})

describe('heads and link arrows follow the reference named, whichever walk the file states first', () => {
  const lines = (first: string, walks: Record<string, string>) => {
    const steps = (walk: string) => walk.match(/[<>][^<>]+/g) ?? []
    const link = (a: string, b: string) =>
      `L\t${a.slice(1)}\t${a.startsWith('>') ? '+' : '-'}\t${b.slice(1)}\t${b.startsWith('>') ? '+' : '-'}\t0M`
    const all = Object.values(walks).map(steps)
    return [
      ...new Set(all.flat().map(s => `S\t${s.slice(1)}\t*\tLN:i:3000`)),
      ...new Set(all.flatMap(w => w.slice(1).map((s, i) => link(w[i]!, s)))),
      ...[first, ...Object.keys(walks).filter(name => name !== first)].map(
        name =>
          `W\t${name}\t0\tc\t0\t${steps(walks[name]!).length * 3000}\t${walks[name]}`,
      ),
    ].join('\n')
  }
  const INSERTED = { REF: '>a>m>z', BACK: '<z<m<a', ALT: '>a>m>x>z' }
  const INVERTED = { REF: '>a>m>n>z', INV: '>a<n<x<m>z', ALT: '>a>m>x>n>z' }
  const LAYOUTS = [
    { mode: 'anchored' },
    { engine: 'stress' },
    { engine: 'fmmm' },
  ] as const

  test.each([
    { walks: INSERTED, forward: ['REF', 'ALT'] },
    { walks: INVERTED, forward: ['REF', 'ALT'] },
  ])('no head lies on a walk that reads as .REF does', async c => {
    for (const first of Object.keys(c.walks)) {
      for (const layout of LAYOUTS) {
        const { arrows } = await gfaFigureData(lines(first, c.walks), 'g', {
          layout,
          data: { reference: 'REF' },
          walks: c.forward.map(name => ({ name })),
        })
        expect(arrows.against.filter(Boolean)).toEqual([])
      }
    }
  })

  test('an allele off the reference carries the heads of the walk that inverts it', async () => {
    for (const first of Object.keys(INVERTED)) {
      const { arrows } = await gfaFigureData(lines(first, INVERTED), 'g', {
        layout: { engine: 'stress' },
        data: { reference: 'REF' },
        walks: [{ name: 'INV' }],
      })
      const on = arrows.node.filter((_, i) => arrows.against[i])
      expect(new Set(on.map(id => id?.slice(0, -1)))).toEqual(
        new Set(['m', 'x', 'n']),
      )
    }
  })

  test('a link points along the reference', async () => {
    for (const first of Object.keys(INSERTED)) {
      const { arrows } = await gfaFigureData(lines(first, INSERTED), 'g', {
        layout: { engine: 'stress' },
        links: { arrows: { every: true } },
        data: { reference: 'REF' },
      })
      const links = arrows.angle.filter((_, i) => arrows.mark[i] === 'link')
      expect(links.length).toBeGreaterThan(0)
      expect(links.every(angle => Math.cos(angle) > 0)).toBe(true)
    }
  })
})

test("no node of the cactus fixture's reference is drawn as read backwards", async () => {
  const { arrows } = await gfaFigureData(
    read('cactus/cactus_240_280.gfa'),
    'cactus',
    { layout: { mode: 'anchored' }, walks: [{ name: 'GI262359905' }] },
  )
  expect(arrows.against.filter(Boolean)).toEqual([])
})

test("the arrows table gives an inversion's open chevrons their arms' px, and a solid head null", async () => {
  const segment = (name: string, bp: number, at: number) =>
    `S\t${name}\t*\tLN:i:${bp}\tSN:Z:chr1\tSO:i:${at}\tSR:i:0`
  const gfa = [
    segment('s1', 300_000, 0),
    segment('s2', 250_000, 300_000),
    segment('s3', 250_000, 550_000),
    segment('s4', 300_000, 800_000),
    'S\tins\t*\tLN:i:200000\tSN:Z:alt\tSO:i:0\tSR:i:1',
    'L\ts1\t+\ts2\t+\t0M',
    'L\ts2\t+\ts3\t+\t0M',
    'L\ts3\t+\ts4\t+\t0M',
    'L\ts1\t+\ts3\t-\t0M',
    'L\ts2\t-\ts4\t+\t0M',
    'L\ts3\t+\tins\t+\t0M',
    'L\tins\t+\ts4\t+\t0M',
  ].join('\n')
  const { arrows, edges } = await gfaFigureData(gfa, 'inversion', {
    layout: { mode: 'ordered' },
    links: { arrows: { every: true } },
  })
  const turns = new Set(edges.edge.filter((_, i) => edges.turn[i]))
  const drawn = arrows.edge.map((edge, i) => ({
    turn: turns.has(edge!),
    chevronPx: arrows.chevronPx[i] ?? null,
  }))
  const chevrons = drawn.filter(a => a.turn)
  const heads = drawn.filter(a => !a.turn)
  expect(chevrons.length).toBeGreaterThan(1)
  expect(chevrons.every(a => (a.chevronPx ?? 0) > 1)).toBe(true)
  expect(heads.length).toBeGreaterThan(0)
  expect(heads.every(a => a.chevronPx === null)).toBe(true)
})
