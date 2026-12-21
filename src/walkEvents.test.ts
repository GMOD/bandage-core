import { stressLayout } from '@jbrowse/graph-stress-layout'

import { deletionDrawing, deletionEdges } from './deletionEdges'
import { drawnMarks, graphKey } from './graphKey'
import { layoutModeByValue } from './layoutModes'
import { drawingBounds, fitTransform, forceLayout, loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { axisScaleOf } from './viewport'
import {
  WALK_EVENT_CLUSTER,
  drawnChanges,
  walkEventLines,
  walkEventMarks,
  withWalkEvents,
} from './walkEvents'

import type { EngineRequest } from './pipeline'
import type { Graph } from './types'
import type { WalkEventRow, WalkEvents } from './walkEvents'

const CHR = 'GRCh38#0#chr1'

// A coarse tier's cut: a reference of 18 segments of 500 bp over chr1:0-9000,
// each joined to the next, and `extra` lines
const tier = (extra: string[] = [], bp = 500) =>
  loadGraph(
    [
      'H\tVN:Z:1.0\twb:i:1',
      ...Array.from(
        { length: 18 },
        (_, k) =>
          `S\tr${k}\t*\tLN:i:${bp}\tSN:Z:${CHR}\tSO:i:${bp * k}\tSR:i:0`,
      ),
      ...Array.from({ length: 17 }, (_, k) => `L\tr${k}\t+\tr${k + 1}\t+\t0M`),
      ...extra,
    ].join('\n'),
    'tier',
  )

const row = (
  leavePos: number,
  rejoinPos: number,
  ownBp: number,
  haps: number[],
  o: Partial<WalkEventRow> = {},
): WalkEventRow => ({
  leavePos,
  leaveStrand: '+',
  rejoinPos,
  rejoinStrand: '+',
  ownBp,
  missingBp: 0,
  haps,
  ...o,
})

// Every haplotype steps the reference but over 6,000-8,000, which no walk
// aligns to
const COVER = [
  { start: 0, end: 6000, haps: [0, 1, 2, 3, 4] },
  { start: 6000, end: 8000, haps: [] },
  { start: 8000, end: 9000, haps: [0, 1, 2, 3, 4] },
]

const events = (rows: WalkEventRow[]): WalkEvents => ({
  refName: CHR,
  events: rows,
  cover: COVER,
})

// Drawn at a bound of 2,000 bp: haplotypes 0 and 1 skip 1,250-3,750; at
// 5,000 haplotypes 2 and 3 add 2,400 or 2,600 bp, haplotype 2 on two rows,
// counted once.
// Each other row is one the first phase leaves out
const ROWS = [
  row(1250, 3750, 0, [0, 1]),
  row(5000, 5000, 2400, [2]),
  row(5000, 5000, 2600, [2, 3]),
  // a strand switch, and a jump back
  row(1250, 3750, 0, [4], { rejoinStrand: '-' }),
  row(1250, 3750, 0, [4], { leaveStrand: '-', rejoinStrand: '-' }),
  // over the bound by its span, its own sequence mostly bases the graph lacks
  row(2000, 4500, 3000, [4], { missingBp: 2500 }),
  // under the bound
  row(500, 1500, 1500, [4]),
  // across the stretch no walk aligns to, 2,000 of its 2,500 bp
  row(6000, 8500, 0, [4]),
]

test('a coarse cut marks each + + row of the bound or more with no lacking sequence and most of its span aligned, rows with one pair of ends together', () => {
  const marks = walkEventMarks(events(ROWS), { boundBp: 2000 })
  expect(
    marks.map(({ rows, ...mark }) => ({ ...mark, rows: rows.length })),
  ).toEqual([
    {
      refName: CHR,
      leavePos: 1250,
      rejoinPos: 3750,
      kind: 'link',
      haplotypes: 2,
      ownBp: { least: 0, most: 0 },
      rows: 1,
    },
    {
      refName: CHR,
      leavePos: 5000,
      rejoinPos: 5000,
      kind: 'node',
      haplotypes: 2,
      ownBp: { least: 2400, most: 2600 },
      rows: 2,
    },
  ])
  expect(walkEventMarks(events(ROWS), { boundBp: 3000 })).toEqual([])
  expect(
    walkEventMarks(events(ROWS), { boundBp: 2000, start: 2000 }).map(
      m => m.leavePos,
    ),
  ).toEqual([5000])
})

test('own sequence under the bound is a link and over it a node, two marks where rows at one pair of ends are of both', () => {
  const marks = walkEventMarks(
    events([row(1000, 4000, 1000, [0]), row(1000, 4000, 3500, [1, 2])]),
    { boundBp: 2000 },
  )
  expect(marks.map(m => [m.kind, m.haplotypes, m.ownBp.most])).toEqual([
    ['link', 1, 1000],
    ['node', 2, 3500],
  ])
})

test('a haplotype that steps the reference in a tile wholly between the ends does not count for the mark, and a mark none of whose haplotypes is left is not drawn', () => {
  const cover = [
    { start: 0, end: 1000, haps: [0, 1, 2] },
    { start: 1000, end: 2000, haps: [1, 2] },
    { start: 2000, end: 9000, haps: [0, 1, 2] },
  ]
  const marks = walkEventMarks(
    {
      refName: CHR,
      cover,
      events: [
        row(900, 2100, 0, [0, 1], { times: [1, 2] }),
        row(950, 2100, 0, [1, 2]),
      ],
    },
    { boundBp: 1000 },
  )
  expect(marks.map(m => [m.leavePos, m.haplotypes, m.rows[0]!.haps])).toEqual([
    [900, 1, [0]],
  ])
  expect(marks[0]!.rows[0]!.times).toEqual([1])
})

test('where more than WALK_EVENT_CLUSTER marks overlap none of them is drawn', () => {
  const fan = (n: number) =>
    Array.from({ length: n }, (_, k) => row(1000 + 100 * k, 4000 + k, 0, [k]))
  const leaves = (rows: WalkEventRow[]) =>
    walkEventMarks(events(rows), { boundBp: 2000 }).map(m => m.leavePos)
  expect(leaves(fan(WALK_EVENT_CLUSTER))).toHaveLength(WALK_EVENT_CLUSTER)
  expect(leaves(fan(WALK_EVENT_CLUSTER + 1))).toEqual([])
  expect(
    leaves([...fan(WALK_EVENT_CLUSTER + 1), row(4500, 4500, 2500, [0])]),
  ).toEqual([4500])
})

const byId = (graph: Graph) => new Map(graph.nodes.map(n => [n.id, n]))
const linkKey = (e: Graph['edges'][number]) =>
  `${e.from}${e.fromStrand}${e.to}${e.toStrand}${e.walkEvent ? ' event' : ''}`

test('the reference is cut where a mark ends inside a node, its links follow the pieces, and each mark is a link or a node of its own sequence', () => {
  const graph = withWalkEvents(tier(), events(ROWS), { boundBp: 2000 })
  const nodes = byId(graph)
  expect(
    ['r2+', 'r2+@1250', 'r7+', 'r7+@3750'].map(id => [
      nodes.get(id)?.stable?.start,
      nodes.get(id)?.length,
    ]),
  ).toEqual([
    [1000, 250],
    [1250, 250],
    [3500, 250],
    [3750, 250],
  ])
  const links = graph.edges.map(linkKey)
  expect(links).toEqual(
    expect.arrayContaining([
      'r1++r2++',
      'r2+@1250+r3++',
      'r6++r7++',
      'r7+@3750+r8++',
      'r2++r2+@1250+',
      'r7++r7+@3750+',
      'r2++r7+@3750+ event',
      `r9++walk-event:${CHR}:5000-5000+ event`,
      `walk-event:${CHR}:5000-5000+r10++ event`,
    ]),
  )
  expect(links).not.toContain('r2++r3++')
  const node = nodes.get(`walk-event:${CHR}:5000-5000`)!
  // drawn as long as its rows' median by haplotypes: 2,600 bp, the row of
  // two of the three
  expect([node.length, node.stable, node.walkEvent?.haplotypes]).toEqual([
    2600,
    undefined,
    2,
  ])
  expect(graph.nodes.filter(n => n.stable?.rank === 0)).toHaveLength(20)
})

// chr1:116-126 Mb on the hosted HPRC fold10000 tier: 137 haplotypes rejoin
// at 120,930,987, inside a segment the cut clipped at 136.4 Mb that runs on
// to 143.9 Mb
test('a node the cut clipped is cut too, its clipped end keeping where it lies in full', () => {
  const clipped = tier()
  const last = clipped.nodes.find(n => n.id === 'r17+')!
  last.unclipped = { start: 8500, length: 2000 }
  const graph = withWalkEvents(clipped, events([row(8250, 8750, 0, [0])]), {
    boundBp: 400,
  })
  const nodes = byId(graph)
  expect(
    ['r17+', 'r17+@8750'].map(id => [
      nodes.get(id)?.stable?.start,
      nodes.get(id)?.length,
      nodes.get(id)?.unclipped,
    ]),
  ).toEqual([
    [8500, 250, undefined],
    [8750, 250, { start: 8750, length: 1750 }],
  ])
  expect(graph.edges.map(linkKey)).toContain('r16++r17+@8750+ event')
})

test('a cut with no mark to draw is returned as it was, and a mark with an end off the cut is not drawn', () => {
  const graph = tier()
  expect(withWalkEvents(graph, events(ROWS), { boundBp: 5000 })).toBe(graph)
  expect(
    withWalkEvents(graph, events([row(8000, 12_000, 0, [0])]), {
      boundBp: 2000,
    }),
  ).toBe(graph)
})

test("a hover over a mark says how many haplotypes take it, their own sequence's least and most, and the reference it stands in place of", () => {
  const [node, link] = walkEventMarks(
    events([...ROWS, row(1000, 4000, 2500, [3])]),
    { boundBp: 2000 },
  )
  expect(walkEventLines(link!, 'GRCh38 chr1')).toEqual([
    '2 haplotypes skip it',
    'in place of 2,500 bp of GRCh38 chr1, chr1:1,251-3,750',
    'from the walk files',
  ])
  expect(walkEventLines(node!, 'GRCh38 chr1')).toEqual([
    '1 haplotype with 2,500 bp of their own',
    'in place of 3,000 bp of GRCh38 chr1, chr1:1,001-4,000',
    'from the walk files',
  ])
  const inserted = walkEventMarks(events(ROWS), { boundBp: 2000 })[1]!
  expect(walkEventLines(inserted, 'GRCh38 chr1')).toEqual([
    '2 haplotypes with 2,400 to 2,600 bp of their own',
    'between 5,000 and 5,001 of GRCh38 chr1',
    'from the walk files',
  ])
})

// The drawing a host paints at a 600 px fit, in the ordered layout, nodes
// coloured by their place on the reference as a track colours them
function drawn(graph: Graph) {
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const fit = fitTransform(drawingBounds(layout, {}), 600, 300, false)!
  const spec = drawnSpec(graph, {
    layout: { mode: 'ordered' },
    nodes: { encoding: { color: { field: 'position' } } },
  })
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      layout,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: byId(graph),
    spec,
    axis: axisScaleOf(fit.scale, false),
  })
  return { layout, batch, spec }
}

const keyEntries = (graph: Graph) => {
  const { layout, batch, spec } = drawn(graph)
  return graphKey(graph, layout, { spec, marks: drawnMarks([batch]) }).flatMap(
    section => section.entries,
  )
}

// two rows with the same swatch would give one ink two meanings
const swatches = (entries: ReturnType<typeof keyEntries>) =>
  entries.flatMap(e => (e.swatch ? [JSON.stringify(e.swatch)] : []))

test("the key gives a mark the row the tier prints for its shape, off the reference's path for a node and a skip for a link, and no row of its own", () => {
  const both = keyEntries(
    withWalkEvents(tier(), events(ROWS), { boundBp: 2000 }),
  )
  expect(both.map(e => e.key)).toEqual(
    expect.arrayContaining(['off', 'deletion']),
  )
  const links = keyEntries(
    withWalkEvents(tier(), events([row(1250, 3750, 0, [0, 1])]), {
      boundBp: 2000,
    }),
  )
  expect(links.map(e => e.key)).toContain('deletion')
  expect(links.map(e => e.key)).not.toContain('off')
  // beside the tier's own allele and skip, still one row for each
  const mixed = keyEntries(
    withWalkEvents(
      tier([
        `S\ta\t*\tLN:i:3000\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1`,
        'L\tr12\t+\ta\t+\t0M',
        'L\ta\t+\tr13\t+\t0M',
        'L\tr14\t+\tr16\t+\t0M',
      ]),
      events(ROWS),
      { boundBp: 2000 },
    ),
  )
  for (const entries of [both, links, mixed]) {
    expect(entries.map(e => e.key)).not.toContain('walk-event')
    const drawnSwatches = swatches(entries)
    expect(new Set(drawnSwatches).size).toBe(drawnSwatches.length)
  }
  expect(mixed.filter(e => e.key === 'off')).toHaveLength(1)
})

// chr15:23.29 Mb on the hosted HPRC tier: the cut keeps the 390 kb site whole,
// a loop site the drawing never folds, and a node of the walks' 640 kb over
// it drew the change a second time, as two more alleles
test('no mark is drawn over a change the drawing already shows: an allele of the tier of the bound or near it, a site it never folds', () => {
  const skip = [row(1250, 3750, 0, [0, 1])]
  const over = (lines: string[]) =>
    withWalkEvents(tier(lines), events(skip), { boundBp: 2000 }).edges.some(
      e => e.walkEvent,
    )
  // 2,000 bp of its own over 500 bp of the reference: 2,500 bp as the fold
  // measures it, so drawn where the marks are
  const large = [
    `S\tb\t*\tLN:i:2000\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1`,
    'L\tr3\t+\tb\t+\t0M',
    'L\tb\t+\tr5\t+\t0M',
  ]
  // 100 bp the drawing folds at a bound of 2,000 bp
  const small = [
    `S\tc\t*\tLN:i:100\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1`,
    'L\tr3\t+\tc\t+\t0M',
    'L\tc\t+\tr4\t+\t0M',
  ]
  // 100 bp leaving r3's end and arriving at r5's end, read backwards: no
  // fold takes a component meeting the reference at its ends alone
  const unfoldable = [
    `S\tu\t*\tLN:i:100\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1`,
    'L\tr3\t+\tu\t+\t0M',
    'L\tu\t+\tr5\t-\t0M',
  ]
  expect(over([])).toBe(true)
  expect(over(large)).toBe(false)
  expect(over(small)).toBe(true)
  expect(over(unfoldable)).toBe(false)
  expect(
    drawnChanges(tier(large), CHR, 2000).map(c => [c.start, c.end]),
  ).toEqual([[2000, 2500]])
  expect(drawnChanges(tier(small), CHR, 2000)).toEqual([])
  // a stretch a host names as taken
  expect(
    walkEventMarks(events(skip), {
      boundBp: 2000,
      taken: [{ start: 3750, end: 3800 }],
    }),
  ).toEqual([])
})

// chr1:120.46 Mb on the hosted HPRC tier: 136 haplotypes rejoin at
// 120,930,987 and one at 120,935,572, 4.6 kb apart at 7.2 kb a px, and all
// leave 8 bp past a node's end, which drew a piece of 4.6 kb some 25 px long
test('an end within a px of a node end, or of another end, is drawn there, the mark keeping its own breakpoints', () => {
  const graph = withWalkEvents(
    tier(),
    events([row(1004, 3750, 0, [0]), row(1250, 3755, 0, [1, 2])]),
    { boundBp: 2000, snapBp: 10 },
  )
  const ids = graph.nodes.map(n => n.id)
  expect(ids).not.toContain('r2+@1004')
  expect(ids).toContain('r7+@3755')
  expect(ids).not.toContain('r7+@3750')
  const marks = graph.edges.filter(e => e.walkEvent)
  expect(
    marks.map(e => [
      e.from,
      e.to,
      e.walkEvent!.leavePos,
      e.walkEvent!.rejoinPos,
    ]),
  ).toEqual([
    ['r1+', 'r7+@3755', 1004, 3750],
    ['r2+', 'r7+@3755', 1250, 3755],
  ])
})

// A reference of 18 segments of 50 kb, drawn 600 px wide: a node of 2,600 bp
// is under 3 px, the least a site is drawn at in the ordered layout
test('a mark is drawn at a scale that folds an allele of the tier its size', () => {
  const graph = withWalkEvents(
    tier(
      [
        `S\ta\t*\tLN:i:2600\tSN:Z:HG1#1#chr1\tSO:i:0\tSR:i:1`,
        'L\tr12+\t+\ta\t+\t0M',
        'L\ta\t+\tr13\t+\t0M',
      ].map(line => line.replace('r12+', 'r12')),
      50_000,
    ),
    events([row(250_000, 250_000, 2600, [0])]),
    { boundBp: 2000 },
  )
  const { batch } = drawn(graph)
  const folded = batch.collapsed?.nodes ?? new Set()
  expect(folded.has('a+')).toBe(true)
  expect(folded.has(`walk-event:${CHR}:250000-250000`)).toBe(false)
})

// chr1:116-126 Mb on the hosted HPRC tier: the cut of a 15.9 Mb segment where
// 136 haplotypes rejoin moved every gene name on the track 8 to 18 px, the
// pieces a link apart and the scale a mean over one run more
test("a stress layout lays the tier's reference where it lays it without the marks, a cut node's pieces end to end", async () => {
  const settings = {
    layout: { engine: 'stress' as const, spread: 'auto' as const },
  }
  const engine = (req: EngineRequest) =>
    Promise.resolve({ result: stressLayout(req), duration: 0 })
  // with an allele of 10 bp at each segment's end each segment is a run of
  // its own, and the scale the runs' mean, over its floor; without, the
  // reference is three runs, two of them starting on a piece
  const alleles = Array.from({ length: 16 }, (_, k) => [
    `S\ta${k}\t*\tLN:i:10\tSN:Z:HG1#1#chr1\tSO:i:${10 * k}\tSR:i:1`,
    `L\tr${k}\t+\ta${k}\t+\t0M`,
    `L\ta${k}\t+\tr${k + 1}\t+\t0M`,
  ]).flat()
  for (const extra of [alleles, []]) {
    const plain = tier(extra, 50_000)
    const marked = withWalkEvents(
      plain,
      {
        refName: CHR,
        cover: [{ start: 0, end: 900_000, haps: [0, 1] }],
        events: [row(212_500, 437_500, 0, [0])],
      },
      { boundBp: 100_000 },
    )
    expect(marked.nodes.map(n => n.id)).toContain('r8+@437500')
    const before = await forceLayout(plain, settings, engine)
    const after = await forceLayout(marked, settings, engine)
    const startX = (layout: typeof before, id: string) =>
      layout.result.nodePositions[id]![0]!.x
    for (const id of ['r0+', 'r3+', 'r9+', 'r17+']) {
      expect(startX(after, id)).toBeCloseTo(startX(before, id), 6)
    }
    const pieces = ['r8+', 'r8+@437500'].map(
      id => after.result.nodePositions[id]!,
    )
    expect(pieces[1]![0]!.x).toBeCloseTo(pieces[0]!.at(-1)!.x, 6)
  }
})
