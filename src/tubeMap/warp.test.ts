import { gfaGraph } from '../gfa/gfaTables'
import { tubeMapReferenceLayout } from '../layout/tubeMapLayout'
import { anchorGraph } from '../pathAnchoring'
import { maxOf, minOf } from '../util/minMax'
import { referenceKnots, warpX } from './warp'

import type { TubeMapColumn } from '../layout/tubeMapLayout'

// Three reference columns of 100 bp with a 40 tube px gap between each, and a
// column of inserted sequence in the second gap.
const COLUMNS: TubeMapColumn[] = [
  { order: 0, x0: 0, x1: 20, bp0: 1000, bp1: 1100 },
  { order: 1, x0: 60, x1: 80, bp0: 1100, bp1: 1200 },
  { order: 2, x0: 100, x1: 110, bp0: 1200, bp1: 1200 },
  { order: 3, x0: 150, x1: 170, bp0: 1200, bp1: 1300 },
]

const at = (bpPerPx: number) => (bp: number) => (bp - 1000) / bpPerPx

function monotone(knots: { tx: number; sx: number }[]) {
  for (let i = 1; i < knots.length; i++) {
    expect(knots[i]!.tx).toBeGreaterThanOrEqual(knots[i - 1]!.tx)
    expect(knots[i]!.sx).toBeGreaterThanOrEqual(knots[i - 1]!.sx)
  }
}

test('zoomed in, a column keeps its bp and gives up a gap at each boundary', () => {
  const knots = referenceKnots(COLUMNS, at(0.1))
  monotone(knots)
  expect(warpX(knots, 0)).toBe(0)
  expect(warpX(knots, 170)).toBe(3000)
  // the first gap's 40 tube px, capped at 24 and taken half from each side of
  // the boundary
  expect(warpX(knots, 20)).toBe(988)
  expect(warpX(knots, 60)).toBe(1012)
  // the inserted column and both of its gaps share the second boundary's 24
  expect(warpX(knots, 150) - warpX(knots, 80)).toBe(24)
})

test('zoomed out, the gaps share half the screen', () => {
  const knots = referenceKnots(COLUMNS, at(10))
  monotone(knots)
  expect(warpX(knots, 0)).toBe(0)
  expect(warpX(knots, 170)).toBe(30)
  expect(warpX(knots, 60) - warpX(knots, 20)).toBeCloseTo(7.5, 0)
  expect(warpX(knots, 150) - warpX(knots, 80)).toBeCloseTo(7.5, 0)
})

test('a run of columns a few bp wide slides apart into the wide columns either side', () => {
  // C4's two reference nodes of 6 and 23 bp between two of thousands
  const thin: TubeMapColumn[] = [
    { order: 0, x0: 0, x1: 20, bp0: 0, bp1: 20000 },
    { order: 1, x0: 60, x1: 80, bp0: 20000, bp1: 20006 },
    { order: 2, x0: 120, x1: 140, bp0: 20006, bp1: 20029 },
    { order: 3, x0: 180, x1: 200, bp0: 20029, bp1: 26000 },
  ]
  const knots = referenceKnots(thin, at(50))
  monotone(knots)
  for (const [left, right] of [
    [20, 60],
    [80, 120],
    [140, 180],
  ] as const) {
    expect(warpX(knots, right) - warpX(knots, left)).toBeCloseTo(24)
  }
})

// 20 kb of one column, `snps` SNPs 20 bp apart, and one column to 100 kb: 1000
// px at 100 bp a px, 200 SNPs from 200 px to 240 px
function beside(snps: number): TubeMapColumn[] {
  const columns: TubeMapColumn[] = [
    { order: 0, x0: 0, x1: 120, bp0: 0, bp1: 20_000 },
  ]
  const add = (width: number, bp: number) => {
    const { x1, bp1, order } = columns.at(-1)!
    const x0 = x1 + 30
    columns.push({
      order: order + 1,
      x0,
      x1: x0 + width,
      bp0: bp1,
      bp1: bp1 + bp,
    })
  }
  for (let i = 0; i < snps; i++) {
    add(8, 1)
    add(40, 19)
  }
  add(140, 100_000 - columns.at(-1)!.bp1)
  return columns
}

test('a run of many short columns leaves the wide ones beside it near their bp', () => {
  const columns = beside(200)
  const knots = referenceKnots(columns, bp => bp / 100)
  monotone(knots)
  const farthest = maxOf(
    columns.flatMap(({ x0, x1, bp0, bp1 }) => [
      Math.abs(warpX(knots, x0) - bp0 / 100),
      Math.abs(warpX(knots, x1) - bp1 / 100),
    ]),
  )
  expect(farthest).toBeLessThan(75)
  const last = columns.at(-1)!
  const middle = warpX(knots, (last.x0 + last.x1) / 2)
  expect(Math.abs(middle - (last.bp0 + last.bp1) / 200)).toBeLessThan(38)
})

// How far each column edge is drawn from its bp, at `width` px for the drawing
function offsets(columns: readonly TubeMapColumn[], width: number) {
  const px = (bp: number) => (bp * width) / columns.at(-1)!.bp1
  const knots = referenceKnots(columns, px)
  return columns.flatMap(({ x0, x1, bp0, bp1 }) => [
    warpX(knots, x0) - px(bp0),
    warpX(knots, x1) - px(bp1),
  ])
}

test('zooming in never slides a column far from its bp, nor moves it there at once', () => {
  const columns = beside(200)
  let last = offsets(columns, 500)
  for (let width = 505; width < 100_000; width *= 1.01) {
    const now = offsets(columns, width)
    expect(maxOf(now.map(Math.abs))).toBeLessThan(110)
    expect(maxOf(now.map((d, i) => Math.abs(d - last[i]!)))).toBeLessThan(6)
    last = now
  }
})

test('a run of short columns whose gaps all fit keeps most of each gap', () => {
  const columns = beside(8)
  const knots = referenceKnots(columns, bp => bp / 100)
  columns.slice(1).forEach((c, i) => {
    expect(warpX(knots, c.x0) - warpX(knots, columns[i]!.x1)).toBeGreaterThan(
      20,
    )
  })
})

test('the gaps of a run keep widths of their own however many they are', () => {
  for (const snps of [2, 20, 200]) {
    const columns = beside(snps)
    const knots = referenceKnots(columns, bp => bp / 100)
    const gaps = columns
      .slice(1)
      .map((c, i) => warpX(knots, c.x0) - warpX(knots, columns[i]!.x1))
    expect(minOf(gaps)).toBeGreaterThan(0)
    expect(gaps.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(500)
  }
})

test('reference no column covers is room for the gap first', () => {
  const apart: TubeMapColumn[] = [
    { order: 0, x0: 0, x1: 20, bp0: 1000, bp1: 1100 },
    { order: 1, x0: 60, x1: 80, bp0: 1500, bp1: 1600 },
  ]
  const knots = referenceKnots(apart, at(1))
  expect(warpX(knots, 20)).toBe(100)
  expect(warpX(knots, 60)).toBe(500)
})

test('past either end the drawing runs at one px per tube px', () => {
  const knots = referenceKnots(COLUMNS, at(1))
  expect(warpX(knots, -20)).toBe(warpX(knots, 0) - 20)
  expect(warpX(knots, 190)).toBe(warpX(knots, 170) + 20)
})

// Two reference nodes of 6 and 23 bp between 2 kb flanks, each with an
// alternative, so the haplotypes change lanes on both sides of the short ones
// and between them
const THIN_RUN = `S\t1\t${'A'.repeat(2000)}
S\t2\t${'C'.repeat(6)}
S\t3\t${'G'.repeat(23)}
S\t4\t${'T'.repeat(2000)}
S\t5\t${'A'.repeat(6)}
S\t6\t${'A'.repeat(23)}
L\t1\t+\t2\t+\t0M
L\t1\t+\t5\t+\t0M
L\t2\t+\t3\t+\t0M
L\t2\t+\t6\t+\t0M
L\t5\t+\t3\t+\t0M
L\t5\t+\t6\t+\t0M
L\t3\t+\t4\t+\t0M
L\t6\t+\t4\t+\t0M
P\tref#1#chr:0-4029\t1+,2+,3+,4+\t*
P\ta#1#chr:0-4029\t1+,5+,3+,4+\t*
P\tb#1#chr:0-4029\t1+,2+,6+,4+\t*
P\tc#1#chr:0-4029\t1+,5+,6+,4+\t*`

test('on a laid out graph, every lane change keeps its width across a run of short nodes', () => {
  const graph = anchorGraph(gfaGraph(THIN_RUN), 'ref#1#chr')
  const { layout, columns } = tubeMapReferenceLayout(graph)!.tubeMap!
  const knots = referenceKnots(columns!, at(10))
  const changes = layout.shapes.curves.filter(c => c.yStart !== c.yEnd)
  expect(changes.length).toBeGreaterThan(0)
  for (const c of changes) {
    expect(warpX(knots, c.xEnd) - warpX(knots, c.xStart)).toBeGreaterThan(12)
  }
})
