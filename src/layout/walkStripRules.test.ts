import { expect, test } from 'vitest'

import { cutsWholeWalks, walkStripApplies } from './walkStrip'

const NODES = { drawsNodes: true }
const PICTURE = { drawsNodes: false }
const SHOWN = { show: true }
const HIDDEN = { show: false }

test("the strip shows under a node layout for a graph with walks, as the spec's rows.show asks", () => {
  expect(walkStripApplies({ rows: undefined, mode: NODES, walks: 9 })).toBe(
    false,
  )
  expect(walkStripApplies({ rows: SHOWN, mode: NODES, walks: 9 })).toBe(true)
  expect(walkStripApplies({ rows: HIDDEN, mode: NODES, walks: 9 })).toBe(false)
  expect(walkStripApplies({ rows: SHOWN, mode: PICTURE, walks: 9 })).toBe(false)
  expect(walkStripApplies({ rows: SHOWN, mode: NODES, walks: 1 })).toBe(false)
})

test('nothing shows under a picture, a popped bubble or a host', () => {
  const asked = { rows: SHOWN, mode: NODES, walks: 9 }
  expect(walkStripApplies({ ...asked, drawsPicture: true })).toBe(false)
  expect(walkStripApplies({ ...asked, popped: true })).toBe(false)
  expect(walkStripApplies({ ...asked, host: true })).toBe(false)
})

test('the strip asks a cut for whole walks, unless hosted', () => {
  const rows = { wholeWalks: true }
  const other = { wholeWalks: false }
  expect(cutsWholeWalks(rows, { rows: HIDDEN })).toBe(true)
  expect(cutsWholeWalks(other, { rows: HIDDEN })).toBe(false)
  expect(cutsWholeWalks(other, { rows: SHOWN })).toBe(true)
  expect(cutsWholeWalks(other, { rows: SHOWN, host: true })).toBe(false)
  // a walk-rows layout measures them whether or not it is hosted
  expect(cutsWholeWalks(rows, { rows: SHOWN, host: true })).toBe(true)
})
