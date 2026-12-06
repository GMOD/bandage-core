import {
  inkUnderBox,
  sameInkOnPane,
  skipMidpoints,
  inkCoverUnderBox,
} from './drawnInk'

import type { InkBatch } from './drawnInk'

const frame = {
  scaleX: 2,
  scaleY: 2,
  translateX: 10,
  translateY: 10,
  width: 400,
  height: 300,
}

const box = (x: number, y: number) => ({
  x0: x - 5,
  x1: x + 5,
  y0: y - 5,
  y1: y + 5,
})

const none = () => false

// a node along y = 50 from x = 0 to 100, drawn 8 px wide; an arch from
// (0, 100) to (100, 100) whose top reaches y = 70, drawn 2 px wide
const batch: InkBatch = {
  nodeStrokes: [
    {
      mark: 'node',
      points: [
        { x: 0, y: 50 },
        { x: 100, y: 50 },
      ],
      thickness: 4,
      color: 0,
    },
  ],
  nodeStrokeRuns: new Map([['n', { start: 0, count: 1 }]]),
  edgeCurves: [
    {
      mark: 'link',
      curves: [
        {
          x0: 0,
          y0: 100,
          cx0: 0,
          cy0: 60,
          cx1: 100,
          cy1: 60,
          x1: 100,
          y1: 100,
        },
      ],
      thickness: 1,
      color: 0,
    },
  ],
  edgeCurveRuns: new Map([[7, { start: 0, count: 1 }]]),
}

test('a node is ink out to the half-width it is drawn at, on screen', () => {
  const under = inkUnderBox(batch, frame)
  expect(under(box(110, 110 - 8), none)).toBe(true)
  expect(under(box(110, 110 - 10), none)).toBe(false)
})

test("a link is ink along its curve as drawn, not along its ends' chord", () => {
  const under = inkUnderBox(batch, frame)
  expect(under(box(110, 10 + 2 * 70), none)).toBe(true)
  expect(under(box(110, 10 + 2 * 100), none)).toBe(false)
})

test('ink a box may cover is told by the node or link that paints it', () => {
  const under = inkUnderBox(batch, frame)
  expect(under(box(110, 110), ({ node }) => node === 'n')).toBe(false)
  expect(under(box(110, 150), ({ edge }) => edge === 7)).toBe(false)
  expect(under(box(110, 150), ({ node }) => node === 'n')).toBe(true)
})

const moved = (dx: number, edge = 7): InkBatch => ({
  ...batch,
  nodeStrokes: batch.nodeStrokes.map(stroke => ({
    ...stroke,
    points: stroke.points.map(({ x, y }) => ({ x: x + dx, y })),
  })),
  edgeCurveRuns: new Map([[edge, { start: 0, count: 1 }]]),
})

// a batch rebuilt for the same pane, as after a pan or a settled fit, paints
// what the last one did there
test('two batches paint the same ink on a pane where each stroke lies where the other draws it, as wide, for the same node or link', () => {
  expect(sameInkOnPane(batch, moved(0), frame)).toBe(true)
  expect(sameInkOnPane(batch, moved(1), frame)).toBe(false)
  expect(sameInkOnPane(batch, moved(0, 8), frame)).toBe(false)
  expect(
    sameInkOnPane(
      batch,
      {
        ...moved(0),
        nodeStrokes: [{ ...batch.nodeStrokes[0]!, thickness: 5 }],
      },
      frame,
    ),
  ).toBe(false)
})

test('ink off the pane does not make two batches paint differently on it', () => {
  const far = {
    ...moved(0),
    nodeStrokes: [
      ...batch.nodeStrokes,
      {
        points: [{ x: 1000, y: 1000 }],
        mark: 'node' as const,
        thickness: 4,
        color: 0,
      },
    ],
  }
  expect(sameInkOnPane(batch, far, frame)).toBe(true)
  expect(
    sameInkOnPane(batch, far, {
      ...frame,
      translateX: -1990,
      translateY: -1990,
    }),
  ).toBe(false)
})

const line = (x0: number, y0: number, x1: number, y1: number) => ({
  x0,
  y0,
  cx0: x0,
  cy0: y0,
  cx1: x1,
  cy1: y1,
  x1,
  y1,
})

const skipBatch = (edgeCurves: InkBatch['edgeCurves']): InkBatch => ({
  nodeStrokes: [],
  nodeStrokeRuns: new Map(),
  edgeCurves,
  edgeCurveRuns: new Map([[3, { start: 0, count: edgeCurves.length }]]),
})

const square = { scaleX: 1, scaleY: 1 }

const expectNear = (
  p: { x: number; y: number } | undefined,
  x: number,
  y: number,
  digits = 2,
) => {
  expect(p?.x).toBeCloseTo(x, digits)
  expect(p?.y).toBeCloseTo(y, digits)
}

test("a skip's middle is the top of its arch as drawn, to the half px the arch is flattened to", () => {
  const arch = skipBatch([{ ...batch.edgeCurves[0]!, skip: true, arch: true }])
  expectNear(skipMidpoints(arch, square).get(3), 50, 70, 0)
})

test("a skip's middle is halfway along on screen, not in layout units", () => {
  const bent = skipBatch([
    {
      mark: 'deletion',
      curves: [line(0, 0, 10, 0), line(10, 0, 10, 10)],
      thickness: 1,
      color: 0,
      skip: true,
    },
  ])
  expectNear(skipMidpoints(bent, square).get(3), 10, 0)
  expectNear(skipMidpoints(bent, { scaleX: 1, scaleY: 3 }).get(3), 10, 10 / 3)
})

test("a dashed skip's middle counts the gaps between its dashes", () => {
  const dashed = skipBatch([
    {
      mark: 'deletion',
      curves: [line(0, 0, 10, 0)],
      thickness: 1,
      color: 0,
      skip: true,
      dashed: true,
    },
    {
      mark: 'deletion',
      curves: [line(20, 0, 30, 0)],
      thickness: 1,
      color: 0,
      skip: true,
      dashed: true,
    },
    {
      mark: 'deletion',
      curves: [line(70, 0, 80, 0)],
      thickness: 1,
      color: 0,
      skip: true,
      dashed: true,
    },
  ])
  expectNear(skipMidpoints(dashed, square).get(3), 40, 0)
})

test('a skip drawn only by lanes has its middle in the middle of the band', () => {
  const lanes = skipBatch([
    {
      mark: 'lane',
      curves: [line(0, 0, 100, 0)],
      thickness: 1,
      color: 0,
      walk: 0,
      pass: 0,
      skip: true,
    },
    {
      mark: 'lane',
      curves: [line(0, 4, 100, 4)],
      thickness: 1,
      color: 0,
      walk: 1,
      pass: 0,
      skip: true,
    },
  ])
  expectNear(skipMidpoints(lanes, square).get(3), 50, 2)
})

test('a skip drawn plainly is placed on that stroke, not between it and a lane', () => {
  const both = skipBatch([
    {
      mark: 'deletion',
      curves: [line(0, 0, 100, 0)],
      thickness: 1,
      color: 0,
      skip: true,
    },
    {
      mark: 'lane',
      curves: [line(0, 8, 100, 8)],
      thickness: 1,
      color: 0,
      walk: 0,
      pass: 0,
      skip: true,
    },
  ])
  expectNear(skipMidpoints(both, square).get(3), 50, 0)
})

test('a link that skips nothing has no middle', () => {
  expect(skipMidpoints(batch, square).size).toBe(0)
})

// r1, r2 and r3 on chr1's reference, alt off it; a walk's lane on each, a
// plain link r1-r2, an arch r1-r3 skipping r2, and a link r2-alt; then those
// links drawn for no walk, one the nodes hide, a skip too short on screen
// for dashes and one drawn as a plain link
const onChr1 = (id: string, rank = 0) => ({
  id,
  name: id,
  length: 100,
  depth: 2,
  stable: { refName: 'chr1', start: 0, rank },
})
const threadGraph = {
  nodes: [onChr1('r1'), onChr1('r2'), onChr1('r3'), onChr1('alt', 1)],
  edges: [
    { from: 'r1', to: 'r2' },
    { from: 'r1', to: 'r3' },
    { from: 'r2', to: 'alt' },
    { from: 'r1', to: 'r2' },
    { from: 'r1', to: 'r3' },
    { from: 'r1', to: 'r2' },
    { from: 'r1', to: 'r3' },
    { from: 'r1', to: 'r3' },
  ],
}
const laneAt = (y: number) => ({
  points: [
    { x: 0, y },
    { x: 100, y },
  ],
  mark: 'lane' as const,
  thickness: 2,
  color: 0,
  walk: 0,
})
const linkAt = (
  y: number,
  { span, walk, along }: { span?: number; walk?: number; along?: true } = {},
) => ({
  curves: [{ x0: 0, y0: y, cx0: 30, cy0: y, cx1: 60, cy1: y, x1: 100, y1: y }],
  mark: 'link' as const,
  thickness: 2,
  color: 0,
  ...(walk !== undefined && { walk }),
  ...(span !== undefined && { skip: true, span }),
  ...(along && { along }),
})
const threads: InkBatch = {
  nodeStrokes: [laneAt(0), laneAt(20), laneAt(40), laneAt(60)],
  nodeStrokeRuns: new Map(
    ['r1', 'r2', 'r3', 'alt'].map((id, i) => [id, { start: i, count: 1 }]),
  ),
  edgeCurves: [
    linkAt(80, { walk: 0 }),
    linkAt(100, { walk: 0, span: 200 }),
    linkAt(120, { walk: 0 }),
    linkAt(140),
    linkAt(160, { span: 200 }),
    linkAt(180, { along: true }),
    linkAt(200, { span: 6 }),
    linkAt(220, { span: 0 }),
  ],
  edgeCurveRuns: new Map(
    [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i, { start: i, count: 1 }]),
  ),
}

test("a thread runs along a refName on any of its reference nodes and the plain links between them, and parts from it off them or on a skip's arch; a link no walk draws is a skip's arch where it is drawn long enough for dashes, else a plain link, and one the nodes hide is none", () => {
  const under = inkCoverUnderBox(threads, threadGraph, {
    scaleX: 2,
    scaleY: 1,
    translateX: 10,
    translateY: 5,
  })
  const at = (y: number) => under(box(110, y + 5), 'chr1')
  expect(
    [0, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200, 220].map(at),
  ).toEqual([
    'along',
    'along',
    'along',
    'parting',
    'along',
    'parting',
    'parting',
    'link',
    'skip',
    'none',
    'link',
    'link',
  ])
  expect(at(10)).toBe('none')
  expect(under(box(110, 5), 'chr2')).toBe('parting')
  expect(under(box(500, 5), 'chr1')).toBe('none')
})
