import { NODE_PX } from '../grammar/channels'
import { maxOf, minOf } from '../util/minMax'
import { isMotifSwatch, keyMotif, motifPath, motifSvg } from './keyMotifs'
import { tipArms, tipStroke } from './looseEnds'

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
    'stroke="#332211" stroke-opacity="0.502" stroke-width="1.5"',
  )
  // no dashed lines (jbrowse-components ADR-268): the key's skip is solid
  expect(skip).not.toContain('dasharray')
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

test("a kept site's ring key motif is a circle the size the drawing draws it, in a node's tube", () => {
  for (const px of [12, 20, 30]) {
    const motif = keyMotif({ kind: 'ring', ink: 0, px })
    const [ring] = motif.strokes
    const xs = ring!.points.map(p => p.x)
    const ys = ring!.points.map(p => p.y)
    expect(maxOf(xs) - minOf(xs)).toBeCloseTo(px)
    expect(maxOf(ys) - minOf(ys)).toBeCloseTo(px)
    expect(ring!.width).toBe(NODE_PX)
    expect(motif.height).toBe(px + NODE_PX)
  }
})
