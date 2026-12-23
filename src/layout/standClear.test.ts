import { standClear } from './standClear'

import type { Graph, NodeSegment } from '../types'

const stable = (start: number, rank: number) => ({
  refName: rank === 0 ? 'chr1' : 'alt',
  start,
  rank,
})

const node = (name: string, start: number, rank: number) => ({
  id: `${name}+`,
  name,
  length: 100,
  depth: 1,
  stable: stable(start, rank),
})

const graph: Graph = {
  name: 'g',
  nodes: [
    node('b0', 0, 0),
    node('b1', 100, 0),
    node('ins', 0, 1),
    node('other', 0, 1),
  ],
  edges: [
    { from: 'b0+', to: 'b1+' },
    { from: 'b0+', to: 'ins+' },
    { from: 'ins+', to: 'b1+' },
    { from: 'b0+', to: 'other+' },
    { from: 'other+', to: 'b1+' },
  ],
}

const fit = { width: 1200, height: 600 }

const line = (x0: number, x1: number): NodeSegment[] =>
  Array.from({ length: 11 }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / 10, y: 0 }))

const backbone = { 'b0+': line(0, 100), 'b1+': line(100, 200) }

const loopTowards = (angle: number, radius = 30) =>
  Array.from({ length: 41 }, (_, i) => {
    const t = angle + Math.PI + (2 * Math.PI * i) / 40
    return {
      x: 100 + radius * (Math.cos(angle) + Math.cos(t)),
      y: radius * (Math.sin(angle) + Math.sin(t)),
    }
  })

const steps = (points: readonly NodeSegment[]) =>
  points
    .slice(1)
    .map((p, i) => Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y))

const awayFromFoot = (points: readonly NodeSegment[]) =>
  points.filter(p => Math.hypot(p.x - 100, p.y) > 20)

test('a loop lying along the reference is turned about its foot to stand off it, its shape kept', () => {
  const along = loopTowards(0)
  const placed = standClear(graph, { ...backbone, 'ins+': along }, [], fit)
  const turned = placed['ins+']!
  expect(awayFromFoot(turned).every(p => Math.abs(p.y) > 5)).toBe(true)
  expect(turned[0]!.x).toBeCloseTo(100)
  expect(turned[0]!.y).toBeCloseTo(0)
  steps(turned).forEach((step, i) => {
    expect(step).toBeCloseTo(steps(along)[i]!)
  })
  expect(placed['b0+']).toEqual(backbone['b0+'])
})

test('a loop drawn in 80,000 points, as one of thousands of nodes is, is turned off the reference in no great time', () => {
  const plain = loopTowards(0, 6)
  const fine = plain.flatMap((b, i) => {
    const a = plain[i - 1] ?? b
    return Array.from({ length: 2000 }, (_, k) => ({
      x: a.x + ((b.x - a.x) * (k + 1)) / 2000,
      y: a.y + ((b.y - a.y) * (k + 1)) / 2000,
    }))
  })
  const turned = standClear(graph, { ...backbone, 'ins+': fine }, [], fit)[
    'ins+'
  ]!
  const tip = turned[41_000]!
  expect(Math.hypot(tip.x - 100, tip.y)).toBeCloseTo(12, 1)
  expect(Math.abs(tip.y)).toBeGreaterThan(5)
}, 5_000)

test('a loop standing clear of the reference is left where it is', () => {
  const clear = loopTowards(Math.PI / 2)
  expect(
    standClear(graph, { ...backbone, 'ins+': clear }, [], fit)['ins+'],
  ).toEqual(clear)
})

test('a loop lying over a deletion arc is turned off it', () => {
  const up = loopTowards(-Math.PI / 2)
  const arc = Array.from({ length: 21 }, (_, i) => ({
    x: 60 + 4 * i,
    y: -60,
  }))
  const turned = standClear(graph, { ...backbone, 'ins+': up }, [arc], fit)[
    'ins+'
  ]!
  expect(
    turned.every(p => arc.every(a => Math.hypot(p.x - a.x, p.y - a.y) > 3)),
  ).toBe(true)
})

test('two loops lying over each other on one foot end apart', () => {
  const placed = standClear(
    graph,
    {
      ...backbone,
      'ins+': loopTowards(Math.PI / 2),
      'other+': loopTowards(Math.PI / 2, 29),
    },
    [],
    fit,
  )
  const ins = awayFromFoot(placed['ins+']!)
  expect(
    awayFromFoot(placed['other+']!).every(p =>
      ins.every(q => Math.hypot(p.x - q.x, p.y - q.y) > 3),
    ),
  ).toBe(true)
})

test("a bubble's arm, whose feet stand apart, is left where it is", () => {
  const arm = [
    { x: 0, y: 0 },
    { x: 100, y: 3 },
    { x: 200, y: -3 },
  ]
  const positions = { 'b0+': line(0, 100), 'b1+': line(300, 400), 'ins+': arm }
  expect(standClear(graph, positions, [], fit)['ins+']).toEqual(arm)
})

test('a wide loop on feet that stand apart on screen is not turned off them', () => {
  const wide = {
    'b0+': line(0, 500),
    'b1+': line(540, 1000),
  }
  // along the reference, 400 across on feet 40 apart
  const loop = [
    { x: 500, y: 0 },
    ...Array.from({ length: 41 }, (_, i) => ({ x: 500 + 10 * i, y: -2 })),
    ...Array.from({ length: 37 }, (_, i) => ({ x: 900 - 10 * i, y: 2 })),
    { x: 540, y: 0 },
  ]
  expect(standClear(graph, { ...wide, 'ins+': loop }, [], fit)['ins+']).toEqual(
    loop,
  )
})

const WIDE = 1120
const JUNCTIONS = 16

const junction = (i: number) => (WIDE * i) / (JUNCTIONS + 1)

const wideGraph = (loops: readonly number[]): Graph => ({
  name: 'wide',
  nodes: [
    ...Array.from({ length: JUNCTIONS + 1 }, (_, i) =>
      node(`w${i}`, i * 100, 0),
    ),
    ...loops.map((_, k) => node(`loop${k}`, 0, 1)),
  ],
  edges: [
    ...Array.from({ length: JUNCTIONS }, (_, i) => ({
      from: `w${i}+`,
      to: `w${i + 1}+`,
    })),
    ...loops.flatMap((at, k) => [
      { from: `w${at - 1}+`, to: `loop${k}+` },
      { from: `loop${k}+`, to: `w${at}+` },
    ]),
  ],
})

const wideBackbone = (dx = 0, dy = 0) =>
  Object.fromEntries(
    Array.from({ length: JUNCTIONS + 1 }, (_, i) => [
      `w${i}+`,
      [
        { x: dx + junction(i), y: dy },
        { x: dx + junction(i + 1), y: dy },
      ],
    ]),
  )

const tailFrom = (foot: NodeSegment, angle: number, length = 100) => [
  foot,
  {
    x: foot.x + length * Math.cos(angle),
    y: foot.y + length * Math.sin(angle),
  },
]

const loopFrom = (foot: NodeSegment, angle: number, radius: number) =>
  Array.from({ length: 41 }, (_, i) => {
    const t = angle + Math.PI + (2 * Math.PI * i) / 40
    return {
      x: foot.x + radius * (Math.cos(angle) + Math.cos(t)),
      y: foot.y + radius * (Math.sin(angle) + Math.sin(t)),
    }
  })

const middle = (points: readonly NodeSegment[]) => ({
  x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length,
})

const TURN = Math.PI / 12

const turnsTaken = (
  before: readonly NodeSegment[],
  after: readonly NodeSegment[],
  foot: NodeSegment,
) => {
  const heading = (points: readonly NodeSegment[]) =>
    Math.atan2(middle(points).y - foot.y, middle(points).x - foot.x)
  const turns = Math.round((heading(after) - heading(before)) / TURN)
  return ((((turns + 11) % 24) + 24) % 24) - 11
}

const seeded = (seed: number) => {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

test('a tail along the reference takes the first turn that leaves no ink within three touching widths, not the first that only stops touching', () => {
  const foot = { x: junction(8), y: 0 }
  const along = tailFrom(foot, 0)
  const placed = standClear(
    wideGraph([8]),
    { ...wideBackbone(), 'loop0+': along },
    [],
    fit,
  )
  expect(turnsTaken(along, placed['loop0+']!, foot)).toBe(3)
})

test('a drawing at negative coordinates is turned as the same drawing at the origin is', () => {
  const [dx, dy] = [-50321.7, -7777.3]
  const foot = { x: dx + junction(8), y: dy }
  const along = tailFrom(foot, 0)
  const placed = standClear(
    wideGraph([8]),
    { ...wideBackbone(dx, dy), 'loop0+': along },
    [],
    fit,
  )
  expect(turnsTaken(along, placed['loop0+']!, foot)).toBe(3)
})

test('a tail a rounding error short of ink in the next cell over is turned off it', () => {
  const x = 14.999999999999998
  const tail = [
    { x, y: 0 },
    { x, y: 100 },
  ]
  const arc = [
    { x: 17, y: 30 },
    { x: 17, y: 100 },
  ]
  const placed = standClear(
    graph,
    {
      'b0+': [
        { x: 0, y: 0 },
        { x: 15, y: 0 },
      ],
      'b1+': [
        { x: 15, y: 0 },
        { x: WIDE, y: 0 },
      ],
      'ins+': tail,
    },
    [arc],
    fit,
  )
  expect(placed['ins+']).not.toEqual(tail)
})

test('of three loops lying over each other on one foot the longest turns first, the next turns against where it went, and the last stays', () => {
  const foot = { x: junction(8), y: 0 }
  const loops = [60, 58, 56].map(radius => loopFrom(foot, Math.PI / 2, radius))
  const placed = standClear(
    wideGraph([8, 8, 8]),
    {
      ...wideBackbone(),
      ...Object.fromEntries(loops.map((loop, k) => [`loop${k}+`, loop])),
    },
    [],
    fit,
  )
  const turns = loops.map((loop, k) =>
    turnsTaken(loop, placed[`loop${k}+`]!, foot),
  )
  expect(turns).toEqual([12, 7, 0])
})

test('loops of many sizes at random turns along one reference, some over each other, each take the turn recorded here', () => {
  const random = seeded(7)
  const loops = Array.from({ length: 40 }, () => {
    const at = 1 + Math.floor(random() * JUNCTIONS)
    return {
      at,
      line: loopFrom(
        { x: junction(at), y: 0 },
        random() * 2 * Math.PI,
        15 + random() * 60,
      ),
    }
  })
  const placed = standClear(
    wideGraph(loops.map(loop => loop.at)),
    {
      ...wideBackbone(),
      ...Object.fromEntries(loops.map((loop, k) => [`loop${k}+`, loop.line])),
    },
    [],
    fit,
  )
  expect(
    loops.map((loop, k) =>
      turnsTaken(loop.line, placed[`loop${k}+`]!, {
        x: junction(loop.at),
        y: 0,
      }),
    ),
  ).toEqual([
    8, 4, -6, -1, 5, -7, -2, 3, -11, 1, 3, -11, 0, 10, -1, -10, -11, 0, -1, -3,
    -1, 5, 8, 6, -4, 0, 0, 5, 1, -1, 1, 2, -1, 3, 0, 8, 2, 5, 0, -2,
  ])
})

const ringAbout = (
  centre: NodeSegment,
  radius: number,
  from = 0,
  to = 2 * Math.PI,
) =>
  Array.from({ length: 181 }, (_, i) => {
    const t = from + ((to - from) * i) / 180
    return {
      x: centre.x + radius * Math.cos(t),
      y: centre.y + radius * Math.sin(t),
    }
  })

test('a tail ringed by ink on every side takes the turn that crosses least of it, though turns tried sooner cross some', () => {
  const foot = { x: junction(8), y: 0 }
  const along = tailFrom(foot, 0)
  const gap = { from: (140 * Math.PI) / 180, to: (460 * Math.PI) / 180 }
  const placed = standClear(
    wideGraph([8]),
    { ...wideBackbone(), 'loop0+': along },
    [ringAbout(foot, 40), ringAbout(foot, 70, gap.from, gap.to)],
    fit,
  )
  expect(turnsTaken(along, placed['loop0+']!, foot)).toBe(8)
})
