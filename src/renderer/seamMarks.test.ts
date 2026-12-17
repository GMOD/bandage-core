import { maxOf, minOf } from '../util/minMax'
import { keyMotif } from './keyMotifs'
import {
  SEAM_ADJACENT_PX,
  SEAM_INK,
  SEAM_REACH_PX,
  seamEnds,
  seamStrokes,
} from './seamMarks'

import type { NodeStroke } from './types'

const lane = (from: number, to: number, walk = 0): NodeStroke => ({
  points: [
    { x: from, y: 0 },
    { x: to, y: 0 },
  ],
  mark: 'lane',
  thickness: 4,
  color: 1,
  walk,
})

test("a seam's mark is two slashes either side of the lane's end, reaching past its sides, with the lane cut between them", () => {
  const strokes = seamStrokes(
    [lane(0, 100), lane(100, 200)],
    { walk: 0, tip: { x: 100, y: 0 }, bp: 1005 },
    1,
    1,
  )
  expect(strokes.map(s => [s.mark, s.seam, s.walk])).toEqual([
    ['seam', 1005, 0],
    ['seam', 1005, 0],
    ['seam', 1005, 0],
  ])
  const [cut, ...slashes] = strokes
  expect(slashes.map(s => s.color)).toEqual([SEAM_INK, SEAM_INK])
  expect(cut!.color).not.toBe(SEAM_INK)
  // each slash crosses the lane and reaches past both its sides
  for (const { points } of slashes) {
    expect(minOf(points.map(p => p.y))).toBe(-(4 + SEAM_REACH_PX))
    expect(maxOf(points.map(p => p.y))).toBe(4 + SEAM_REACH_PX)
  }
  // one each side of the end, the cut on it
  const middle = (s: NodeStroke) => (s.points[0]!.x + s.points[1]!.x) / 2
  expect(middle(slashes[0]!)).toBeLessThan(100)
  expect(middle(slashes[1]!)).toBeGreaterThan(100)
  expect(middle(cut!)).toBeCloseTo(100)
  // the cut stays inside the lane and is drawn after it, the slashes last
  expect(maxOf(cut!.points.map(p => Math.abs(p.y)))).toBe(4)
  expect(cut!.thickness).toBeLessThan(4)
  expect(slashes[0]!.thickness).toBeLessThan(cut!.thickness)
})

test('a seam is marked at the same size on screen at any zoom, on the lane end nearest its tip', () => {
  const far = seamStrokes(
    [lane(0, 1000), lane(1000, 2000)],
    { walk: 0, tip: { x: 0, y: 0 }, bp: 1 },
    10,
    1,
  )
  const slash = far.at(-1)!
  expect(maxOf(slash.points.map(p => p.y))).toBe((4 + SEAM_REACH_PX) * 10)
  expect(Math.abs(slash.points[0]!.x)).toBeLessThan(100)
  expect(
    seamStrokes([], { walk: 0, tip: { x: 0, y: 0 }, bp: 1 }, 1, 1),
  ).toEqual([])
})

test('two nodes face each other by their nearest ends, one place where no further apart on screen than SEAM_ADJACENT_PX', () => {
  const a = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]
  const b = (x: number) => [
    { x: x + 100, y: 0 },
    { x, y: 0 },
  ]
  expect(seamEnds(a, b(102), 1, 1)).toEqual({
    from: { x: 100, y: 0 },
    to: { x: 102, y: 0 },
    adjacent: true,
  })
  expect(seamEnds(a, b(102), 1, SEAM_ADJACENT_PX)).toMatchObject({
    adjacent: false,
  })
  expect(seamEnds(a, [], 1, 1)).toBeUndefined()
})

test("the key's seam is a lane broken by the two slashes", () => {
  const motif = keyMotif({ kind: 'lineEnd', ink: 7, node: 0, seam: true })
  expect(motif.strokes.map(s => s.ink)).toEqual([7, 7, SEAM_INK, SEAM_INK])
  const [before, after] = motif.strokes
  expect(before!.points.at(-1)!.x).toBeLessThan(after!.points[0]!.x)
})
