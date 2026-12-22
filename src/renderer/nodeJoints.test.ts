import { expect, test } from 'vitest'

import { nodeJoints } from './nodeJoints'

import type { GraphNode, NodeSegment } from '../types'
import type { NodeStroke, Run } from './types'

const reference = (id: string, start: number, length: number): GraphNode => ({
  id,
  name: id,
  length,
  depth: 1,
  stable: { refName: 'chr1', start, rank: 0 },
})

const line = (x0: number, x1: number, y = 0): NodeSegment[] => [
  { x: x0, y },
  { x: x1, y },
]

// each node one body stroke `half` px each side of its line, and a walk's
// line over it
function strokesOf(
  positions: Record<string, NodeSegment[]>,
  half: Record<string, number>,
) {
  const nodeStrokes: NodeStroke[] = []
  const nodeStrokeRuns = new Map<string, Run>()
  for (const [id, points] of Object.entries(positions)) {
    nodeStrokeRuns.set(id, { start: nodeStrokes.length, count: 2 })
    nodeStrokes.push(
      { points, mark: 'node', thickness: half[id] ?? 9, color: 0 },
      { points, mark: 'lane', thickness: 1.5, color: 0, walk: 0 },
    )
  }
  return { nodeStrokes, nodeStrokeRuns }
}

const iso = { scaleX: 1, scaleY: 1 }

test('a reference node meets the next it abuts across a cut at the middle of the gap between them, as wide as the wider body', () => {
  const nodes = [reference('a+', 0, 100), reference('b+', 100, 50)]
  const positions = { 'a+': line(0, 20), 'b+': line(24, 34) }
  expect(
    nodeJoints(nodes, positions, strokesOf(positions, { 'b+': 12 }), iso),
  ).toEqual([{ x: 22, y: 0, nx: -0, ny: 1, halfWidth: 12 }])
})

test('the cut stands across the reference where it runs, and across the first node where the two meet at a point', () => {
  const nodes = [reference('a+', 0, 100), reference('b+', 100, 50)]
  const apart = {
    'a+': [
      { x: 0, y: 0 },
      { x: 0, y: 10 },
    ],
    'b+': [
      { x: 0, y: 14 },
      { x: 0, y: 20 },
    ],
  }
  const [down] = nodeJoints(nodes, apart, strokesOf(apart, {}), iso)
  expect([down!.nx, down!.ny]).toEqual([-1, 0])
  const met = { 'a+': line(0, 10), 'b+': line(10, 20) }
  const [at] = nodeJoints(nodes, met, strokesOf(met, {}), iso)
  expect(at).toMatchObject({ x: 10, y: 0, ny: 1 })
})

test('a node read against its strand meets the next at the end its line starts from, the end the reference reads last', () => {
  const nodes = [reference('a-', 0, 100), reference('b+', 100, 50)]
  const forwards = { 'a-': line(0, 20), 'b+': line(24, 34) }
  expect(nodeJoints(nodes, forwards, strokesOf(forwards, {}), iso)).toEqual([])
  const backwards = { 'a-': line(20, 0), 'b+': line(24, 34) }
  expect(
    nodeJoints(nodes, backwards, strokesOf(backwards, {}), iso)[0],
  ).toMatchObject({ x: 22, y: 0 })
})

test('no cut where the nodes do not abut on the reference, lie further apart than their ink, or one has no body of its own', () => {
  const gap = [reference('a+', 0, 100), reference('b+', 110, 50)]
  const near = { 'a+': line(0, 20), 'b+': line(24, 34) }
  expect(nodeJoints(gap, near, strokesOf(near, {}), iso)).toEqual([])
  const nodes = [reference('a+', 0, 100), reference('b+', 100, 50)]
  const far = { 'a+': line(0, 20), 'b+': line(60, 70) }
  expect(nodeJoints(nodes, far, strokesOf(far, {}), iso)).toEqual([])
  expect(nodeJoints(nodes, near, strokesOf(near, { 'a+': 0 }), iso)).toEqual([])
  expect(
    nodeJoints(nodes, near, strokesOf(near, {}), iso, id => id === 'b+'),
  ).toEqual([])
})

test('a node off the reference makes no cut', () => {
  const nodes: GraphNode[] = [
    reference('a+', 0, 100),
    { id: 'i+', name: 'i', length: 30, depth: 1 },
    reference('b+', 100, 50),
  ]
  const positions = {
    'a+': line(0, 20),
    'i+': line(21, 23, 10),
    'b+': line(24, 34),
  }
  expect(
    nodeJoints(nodes, positions, strokesOf(positions, {}), iso),
  ).toHaveLength(1)
})

test('joints each under JOINT_MERGE_PX on screen from the last are cut once, at the middle one of the run', () => {
  const nodes = [
    reference('a+', 0, 100),
    reference('b+', 100, 10),
    reference('c+', 110, 10),
    reference('d+', 120, 100),
    reference('e+', 220, 100),
  ]
  const positions = {
    'a+': line(0, 20),
    'b+': line(20, 24),
    'c+': line(24, 28),
    'd+': line(28, 60),
    'e+': line(60, 90),
  }
  expect(
    nodeJoints(nodes, positions, strokesOf(positions, {}), iso).map(j => j.x),
  ).toEqual([24, 60])
  // a zoom that spreads them apart cuts each
  expect(
    nodeJoints(nodes, positions, strokesOf(positions, {}), {
      scaleX: 2,
      scaleY: 2,
    }).map(j => j.x),
  ).toEqual([20, 24, 28, 60])
})

test('the cut of a run of short nodes stands where it does whole when a window culls some of them', () => {
  const ids = ['a+', 'b+', 'c+', 'd+', 'e+', 'f+']
  const nodes = ids.map((id, i) => reference(id, i * 10, 10))
  const positions = Object.fromEntries(
    ids.map((id, i) => [id, line(i * 4, i * 4 + 4)]),
  )
  const whole = nodeJoints(nodes, positions, strokesOf(positions, {}), iso)
  expect(whole).toHaveLength(1)
  const { 'a+': _a, 'b+': _b, ...inView } = positions
  const culled = new Map([
    ['a+', 9],
    ['b+', 9],
  ])
  expect(
    nodeJoints(nodes, positions, strokesOf(inView, {}), iso, undefined, culled),
  ).toEqual(whole)
})
