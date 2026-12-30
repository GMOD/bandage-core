import { loadFmmm } from '@jbrowse/graph-fmmm-layout'

import { isBackbone, readsAsReference } from './anchoredNodes'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { turnMidpoints } from './drawnInk'
import { figureSvg } from './figure'
import { columnPick, foldedCut } from './foldedCut'
import { drawnMarks, graphKey } from './graphKey'
import { inversionLabelCandidates } from './graphLabels'
import { FIT_PADDING } from './layout/fitAssumptions'
import { keptArches } from './layout/keptArches'
import { layoutEngine } from './layoutEngines'
import { layoutModeByValue } from './layoutModes'
import { drawingBounds, fitTransform, forceLayout, loadGraph } from './pipeline'
import { EDGE_DELETION_COLOR, buildGeometry } from './renderer/GeometryBuilder'
import { layoutGeometryInputs } from './renderer/geometryInputs'
import { read } from './renderer/inversionWindows.fixture'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { laneStretch, stretchLengths, turnLanes } from './turnedStretches'
import {
  KEPT_TURN_PX,
  TURN_LEVEL_PX,
  TURN_RAIL_GAP_PX,
} from './util/edgeCurves'
import { curvePointAt } from './util/geometry'
import { maxOf, minOf } from './util/minMax'
import { axisScaleOf } from './viewport'

import type { LayoutEngine } from './pipeline'
import type { Graph, GraphEdge } from './types'
import type { BezierCurve } from './util/geometry'

// a lane's flat top among its link's curves: the level one highest up the
// screen, since a link also lies level along the band from its own foot to
// the lane's side
const topOf = (curves: readonly BezierCurve[]) =>
  curves
    .filter(c => c.y0 === c.y1 && c.cy0 === c.y0 && c.cy1 === c.y0)
    .reduce((high, c) => (c.y0 < high.y0 ? c : high))

// FLNA-EMD on the hosted HPRC graph, folded, as the stress engine lays it
// (flna) and as FMMM does (flna-fmmm), drawn `width` by 400 with no walk lit:
// the inversion's stretch is turned by two links, one into it and one out of it
function unlit(
  name: string,
  width = 900,
  hiddenEdges?: Set<number>,
  extraEdges: GraphEdge[] = [],
  given: ReturnType<typeof read> = read(name),
) {
  const { graph: read_, layout, spec: stated } = given
  const graph = { ...read_, edges: [...read_.edges, ...extraEdges] }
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
    hiddenEdges,
  })
  // a link that turns strand: its rail, or under FMMM its own course. The
  // arch a rail's link goes on by where it also skips is a stroke apart
  const turns = batch.edgeCurves.filter(e => e.turn && !e.turnSkip)
  const skipArches = batch.edgeCurves.filter(e => e.turnSkip)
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
      : [
          {
            edge: ei,
            into: !readsAsReference(to, edge.toStrand),
            stray: strays[at]!,
          },
        ]
  })
  // the heads the turning links carry, and whether each lies on its lane's
  // flat top
  const heads = [...batch.arrowRuns].flatMap(([ei, run]) => {
    const strokes = batch.edgeCurveRuns.get(ei)
    const stroke = strokes && batch.edgeCurves[strokes.start]
    const top = stroke?.turnArc ? topOf(stroke.curves) : undefined
    return top
      ? batch.arrows.slice(run.start, run.start + run.count).map(head => ({
          angle: head.angle,
          onTop:
            Math.abs(head.y - top.y0) < 1e-6 &&
            // the first one's point covers the rail's round end
            head.x > Math.min(top.x0, top.x1) - 5 / axis.scaleX &&
            head.x < Math.max(top.x0, top.x1),
        }))
      : []
  })
  // the heads of links that are no turn's, between the ends of the first rail
  const railX = turns
    .filter(t => t.turnArc)
    .slice(0, 1)
    .flatMap(t => [t.curves[0]!.x0, t.curves[0]!.x1])
  const forwardUnderRail = [...batch.arrowRuns].flatMap(([ei, run]) => {
    const strokes = batch.edgeCurveRuns.get(ei)
    const stroke = strokes && batch.edgeCurves[strokes.start]
    return stroke?.turn || railX.length < 2
      ? []
      : batch.arrows
          .slice(run.start, run.start + run.count)
          .filter(
            head =>
              head.x > minOf(railX) + 1e-6 &&
              head.x < maxOf(railX) - 1e-6 &&
              Math.cos(head.angle) > 0,
          )
  }).length
  const spots = [...turnMidpoints(batch, axis).values()]
  const labelSpots = spots.length
  const shared = spots.filter(spot => spot.shared).length
  return {
    turns,
    skipArches,
    strays,
    byLink,
    heads,
    key,
    graph,
    labelSpots,
    shared,
    forwardUnderRail,
    batch,
    axis,
  }
}

test('under stress the two links turning FLNA-EMD round share one rail along the band, over it and clear of it, that meets the band nowhere', () => {
  const { turns, strays } = unlit('flna')
  expect(turns).toHaveLength(2)
  expect(turns.every(t => t.turnArc)).toBe(true)
  // one level line each, the same line, with no side down to the band
  for (const { curves } of turns) {
    expect(curves).toHaveLength(1)
    const [rail] = curves
    expect([rail!.cy0, rail!.cy1, rail!.y1]).toEqual([
      rail!.y0,
      rail!.y0,
      rail!.y0,
    ])
  }
  const tops = turns.map(t =>
    [topOf(t.curves).x0, topOf(t.curves).x1].sort((p, q) => p - q),
  )
  expect(tops[0]).toEqual(tops[1])
  // up the screen from the band, the gap and the band's half width off its
  // middle: near it, and not on it
  for (const stray of strays) {
    expect(stray).toBeLessThan(-TURN_RAIL_GAP_PX)
    expect(stray).toBeGreaterThan(-TURN_RAIL_GAP_PX - 12)
  }
})

test('a rail carries a chevron each 60 px of it and at least one, the first at the end it is read towards', () => {
  for (const name of ['flna', 'gstt1']) {
    const { batch, axis } = unlit(name)
    const rails = batch.edgeCurves.filter(stroke => stroke.turnArc)
    const chevrons = batch.arrows.filter(head => head.chevronPx !== undefined)
    const tops = new Map(
      rails.map(({ curves, thickness }) => {
        const top = topOf(curves)
        const [lo, hi] = [Math.min(top.x0, top.x1), Math.max(top.x0, top.x1)]
        return [`${lo},${hi},${top.y0}`, { lo, hi, y: top.y0, thickness }]
      }),
    )
    let counted = 0
    for (const { lo, hi, y, thickness } of tops.values()) {
      const own = chevrons
        .filter(head => Math.abs(head.y - y) * axis.scaleY < 0.01)
        .toSorted((p, q) => p.x - q.x)
      const px = (hi - lo) * axis.scaleX
      expect(own).toHaveLength(Math.max(1, Math.round(px / 60)))
      // its point over the rail's end, and its arms past the rail's edge
      expect((lo - own[0]!.x) * axis.scaleX).toBeCloseTo(thickness * Math.SQRT2)
      expect(own[0]!.halfWidth).toBeGreaterThan(thickness)
      counted += own.length
    }
    expect(counted).toBe(chevrons.length)
  }
})

test('the lane keeps its heads where the link into the stretch is hidden', () => {
  const { graph, byLink } = unlit('flna')
  const into = byLink.find(l => l.into)!.edge
  const { heads, turns } = unlit('flna', 900, new Set([into]))
  expect(turns).toHaveLength(1)
  expect(heads.length).toBeGreaterThan(0)
  expect(graph.edges[into]).toBeDefined()
})

test('of two inversions that overlap, each keeps its own two links, whatever order the links come in', () => {
  const into1 = { lo: 100, hi: 200, into: true }
  const into2 = { lo: 120, hi: 220, into: true }
  const out2 = { lo: 120, hi: 220, into: false }
  const out1 = { lo: 100, hi: 200, into: false }
  expect(turnLanes([into1, into2, out2, out1])).toEqual([
    [into1, out1],
    [into2, out2],
  ])
})

test('a link out that also skips more reference than the stretch is long still pairs with the link in, and links that share little do not', () => {
  const into = { lo: 100, hi: 200, into: true }
  const out = { lo: 100, hi: 1000, into: false }
  expect(turnLanes([into, out])).toEqual([[into, out]])
  const apart = { lo: 190, hi: 400, into: false }
  expect(turnLanes([into, apart])).toEqual([[into], [apart]])
})

test('the two links a fold names as one inversion pair before any others', () => {
  const into = { lo: 100, hi: 200, into: true, event: 7 }
  const near = { lo: 100, hi: 200, into: false }
  const named = { lo: 150, hi: 600, into: false, event: 7 }
  expect(turnLanes([into, near, named])[0]).toEqual([into, named])
})

test('a link of an inversion that leaves part of it out joins its lane and does not shorten it', () => {
  // arabidopsis Chr4:1.61-2.78 Mb, in kb: one plant of 26 lacks 1,610-1,772
  const into = { lo: 1610, hi: 2783, into: true }
  const out = { lo: 1613, hi: 2783, into: false }
  const lacking = { lo: 1772, hi: 2804, into: false }
  const lanes = turnLanes([lacking, into, out])
  expect(lanes).toEqual([[into, out, lacking]])
  const { from, to } = laneStretch(lanes[0]!)
  expect([from.lo, to.hi]).toEqual([1613, 2783])
})

test('an inversion beside deletions keeps its two links from a longer one over it', () => {
  // rice chr4:14.47-15.33 Mb: eight haplotypes turn 14.94-15.14 and lack
  // what is each side of it, and one turns the whole
  const whole = [
    { lo: 14_471_854, hi: 15_325_593, into: true },
    { lo: 14_471_854, hi: 15_325_593, into: false },
  ]
  const into = { lo: 14_608_679, hi: 15_135_319, into: true }
  const out = { lo: 14_939_911, hi: 15_330_162, into: false }
  const lanes = turnLanes([into, ...whole, out])
  expect(lanes).toHaveLength(2)
  const { from, to } = laneStretch(lanes.find(l => l.includes(into))!)
  expect([from.lo, to.hi]).toEqual([14_939_911, 15_135_319])
})

test('a link left by a pair joins the lane it turns most of before it pairs with a link inside it', () => {
  // arabidopsis Chr5:12.32-13.05 Mb, in kb
  const into = { lo: 12_316, hi: 12_991, into: true }
  const out = { lo: 12_437, hi: 13_051, into: false }
  const beside = { lo: 12_386, hi: 12_908, into: true }
  const inside = { lo: 12_799, hi: 12_827, into: false }
  expect(turnLanes([into, beside, inside, out])).toEqual([
    [into, out, beside],
    [inside],
  ])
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

test('a rail’s head is as wide as the widest of its links asks, whichever is drawn first', () => {
  const given = read('chr21-40.03')
  const drawn = [given.graph.edges, given.graph.edges.toReversed()].map(
    edges => {
      const { batch } = unlit('chr21-40.03', 900, undefined, [], {
        ...given,
        graph: { ...given.graph, edges },
      })
      return {
        widths: batch.edgeCurves.flatMap(e => (e.turnArc ? [e.thickness] : [])),
        chevrons: batch.arrows.filter(head => head.chevronPx !== undefined),
      }
    },
  )
  const [{ widths, chevrons }, reversed] = drawn as [
    (typeof drawn)[number],
    (typeof drawn)[number],
  ]
  // one haplotype takes one of the links out
  expect(widths[0]).not.toBe(widths.at(-1))
  expect(reversed.widths).toEqual(widths.toReversed())
  expect(chevrons.length).toBeGreaterThan(0)
  expect(reversed.chevrons).toEqual(chevrons)
  for (const { halfWidth } of chevrons) {
    expect(halfWidth).toBeGreaterThan(maxOf(widths))
  }
})

test('a link stored against the reference still heads its lane against the reference', () => {
  const { heads } = unlit('chr16-20.50')
  expect(heads.length).toBeGreaterThan(0)
  for (const head of heads) {
    expect(Math.cos(head.angle)).toBeCloseTo(-1, 5)
  }
})

test('one inversion whose link out goes on to two nodes a bp apart is one rail, all three links on it', () => {
  const { turns, skipArches, strays, labelSpots, key } = unlit('chr21-40.03')
  expect(turns).toHaveLength(3)
  // the link out that skips the 1 bp node goes on by a skip's arch, which
  // the key names
  expect(skipArches).toHaveLength(1)
  expect(
    key.find(section => section.id === 'skips')?.entries.length,
  ).toBeGreaterThan(0)
  expect(new Set(strays.map(s => Math.round(s))).size).toBe(1)
  const tops = turns.map(t =>
    [topOf(t.curves).x0, topOf(t.curves).x1].sort((p, q) => p - q).join(),
  )
  expect(new Set(tops).size).toBe(1)
  expect(turns.some(t => t.turnShared)).toBe(false)
  expect(labelSpots).toBe(3)
})

// RHD, with a second inversion of the 6 kb node inside the first's stretch
const NESTED: GraphEdge[] = [
  {
    from: '1910380+',
    fromStrand: '+',
    to: '1910381~1910735+',
    toStrand: '-',
  },
  {
    from: '1910381~1910735+',
    fromStrand: '-',
    to: '1910736~1911696+',
    toStrand: '+',
  },
]

test('an inversion nested in another has a rail of its own a level from the other, and each is named by the word alone, since a count beside one could be read of either', () => {
  const alone = unlit('rhd')
  expect(alone.turns).toHaveLength(2)
  expect(alone.turns.some(t => t.turnShared)).toBe(false)
  expect(alone.labelSpots).toBe(2)
  const nested = unlit('rhd', 900, undefined, NESTED)
  expect(nested.turns).toHaveLength(4)
  // RHD's loops hang under the band, so the strays are off the drawing's
  // middle: the two lanes stand a level apart
  const levels = [
    ...new Set(nested.strays.map(s => Math.round(-s * 100) / 100)),
  ].sort((a, b) => a - b)
  expect(levels).toHaveLength(2)
  // a level apart, give or take the difference in how thick the band is
  // drawn under each
  expect(Math.abs(levels[1]! - levels[0]! - TURN_LEVEL_PX)).toBeLessThan(1)
  // each is named, by the word alone: a count beside one of two rails that
  // overlap could be read of either
  expect(nested.turns.every(t => t.turnShared)).toBe(true)
  expect(nested.shared).toBe(4)
})

test('links that turn over nearly the same stretch join one lane, and one nested in it or named for another inversion keeps apart', () => {
  const into = { lo: 100, hi: 200, into: true }
  const out = { lo: 100, hi: 200, into: false }
  const outBeside = { lo: 100, hi: 201, into: false }
  expect(turnLanes([into, out, outBeside])).toEqual([[into, out, outBeside]])
  const inner = { lo: 120, hi: 150, into: true }
  expect(turnLanes([into, out, inner])).toEqual([[into, out], [inner]])
  const other = { lo: 100, hi: 201, into: false, event: 3 }
  expect(
    turnLanes([{ ...into, event: 1 }, { ...out, event: 1 }, other]),
  ).toHaveLength(2)
})

test('a link in and a link out a fold names for two inversions are no pair', () => {
  // rice chr6:31.41-31.52 Mb: the way into 31.505-31.523 passes over another,
  // 31.456-31.462, which the link out is of
  const into = { lo: 31_410_810, hi: 31_523_486, into: true, event: 82 }
  const out = { lo: 31_456_231, hi: 31_461_673, into: false, event: 59 }
  expect(turnLanes([into, out])).toEqual([[into], [out]])
  // where the fold names one of the two alone they may be one's
  const unnamed = { ...into, hi: 31_461_673, event: undefined }
  expect(turnLanes([unnamed, out])).toEqual([[unnamed, out]])
})

test('two pairs over one stretch but for a few bases are one lane, and two nested or reported apart are two', () => {
  const pair = (lo: number, hi: number, event?: number) => [
    { lo, hi, into: true, ...(event === undefined ? {} : { event }) },
    { lo, hi, into: false, ...(event === undefined ? {} : { event }) },
  ]
  const one = pair(16_432_211, 24_751_017)
  const near = pair(16_432_198, 24_751_052)
  expect(turnLanes([...one, ...near])).toHaveLength(1)
  expect(turnLanes([...one, ...pair(17_000_000, 24_000_000)])).toHaveLength(2)
  expect(
    turnLanes([
      ...pair(16_432_211, 24_751_017, 1),
      ...pair(16_432_198, 24_751_052, 2),
    ]),
  ).toHaveLength(2)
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

test('a rail is named with the haplotypes that take a link into its stretch, of those shown where a fold counts them, and by the word alone where it shares reference with another or the drawing writes no numbers', () => {
  const at = {
    x: 50,
    y: 10,
    ends: [
      { x: 0, y: 10 },
      { x: 100, y: 10 },
    ] as const,
  }
  const named = (shared: boolean, of?: number, counts?: boolean) =>
    inversionLabelCandidates({
      counts,
      turns: new Map([
        [0, { ...at, shared }],
        [1, { ...at, shared }],
        [2, { ...at, shared }],
      ]),
      edges: [{ from: 'a' }, { from: 'b' }, { from: 'b' }],
      axis: axisScaleOf(1, false),
      translateX: 100,
      translateY: 100,
      width: 400,
      height: 400,
      // one link in, taken by three haplotypes, and two out, by two and one
      carried: edge => ({ into: edge === 0, haplotypes: [3, 2, 1][edge]! }),
      of,
    }).map(c => c.along[0]?.label.text)
  expect(named(false, 9)).toEqual(['inversion, 3 of 9 hap.'])
  expect(named(false)).toEqual(['inversion, 3 hap.'])
  expect(named(true, 9)).toEqual(['inversion'])
  // where the host writes no number on the drawing, the word alone
  expect(named(false, 9, false)).toEqual(['inversion'])
})

// RHD in JBrowse, chr1:25,255,001-25,345,000 over 1,427 px: the arrow of a
// 33.4 kb inversion runs from 1,180 px off the pane, and the arch of a 70.3 kb
// skip comes down over it at 1,285
test('a rail that runs off the pane is named over the longest of it that no arch comes down over, in fewer words where the rest have no room, and never beside it', () => {
  const at = {
    x: 1450,
    y: 345,
    ends: [
      { x: 1180, y: 345 },
      { x: 1712, y: 345 },
    ] as const,
  }
  const placed = (lines: { x: number; y: number }[][]) => {
    const [label] = inversionLabelCandidates({
      turns: new Map([
        [0, at],
        [1, at],
      ]),
      edges: [{ from: 'a' }, { from: 'b' }],
      stretchBp: new Map([
        [0, 33_394],
        [1, 33_394],
      ]),
      carried: edge => ({ into: edge === 0, haplotypes: 9 }),
      of: 463,
      lines,
      axis: axisScaleOf(1, false),
      translateX: 0,
      translateY: 0,
      width: 1427,
      height: 560,
    })
    return label!.along.map(({ label: { text, x } }) => [text, x] as const)
  }
  const arch = [
    { x: 1200, y: 280 },
    { x: 1255, y: 325 },
    { x: 1285, y: 355 },
  ]
  const [[text, x] = []] = placed([arch])
  expect(text).toBe('inversion, 33.4 kb')
  expect(x).toBeGreaterThan(1285)
  for (const [, middle] of placed([arch])) {
    expect(middle).toBeGreaterThan(1180)
  }
  expect(placed([])[0]).toEqual([
    'inversion, 33.4 kb, 9 of 463 hap.',
    (1180 + 1427) / 2,
  ])
})

test('a rail that shows less than its whole stretch is named over the part in view with the length of all of it, and so is one drawn whole', () => {
  const placed = (
    from: number,
    to: number,
    given: {
      shared?: boolean
      counts?: boolean
      haplotypes?: number
    } = {},
  ) => {
    const { shared = false, counts, haplotypes } = given
    const whole = 10_926_274
    const at = {
      x: (from + to) / 2,
      y: 100,
      shared,
      ends: [
        { x: from, y: 100 },
        { x: to, y: 100 },
      ] as const,
    }
    const [label] = inversionLabelCandidates({
      counts,
      turns: new Map([
        [0, at],
        [1, at],
      ]),
      edges: [{ from: 'a' }, { from: 'b' }],
      stretchBp: new Map([
        [0, whole],
        [1, whole],
      ]),
      carried: haplotypes
        ? edge => ({ into: edge === 0, haplotypes })
        : undefined,
      axis: axisScaleOf(1, false),
      translateX: 0,
      translateY: 0,
      width: 400,
      height: 400,
    }).flatMap(c => c.along.slice(0, 1).map(spot => spot.label))
    return label && [label.text, label.x]
  }
  expect(placed(100, 300)).toEqual(['inversion, 10.9 Mb', 200])
  expect(placed(200, 9000)).toEqual(['inversion, 10.9 Mb', 300])
  expect(placed(-9000, 200)).toEqual(['inversion, 10.9 Mb', 100])
  expect(placed(-9000, 9000)).toEqual(['inversion, 10.9 Mb', 200])
  expect(placed(200, 9000, { haplotypes: 3 })).toEqual([
    'inversion, 10.9 Mb, 3 hap.',
    300,
  ])
  // two that overlap lie at heights of their own, each with its length, and a
  // drawing may write no number
  expect(placed(200, 9000, { shared: true })).toEqual([
    'inversion, 10.9 Mb',
    300,
  ])
  expect(placed(200, 9000, { counts: false })).toEqual(['inversion', 300])
  // wholly past the pane
  expect(placed(500, 9000)).toBeUndefined()
  expect(placed(-9000, -100)).toBeUndefined()
})

test.each([
  ['its start', 2_130_000, 2_330_000, true, false],
  ['its end', 13_060_000, 13_260_000, false, true],
  ['neither end', 7_000_000, 7_200_000, false, false],
])(
  'without walks, an inversion with %s in the window has its rail on from there past the end of the drawing',
  async (_, start, end, startIn, endIn) => {
    // In(2L)t on the hosted fly tier: b to d, 11 Mb, read backwards by one link
    // into it and one out of it. A cut clips the reference past its window to
    // stubs, and a far end of the inversion lay on the part clipped away
    const spans = [
      ['a', 1_795_878, 2_230_297],
      ['b', 2_230_297, 2_304_415],
      ['c', 2_304_415, 12_992_372],
      ['d', 12_992_372, 13_156_571],
      ['e', 13_156_571, 13_346_854],
    ] as const
    const gfa = [
      'H\tVN:Z:1.0\twb:i:1',
      ...spans.map(
        ([id, from, to]) =>
          `S\t${id}\t*\tLN:i:${to - from}\tSN:Z:chr2L\tSO:i:${from}\tSR:i:0`,
      ),
      ...['a + b +', 'b + c +', 'c + d +', 'd + e +', 'a + d -', 'b - e +'].map(
        ends => `L\t${ends.split(' ').join('\t')}\t0M`,
      ),
    ].join('\n')
    const spec = { layout: { mode: 'force', engine: 'stress' } } as const
    const { graph } = foldedCut(loadGraph(gfa, 'fly'), 500, {
      region: { start, end },
      pick: columnPick(500),
    })
    const { result } = await forceLayout(graph, spec, layoutEngine, {
      width: 1000,
      height: 300,
    })
    const fit = fitTransform(drawingBounds(result, {}), 1000, 300, false)!
    const batch = buildGeometry({
      ...layoutGeometryInputs(
        result,
        deletionDrawing(graph, deletionEdges(graph), true),
      ),
      graph,
      nodeById: new Map(graph.nodes.map(n => [n.id, n])),
      spec: drawnSpec(graph, { ...spec, walks: [] }),
      axis: axisScaleOf(fit.scale, false),
    })
    const rails = batch.edgeCurves.filter(e => e.turnArc)
    expect(rails).toHaveLength(2)
    // whose links say the length of all of it, though under 201 kb is drawn
    expect([...stretchLengths(graph).values()]).toEqual([
      10_926_274, 10_926_274,
    ])
    // an end in the window is where the reference has it, and one past it is the
    // end of the drawing, past the stub its link reaches
    const xs = rails[0]!.curves.flatMap(c => [c.x0, c.x1])
    const reference = graph.nodes
      .map(({ id, stable, length }) => ({
        start: stable!.start,
        end: stable!.start + length,
        line: result.nodePositions[id]!,
      }))
      .toSorted((a, b) => a.start - b.start)
    const lowest = startIn
      ? reference.find(n => n.start === 2_230_297)!
      : reference[0]!
    const highest = endIn
      ? reference.find(n => n.end === 13_156_571)!
      : reference.at(-1)!
    const pastPx = {
      start: (lowest.line[0]!.x - minOf(xs)) * fit.scale,
      end: (maxOf(xs) - highest.line.at(-1)!.x) * fit.scale,
    }
    // by the room a fit leaves there, so that it runs off the pane
    expect(Math.abs(pastPx.start - (startIn ? 0 : FIT_PADDING))).toBeLessThan(2)
    expect(Math.abs(pastPx.end - (endIn ? 0 : FIT_PADDING))).toBeLessThan(2)
  },
)

// Reference segments and links between them, folded as a coarse tier's cut of
// `region` is, and the ends of its arrows in the units it is laid out in
async function railsOf(
  segments: readonly (readonly [string, number, number, string?])[],
  links: readonly string[],
  region: { start: number; end: number },
  foldBelowBp: number,
  mode: 'stress' | 'anchored' = 'stress',
) {
  const gfa = [
    'H\tVN:Z:1.0\twb:i:1',
    ...segments.map(
      ([id, from, to, refName = 'chr1']) =>
        `S\t${id}\t*\tLN:i:${to - from}\tSN:Z:${refName}\tSO:i:${from}\tSR:i:0`,
    ),
    ...links.map(turn),
  ].join('\n')
  const { graph } = foldedCut(loadGraph(gfa, 'cut'), foldBelowBp, {
    region,
    pick: columnPick(foldBelowBp),
  })
  const layout =
    mode === 'anchored'
      ? ({ mode } as const)
      : ({ mode: 'force', engine: 'stress' } as const)
  const result =
    mode === 'anchored'
      ? layoutModeByValue('anchored').run(graph, region)!
      : (
          await forceLayout(graph, { layout }, layoutEngine, {
            width: 1000,
            height: 300,
          })
        ).result
  const onBp = result.referenceAxis !== undefined
  const fit = fitTransform(drawingBounds(result, {}), 1000, 300, onBp)!
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      result,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec: drawnSpec(graph, { layout, walks: [] }),
    axis: axisScaleOf(fit.scale, onBp),
  })
  const strokes = batch.edgeCurves.filter(e => e.turnArc)
  return {
    rails: strokes.map(({ curves }) => {
      const xs = curves.flatMap(c => [c.x0, c.x1])
      return { from: minOf(xs), to: maxOf(xs) }
    }),
    arches: batch.edgeCurves.filter(e => e.turnSkip).length,
    // where the segment that starts, or ends, at a bp is drawn
    startOf: (bp: number) =>
      result.nodePositions[
        graph.nodes.find(n => n.stable!.start === bp)!.id
      ]![0]!.x,
    endOf: (bp: number) =>
      result.nodePositions[
        graph.nodes.find(n => n.stable!.start + n.length === bp)!.id
      ]!.at(-1)!.x,
    scale: fit.scale,
  }
}

const IN2LT = [
  ['a', 1_795_878, 2_230_297],
  ['b', 2_230_297, 2_304_415],
  ['c', 2_304_415, 12_992_372],
  ['d', 12_992_372, 13_156_571],
  ['e', 13_156_571, 13_346_854],
] as const
const IN2LT_LINKS = [
  'a + b +',
  'b + c +',
  'c + d +',
  'd + e +',
  'a + d -',
  'b - e +',
]

test('on a layout whose x is bp, an arrow past the window runs to the bp the inversion ends at, not to the end of the drawing', async () => {
  for (const [start, end] of [
    [2_130_000, 2_330_000],
    [13_060_000, 13_260_000],
    [7_000_000, 7_200_000],
  ] as const) {
    const { rails } = await railsOf(
      IN2LT,
      IN2LT_LINKS,
      { start, end },
      500,
      'anchored',
    )
    expect(rails).toHaveLength(2)
    for (const { from, to } of rails) {
      expect(from).toBeCloseTo(2_230_297, 0)
      expect(to).toBeCloseTo(13_156_571, 0)
    }
  }
})

test('an inversion that starts in a window shorter than the stubs past it has its arrow from there', async () => {
  // a 6 kb cut folded under 10 kb, as a stated threshold is at any zoom
  const { rails, startOf, scale } = await railsOf(
    IN2LT,
    IN2LT_LINKS,
    { start: 2_227_297, end: 2_233_297 },
    10_000,
  )
  expect(rails).toHaveLength(2)
  for (const { from } of rails) {
    expect(Math.abs(from - startOf(2_230_297)) * scale).toBeLessThan(2)
  }
})

test('an inversion wholly in a window has its arrow over it alone, on the shorter side of a gap in the reference too', async () => {
  const { rails, startOf, endOf, scale } = await railsOf(
    [
      ['a', 100_000, 110_000],
      ['b', 110_000, 120_000],
      ['c', 120_000, 130_000],
      // no reference from 130 to 140 kb
      ['d', 140_000, 200_000],
      ['e', 200_000, 900_000],
    ],
    ['a + b +', 'b + c +', 'c + d +', 'd + e +', 'a + b -', 'b - c +'],
    { start: 100_000, end: 200_000 },
    500,
  )
  expect(rails).toHaveLength(2)
  for (const { from, to } of rails) {
    expect(Math.abs(from - startOf(110_000)) * scale).toBeLessThan(2)
    expect(Math.abs(to - endOf(120_000)) * scale).toBeLessThan(2)
  }
})

test('an inversion on another sequence, wholly outside the window, has its arrow over it alone', async () => {
  const { rails, startOf, endOf, scale } = await railsOf(
    [
      ['a', 100_000, 200_000],
      ['b', 150_000, 210_000, 'chr2'],
      ['c', 210_000, 220_000, 'chr2'],
      ['d', 220_000, 300_000, 'chr2'],
    ],
    ['b + c +', 'c + d +', 'b + c -', 'c - d +'],
    { start: 100_000, end: 200_000 },
    10_000,
  )
  expect(rails).toHaveLength(2)
  for (const { from, to } of rails) {
    expect(Math.abs(from - startOf(210_000)) * scale).toBeLessThan(2)
    expect(Math.abs(to - endOf(220_000)) * scale).toBeLessThan(2)
  }
})

test('what an inversion skips beside an end past the window draws no arch in it', async () => {
  // b to d turned, with e skipped past its end, which is out of the window
  const segments = [
    ['a', 1_000_000, 2_000_000],
    ['b', 2_000_000, 2_100_000],
    ['c', 2_100_000, 9_000_000],
    ['d', 9_000_000, 9_100_000],
    ['e', 9_100_000, 9_400_000],
    ['f', 9_400_000, 9_900_000],
  ] as const
  const links = [
    'a + b +',
    'b + c +',
    'c + d +',
    'd + e +',
    'e + f +',
    'a + d -',
    'b - f +',
  ]
  const at = (start: number, end: number) =>
    // stubs long enough on screen for an arch
    railsOf(segments, links, { start, end }, 10_000)
  expect((await at(1_900_000, 2_200_000)).arches).toBe(0)
  expect((await at(1_000_000, 9_900_000)).arches).toBe(1)
})

test('of two inversions a window lies inside, the outer is named, over the inner', async () => {
  // as human chr3:195.786-195.846 Mb, inside two of 342 kb and 2 Mb, where the
  // inner took the names' first place and had no room for one under the outer
  const spans = [1, 2, 12, 20, 30].map((mb, i, all) => ({
    id: 'abcde'[i]!,
    start: mb * 1e6,
    end: (all[i + 1] ?? 40) * 1e6,
  }))
  const gfa = [
    'H\tVN:Z:1.0\twb:i:1',
    ...['z', ...spans.map(s => s.id)].map((id, i) => {
      const { start, end } = spans[i - 1] ?? { start: 0, end: 1e6 }
      return `S\t${id}\t*\tLN:i:${end - start}\tSN:Z:chr3\tSO:i:${start}\tSR:i:0`
    }),
    // b read backwards, then a to c
    ...['a + b -', 'b - c +', 'z + c -', 'a - d +'].map(turn),
    ...['z + a +', 'a + b +', 'b + c +', 'c + d +', 'd + e +'].map(turn),
  ].join('\n')
  const spec = { layout: { mode: 'force', engine: 'stress' } } as const
  const { graph } = foldedCut(loadGraph(gfa, 'nested'), 500, {
    region: { start: 7_000_000, end: 7_200_000 },
    pick: columnPick(500),
  })
  const { result } = await forceLayout(graph, spec, layoutEngine, {
    width: 1000,
    height: 300,
  })
  const svg = figureSvg(graph, result, {
    spec: { ...spec, width: 1000, height: 300, legend: { show: false } },
  })
  expect(svg.match(/>inversion[^<]*</g)).toEqual(['>inversion, 19 Mb<'])
})

function turn(ends: string) {
  return `L\t${ends.split(' ').join('\t')}\t0M`
}

test("a rail with one link of its event drawn counts that link's haplotypes and not of the event's crossing, and one whose links name two events of none", () => {
  const at = {
    x: 50,
    y: 10,
    ends: [
      { x: 0, y: 10 },
      { x: 100, y: 10 },
    ] as const,
  }
  const inversion = (event: number, of?: number) => ({
    event,
    into: true,
    start: 0,
    end: 1000,
    bp: 1000,
    haplotypes: 3,
    ...(of === undefined ? {} : { of }),
  })
  const named = (
    edges: Parameters<typeof inversionLabelCandidates>[0]['edges'],
  ) =>
    inversionLabelCandidates({
      turns: new Map(edges.map((_, i) => [i, at])),
      edges,
      axis: axisScaleOf(1, false),
      translateX: 100,
      translateY: 100,
      width: 400,
      height: 400,
      carried: () => ({ into: true, haplotypes: 3 }),
    }).map(c => c.along[0]?.label.text)
  // the link out of the stretch is not drawn: its carriers are the link's,
  // which need not be among the event's, so they are not counted of the 7
  // that cross the event's stretch
  expect(
    named([{ from: 'a', inversion: { ...inversion(0, 7), haplotypes: 1 } }]),
  ).toEqual(['inversion, 3 hap.'])
  // an event that runs past the window has no count across it
  expect(named([{ from: 'a', inversion: inversion(0) }])).toEqual([
    'inversion, 3 hap.',
  ])
  // two events over one rail: a count of either could be read of the other
  expect(
    named([
      { from: 'a', inversion: inversion(0, 7) },
      { from: 'b', inversion: inversion(1, 9) },
    ]),
  ).toEqual(['inversion, 6 hap.'])
})

test('an ordinary link between two nodes of a stretch a rail lies over draws no head under the rail', () => {
  // chr12:86.85 Mb: the stretch is two reference nodes, and the link between
  // them drew a head pointing along the reference right under the rail's
  const { heads, forwardUnderRail } = unlit('chr12-86.85')
  expect(heads.length).toBeGreaterThan(0)
  expect(forwardUnderRail).toBe(0)
})

test('an ordinary link under a stretch whose rail is not drawn keeps its head', () => {
  // with every link turning the stretch hidden no rail is drawn, so the links
  // along the band head as they do with the turns out of the graph
  const headed = ({ graph, batch }: ReturnType<typeof unlit>) =>
    [...batch.arrowRuns.keys()]
      .map(ei => `${graph.edges[ei]!.from} ${graph.edges[ei]!.to}`)
      .sort()
  const { byLink, graph } = unlit('chr12-86.85')
  const turning = new Set(byLink.map(l => l.edge))
  expect(turning.size).toBeGreaterThan(1)
  const hidden = unlit('chr12-86.85', 900, turning)
  expect(hidden.turns).toHaveLength(0)
  const { graph: read_, layout, spec } = read('chr12-86.85')
  const without = unlit('chr12-86.85', 900, undefined, [], {
    graph: { ...read_, edges: read_.edges.filter((_, ei) => !turning.has(ei)) },
    layout,
    spec,
  })
  expect(headed(hidden)).toEqual(headed(without))
  expect(graph.edges.length).toBe(read_.edges.length)
})

test('on a cut whose fold kept sites, an inversion too short on screen for a rail is drawn one, KEPT_TURN_PX long about its stretch, and keyed', () => {
  // r2, 100 bp, read backwards between r1 and r3, at 0.01 px a bp: 1 px
  const graph = loadGraph(
    [
      'S\tr1\t*\tLN:i:10000\tSN:Z:chr1\tSO:i:0\tSR:i:0',
      'S\tr2\t*\tLN:i:100\tSN:Z:chr1\tSO:i:10000\tSR:i:0',
      'S\tr3\t*\tLN:i:10000\tSN:Z:chr1\tSO:i:10100\tSR:i:0',
      'L\tr1\t+\tr2\t+\t0M',
      'L\tr2\t+\tr3\t+\t0M',
      'L\tr1\t+\tr2\t-\t0M',
      'L\tr2\t-\tr3\t+\t0M',
    ].join('\n'),
    'short-inversion',
  )
  const id = (name: string) => graph.nodes.find(n => n.name === name)!.id
  const line = (x0: number, x1: number) => [
    { x: x0, y: 0 },
    { x: x1, y: 0 },
  ]
  const nodePositions = {
    [id('r1')]: line(0, 10000),
    [id('r2')]: line(10000, 10100),
    [id('r3')]: line(10100, 20100),
  }
  const rails = (variantFold?: Graph['variantFold'], links = 4) => {
    const drawn = {
      ...graph,
      edges: graph.edges.slice(0, links),
      ...(variantFold ? { variantFold } : {}),
    }
    const spec = drawnSpec(drawn, {
      layout: { mode: 'force', engine: 'stress' },
      walks: [],
    })
    const batch = buildGeometry({
      ...layoutGeometryInputs(
        { nodePositions },
        deletionDrawing(drawn, deletionEdges(drawn), true),
      ),
      graph: drawn,
      nodeById: new Map(drawn.nodes.map(n => [n.id, n])),
      spec,
      axis: { scaleX: 0.01, scaleY: 0.01 },
    })
    const key = graphKey(
      drawn,
      {},
      {
        spec,
        marks: drawnMarks([batch]),
      },
    ).flatMap(s => s.entries.map(e => e.key))
    return {
      tops: batch.edgeCurves
        .filter(stroke => stroke.turnArc)
        .map(stroke => topOf(stroke.curves)),
      keyed: key.includes('turn'),
      under: batch.edgeCurves.filter(e => e.turn).map(e => e.under),
    }
  }
  expect(rails()).toMatchObject({ tops: [], keyed: false })
  // a fine cut's fold picks nothing, and its inversions are drawn to scale
  expect(rails({ belowBp: 50_000 })).toMatchObject({ tops: [], keyed: false })
  const kept = rails({ belowBp: 50_000, columnBp: 120_000 })
  expect(kept.tops).toHaveLength(2)
  for (const top of kept.tops) {
    expect(Math.abs(top.x1 - top.x0) * 0.01).toBeCloseTo(KEPT_TURN_PX)
  }
  expect(kept.keyed).toBe(true)
  expect(kept.under).toEqual([undefined, undefined])
  // one of the two alone names no stretch, and lies under the nodes
  const lone = rails({ belowBp: 50_000, columnBp: 120_000 }, 3)
  expect(lone).toEqual({ tops: [], keyed: false, under: [true] })
})

test('on a whole sequence with no walks a rail has its heads, a skip’s ink and clears the small arch on its stretch, and the key draws it in that ink', () => {
  // r2 to r4, 6 Mb, read backwards, with r3 skipped inside it, at 1 px per
  // 100 kb: as whole HPRC chr17 draws 17q21.31, where the head lay on the arch
  const bp = [40, 2.5, 1, 2.5, 40].map(mb => mb * 1e6)
  const starts = bp.map((_, i) => bp.slice(0, i).reduce((a, b) => a + b, 0))
  const graph = {
    ...loadGraph(
      [
        ...bp.map(
          (length, i) =>
            `S\tr${i + 1}\t*\tLN:i:${length}\tSN:Z:chr17\tSO:i:${starts[i]}\tSR:i:0`,
        ),
        ...['1 + 2 +', '2 + 3 +', '3 + 4 +', '4 + 5 +'].map(link),
        ...['1 + 4 -', '2 - 5 +', '2 + 4 +'].map(link),
      ].join('\n'),
      'whole',
    ),
    variantFold: { belowBp: 50_000, columnBp: 120_000 },
  }
  const scale = 1e-5
  const nodePositions = Object.fromEntries(
    graph.nodes.map(node => {
      const start = node.stable!.start
      return [
        node.id,
        [
          { x: start, y: 0 },
          { x: start + node.length, y: 0 },
        ],
      ]
    }),
  )
  const built = (edges: GraphEdge[]) => {
    const drawn = { ...graph, edges }
    const skips = deletionEdges(drawn)
    const spec = drawnSpec(drawn, {
      layout: { mode: 'force', engine: 'stress' },
      walks: [],
    })
    const batch = buildGeometry({
      ...layoutGeometryInputs(
        keptArches(
          drawn,
          nodePositions,
          Object.fromEntries(
            skips.map(d => [
              d.edgeIndex,
              [
                { x: d.start, y: 0 },
                { x: d.end, y: 0 },
              ],
            ]),
          ),
          skips.map(d => d.edgeIndex),
          [],
          1 / scale,
        ),
        deletionDrawing(drawn, skips, true),
      ),
      graph: drawn,
      nodeById: new Map(drawn.nodes.map(n => [n.id, n])),
      spec,
      axis: { scaleX: scale, scaleY: scale },
    })
    const rail = batch.edgeCurves.find(stroke => stroke.turnArc)!
    const arch = batch.edgeCurves.find(stroke => stroke.skip)
    const swatch = graphKey(drawn, {}, { spec, marks: drawnMarks([batch]) })
      .flatMap(s => s.entries)
      .find(e => e.key === 'turn')?.swatch
    return { batch, rail, arch, swatch, y: topOf(rail.curves).y0 * scale }
  }
  const { batch, rail, arch, swatch, y } = built(graph.edges)
  expect(batch.arrows).toHaveLength(1)
  const [head] = batch.arrows
  expect(rail.color).toBe(EDGE_DELETION_COLOR)
  expect(head!.color).toBe(EDGE_DELETION_COLOR)
  expect(swatch).toMatchObject({ kind: 'turn', ink: EDGE_DELETION_COLOR })
  const archTop = minOf(
    arch!.curves.flatMap(c =>
      Array.from({ length: 33 }, (_, k) => curvePointAt(c, k / 32).y * scale),
    ),
  )
  expect(archTop).toBeLessThan(0)
  expect(y + head!.halfWidth).toBeLessThan(archTop)
  // and lies as low as any rail where no arch is
  const alone = built(graph.edges.slice(0, -1))
  expect(alone.arch).toBeUndefined()
  expect(alone.y).toBeGreaterThan(y)
})

function link(ends: string) {
  const [from, fromStrand, to, toStrand] = ends.split(' ')
  return `L\tr${from}\t${fromStrand}\tr${to}\t${toStrand}\t0M`
}

test('a link that turns strand along the band and names no stretch lies under the nodes with no head', () => {
  const { graph } = read('flna')
  const along = graph.nodes
    .filter(isBackbone)
    .toSorted((a, b) => a.stable.start - b.stable.start)
  // clear of the inversion, whose rail another link over it would share
  const extra: GraphEdge = {
    from: along.at(-4)!.id,
    fromStrand: '+',
    to: along.at(-2)!.id,
    toStrand: '-',
    passes: 1,
  }
  const { batch, graph: drawn } = unlit('flna', 900, undefined, [extra])
  const at = drawn.edges.length - 1
  const run = batch.edgeCurveRuns.get(at)!
  const strokes = batch.edgeCurves.slice(run.start, run.start + run.count)
  expect(strokes.map(e => [e.turnArc, e.under])).toEqual([[undefined, true]])
  expect(batch.arrowRuns.get(at)?.count ?? 0).toBe(0)
})
