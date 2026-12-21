// @vitest-environment jsdom

import { figureSvg } from './figure'
import { figureData } from './figureData'
import { gfaGraph } from './gfa/gfaTables'
import { layoutModeByValue } from './layoutModes'
import { occupancy, overlaps } from './overlayLabels'
import { anchorGraph } from './pathAnchoring'
import {
  TICK_FONT_PX,
  placeReferenceTicks,
  referenceTickPoints,
  tickInterval,
  tickText,
} from './referenceTicks'

import type { Box } from './overlayLabels'
import type { TickPoint } from './referenceTicks'
import type { GraphNode } from './types'

const IDENTITY = { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0 }

const backbone = (id: string, start: number, length: number): GraphNode => ({
  id,
  name: id,
  length,
  depth: 1,
  stable: { refName: 'chr1', start, rank: 0, strand: '+' },
})

test("an unstated interval is a ruler's: 1, 2 or 5 times a power of ten, 3 to 8 ticks over the span", () => {
  expect(tickInterval(46_000)).toBe(10_000)
  expect(tickInterval(15_000)).toBe(2000)
  expect(tickInterval(1_000_000)).toBe(200_000)
  expect(tickInterval(100)).toBe(20)
  expect(tickInterval(8)).toBe(1)
  expect(tickInterval(3)).toBe(1)
  expect(tickInterval(0)).toBeUndefined()
  for (const span of [7, 123, 4567, 89_012, 345_678, 9_999_999]) {
    const count = span / tickInterval(span)!
    expect(count).toBeGreaterThanOrEqual(3.2)
    expect(count).toBeLessThanOrEqual(8)
  }
})

test("a coordinate is written as JBrowse's ruler writes it: in full under 1000 bp a px, in Mb from there", () => {
  expect(tickText(75_080_000, 46)).toBe('75,080,000')
  expect(tickText(999, 1)).toBe('999')
  expect(tickText(75_080_000, 1500)).toBe('75.08M')
  expect(tickText(75_000_000, 2000)).toBe('75M')
  expect(tickText(1_234_500_000, 5000)).toBe('1,234.5M')
})

test('a tick lies inside the node that holds its bp, as far along its line as the bp is into it, at the start of its base', () => {
  // 100 bp from 1000 drawn as an L of two 10 px legs
  const nodes = [backbone('1+', 1000, 100)]
  const line = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ]
  const points = referenceTickPoints(nodes, { '1+': line }, 25, IDENTITY)
  expect(points.map(p => p.coordinate)).toEqual([1025, 1050, 1075, 1100])
  const near = (a: number, b: number) => {
    expect(a).toBeCloseTo(b, 9)
  }
  near(points[0]!.x, 4.8)
  near(points[0]!.y, 0)
  expect([points[0]!.dx, points[0]!.dy]).toEqual([1, 0])
  near(points[2]!.x, 10)
  near(points[2]!.y, 4.8)
  expect([points[2]!.dx, points[2]!.dy]).toEqual([0, 1])
  // the transform scales the line before it is measured
  const scaled = referenceTickPoints(nodes, { '1+': line }, 25, {
    scaleX: 2,
    scaleY: 2,
    translateX: 5,
    translateY: 0,
  })
  near(scaled[0]!.x, 4.8 * 2 + 5)
})

test('a node drawn against the strand the reference reads it on is ticked from its far end, the direction reversed', () => {
  const nodes = [backbone('1-', 1000, 100)]
  const line = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ]
  const [first] = referenceTickPoints(nodes, { '1-': line }, 25, IDENTITY)
  expect(first!.x).toBeCloseTo(10, 9)
  expect(first!.y).toBeCloseTo(5.2, 9)
  expect([first!.dx, first!.dy]).toEqual([-0, -1])
})

test('a bp at the boundary of two nodes is ticked once, on the node it starts', () => {
  const nodes = [backbone('1+', 0, 99), backbone('2+', 99, 101)]
  const points = referenceTickPoints(
    nodes,
    {
      '1+': [
        { x: 0, y: 0 },
        { x: 99, y: 0 },
      ],
      '2+': [
        { x: 99, y: 0 },
        { x: 200, y: 0 },
      ],
    },
    100,
    IDENTITY,
  )
  expect(points.map(p => [p.node, p.coordinate])).toEqual([
    ['2+', 100],
    ['2+', 200],
  ])
})

test('a node off the reference, a placeholder and a skipped node are not ticked', () => {
  const off = {
    ...backbone('2+', 0, 100),
    stable: { refName: 'chr1', start: 0, rank: 1 },
  }
  const hole = { ...backbone('3+', 0, 100), placeholder: true as const }
  const line = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]
  expect(
    referenceTickPoints(
      [off, hole, backbone('4+', 0, 100)],
      { '2+': line, '3+': line, '4+': line },
      10,
      IDENTITY,
      id => id === '4+',
    ),
  ).toEqual([])
})

const FRAME = { width: 400, height: 200 }

const along = (count: number, step: number): TickPoint[] =>
  Array.from({ length: count }, (_, i) => ({
    node: '1+',
    refName: 'chr1',
    coordinate: (i + 1) * 10,
    x: 20 + i * step,
    y: 100,
    dx: 1,
    dy: 0,
  }))

const place = (points: TickPoint[], crowded?: (box: Box) => boolean) =>
  placeReferenceTicks(points, {
    interval: 10,
    bpPerPx: 1,
    halfWidth: () => 2,
    frame: FRAME,
    take: occupancy(FRAME),
    crowded,
  })

test('no two tick labels overlap, and where they crowd the round coordinates stand first', () => {
  const placed = place(along(60, 6))
  expect(placed.length).toBeGreaterThan(3)
  expect(placed.length).toBeLessThan(60)
  for (const [i, a] of placed.entries()) {
    for (const b of placed.slice(i + 1)) {
      expect(overlaps(a.box, b.box)).toBe(false)
    }
  }
  const kept = new Set(placed.map(t => t.coordinate))
  expect(kept.has(100)).toBe(true)
  expect(kept.has(200)).toBe(true)
  expect(placed.map(t => t.coordinate)).toEqual([...kept].sort((a, b) => a - b))
})

test('a tick stands out from the edge of the reference\'s ink at its point, its label past it on the side clear of other ink, above where both are', () => {
  const [up] = place(along(1, 0))
  expect(up!.x1).toBe(20)
  // from the ink's top edge, not its middle, so it crosses no walk's line
  expect(up!.y1).toBeLessThan(100)
  expect(up!.y1).toBeGreaterThan(up!.y2)
  expect(up!.x2).toBe(20)
  expect(up!.y2).toBeLessThan(100 - 2)
  expect(up!.box.y1).toBeLessThan(up!.y2)
  expect(up!.box.y1 - up!.box.y0).toBeGreaterThanOrEqual(TICK_FONT_PX)
  // ink above the reference, a bubble's allele, sends the label below
  const [down] = place(along(1, 0), box => box.y0 < 90)
  expect(down!.y2).toBeGreaterThan(100 + 2)
  expect(down!.box.y0).toBeGreaterThan(down!.y2)
})

test('a tick whose point is off the pane is left out', () => {
  expect(place([{ ...along(1, 0)[0]!, x: -5 }])).toEqual([])
})

const GFA = `S\tv1\tAAAAAAAAAAAAAAAAAAAA
S\tv2\tCCCCCCCCCC
S\tv3\tGGGGGGGGGGGGGGGGGGGG
S\ta1\tTTTTTT
L\tv1\t+\tv2\t+\t0M
L\tv2\t+\tv3\t+\t0M
L\tv1\t+\ta1\t+\t0M
L\ta1\t+\tv3\t+\t0M
W\tref\t0\tchr\t0\t50\t>v1>v2>v3
W\talt\t1\tchr\t0\t46\t>v1>a1>v3`

test('axis.ticks writes the reference coordinates on a figure and in its tables, every interval along the reference', () => {
  const graph = anchorGraph(gfaGraph(GFA), 'ref')
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const spec = { width: 600, axis: { ticks: { show: true, interval: 10 } } }
  expect(figureSvg(graph, layout, { spec: { width: 600 } })).not.toContain(
    '>20</text>',
  )
  const svg = figureSvg(graph, layout, { spec })
  for (const text of ['10', '20', '30', '40', '50']) {
    expect(svg).toContain(`fill="#555" text-anchor="middle" stroke="#fff"`)
    expect(svg).toMatch(new RegExp(`paint-order="stroke">${text}</text>`))
  }
  const { labels } = figureData(graph, layout, { spec })
  const ticks = labels.kind.flatMap((kind, i) =>
    kind === 'tick' ? [labels.text[i]] : [],
  )
  expect(ticks).toEqual(['10', '20', '30', '40', '50'])
})
