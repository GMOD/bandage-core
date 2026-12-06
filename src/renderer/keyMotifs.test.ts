import { KEY_NODE_INK, keyMotif, motifPath } from './keyMotifs'
import { tipArms, tipStroke } from './looseEnds'

const INK = 0xff112233

test('a skip draws three reference nodes in grey and its own stroke from the end of the first to the start of the last, over the middle one', () => {
  for (const stroke of ['arch', 'dashed', 'plain'] as const) {
    const motif = keyMotif({ kind: 'skip', ink: INK, stroke })
    expect(motif.blocks.map(b => b.ink)).toEqual([
      KEY_NODE_INK,
      KEY_NODE_INK,
      KEY_NODE_INK,
    ])
    const [first, middle, last] = motif.blocks
    const [skip] = motif.strokes
    expect(skip!.ink).toBe(INK)
    expect(skip!.points[0]!.x).toBe(first!.x + first!.width)
    expect(skip!.points.at(-1)!.x).toBe(last!.x)
    expect(skip!.points[0]!.x).toBeLessThan(middle!.x)
    expect(motif.width).toBe(last!.x + last!.width)
    expect(motif.width).toBeGreaterThan(18)
  }
})

test('an arched or dashed skip bows over the middle node as one bezier; a short one is a straight stroke across it', () => {
  const arch = keyMotif({ kind: 'skip', ink: INK, stroke: 'arch' })
  const dashed = keyMotif({ kind: 'skip', ink: INK, stroke: 'dashed' })
  const plain = keyMotif({ kind: 'skip', ink: INK, stroke: 'plain' })
  const middleTop = arch.blocks[1]!.y
  expect(arch.strokes[0]!.curve).toBe(true)
  expect(Math.min(...arch.strokes[0]!.points.map(p => p.y))).toBeLessThan(
    middleTop - 4,
  )
  expect(arch.strokes[0]!.dash).toBeUndefined()
  expect(dashed.strokes[0]!.points).toEqual(arch.strokes[0]!.points)
  expect(dashed.strokes[0]!.dash).toEqual([4, 3])
  expect(plain.strokes[0]!.curve).toBe(false)
  expect(plain.strokes[0]!.points.map(p => p.y)).toEqual([0, 0])
  expect(motifPath(arch.strokes[0]!)).toMatch(/^M8,3\.25C/)
  expect(motifPath(plain.strokes[0]!)).toBe('M8,0L22,0')
})

test("a line end draws one grey node and the drawing's line and tip leaving its right end", () => {
  const motif = keyMotif({ kind: 'lineEnd', ink: INK })
  const [node] = motif.blocks
  expect(motif.blocks).toHaveLength(1)
  const [line, tip] = motif.strokes
  expect(line!.points[0]).toEqual({ x: node!.x + node!.width, y: 0 })
  expect(line!.width).toBe(1.5)
  expect(tip!.points).toEqual(
    tipArms(line!.points[0]!, line!.points[1]!, 0.75, 1),
  )
  expect(tip!.width).toBe(tipStroke(0.75))
  expect(motif.width).toBe(Math.ceil(line!.points[1]!.x + 0.75))
})
