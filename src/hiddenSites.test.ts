import { foldGraph } from '@jbrowse/graph-fold'

import { deletionDrawing, deletionEdges } from './deletionEdges'
import { foldedCut } from './foldedCut'
import { NOT_EVERY_CHANGE, drawnMarks, graphKey } from './graphKey'
import { polylinePointAt } from './layout/mergeRuns'
import { layoutModeByValue } from './layoutModes'
import { placedHiddenSites } from './levelOfDetail'
import { drawingBounds, fitTransform, loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { threadFoldInput } from './threadFold'
import { axisScaleOf } from './viewport'

import type { GraphSpec } from './grammar/spec'
import type { GraphKeyOptions } from './graphKey'
import type { Bounds } from './pipeline'
import type { Graph, LayoutResult, NodeSegment } from './types'

// A reference of 18 segments of 500 bp over chr1:0-9000, each joined to the
// next, with a 10 bp allele between two of them at each of `sites` bp
const reference = (sites: readonly number[]) => [
  'H\tVN:Z:1.0\twb:i:1',
  ...Array.from(
    { length: 18 },
    (_, k) => `S\tr${k}\t*\tLN:i:500\tSN:Z:chr1\tSO:i:${500 * k}\tSR:i:0`,
  ),
  ...Array.from({ length: 17 }, (_, k) => `L\tr${k}\t+\tr${k + 1}\t+\t0M`),
  ...sites.flatMap(bp => [
    `S\ti${bp}\t*\tLN:i:10\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1`,
    `L\tr${bp / 500 - 1}\t+\ti${bp}\t+\t0M`,
    `L\ti${bp}\t+\tr${bp / 500}\t+\t0M`,
  ]),
]

// Without walks: ten alleles, and a link from r4 to r8 skipping 2,500-4,000,
// all folded under 2 kb. By thirds of the reference the first holds two
// alleles, the second three and the third five, and the skip straddles the
// first two
const WALKLESS_SITES = [
  500, 1500, 3500, 4500, 5000, 6500, 7000, 7500, 8000, 8500,
]
const walkless = () =>
  foldedCut(
    loadGraph(
      [...reference(WALKLESS_SITES), 'L\tr4\t+\tr8\t+\t0M'].join('\n'),
      'toy',
    ),
    2000,
    { region: { start: 0, end: 9000 } },
  ).graph

// With walks: eight alleles, each carried by the haplotypes listed, of the
// five the fold counts with the reference's; a site three or four carry is
// in most haplotypes
const CARRIED: [number, string[]][] = [
  [500, ['HG1', 'HG2', 'HG3']],
  [1500, ['HG1']],
  [3500, ['HG1', 'HG2', 'HG3', 'HG4']],
  [4500, ['HG1', 'HG2', 'HG4']],
  [5500, ['HG2']],
  [6500, ['HG3']],
  [7000, ['HG4']],
  [7500, ['HG1', 'HG2', 'HG3']],
]
const walkOf = (sample: string) =>
  Array.from({ length: 18 }, (_, k) =>
    CARRIED.some(
      ([bp, carriers]) => bp === 500 * k && carriers.includes(sample),
    )
      ? `>i${500 * k}>r${k}`
      : `>r${k}`,
  ).join('')
const walkedGraph = () =>
  loadGraph(
    [
      ...reference(CARRIED.map(([bp]) => bp)),
      `W\tGRCh38\t0\tchr1\t0\t9000\t${walkOf('GRCh38')}`,
      ...['HG1', 'HG2', 'HG3', 'HG4'].map(
        sample => `W\t${sample}\t1\tchr1\t0\t*\t${walkOf(sample)}`,
      ),
    ].join('\n'),
    'toy',
    { referencePath: 'GRCh38#0#chr1' },
  )
const walked = () => foldedCut(walkedGraph(), 500).graph

// The drawing a host paints at a 600 px fit, in the ordered layout unless
// `layout` is given
function drawn(graph: Graph, spec: GraphSpec = {}, given?: LayoutResult) {
  const layout = given ?? layoutModeByValue('ordered').run(graph, undefined)!
  const fit = fitTransform(drawingBounds(layout, {}), 600, 300, false)!
  const resolved = drawnSpec(graph, { layout: { mode: 'ordered' }, ...spec })
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      layout,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: resolved,
    axis: axisScaleOf(fit.scale, false),
  })
  return { layout, batch, spec: resolved }
}

// The layout x of reference position `bp` on the drawn reference node
// holding it, each drawn along the reference
function xAt(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  bp: number,
) {
  const node = graph.nodes.find(
    n =>
      n.stable?.rank === 0 &&
      n.stable.start <= bp &&
      bp <= n.stable.start + n.length,
  )!
  return polylinePointAt(
    positions[node.id]!,
    (bp - node.stable!.start) / node.length,
  ).x
}

// The view over reference positions `from` to `to`, however high
const viewOver = (
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  from: number,
  to: number,
): Bounds => ({
  minX: xAt(graph, positions, from),
  maxX: xAt(graph, positions, to),
  minY: -1e9,
  maxY: 1e9,
})

// The key's line saying what is hidden, for the drawing's batches in `view`
function hiddenLine(
  graph: Graph,
  { layout, batch, spec }: ReturnType<typeof drawn>,
  view?: Bounds,
  o: Partial<GraphKeyOptions> = {},
  batches = [batch],
) {
  const lines = graphKey(graph, layout, {
    spec,
    marks: drawnMarks(batches, view),
    ...o,
  })
    .flatMap(section => section.entries.map(e => e.text))
    .filter(text => text.includes('hidden') || text === NOT_EVERY_CHANGE)
  return lines.length > 0 ? lines.join(' | ') : undefined
}

// The hosted HPRC fold10000 tier at chr1:1-30 Mb, cut over chr1:0-50,331,648,
// said "103 variants under 250 kb hidden", every site the fold hid in the
// cut, where 88 lie in the view
test('without walks, the line counts the sites the fold hid where the reference they lie on is drawn in view, a site straddling its edge too', () => {
  const graph = walkless()
  expect(graph.nodes.every(n => n.stable?.rank === 0)).toBe(true)
  expect(
    graph.hiddenSites!.toSorted((a, b) => a.start - b.start || a.end - b.end),
  ).toEqual([
    { refName: 'chr1', start: 500, end: 500 },
    { refName: 'chr1', start: 1500, end: 1500 },
    { refName: 'chr1', start: 2500, end: 4000 },
    ...WALKLESS_SITES.slice(2).map(bp => ({
      refName: 'chr1',
      start: bp,
      end: bp,
    })),
  ])
  const drawing = drawn(graph)
  const positions = drawing.layout.nodePositions
  const line = (from: number, to: number) =>
    hiddenLine(graph, drawing, viewOver(graph, positions, from, to))
  expect(hiddenLine(graph, drawing)).toBe('11 variants under 2 kb hidden')
  // a third each: the skip from 2,500 to 4,000 meets the first two
  expect(line(0, 3000)).toBe('3 variants under 2 kb hidden')
  expect(line(3000, 6000)).toBe('4 variants under 2 kb hidden')
  expect(line(6000, 9000)).toBe('5 variants under 2 kb hidden')
  // the skip alone, its two ends outside
  expect(line(3000, 3400)).toBe('1 variant under 2 kb hidden')
  // no site, and no line
  expect(line(5100, 6400)).toBeUndefined()
})

test('with small sites drawn as nodes, the line still counts the sites the fold hid in view', () => {
  const graph = walkless()
  const drawing = drawn(graph, { sites: { small: { show: true } } })
  expect(drawing.batch.collapsed?.sites).toEqual([])
  const positions = drawing.layout.nodePositions
  expect(hiddenLine(graph, drawing, viewOver(graph, positions, 0, 3000))).toBe(
    '3 variants under 2 kb hidden',
  )
  expect(hiddenLine(graph, drawing)).toBe('11 variants under 2 kb hidden')
})

test('a thread fold counts the sites it merged where the reference they lie on is drawn in view, and those most haplotypes carry among them', () => {
  const graph = walked()
  expect(graph.threadFold?.belowBp).toBe(500)
  expect(graph.hiddenSites).toEqual(
    CARRIED.map(([bp, carriers]) => ({
      refName: 'chr1',
      start: bp,
      end: bp,
      common: carriers.length >= 3,
    })),
  )
  const drawing = drawn(graph)
  const positions = drawing.layout.nodePositions
  const line = (from: number, to: number) =>
    hiddenLine(graph, drawing, viewOver(graph, positions, from, to))
  expect(hiddenLine(graph, drawing)).toBe(
    '8 variants under 500 bp hidden, 4 in most haplotypes',
  )
  expect(line(0, 3000)).toBe(
    '2 variants under 500 bp hidden, 1 in most haplotypes',
  )
  expect(line(3000, 6000)).toBe(
    '3 variants under 500 bp hidden, 2 in most haplotypes',
  )
  expect(line(6000, 9000)).toBe(
    '3 variants under 500 bp hidden, 1 in most haplotypes',
  )
  expect(line(1600, 3400)).toBeUndefined()
})

test("with no view, a thread fold's line counts every site graph-fold merged, each placed on the drawn reference", () => {
  const graph = walkedGraph()
  const read = threadFoldInput(graph, 500)
  if (read.reason !== undefined) {
    throw new Error(read.reason)
  }
  const fold = foldGraph(read.nodes, read.tracks, {
    threshold: 500,
    referenceRevisits: read.referenceRevisits,
    ends: read.ends,
  })
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  expect(fold.mergedSites).toHaveLength(CARRIED.length)
  const folded = walked()
  const { batch } = drawn(folded)
  expect(batch.hiddenSites).toHaveLength(fold.mergedSites.length)
  expect(drawnMarks([batch]).hiddenSites.size).toBe(fold.mergedSites.length)
})

test("facet panels' batches count each site once", () => {
  for (const graph of [walkless(), walked()]) {
    const drawing = drawn(graph)
    const once = drawnMarks([drawing.batch]).hiddenSites
    const twice = drawnMarks([drawing.batch, drawing.batch]).hiddenSites
    expect(twice).toEqual(once)
    expect(
      hiddenLine(graph, drawing, undefined, {}, [drawing.batch, drawing.batch]),
    ).toBe(hiddenLine(graph, drawing))
  }
})

// a coarse tier was folded when it was built and keeps no record of what it
// folded, so neither a count nor a size of what is hidden there holds: at
// chr15:23.29 Mb on the hosted HPRC fold10000 tier "Variants < 440 kb hidden"
// stood over haplotypes 501 to 556 kb longer than GRCh38. The line says only
// that not every change is drawn, wherever the view is
test('on a cut of a coarse tier the line states neither a number nor a size', () => {
  const graph = walkless()
  const drawing = drawn(graph)
  const positions = drawing.layout.nodePositions
  for (const view of [
    undefined,
    viewOver(graph, positions, 0, 3000),
    viewOver(graph, positions, 5100, 6400),
  ]) {
    expect(hiddenLine(graph, drawing, view, { coarseTier: true })).toBe(
      'Not every change is drawn at this zoom',
    )
  }
})

// A cut whose fold also kept the largest site in each column keys what it
// hides as any coarse cut does: at chr8:38.4-40.4 Mb the fold left out
// nothing, where "crowded ones are thinned out" stood. Every site it left out
// shares its column with a site it drew
test('on a cut of a coarse tier its fold picked, the line states neither a number nor a size, and every site the fold hid shares its column with one drawn', () => {
  const columnBp = 3000
  const picked = foldedCut(
    loadGraph(
      [...reference(WALKLESS_SITES), 'L\tr4\t+\tr8\t+\t0M'].join('\n'),
      'toy',
    ),
    2000,
    { region: { start: 0, end: 9000 }, pick: { columnBp, rereadSpanBp: 0 } },
  ).graph
  expect(
    hiddenLine(picked, drawn(picked), undefined, { coarseTier: true }),
  ).toBe(NOT_EVERY_CHANGE)
  const graph = walkless()
  expect(hiddenLine(graph, drawn(graph), undefined, { coarseTier: true })).toBe(
    NOT_EVERY_CHANGE,
  )
  // the columns the drawn sites lie in: each link off the reference, by
  // where it lands, and each link skipping reference, by its first end. A
  // site the fold hid competed in the column its longest allele lands in,
  // which lies in its span
  const column = (at: number) => Math.floor(at / columnBp)
  const unaccompanied = (cut: Graph) => {
    const byId = new Map(cut.nodes.map(n => [n.id, n]))
    const onReference = (id: string) => byId.get(id)?.stable?.rank === 0
    const drawnColumns = new Set(
      cut.edges.flatMap(({ from, to, fromStrand, toStrand }) => {
        const a = byId.get(from)!
        const b = byId.get(to)!
        const leaves = a.stable!.start + (fromStrand === '-' ? 0 : a.length)
        const enters = b.stable!.start + (toStrand === '-' ? b.length : 0)
        return onReference(from) && onReference(to)
          ? leaves === enters
            ? []
            : [column(Math.min(leaves, enters))]
          : onReference(from)
            ? [column(leaves)]
            : onReference(to)
              ? [column(enters)]
              : []
      }),
    )
    return (cut.hiddenSites ?? []).filter(
      site =>
        !Array.from(
          { length: column(site.end) - column(site.start) + 1 },
          (_, k) => column(site.start) + k,
        ).some(c => drawnColumns.has(c)),
    )
  }
  expect(picked.hiddenSites!.length).toBeGreaterThan(0)
  expect(unaccompanied(picked)).toEqual([])
  // the same fold without the pick hides sites alone in their columns
  expect(unaccompanied(graph).length).toBeGreaterThan(0)
})

// At chr1:1-30 Mb on the hosted HPRC fold10000 tier the fold hid both links
// of the inversion of 13,104,252-13,122,521, and the key counted two variants.
// Here r1 and r2 are inverted, joined by r0+ to r2- and r1- to r3+, and a
// link from r0 to r3 deletes them, all under 500 bp
const INVERTED = [
  'H\tVN:Z:1.0\twb:i:1',
  'S\tr0\t*\tLN:i:500000\tSN:Z:chr1\tSO:i:0\tSR:i:0',
  'S\tr1\t*\tLN:i:100\tSN:Z:chr1\tSO:i:500000\tSR:i:0',
  'S\tr2\t*\tLN:i:100\tSN:Z:chr1\tSO:i:500100\tSR:i:0',
  'S\tr3\t*\tLN:i:500000\tSN:Z:chr1\tSO:i:500200\tSR:i:0',
  'L\tr0\t+\tr1\t+\t0M',
  'L\tr1\t+\tr2\t+\t0M',
  'L\tr2\t+\tr3\t+\t0M',
  'L\tr0\t+\tr2\t-\t0M',
  'L\tr1\t-\tr3\t+\t0M',
  'L\tr0\t+\tr3\t+\t0M',
].join('\n')

test('the two links of an inversion count as one site, and a deletion of the same stretch as another, whether the fold hid them or the drawing collapses them', () => {
  const graph = foldedCut(loadGraph(INVERTED, 'toy'), 500, {
    region: { start: 0, end: 1_000_200 },
  }).graph
  expect(graph.hiddenSites).toEqual([
    { refName: 'chr1', start: 500_000, end: 500_200 },
    { refName: 'chr1', start: 500_000, end: 500_200 },
  ])
  expect(hiddenLine(graph, drawn(graph))).toBe('2 variants under 500 bp hidden')
  // unfolded, the drawing collapses the deletion, 200 bp of a megabase over
  // 600 px, and draws the inversion's links, which turn strand and skip
  // nothing, so it counts the inversion as no site, let alone two
  const unfolded = loadGraph(INVERTED, 'toy')
  const drawing = drawn(unfolded)
  expect(drawing.batch.collapsed?.sites.map(site => site.edges.length)).toEqual(
    [1],
  )
  expect(hiddenLine(unfolded, drawing)).toMatch(/^1 variant under .+ hidden$/)
})

// The reference of `graph` laid along a U: out along y = 0 to 4,000 bp, up
// to 5,000, and back along y = 1,000, one layout unit a bp
function bentBack(graph: Graph): LayoutResult {
  const at = (bp: number) =>
    bp <= 4000
      ? { x: bp, y: 0 }
      : bp <= 5000
        ? { x: 4000, y: bp - 4000 }
        : { x: 4000 - (bp - 5000), y: 1000 }
  const nodePositions: Record<string, NodeSegment[]> = {}
  for (const node of graph.nodes) {
    const start = node.stable!.start
    const end = start + node.length
    nodePositions[node.id] = [
      start,
      ...[4000, 5000].filter(corner => corner > start && corner < end),
      end,
    ].map(at)
  }
  return { nodePositions, stranded: true }
}

test('in a force layout the reference bent back on itself places each site along its own line, so a view over both arms counts the sites on each', () => {
  const graph = walkless()
  const drawing = drawn(graph, { layout: { mode: 'force' } }, bentBack(graph))
  // x 0-1,600 holds 0-1,600 bp out and 7,400-9,000 bp back
  const view = { minX: 0, maxX: 1600, minY: -10, maxY: 1010 }
  expect(hiddenLine(graph, drawing, view)).toBe('5 variants under 2 kb hidden')
  // the turn, 4,000 to 5,000 bp, at x 4,000, by 4,400 to 4,600 bp: 4,500
  expect(
    hiddenLine(graph, drawing, {
      minX: 3990,
      maxX: 4010,
      minY: 400,
      maxY: 600,
    }),
  ).toBe('1 variant under 2 kb hidden')
})

// a, b and c over chr1:0-3000, b read against the reference, as a path
// anchoring it says with `strand: '-'`, and one site hidden at 1,100 bp,
// 100 bp along b by the reference and 900 bp along it by its own sequence
function readReversed(): Graph {
  const graph = loadGraph(
    [
      'S\ta\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:0\tSR:i:0',
      'S\tb\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:1000\tSR:i:0',
      'S\tc\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:2000\tSR:i:0',
      'L\ta\t+\tb\t-\t0M',
      'L\tb\t-\tc\t+\t0M',
    ].join('\n'),
    'toy',
  )
  return {
    ...graph,
    nodes: graph.nodes.map(node =>
      node.name === 'b'
        ? { ...node, stable: { ...node.stable!, strand: '-' } }
        : node,
    ),
    variantFold: { belowBp: 500 },
    hiddenSites: [{ refName: 'chr1', start: 1100, end: 1100 }],
  }
}

test("a reference node read reversed in a stranded layout places a site from the node's own start, which is the reference's end", () => {
  const graph = readReversed()
  // each node laid from its own start to its end, left to right
  const positions = Object.fromEntries(
    graph.nodes.map((node, k) => [
      node.id,
      [
        { x: 1000 * k, y: 0 },
        { x: 1000 * (k + 1), y: 0 },
      ],
    ]),
  )
  const counted = (stranded: boolean, minX: number, maxX: number) =>
    drawnMarks(
      [
        {
          edgeCurves: [],
          nodeStrokes: [],
          hiddenSites: placedHiddenSites(graph, positions, stranded),
        },
      ],
      { minX, maxX, minY: -1, maxY: 1 },
    ).hiddenSites.size
  expect(graph.nodes.find(n => n.name === 'b')?.id).toBe('b+')
  expect([counted(true, 1800, 2000), counted(true, 1000, 1200)]).toEqual([1, 0])
  // where every node runs along the reference, as in the anchored layouts
  expect([counted(false, 1800, 2000), counted(false, 1000, 1200)]).toEqual([
    0, 1,
  ])
})
