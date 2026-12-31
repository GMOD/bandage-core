import { isMotifSwatch, keyMotif, motifPath, motifSvg } from './keyMotifs'
import { tipArms, tipStroke } from './looseEnds'

import type { KeyMotifSwatch } from './keyMotifs'

const INK = 0xff112233
const NODE = 0xffff0000

test('a skip draws its own arch alone, rising from its start to its end, as wide as the motif', () => {
  const motif = keyMotif({ kind: 'skip', ink: INK })
  expect(motif.blocks).toEqual([])
  const [skip] = motif.strokes
  expect(skip!.ink).toBe(INK)
  expect(skip!.curve).toBe(true)
  expect(skip!.points[0]!.x).toBe(0)
  expect(skip!.points.at(-1)!.x).toBe(motif.width)
  expect(skip!.points[1]!.y).toBeLessThan(skip!.points[0]!.y)
  expect(motifPath(skip!)).toMatch(/^M0,3C4,-6 /)
})

test("a line end draws one node in the ink given and the drawing's line and tip leaving its right end", () => {
  const motif = keyMotif({ kind: 'lineEnd', ink: INK, node: NODE })
  const [node] = motif.blocks
  expect(motif.blocks).toHaveLength(1)
  expect(node!.ink).toBe(NODE)
  const [line, tip] = motif.strokes
  expect(line!.points[0]).toEqual({ x: node!.x + node!.width, y: 0 })
  expect(line!.width).toBe(1.5)
  expect(tip!.points).toEqual(
    tipArms(line!.points[0]!, line!.points[1]!, 0.75, 1),
  )
  expect(tip!.width).toBe(tipStroke(0.75))
  expect(motif.width).toBe(Math.ceil(line!.points[1]!.x + 0.75))
})

test("a motif's svg holds a rect a node and a path a stroke, in hex inks with their opacity", () => {
  const svg = motifSvg(
    keyMotif({ kind: 'lineEnd', ink: 0x80112233, node: NODE }),
  )
  expect(svg.match(/<rect /g)).toHaveLength(1)
  expect(svg).toContain('fill="#0000ff"')
  const skip = motifSvg(keyMotif({ kind: 'skip', ink: 0x80112233 }))
  expect(skip).toContain(
    'stroke="#332211" stroke-opacity="0.502" stroke-width="2"',
  )
  expect(skip).toContain('stroke-linecap="round"')
})

test("a skip's row is dots, as the drawing's skips are, and a lifted walk's lane and an inversion's rail are lines", () => {
  const dashes = (swatch: KeyMotifSwatch) =>
    keyMotif(swatch).strokes.map(s => s.dash)
  expect(dashes({ kind: 'skip', ink: INK })).toEqual(['0 5'])
  expect(dashes({ kind: 'skip', ink: INK, swap: true })).toEqual(['0 5', '0 5'])
  // the arms of its tip are drawn whole, as wide as the dots
  expect(
    keyMotif({ kind: 'skip', ink: INK, open: true }).strokes.map(s => s.width),
  ).toEqual([2, 2, 2])
  expect(dashes({ kind: 'skip', ink: INK, open: true })).toEqual([
    '0 5',
    '0 5',
    undefined,
  ])
  for (const shape of [{}, { swap: true }, { open: true }] as const) {
    const lane = dashes({ kind: 'skip', ink: INK, lane: true, ...shape })
    expect(new Set(lane)).toEqual(new Set([undefined]))
  }
  expect(new Set(dashes({ kind: 'turn', ink: INK }))).toEqual(
    new Set([undefined]),
  )
})

test('only a skip or a line end is a motif swatch', () => {
  expect(
    isMotifSwatch({ kind: 'lineEnd', ink: INK, node: INK }) &&
      isMotifSwatch({ kind: 'skip', ink: INK }),
  ).toBe(true)
  expect(
    isMotifSwatch({ kind: 'line', ink: INK }) || isMotifSwatch(undefined),
  ).toBe(false)
})

test("a skip with one end in view is the skip's own kind, drawn otherwise, so a host that switches on kinds draws it", () => {
  const open: KeyMotifSwatch = { kind: 'skip', ink: INK, open: true }
  expect(isMotifSwatch(open)).toBe(true)
  expect(keyMotif(open)).not.toEqual(keyMotif({ kind: 'skip', ink: INK }))
})
