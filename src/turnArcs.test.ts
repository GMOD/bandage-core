import { loadFmmm } from '@jbrowse/graph-fmmm-layout'

import { isBackbone, readsAsReference } from './anchoredNodes'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { drawnMarks, graphKey } from './graphKey'
import { drawingBounds, fitTransform, forceLayout, loadGraph } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { read } from './renderer/inversionWindows.fixture'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { SKIP_LEVEL_PX, TURN_LANE_PX } from './util/edgeCurves'
import { curvePointAt } from './util/geometry'
import { maxOf, minOf } from './util/minMax'
import { axisScaleOf } from './viewport'

import type { LayoutEngine } from './pipeline'

// FLNA-EMD on the hosted HPRC graph, folded, as the stress engine lays it
// (flna) and as FMMM does (flna-fmmm), drawn `width` by 400 with no walk lit:
// the inversion's stretch is turned by two links, one into it and one out of it
function unlit(name: string, width = 900) {
  const { graph, layout, spec: stated } = read(name)
  const fit = fitTransform(drawingBounds(layout, {}), width, 400, false)!
  const spec = drawnSpec(graph, { ...stated, walks: [] })
  const axis = axisScaleOf(fit.scale, false)
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      layout,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    axis,
  })
  const turns = batch.edgeCurves.filter(e => e.turn)
  // each turn link's farthest point off the line the reference nodes lie on,
  // in screen px, signed up the screen negative
  const bandY = (() => {
    const ys = batch.nodeStrokes.flatMap(s => s.points.map(p => p.y))
    return (minOf(ys) + maxOf(ys)) / 2
  })()
  const strays = turns.map(t => {
    const ys = t.curves.flatMap(c =>
      Array.from({ length: 33 }, (_, k) => curvePointAt(c, k / 32).y),
    )
    const low = minOf(ys) - bandY
    const high = maxOf(ys) - bandY
    return (Math.abs(low) > Math.abs(high) ? low : high) * axis.scaleY
  })
  const key = graphKey(graph, layout, {
    spec,
    marks: drawnMarks([batch]),
  })
  // each turn link's stray, as `strays` gives it, by whether it is the link
  // into the stretch, which arrives at a node read against the reference
  const nodeById = new Map(graph.nodes.map(n => [n.id, n]))
  const byLink = [...batch.edgeCurveRuns].flatMap(([ei, run]) => {
    const strokes = batch.edgeCurves.slice(run.start, run.start + run.count)
    const at = turns.indexOf(strokes.find(t => t.turn)!)
    const edge = graph.edges[ei]!
    const to = nodeById.get(edge.to)!
    return at < 0 || !isBackbone(to)
      ? []
      : [{ into: !readsAsReference(to, edge.toStrand), stray: strays[at]! }]
  })
  // the heads the turning links carry, and whether each lies on its lane's
  // flat top
  const heads = [...batch.arrowRuns].flatMap(([ei, run]) => {
    const strokes = batch.edgeCurveRuns.get(ei)
    const stroke = strokes && batch.edgeCurves[strokes.start]
    const top = stroke?.turnArc
      ? stroke.curves[Math.floor(stroke.curves.length / 2)]
      : undefined
    return top
      ? batch.arrows.slice(run.start, run.start + run.count).map(head => ({
          angle: head.angle,
          onTop:
            Math.abs(head.y - top.y0) < 1e-6 &&
            head.x > Math.min(top.x0, top.x1) &&
            head.x < Math.max(top.x0, top.x1),
        }))
      : []
  })
  return { turns, strays, byLink, heads, key, graph }
}

test('under stress the two links turning FLNA-EMD round share one lane over the band, up the screen, and nothing under it', () => {
  const { turns, strays } = unlit('flna')
  expect(turns).toHaveLength(2)
  expect(strays[0]).toBeCloseTo(-TURN_LANE_PX, 5)
  expect(strays[1]).toBeCloseTo(-TURN_LANE_PX, 5)
  expect(turns.every(t => t.turnArc)).toBe(true)
  const ends = turns.map(t =>
    [t.curves[0]!.x0, t.curves.at(-1)!.x1].sort((p, q) => p - q),
  )
  expect(ends[0]).toEqual(ends[1])
})

test('under stress the lane carries the only heads of the two links, on its flat top, pointing against the reference', () => {
  const { heads, byLink } = unlit('flna')
  expect(byLink.filter(l => l.into)).toHaveLength(1)
  expect(heads.length).toBeGreaterThan(0)
  for (const head of heads) {
    // the reference runs left to right in this window
    expect(Math.cos(head.angle)).toBeCloseTo(-1, 5)
    expect(head.onTop).toBe(true)
  }
})

test('a link stored against the reference still heads its lane against the reference', () => {
  const { heads } = unlit('chr16-20.50')
  expect(heads.length).toBeGreaterThan(0)
  for (const head of heads) {
    expect(Math.cos(head.angle)).toBeCloseTo(-1, 5)
  }
})

test('two inversions that share reference stand a level apart', () => {
  const { strays } = unlit('chr21-40.03')
  const levels = [...new Set(strays.map(s => Math.round(-s)))]
  expect(levels.sort((a, b) => a - b)).toEqual([
    TURN_LANE_PX,
    TURN_LANE_PX + SKIP_LEVEL_PX,
  ])
})

test('under stress the key names the lane, in link ink, only where one is drawn', () => {
  const rows = unlit('flna')
    .key.filter(section => section.id === 'turns')
    .flatMap(section => section.entries)
  expect(rows.map(row => [row.text, row.swatch?.kind])).toEqual([
    ['inversion', 'turn'],
  ])
})

test.each([900, 1400])(
  'under FMMM, which bends the stretch round, the turning links keep their course and no key row, %d px wide',
  width => {
    const { turns, key } = unlit('flna-fmmm', width)
    expect(turns.length).toBeGreaterThan(0)
    expect(turns.some(t => t.turnArc)).toBe(false)
    expect(key.some(section => section.id === 'turns')).toBe(false)
  },
)

const fmmm: LayoutEngine = async request => {
  const bandage = await loadFmmm()
  return {
    result: bandage.computeLayout(request.graph, request.options),
    duration: 0,
  }
}

// `count` reference nodes of `bp`, and a walk reading the middle `turned` of
// them backwards, as FMMM lays them, drawn 900 by 400 at `zoom` times the fit
async function turnedUnderFmmm(
  count: number,
  bp: number,
  turned: number,
  zoom: number,
) {
  const from = Math.floor((count - turned) / 2)
  const to = from + turned - 1
  const ids = Array.from({ length: count }, (_, i) => `r${i}`)
  const graph = loadGraph(
    [
      ...ids.map(id => `S\t${id}\t${'A'.repeat(bp)}`),
      ...ids.slice(1).map((id, i) => `L\t${ids[i]}\t+\t${id}\t+\t0M`),
      ...ids
        .slice(from + 1, to + 1)
        .map((id, i) => `L\t${id}\t-\t${ids[from + i]}\t-\t0M`),
      `L\tr${from - 1}\t+\tr${to}\t-\t0M`,
      `L\tr${from}\t-\tr${to + 1}\t+\t0M`,
      `W\tGRCh38\t0\tchr1\t0\t*\t${ids.map(id => `>${id}`).join('')}`,
      `W\talt\t1\tc\t0\t*\t${[
        ...ids.slice(0, from).map(id => `>${id}`),
        ...ids
          .slice(from, to + 1)
          .reverse()
          .map(id => `<${id}`),
        ...ids.slice(to + 1).map(id => `>${id}`),
      ].join('')}`,
    ].join('\n'),
    'turned',
  )
  const stated = { layout: { engine: 'fmmm' as const } }
  const { result: layout } = await forceLayout(graph, stated, fmmm)
  const fit = fitTransform(drawingBounds(layout, {}), 900, 400, false)!
  const spec = drawnSpec(graph, stated)
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      layout,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    axis: axisScaleOf(fit.scale * zoom, false),
  })
  const turns = batch.edgeCurves.filter(e => e.turn)
  const key = graphKey(graph, layout, { spec, marks: drawnMarks([batch]) })
  return { turns, key }
}

test.each([
  [12, 1000, 2],
  [12, 1000, 4],
  [30, 500, 6],
  [8, 5000, 2],
])(
  'under FMMM %d reference nodes of %d bp with %d read backwards keep their turning links as drawn at any zoom, and no key row',
  async (count, bp, turned) => {
    for (const zoom of [1, 2, 4, 8, 16]) {
      const { turns, key } = await turnedUnderFmmm(count, bp, turned, zoom)
      expect(turns.length).toBeGreaterThan(0)
      expect(turns.some(t => t.turnArc)).toBe(false)
      expect(key.some(section => section.id === 'turns')).toBe(false)
    }
  },
)
