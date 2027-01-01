import { rowsApart } from './walkRowApart'

import type { WalkRowLink } from './walkRowLinks'
import type { WalkRow } from './walkRows'

const row = (bp: number): WalkRow => ({
  name: `r${bp}`,
  label: `r${bp}`,
  sample: 'r',
  bp,
  offReferenceBp: 0,
  gapBp: 0,
  complete: true,
  runs: [{ start: 0, bp, onReference: true }],
  visits: [{ node: 'n', start: 0, bp, onReference: true }],
})

const link = (a0: number, a1: number, b0: number, b1: number): WalkRowLink => ({
  row: 0,
  a0,
  a1,
  b0,
  b1,
})

const ENDS = [link(0, 20, 0, 20), link(80, 100, 80, 100)]

test('a stretch both rows have and no ribbon joins is marked apart', () => {
  expect(rowsApart([row(100), row(100)], ENDS)).toEqual([
    { row: 0, a0: 20, a1: 80, b0: 20, b1: 80, apart: true },
  ])
})

test('a match to a copy elsewhere leaves the stretch it lies in marked', () => {
  expect(
    rowsApart([row(100), row(100)], [...ENDS, link(60, 75, 25, 40)]),
  ).toEqual([{ row: 0, a0: 20, a1: 80, b0: 20, b1: 80, apart: true }])
})

test('a stretch one row lacks, or one a turned ribbon covers, is not marked', () => {
  expect(
    rowsApart([row(100), row(40)], [link(0, 20, 0, 20), link(80, 100, 20, 40)]),
  ).toEqual([])
  expect(
    rowsApart([row(100), row(100)], [...ENDS, link(20, 80, 80, 20)]),
  ).toEqual([])
})

test('rows not compared mark nothing', () => {
  expect(rowsApart([row(100), { ...row(100), complete: false }], [])).toEqual(
    [],
  )
})
