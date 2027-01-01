import { WalkFile } from '@gmod/gfa-tabix'

import { isOffReference } from './anchoredNodes'
import { bubbleLabel } from './bubbles/bubbleLabel'
import { graphBubbles } from './bubbles/superbubbles'
import { figureSvg } from './figure'
import { departureTable } from './gfa/departures'
import { graphFromTables, graphTablesGFA } from './gfa/graphTables'
import { writeRgfa } from './gfa/writeRgfa'
import { transformedGraph } from './graphTransform'
import { placeholderHoverText } from './hoverText'
import { ROW_HEIGHT_PX } from './layout/rowSpacing'
import { sampleRowLayout } from './layout/sampleRowLayout'
import { tubeMapLayout } from './layout/tubeMapLayout'
import { layoutModeByValue } from './layoutModes'
import { LABEL_CHAR_PX } from './overlayLabels'
import { loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import {
  NOT_LOADED_COLOR,
  NOT_LOADED_CSS,
  NOT_LOADED_FILL_COLOR,
  REFERENCE_RAMP_ALT_CSS,
  abgrHex,
} from './renderer/colorBits'
import { graphPaint } from './renderer/graphPaint'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { foldThreads } from './threadFold'
import { drawTubeMap, notShownCaption, tubeMapPicture } from './tubeMap/draw'
import { foldTubeMap } from './tubeMap/fold'
import { tubeMapNodeColors } from './tubeMap/nodeColors'
import { walkLift } from './walkHighlight'
import { walkKey } from './walkKey'

import type { GraphTables } from './gfa/graphTables'
import type { GraphSpec } from './grammar/spec'
import type { TubeMapContext } from './tubeMap/draw'
import type { Graph } from './types'
import type { HollowStatus } from '@gmod/gfa-tabix'

// Walk format 8 files built by test_data/walks8/build.sh, every piece
// abridged, cut by graph-walks 7 as the plugin cuts a window: with
// nothing loaded, or with `loaded` every piece read in full
async function cut(
  name: string,
  contig: string,
  start: number,
  end: number,
  o: { loaded?: boolean; gaps?: boolean; context?: number } = {},
) {
  const reader = new WalkFile({
    walksPath: `test_data/walks8/${name}.R.walks.gz`,
  })
  const { graph, kept, fragments, departures, gaps, placeholders } =
    await reader.getCutForRange(`R#0#${contig}`, start, end, {
      ...(o.context === undefined ? {} : { context: o.context }),
      unabridged: o.loaded === true ? 'all' : 'none',
    })
  const tables = o.gaps
    ? graph.tables(kept, fragments, departures, gaps)
    : graph.tables(kept, fragments, departures)
  const region = { start, end }
  return {
    tables,
    region,
    placeholders,
  }
}

test('a placeholder hovered says whose route it stands in for, and no depth', () => {
  const graph = loadGraph(twinTables(), 'cut')
  const [a] = graph.nodes.filter(node => node.placeholder)
  expect(placeholderHoverText(a!)).toBe('A#1: 500 bp here, not read yet')
  expect(placeholderHoverText(graph.nodes[0]!)).toBeUndefined()
  const hollow = (status: HollowStatus) => ({
    walks: [
      { name: 'A#1#a', bp: 500, fragmentBp: 500, haplotype: 'A#1', status },
    ],
  })
  expect(placeholderHoverText(a!, hollow('tooLarge'))).toBe(
    'A#1: 500 bp here, too large to read in this region',
  )
  expect(placeholderHoverText(a!, hollow('crowded'))).toBe(
    'A#1: 500 bp here, not read, to make room for the others',
  )
  expect(placeholderHoverText(a!, hollow('failed'))).toBe(
    'A#1: 500 bp here, sequence could not be read',
  )
  expect(placeholderHoverText(a!, undefined, 'print')).toBe(
    'A#1: 500 bp here, not read',
  )
  expect(placeholderHoverText(a!, hollow('tooLarge'), 'print')).toBe(
    'A#1: 500 bp here, not read',
  )
})

test('a row name in a figure sits on a backing of its own, over whatever the drawing runs under it', async () => {
  const { tables, region } = await cut('blocks', 'c', 60, 120)
  const graph = loadGraph(tables, 'cut', { referencePath: 'R#0#c' })
  const layout = layoutModeByValue('anchored').run(graph, region)!
  const svg = figureSvg(graph, layout, {
    spec: { width: 900, data: { region: `c:${region.start}-${region.end}` } },
  })
  const label = layout.rowLabels![0]!.label
  expect(svg).toMatch(
    new RegExp(
      `<rect x="4" y="[\\d.]+" width="${label.length * LABEL_CHAR_PX + 4}" height="14" fill="#fff" fill-opacity="0.85"/><text x="6" [^>]*>${label.replaceAll(/[()]/g, '\\$&')}</text>`,
    ),
  )
  expect(svg).not.toContain('clipPath')
})

// GRCh38 over three 1 kb nodes. A and B each leave it after the first for
// 500 bp not loaded, over the same stretch of their contigs, and rejoin at
// the third; C and D walk node 3, 500 bp off the reference, there instead
function twinTables(): GraphTables {
  const walks = [
    [0, 1, 2],
    [0, 4, 2],
    [0, 5, 2],
    [0, 3, 2],
    [0, 3, 2],
  ]
  const offsets = [0]
  for (const steps of walks) {
    offsets.push(offsets.at(-1)! + steps.length)
  }
  return {
    nodes: {
      names: ['0', '1', '2', '3', 'A#1#a:1000-1500', 'B#1#b:1000-1500'],
      lengths: Int32Array.of(1000, 1000, 1000, 500, 500, 500),
      refs: Int32Array.of(0, 0, 0, -1, 1, 2),
      starts: Float64Array.of(0, 1000, 2000, 0, 1000, 1000),
      ranks: Int32Array.of(0, 0, 0, 1, 1, 1),
      refNames: ['chr1', 'A#1#a', 'B#1#b'],
      placeholders: Uint8Array.of(0, 0, 0, 0, 1, 1),
    },
    links: {
      from: Int32Array.of(0, 1, 0, 3, 0, 4, 0, 5),
      to: Int32Array.of(1, 2, 3, 2, 4, 2, 5, 2),
      strands: new Uint8Array(8),
    },
    walks: {
      names: ['GRCh38#0#chr1', 'A#1#a', 'B#1#b', 'C#1#c', 'D#1#d'],
      starts: new Float64Array(5),
      ends: Float64Array.of(3000, 2500, 2500, 2500, 2500),
      offsets: Int32Array.from(offsets),
      steps: Int32Array.from(walks.flat()),
      reversed: new Uint8Array(offsets.at(-1)!),
      trimmedBefore: new Float64Array(5),
      trimmedAfter: new Float64Array(5),
      abridgedSteps: Float64Array.of(NaN, 40, 60, NaN, NaN),
    },
    departures: departureTable(),
    revisited: 0,
  }
}

test('a Graph from the tables keeps its placeholders', () => {
  const tables = twinTables()
  const graph = graphFromTables(tables)
  expect(graph.nodes.filter(node => node.placeholder).map(n => n.name)).toEqual(
    ['A#1#a:1000-1500', 'B#1#b:1000-1500'],
  )
  expect(graph.paths!.map(path => path.abridgedSteps)).toEqual([
    undefined,
    40,
    60,
    undefined,
    undefined,
  ])
})

test('GFA text of the tables tags a placeholder, and loading it keeps the flag', () => {
  const gfa = graphTablesGFA(twinTables())
  expect(gfa).toContain(
    'S\tA#1#a:1000-1500\t*\tLN:i:500\tSN:Z:A#1#a\tSO:i:1000\tSR:i:1\tnl:i:1',
  )
  expect(gfa.match(/nl:i:1/g)).toHaveLength(2)
  expect(
    loadGraph(gfa, 'cut')
      .nodes.filter(node => node.placeholder)
      .map(node => node.name),
  ).toEqual(['A#1#a:1000-1500', 'B#1#b:1000-1500'])
})

test('rGFA text of a graph tags a placeholder, and loading it keeps the flag', () => {
  const tables = twinTables()
  tables.nodes.refs[3] = 3
  tables.nodes.refNames.push('C#1#c')
  const rgfa = writeRgfa(loadGraph(tables, 'cut'))
  expect(rgfa).toContain(
    'S\tA#1#a:1000-1500\t*\tLN:i:500\tSN:Z:A#1#a\tSO:i:1000\tSR:i:1\tnl:i:1',
  )
  expect(rgfa.match(/nl:i:1/g)).toHaveLength(2)
  expect(
    loadGraph(rgfa, 'rgfa')
      .nodes.filter(node => node.placeholder)
      .map(node => node.name),
  ).toEqual(['A#1#a:1000-1500', 'B#1#b:1000-1500'])
})

// GRCh38 over three 1 kb nodes, which F walks too. E leaves it after the
// first for node 3, 500 bp only E walks, then 300 bp not loaded, and rejoins
// at the third
function besideTableData(placeholders = Uint8Array.of(0, 0, 0, 0, 1)) {
  const tables: GraphTables = {
    nodes: {
      names: ['0', '1', '2', '3', 'E#1#e:1500-1800'],
      lengths: Int32Array.of(1000, 1000, 1000, 500, 300),
      refs: Int32Array.of(0, 0, 0, 1, 1),
      starts: Float64Array.of(0, 1000, 2000, 1000, 1500),
      ranks: Int32Array.of(0, 0, 0, 1, 1),
      refNames: ['chr1', 'E#1#e'],
      placeholders,
    },
    links: {
      from: Int32Array.of(0, 1, 0, 3, 4),
      to: Int32Array.of(1, 2, 3, 4, 2),
      strands: new Uint8Array(5),
    },
    walks: {
      names: ['GRCh38#0#chr1', 'E#1#e', 'F#1#f'],
      starts: new Float64Array(3),
      ends: Float64Array.of(3000, 2800, 3000),
      offsets: Int32Array.of(0, 3, 7, 10),
      steps: Int32Array.of(0, 1, 2, 0, 3, 4, 2, 0, 1, 2),
      reversed: new Uint8Array(10),
      abridgedSteps: Float64Array.of(NaN, 12, NaN),
    },
    departures: departureTable(),
    revisited: 0,
  }
  return tables
}

function besideTables(placeholders = Uint8Array.of(0, 0, 0, 0, 1)) {
  return loadGraph(besideTableData(placeholders), 'cut', {
    referencePath: 'GRCh38#0#chr1',
  })
}

test('the tube map merges no placeholder with a loaded node, and keeps its box not loaded', () => {
  const boxes = (graph: ReturnType<typeof besideTables>) =>
    tubeMapLayout(graph, {
      transform: [{ type: 'merge' }],
    })!.tubeMap!.graph.nodes.map(
      node => `${node.name}:${node.length}${node.placeholder ? '?' : ''}`,
    )
  expect(boxes(besideTables())).toContain('3:500')
  expect(boxes(besideTables())).toContain('E#1#e:1500-1800:300?')
  expect(boxes(besideTables(new Uint8Array(5)))).toContain('3:800')
})

// ref walks a, b, c and d. alt leaves it after a for p, q, 300 bp of `hole`, r
// and s, and rejoins at c, so c-d, p-q and r-s are each a run every walk on
// them reads through, and the hole lies between two of them
const holed = (tags: string, alt = '>a>p>q>hole>r>s>c>d') =>
  loadGraph(
    `S\ta\t*\tLN:i:1000
S\tb\t*\tLN:i:1000
S\tc\t*\tLN:i:1000
S\td\t*\tLN:i:1000
S\tp\t*\tLN:i:500
S\tq\t*\tLN:i:40
S\tr\t*\tLN:i:60
S\ts\t*\tLN:i:700
S\thole\t*\tLN:i:300${tags}
S\thole2\t*\tLN:i:200${tags}
W\tref\t0\tchr\t0\t4000\t>a>b>c>d
W\talt\t1\tchr\t*\t*\t${alt}`,
    'holed',
    { referencePath: 'ref#0#chr' },
  )
const NOT_LOADED_TAG = '\tnl:i:1'
const MERGE = [{ type: 'merge' as const }]

const boxesOf = (graph: Graph, spec: GraphSpec = {}) =>
  tubeMapLayout(graph, { transform: MERGE, ...spec })!.tubeMap!

// each box drawn, its length as the layout has it and `?` where it is hollow
const boxLengths = ({ graph, layout }: ReturnType<typeof boxesOf>) => {
  const hollow = new Set(
    graph.nodes.flatMap(node => (node.placeholder ? [node.id] : [])),
  )
  return layout.nodes
    .filter(box => box.order >= 0)
    .map(
      ({ name, sequenceLength }) =>
        `${name}:${sequenceLength}${hollow.has(name) ? '?' : ''}`,
    )
    .toSorted()
}

test('under a merge the runs around a placeholder are each one box, and it keeps its own, of its bp', () => {
  const drawing = boxesOf(holed(NOT_LOADED_TAG))
  expect(boxLengths(drawing)).toEqual([
    'a+:1000',
    'b+:1000',
    'c+:2000',
    'hole+:300?',
    'p+:540',
    'r+:760',
  ])
  expect(drawing.graph.paths!.map(path => path.nodeIds)).toEqual([
    ['a+', 'b+', 'c+'],
    ['a+', 'p+', 'hole+', 'r+', 'c+'],
  ])
  expect(
    tubeMapPicture(drawing).nodes.flatMap(node =>
      node.notShown ? [[node.name, node.notShown.bp]] : [],
    ),
  ).toEqual([['hole+', 300]])
})

test('a placeholder is as wide under a merge as without one, whatever the box width', () => {
  const widthIn = (transform: GraphSpec['transform'], spec: GraphSpec) => {
    const { layout } = boxesOf(holed(NOT_LOADED_TAG), { ...spec, transform })
    return layout.nodes[layout.nodeMap.get('hole+')!]!.pixelWidth
  }
  for (const width of [
    { scale: { type: 'log' } },
    { scale: { type: 'linear' } },
    { value: 40 },
  ] as const) {
    const spec = { nodes: { encoding: { width } } }
    expect(widthIn(MERGE, spec)).toBe(widthIn([], spec))
  }
})

test('two placeholders in a row stay two boxes, as the merge of a node layout leaves them', () => {
  const graph = holed(NOT_LOADED_TAG, '>a>hole>hole2>c>d')
  expect(boxLengths(boxesOf(graph))).toEqual([
    'a+:1000',
    'b+:1000',
    'c+:2000',
    'hole+:300?',
    'hole2+:200?',
  ])
  expect(
    transformedGraph(graph, { transform: MERGE })
      .nodes.filter(node => node.placeholder)
      .map(node => node.length),
  ).toEqual([300, 200])
})

test('with every node loaded, the same walk off the reference is one box', () => {
  expect(boxLengths(boxesOf(holed('')))).toEqual([
    'a+:1000',
    'b+:1000',
    'c+:2000',
    'p+:1600',
  ])
})

test('a folded tube map route through a placeholder is not loaded, and one through loaded nodes is', () => {
  const tables = twinTables()
  tables.nodes.refs[3] = 3
  tables.nodes.refNames.push('C#1#c')
  const graph = loadGraph(tables, 'cut', { referencePath: 'GRCh38#0#chr1' })
  const folded = foldTubeMap(graph, 50)!
  const route = (id: string) =>
    folded.graph.nodes.find(node => node.id === folded.foldedInto.get(id))!
  for (const node of graph.nodes.filter(n => n.placeholder)) {
    expect(route(node.id)).toMatchObject({ placeholder: true, length: 500 })
  }
  expect(route('3+').placeholder).toBeUndefined()
})

test('a tube map box of steps not loaded is pale grey with a solid grey rim, and says it was length only', () => {
  const drawing = layoutModeByValue('tubemap').run(
    besideTables(),
    undefined,
  )!.tubeMap!
  const placeholder = drawing.graph.nodes.find(node => node.placeholder)!
  const tints = tubeMapNodeColors(
    drawing.graph,
    drawnSpec(drawing.graph, {
      nodes: {
        encoding: {
          color: {
            field: 'node',
            scale: { type: 'ordinal', scheme: 'random' },
          },
        },
      },
    }),
  )!
  expect(tints.has(placeholder.id)).toBe(false)
  expect(tints.size).toBe(drawing.graph.nodes.length - 1)
  const picture = tubeMapPicture(drawing)
  expect(
    picture.nodes.flatMap(node =>
      node.notShown ? [[node.name, node.notShown.bp]] : [],
    ),
  ).toEqual([[placeholder.id, 300]])
  const strokes: string[] = []
  const texts: string[] = []
  const styleText = (style: TubeMapContext['fillStyle']) =>
    typeof style === 'string' ? style : 'gradient'
  const ctx: TubeMapContext = {
    beginPath: () => {},
    bezierCurveTo: () => {},
    closePath: () => {},
    fill: () => {},
    fillStyle: '',
    fillText: text => {
      texts.push(text)
    },
    font: '',
    globalAlpha: 1,
    lineTo: () => {},
    lineWidth: 1,
    moveTo: () => {},
    quadraticCurveTo: () => {},
    rect: () => {},
    stroke() {
      strokes.push(
        `${styleText(this.fillStyle)} ${styleText(this.strokeStyle)}`,
      )
    },
    strokeStyle: '',
    strokeText: () => {},
    textAlign: 'center',
    textBaseline: 'middle',
    measureText: text => ({ width: text.length * 6 }),
  }
  drawTubeMap(ctx, picture, {
    x: tx => tx * 10,
    y: ty => ty,
    yScale: 1,
    width: 1e6,
  })
  expect(
    strokes.filter(stroke => stroke.endsWith(` ${NOT_LOADED_CSS}`)),
  ).toEqual([`rgba(244,244,244,0.6) ${NOT_LOADED_CSS}`])
  expect(texts.toSorted()).toEqual(['300 bp · length only', '500 bp'])
  const textPx = (text: string) => text.length * 6
  expect(notShownCaption(300, 200, textPx)).toBe('300 bp · length only')
  expect(notShownCaption(300, 120, textPx)).toBe('length only')
  expect(notShownCaption(300, 60, textPx)).toBeUndefined()
})

test('a placeholder is untinted grey, apart from the exon outline and the off-reference charcoal', () => {
  const channels = (css: string) => css.match(/\d+/g)!.map(Number)
  expect(new Set(channels(NOT_LOADED_CSS)).size).toBe(1)
  const [rim = 0] = channels(NOT_LOADED_CSS)
  for (const charcoal of channels(REFERENCE_RAMP_ALT_CSS)) {
    expect(rim).toBeGreaterThan(charcoal * 1.5)
  }
})

test('a node layout draws a placeholder as a hollow node of its bp under every scheme, outside the colour ranges', () => {
  const graph = loadGraph(twinTables(), 'cut')
  const placeholders = graph.nodes.filter(node => node.placeholder)
  const loadedOff = graph.nodes.find(node => node.name === '3')!
  expect(placeholders).toHaveLength(2)
  const colorSpecs: GraphSpec[] = [
    {},
    { nodes: { encoding: { color: undefined } } },
    { nodes: { encoding: { color: { field: 'position' } } } },
    {
      nodes: {
        encoding: {
          color: {
            field: 'node',
            scale: { type: 'ordinal', scheme: 'random' },
          },
        },
      },
    },
    {
      nodes: {
        encoding: { color: { field: 'order', scale: { scheme: 'wheel' } } },
      },
    },
    { nodes: { encoding: { color: { field: 'depth' } } } },
    { nodes: { encoding: { color: { field: 'length' } } } },
    {
      nodes: {
        encoding: { color: { field: 'rank', scale: { scheme: 'rank' } } },
      },
    },
    { nodes: { encoding: { color: { value: '#a0a0a0' } } } },
  ]
  for (const colorSpec of colorSpecs) {
    const paint = graphPaint(drawnSpec(graph, colorSpec), graph)
    for (const node of placeholders) {
      expect([colorSpec, paint.color(node)]).toEqual([
        colorSpec,
        NOT_LOADED_COLOR,
      ])
    }
    expect(paint.color(loadedOff)).not.toBe(NOT_LOADED_COLOR)
  }
  const stretched = {
    ...graph,
    nodes: graph.nodes.map(node =>
      node.placeholder ? { ...node, length: 9_000_000 } : node,
    ),
  }
  const lengthSpec: GraphSpec = {
    nodes: { encoding: { color: { field: 'length' } } },
  }
  const stretchedPaint = graphPaint(drawnSpec(stretched, lengthSpec), stretched)
  const paint = graphPaint(drawnSpec(graph, lengthSpec), graph)
  for (const node of graph.nodes.filter(n => !n.placeholder)) {
    expect(stretchedPaint.color(node)).toBe(paint.color(node))
  }
  const layout = layoutModeByValue('anchored').run(graph, undefined)!
  for (const node of placeholders) {
    const [from, to] = layout.nodePositions[node.id]!
    expect(Math.abs(to!.x - from!.x)).toBeGreaterThan(0)
  }
  const batch = buildGeometry({
    graph,
    nodeById: new Map(graph.nodes.map(node => [node.id, node])),
    nodePositions: layout.nodePositions,
    spec: drawnSpec(graph, {
      nodes: {
        encoding: {
          color: {
            field: 'node',
            scale: { type: 'ordinal', scheme: 'random' },
          },
        },
      },
    }),
    axis: { scaleX: 1, scaleY: 1 },
  })
  const strokesOf = (id: string) => {
    const { start, count } = batch.nodeStrokeRuns.get(id)!
    return batch.nodeStrokes.slice(start, start + count)
  }
  for (const node of placeholders) {
    const [rim, fill] = strokesOf(node.id)
    expect(rim!.color).toBe(NOT_LOADED_COLOR)
    expect(fill!.color).toBe(NOT_LOADED_FILL_COLOR)
    expect(fill!.thickness).toBe(rim!.thickness - 1.5)
  }
  expect(strokesOf(loadedOff.id)).toHaveLength(1)
  const svg = figureSvg(graph, layout, { spec: { width: 600 } })
  expect(svg).toContain(
    `fill="${abgrHex(NOT_LOADED_FILL_COLOR)}" stroke="${abgrHex(NOT_LOADED_COLOR)}"`,
  )
  expect(svg).toContain('length only: sequence not read</text>')
  const allLoaded = loadGraph(
    {
      ...twinTables(),
      nodes: { ...twinTables().nodes, placeholders: new Uint8Array(6) },
    },
    'cut',
  )
  expect(
    figureSvg(
      allLoaded,
      layoutModeByValue('anchored').run(allLoaded, undefined)!,
      {
        spec: { width: 600 },
      },
    ),
  ).not.toContain('sequence not read')
})

test('sample rows give no row for a placeholder, nor count it as sequence the reference lacks', async () => {
  const tables = twinTables()
  tables.nodes.refs[3] = 3
  tables.nodes.refNames.push('C#1#c')
  const graph = loadGraph(tables, 'cut')
  const placeholders = graph.nodes.filter(node => node.placeholder)
  expect(placeholders.some(isOffReference)).toBe(false)
  const layout = sampleRowLayout(graph)!
  expect(layout.sampleRows).toEqual(['C'])
  for (const node of placeholders) {
    expect(layout.nodePositions[node.id]![0]!.y).toBe(2 * ROW_HEIGHT_PX)
  }
  const available = async (loaded: boolean) =>
    layoutModeByValue('samplerows').available(
      loadGraph((await cut('blocks', 'c', 60, 120, { loaded })).tables, 'cut'),
    )
  expect(await available(false)).toBe(false)
  expect(await available(true)).toBe(true)
})

test('a graph over the node limit says how many of its nodes stand for stretches length only', () => {
  expect(() => loadGraph(twinTables(), 'cut', { maxNodes: 5 })).toThrow(
    'Graph too large to draw: 6 nodes, 2 of them length only (limit 5)',
  )
  expect(loadGraph(twinTables(), 'cut', { maxNodes: 6 }).nodes).toHaveLength(6)
})

test('a lifted walk keeps a run not loaded in its own colour, counts its bp apart from its steps and says so in its key', () => {
  const graph = loadGraph(twinTables(), 'cut', {
    referencePath: 'GRCh38#0#chr1',
  })
  const lift = walkLift(
    graph,
    drawnSpec(graph, { walks: [{ name: 'A#1#a' }, { name: 'C#1#c' }] }),
  )!
  const [a, c] = lift.walks
  const placeholder = graph.nodes.find(node => node.placeholder)!
  expect(a!.colors.get(placeholder.id)).toBe(NOT_LOADED_COLOR)
  expect(a!.colors.get('0+')).not.toBe(NOT_LOADED_COLOR)
  expect(a).toMatchObject({ steps: 2, bp: 2500, unloadedBp: 500 })
  expect(c).toMatchObject({ steps: 3, bp: 2500, unloadedBp: 0 })
  expect(walkKey(a!).gaps).toBe(', 500 bp not read yet')
  expect(walkKey(a!, undefined, 'print').gaps).toBe(', 500 bp length only')
  expect(walkKey(c!).gaps).toBe('')
})

test('a cut says how many placeholders it returned, each a node of the tables', async () => {
  const { tables, placeholders } = await cut('blocks', 'c', 60, 120)
  expect(placeholders).toBeGreaterThan(0)
  expect(
    tables.nodes.placeholders!.reduce((sum, flagged) => sum + flagged, 0),
  ).toBe(placeholders)
})

test('a bubble with a run not loaded inside says some were length only', () => {
  const labels = (tables: GraphTables) =>
    graphBubbles(loadGraph(tables, 'cut')).map(bubble => bubbleLabel(bubble))
  expect(labels(twinTables())).toEqual([
    '500 bp–1 kb, 4 routes, some length only',
  ])
  const loaded = labels({
    ...twinTables(),
    nodes: { ...twinTables().nodes, placeholders: new Uint8Array(6) },
  })
  expect(loaded.join(' ')).not.toContain('not shown')
})

// graph-walks' placeholder is a run of steps off R, so the reference never
// steps one and a thread fold's reference nodes, built from R's steps, never
// hold one: every pass a walk makes over them is a step on R
test('a placeholder of a cut is never on the reference, so no folded reference node holds one', async () => {
  for (const [name, contig, start, end] of [
    ['blocks', 'c', 60, 120],
    ['blocks', 'c', 0, 60],
    ['interleaved', 'c', 0, 36],
    ['drawnedge', 'chr', 10_500, 13_500],
  ] as const) {
    const { tables } = await cut(name, contig, start, end)
    const held = new Set(
      [...(tables.nodes.placeholders ?? [])].flatMap((flag, i) =>
        flag === 1 ? [i] : [],
      ),
    )
    expect(held.size).toBeGreaterThan(0)
    for (const i of held) {
      expect(tables.nodes.ranks[i]).not.toBe(0)
    }
    const reference = tables.walks.names.findIndex(walk =>
      walk.startsWith(`R#0#${contig}`),
    )
    const steps = tables.walks.steps.slice(
      tables.walks.offsets[reference],
      tables.walks.offsets[reference + 1],
    )
    expect([...steps].some(step => held.has(step))).toBe(false)
    const graph = loadGraph(tables, 'cut')
    const fold = foldThreads(graph, 1)
    const names = new Set(
      graph.nodes.filter(node => node.placeholder).map(node => node.name),
    )
    expect(
      fold.graph.nodes.some(
        node =>
          node.stable?.rank === 0 &&
          (node.placeholder === true ||
            (node.members ?? []).some(member => names.has(member))),
      ),
    ).toBe(false)
  }
})
