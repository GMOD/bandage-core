import { loadFmmm } from '@jbrowse/graph-fmmm-layout'

import { closableLinks, deletionEdges } from '../deletionEdges'
import { gfaGraph } from '../gfa/gfaTables'
import { forceLayout } from '../pipeline'
import { routeNodes, withDeletionRoutes } from './deletionRoutes'
import { mergeRuns } from './mergeRuns'

import type { EngineRequest, EngineSettings, LayoutEngine } from '../pipeline'

// 2 is 20 kb of reference that 1 -> 3 skips; 4 is an allele beside 2.
const RGFA = [
  'S\t1\t*\tLN:i:8000\tSN:Z:chr6\tSO:i:0\tSR:i:0',
  'S\t2\t*\tLN:i:20000\tSN:Z:chr6\tSO:i:8000\tSR:i:0',
  'S\t3\t*\tLN:i:8000\tSN:Z:chr6\tSO:i:28000\tSR:i:0',
  'S\t4\t*\tLN:i:300\tSN:Z:HG1#1#c\tSO:i:0\tSR:i:1',
  'L\t1\t+\t2\t+\t0M',
  'L\t2\t+\t3\t+\t0M',
  'L\t1\t+\t3\t+\t0M',
  'L\t1\t+\t4\t+\t0M',
  'L\t4\t+\t3\t+\t0M',
].join('\n')

const graph = gfaGraph(RGFA)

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

function length(points: { x: number; y: number }[]) {
  let sum = 0
  for (let i = 1; i < points.length; i++) {
    sum += Math.hypot(
      points[i]!.x - points[i - 1]!.x,
      points[i]!.y - points[i - 1]!.y,
    )
  }
  return sum
}

test('a deletion link runs through a node of its own, strands kept', () => {
  const deletions = deletionEdges(graph)
  const { graph: routed, routes } = withDeletionRoutes(graph, deletions)
  const id = routes.get(deletions[0]!.edgeIndex)!
  expect(routed.nodes.map(n => n.id)).toContain(id)
  expect(routed.edges).toHaveLength(graph.edges.length + 1)
  expect(routed.edges).toContainEqual({ from: '1+', fromStrand: '+', to: id })
  expect(routed.edges).toContainEqual({ from: id, to: '3+', toStrand: '+' })
  expect(routed.edges).not.toContainEqual(graph.edges[deletions[0]!.edgeIndex])
})

const routeLengths = (reference: number, budget = Infinity, floor = 0) => {
  const deletions = deletionEdges(graph)
  const { routes } = withDeletionRoutes(graph, deletions)
  const opts = {
    nodeLengthPerMegabase: 1_000_000,
    minimumNodeLength: 1,
    nodeSegmentLength: 20,
    edgeLength: 5,
  }
  return routeNodes(
    graph,
    deletions,
    routes,
    bp => bp,
    opts,
    budget,
    reference,
    [],
    floor,
  ).map(n => n.length)
}

test('a route is as long as its skip from 18% of the reference, half as long under 9%, and between them between', () => {
  // 1 -> 3 skips 2's 20 kb
  expect(routeLengths(36_000)).toEqual([20_000])
  expect(routeLengths(20_000 / 0.18)).toEqual([20_000])
  expect(routeLengths(20_000 / 0.135)).toEqual([15_000])
  expect(routeLengths(20_000 / 0.09)).toEqual([10_000])
  expect(routeLengths(1_000_000)).toEqual([10_000])
})

test('routes over their budget shrink alike to fit it', () => {
  expect(routeLengths(36_000, 2500)).toEqual([2500])
})

test('a route is drawn at least its floor, over its budget too', () => {
  expect(routeLengths(1_000_000, Infinity, 30_000)).toEqual([30_000])
  expect(routeLengths(36_000, 2500, 4000)).toEqual([4000])
  expect(routeLengths(36_000, Infinity, 4000)).toEqual([20_000])
})

test('a route node never merges into a run', () => {
  // 1's end holds only the link to the route, so without `alone` the two
  // would join one chain
  const solo = gfaGraph(
    [
      'S\t1\t*\tLN:i:100\tSN:Z:chr6\tSO:i:0\tSR:i:0',
      'S\t3\t*\tLN:i:100\tSN:Z:chr6\tSO:i:500\tSR:i:0',
      'L\t1\t+\t3\t+\t0M',
    ].join('\n'),
  )
  const routed = withDeletionRoutes(solo, deletionEdges(solo))
  expect(mergeRuns(routed.graph).runs.size).toBe(1)
  expect(mergeRuns(routed.graph, routed.ids).runs.size).toBe(0)
})

test('a force layout lays the deletion out as a route between its ends', async () => {
  const { result } = await forceLayout(graph, settings, engine)
  const [deletion] = deletionEdges(graph)
  const route = result.deletionRoutes?.[deletion!.edgeIndex]
  expect(route!.length).toBeGreaterThan(1)
  expect(Object.keys(result.nodePositions).sort()).toEqual(
    graph.nodes.map(n => n.id).sort(),
  )
  const from = result.nodePositions['1+']!
  const to = result.nodePositions['3+']!
  const gap = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y)
  const nearest = (p: { x: number; y: number }, ends: typeof from) =>
    Math.min(gap(p, ends[0]!), gap(p, ends.at(-1)!))
  expect(nearest(route![0]!, from)).toBeLessThan(nearest(route![0]!, to))
  expect(nearest(route!.at(-1)!, to)).toBeLessThan(
    nearest(route!.at(-1)!, from),
  )
  // 20 kb of 36 kb, so as long as the skipped reference, give or take the
  // simulation
  const skipped = length(result.nodePositions['2+']!)
  expect(length(route!)).toBeGreaterThan(skipped * 0.75)
  expect(length(route!)).toBeLessThan(skipped * 1.25)
  expect(result.extent).toBeDefined()
})

// an allele as long as the reference it replaces, which no route pads
// (replacementFeet.ts)
const LONG_ALLELE = RGFA.replace('LN:i:300\t', 'LN:i:20000\t')

test('a graph without deletions lays out as before, with no routes', async () => {
  const plain = gfaGraph(
    LONG_ALLELE.split('\n')
      .filter(l => l !== 'L\t1\t+\t3\t+\t0M')
      .join('\n'),
  )
  const { result } = await forceLayout(plain, settings, engine)
  expect(result.deletionRoutes).toBeUndefined()
  expect(result.extent).toBeUndefined()
})

test('a force layout without deletion edges closes the bubble', async () => {
  const requests: EngineRequest[] = []
  const recording: LayoutEngine = request => {
    requests.push(request)
    return engine(request)
  }
  const { result } = await forceLayout(
    gfaGraph(LONG_ALLELE),
    { ...settings, deletions: { show: false } },
    recording,
  )
  expect(result.deletionRoutes).toBeUndefined()
  expect(requests[0]!.graph.nodes).toHaveLength(graph.nodes.length)
  expect(requests[0]!.graph.edges).not.toContainEqual(
    expect.objectContaining({ from: '1+', to: '3+' }),
  )
})

test('a deletion whose skipped reference the cut lost keeps its link', async () => {
  const cut = gfaGraph(
    RGFA.split('\n')
      .filter(l => !/^S\t[24]\t|\t[24]\t/.test(l))
      .join('\n'),
  )
  const [deletion] = deletionEdges(cut)
  const { result } = await forceLayout(
    cut,
    { ...settings, deletions: { show: false } },
    engine,
  )
  expect(result.deletionRoutes?.[deletion!.edgeIndex]).toBeDefined()
})

test('a deletion keeps its link when the cut lost a link it skips', () => {
  // 2 is in the graph but nothing links 1 to it, and no allele 4 joins 1 to 3
  const cut = gfaGraph(
    RGFA.split('\n')
      .filter(l => l !== 'L\t1\t+\t2\t+\t0M' && !l.includes('\t4\t'))
      .join('\n'),
  )
  expect(
    closableLinks(
      cut,
      deletionEdges(cut).map(d => d.edgeIndex),
    ).size,
  ).toBe(0)
  expect(
    closableLinks(
      graph,
      deletionEdges(graph).map(d => d.edgeIndex),
    ).size,
  ).toBe(1)
})
