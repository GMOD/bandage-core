import { deletionDrawing, deletionEdges } from './deletionEdges'
import { drawnMarks, graphKey } from './graphKey'
import { drawingBounds, fitTransform } from './pipeline'
import { buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { read } from './renderer/inversionWindows.fixture'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { curvePointAt } from './util/geometry'
import { maxOf, minOf } from './util/minMax'
import { axisScaleOf } from './viewport'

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
  return { turns, strays, key, graph }
}

test('under stress each link turning FLNA-EMD round stands clear of the band, the one into the stretch over it and the one out under', () => {
  const { turns, strays } = unlit('flna')
  expect(turns).toHaveLength(2)
  expect(minOf(strays)).toBeLessThan(-15)
  expect(maxOf(strays)).toBeGreaterThan(15)
  expect(turns.every(t => t.turnArc)).toBe(true)
})

test('under stress the key names the lifted turn, in link ink, only where one is drawn', () => {
  const rows = unlit('flna')
    .key.filter(section => section.id === 'turns')
    .flatMap(section => section.entries)
  expect(rows.map(row => [row.text, row.swatch?.kind])).toEqual([
    ['turns to read GRCh38 chrX backwards', 'turn'],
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
