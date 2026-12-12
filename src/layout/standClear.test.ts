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
