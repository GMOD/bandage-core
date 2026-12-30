import { readFileSync } from 'fs'
import { join } from 'path'

import { hollowKeyText } from '@gmod/gfa-tabix/text'

import { hollowStatusOf } from './abridgedKey'
import { COMPRESSED_KEY } from './bubbleSpreads'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { figureSvg } from './figure'
import { foldedCut } from './foldedCut'
import { EXON_INK, exonStretches } from './genes/exonOutline'
import { geneColors } from './genes/geneColor'
import { departureTable } from './gfa/departures'
import { gfaGraph } from './gfa/gfaTables'
import { resolvedSpecOf } from './grammar/resolve'
import { cssAbgr } from './grammar/scale'
import {
  RAMP_KEY_STOPS,
  DRAWN_LARGER,
  absentHaplotypesText,
  chosenHaplotypesText,
  drawnMarks,
  foldedSitesText,
  genesNamedText,
  breaksText,
  graphKey,
  tooSmallText,
  lanesOverUnderlays,
  unlabelledText,
} from './graphKey'
import { keyColumnBox } from './keyColumn'
import { layoutLabels } from './labelLayout'
import { KEPT_CAPSULE } from './layout/keptArches'
import { polylinePointAt } from './layout/mergeRuns'
import { layoutModeByValue } from './layoutModes'
import { withFrequencies } from './nodeWidths'
import { anchorGraph } from './pathAnchoring'
import { drawingBounds, fitTransform, loadGraph } from './pipeline'
import { graphBackbone } from './reference'
import {
  EDGE_DEFAULT_COLOR,
  EDGE_DELETION_COLOR,
  buildGeometry,
} from './renderer/GeometryBuilder'
import {
  FADED_ALPHA,
  REFERENCE_RAMP_ALT_COLOR,
  abgrAlpha,
  fadeAbgr,
  mixAbgr,
  packAbgr,
} from './renderer/colorBits'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { rampFraction, rampOver } from './renderer/graphPaint'
import { keyMotif } from './renderer/keyMotifs'
import { LANE_HEADS_AGAINST_KEY, LANE_HEADS_KEY } from './renderer/laneHeads'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { LANE_LINE_PX } from './renderer/walkLanes'
import { foldThreads } from './threadFold'
import { maxOf, minOf } from './util/minMax'
import { axisScaleOf, keyedView } from './viewport'
import { walkLift } from './walkHighlight'

import type { GraphSpec } from './grammar/spec'
import type {
  GraphKeyEntry,
  GraphKeyOptions,
  GraphKeySection,
} from './graphKey'
import type { Fold, Site } from './levelOfDetail'
import type { Bounds } from './pipeline'
import type { BuildOptions } from './renderer/GeometryBuilder'
import type { RenderBatch } from './renderer/types'
import type { Graph, LayoutResult } from './types'
import type { WalkLift } from './walkHighlight'
import type { HollowStatus } from '@gmod/gfa-tabix'

const GFA = `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\ta1\t+\t0M
L\ta1\t+\tv3\t+\t0M
W\tGRCh38\t0\tchr6\t0\t9\t>v1>v2>v3
W\talt\t1\tchr6\t0\t13\t>v1>a1>v3`

const REF = 'GRCh38#0#chr6'
const ALT = 'alt#1#chr6'

const load = (text: string, reference: string) =>
  anchorGraph(gfaGraph(text), reference)

const graph = load(GFA, 'GRCh38')

const withNodes = (g: Graph, change: (name: string) => object) => ({
  ...g,
  nodes: g.nodes.map(n => ({ ...n, ...change(n.name) })),
})

interface Scene {
  layout?: LayoutResult
  lift?: WalkLift
  spec?: GraphSpec
  width?: number
  bounds?: BuildOptions['viewportBounds']
}

const BY_POSITION: GraphSpec = {
  nodes: { encoding: { color: { field: 'position' } } },
  data: { region: 'chr6:0-9' },
}
const NODES_BY_DEPTH: GraphSpec = {
  nodes: {
    encoding: { strokeWidth: { field: 'depth', scale: { type: 'sqrt' } } },
  },
}
const NODES_BY_WALKS: GraphSpec = {
  nodes: {
    encoding: { strokeWidth: { field: 'depth', scale: { type: 'linear' } } },
  },
}
const LINKS_BY_WALKS: GraphSpec = {
  links: {
    encoding: { strokeWidth: { field: 'depth', scale: { type: 'linear' } } },
  },
}
const BY_WALKS: GraphSpec = { ...NODES_BY_WALKS, ...LINKS_BY_WALKS }
const SMALL_NODES: GraphSpec = { sites: { small: { show: true } } }

const sceneSpec = (g: Graph, s: Scene = {}) =>
  drawnSpec(g, {
    layout: { mode: 'ordered' },
    ...s.spec,
    nodes: {
      encoding: {
        ...NODES_BY_DEPTH.nodes?.encoding,
        ...s.spec?.nodes?.encoding,
      },
    },
  })

// The drawing a host would paint at a `width` px fit: the batch the key's
// marks are read off
function drawn(g: Graph, s: Scene = {}) {
  const layout = s.layout ?? layoutModeByValue('ordered').run(g, undefined)!
  const pixelRows = layout.pixelRows ?? false
  const fit = fitTransform(
    drawingBounds(layout, {}),
    s.width ?? 600,
    300,
    pixelRows,
  )!
  const batch = buildGeometry({
    ...layoutGeometryInputs(layout, deletionDrawing(g, deletionEdges(g), true)),
    graph: g,
    nodeById: new Map(g.nodes.map(n => [n.id, n])),
    spec: sceneSpec(g, s),
    highlight: s.lift,
    axis: axisScaleOf(fit.scale, pixelRows),
    ...(s.bounds ? { viewportBounds: s.bounds } : {}),
  })
  return { layout, batch, fit, pixelRows }
}

function keyOf(g: Graph, s: Scene = {}, o: Partial<GraphKeyOptions> = {}) {
  const { layout, batch } = drawn(g, s)
  return graphKey(g, layout, {
    lift: s.lift,
    spec: sceneSpec(g, s),
    marks: drawnMarks([batch]),
    ...o,
  })
}
const entries = (g: Graph, s?: Scene, o?: Partial<GraphKeyOptions>) =>
  keyOf(g, s, o).flatMap(section => section.entries)
const texts = (g: Graph, s?: Scene, o?: Partial<GraphKeyOptions>) =>
  entries(g, s, o).map(entry => entry.text)
const keys = (g: Graph, s?: Scene, o?: Partial<GraphKeyOptions>) =>
  entries(g, s, o).map(entry => entry.key)
const lifting = (g: Graph, walks: string[]) =>
  walkLift(g, drawnSpec(g, { walks: walks.map(name => ({ name })) }))

test("the ramp names the reference and its span, the region's contig after the backbone's sample", () => {
  const [ramp] = entries(
    graph,
    { spec: BY_POSITION },
    { region: { refName: 'chr6' } },
  )
  expect(ramp!.text).toBe(
    `position on ${graphBackbone(graph)!.prefixes[0]} chr6`,
  )
  expect(ramp!.under).toBe('1-9 (9 bp)')
  expect(ramp!.swatch?.kind).toBe('scale')
  expect(
    entries(graph, { spec: BY_POSITION }, { referenceName: 'hg38 chr6' })[0]!
      .text,
  ).toBe('position on hg38 chr6')
})

test('a tube map keys the off-reference chip only where a box it draws is off the ramp, whatever its graph holds', () => {
  const ramp = rampOver(graph, { start: 0, end: 9 })
  const layout = layoutModeByValue('tubemap').run(graph, undefined)!
  const tubeMap = layout.tubeMap!
  const off = new Set(
    tubeMap.graph.nodes.flatMap(n =>
      rampFraction(n, ramp) === undefined ? n.id : [],
    ),
  )
  const keyed = (drawing: typeof tubeMap) =>
    graphKey(
      graph,
      { ...layout, tubeMap: drawing },
      { spec: sceneSpec(graph, { spec: BY_POSITION }), marks: drawnMarks([]) },
    )
      .flatMap(section => section.entries)
      .map(entry => entry.key)
  expect(off.size).toBeGreaterThan(0)
  expect(keyed(tubeMap)).toContain('off')
  expect(
    keyed({
      ...tubeMap,
      layout: {
        ...tubeMap.layout,
        nodes: tubeMap.layout.nodes.filter(box => !off.has(box.name)),
      },
    }),
  ).not.toContain('off')
})

test("a tube map's boxes take one colour unless the spec colours them, so an anchored graph keys no ramp under it, and walk rows keep theirs", () => {
  const ecoli = loadGraph(
    readFileSync(
      join(__dirname, '..', 'test_data', 'ecoli_pggb_subgraph.gfa'),
      'utf8',
    ),
    'ecoli',
  )
  const walks = [{ name: ecoli.paths![0]!.name }]
  const keyed = (mode: 'tubemap' | 'walkrows') => {
    const layout = layoutModeByValue(mode).run(ecoli, undefined)!
    const spec = resolvedSpecOf({ layout: { mode }, walks }, ecoli)
    return graphKey(ecoli, layout, {
      spec,
      drawsNodes: false,
      marks: drawnMarks([]),
    })
      .flatMap(section => section.entries)
      .map(entry => entry.key)
  }
  expect(ecoli.anchoredBy).toBeDefined()
  expect(keyed('tubemap')).not.toContain('ramp')
  expect(keyed('walkrows')).toContain('ramp')
})

test('the off-reference chip is there only where a node is drawn in the charcoal', () => {
  expect(keys(graph, { spec: BY_POSITION })).toContain('off')
  const hollow = withNodes(graph, name =>
    name === 'a1' ? { placeholder: true } : {},
  )
  expect(keys(hollow, { spec: BY_POSITION })).not.toContain('off')
})

test('no ramp is keyed while walks are lifted, each lifted walk is', () => {
  const key = entries(graph, { spec: BY_POSITION, lift: lifting(graph, [ALT]) })
  expect(key.map(e => e.key)).not.toContain('ramp')
  expect(key[0]!.strong).toBe(ALT)
})

test("under threads.mark 'line' the ramp is keyed beside the lifted walks, each keyed by its line", () => {
  const spec = { ...BY_POSITION, threads: { mark: 'line' as const } }
  const lift = walkLift(
    graph,
    drawnSpec(graph, {
      ...spec,
      walks: [{ name: ALT, encoding: { color: { value: '#e66101' } } }],
    }),
  )
  const key = entries(graph, { spec, lift })
  expect(key.map(e => e.key)).toContain('ramp')
  const walk = key.find(e => e.strong === ALT)!
  expect(walk.swatch).toMatchObject({ kind: 'width', px: LANE_LINE_PX })
})

test("a ramp stating its range keys that range, the stated reference's label names the reference before its contig, and an unstated ramp keeps the hue ramp", () => {
  const range = ['#c4d98a', '#7cc8b4', '#5aa6d6']
  const spec: GraphSpec = {
    ...BY_POSITION,
    nodes: { encoding: { color: { field: 'position', scale: { range } } } },
    labels: { reference: { value: 'GRCm39' } },
  }
  const [ramp] = entries(graph, { spec }, { region: { refName: 'chr6' } })
  expect(ramp!.text).toBe('position on GRCm39 chr6')
  const stops = ramp!.swatch?.kind === 'scale' ? ramp!.swatch.stops : []
  expect(stops[0]!.ink).toBe(cssAbgr(range[0]!))
  expect(stops.at(-1)!.ink).toBe(cssAbgr(range[2]!))
  expect(stops.some(stop => stop.ink === cssAbgr(range[1]!))).toBe(true)
  const [plain] = entries(graph, { spec: BY_POSITION })
  expect(plain!.swatch).toEqual({ kind: 'scale', stops: RAMP_KEY_STOPS })
})

test('the swatch of a ramp with a period holds the hues of the range it states', () => {
  const spec: GraphSpec = {
    ...BY_POSITION,
    nodes: {
      encoding: {
        color: {
          field: 'position',
          scale: { domainMin: 60, domainMax: 120, period: 360 },
        },
      },
    },
  }
  const [ramp] = entries(graph, { spec })
  const stops = ramp!.swatch?.kind === 'scale' ? ramp!.swatch.stops : []
  expect([stops[0]!.ink, stops.at(-1)!.ink]).toEqual(
    ['hsl(160, 70%, 50%)', 'hsl(220, 70%, 50%)'].map(css => cssAbgr(css)),
  )
})

test("under threads.mark 'line' the grey left to other haplotypes is keyed as what they add, and a skip as in every other drawing", () => {
  const spec: GraphSpec = { ...BY_POSITION, threads: { mark: 'line' } }
  const lift = walkLift(
    SKIPPED,
    drawnSpec(SKIPPED, { ...spec, walks: [{ name: REF }] }),
  )
  const key = entries(SKIPPED, { spec, lift })
  expect(key.find(e => e.key === 'faded')?.text).toBe(
    'added by other haplotypes',
  )
  expect(key.find(e => e.key === 'deletion')?.text).toBe(
    'skips part of GRCh38 chr6',
  )
  const laned = entries(SKIPPED, {
    spec: BY_POSITION,
    lift: lifting(SKIPPED, [REF]),
  })
  expect(laned.find(e => e.key === 'faded')?.text).toBe('other haplotypes')
  expect(laned.find(e => e.key === 'deletion')?.text).toBe(
    'skips part of GRCh38 chr6',
  )
})

test("a lifted walk's label names it in the key", () => {
  const lift = walkLift(
    graph,
    drawnSpec(graph, { ...BY_POSITION, walks: [{ name: ALT, label: 'Alt' }] }),
  )
  const key = entries(graph, { spec: BY_POSITION, lift })
  expect(key.find(e => e.key === `walk-${lift!.walks[0]!.name}`)!.strong).toBe(
    'Alt',
  )
})

test('the faded entry names other haplotypes only where a faded node is drawn and every one is on a walk left out', () => {
  const faded = (g: Graph, walks: string[]) =>
    entries(g, { lift: lifting(g, walks) }).find(e => e.key === 'faded')?.text
  expect(faded(graph, [REF])).toBe('other haplotypes')
  expect(faded(graph, [REF, ALT])).toBeUndefined()
  const loose = load(`${GFA}\nS\tx1\tA\nL\tv3\t+\tx1\t+\t0M`, 'GRCh38')
  expect(faded(loose, [REF])).toBe('other haplotypes, or no walk')
  expect(faded(loose, [REF, ALT])).toBe('not on these walks')
})

test('a lift leaving out only a node the layout does not place keys no faded node', () => {
  const loose = load(`${GFA}\nS\tx1\tA`, 'GRCh38')
  const lift = lifting(loose, [REF, ALT])
  expect(keys(loose, { lift })).toContain('faded')
  const layout = layoutModeByValue('ordered').run(loose, undefined)!
  const unplaced = {
    ...layout,
    nodePositions: Object.fromEntries(
      Object.entries(layout.nodePositions).filter(([id]) => id !== 'x1+'),
    ),
  }
  expect(keys(loose, { lift, layout: unplaced })).not.toContain('faded')
})

test('a lift fading links and no node keys the links alone, and other haplotypes once they share its nodes', () => {
  const linked = load(`${GFA}\nL\tv2\t+\ta1\t+\t0M`, 'GRCh38')
  const key = entries(linked, { lift: lifting(linked, [REF, ALT]) })
  expect(key.map(e => e.key)).not.toContain('faded')
  expect(key.find(e => e.key === 'faded-links')?.text).toBe(
    'links not on these walks',
  )
  const skipping = load(
    [
      'S\t1\tACGT',
      'S\t2\tGGCCGGCC',
      'S\t3\tTTTT',
      'L\t1\t+\t2\t+\t0M',
      'L\t2\t+\t3\t+\t0M',
      'L\t1\t+\t3\t+\t0M',
      'W\tGRCh38\t0\tchr1\t0\t8\t>1>3',
      'W\tB\t1\tctg\t0\t16\t>1>2>3',
    ].join('\n'),
    'GRCh38',
  )
  // GRCh38 shares 1 and 3 with B, so they draw grey under B's lane
  expect(texts(skipping, { lift: lifting(skipping, ['B#1#ctg']) })).toContain(
    'other haplotypes',
  )
})

const SKIPPED = load(
  `${GFA}\nL\tv1\t+\tv3\t+\t0M\nW\tdel\t1\tchr6\t0\t7\t>v1>v3`,
  'GRCh38',
)

test('no key line names a plain link, which the thickness rows already draw', () => {
  const { batch } = drawn(graph)
  expect(batch.edgeCurves.some(e => !e.skip && e.walk === undefined)).toBe(true)
  expect(keys(graph)).not.toContain('link')
})

test('each skip row is there only where the drawing holds that mark', () => {
  const skips = (width: number) =>
    keyOf(SKIPPED, { width })
      .filter(section => section.id === 'skips')
      .flatMap(section => section.entries.map(entry => entry.text))
  expect(skips(600)).toEqual(['skips part of GRCh38 chr6'])
  expect(skips(120)).toEqual(['skips part of GRCh38 chr6'])
  expect(texts(graph)).not.toContainEqual(
    expect.stringMatching(/skips part of/),
  )
})

test('with walks the one skip row is a solid arch in link ink, long on screen or short, with no short-skip row', () => {
  for (const width of [600, 120]) {
    const skipRows = keyOf(SKIPPED, { width })
      .filter(section => section.id === 'skips')
      .flatMap(section => section.entries)
    expect(skipRows).toHaveLength(1)
    expect(skipRows[0]).toMatchObject({
      key: 'deletion',
      swatch: { kind: 'skip', ink: EDGE_DEFAULT_COLOR },
    })
  }
})

const skipSwatch = (sections: GraphKeySection[]) =>
  sections.find(section => section.id === 'skips')?.entries[0]?.swatch

test("a skip's swatch is its arch alone, which no colour of the ramp sits under", () => {
  const ramped = keyOf(SKIPPED, {
    spec: { nodes: { encoding: { color: { field: 'position' } } } },
  })
  expect(ramped.some(section => section.id === 'ramp')).toBe(true)
  for (const swatch of [skipSwatch(ramped), skipSwatch(keyOf(SKIPPED))]) {
    expect(swatch?.kind === 'skip' && keyMotif(swatch).blocks).toEqual([])
  }
})

test('without walks one skip row keys the long skips and the short alike, a solid arch in the deletion ink', () => {
  const { layout, batch } = drawn(SKIPPED)
  const rowOf = (longSkip: boolean, shortSkip: boolean) =>
    graphKey(SKIPPED, layout, {
      spec: sceneSpec(SKIPPED),
      marks: { ...drawnMarks([batch]), archSkip: false, longSkip, shortSkip },
    }).find(section => section.id === 'skips')?.entries
  for (const [long, short] of [
    [true, true],
    [false, true],
    [true, false],
  ] as const) {
    expect(rowOf(long, short)).toEqual([
      expect.objectContaining({
        text: 'skips part of GRCh38 chr6',
        swatch: { kind: 'skip', ink: EDGE_DELETION_COLOR },
      }),
    ])
  }
})

test('under a lift each skip row shows the ink its skips are stroked in', () => {
  for (const width of [600, 120]) {
    const s = { lift: lifting(SKIPPED, [REF]), width }
    const { layout, batch } = drawn(SKIPPED, s)
    const skipRows = graphKey(SKIPPED, layout, {
      lift: s.lift,
      spec: sceneSpec(SKIPPED, s),
      marks: drawnMarks([batch]),
    })
      .filter(section => section.id === 'skips')
      .flatMap(section => section.entries)
    const stroked = new Set(
      batch.edgeCurves
        .filter(e => e.skip && e.walk === undefined)
        .map(e => (e.faded ? fadeAbgr(e.color, FADED_ALPHA) : e.color)),
    )
    expect(skipRows).toHaveLength(1)
    expect(stroked.size).toBe(1)
    expect(skipRows[0]!.swatch).toMatchObject({ ink: [...stroked][0] })
  }
})

test('drawn marks read a skip stroked as its arch as arched, one long on screen without an arch as long and a shorter as short, leaving lanes to their walks', () => {
  const curve = (o: object) => ({
    curves: [],
    mark: 'deletion' as const,
    thickness: 1,
    color: 0,
    ...o,
  })
  const marks = (edgeCurves: RenderBatch['edgeCurves']) =>
    drawnMarks([{ edgeCurves, nodeStrokes: [] }])
  for (const span of [200, 5]) {
    expect(marks([curve({ skip: true, span, arch: true })])).toMatchObject({
      archSkip: true,
      longSkip: false,
      shortSkip: false,
      plainLink: false,
    })
  }
  for (const span of [200, 33]) {
    expect(marks([curve({ skip: true, span })])).toMatchObject({
      longSkip: true,
      shortSkip: false,
      plainLink: false,
    })
  }
  for (const span of [32, 5, 0]) {
    expect(marks([curve({ skip: true, span })])).toMatchObject({
      longSkip: false,
      shortSkip: true,
      plainLink: false,
    })
  }
  expect(marks([curve({ skip: true, span: 200, walk: 0 })])).toMatchObject({
    longSkip: false,
    shortSkip: false,
  })
})

test('a skip over a swapped block is read as that and as no skip', () => {
  const curve = (o: object) => ({
    curves: [],
    mark: 'deletion' as const,
    thickness: 1,
    color: 0,
    skip: true,
    swapped: 'all' as const,
    ...o,
  })
  const marks = (o: object) =>
    drawnMarks([{ edgeCurves: [curve(o)], nodeStrokes: [] }])
  for (const o of [{ span: 200 }, { span: 5 }, { span: 200, arch: true }]) {
    expect(marks(o)).toMatchObject({
      swappedSkip: true,
      litSwappedSkip: false,
      archSkip: false,
      longSkip: false,
      shortSkip: false,
    })
  }
  expect(marks({ span: 200, arch: true, walk: 0 })).toMatchObject({
    litSwappedSkip: true,
    litSkip: false,
  })
  // where others on the link lack the block, it is both
  expect(marks({ span: 200, arch: true, swapped: 'some' })).toMatchObject({
    swappedSkip: true,
    archSkip: true,
  })
})

test("a hollow node's thickness is not a thickness the nodes vary by", () => {
  const stroke = (thickness: number, placeholder?: true) => ({
    points: [],
    mark: placeholder ? ('placeholder' as const) : ('node' as const),
    thickness,
    color: 0,
    ...(placeholder ? { placeholder } : {}),
  })
  const widthsVary = (nodeStrokes: RenderBatch['nodeStrokes']) =>
    drawnMarks([{ edgeCurves: [], nodeStrokes }]).widthsVary
  expect(widthsVary([stroke(3), stroke(5)])).toBe(true)
  expect(widthsVary([stroke(3), stroke(5, true), stroke(3)])).toBe(false)
  const deep = (placeholder: boolean) =>
    drawn(
      withNodes(graph, name =>
        name === 'a1' ? { placeholder, depth: 5 } : { depth: 2 },
      ),
    ).batch.nodeThicknessesVary
  expect(deep(true)).toBe(false)
  expect(deep(false)).toBe(true)
})

test('sequence length only is keyed only where a hollow one is drawn', () => {
  const hollow = withNodes(graph, name =>
    name === 'a1' ? { placeholder: true } : {},
  )
  expect(texts(graph)).not.toContain(NOT_READ_KEY)
  expect(texts(hollow)).toContain(NOT_READ_KEY)
  expect(texts(hollow, { lift: lifting(hollow, [REF]) })).not.toContain(
    NOT_READ_KEY,
  )
  expect(texts(hollow, {}, { drawsNodes: false })).not.toContain(NOT_READ_KEY)
})

// placeholders drawn over one another on one spot, of which one length is
// written
function unlabelledOf(lengths: number[]) {
  const ids = lengths.map((_, i) => `p${i}`)
  return layoutLabels({
    paneWidth: 1200,
    canvasHeight: 320,
    axisScale: { scaleX: 1, scaleY: 1 },
    translateX: 0,
    translateY: 0,
    contigThickness: 6,
    legendSize: { width: 0, height: 0 },
    drawnRowLabels: [],
    bubbleHalos: [],
    genePins: [],
    nodePositions: Object.fromEntries(
      ids.map(id => [
        id,
        [
          { x: 100, y: 110 },
          { x: 200, y: 110 },
        ],
      ]),
    ),
    labelsNodeSizes: true,
    nodeLengths: new Map(ids.map((id, i) => [id, lengths[i]!])),
    nodeById: new Map(ids.map(id => [id, { placeholder: true }])),
    graph: undefined,
    drawnInk: undefined,
    alleleDeletions: [],
    positionsVersion: 0,
    folded: undefined,
  }).unlabelled
}

const NOT_READ_KEY = hollowKeyText('app', 'loadable')

const withPlaceholder = withNodes(graph, name =>
  name === 'a1' ? { placeholder: true } : {},
)
const notShown = (lengths: number[]) =>
  entries(withPlaceholder, {}, { unlabelled: unlabelledOf(lengths) }).find(
    e => e.key === 'not-shown',
  )

test('sequence length only says how many placeholders went unlabelled and how long each is at most', () => {
  expect(notShown(Array.from({ length: 100 }, () => 1))?.under).toBe(
    '99 unlabelled, each 1 bp',
  )
  expect(
    notShown(Array.from({ length: 100 }, (_, i) => (i + 1) * 20))?.under,
  ).toBe('99 unlabelled, 2 kb or less each')
})

const hollowWalk = (name: string, status: HollowStatus) => ({
  name,
  bp: 1200,
  fragmentBp: 1200,
  haplotype: name,
  status,
})

const READ_IN_FULL = {
  name: 'full#1',
  bp: 0,
  fragmentBp: 0,
  haplotype: 'full#1',
  status: 'full' as const,
}

const hollowRow = (
  hollow: ReturnType<typeof hollowWalk>[],
  o: Partial<GraphKeyOptions> = {},
) =>
  entries(
    withPlaceholder,
    {},
    { abridged: { walks: [READ_IN_FULL, ...hollow], haplotypes: 8 }, ...o },
  ).find(e => e.key === 'not-shown')

const hollowKeyOf = (
  statuses: HollowStatus[],
  o: Partial<GraphKeyOptions> = {},
) =>
  hollowRow(
    statuses.map((status, i) => hollowWalk(`h${i}#1`, status)),
    o,
  )?.text

test.each([
  ['loadable', 'length only: sequence not read yet'],
  ['crowded', 'length only: not read, to make room for the others'],
  ['tooLarge', 'length only: too large to read here'],
  ['failed', 'length only: sequence could not be read'],
] as const)(
  'sequence length only says why where every hollow walk here is %s, and counts the haplotypes under it',
  (status, text) => {
    expect(hollowRow([hollowWalk('a#1', status)])).toMatchObject({
      text,
      under: '1 of 8 haplotypes',
    })
    expect(hollowKeyOf([status, status, status])).toBe(text)
    expect(hollowKeyOf([status], { medium: 'print' })).toBe(
      'length only: sequence not read',
    )
  },
)

test.each([
  [['loadable', 'tooLarge']],
  [['loadable', 'crowded']],
  [['crowded', 'tooLarge']],
  [['loadable', 'failed']],
  [['crowded', 'failed']],
  [['tooLarge', 'failed']],
  [['loadable', 'crowded', 'tooLarge', 'failed']],
  [[...Array.from({ length: 90 }, () => 'loadable' as const), 'tooLarge']],
] as const)(
  'sequence length only says only that the sequence was not read where the hollow walks here differ in why: %j',
  statuses => {
    expect(hollowKeyOf([...statuses])).toBe('length only: sequence not read')
    expect(hollowKeyOf([...statuses], { medium: 'print' })).toBe(
      'length only: sequence not read',
    )
  },
)

test("hollowStatusOf merges the statuses of a list of walks as the reader merges a haplotype's, which the key does not do", () => {
  const merged = (...statuses: HollowStatus[]) =>
    hollowStatusOf({
      walks: statuses.map((status, i) => hollowWalk(`h${i}#1`, status)),
    })
  expect(merged()).toBeUndefined()
  expect(merged('loadable', 'loadable')).toBe('loadable')
  expect(merged('loadable', 'crowded', 'failed')).toBe('crowded')
  expect(merged('loadable', 'tooLarge')).toBe('tooLarge')
  expect(merged('failed', 'failed')).toBe('failed')
})

test('the haplotype count goes ahead of the unlabelled placeholders, and a reserved line keeps it', () => {
  expect(
    hollowRow([hollowWalk('a#1', 'loadable')], {
      unlabelled: { count: 3, smallest: 1, largest: 1 },
    })?.under,
  ).toBe('1 of 8 haplotypes · 3 unlabelled, each 1 bp')
  expect(
    hollowRow([hollowWalk('a#1', 'loadable')], { unlabelled: 'reserved' }),
  ).toMatchObject({ under: '1 of 8 haplotypes', reserved: true })
  expect(
    entries(withPlaceholder, {}, { unlabelled: 'reserved' }).find(
      e => e.key === 'not-shown',
    ),
  ).toMatchObject({ under: '', reserved: true })
})

test('sequence length only carries no count where every placeholder is labelled', () => {
  const all = notShown([1])
  expect(all?.text).toBe(NOT_READ_KEY)
  expect(all).not.toHaveProperty('under')
  expect(notShown([1, 1])?.under).toBe('1 unlabelled, 1 bp')
})

// A host that measures the key before it places labels sizes it once: the
// line for the count is there whether the labels leave any placeholder
// unlabelled or not, and unlabelledText fills it after
test('sequence length only keeps its line for the count, blank, for a host that places labels after it sizes the key', () => {
  const reserved = entries(withPlaceholder, {}, { unlabelled: 'reserved' })
  expect(reserved.find(e => e.key === 'not-shown')?.under).toBe('')
  expect(
    entries(graph, {}, { unlabelled: 'reserved' }).find(
      e => e.key === 'not-shown',
    ),
  ).toBeUndefined()
  expect(unlabelledText(unlabelledOf([5]))).toBe('')
  expect(
    unlabelledText(unlabelledOf(Array.from({ length: 100 }, () => 1))),
  ).toBe('99 unlabelled, each 1 bp')
})

test('the outline is keyed as exons, or as genes where every gene is one exon', () => {
  const v1 = graph.nodes.find(n => n.name === 'v1')!.id
  const pin = (exons: { start: number; end: number }[]) => ({
    gene: { name: 'G', refName: 'chr6', start: 0, end: 9, strand: 1, exons },
    exons: 'M0,0',
    exonsByNode: [{ nodeId: v1, d: 'M0,0', stretches: [] }],
    nodeIds: new Set([v1]),
    at: { x: 0, y: 0 },
    covered: 1,
    anchored: 1,
    body: [],
    onReference: true,
    walks: 1,
  })
  expect(texts(graph, {}, { genePins: [] })).not.toContain('exon')
  expect(
    texts(graph, {}, { genePins: [pin([{ start: 1, end: 3 }])] }),
  ).toContain('exon')
  expect(
    texts(
      graph,
      {},
      { genePins: [pin([{ start: 0, end: 9 }])], genesFrom: 'genes.gff3' },
    ),
  ).toContain('gene, from genes.gff3')
})

describe("the genes' colours", () => {
  const v1 = graph.nodes.find(n => n.name === 'v1')!.id
  const pin = (
    name: string,
    fields: Record<string, string | null>,
    onReference = true,
  ) => ({
    gene: {
      name,
      refName: 'chr6',
      start: 0,
      end: 9,
      strand: 1,
      exons: [{ start: 0, end: 9 }],
      fields,
    },
    exons: 'M0,0',
    exonsByNode: [{ nodeId: v1, d: 'M0,0', stretches: [] }],
    nodeIds: new Set([v1]),
    at: { x: 0, y: 0 },
    covered: 1,
    anchored: 1,
    body: [],
    onReference,
    walks: 1,
  })
  type Color = NonNullable<NonNullable<GraphSpec['genes']>['encoding']>['color']
  const rows = (
    color: Color,
    pins: ReturnType<typeof pin>[],
    nodes: GraphSpec['nodes'] = {
      encoding: { color: { value: '#cccccc' } },
    },
    genesNamed?: GraphKeyOptions['genesNamed'],
  ) =>
    keyOf(
      graph,
      {},
      {
        genePins: pins,
        genesNamed,
        geneColors: geneColors(
          { nodes, genes: { encoding: { color } } },
          false,
        ),
      },
    ).find(section => section.id === 'exon')!.entries
  const scores = ['1', '40', '99'].map(score => pin(`g${score}`, { score }))
  const ramp: Color = {
    field: 'score',
    scale: { type: 'linear', domainMin: 1, domainMax: 99 },
  }

  test('a ramp is a bar with its numbers under what colours the genes', () => {
    const [heading, bar] = rows(ramp, scores, undefined, {
      named: 2,
      of: 3,
      deeper: 1,
    })
    expect(heading).toMatchObject({
      key: 'exon',
      strong: 'gene, by score',
      under: '2 of 3 genes named',
    })
    expect(bar!.text).toBe('1 to 99')
    const { stops } = bar!.swatch as {
      stops: { offset: number; ink: number }[]
    }
    expect(stops.map(stop => stop.offset)).toEqual(
      stops.map((_, i) => i / (stops.length - 1)),
    )
    expect(new Set(stops.map(stop => stop.ink)).size).toBe(stops.length)
  })

  test('a ramp whose domain lists its ends has them under its bar, and the colours between', () => {
    const listed: Color = {
      field: 'score',
      scale: { type: 'linear', domain: [1, 99] },
    }
    expect(rows(listed, scores)).toEqual(rows(ramp, scores))
  })

  test('each class is a mark as its genes are drawn, and the genes no colour is fixed for are gold', () => {
    const color: Color = {
      field: 'group',
      scale: { domain: ['lac', 'off'], range: ['#d62728', '#1f77b4'] },
      legend: { title: 'Operon', invalid: 'no operon' },
    }
    const shown = rows(
      color,
      [
        pin('lacZ', { group: 'lac' }),
        pin('hap', { group: 'off' }, false),
        pin('trp', { group: 'trp' }),
        pin('none', { group: '' }),
        pin('two', { group: null }),
      ],
      { encoding: { color: { field: 'rank' } } },
    )
    expect(shown.map(({ text, strong }) => strong ?? text)).toEqual([
      'Operon',
      'lac',
      'off',
      'other',
      'no operon',
      'several values',
    ])
    const swatchOf = (text: string) =>
      shown.find(row => row.text === text)!.swatch
    expect(swatchOf('lac')).toMatchObject({ fill: cssAbgr('#d62728') })
    expect(swatchOf('off')).toEqual({
      kind: 'outline',
      ink: cssAbgr('#1f77b4'),
    })
    expect(swatchOf('other')).toEqual({ kind: 'outline', ink: EXON_INK })
    expect(swatchOf('several values')).toEqual({
      kind: 'outline',
      ink: EXON_INK,
    })
  })

  test('more classes than a key lists are one row of a few of their inks', () => {
    const many = Array.from({ length: 9 }, (_, i) => `v${i}`)
    const [row, ...rest] = rows(
      {
        field: 'group',
        scale: { domain: many, range: many.map((_, i) => `#0000${i}0`) },
      },
      many.map(group => pin(group, { group })),
    )
    expect(rest).toEqual([])
    expect(row).toMatchObject({ key: 'exon', text: 'gene, by group' })
    expect(row!.swatch).toMatchObject({ kind: 'scale' })
    expect((row!.swatch as { stops: unknown[] }).stops).not.toEqual([])
  })
})

test("legend.invalid names a node colour's row for what has no value", () => {
  const unwalked = { ...graph, paths: undefined }
  const shown = (legend?: { invalid: string }) =>
    texts(unwalked, {
      spec: { nodes: { encoding: { color: { field: 'sample', legend } } } },
    })
  expect(shown()).toContain('no sole sample')
  expect(shown({ invalid: 'not in K12' })).toContain('not in K12')
  expect(shown({ invalid: 'not in K12' })).not.toContain('no sole sample')
})

// Names thinned to the room the pane has: the key says how many genes are
// named, and that zooming in names the rest
test('the gene outline says how many of the genes shown are named where some are not, and keeps the line for a host that places labels after it sizes the key', () => {
  const v1 = graph.nodes.find(n => n.name === 'v1')!.id
  const pin = {
    gene: {
      name: 'G',
      refName: 'chr6',
      start: 0,
      end: 9,
      strand: 1,
      exons: [{ start: 1, end: 3 }],
    },
    exons: 'M0,0',
    exonsByNode: [{ nodeId: v1, d: 'M0,0', stretches: [] }],
    nodeIds: new Set([v1]),
    at: { x: 0, y: 0 },
    covered: 1,
    anchored: 1,
    body: [],
    onReference: true,
    walks: 1,
  }
  const exon = (genesNamed?: GraphKeyOptions['genesNamed']) =>
    entries(graph, {}, { genePins: [pin], genesNamed }).find(
      e => e.key === 'exon',
    )
  expect(exon({ named: 12, of: 40, deeper: 3 })?.under).toBe(
    '12 of 40 genes named',
  )
  expect(exon({ named: 40, of: 40, deeper: 0 })).not.toHaveProperty('under')
  expect(exon('reserved')).toMatchObject({ under: '', reserved: true })
  expect(genesNamedText({ named: 1200, of: 3400, deeper: 2200 })).toBe(
    '1,200 of 3,400 genes named',
  )
  expect(genesNamedText({ named: 8, of: 16, deeper: 0 }, 'print')).toBe(
    '8 of 16 genes named',
  )
})

// fly's Strn-Mlck threads named 2 of 3 genes in an uncrowded pane and said to
// zoom in, where a name no spot by its pin took would show at no zoom
test('the key advises zooming in only for genes a deeper zoom names, and print counts every gene left unnamed', () => {
  expect(genesNamedText({ named: 2, of: 3, deeper: 0 })).toBe('')
  expect(genesNamedText({ named: 2, of: 3, deeper: 0 }, 'print')).toBe(
    '2 of 3 genes named',
  )
  expect(genesNamedText({ named: 2, of: 3, deeper: 1 })).toBe(
    '2 of 3 genes named',
  )
})

// the box round a node's middle, in layout units
function middleOf(layout: LayoutResult, id: string) {
  const line = layout.nodePositions[id]!
  const { x, y } = polylinePointAt(line, 0.5)
  return { minX: x - 0.01, minY: y - 0.01, maxX: x + 0.01, maxY: y + 0.01 }
}

// rand-chr8-3, rand-chr17-3, rand-chr3-3 and Y-rand-2 in the linear view cut
// past their windows, and the key listed an exon whose only outlines lay on
// the cut beyond the pane
test('an exon is keyed only where its outline meets the view the pane shows', () => {
  const { layout, batch } = drawn(graph)
  const id = graph.nodes.find(n => n.name === 'v1')!.id
  const line = layout.nodePositions[id]!
  const pin = {
    gene: {
      name: 'G',
      refName: 'chr6',
      start: 0,
      end: 9,
      strand: 1,
      exons: [{ start: 1, end: 3 }],
    },
    exons: 'M0,0',
    exonsByNode: [{ nodeId: id, d: 'M0,0', stretches: [line] }],
    nodeIds: new Set([id]),
    at: line[0]!,
    covered: 1,
    anchored: 1,
    body: [],
    onReference: true,
    walks: 1,
  }
  const keyed = (view?: Bounds) =>
    graphKey(graph, layout, {
      spec: sceneSpec(graph),
      marks: drawnMarks([batch], view),
      genePins: [pin],
    })
      .flatMap(section => section.entries)
      .map(entry => entry.text)
  const other = graph.nodes.find(n => n.name === 'v3')!.id
  expect(keyed()).toContain('exon')
  expect(keyed(middleOf(layout, id))).toContain('exon')
  expect(keyed(middleOf(layout, other))).not.toContain('exon')
})

// An outline too short on screen to draw as more than a ring is not drawn
// (exonStretches at a scale), so the key does not name it either
test('an exon is keyed only where the outlines drawn hold it', () => {
  const { layout, batch, fit } = drawn(graph)
  const id = graph.nodes.find(n => n.name === 'v1')!.id
  const line = layout.nodePositions[id]!
  const exonPin = {
    gene: {
      name: 'G',
      refName: 'chr6',
      start: 0,
      end: 9,
      strand: 1,
      exons: [{ start: 1, end: 3 }],
    },
    exons: 'M0,0',
    exonsByNode: [{ nodeId: id, d: 'M0,0', stretches: [line] }],
    nodeIds: new Set([id]),
    at: line[0]!,
    covered: 1,
    anchored: 1,
    body: [],
    onReference: true,
    walks: 1,
  }
  const keyed = (scale: number, folded?: ReadonlySet<string>) =>
    graphKey(graph, layout, {
      spec: sceneSpec(graph),
      marks: drawnMarks([batch]),
      genePins: [exonPin],
      exons: exonStretches([exonPin], () => 0, undefined, undefined, folded, {
        scaleX: scale,
        scaleY: scale,
      }),
    })
      .flatMap(section => section.entries)
      .map(entry => entry.text)
  expect(keyed(fit.scale)).toContain('exon')
  // too short on screen, it is still outlined, as a capsule
  expect(keyed(0.01)).toContain('exon')
  expect(keyed(fit.scale, new Set([id]))).not.toContain('exon')
})

test("the view a key keys is the pane under the reference strip, the key's column included", () => {
  expect(
    keyedView(
      { translateX: -100, translateY: 20 },
      { scaleX: 2, scaleY: 2 },
      {
        paneWidth: 1000,
        canvasHeight: 300,
        referenceStripZonePx: 40,
      },
    ),
  ).toEqual({ minX: 50, maxX: 550, minY: 10, maxY: 140 })
})

// L6-amy's pane, panned, drew a skip's dashes and a thick reference node in
// the strip under the key, and the key listed neither
test('a mark drawn under the key is keyed', () => {
  const { layout, batch, fit, pixelRows } = drawn(SKIPPED)
  const skip = batch.edgeCurves.find(e => e.skip && e.walk === undefined)!
  const xs = skip.curves.flatMap(c => [c.x0, c.cx0, c.cx1, c.x1])
  const left = xs.reduce((a, b) => Math.min(a, b))
  const right = xs.reduce((a, b) => Math.max(a, b))
  const frame = {
    paneWidth: 1200,
    canvasHeight: 300,
    legendSize: { width: 488, height: 100 },
  }
  const column = keyColumnBox(frame)
  const translateX = column.x0 + 10 - left * fit.scale
  expect(right * fit.scale + translateX).toBeLessThan(column.x1)
  const view = keyedView(
    { translateX, translateY: fit.translateY },
    axisScaleOf(fit.scale, pixelRows),
    frame,
  )
  const skips = graphKey(SKIPPED, layout, {
    spec: sceneSpec(SKIPPED),
    marks: drawnMarks([batch], view),
  })
    .filter(section => section.id === 'skips')
    .flatMap(section => section.entries.map(entry => entry.text))
  expect(skips).toEqual(['skips part of GRCh38 chr6'])
})

// GRCh38 and ref2 take v1>v2>v3 and del skips v2, so the links alt leaves
// unlit carry 2 walks and 1
const UNEVEN = load(
  `${GFA}\nL\tv1\t+\tv3\t+\t0M\nW\tdel\t1\tchr6\t0\t7\t>v1>v3\nW\tref2\t1\tchr6\t0\t9\t>v1>v2>v3`,
  'GRCh38',
)

// Y-rand-10's pane showed the reference's nodes, walked by GRCh38 alone,
// drawn as one walk is; the six haplotypes' walks stepped only four nodes
// at the cut's left end, off the pane, and the key said "7 walks | 1 walk"
test('the node thickness keyed runs from the thinnest to the thickest the view shows', () => {
  const { layout, batch } = drawn(graph)
  const idOf = (name: string) => graph.nodes.find(n => n.name === name)!.id
  const thicknesses = (view?: Bounds) =>
    graphKey(graph, layout, {
      spec: sceneSpec(graph),
      marks: drawnMarks([batch], view),
    })
      .find(section => section.id === 'node-width')
      ?.entries.map(entry => entry.text)
  expect(thicknesses()).toEqual(['depth 1 to 2'])
  expect(thicknesses(middleOf(layout, idOf('a1')))).toEqual(['depth 1'])
  expect(thicknesses(middleOf(layout, idOf('v1')))).toEqual(['depth 2'])
})

// A2-del571 zoomed to x43 drew one thick node across the pane, from a batch
// built for the view and the panes round it, and the key had no thickness
test("the nodes vary in thickness by the whole drawing, not by a viewport's cull", () => {
  const idOf = (name: string) => graph.nodes.find(n => n.name === name)!.id
  const { layout } = drawn(graph)
  const view = middleOf(layout, idOf('v1'))
  const { batch } = drawn(graph, { bounds: view })
  expect([...batch.nodeStrokeRuns.keys()]).toEqual([idOf('v1')])
  expect(
    graphKey(graph, layout, {
      spec: sceneSpec(graph),
      marks: drawnMarks([batch], view),
    })
      .find(section => section.id === 'node-width')
      ?.entries.map(entry => entry.text),
  ).toEqual(['depth 2'])
})

test("the thickness keys give the scale's two ends, links only where they widen by walks", () => {
  const thick = keyOf(graph).find(s => s.id === 'node-width')!
  expect(thick.group).toBe('Node thickness')
  expect(thick.entries.map(e => e.text)).toEqual(['depth 1 to 2'])
  const ids = (g: Graph) => keyOf(g).map(section => section.id)
  expect(
    keyOf(graph, {
      spec: { nodes: { encoding: { strokeWidth: { value: 6 } } } },
    }).map(section => section.id),
  ).not.toContain('node-width')
  expect(ids(withNodes(graph, () => ({ depth: 1 })))).not.toContain(
    'node-width',
  )
  expect(ids(graph)).not.toContain('link-width')
  expect(
    keyOf(UNEVEN, { spec: LINKS_BY_WALKS })
      .find(s => s.id === 'link-width')!
      .entries.map(e => e.text),
  ).toEqual(['1 to 2 walks'])
})

test('under a lift the node and link thickness swatches are in the ink of the unlit nodes and links, unfaded whatever their fade', () => {
  for (const liftFade of [FADED_ALPHA, 0.6]) {
    const spec: GraphSpec = {
      ...LINKS_BY_WALKS,
      nodes: {
        encoding: {
          opacity: { field: 'lifted', scale: { range: [liftFade, 1] } },
        },
      },
      walks: [{ name: ALT }],
    }
    const lift = walkLift(UNEVEN, sceneSpec(UNEVEN, { spec }))
    const scene: Scene = { lift, spec }
    const { layout, batch } = drawn(UNEVEN, scene)
    const key = graphKey(UNEVEN, layout, {
      lift,
      spec: sceneSpec(UNEVEN, scene),
      marks: drawnMarks([batch]),
    })
    const drawnInks = new Set(
      [...batch.nodeStrokes, ...batch.edgeCurves]
        .filter(stroke => stroke.faded)
        .map(stroke => stroke.color),
    )
    const thicknesses = key
      .filter(s => s.id === 'node-width' || s.id === 'link-width')
      .flatMap(s => s.entries)
    expect(thicknesses.map(e => e.text)).toEqual([
      'depth 1 to 4',
      '1 to 2 walks',
    ])
    expect(drawnInks.size).toBe(1)
    expect(
      thicknesses.map(e => e.swatch?.kind === 'wedge' && e.swatch.ink),
    ).toEqual(thicknesses.map(() => [...drawnInks][0]))
  }
})

const widthRows = (g: Graph, s: Scene, o: Partial<GraphKeyOptions> = {}) =>
  keyOf(g, s, o)
    .filter(
      section => section.id === 'node-width' || section.id === 'link-width',
    )
    .flatMap(section => section.entries)

type NodeWidth = NonNullable<
  NonNullable<NonNullable<GraphSpec['nodes']>['encoding']>['strokeWidth']
>
const byWidth = (strokeWidth: NodeWidth): Scene => ({
  spec: { nodes: { encoding: { strokeWidth } } },
})
const pxOf = ({ swatch }: GraphKeyEntry) =>
  swatch?.kind === 'wedge'
    ? [swatch.fromPx, swatch.toPx]
    : swatch?.kind === 'width'
      ? [swatch.px]
      : []

test.each<[string, NodeWidth, string[]]>([
  ['length', { field: 'length' }, ['length 2 bp to 6 bp']],
  ['haplotypes', { field: 'haplotypes' }, ['haplotypes 1 to 2']],
  [
    'depth on a log scale',
    { field: 'depth', scale: { type: 'log' } },
    ['depth 1 to 2'],
  ],
  [
    'length in two classes',
    {
      field: 'length',
      scale: { type: 'threshold', domain: [3], range: [2, 9] },
    },
    ['length under 3 bp', 'length 3 bp or more'],
  ],
  [
    'length up to a stated end',
    { field: 'length', scale: { domainMin: 0, domainMax: 4, range: [1, 9] } },
    ['length 2 bp to 4 bp or more'],
  ],
])(
  'nodes as thick as their %s are keyed at the thinnest and thickest drawn',
  (_, channel, words) => {
    const scene = byWidth(channel)
    const rows = widthRows(graph, scene)
    expect(rows.map(e => e.text)).toEqual(words)
    const px = drawn(graph, scene).batch.nodeStrokes.map(n => 2 * n.thickness)
    const keyed = rows.flatMap(pxOf)
    expect(minOf(keyed)).toBeCloseTo(minOf(px))
    expect(maxOf(keyed)).toBeCloseTo(maxOf(px))
  },
)

test('nodes with no frequency have a bar of their own beside the wedge', () => {
  const bare = { ...graph, paths: undefined }
  const tagged = withFrequencies(bare, { v2: 0.25 })
  const scene = byWidth({ field: 'frequency' })
  const rows = widthRows(tagged, scene)
  expect(rows.map(e => e.text)).toEqual(['AF 10% to 100%', 'no frequency'])
  const { batch } = drawn(tagged, scene)
  const v1 = tagged.nodes.find(n => n.name === 'v1')!.id
  const { start } = batch.nodeStrokeRuns.get(v1)!
  expect(pxOf(rows[1]!)).toEqual([2 * batch.nodeStrokes[start]!.thickness])
})

test('links as thick as the haplotypes that take them are keyed', () => {
  const rows = widthRows(UNEVEN, {
    spec: {
      nodes: { encoding: { strokeWidth: { value: 6 } } },
      links: { encoding: { strokeWidth: { field: 'haplotypes' } } },
    },
  })
  expect(rows.map(e => [e.key, e.text])).toEqual([
    ['link-width', 'haplotypes 1 to 2'],
  ])
})

test('a compact key keys the nodes in one thickness entry, in the ink of the unlit nodes unfaded, where they vary in width, and none where they do not', () => {
  const s: Scene = { lift: lifting(graph, [ALT]), spec: LINKS_BY_WALKS }
  const faded = drawn(graph, s).batch.nodeStrokes.find(n => n.faded)!
  const full = widthRows(graph, s)
  expect(full.map(e => e.text)).toEqual(['depth 1 to 2'])
  expect(full[0]!.swatch).toMatchObject({
    kind: 'wedge',
    ink: faded.color,
  })
  expect(widthRows(graph, s, { compact: true })).toEqual([
    { key: 'width', text: 'depth 1 to 2', swatch: full[0]!.swatch },
  ])
  const even = withNodes(graph, () => ({ depth: 1 }))
  expect(
    widthRows(even, { ...s, lift: lifting(even, [ALT]) }, { compact: true }),
  ).toEqual([])
})

test('a compact key keys the links in one thickness entry where the unlit links vary in width', () => {
  const even: Scene = { lift: lifting(graph, [ALT]), spec: LINKS_BY_WALKS }
  const uneven: Scene = { lift: lifting(UNEVEN, [ALT]), spec: LINKS_BY_WALKS }
  const { batch } = drawn(UNEVEN, uneven)
  expect(drawnMarks([drawn(graph, even).batch]).linkWidthsVary).toBe(false)
  expect(drawnMarks([batch]).linkWidthsVary).toBe(true)
  const links = (g: Graph, s: Scene) =>
    widthRows(g, s, { compact: true }).filter(e => e.key.startsWith('link-'))
  expect(links(graph, even)).toEqual([])
  expect(links(UNEVEN, uneven)).toMatchObject([
    {
      key: 'link-width',
      text: 'links 1 to 2 walks',
      swatch: {
        kind: 'wedge',
        ink: batch.edgeCurves.find(e => e.faded)!.color,
      },
    },
  ])
})

test('a compact key opens its second line on the shares, then the skips', () => {
  const lines = keyOf(
    SKIPPED,
    { lift: lifting(SKIPPED, [REF]) },
    { nodeSharesOf: 3, compact: true },
  ).map(section => [section.id, !!section.newLine])
  expect(lines.slice(0, 3)).toEqual([
    ['walks', false],
    ['shares', true],
    ['skips', false],
  ])
  expect(lines.filter(([, newLine]) => newLine)).toHaveLength(1)
})

// Graphs and options between them drawing every mark the key names
function markedScenes() {
  const v1 = graph.nodes.find(n => n.name === 'v1')!.id
  const pin = {
    gene: {
      name: 'G',
      refName: 'chr6',
      start: 0,
      end: 9,
      strand: 1,
      exons: [{ start: 1, end: 3 }],
    },
    exons: 'M0,0',
    exonsByNode: [{ nodeId: v1, d: 'M0,0', stretches: [] }],
    nodeIds: new Set([v1]),
    at: { x: 0, y: 0 },
    covered: 1,
    anchored: 1,
    body: [],
    onReference: true,
    walks: 1,
  }
  const held = withNodes(load(NINE, 'GRCh38'), name =>
    name === 'a1' ? { placeholder: true } : {},
  )
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const scenes: [Graph, Scene, Partial<GraphKeyOptions>][] = [
    [withPlaceholder, {}, {}],
    [
      graph,
      {},
      {
        genePins: [pin],
        halos: [
          {
            whole: false,
            nodeIds: graph.nodes.flatMap(n => (n.name === 'a1' ? n.id : [])),
          },
        ],
        haplotypes: ['nobody#1'],
      },
    ],
    [graph, { layout: { ...layout, compressed: true } }, {}],
    [SKIPPED, { lift: lifting(SKIPPED, [REF]), width: 120 }, {}],
    [held, { spec: BY_WALKS }, {}],
  ]
  return scenes
}

test('a compact key keeps every entry the full key has but the thickness scales, where its mark is drawn', () => {
  const scenes = markedScenes()
  const scale = (key: string) => /^(link-)?width/.test(key)
  for (const [g, s, o] of scenes) {
    const full = keys(g, s, o).filter(key => !scale(key))
    expect(full.length).toBeGreaterThan(0)
    expect(
      keys(g, s, { ...o, compact: true })
        .filter(key => !scale(key))
        .toSorted(),
    ).toEqual(full.toSorted())
  }
})

test("no key, full or compact, has a line for the drawing going on past the pane's edges or past what is drawn", () => {
  for (const [g, s, o] of markedScenes()) {
    for (const compact of [false, true]) {
      const lines = keyOf(g, s, { ...o, compact }).flatMap(
        section => section.entries,
      )
      expect(lines.map(e => e.key)).not.toContain('runs-past')
      expect(lines.map(e => e.text)).not.toContainEqual(
        expect.stringMatching(/pane|above or below|runs on past/),
      )
    }
  }
})

// Eight walks through v2 and one through a1, as at a 1-walk allele
const NINE = [
  GFA.replace('W\talt\t1\tchr6\t0\t13\t>v1>a1>v3', ''),
  ...Array.from({ length: 7 }, (_, i) => `W\th${i}\t1\tchr6\t0\t9\t>v1>v2>v3`),
  'W\talt\t1\tchr6\t0\t13\t>v1>a1>v3',
].join('\n')

const thicknessKey = (
  g: Graph,
  links: GraphSpec = LINKS_BY_WALKS,
  contigThickness = 6,
) =>
  keyOf(g, {
    spec: {
      ...links,
      nodes: {
        encoding: {
          strokeWidth: {
            field: 'depth',
            scale: {
              type: 'linear',
              ...(contigThickness === 6 ? {} : { range: [1, contigThickness] }),
            },
          },
        },
      },
    },
  }).find(s => s.id === 'node-width')

const hundredth = (px: number) => Math.round(px * 100) / 100

const scaleOf = (section?: GraphKeySection) =>
  section?.entries.map(e =>
    e.swatch?.kind === 'wedge'
      ? [e.text, hundredth(e.swatch.fromPx), hundredth(e.swatch.toPx)]
      : [e.text, NaN, NaN],
  )

test('nodes and links by walks key one thickness wedge, from one walk to the most passes at contigThickness', () => {
  const nine = load(NINE, 'GRCh38')
  const thick = thicknessKey(nine)
  expect(thick?.group).toBe('Thickness')
  expect(scaleOf(thick)).toEqual([['1 to 9 walks', 1, 6]])
  expect(keyOf(nine, { spec: BY_WALKS }).map(s => s.id)).not.toContain(
    'link-width',
  )
  expect(thicknessKey(nine, {})?.group).toBe('Node thickness')
})

test('a descending legend on a node width by walks keys the thick end first, in text and in the wedge', () => {
  const spec: GraphSpec = {
    nodes: {
      encoding: {
        strokeWidth: {
          field: 'depth',
          scale: { type: 'linear' },
          legend: { descending: true },
        },
      },
    },
  }
  const [entry] = keyOf(load(NINE, 'GRCh38'), { spec }).find(
    s => s.id === 'node-width',
  )!.entries
  expect(entry?.text).toBe('9 walks to 1')
  expect(
    entry?.swatch?.kind === 'wedge' && entry.swatch.fromPx > entry.swatch.toPx,
  ).toBe(true)
})

test('a walks thickness scale is keyed only where the drawn nodes vary in thickness', () => {
  const even = load(
    [
      'S\tv1\tAAAA',
      'S\tv2\tCC',
      'L\tv1\t+\tv2\t+\t0M',
      'W\tGRCh38\t0\tchr6\t0\t6\t>v1>v2',
      'W\talt\t1\tchr6\t0\t6\t>v1>v2',
    ].join('\n'),
    'GRCh38',
  )
  const widths = (g: Graph) =>
    entries(g, { spec: NODES_BY_WALKS }).filter(
      e => e.swatch?.kind === 'wedge' || e.swatch?.kind === 'width',
    )
  expect(widths(even)).toEqual([])
  expect(widths(graph).length).toBeGreaterThan(0)
})

test('the walks wedge starts at the 1 px floor and ends at the thickest, whatever contigThickness is', () => {
  expect(scaleOf(thicknessKey(load(NINE, 'GRCh38'), {}, 3))).toEqual([
    ['1 to 9 walks', 1, 3],
  ])
})

// one walk of four passing x twice drew x at 3 px under "4 walks / 2 walks /
// 1 walk", so x read as two walks
test('a walk stepping a node twice keys passes, not walks', () => {
  const twice = loadGraph(
    [
      'S\tr1\tAAAA',
      'S\tr2\tAAAA',
      'S\tx\tAAAA',
      'L\tr1\t+\tr2\t+\t0M',
      'L\tr1\t+\tx\t+\t0M',
      'L\tx\t+\tx\t+\t0M',
      'L\tx\t+\tr2\t+\t0M',
      'W\tGRCh38\t0\tchr1\t0\t8\t>r1>r2',
      'W\ta\t1\tc\t0\t8\t>r1>r2',
      'W\tb\t1\tc\t0\t8\t>r1>r2',
      'W\tdup\t1\tc\t0\t16\t>r1>x>x>r2',
    ].join('\n'),
    'twice',
  )
  expect(scaleOf(thicknessKey(twice))).toEqual([['1 to 4 walk passes', 1.5, 6]])
})

test('walks with nodes not loaded draw no thickness, and the key keys none', () => {
  const held = withNodes(load(NINE, 'GRCh38'), name =>
    name === 'a1' ? { placeholder: true } : {},
  )
  expect(thicknessKey(held)).toBeUndefined()
})

// frequency counts the haplotypes that pass, so a node every haplotype passes
// drew narrower beside a placeholder and keyed "50% of haplotypes"
test('by frequency with nodes not loaded and no AF tag draws no thickness, as depth does', () => {
  const held = withNodes(load(NINE, 'GRCh38'), name =>
    name === 'a1' ? { placeholder: true } : {},
  )
  const byFrequency: GraphSpec = {
    nodes: { encoding: { strokeWidth: { field: 'frequency' } } },
  }
  expect(
    keyOf(held, { spec: byFrequency }).find(s => s.id === 'node-width'),
  ).toBeUndefined()
  const tagged = withFrequencies(held, { v2: 0.875 })
  expect(
    keyOf(tagged, { spec: byFrequency }).find(s => s.id === 'node-width'),
  ).toBeDefined()
})

test('a node no walk steps has no pass and draws as a hairline by walks, and the walks wedge starts at 1 walk, not 0', () => {
  const stray = load(`${GFA}\nS\tu1\tAAA\nL\tv3\t+\tu1\t+\t0M`, 'GRCh38')
  const u1 = stray.nodes.find(n => n.name === 'u1')!
  expect(u1.depth).toBe(0)
  const rebuilt = buildGeometry({
    ...layoutGeometryInputs(
      layoutModeByValue('ordered').run(stray, undefined)!,
      deletionDrawing(stray, deletionEdges(stray), true),
    ),
    graph: stray,
    nodeById: new Map(stray.nodes.map(n => [n.id, n])),
    spec: sceneSpec(stray, { spec: BY_WALKS }),
    axis: axisScaleOf(1, false),
  })
  const run = rebuilt.nodeStrokeRuns.get(u1.id)!
  expect(2 * rebuilt.nodeStrokes[run.start]!.thickness).toBe(0.5)
  expect(scaleOf(thicknessKey(stray))?.map(([text]) => text)).toEqual([
    '1 to 2 walks',
  ])
})

// A cut can list a link no walk drawn takes, such as another haplotype's skip
// from v1 to v3, or a circle's closing link, which draws at the floor of the
// walk thickness scale
test('a link no drawn walk takes keys no end of its own: the links keyed are one walk wide, as a plain width', () => {
  const skipped = load(`${GFA}\nL\tv1\t+\tv3\t+\t0M`, 'GRCh38')
  const rows = keyOf(skipped, { spec: LINKS_BY_WALKS }).find(
    s => s.id === 'link-width',
  )!.entries
  expect(rows.map(e => [e.text, e.swatch?.kind])).toEqual([['1 walk', 'width']])
})

// The walk takes a+ to b+ and b+ to c+, and the inversion links between the
// same nodes took its walks as their own: drawn as thick as the links beside
// them
const INVERSIONS = `S\ta\tACGT
S\tb\tGG
S\tc\tTTT
L\ta\t+\tb\t+\t0M
L\ta\t+\tb\t-\t0M
L\tb\t+\tc\t+\t0M
L\tb\t-\tc\t+\t0M
W\tref\t0\tchr1\t0\t9\t>a>b>c`

test('an inversion link no walk takes keys the one walk the link the walk takes is drawn at, as a plain width, with no "0 walks"', () => {
  const inversions = load(INVERSIONS, 'ref')
  expect(
    keyOf(inversions, { spec: LINKS_BY_WALKS })
      .find(s => s.id === 'link-width')!
      .entries.map(e => [e.text, e.swatch?.kind]),
  ).toEqual([['1 walk', 'width']])
})

// A circle's P line stops short of its closing link, c+ to a+, which counts
// no pass, as the toxoplasma mitochondrial circles' do
const CIRCLE = `S\ta\tACGT
S\tb\tGG
S\tc\tTTT
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tc\t+\ta\t+\t0M
L\ta\t+\tc\t+\t0M
P\tone\ta+,b+,c+\t*
P\ttwo\ta+,c+\t*`

test("a lifted circle's thickness wedge starts at 1 walk, with no end for its closing link's 0 passes", () => {
  const circle = load(CIRCLE, 'one')
  const key = keyOf(circle, {
    spec: BY_WALKS,
    lift: lifting(circle, ['one']),
  })
  expect(
    key.find(s => s.id === 'node-width')?.entries.map(e => e.text),
  ).toEqual(['1 to 2 walks'])
  expect(
    key.flatMap(s => s.entries).filter(e => e.text.startsWith('0 ')),
  ).toEqual([])
})

test('an inversion link no walk takes draws at the floor, under the link the walk takes', () => {
  const inversions = load(INVERSIONS, 'ref')
  const { batch } = drawn(inversions, { spec: LINKS_BY_WALKS })
  const thickness = (edge: number) =>
    batch.edgeCurves[batch.edgeCurveRuns.get(edge)!.start]!.thickness
  expect([0, 1, 2, 3].map(thickness)).toEqual([3, 0.25, 3, 0.25])
})

test("an inversion link no walk takes draws as a plain link, not in the walk's ribbon colour", () => {
  const inversions = load(INVERSIONS, 'ref')
  const { batch } = drawn(inversions, { spec: { paths: { show: true } } })
  const colors = [0, 1, 2, 3].map(
    e => batch.edgeCurves[batch.edgeCurveRuns.get(e)!.start]!.color,
  )
  expect(colors[0]).not.toBe(EDGE_DEFAULT_COLOR)
  expect(colors).toEqual([
    colors[0],
    EDGE_DEFAULT_COLOR,
    colors[0],
    EDGE_DEFAULT_COLOR,
  ])
})

// Path colours on with links by walks drew every walked link as ribbons of
// one width, under a key of the widths the links would have had
test('link thickness is not keyed where a ribbon per walk draws the links', () => {
  const shared = load(`${GFA}\nW\tb\t1\tchr6\t0\t9\t>v1>v2>v3`, 'GRCh38')
  const linkWidths = (drawPaths: boolean) =>
    keyOf(shared, {
      spec: { ...LINKS_BY_WALKS, paths: { show: drawPaths } },
    })
      .find(s => s.id === 'link-width')
      ?.entries.map(e => e.text)
  expect(linkWidths(false)).toEqual(['1 to 2 walks'])
  expect(linkWidths(true)).toBeUndefined()
})

// A walk cut in two pieces that both step v1 passes it twice, and the key
// counted its records as walks: "3 walks" of two
test('a node more records than walks step is keyed by its walk passes', () => {
  const pieces = load(
    GFA.replace(
      'W\talt\t1\tchr6\t0\t13\t>v1>a1>v3',
      'W\talt\t1\tchr6\t0\t4\t>v1\nW\talt\t1\tchr6\t100\t113\t>v1>a1>v3',
    ),
    'GRCh38',
  )
  expect(pieces.paths).toHaveLength(3)
  expect(thicknessKey(pieces)?.entries.map(e => e.text)).toEqual([
    '1 to 3 walk passes',
  ])
})

// Three segments tagged DP:f:37.5, 12.2 and 40 under one P line keyed
// "40 walk passes"
test('depths are keyed as depths, stated or counted from walks', () => {
  const segments = (tag: (depth: number) => string) => [
    `S\ta\tAAAA${tag(37.5)}`,
    `S\tb\tCC${tag(12.2)}`,
    `S\tc\tGGG${tag(40)}`,
    'L\ta\t+\tb\t+\t0M',
    'L\tb\t+\tc\t+\t0M',
    'L\ta\t+\tc\t+\t0M',
  ]
  const stated = [
    ...segments(depth => `\tDP:f:${depth}`),
    'P\tGRCh38#0#chr6\ta+,b+,c+\t*',
  ].join('\n')
  const walked = [
    ...segments(() => ''),
    'W\tGRCh38\t0\tchr6\t0\t9\t>a>b>c',
    'W\talt\t1\tchr6\t0\t7\t>a>c',
  ].join('\n')
  const thicknesses = (g: Graph) =>
    keyOf(g)
      .find(s => s.id === 'node-width')
      ?.entries.map(e => e.text)
  expect(thicknesses(loadGraph(stated, 'stated'))).toEqual(['depth 12 to 40'])
  expect(loadGraph(walked, 'walked').depthStated).toBeUndefined()
  expect(thicknesses(loadGraph(walked, 'walked'))).toEqual(['depth 1 to 2'])
  expect(thicknesses(load(walked, 'GRCh38'))).toEqual(['depth 1 to 2'])
})

// R100k-02: none of the eight haplotypes asked for has a step in the window,
// five leaving GRCh38 across it, and the drawing was the plain reference that
// all eight matching GRCh38 would draw
test('the haplotypes asked for that the cut holds no step of are counted under the walks, by whether they leave the reference here', () => {
  const departure = (name: string) => ({
    name,
    hapStart: 0,
    ownBp: 1000,
    missingBp: 0,
    leavePos: 0,
    leaveReversed: false,
    leavePasses: 1,
    rejoinPos: 20_000,
    rejoinReversed: false,
    rejoinPasses: 1,
    fromSteps: false,
  })
  const away: Graph = {
    ...graph,
    departures: departureTable([
      departure('far#1#chr6'),
      departure('wide#2#chr6'),
    ]),
  }
  const note = (asked: string[]) =>
    entries(away, {}, { haplotypes: asked }).find(e => e.key === 'absent')
  expect(note(['alt#1'])).toBeUndefined()
  expect(note(['alt', 'far#1', 'wide#2', 'none#1'])).toMatchObject({
    text: 'of 4 haplotypes or samples, 2 have no step on GRCh38 chr6 here and 1 has no walk here',
  })
  expect(note(['far', 'none'])?.text).toBe(
    'of 2 samples, 1 has no step on GRCh38 chr6 here and 1 has no walk here',
  )
  expect(note(['alt#1', 'far#1'])?.text).toBe(
    '1 of 2 haplotypes has no step on GRCh38 chr6 here',
  )
  expect(note(['none#1', 'none#2'])?.text).toBe(
    '2 of 2 haplotypes have no walk here',
  )
  expect(note(['far#1'])?.swatch).toBeUndefined()
  expect(
    keyOf(away, {}, { haplotypes: ['far#1'] }).find(s =>
      s.entries.some(e => e.key === 'absent'),
    )?.group,
  ).toBe('Walks')
  expect(absentHaplotypesText(away, ['far#2'], 'GRCh38 chr1')).toBe(
    '1 of 1 haplotype has no walk here',
  )
})

// chr17:44-47 Mb on the HPRC demo: the track's 8 default haplotypes of the
// walk file's 463 drew "1 to 9 haplotypes" with nothing saying those 8 were
// all that was read, and the 9 counts GRCh38 beside them
test('a cut of some haplotypes says how many were chosen, of the haplotypes the file lists, and names the reference where its walk is drawn among them, under the walks', () => {
  const chosen = (o: Partial<GraphKeyOptions>) =>
    entries(graph, {}, o).find(e => e.key === 'chosen')
  const eight = ['HG00097#1', 'HG00099#1', 'HG00128#1', 'HG00133#1'].concat([
    'HG01109#1',
    'HG01123#1',
    'HG01960#1',
    'HG02055#1',
  ])
  expect(chosen({})).toBeUndefined()
  expect(chosen({ haplotypes: [], fileHaplotypes: 463 })).toBeUndefined()
  for (const inFile of [462, 463]) {
    expect(chosen({ haplotypes: eight, fileHaplotypes: inFile })?.text).toBe(
      `GRCh38 and 8 chosen haplotypes of ${inFile} in the file`,
    )
  }
  expect(chosen({ haplotypes: eight })?.text).toBe(
    'GRCh38 and 8 chosen haplotypes',
  )
  // without the reference's walk, or with it among those asked for, the line
  // counts the chosen alone
  const unwalked = {
    ...graph,
    paths: graph.paths?.filter(p => !p.name.startsWith('GRCh38')),
  }
  expect(
    entries(unwalked, {}, { haplotypes: eight, fileHaplotypes: 463 }).find(
      e => e.key === 'chosen',
    )?.text,
  ).toBe('8 chosen haplotypes of 463 in the file')
  expect(
    chosen({ haplotypes: ['GRCh38', ...eight], fileHaplotypes: 463 })?.text,
  ).toBe('9 chosen haplotypes or samples of 463 haplotypes in the file')
  expect(chosenHaplotypesText(['HG00097#1'], 1234)).toBe(
    '1 chosen haplotype of 1,234 in the file',
  )
  expect(chosenHaplotypesText(['HG00097', 'HG00099'], 463)).toBe(
    '2 chosen samples of 463 haplotypes in the file',
  )
  expect(chosenHaplotypesText(['HG00097', 'HG00099#1'])).toBe(
    '2 chosen haplotypes or samples',
  )
  expect(chosen({ haplotypes: eight })?.swatch).toBeUndefined()
  expect(
    keyOf(graph, {}, { haplotypes: eight }).find(s =>
      s.entries.some(e => e.key === 'chosen'),
    )?.group,
  ).toBe('Walks')
})

const FOLD_TOY_SEGMENTS = [
  'S\ta\t*\tLN:i:1000',
  'S\ts\t*\tLN:i:1',
  'S\tt\t*\tLN:i:1',
  'S\tb\t*\tLN:i:2000',
  'S\tc\t*\tLN:i:1000',
  'L\ta\t+\ts\t+\t0M',
  'L\ta\t+\tt\t+\t0M',
  'L\ts\t+\tb\t+\t0M',
  'L\tt\t+\tb\t+\t0M',
  'L\tb\t+\tc\t+\t0M',
  'L\ts\t+\tc\t+\t0M',
  'L\tt\t+\tc\t+\t0M',
]
const foldToy = loadGraph(
  [
    ...FOLD_TOY_SEGMENTS,
    'W\tref\t0\tchr\t0\t4001\t>a>s>b>c',
    'W\th1\t1\tchr\t0\t4001\t>a>t>b>c',
    'W\th2\t1\tchr\t0\t2001\t>a>t>c',
    'W\th3\t1\tchr\t0\t2001\t>a>t>c',
  ].join('\n'),
  'toy',
  { referencePath: 'ref#0#chr' },
)

// SV-del-100k+: every haplotype asked for walks the window, each riding a
// thread named for one of them, yet the key read "5 of 8 haplotypes have no
// walk here"
test('a thread fold counts the haplotypes riding a thread as walked', () => {
  const fold = foldThreads(foldToy, 500)
  expect(fold.folded).toBe(true)
  expect(fold.graph.paths?.map(path => path.members)).toEqual([
    ['ref#0#chr'],
    ['h1#1#chr'],
    ['h2#1#chr', 'h3#1#chr'],
  ])
  expect(
    absentHaplotypesText(fold.graph, ['h1#1', 'h2#1', 'h3#1'], 'chr'),
  ).toBeUndefined()
})

// The 1 bp s or t is a site under the fold; b, 2 kb, is one over it. The
// fold-threshold gate read a thread fold's drawing as hiding sites under a
// zoom's threshold with no word said
test('a thread fold names the sites it merges into the reference in one key line, as a fold of a graph with no walks does', () => {
  const foldedLines = (g: Graph) => {
    const fold = foldThreads(g, 500)
    return fold.folded
      ? texts(fold.graph).filter(text => text.includes('hidden'))
      : [fold.reason]
  }
  const mostCarry = loadGraph(
    [
      ...FOLD_TOY_SEGMENTS,
      'W\tref\t0\tchr\t0\t4001\t>a>s>b>c',
      'W\th1\t1\tchr\t0\t4001\t>a>t>b>c',
      'W\th2\t1\tchr\t0\t4001\t>a>t>b>c',
      'W\th3\t1\tchr\t0\t4001\t>a>t>b>c',
      'W\th4\t1\tchr\t0\t2001\t>a>s>c',
    ].join('\n'),
    'most',
    { referencePath: 'ref#0#chr' },
  )
  expect(foldedLines(foldToy)).toEqual(['1 variant under 500 bp hidden'])
  expect(foldedLines(mostCarry)).toEqual([
    '1 variant under 500 bp hidden, 1 in most haplotypes',
  ])
})

// R100k-02: unfolded, "5 have no step on GRCh38 chr1 here and 3 have no walk
// here"; folded, "8 of 8 have no step on GRCh38 chr1 here". H-Y2466: unfolded
// "8 of 8 have no walk here", folded "8 of 8 have no step on GRCh38 here"
test('a thread fold splits the haplotypes no thread holds by the departures of the graph it folded, as the graph does', () => {
  const away: Graph = {
    ...foldToy,
    departures: departureTable([
      {
        name: 'far#1#chr',
        hapStart: 0,
        ownBp: 1000,
        missingBp: 0,
        leavePos: 0,
        leaveReversed: false,
        leavePasses: 1,
        rejoinPos: 4001,
        rejoinReversed: false,
        rejoinPasses: 1,
        fromSteps: false,
      },
    ]),
  }
  const fold = foldThreads(away, 500)
  expect(fold.folded).toBe(true)
  const asked = ['h3#1', 'far#1', 'none#1']
  expect(absentHaplotypesText(fold.graph, asked, 'chr')).toBe(
    'of 3 haplotypes, 1 has no step on chr here and 1 has no walk here',
  )
  expect(absentHaplotypesText(away, asked, 'chr')).toBe(
    absentHaplotypesText(fold.graph, asked, 'chr'),
  )
  expect(absentHaplotypesText(fold.graph, ['none#1', 'none#2'], 'chr')).toBe(
    '2 of 2 haplotypes have no walk here',
  )
})

test('the key groups digits the same whatever the host locale', () => {
  const asked = vi
    .spyOn(Number.prototype, 'toLocaleString')
    .mockImplementation(() => {
      throw new Error('digits were grouped by the host locale')
    })
  try {
    expect(tooSmallText(1234, 0, 56_789)).toBe(
      '1,234 nodes under 56,789 bp not drawn',
    )
    expect(unlabelledText({ count: 1200, smallest: 5, largest: 5 })).toBe(
      '1,200 unlabelled, each 5 bp',
    )
    expect(
      keyOf({ ...graph, paths: [] })
        .find(s => s.id === 'node-width')
        ?.entries.map(e => e.text),
    ).toEqual(['depth 1 to 2'])
  } finally {
    asked.mockRestore()
  }
})

test('the halo and compress are keyed where they are drawn', () => {
  const { layout: laid, batch } = drawn(graph)
  const a1 = graph.nodes.find(n => n.name === 'a1')!.id
  const v3 = graph.nodes.find(n => n.name === 'v3')!.id
  const halo = (whole: boolean, view?: Bounds) =>
    graphKey(graph, laid, {
      spec: sceneSpec(graph),
      marks: drawnMarks([batch], view),
      halos: [{ whole, nodeIds: [a1] }],
    })
      .flatMap(section => section.entries)
      .map(entry => entry.key)
  expect(halo(true)).not.toContain('halo')
  expect(halo(false)).toContain('halo')
  expect(halo(false, middleOf(laid, a1))).toContain('halo')
  expect(halo(false, middleOf(laid, v3))).not.toContain('halo')
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  expect(
    keyOf(graph, { layout: { ...layout, compressed: true } })
      .at(-1)!
      .entries.map(e => e.text),
  ).toEqual([COMPRESSED_KEY])
})

const REPEAT = load(
  [
    'S\tv1\tAAAA',
    'S\tv2\tCC',
    'S\tv3\tGGG',
    'L\tv1\t+\tv2\t+\t0M',
    'L\tv2\t+\tv3\t+\t0M',
    'L\tv2\t+\tv1\t+\t0M',
    'W\tref\t0\tchr\t0\t9\t>v1>v2>v3',
    'W\tdup\t1\tchr\t0\t15\t>v1>v2>v1>v2>v3',
  ].join('\n'),
  'ref',
)

test('a lift through a repeat keys a thread per pass', () => {
  const key = entries(REPEAT, {
    lift: lifting(REPEAT, ['ref#0#chr', 'dup#1#chr']),
  })
  expect(key.find(e => e.key === 'walk-passes')?.swatch?.kind).toBe('threads')
})

// R walks three reference nodes; A leaves it for a 75 kb loop the cut did not
// load, a placeholder, and comes back
const UNLOADED = load(
  [
    'S\tr1\t*\tLN:i:20000',
    'S\tr2\t*\tLN:i:30000',
    'S\tr3\t*\tLN:i:25000',
    'S\tp1\t*\tLN:i:75000\tnl:i:1',
    'L\tr1\t+\tr2\t+\t0M',
    'L\tr2\t+\tr3\t+\t0M',
    'L\tr1\t+\tp1\t+\t0M',
    'L\tp1\t+\tr3\t+\t0M',
    'W\tR\t0\tchr\t0\t75000\t>r1>r2>r3',
    'W\tA\t1\tchr\t0\t120000\t>r1>p1>r3',
  ].join('\n'),
  'R',
)

// The thicknesses a node's thickness key reads: a node with an underlay of
// the walks not lifted is as thick as the underlay
function thicknessesKeyed(batch: RenderBatch) {
  const lanes = lanesOverUnderlays(batch)
  return new Set(
    batch.nodeStrokes.flatMap((n, i) =>
      n.placeholder || lanes.has(i) ? [] : [n.thickness],
    ),
  )
}

// The census: each key entry of a drawn mark's class against the marks of
// that class in the batch, which it classes by the strokes' own fields
function census(sections: GraphKeySection[], batch: RenderBatch, s: Scene) {
  const plain = batch.nodeStrokes.filter(
    n => n.walk === undefined && !n.placeholder,
  )
  const widths = thicknessesKeyed(batch)
  const lanes = new Set(batch.nodeStrokes.flatMap(n => n.walk ?? []))
  const skips = batch.edgeCurves.filter(e => e.skip && e.walk === undefined)
  const charcoal = batch.nodeStrokes.some(
    n => n.color === REFERENCE_RAMP_ALT_COLOR,
  )
  const classes = new Set([
    ...(s.spec?.nodes?.encoding?.color?.field === 'position' &&
    !s.lift &&
    plain.length > 0
      ? ['ramp']
      : []),
    ...(charcoal ? [s.lift ? 'lift-off' : 'off'] : []),
    ...[...lanes].map(k => `walk-${s.lift?.walks[k]?.name}`),
    ...(s.lift && plain.length > 0 ? ['faded'] : []),
    ...(s.lift &&
    plain.length === 0 &&
    batch.edgeCurves.some(e => e.walk === undefined && !e.skip)
      ? ['faded-links']
      : []),
    ...(batch.nodeStrokes.some(n => (n.pass ?? 0) > 0) ? ['walk-passes'] : []),
    ...[batch.nodeStrokes, batch.edgeCurves].flatMap(marks =>
      marks.flatMap(({ walk, walkPass = -1 }) => {
        const lifted = walk === undefined ? undefined : s.lift?.walks[walk]
        return lifted && walkPass >= 0
          ? [
              lifted.walkPasses?.bundled
                ? `passes-${lifted.name}`
                : `pass-${lifted.name}-${walkPass}`,
            ]
          : []
      }),
    ),
    ...(batch.arrows.some(
      a => a.walk === undefined && a.chevronPx === undefined,
    )
      ? ['link-heads']
      : []),
    ...(batch.arrows.some(a => a.walk !== undefined && !a.step)
      ? ['lane-heads']
      : []),
    ...(batch.arrows.some(a => a.step) ? ['step-heads'] : []),
    // an inversion drawn: a lifted turn's lane, or a lit thread's step
    ...(batch.arrows.some(a => a.step) ||
    batch.edgeCurves.some(e => e.turnArc && e.walk === undefined)
      ? ['turn']
      : []),
    // a skip drawn: its own arch, or the arch a lane's link goes on by
    ...(skips.length > 0 || batch.edgeCurves.some(e => e.turnSkip)
      ? ['deletion']
      : []),
    ...(batch.nodeStrokes.some(n => n.placeholder) ? ['not-shown'] : []),
    ...(widths.size > 1 ? ['width'] : []),
    ...(batch.collapsed?.sites.length ? ['folded'] : []),
  ])
  const keyed = new Set(
    sections.flatMap(section => section.entries.map(entry => entry.key)),
  )
  return {
    extra: [...keyed].filter(key => !classes.has(key)),
    missing: [...classes].filter(key => !keyed.has(key)),
  }
}

// SKIPPED's reference laid out with v2 a tenth of a layout unit long, so the
// skip over it spans under a pixel and draws as its plain link
function unarced(g: Graph): Scene {
  const layout = layoutModeByValue('ordered').run(g, undefined)!
  const at = (x0: number, x1: number) => [
    { x: x0, y: 0 },
    { x: x1, y: 0 },
  ]
  return {
    layout: {
      ...layout,
      nodePositions: {
        ...layout.nodePositions,
        'v1+': at(0, 100),
        'v2+': at(100, 100.1),
        'v3+': at(100.1, 200),
        'a1+': at(100, 100.1).map(p => ({ ...p, y: 20 })),
      },
    },
  }
}

const byPass = (g: Graph, walks: string[]) =>
  walkLift(
    g,
    drawnSpec(g, {
      walks: walks.map(name => ({
        name,
        ...(name === 'ref#0#chr'
          ? {}
          : { encoding: { color: { field: 'pass' as const } } }),
      })),
    }),
  )

const MANY = load(
  [
    'S\tv1\tAAAA',
    'S\tv2\tCC',
    'S\tv3\tGGG',
    'L\tv1\t+\tv2\t+\t0M',
    'L\tv2\t+\tv3\t+\t0M',
    'L\tv2\t+\tv1\t+\t0M',
    'W\tref\t0\tchr\t0\t9\t>v1>v2>v3',
    `W\tmany\t1\tchr\t0\t*\t${'>v1>v2'.repeat(9)}>v3`,
  ].join('\n'),
  'ref',
)

// v2 drawn as the reference reads it, which its stable coordinate says, and
// read the other way by inv
const INVERTED = load(
  [
    'S\tv1\tAAAA\tSN:Z:ref#0#chr\tSO:i:0\tSR:i:0',
    'S\tv2\tCC\tSN:Z:ref#0#chr\tSO:i:4\tSR:i:0',
    'S\tv3\tGGG\tSN:Z:ref#0#chr\tSO:i:6\tSR:i:0',
    'L\tv1\t+\tv2\t+\t0M',
    'L\tv2\t+\tv3\t+\t0M',
    'L\tv1\t+\tv2\t-\t0M',
    'L\tv2\t-\tv3\t+\t0M',
    'W\tref\t0\tchr\t0\t9\t>v1>v2>v3',
    'W\tinv\t1\tchr\t0\t9\t>v1<v2>v3',
  ].join('\n'),
  'ref',
)

// a 1 bp SNP and a 1 bp deletion, each under a pixel at a 600 px fit of a
// 2 kb reference, which fold
const SMALL = load(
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
  'ref',
)

// smallSites as a layout of a cut whose fold kept them draws them: each off
// the reference a ring 12 px across (LayoutResult.kept)
const keptSmallSites = (g: Graph): Scene => {
  const scene = smallSites()
  return {
    ...scene,
    layout: {
      ...scene.layout!,
      kept: {
        capsules: Object.fromEntries(
          g.nodes
            .filter(n => n.stable?.rank !== 0)
            .map(n => [n.id, KEPT_CAPSULE.sizes[0].lengthPx]),
        ),
        arches: [],
      },
    },
  }
}

const smallSites = (): Scene => {
  const at = (x0: number, x1: number, y = 0) => [
    { x: x0, y },
    { x: x1, y },
  ]
  return {
    layout: {
      nodePositions: {
        'r1+': at(0, 1000),
        'r2+': at(1000, 1001),
        'r3+': at(1001, 1501),
        'r4+': at(1501, 1502),
        'r5+': at(1502, 2002),
        'a1+': at(1000, 1001, 2),
      },
    },
  }
}

const CUTS: [string, Graph, (g: Graph) => Scene][] = [
  ['small sites folded', SMALL, smallSites],
  [
    'small sites folded under two lifted walks',
    SMALL,
    g => ({ ...smallSites(), lift: lifting(g, ['w#1#chr', 'w#2#chr']) }),
  ],
  [
    'small sites drawn as nodes',
    SMALL,
    () => ({ ...smallSites(), spec: SMALL_NODES }),
  ],
  [
    'a skip too short on screen to arc, drawn as nodes',
    SKIPPED,
    g => ({ ...unarced(g), spec: SMALL_NODES }),
  ],
  [
    "a repeat's walk lifted alone and coloured by pass",
    REPEAT,
    g => ({ lift: byPass(g, ['dup#1#chr']) }),
  ],
  [
    "a repeat's walk coloured by pass beside the reference",
    REPEAT,
    g => ({ lift: byPass(g, ['ref#0#chr', 'dup#1#chr']) }),
  ],
  [
    'a walk of more passes than take a colour each',
    MANY,
    g => ({ lift: byPass(g, ['many#1#chr']) }),
  ],
  [
    'a walk reading a node backwards beside the reference',
    INVERTED,
    g => ({ lift: lifting(g, ['ref#0#chr', 'inv#1#chr']) }),
  ],
  [
    'a walk reading a node backwards, coloured by pass',
    INVERTED,
    g => ({ lift: byPass(g, ['ref#0#chr', 'inv#1#chr']) }),
  ],
  [
    'a repeat whose passes its walks state, both lifted',
    REPEAT,
    g => ({ lift: lifting(g, ['ref#0#chr', 'dup#1#chr']) }),
  ],
  ['a repeat whose passes its walks state, unlifted', REPEAT, () => ({})],
  [
    'a cut with a placeholder',
    UNLOADED,
    g => ({
      spec: {
        ...BY_POSITION,
        data: { region: 'chr:0-75000' },
      },
      layout: layoutModeByValue('anchored').run(g, undefined)!,
    }),
  ],
  ['a lifted walk', graph, g => ({ lift: lifting(g, [ALT]) })],
  [
    'a walk lifted by reference position',
    graph,
    g => ({
      spec: BY_POSITION,
      lift: walkLift(
        g,
        drawnSpec(g, {
          ...BY_POSITION,
          walks: [{ name: ALT, encoding: { color: { field: 'position' } } }],
        }),
      ),
    }),
  ],
  [
    'every haplotype lifted',
    load(`${GFA}\nL\tv2\t+\ta1\t+\t0M`, 'GRCh38'),
    g => ({ lift: lifting(g, [REF, ALT]) }),
  ],
  ['short solid skips only', SKIPPED, () => ({ width: 120 })],
  ['a skip too short on screen to arc', SKIPPED, unarced],
  [
    'a lifted walk beside a long skip it does not take',
    SKIPPED,
    g => ({ lift: lifting(g, [REF]) }),
  ],
  [
    'a lift leaving a placeholder out',
    UNLOADED,
    g => ({
      lift: lifting(g, ['R#0#chr']),
      layout: layoutModeByValue('anchored').run(g, undefined)!,
    }),
  ],
  [
    'a lift through a placeholder',
    UNLOADED,
    g => ({
      lift: lifting(g, ['A#1#chr']),
      layout: layoutModeByValue('anchored').run(g, undefined)!,
    }),
  ],
  ['a long skip under the ramp', SKIPPED, () => ({ spec: BY_POSITION })],
]

test.each(CUTS)(
  'every key entry of %s has a drawn mark of its class, and every drawn class an entry',
  (_, g, scene) => {
    const s = scene(g)
    const { layout, batch } = drawn(g, s)
    const sections = graphKey(g, layout, {
      lift: s.lift,
      spec: sceneSpec(g, s),
      marks: drawnMarks([batch]),
    })
    expect(census(sections, batch, s)).toEqual({ extra: [], missing: [] })
  },
)

test.each(CUTS)(
  'the batch of %s states whether its node strokes vary in thickness as drawn whole, whatever a viewport culls',
  (_, g, scene) => {
    const s = scene(g)
    const { layout, batch } = drawn(g, s)
    const thicknesses = thicknessesKeyed(batch)
    expect(batch.nodeThicknessesVary).toBe(thicknesses.size > 1)
    const [id] = Object.keys(layout.nodePositions)
    const { batch: culled } = drawn(g, {
      ...s,
      layout,
      bounds: middleOf(layout, id!),
    })
    expect(culled.nodeStrokes.length).toBeLessThan(batch.nodeStrokes.length)
    expect(culled.nodeThicknessesVary).toBe(thicknesses.size > 1)
  },
)

test('the census fails on a planted extra entry and on a planted missing one', () => {
  const s = { width: 120 }
  const { layout, batch } = drawn(SKIPPED, s)
  const sections = graphKey(SKIPPED, layout, {
    spec: sceneSpec(SKIPPED, s),
    marks: drawnMarks([batch]),
  })
  const planted: GraphKeySection[] = [
    ...sections,
    {
      id: 'not-shown',
      entries: [{ key: 'not-shown', text: NOT_READ_KEY }],
    },
  ]
  expect(census(planted, batch, s).extra).toEqual(['not-shown'])
  const dropped = sections.filter(section => section.id !== 'skips')
  expect(census(dropped, batch, s).missing).toEqual(['deletion'])
})

// the owner keys no small site at overview: what a drawing folds as too small
// to draw has no line, folded or drawn whole
test('the key names the sites a drawing folds in one line, and has none for a skip too short to arch', () => {
  const { layout, batch } = drawn(SMALL, smallSites())
  expect(batch.collapsed?.sites.map(s => s.nodes)).toEqual([['a1+'], []])
  const keyed = graphKey(SMALL, layout, {
    spec: sceneSpec(SMALL),
    marks: drawnMarks([batch]),
  })
  const lines = keyed.flatMap(s => s.entries.map(e => e.text))
  expect(lines.filter(text => text.includes('hidden'))).toEqual([
    '2 variants under 12 bp hidden, 1 in most haplotypes',
  ])
  expect(lines).not.toContainEqual(expect.stringMatching(/not drawn|too small/))
  expect(
    texts(SMALL, { ...smallSites(), spec: SMALL_NODES }),
  ).not.toContainEqual(expect.stringMatching(/folded|not drawn|too small/))
  expect(census(keyed, batch, smallSites())).toEqual({ extra: [], missing: [] })
})

// The hosted tier at chr1:1-30 Mb: the cut's fold left the drawing nothing to
// collapse, and the key said nothing of the alleles it folded. x, 100 bp,
// folds under 500 bp; the drawing draws the reference whole
test('the sites a fold of a graph without walks hid in its region are counted in the hidden line, and those it kept under the collapse are drawn larger than scale', () => {
  const cut = foldedCut(
    loadGraph(
      [
        'H\tVN:Z:1.0\twb:i:1',
        'S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0',
        'S\tb\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:1000\tSR:i:0',
        'S\tx\t*\tLN:i:100\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1',
        'L\ta\t+\tb\t+\t0M',
        'L\ta\t+\tx\t+\t0M',
        'L\tx\t+\tb\t+\t0M',
      ].join('\n'),
      'toy',
    ),
    500,
    { region: { start: 0, end: 2000 } },
  ).graph
  expect(cut.nodes.map(n => n.name)).toEqual(['a'])
  expect(texts(cut).filter(text => text.includes('hidden'))).toEqual([
    '1 variant under 500 bp hidden',
  ])
  // three sites the fold hid, at 100, 200-300 and 1,700 bp; the two the
  // drawing would collapse under 12 bp, at 1,000 and 1,501 bp, the cut's fold
  // kept, so the drawing draws them larger than its scale and says so
  const refName = SMALL.nodes[0]!.stable!.refName
  const keyLines = (belowBp: number, view?: Bounds, picked = true) => {
    const hiding: Graph = {
      ...SMALL,
      variantFold: { belowBp, ...(picked ? { columnBp: belowBp } : {}) },
      hiddenSites: [
        { refName, start: 100, end: 100 },
        { refName, start: 200, end: 300 },
        { refName, start: 1700, end: 1700 },
      ],
    }
    const { layout, batch } = drawn(
      hiding,
      picked ? keptSmallSites(hiding) : smallSites(),
    )
    return graphKey(hiding, layout, {
      spec: sceneSpec(hiding),
      marks: drawnMarks([batch], view),
    })
      .flatMap(s => s.entries.map(e => e.text))
      .filter(text => text.includes('hidden') || text === DRAWN_LARGER)
  }
  // the widest hidden site spans 100 bp, past the 8 bp each allele is under
  expect(keyLines(8)).toEqual([DRAWN_LARGER, '3 variants under 110 bp hidden'])
  expect(keyLines(500)).toEqual([
    DRAWN_LARGER,
    '3 variants under 500 bp hidden',
  ])
  const keptOnly = { minX: 900, maxX: 1600, minY: -1000, maxY: 1000 }
  expect(keyLines(500, keptOnly)).toEqual([DRAWN_LARGER])
  const hiddenOnly = { minX: 50, maxX: 350, minY: -1000, maxY: 1000 }
  expect(keyLines(500, hiddenOnly)).toEqual(['2 variants under 500 bp hidden'])
  // a fold that picked none, a fine cut's: the drawing collapses the two sites
  // under 12 bp and counts them with those the fold hid, one line at the
  // larger of the two sizes where a site the fold hid is in view
  expect(keyLines(8, undefined, false)).toEqual([
    '5 variants under 110 bp hidden, 1 in most haplotypes',
  ])
  expect(keyLines(500, undefined, false)).toEqual([
    '5 variants under 500 bp hidden, 1 in most haplotypes',
  ])
  expect(keyLines(500, keptOnly, false)).toEqual([
    '2 variants under 12 bp hidden, 1 in most haplotypes',
  ])
  // a row for the size of capsule in view
  const kept: Graph = { ...SMALL, variantFold: { belowBp: 8, columnBp: 8 } }
  const { layout, batch } = drawn(kept, keptSmallSites(kept))
  const rows = graphKey(kept, layout, {
    spec: sceneSpec(kept),
    marks: drawnMarks([batch]),
  }).flatMap(s => s.entries)
  // an arch drawn wider than it spans: its row stands under the line, with
  // the capsules', not over it
  const archMarks = {
    ...drawnMarks([batch]),
    archSkip: true,
    enlargedArch: true,
  }
  const archRows = graphKey(kept, layout, {
    spec: sceneSpec(kept),
    marks: archMarks,
  }).flatMap(s => s.entries.map(e => e.key))
  expect(archRows.indexOf('deletion')).toBe(archRows.indexOf('enlarged') + 1)
  const toScale = graphKey(kept, layout, {
    spec: sceneSpec(kept),
    marks: { ...archMarks, enlargedArch: false },
  }).flatMap(s => s.entries.map(e => e.key))
  expect(toScale.indexOf('deletion')).toBeGreaterThanOrEqual(0)
  expect(toScale.indexOf('deletion')).toBeLessThan(toScale.indexOf('enlarged'))
  const at = rows.findIndex(e => e.text === DRAWN_LARGER)
  const swatch = { kind: 'tube' as const, ink: REFERENCE_RAMP_ALT_COLOR }
  const [short, long] = KEPT_CAPSULE.sizes
  expect(rows.slice(at + 1)).toEqual([
    {
      key: 'capsule0',
      text: 'under 50 kb not in reference',
      swatch: { ...swatch, px: short.lengthPx },
    },
  ])
  // and one for each size in view
  const both = graphKey(kept, layout, {
    spec: sceneSpec(kept),
    marks: {
      ...drawnMarks([batch]),
      capsulesPx: new Set([long.lengthPx, short.lengthPx]),
    },
  }).flatMap(sec => sec.entries)
  expect(
    both.filter(e => e.key.startsWith('capsule')).map(e => e.text),
  ).toEqual(['under 50 kb not in reference', '50 kb or more not in reference'])
})

// what a host says outside the key of the nodes and skips a drawing folds
const said = (marks: ReturnType<typeof drawnMarks>) =>
  tooSmallText(
    marks.foldedNodes.size,
    marks.foldedSkips.size,
    marks.foldedUnderBp,
  )

test('tooSmallText says how many nodes and skips are too small to draw, and under what bp', () => {
  expect(
    [
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
      [3, 2],
      [1234, 0],
    ].map(([nodes = 0, skips = 0]) => tooSmallText(nodes, skips)),
  ).toEqual([
    '1 node too small to draw',
    '2 nodes too small to draw',
    '1 skip too small to draw',
    '1 node and 1 skip too small to draw',
    '3 nodes and 2 skips too small to draw',
    '1,234 nodes too small to draw',
  ])
  expect(tooSmallText(38, 4, 19)).toBe(
    '38 nodes and 4 skips under 19 bp not drawn',
  )
  expect(tooSmallText(0, 0)).toBe('')
})

const site = (nodes: string[], edges: number[], bp = 2): Site => ({
  nodes,
  edges,
  refName: 'chr',
  start: 0,
  end: 0,
  bp,
  x: 0,
  y: 0,
  count: 1,
  total: 1,
})

const foldOf = (sites: Site[], pxPerBp = 1): Fold => ({
  sites,
  skipAlleles: new Map(),
  nodes: new Set(sites.flatMap(s => s.nodes)),
  edges: new Set(sites.flatMap(s => s.edges)),
  siteOf: new Map(),
  pxPerBp,
  smallPx: 3,
  within: new Map(),
  through: new Map(),
  bridges: new Map(),
  runOf: new Map(),
  shortSkips: new Map(),
})

test("the drawing's counts of what it folds are its folded nodes and skip links, each once, however many sites or panels hold them, and the key's one line counts the sites", () => {
  const fold = foldOf([
    site(['a1', 'a2'], [1, 2, 3]),
    site(['a3'], [4, 5]),
    site([], [7]),
    site([], [8]),
  ])
  const panel = { edgeCurves: [], nodeStrokes: [], collapsed: fold }
  const marks = drawnMarks([panel, panel])
  expect([marks.foldedNodes.size, marks.foldedSkips.size]).toEqual([3, 2])
  expect(said(marks)).toBe('3 nodes and 2 skips under 3 bp not drawn')
  const skipsOnly = drawnMarks([
    { ...panel, collapsed: foldOf([site([], [7])]) },
  ])
  expect(said(skipsOnly)).toBe('1 skip under 3 bp not drawn')
  expect(
    graphKey(SMALL, {}, { spec: sceneSpec(SMALL), marks }).flatMap(s =>
      s.entries.map(e => e.text),
    ),
  ).toEqual(['4 variants under 3 bp hidden, 4 in most haplotypes'])
  // the N is the fold's threshold, SMALL_SITE_PX at the reference's px a bp
  const at18 = drawnMarks([
    {
      ...panel,
      collapsed: foldOf([site(['a1'], [1], 18), site([], [7])], 3 / 19),
    },
    { ...panel, collapsed: foldOf([site(['a3'], [4], 6)], 3 / 19) },
  ])
  expect(at18.foldedUnderBp).toBe(19)
  expect(said(at18)).toBe('2 nodes and 1 skip under 19 bp not drawn')
})

// L6-amy zoomed in said "233 nodes under 4 bp not drawn" with none of them
// on the pane
test("what a drawing says it does not draw counts the sites folded where the view lies, under the fold's threshold", () => {
  const at = (x: number, nodes: string[], edges: number[], bp: number) => ({
    ...site(nodes, edges, bp),
    x,
  })
  const panel = {
    edgeCurves: [],
    nodeStrokes: [],
    collapsed: foldOf(
      [
        at(0, ['a1'], [1], 2),
        at(0, [], [7], 5),
        at(100, ['a2', 'a3'], [2, 3], 30),
        at(100, [], [8], 40),
      ],
      3 / 41,
    ),
  }
  const line = (view?: Bounds) => said(drawnMarks([panel], view)) || undefined
  expect(line()).toBe('3 nodes and 2 skips under 41 bp not drawn')
  expect(line({ minX: -1, maxX: 1, minY: -1, maxY: 1 })).toBe(
    '1 node and 1 skip under 41 bp not drawn',
  )
  expect(line({ minX: 99, maxX: 101, minY: -1, maxY: 1 })).toBe(
    '2 nodes and 1 skip under 41 bp not drawn',
  )
  expect(line({ minX: 40, maxX: 60, minY: -1, maxY: 1 })).toBeUndefined()
})

test('a walk coloured by pass keys each pass by its name, a bundle by its count, and heads by the way they point', () => {
  const keyed = (g: Graph, s: Scene) => {
    const { layout, batch } = drawn(g, s)
    const sections = graphKey(g, layout, {
      lift: s.lift,
      spec: sceneSpec(g, s),
      marks: drawnMarks([batch]),
    })
    return {
      sections,
      batch,
      texts: sections.flatMap(x => x.entries).map(e => [e.key, e.text]),
    }
  }
  const lone = keyed(REPEAT, { lift: byPass(REPEAT, ['dup#1#chr']) })
  expect(lone.texts).toEqual(
    expect.arrayContaining([
      ['pass-dup#1#chr-0', expect.stringMatching(/^pass 1 · \d+ bp$/)],
      ['pass-dup#1#chr-1', expect.stringMatching(/^pass 2 · \d+ bp$/)],
      ['lane-heads', LANE_HEADS_KEY],
    ]),
  )
  const many = keyed(MANY, { lift: byPass(MANY, ['many#1#chr']) })
  expect(many.texts).toEqual(
    expect.arrayContaining([['passes-many#1#chr', '9 passes']]),
  )
  expect(many.texts.filter(([key]) => key?.startsWith('pass-'))).toEqual([])
  const backwards = keyed(INVERTED, {
    lift: lifting(INVERTED, ['ref#0#chr', 'inv#1#chr']),
  })
  expect(backwards.texts).toEqual(
    expect.arrayContaining([['lane-heads', LANE_HEADS_AGAINST_KEY]]),
  )
  const s = { lift: byPass(REPEAT, ['dup#1#chr']) }
  const dropped = lone.sections.map(section => ({
    ...section,
    entries: section.entries.filter(e => !e.key.startsWith('pass-')),
  }))
  expect(census(dropped, lone.batch, s).missing).toEqual([
    'pass-dup#1#chr-0',
    'pass-dup#1#chr-1',
  ])
})

// The middle copy lacks the unit's first two nodes and the last copy is cut
// short too, so the third pass steps only v3 and v4
const PARTIAL = load(
  [
    'S\tv1\tAAAA',
    'S\tv2\tCC',
    'S\tv3\tGGG',
    'S\tv4\tTT',
    'L\tv1\t+\tv2\t+\t0M',
    'L\tv2\t+\tv3\t+\t0M',
    'L\tv3\t+\tv4\t+\t0M',
    'L\tv4\t+\tv3\t+\t0M',
    'L\tv4\t+\tv1\t+\t0M',
    'L\tv2\t+\tv3\t+\t0M',
    'W\tref\t0\tchr\t0\t11\t>v1>v2>v3>v4',
    'W\tpart\t1\tchr\t0\t*\t>v1>v2>v3>v4>v3>v4>v1>v2>v3>v4',
  ].join('\n'),
  'ref',
)

test('a pass the view leaves undrawn has no key entry', () => {
  const lift = byPass(PARTIAL, ['part#1#chr'])
  const layout = layoutModeByValue('ordered').run(PARTIAL, undefined)!
  const drawnPasses = lift!.walks[0]!.walkPasses!.passes
  expect(drawnPasses).toHaveLength(3)
  const xs = (id: string) => layout.nodePositions[id]!.map(p => p.x)
  const bounds = {
    minX: xs('v1+').reduce((least, x) => Math.min(least, x), Infinity) - 1,
    maxX: xs('v2+').reduce((most, x) => Math.max(most, x), -Infinity) + 1,
    minY: -1e6,
    maxY: 1e6,
  }
  const passKeys = (s: Scene) =>
    keys(PARTIAL, s).filter(key => key.startsWith('pass-'))
  expect(passKeys({ lift, layout })).toEqual([
    'pass-part#1#chr-0',
    'pass-part#1#chr-1',
    'pass-part#1#chr-2',
  ])
  expect(passKeys({ lift, layout, bounds })).toEqual([
    'pass-part#1#chr-0',
    'pass-part#1#chr-1',
  ])
})

// links of depth 1, 2 and 4, and two skips, of 2 bp and 5 bp
const DEEP = load(
  `S\tv1\tAAAA
S\tv2\tCC
S\tv3\tGGG
S\tv4\tTTTTT
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv3\t+\tv4\t+\t0M
L\tv1\t+\ta1\t+\t0M
L\ta1\t+\tv3\t+\t0M
L\tv1\t+\tv3\t+\t0M
L\tv1\t+\tv4\t+\t0M
W\tGRCh38\t0\tchr6\t0\t14\t>v1>v2>v3>v4
W\talt\t1\tchr6\t0\t18\t>v1>a1>v3>v4
W\th2\t1\tchr6\t0\t14\t>v1>v2>v3>v4
W\tdel\t1\tchr6\t0\t12\t>v1>v3>v4
W\tdel2\t1\tchr6\t0\t9\t>v1>v4`,
  'GRCh38',
)

const onPaper = (ink: number) =>
  mixAbgr(ink, packAbgr(255, 255, 255, 255), 1 - abgrAlpha(ink) / 255)

const sectionOf = (spec: GraphSpec, id: string, o?: Partial<GraphKeyOptions>) =>
  keyOf(DEEP, { spec }, o).find(section => section.id === id)

const stopInks = (entry?: GraphKeyEntry) =>
  entry?.swatch?.kind === 'scale' ? entry.swatch.stops.map(s => s.ink) : []

const plainLinks = (spec: GraphSpec) =>
  drawn(DEEP, { spec }).batch.edgeCurves.filter(
    curve => curve.walk === undefined && !curve.skip,
  )

test('links coloured by a field key the bar their compiled scale paints, over the values drawn', () => {
  const spec: GraphSpec = { links: { encoding: { color: { field: 'depth' } } } }
  const [entry] = sectionOf(spec, 'link-color')!.entries
  expect(entry).toMatchObject({ text: 'links by depth', under: '1 to 4' })
  const inks = stopInks(entry)
  expect(inks[0]).not.toBe(inks.at(-1))
  const drawnInks = plainLinks(spec).map(curve => curve.color)
  expect(drawnInks).toContain(inks[0])
  expect(drawnInks).toContain(inks.at(-1))
  expect(keys(DEEP, { spec })).not.toContain('link')
  const layout = layoutModeByValue('ordered').run(DEEP, undefined)!
  expect(figureSvg(DEEP, layout, { spec })).toContain('links by depth')
})

const strokeInks = (spec: GraphSpec) => {
  const { batch } = drawn(DEEP, { spec })
  return batch.nodeStrokes.filter(s => !s.placeholder).map(s => s.color)
}

test('nodes coloured by a field other than position key the bar their compiled scale paints, over the values drawn', () => {
  const cases = [
    ['depth', 'nodes by depth', '1 to 5'],
    ['length', 'nodes by length', '2 bp to 6 bp'],
    ['rank', 'nodes by rank', '1'],
    ['order', 'nodes by load order', '0 to 5'],
    ['frequency', 'nodes by frequency', '20% to 100%'],
  ] as const
  for (const [field, text, under] of cases) {
    const spec: GraphSpec = { nodes: { encoding: { color: { field } } } }
    const section = sectionOf(spec, 'node-color')!
    expect(section.group).toBe('Color')
    const [entry] = section.entries
    expect(entry).toMatchObject({ key: 'node-color', text })
    expect(entry?.under).toBe(under)
    const inks = stopInks(entry)
    expect(inks.length).toBeGreaterThan(0)
    expect(strokeInks(spec)).toContain(inks.at(-1))
    expect(keys(DEEP, { spec })).not.toContain('ramp')
  }
  const layout = layoutModeByValue('ordered').run(DEEP, undefined)!
  const spec: GraphSpec = { nodes: { encoding: { color: { field: 'depth' } } } }
  expect(figureSvg(DEEP, layout, { spec })).toContain('nodes by depth')
})

test('nodes coloured by rank key no colour row where every node drawn is the reference, whose ramp would run from 1 to 0', () => {
  const refOnly = load(
    [
      'S\tv1\tAAAA\tSN:Z:ref#0#chr\tSO:i:0\tSR:i:0',
      'S\tv2\tCC\tSN:Z:ref#0#chr\tSO:i:4\tSR:i:0',
      'L\tv1\t+\tv2\t+\t0M',
      'W\tref\t0\tchr\t0\t6\t>v1>v2',
    ].join('\n'),
    'ref',
  )
  const spec: GraphSpec = { nodes: { encoding: { color: { field: 'rank' } } } }
  const sections = keyOf(refOnly, { spec })
  expect(sections.find(section => section.id === 'node-color')).toBeUndefined()
  expect(JSON.stringify(sections)).not.toContain('1 to 0')
})

// The hosted tier at chr13:107.9-112.9 Mb: every node off the reference the
// cut holds is collapsed as too small to draw, and the key kept "nodes by
// rank" with no node drawn in its colours. a1 is collapsed here, and drawn
// where small sites are shown
test('nodes coloured by rank key a colour row only where a node off the reference is drawn, not where every one is collapsed', () => {
  const spec: GraphSpec = { nodes: { encoding: { color: { field: 'rank' } } } }
  const rankRow = (scene: Scene) =>
    keyOf(SMALL, scene).find(section => section.id === 'node-color')
  const { batch } = drawn(SMALL, { ...smallSites(), spec })
  expect(batch.collapsed?.sites.map(s => s.nodes)).toEqual([['a1+'], []])
  expect(rankRow({ ...smallSites(), spec })).toBeUndefined()
  expect(
    rankRow({
      ...smallSites(),
      spec: { ...spec, sites: { small: { show: true } } },
    }),
  ).toBeDefined()
})

test('nodes coloured by a stated domain that runs backwards keep their colour row', () => {
  const g = load(
    [
      'S\tv1\tAAAA\tSN:Z:ref#0#chr\tSO:i:0\tSR:i:0',
      'S\tv2\tCC\tSN:Z:ref#0#chr\tSO:i:4\tSR:i:0',
      'S\tx\tCCCCCCCC\tSN:Z:alt#1#c\tSO:i:0\tSR:i:3',
      'L\tv1\t+\tv2\t+\t0M',
      'L\tv1\t+\tx\t+\t0M',
      'L\tx\t+\tv2\t+\t0M',
    ].join('\n'),
    'ref',
  )
  for (const field of ['length', 'rank'] as const) {
    const spec: GraphSpec = {
      nodes: {
        encoding: { color: { field, scale: { domainMin: 8, domainMax: 0 } } },
      },
    }
    expect(
      keyOf(g, { spec }).find(section => section.id === 'node-color'),
    ).toBeDefined()
  }
})

test('nodes coloured by node key a few of the random hues as bands, and position, a lift or one colour key no node colour', () => {
  const spec: GraphSpec = { nodes: { encoding: { color: { field: 'node' } } } }
  const [entry] = sectionOf(spec, 'node-color')!.entries
  expect(entry).toMatchObject({ text: 'a random hue per node' })
  expect(entry?.under).toBeUndefined()
  const stops = entry?.swatch?.kind === 'scale' ? entry.swatch.stops : []
  expect(stops.length).toBe(10)
  expect(stops[1]!.offset).toBe(stops[2]!.offset)
  expect(stops[0]!.ink).toBe(stops[1]!.ink)
  expect(strokeInks(spec)).toEqual(
    expect.arrayContaining(stops.map(s => s.ink)),
  )
  expect(sectionOf(BY_POSITION, 'node-color')).toBeUndefined()
  expect(
    sectionOf(
      { nodes: { encoding: { color: { value: '#ff0000' } } } },
      'node-color',
    ),
  ).toBeUndefined()
  const lifted = keyOf(DEEP, {
    spec: { nodes: { encoding: { color: { field: 'depth' } } } },
    lift: lifting(DEEP, [REF]),
  })
  expect(lifted.map(section => section.id)).not.toContain('node-color')
})

test("a node colour's legend titles its entry and a compact key keeps it on the first line", () => {
  const spec: GraphSpec = {
    nodes: {
      encoding: { color: { field: 'depth', legend: { title: 'Walks' } } },
    },
  }
  expect(sectionOf(spec, 'node-color')!.entries[0]?.text).toBe('Walks')
  const compact = keyOf(DEEP, { spec }, { compact: true })
  expect(compact[0]?.id).toBe('node-color')
  expect(compact[0]?.newLine).toBeUndefined()
})

const chipsOf = (keyed: readonly GraphKeyEntry[]) =>
  keyed.flatMap(e =>
    e.swatch?.kind === 'chip' ? [{ text: e.text, ink: e.swatch.ink }] : [],
  )

function strokeInkOf(g: Graph, spec: GraphSpec, node: string) {
  const { batch } = drawn(g, { spec })
  const run = batch.nodeStrokeRuns.get(`${node}+`)
  return run && batch.nodeStrokes[run.start]?.color
}

test('a threshold colour scale keys a chip for each class a node falls in, named by its bounds under the channel as heading, where one bar ran between two of its colours and named no cut', () => {
  const byDepth = (scale: object, legend?: object): GraphSpec => ({
    nodes: {
      encoding: {
        color: {
          field: 'depth',
          scale: {
            type: 'threshold',
            domain: [2, 5],
            range: ['#cccccc', '#f39c12', '#c0392b'],
            ...scale,
          },
          ...(legend ? { legend } : {}),
        },
      },
    },
  })
  const spec = byDepth({})
  const { entries: keyed } = sectionOf(spec, 'node-color')!
  expect(keyed[0]).toEqual({
    key: 'node-color-title',
    text: '',
    strong: 'nodes by depth',
  })
  expect(chipsOf(keyed)).toEqual([
    { text: 'under 2', ink: cssAbgr('#cccccc') },
    { text: '2 to under 5', ink: cssAbgr('#f39c12') },
    { text: '5 or more', ink: cssAbgr('#c0392b') },
  ])
  expect(keyed).toHaveLength(4)
  expect(strokeInkOf(DEEP, spec, 'a1')).toBe(cssAbgr('#cccccc'))
  expect(strokeInkOf(DEEP, spec, 'v3')).toBe(cssAbgr('#f39c12'))
  expect(strokeInkOf(DEEP, spec, 'v1')).toBe(cssAbgr('#c0392b'))
  expect(
    chipsOf(sectionOf(byDepth({ domain: [2, 9] }), 'node-color')!.entries).map(
      chip => chip.text,
    ),
  ).toEqual(['under 2', '2 to under 9'])
  const named = sectionOf(
    byDepth(
      { names: ['one walk', 'some', 'every walk'] },
      { title: 'walks through', descending: true },
    ),
    'node-color',
  )!.entries
  expect(named[0]?.strong).toBe('walks through')
  expect(chipsOf(named).map(chip => chip.text)).toEqual([
    'every walk',
    'some',
    'one walk',
  ])
  const layout = layoutModeByValue('ordered').run(DEEP, undefined)!
  const svg = figureSvg(DEEP, layout, { spec })
  expect(svg).toContain('2 to under 5')
  expect(svg).not.toContain('<linearGradient')
})

test("an ordinal colour scale keys a chip for each value drawn, in its domain's order under its names, one for the values its domain leaves to unknown and one for the nodes with no value", () => {
  const classOf: Readonly<Record<string, string>> = {
    v1: 'flank',
    v2: 'repeat',
    v3: 'repeat',
    v4: 'spacer',
  }
  const classed = withNodes(DEEP, name =>
    classOf[name] ? { fields: { class: classOf[name] } } : {},
  )
  const byClass = (scale: object): GraphSpec => ({
    data: { nodes: { url: 'nodes.tsv' } },
    nodes: { encoding: { color: { field: 'class', scale } } },
  })
  const keyed = (spec: GraphSpec) =>
    keyOf(classed, { spec }).find(section => section.id === 'node-color')!
      .entries
  const spec = byClass({
    domain: ['repeat', 'flank', 'spacer'],
    range: ['#d62728', '#1f77b4', '#2ca02c'],
    invalid: '#dddddd',
  })
  expect(keyed(spec)[0]?.strong).toBe('nodes by class')
  expect(chipsOf(keyed(spec))).toEqual([
    { text: 'repeat', ink: cssAbgr('#d62728') },
    { text: 'flank', ink: cssAbgr('#1f77b4') },
    { text: 'spacer', ink: cssAbgr('#2ca02c') },
    { text: 'no class', ink: cssAbgr('#dddddd') },
  ])
  expect(strokeInkOf(classed, spec, 'a1')).toBe(cssAbgr('#dddddd'))
  expect(strokeInkOf(classed, spec, 'v1')).toBe(cssAbgr('#1f77b4'))
  expect(
    chipsOf(
      keyed(
        byClass({
          domain: ['repeat', 'flank'],
          names: ['KIV-2 repeat', 'flanking'],
          range: ['#d62728', '#1f77b4'],
          unknown: '#000000',
        }),
      ),
    ).map(chip => chip.text),
  ).toEqual(['KIV-2 repeat', 'flanking', 'other', 'no class'])
  expect(chipsOf(keyed(byClass({}))).map(chip => chip.text)).toEqual([
    'flank',
    'repeat',
    'spacer',
    'no class',
  ])
})

test('an ordinal scale of more classes than a key lists keeps its bar, and a continuous scale its bar and range', () => {
  const many = withNodes(DEEP, name => ({ fields: { id: name } }))
  const nine = {
    ...many,
    nodes: [
      ...many.nodes,
      ...['x1', 'x2', 'x3', 'x4'].map(name => ({
        ...many.nodes[0]!,
        id: `${name}+`,
        name,
        fields: { id: name },
      })),
    ],
  }
  const byId: GraphSpec = {
    data: { nodes: { url: 'nodes.tsv' } },
    nodes: { encoding: { color: { field: 'id' } } },
  }
  const entriesOf = (g: Graph) =>
    keyOf(g, { spec: byId }).find(section => section.id === 'node-color')!
      .entries
  expect(chipsOf(entriesOf(many))).toHaveLength(5)
  expect(entriesOf(nine)).toHaveLength(1)
  expect(entriesOf(nine)[0]?.swatch?.kind).toBe('scale')
})

test('links coloured on a threshold scale key a chip per class drawn, as nodes do', () => {
  const spec: GraphSpec = {
    links: {
      encoding: {
        color: {
          field: 'depth',
          scale: {
            type: 'threshold',
            domain: [2, 4],
            range: ['#cccccc', '#f39c12', '#c0392b'],
          },
        },
      },
    },
  }
  const { entries: keyed } = sectionOf(spec, 'link-color')!
  expect(keyed[0]?.strong).toBe('links by depth')
  expect(chipsOf(keyed).map(chip => chip.text)).toEqual([
    'under 2',
    '2 to under 4',
    '4 or more',
  ])
  expect(plainLinks(spec).map(curve => curve.color)).toEqual(
    expect.arrayContaining(chipsOf(keyed).map(chip => chip.ink)),
  )
})

test('link opacity by a field keys a bar of link ink faded as the links are drawn', () => {
  const spec: GraphSpec = {
    links: { encoding: { opacity: { field: 'depth' } } },
  }
  const [entry] = sectionOf(spec, 'opacity')!.entries
  expect(entry).toMatchObject({
    key: 'link-opacity',
    text: 'link opacity by depth',
    under: '1 to 4',
  })
  const inks = stopInks(entry)
  const drawnInks = plainLinks(spec).map(curve => onPaper(curve.color))
  expect(drawnInks).toContain(inks[0])
  expect(drawnInks).toContain(inks.at(-1))
  expect(inks.at(-1)).toBe(onPaper(EDGE_DEFAULT_COLOR))
})

test('node opacity by a field keys a bar of node ink faded as the nodes are drawn, and by lifted keys none', () => {
  const spec: GraphSpec = {
    nodes: { encoding: { opacity: { field: 'length' } } },
  }
  const [entry] = sectionOf(spec, 'opacity')!.entries
  expect(entry).toMatchObject({
    key: 'node-opacity',
    text: 'node opacity by length',
    under: '2 bp to 6 bp',
  })
  const inks = stopInks(entry)
  const { batch } = drawn(DEEP, { spec })
  const strokeOf = (name: string) =>
    batch.nodeStrokes[batch.nodeStrokeRuns.get(`${name}+`)!.start]!.color
  expect(inks[0]).toBe(onPaper(strokeOf('v2')))
  expect(inks.at(-1)).toBe(onPaper(strokeOf('a1')))
  expect(
    sectionOf(
      { nodes: { encoding: { opacity: { field: 'lifted' } } } },
      'opacity',
    ),
  ).toBeUndefined()
})

test("a deletion's width by a field keys one wedge from the thinnest skip drawn to the thickest, as wide as they are stroked", () => {
  const spec: GraphSpec = {
    deletions: { encoding: { strokeWidth: { field: 'skipped' } } },
  }
  const widths = sectionOf(spec, 'link-width')!.entries.filter(e =>
    e.key.startsWith('deletion-width'),
  )
  const skips = drawn(DEEP, { spec }).batch.edgeCurves.filter(c => c.skip)
  const px = skips.map(c => 2 * c.thickness)
  expect(widths.map(e => [e.key, e.text])).toEqual([
    ['deletion-width', 'skips 2 bp to 5 bp'],
  ])
  expect(
    widths.map(e =>
      e.swatch?.kind === 'wedge' ? [e.swatch.fromPx, e.swatch.toPx] : [],
    ),
  ).toEqual([[minOf(px), maxOf(px)]])
  expect(maxOf(px)).toBeGreaterThan(minOf(px))
  const compact = sectionOf(spec, 'link-width', { compact: true })!.entries
  expect(compact.map(e => e.text)).toEqual(['skips 2 bp to 5 bp'])
})

test("a deletion's width by a field keys no skip the fold leaves undrawn", () => {
  const spec: GraphSpec = {
    layout: { mode: 'force' },
    nodes: { encoding: { strokeWidth: { value: 18 } } },
    deletions: { encoding: { strokeWidth: { field: 'skipped' } } },
  }
  const { batch } = drawn(DEEP, { spec })
  const skips = batch.edgeCurves.filter(c => c.skip)
  const widths = sectionOf(spec, 'link-width')!.entries.filter(e =>
    e.key.startsWith('deletion-width'),
  )
  expect(batch.collapsed?.sites.some(s => s.nodes.length === 0)).toBe(true)
  expect(widths.map(e => [e.key, e.text])).toEqual([
    ['deletion-width', 'skips 5 bp'],
  ])
  expect(
    widths.map(e => (e.swatch?.kind === 'width' ? e.swatch.px : 0)),
  ).toEqual([2 * skips[0]!.thickness])
})

test("a deletion's width by depth keys its skips by the walks that take them, in the thickness rows' words", () => {
  const spec: GraphSpec = {
    deletions: { encoding: { strokeWidth: { field: 'depth' } } },
  }
  const widthTexts = (compact: boolean) =>
    sectionOf(spec, 'link-width', { compact })!
      .entries.filter(e => e.key.startsWith('deletion-width'))
      .map(e => e.text)
  expect(widthTexts(false).length).toBeGreaterThan(0)
  for (const text of [...widthTexts(false), ...widthTexts(true)]) {
    expect(text).toMatch(/^skip, (\d+ to )?\d+ walks?$/)
  }
})

test("a channel's legend titles its key, its descending order reverses it, and its scale's names name its domain's values", () => {
  const opacityOf = (opacity: GraphSpec['links']) =>
    sectionOf({ links: opacity }, 'opacity')!.entries
  const [plain] = opacityOf({ encoding: { opacity: { field: 'depth' } } })
  const [titled] = opacityOf({
    encoding: { opacity: { field: 'depth', legend: { title: 'Walks' } } },
  })
  expect(titled?.text).toBe('Walks')
  const [descending] = opacityOf({
    encoding: { opacity: { field: 'depth', legend: { descending: true } } },
  })
  expect(descending?.under).toBe('4 to 1')
  expect(stopInks(descending)).toEqual(stopInks(plain).toReversed())
  const [named] = opacityOf({
    encoding: {
      opacity: { field: 'depth', scale: { names: ['rare', 'common'] } },
    },
  })
  expect(named?.under).toBe('rare to common')
  const widths = sectionOf(
    {
      deletions: {
        encoding: {
          strokeWidth: { field: 'skipped', legend: { title: 'Skips' } },
        },
      },
    },
    'link-width',
  )!.entries
  expect(widths[0]).toMatchObject({
    text: 'skips 2 bp to 5 bp',
    strong: 'Skips',
  })
})

test('the key rounds the bound folded sites are under up to two figures, so it stays true of each', () => {
  expect(
    [
      [1, 0, 3],
      [3, 0, 2557],
      [23, 4, 10_243],
      [2, 1, 100_001],
    ].map(([sites = 0, common = 0, bp = 0]) =>
      foldedSitesText(sites, common, bp),
    ),
  ).toEqual([
    '1 variant under 3 bp hidden',
    '3 variants under 2.6 kb hidden',
    '23 variants under 11 kb hidden, 4 in most haplotypes',
    '2 variants under 110 kb hidden, 1 in most haplotypes',
  ])
})

// A walk lifted in the cut but drawn wholly outside the pane is not keyed:
// every key row names a mark the reader can see. a1 is alt's alone
test('a lifted walk is keyed only where a stroke of its lane meets the view', () => {
  const lift = lifting(graph, [REF, ALT])
  const { layout, batch } = drawn(graph, { lift })
  const a1 = graph.nodes.find(n => n.name === 'a1')!.id
  const walkRows = (view?: Bounds) =>
    graphKey(graph, layout, {
      lift,
      spec: sceneSpec(graph, { lift }),
      marks: drawnMarks([batch], view),
    })
      .find(section => section.id === 'walks')
      ?.entries.map(entry => entry.key)
  expect(walkRows()).toEqual([`walk-${REF}`, `walk-${ALT}`])
  expect(walkRows(middleOf(layout, a1))).toEqual([`walk-${ALT}`])
})

test('the key counts the haplotypes that break off inside the drawing once each, places them, and gives what the graph lacks of them', () => {
  const off = (haplotype: string, at: number, missingBp: number) => ({
    haplotype,
    at,
    missingBp,
  })
  const near = [
    off('A#1', 2_645_016, 10_072),
    off('B#1', 2_652_016, 319_765),
    off('C#1', 2_655_368, 20_000),
  ]
  expect(breaksText(near, 82_731)).toBe(
    '3 haplotypes break off near 2.65 Mb: 10.1–320 kb of each is left out',
  )
  expect(breaksText(near.slice(1, 2), 82_731)).toBe(
    '1 haplotype breaks off near 2.65 Mb: 320 kb of it is left out',
  )
  expect(breaksText([...near, off('A#1', 2_671_000, 12_000)], 82_731)).toBe(
    '3 haplotypes break off between 2.65 and 2.67 Mb: 10.1–320 kb of each is left out',
  )
})

test('the key counts the haplotypes with a gap in their assembly in view, once each, and says nothing where the view holds none', () => {
  const { refName } = SMALL.nodes[0]!.stable!
  const gap = (haplotype: string, at: number) => ({
    haplotype,
    refName,
    start: at,
    end: at,
  })
  const stopped: Graph = {
    ...SMALL,
    threadFold: {
      belowBp: 8,
      haplotypes: 3,
      walks: 3,
      stepless: 0,
      departing: [],
      gaps: [
        gap('A#1', 100),
        gap('A#1', 300),
        gap('B#1', 200),
        gap('C#1', 1700),
      ],
    },
  }
  const { layout, batch } = drawn(stopped, smallSites())
  const line = (view?: Bounds) =>
    graphKey(stopped, layout, {
      spec: sceneSpec(stopped),
      marks: drawnMarks([batch], view),
    })
      .flatMap(s => s.entries.map(e => e.text))
      .filter(text => text.includes('assembly'))
  const from = (minX: number, maxX: number) =>
    line({ minX, maxX, minY: -1000, maxY: 1000 })
  expect(line()).toEqual(['3 haplotypes have a gap in their assembly here'])
  expect(from(50, 350)).toEqual([
    '2 haplotypes have a gap in their assembly here',
  ])
  expect(from(1650, 1750)).toEqual([
    '1 haplotype has a gap in its assembly here',
  ])
  expect(from(900, 1600)).toEqual([])
})
