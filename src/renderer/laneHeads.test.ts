import { expect, test } from 'vitest'

import { laneHeadPlacer } from './laneHeads'

import type { LaneHeadStroke } from './laneHeads'

const along = (...xs: number[]) => xs.map(x => ({ x, y: 0 }))

const headsOf = (
  stroke: Pick<LaneHeadStroke, 'points'> & Partial<LaneHeadStroke>,
) =>
  laneHeadPlacer(
    1,
    1,
  )({
    halfWidth: 1.5,
    color: 0xff000000,
    walk: 0,
    thread: 0,
    threads: 1,
    node: 'b',
    back: false,
    against: false,
    ...stroke,
  })

test.each([
  [
    'a short node the walk reads backwards, its line leaving forwards again',
    {
      points: along(106, 112),
      behind: along(0, 100),
      ahead: along(118, 218),
      back: true,
      against: true,
    },
    -1,
  ],
  [
    'such a node where the line before and after it mirror, which gives no chord',
    {
      points: along(106, 112),
      behind: along(0, 115),
      ahead: along(103, 215),
      back: true,
      against: true,
    },
    -1,
  ],
  [
    'a short node walked twice over its own loop, the line turning back to its start',
    {
      points: along(0, 6),
      ahead: along(0, 6),
    },
    1,
  ],
  [
    'a short node walked forwards along a straight line',
    {
      points: along(106, 112),
      behind: along(0, 100),
      ahead: along(118, 218),
    },
    1,
  ],
])(
  'on %s, the head points along the node the way the walk reads it',
  (_, stroke, way) => {
    const heads = headsOf(stroke)
    expect(heads).toHaveLength(1)
    expect(Math.cos(heads[0]!.angle)).toBeCloseTo(way, 6)
  },
)

test('on a node shorter than its lane is wide, drawn back against its line, the head points along the line', () => {
  const heads = headsOf({
    points: along(106.5, 106),
    behind: along(0, 100),
    ahead: along(118, 218),
  })
  expect(heads).toHaveLength(1)
  expect(Math.cos(heads[0]!.angle)).toBeCloseTo(1, 6)
})

test('a long node bends its head with the line past its end', () => {
  const heads = headsOf({
    points: along(0, 10),
    ahead: [{ x: 10, y: 20 }],
  })
  expect(heads[0]!.angle).toBeGreaterThan(0)
})
