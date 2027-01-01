import { walkRowGuides, walkRowShifts, wholeRowShifts } from './walkRowAlign'

import type { WalkRowLink } from './walkRowLinks'

const link = (
  row: number,
  a0: number,
  a1: number,
  b0: number,
  b1: number,
): WalkRowLink => ({ row, a0, a1, b0, b1 })

const bars = (...lengths: number[]) => lengths.map(bp => ({ bp, runs: [] }))

// Row 1 has 30 kb more than rows 0 and 2 from 10 kb on, and row 3 lacks 20 kb
const ROWS = bars(70_000, 100_000, 70_000, 50_000)
const LINKS = [
  link(0, 0, 10_000, 0, 10_000),
  link(0, 10_000, 70_000, 40_000, 100_000),
  link(1, 0, 10_000, 0, 10_000),
  link(1, 40_000, 100_000, 10_000, 70_000),
  link(2, 0, 30_000, 0, 30_000),
  link(2, 50_000, 70_000, 30_000, 50_000),
]
const GUIDES = walkRowGuides(ROWS, LINKS)
const at = (
  start: number,
  end: number,
  o: { held?: number[]; lead?: number } = {},
) => walkRowShifts(GUIDES, { view: { start, end }, ...o })

test('rows line up what is in view, each to the row above it', () => {
  expect(at(0, 9000)).toEqual([0, 0, 0, 0])
  expect(at(50_000, 70_000)).toEqual([0, -30_000, 0, 20_000])
  expect(wholeRowShifts(GUIDES, ROWS)).toEqual([0, -30_000, 0, 0])
})

test('the lead row stays where it is held and the others go to it', () => {
  expect(at(45_000, 95_000, { lead: 1 })).toEqual([30_000, 0, 30_000, 30_000])
})

test('a stretch only the lead row has moves nothing', () => {
  const held = [30_000, 0, 30_000, 50_000]
  expect(at(15_000, 28_000, { lead: 1, held })).toEqual(held)
})

test('a row with nothing in view to line it up keeps its place against its neighbour', () => {
  const guides = walkRowGuides(
    ROWS,
    LINKS.filter(({ row }) => row !== 1),
  )
  expect(
    walkRowShifts(guides, {
      view: { start: 50_000, end: 70_000 },
      held: [0, 0, 500, 500],
    }).slice(0, 3),
  ).toEqual([0, -30_000, -29_500])
})

test('a row that shares nothing in view with its neighbour goes by the reference', () => {
  const guides = walkRowGuides(
    ROWS,
    LINKS.filter(({ row }) => row !== 1),
    [link(2, 0, 70_000, 0, 70_000)],
  )
  expect(
    walkRowShifts(guides, { view: { start: 50_000, end: 70_000 } }).slice(0, 3),
  ).toEqual([0, -30_000, 0])
})

test('a row stays put until another place lines up clearly more', () => {
  const guides = walkRowGuides(bars(20_000, 60_000), [
    link(0, 0, 9000, 0, 9000),
    link(0, 10_000, 20_000, 50_000, 60_000),
  ])
  const over = (held: number[]) =>
    walkRowShifts(guides, { view: { start: 0, end: 20_000 }, held })
  expect(over([0, 0])).toEqual([0, 0])
  expect(over([0, -40_000])).toEqual([0, -40_000])
})

// The amylase genes of GRCh38 and HG00133#1, 99.9% alike base for base from 0
// to 174 kb, where the graph joins them at the start, at the end and to a copy
// 94 kb along
test('a match to a copy elsewhere does not move a row the sequence round it holds in place', () => {
  const guides = walkRowGuides(bars(240_000, 240_000), [
    link(0, 0, 60_000, 0, 60_000),
    link(0, 176_000, 194_000, 82_000, 100_000),
    link(0, 195_000, 240_000, 195_000, 240_000),
  ])
  for (const start of [0, 80_000, 176_000, 200_000]) {
    expect(
      walkRowShifts(guides, { view: { start, end: start + 18_000 } }),
    ).toEqual([0, 0])
  }
})

test('an inversion between matches at one place does not move a row', () => {
  const guides = walkRowGuides(bars(100_000, 100_000), [
    link(0, 0, 30_000, 0, 30_000),
    link(0, 30_000, 65_000, 65_000, 30_000),
    link(0, 65_000, 100_000, 65_000, 100_000),
  ])
  for (const start of [30_000, 40_000, 55_000]) {
    expect(
      walkRowShifts(guides, { view: { start, end: start + 5000 } }),
    ).toEqual([0, 0])
  }
})

test('rows that share nothing, and no rows, stay at the start', () => {
  const none = walkRowGuides(bars(10, 10), [])
  expect(walkRowShifts(none, { view: { start: 0, end: 10 } })).toEqual([0, 0])
  expect(wholeRowShifts(walkRowGuides([], []), [])).toEqual([])
})
