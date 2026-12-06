import { isMotifSwatch, keyMotif, motifPath, motifSvg } from './keyMotifs'
import { tipArms, tipStroke } from './looseEnds'

const INK = 0xff112233
const NODES = [0xff0000ff, 0xff00ff00, 0xffff0000] as const

test('a skip draws its three reference nodes in the inks given and its own arch from the end of the first to the start of the last, over the middle one', () => {
  for (const dashed of [false, true]) {
    const motif = keyMotif({ kind: 'skip', ink: INK, dashed, nodes: NODES })
    expect(motif.blocks.map(b => b.ink)).toEqual([...NODES])
    const [first, middle, last] = motif.blocks
    const [skip] = motif.strokes
    expect(skip!.ink).toBe(INK)
    expect(skip!.curve).toBe(true)
    expect(skip!.points[0]!.x).toBe(first!.x + first!.width)
    expect(skip!.points.at(-1)!.x).toBe(last!.x)
    expect(skip!.points[0]!.x).toBeLessThan(middle!.x)
    expect(Math.min(...skip!.points.map(p => p.y))).toBeLessThan(middle!.y)
    expect(motif.width).toBe(last!.x + last!.width)
    expect(motif.width).toBeGreaterThan(18)
  }
})

test('a dashed skip follows the solid arch in 3 px dashes, as the drawing dashes it', () => {
  const solid = keyMotif({
    kind: 'skip',
    ink: INK,
    dashed: false,
    nodes: NODES,
  })
  const dashed = keyMotif({
    kind: 'skip',
    ink: INK,
    dashed: true,
    nodes: NODES,
  })
  expect(solid.strokes[0]!.dash).toBeUndefined()
  expect(dashed.strokes[0]!.points).toEqual(solid.strokes[0]!.points)
  expect(dashed.strokes[0]!.dash).toEqual([4, 3])
  expect(dashed.strokes[0]!.width).toBe(3)
  expect(motifPath(solid.strokes[0]!)).toMatch(/^M7,3C11,-6 /)
})

test("a line end draws one node in the ink given and the drawing's line and tip leaving its right end", () => {
  const motif = keyMotif({ kind: 'lineEnd', ink: INK, node: NODES[2] })
  const [node] = motif.blocks
  expect(motif.blocks).toHaveLength(1)
  expect(node!.ink).toBe(NODES[2])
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
    keyMotif({ kind: 'skip', ink: 0x80112233, dashed: true, nodes: NODES }),
  )
  expect(svg.match(/<rect /g)).toHaveLength(3)
  expect(svg).toContain('fill="#ff0000"')
  expect(svg).toContain(
    'stroke="#332211" stroke-opacity="0.502" stroke-width="3" stroke-dasharray="4 3"',
  )
})

test('only a skip or a line end is a motif swatch', () => {
  expect(
    isMotifSwatch({ kind: 'lineEnd', ink: INK, node: INK }) &&
      isMotifSwatch({ kind: 'skip', ink: INK, dashed: false, nodes: NODES }),
  ).toBe(true)
  expect(
    isMotifSwatch({ kind: 'line', ink: INK }) || isMotifSwatch(undefined),
  ).toBe(false)
})
