import { isMotifSwatch, keyMotif, motifPath, motifSvg } from './keyMotifs'
import { tipArms, tipStroke } from './looseEnds'

const INK = 0xff112233
const NODE = 0xffff0000

test('a skip draws its own arch alone, rising from its start to its end, as wide as the motif', () => {
  for (const dashed of [false, true]) {
    const motif = keyMotif({ kind: 'skip', ink: INK, dashed })
    expect(motif.blocks).toEqual([])
    const [skip] = motif.strokes
    expect(skip!.ink).toBe(INK)
    expect(skip!.curve).toBe(true)
    expect(skip!.points[0]!.x).toBe(0)
    expect(skip!.points.at(-1)!.x).toBe(motif.width)
    expect(skip!.points[1]!.y).toBeLessThan(skip!.points[0]!.y)
  }
})

test('a dashed skip follows the solid arch in link-wide dashes, as the drawing dashes it', () => {
  const solid = keyMotif({ kind: 'skip', ink: INK, dashed: false })
  const dashed = keyMotif({ kind: 'skip', ink: INK, dashed: true })
  expect(solid.strokes[0]!.dash).toBeUndefined()
  expect(dashed.strokes[0]!.points).toEqual(solid.strokes[0]!.points)
  expect(dashed.strokes[0]!.dash).toEqual([4, 3])
  expect(dashed.strokes[0]!.width).toBe(2)
  expect(motifPath(solid.strokes[0]!)).toMatch(/^M0,3C4,-6 /)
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
  expect(
    motifSvg(keyMotif({ kind: 'skip', ink: 0x80112233, dashed: true })),
  ).toContain(
    'stroke="#332211" stroke-opacity="0.502" stroke-width="2" stroke-dasharray="4 3"',
  )
})

test('only a skip or a line end is a motif swatch', () => {
  expect(
    isMotifSwatch({ kind: 'lineEnd', ink: INK, node: INK }) &&
      isMotifSwatch({ kind: 'skip', ink: INK, dashed: false }),
  ).toBe(true)
  expect(
    isMotifSwatch({ kind: 'line', ink: INK }) || isMotifSwatch(undefined),
  ).toBe(false)
})
