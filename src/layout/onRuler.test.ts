import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { hostedRuns } from '../../test_data/hosted/hostedTables'
import { isBackbone } from '../anchoredNodes'
import { layoutEngine } from '../layoutEngines'
import { forceLayout, layoutExtent } from '../pipeline'
import { foldThreadRuns } from '../threadFoldRuns'

import type { Graph, LayoutResult } from '../types'

// three reference nodes of 40, 1 and 59 kb and what hangs off them
function threeNodes(
  off: { id: string; length: number; from: string; to: string }[],
): Graph {
  return {
    name: 'g',
    nodes: [
      ...[
        { id: 'r1+', start: 0, length: 40_000 },
        { id: 'r2+', start: 40_000, length: 1000 },
        { id: 'r3+', start: 41_000, length: 59_000 },
      ].map(({ start, ...node }) => ({
        ...node,
        name: node.id,
        depth: 1,
        stable: { refName: 'chr1', start, rank: 0 },
      })),
      ...off.map(({ id, length }) => ({ id, name: id, length, depth: 1 })),
    ],
    edges: [
      { from: 'r1+', to: 'r2+' },
      { from: 'r2+', to: 'r3+' },
      ...off.flatMap(({ id, from, to }) => [
        { from, to: id },
        { from: id, to },
      ]),
    ],
  }
}

const PX_PER_BP = 0.01
const HEIGHT_PX = 300

const laidOn = (graph: Graph, refName: string | undefined) =>
  forceLayout(
    graph,
    { layout: { mode: 'force', engine: 'stress' } },
    layoutEngine,
    {
      width: 1000,
      height: 380,
      ruler: {
        refName,
        start: 0,
        end: 100_000,
        pxPerBp: PX_PER_BP,
        heightPx: HEIGHT_PX,
      },
    },
  )

async function onRuler(graph: Graph, start = 0, end = 100_000) {
  const { result } = await forceLayout(
    graph,
    { layout: { mode: 'force', engine: 'stress' } },
    layoutEngine,
    {
      width: 1000,
      height: 380,
      ruler: { start, end, pxPerBp: PX_PER_BP, heightPx: HEIGHT_PX },
    },
  )
  return result
}

const lengthOf = (line: { x: number; y: number }[]) =>
  line
    .slice(1)
    .reduce(
      (sum, p, i) => sum + Math.hypot(p.x - line[i]!.x, p.y - line[i]!.y),
      0,
    )

// the bp the drawing puts each reference node's two ends at, and their own
const endsOf = (graph: Graph, { nodePositions, ruled }: LayoutResult) =>
  graph.nodes.filter(isBackbone).map(({ id, stable, length }) => {
    const line = nodePositions[id]!
    const bp = (x: number) => Math.round(ruled!.origin + x / ruled!.unit)
    return {
      drawn: [bp(line[0]!.x), bp(line.at(-1)!.x)],
      own: [stable.start, stable.start + length],
    }
  })

async function expectAtItsBases(graph: Graph, start?: number, end?: number) {
  const ends = endsOf(graph, await onRuler(graph, start, end))
  expect(ends.map(e => e.drawn)).toEqual(ends.map(e => e.own))
}

const compressedOnRuler = async (graph: Graph) => {
  const { result } = await forceLayout(
    graph,
    { layout: { mode: 'force', engine: 'stress', spread: 'compress' } },
    layoutEngine,
    {
      width: 1000,
      height: 380,
      ruler: {
        refName: 'chr1',
        start: 0,
        end: 100_000,
        pxPerBp: PX_PER_BP,
        heightPx: HEIGHT_PX,
      },
    },
  )
  return result
}

test('compress leaves lengths to the ruler and says nothing of them, unless another contig, which it still compresses, is drawn', async () => {
  const graph = threeNodes([
    { id: 'loop+', length: 30_000, from: 'r1+', to: 'r3+' },
  ])
  const result = await compressedOnRuler(graph)
  const ends = endsOf(graph, result)
  expect(ends.map(e => e.drawn)).toEqual(ends.map(e => e.own))
  expect(result.compressed).toBeUndefined()

  const other = {
    id: 'c9+',
    name: 'c9+',
    length: 50_000,
    depth: 1,
    stable: { refName: 'chr9', start: 0, rank: 0 },
  }
  const both = {
    ...graph,
    nodes: [...graph.nodes, other],
    edges: [...graph.edges, { from: 'r3+', to: 'c9+' }],
  }
  expect((await compressedOnRuler(both)).compressed).toBe(true)
})

test('each reference node goes from its first bp to its last, level, however few its bases', async () => {
  const graph = threeNodes([])
  await expectAtItsBases(graph)
  const { nodePositions } = await onRuler(graph)
  for (const { id } of graph.nodes) {
    const line = nodePositions[id]!
    expect(line.every(p => Math.abs(p.y - line[0]!.y) < 1e-9)).toBe(true)
  }
})

// Mouse chr9:75,005,952-75,202,560, Myo5a's dilute, as the track cuts it for a
// view of 60 kb. PWK/PhJ alone leaves the reference at the cut's last bp of it,
// with 492 bp of its own
test('mouse Myo5a: a haplotype that leaves at the last base of the reference moves none of it', async () => {
  const fold = foldThreadRuns(hostedRuns('myo5a'), 468)
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  await expectAtItsBases(fold.graph, 75_005_952, 75_202_560)
})

const away = (id: string) => ({ id, name: id, length: 3000, depth: 1 })

test('sequence that alone runs on from either end of the reference moves none of it', async () => {
  const graph = threeNodes([])
  await expectAtItsBases({
    ...graph,
    nodes: [away('before+'), ...graph.nodes, away('after+')],
    edges: [
      { from: 'before+', to: 'r1+' },
      ...graph.edges,
      { from: 'r3+', to: 'after+' },
    ],
  })
})

test('sequence that takes the place of a stretch of the reference leaves the rest at its bp', async () => {
  const graph = threeNodes([])
  const [r1, , r3] = graph.nodes
  await expectAtItsBases({
    ...graph,
    nodes: [r1!, away('instead+'), r3!],
    edges: [
      { from: 'r1+', to: 'instead+' },
      { from: 'instead+', to: 'r3+' },
    ],
  })
})

test('a loop is as long as its bases of the reference, and one too long for the height comes in to it with the rest', async () => {
  const loops = (long: number) =>
    threeNodes([
      { id: 'short+', length: 5_000, from: 'r1+', to: 'r2+' },
      { id: 'long+', length: long, from: 'r2+', to: 'r3+' },
    ])
  const px = async (long: number) => {
    const { nodePositions, ruled } = await onRuler(loops(long))
    const perUnit = PX_PER_BP / ruled!.unit
    const { minY, maxY } = layoutExtent(nodePositions)
    return {
      short: perUnit * lengthOf(nodePositions['short+']!),
      long: perUnit * lengthOf(nodePositions['long+']!),
      deep: perUnit * (maxY - minY),
    }
  }
  const low = await px(20_000)
  // 50 and 200 px of bases, and 40 to each so that one of a few bp shows, less
  // the links at its feet
  expect(low.short).toBeGreaterThan(75)
  expect(low.short).toBeLessThanOrEqual(90)
  expect(low.long - low.short).toBeGreaterThan(140)
  expect(low.long - low.short).toBeLessThan(160)
  const tall = await px(200_000)
  expect(tall.deep).toBeLessThanOrEqual(HEIGHT_PX)
  expect(tall.deep).toBeGreaterThan(HEIGHT_PX / 2)
  expect(tall.long).toBeGreaterThan(tall.short)
  expect(tall.short).toBeLessThan(low.short)
})

test('a cut with none of the reference is laid out off the ruler', async () => {
  const graph: Graph = {
    name: 'g',
    nodes: ['a+', 'b+'].map(id => ({ id, name: id, length: 100, depth: 1 })),
    edges: [{ from: 'a+', to: 'b+' }],
  }
  expect((await onRuler(graph)).ruled).toBeUndefined()
})

test("a ruler over another stretch than the graph's reference is not used", async () => {
  expect(
    (await onRuler(threeNodes([]), 500_000, 600_000)).ruled,
  ).toBeUndefined()
})

test.each(['c4', 'rhd'])(
  '%s: laid out once, at any px a bp, and the reference at its bases',
  async name => {
    const { nodes, edges } = JSON.parse(
      gunzipSync(
        readFileSync(
          new URL(`../../test_data/loops/${name}.json.gz`, import.meta.url),
        ),
      ).toString(),
    ) as { nodes: [number, number?][]; edges: [number, number, string?][] }
    const graph: Graph = {
      name,
      nodes: nodes.map(([length, start], i) => ({
        id: `${i}+`,
        name: `${i}`,
        length,
        depth: 1,
        ...(start === undefined
          ? {}
          : { stable: { refName: 'chr', start, rank: 0 } }),
      })),
      edges: edges.map(([from, to, strands = '++']) => ({
        from: `${from}+`,
        to: `${to}+`,
        fromStrand: strands[0] as '+' | '-',
        toStrand: strands[1] as '+' | '-',
      })),
    }
    const reference = graph.nodes.filter(isBackbone)
    const { start } = reference[0]!.stable
    for (const pxPerBp of [0.004, 0.016]) {
      let runs = 0
      const { result } = await forceLayout(
        graph,
        { layout: { mode: 'force', engine: 'stress' } },
        request => {
          runs++
          return layoutEngine(request)
        },
        {
          width: 1440,
          height: 600,
          ruler: { start, end: start + 90_000, pxPerBp, heightPx: 460 },
        },
      )
      expect(runs).toBe(1)
      const { origin, unit } = result.ruled!
      let worst = 0
      for (const { id, stable, length } of reference) {
        const line = result.nodePositions[id]!
        for (const [p, bp] of [
          [line[0]!, stable.start],
          [line.at(-1)!, stable.start + length],
        ] as const) {
          worst = Math.max(worst, Math.abs((bp - origin) * unit - p.x))
        }
      }
      // under a tenth of a px
      expect((worst / unit) * pxPerBp).toBeLessThan(0.1)
    }
  },
)

test('the ruler counts the contig the host names, by an alias too, though another of the reference is linked to it and longer', async () => {
  const graph = threeNodes([])
  graph.nodes.unshift({
    id: 'o+',
    name: 'o',
    length: 900_000,
    depth: 1,
    stable: { refName: 'chr9', start: 0, rank: 0 },
  })
  graph.edges.push({ from: 'r1+', to: 'o+' })
  const endOf = async (id: string, refName: string | undefined) => {
    const { nodePositions, ruled } = (await laidOn(graph, refName)).result
    return Math.round(nodePositions[id]!.at(-1)!.x / ruled!.unit)
  }
  expect(await endOf('o+', undefined)).toBe(900_000)
  for (const refName of ['chr1', '1', 'GRCh38#0#chr1']) {
    expect(await endOf('r1+', refName)).toBe(40_000)
  }
})

test('zoomed in beside an insertion of 1 Mb, the insertion takes a few hundred points and draws', async () => {
  const graph = threeNodes([
    { id: 'huge+', length: 1_000_000, from: 'r2+', to: 'r3+' },
  ])
  const { result } = await forceLayout(
    graph,
    { layout: { mode: 'force', engine: 'stress' } },
    layoutEngine,
    {
      width: 1000,
      height: 380,
      ruler: { start: 0, end: 100_000, pxPerBp: 1, heightPx: HEIGHT_PX },
    },
  )
  expect(result.nodePositions['huge+']!.length).toBeLessThan(500)
})

test('another contig linked to the end of the one the ruler counts moves none of it', async () => {
  const graph = threeNodes([])
  graph.nodes.push({
    ...away('o+'),
    stable: { refName: 'chr9', start: 0, rank: 0 },
  })
  graph.edges.push({ from: 'r3+', to: 'o+' })
  const { result } = await laidOn(graph, 'chr1')
  const ends = endsOf(graph, result).slice(0, 3)
  expect(ends.map(e => e.drawn)).toEqual(ends.map(e => e.own))
})

// each step of a pan weighs every label against every piece of every line: at
// AMY1, 6 px a piece, one took 1.5 s
test('a straight reference is a few points on a ruler, and a loop no more than its bends need', async () => {
  const graph = threeNodes([
    { id: 'loop+', length: 40_000, from: 'r2+', to: 'r3+' },
  ])
  const { nodePositions } = await onRuler(graph)
  for (const id of ['r1+', 'r2+', 'r3+']) {
    expect(nodePositions[id]!.length).toBeLessThanOrEqual(4)
  }
  // 440 px of it at 6 px a piece would be 74
  expect(nodePositions['loop+']!.length).toBeLessThan(60)
})
