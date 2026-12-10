import { loadFmmm } from '@jbrowse/graph-fmmm-layout'

import { gfaGraph } from '../gfa/gfaTables'
import { forceLayout } from '../pipeline'
import { heldApart, heldArches } from './heldApart'
import { clipToWindow } from './trimToWindow'

import type { EngineSettings, LayoutEngine } from '../pipeline'

// A cut of 1-3 that followed links one hop out: p and q lie 20 kb before 1,
// abutting each other but unlinked, p skipping on to 3 and q to an allele a
// that rejoins at 2; r lies past 3, reached from 3 alone.
const RGFA = [
  'S\tp\t*\tLN:i:300\tSN:Z:chr6\tSO:i:0\tSR:i:0',
  'S\tq\t*\tLN:i:500\tSN:Z:chr6\tSO:i:300\tSR:i:0',
  'S\t1\t*\tLN:i:8000\tSN:Z:chr6\tSO:i:20000\tSR:i:0',
  'S\t2\t*\tLN:i:20000\tSN:Z:chr6\tSO:i:28000\tSR:i:0',
  'S\t3\t*\tLN:i:8000\tSN:Z:chr6\tSO:i:48000\tSR:i:0',
  'S\tr\t*\tLN:i:400\tSN:Z:chr6\tSO:i:70000\tSR:i:0',
  'S\ta\t*\tLN:i:50\tSN:Z:HG1#1#c\tSO:i:0\tSR:i:1',
  'L\t1\t+\t2\t+\t0M',
  'L\t2\t+\t3\t+\t0M',
  'L\tp\t+\t3\t+\t0M',
  'L\tq\t+\ta\t+\t0M',
  'L\ta\t+\t2\t+\t0M',
  'L\t3\t+\tr\t+\t0M',
].join('\n')

const graph = gfaGraph(RGFA)
const indexOf = (from: string, to: string) =>
  graph.edges.findIndex(e => e.from === from && e.to === to)

const engine: LayoutEngine = async request => {
  const bandage = await loadFmmm()
  return {
    result: bandage.computeLayout(request.graph, request.options),
    duration: 0,
  }
}

const settings: EngineSettings = {
  layout: { quality: 1, linear: false, spread: 'auto' },
}

test('reference a cut reached past a gap is held apart, tied in order to the reference toward the window, with only its links across the gap kept out of the layout', () => {
  const { pieces, ties, links } = heldApart(graph)
  expect(pieces).toEqual(new Set(['p+', 'q+', 'r+']))
  expect(ties).toEqual([
    { from: 'p+', to: 'q+' },
    { from: 'q+', to: '1+' },
    { from: '3+', to: 'r+' },
  ])
  expect(links).toEqual(new Set([indexOf('p+', '3+'), indexOf('3+', 'r+')]))
})

test('a reference read off paths, which leaves a gap wherever it passes a segment twice, holds nothing apart', () => {
  const { pieces, ties, links } = heldApart({ ...graph, anchoredBy: 'paths' })
  expect(pieces.size + ties.length + links.size).toBe(0)
})

test('a skip from a piece arches clear on the side with less ink, at least its share of the chord high', () => {
  const skip = indexOf('p+', '3+')
  const route = heldArches(
    graph,
    {
      'p+': [
        { x: -10, y: 0 },
        { x: 0, y: 0 },
      ],
      '3+': [
        { x: 100, y: 0 },
        { x: 110, y: 0 },
      ],
      '2+': [
        { x: 40, y: 0 },
        { x: 50, y: 40 },
      ],
    },
    [skip],
  )[skip]!
  expect(route[0]).toEqual({ x: 0, y: 0 })
  expect(route.at(-1)).toEqual({ x: 100, y: 0 })
  expect(route[route.length >> 1]!.x).toBeCloseTo(50)
  expect(route[route.length >> 1]!.y).toBeCloseTo(-12)
})

test('a force layout keeps a piece at its end of the reference and arches its skip over what it skips', async () => {
  const { result } = await forceLayout(graph, settings, engine)
  const at = (id: string) => result.nodePositions[id]!
  const p = at('p+').at(-1)!
  const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y)
  expect(gap(p, at('1+')[0]!)).toBeLessThan(gap(p, at('3+')[0]!) / 4)
  const route = result.deletionRoutes![indexOf('p+', '3+')]!
  expect(route[0]).toEqual(p)
  expect(route.at(-1)).toEqual(at('3+')[0])
})

test('a piece of abutting linked segments keeps its own links in the layout and stays at the end of the reference', async () => {
  const linked = gfaGraph(
    [
      ...RGFA.split('\n').filter(line => !line.includes('\tr\t')),
      'L\tp\t+\tq\t+\t0M',
    ].join('\n'),
  )
  const { ties, links } = heldApart(linked)
  expect(ties).toEqual([{ from: 'q+', to: '1+' }])
  expect(
    [...links].map(ei => `${linked.edges[ei]!.from}>${linked.edges[ei]!.to}`),
  ).toEqual(['p+>3+'])
  const { result } = await forceLayout(linked, settings, engine)
  const at = (id: string) => result.nodePositions[id]!
  const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y)
  const p = at('p+').at(-1)!
  expect(gap(p, at('1+')[0]!)).toBeLessThan(gap(p, at('3+')[0]!) / 4)
})

test("a clipped cut is measured at its segments' full extent, so reference clipped short beside the window is no piece", () => {
  const contiguous = gfaGraph(
    [
      'S\tA\t*\tLN:i:5000\tSN:Z:chr1\tSO:i:0\tSR:i:0',
      'S\tB\t*\tLN:i:5000\tSN:Z:chr1\tSO:i:5000\tSR:i:0',
      'S\tC\t*\tLN:i:5000\tSN:Z:chr1\tSO:i:10000\tSR:i:0',
      'S\tD\t*\tLN:i:5000\tSN:Z:chr1\tSO:i:15000\tSR:i:0',
      'L\tA\t+\tB\t+\t0M',
      'L\tB\t+\tC\t+\t0M',
      'L\tC\t+\tD\t+\t0M',
    ].join('\n'),
  )
  const clipped = clipToWindow(contiguous, { start: 6000, end: 14000 }, 50)
  expect(heldApart(clipped).pieces.size).toBe(0)
})

test('the reference with the most segments is the window, though a reached segment is longer', () => {
  const reached = gfaGraph(
    [
      RGFA,
      'S\tF\t*\tLN:i:100000\tSN:Z:chr6\tSO:i:200000\tSR:i:0',
      'L\t3\t+\tF\t+\t0M',
    ].join('\n'),
  )
  expect(heldApart(reached).pieces).toEqual(new Set(['p+', 'q+', 'r+', 'F+']))
})

test('an arch clears a node that crosses its chord with no point inside it', () => {
  const skip = indexOf('p+', '3+')
  const route = heldArches(
    graph,
    {
      'p+': [
        { x: -10, y: 0 },
        { x: 0, y: 0 },
      ],
      '3+': [
        { x: 100, y: 0 },
        { x: 110, y: 0 },
      ],
      '2+': [
        { x: -50, y: 30 },
        { x: 150, y: 30 },
      ],
      'a+': [
        { x: 50, y: -5 },
        { x: 50, y: -6 },
      ],
    },
    [skip],
  )[skip]!
  expect(route[route.length >> 1]!.y).toBeCloseTo(-12)
})
