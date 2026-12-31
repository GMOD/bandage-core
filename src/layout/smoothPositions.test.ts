import { CURVE_PIECES, smoothPositions } from './smoothPositions'

import type { Graph, GraphEdge, NodeSegment } from '../types'

const graphOf = (ids: string[], edges: GraphEdge[]) =>
  ({
    nodes: ids.map(id => ({ id, name: id, length: 100, depth: 1 })),
    edges,
  }) as unknown as Graph

const heading = (a: NodeSegment, b: NodeSegment) =>
  Math.atan2(b.y - a.y, b.x - a.x)

const degrees = (radians: number) => Math.abs((radians * 180) / Math.PI)

test('a line passes through every point the layout placed and keeps its two ends, each segment in CURVE_PIECES pieces', () => {
  const line = [
    { x: 0, y: 0 },
    { x: 10, y: 2 },
    { x: 20, y: 0 },
  ]
  const smooth = smoothPositions(graphOf(['a'], []), { a: line }).a!
  expect(smooth).toHaveLength((line.length - 1) * CURVE_PIECES + 1)
  line.forEach((p, i) => {
    expect(smooth[i * CURVE_PIECES]).toEqual(p)
  })
})

test('a straight line stays straight', () => {
  const smooth = smoothPositions(graphOf(['a'], []), {
    a: [
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 30, y: 0 },
    ],
  }).a!
  expect(smooth.every(p => Math.abs(p.y) < 1e-9)).toBe(true)
})

test('two lines a link joins at a right angle bend toward each other at their ends, rather than meeting the link square on', () => {
  const positions = {
    a: [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
    ],
    b: [
      { x: 110, y: 10 },
      { x: 110, y: 60 },
      { x: 110, y: 110 },
    ],
  }
  const smooth = smoothPositions(
    graphOf(['a', 'b'], [{ from: 'a', to: 'b' }]),
    positions,
  )
  const a = smooth.a!
  const b = smooth.b!
  const out = heading(a.at(-2)!, a.at(-1)!)
  const into = heading(b[0]!, b[1]!)
  expect(degrees(out)).toBeGreaterThan(3)
  expect(degrees(into)).toBeLessThan(88)
  expect(a.at(-1)).toEqual(positions.a.at(-1))
  expect(b[0]).toEqual(positions.b[0])
})

test('at a fork a line heads for the neighbour most haplotypes take', () => {
  const positions = {
    a: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
    up: [
      { x: 110, y: 10 },
      { x: 110, y: 100 },
    ],
    down: [
      { x: 110, y: -10 },
      { x: 110, y: -100 },
    ],
  }
  const lastStep = (passesUp: number, passesDown: number) => {
    const a = smoothPositions(
      graphOf(
        ['a', 'up', 'down'],
        [
          { from: 'a', to: 'up', passes: passesUp },
          { from: 'a', to: 'down', passes: passesDown },
        ],
      ),
      positions,
    ).a!
    return a.at(-1)!.y - a.at(-2)!.y
  }
  expect(lastStep(5, 1)).toBeGreaterThan(0)
  expect(lastStep(1, 5)).toBeLessThan(0)
})

test('a link into a node whose id reads it reversed joins the end the layout drew first, as the id and the link strands together say', () => {
  const smooth = smoothPositions(
    graphOf(
      ['w+', 'x-'],
      [{ from: 'w+', to: 'x-', fromStrand: '+', toStrand: '-' }],
    ),
    {
      'w+': [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 100, y: 0 },
      ],
      'x-': [
        { x: 110, y: 0 },
        { x: 160, y: 40 },
        { x: 200, y: 80 },
      ],
    },
  )
  expect(smooth['w+']!.every(p => Math.abs(p.y) < 1e-9)).toBe(true)
})

test('where the reference is held level its nodes stay straight beside an insertion most haplotypes have, whose own end still heads for them', () => {
  const graph = graphOf(
    ['ref', 'next', 'insertion'],
    [
      { from: 'ref', to: 'next', passes: 1 },
      { from: 'ref', to: 'insertion', passes: 9 },
    ],
  )
  const anchored = {
    ...graph,
    nodes: graph.nodes.map(node =>
      node.id === 'insertion'
        ? node
        : { ...node, stable: { name: 'chr1', start: 0, rank: 0 } },
    ),
  } as Graph
  const positions = {
    ref: [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 100, y: 0 },
    ],
    next: [
      { x: 120, y: 0 },
      { x: 200, y: 0 },
    ],
    insertion: [
      { x: 110, y: 40 },
      { x: 160, y: 60 },
      { x: 210, y: 40 },
    ],
  }
  const free = smoothPositions(anchored, positions)
  const level = smoothPositions(anchored, positions, { level: true })
  expect(free.ref!.some(p => Math.abs(p.y) > 0.5)).toBe(true)
  expect(level.ref!.every(p => Math.abs(p.y) < 1e-9)).toBe(true)
  expect(level.ref).toHaveLength(free.ref!.length)
  expect(level.insertion).toEqual(free.insertion)
})
