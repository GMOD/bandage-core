import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

import { isBackbone } from '../anchoredNodes'
import { layoutEngine } from '../layoutEngines'
import { meanDepth } from '../nodeWidths'
import { forceLayout } from '../pipeline'
import { maxOf, minOf } from '../util/minMax'
import { drawnBpOf, PAST_READ_SHARE } from './drawnScale'

import type { Graph, NodeSegment } from '../types'

// The hosted HPRC walk file's cut of chr10:46,799,218-46,839,218 as the page
// reads it, folded at 1 kb by graph-fold's open-ends (5.0.0): 42,047 bp of
// GRCh38 over 12 nodes, a 0 bp node where 70 haplotypes' 12 kb deletion
// leaves past the window, and seven departures leaving 800 bp past its end,
// 509,625 to 1,122,987 bp, six of them hollow. Saved as the graph the layout
// is handed, with only the fields forceLayout reads; it lays out as the whole
// fold does
const isFold = (value: unknown): value is Omit<Graph, 'name'> =>
  typeof value === 'object' &&
  value !== null &&
  'nodes' in value &&
  Array.isArray(value.nodes) &&
  'edges' in value &&
  Array.isArray(value.edges)

function chr10Edge(): Graph {
  const fold: unknown = JSON.parse(
    gunzipSync(
      readFileSync(
        join(
          __dirname,
          '../../test_data/hosted/chr10-edge.open-ends.graph.json.gz',
        ),
      ),
    ).toString(),
  )
  if (!isFold(fold)) {
    throw new Error('chr10-edge holds no nodes and edges')
  }
  return { name: 'chr10-edge', ...fold }
}

const polylineLength = (points: readonly NodeSegment[]) =>
  points
    .slice(1)
    .reduce(
      (sum, p, i) => sum + Math.hypot(p.x - points[i]!.x, p.y - points[i]!.y),
      0,
    )

test('a node off the reference that goes on past the read draws at no more than an eighth of the reference, which spans most of the drawing, its own bp kept on the graph: at chr10:46.80 Mb, seven departures of 0.5 to 1.1 Mb beside 42 kb of GRCh38', async () => {
  const graph = chr10Edge()
  const reference = graph.nodes.filter(isBackbone)
  const open = graph.nodes.filter(
    node => !isBackbone(node) && node.continuesPastRead !== undefined,
  )
  expect(open.map(node => node.length).sort((a, b) => a - b)).toEqual([
    0, 509_625, 657_698, 657_966, 658_908, 662_043, 1_099_055, 1_122_987,
  ])
  const { result } = await forceLayout(
    graph,
    { layout: { mode: 'force', engine: 'stress' } },
    layoutEngine,
  )
  const positions = result.nodePositions
  const drawn = (id: string) => polylineLength(positions[id] ?? [])
  const referenceDrawn = reference.reduce((sum, n) => sum + drawn(n.id), 0)
  for (const node of open) {
    expect(drawn(node.id)).toBeLessThanOrEqual(referenceDrawn * PAST_READ_SHARE)
  }
  const xs = (ids: readonly string[]) =>
    ids.flatMap(id => (positions[id] ?? []).map(p => p.x))
  const all = xs(graph.nodes.map(n => n.id))
  const ref = xs(reference.map(n => n.id))
  expect((maxOf(ref) - minOf(ref)) / (maxOf(all) - minOf(all))).toBeGreaterThan(
    0.75,
  )
  // the graph keeps each node's own bp for its label and hover
  expect(maxOf(graph.nodes.map(n => n.length))).toBe(1_122_987)
})

test('the bp a node draws at, and weighs in the mean depth at, are its own but where it is off the reference and goes on past the read', () => {
  const graph = chr10Edge()
  const drawnBp = drawnBpOf(graph)
  const span = graph.nodes
    .filter(isBackbone)
    .reduce((sum, n) => sum + n.length, 0)
  expect(span).toBe(42_047)
  for (const node of graph.nodes) {
    expect(drawnBp(node)).toBe(
      !isBackbone(node) && node.continuesPastRead !== undefined
        ? Math.min(node.length, span * PAST_READ_SHARE)
        : node.length,
    )
  }
  // weighted by their own 5.4 Mb, the departures' one to eight haplotypes
  // would set the norm at 7, which the reference's 455 read against
  expect(meanDepth(graph)).toBeGreaterThan(200)
})
