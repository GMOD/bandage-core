import { layoutEngine } from '../layoutEngines'
import { meanDepth } from '../nodeWidths'
import { forceLayout } from '../pipeline'
import { drawnBpOf, PAST_READ_SHARE } from './drawnScale'

import type { Graph, GraphNode } from '../types'

const node = (id: string, length: number, more: Partial<GraphNode> = {}) => ({
  id,
  name: id,
  length,
  depth: 1,
  ...more,
})

const onReference = (start: number) => ({
  stable: { refName: 'chr', start, rank: 0 },
})

test("a node off the reference that goes on past the window draws at no more than an eighth of the reference's bp, and any other at its own", () => {
  const nodes = [
    node('r1', 30_000, onReference(0)),
    node('r2', 10_000, { ...onReference(30_000), continuesPastRead: 'end' }),
    node('inside', 1_000_000),
    node('leaves', 1_000_000, { continuesPastRead: 'end' }),
    node('short', 2000, { continuesPastRead: 'start' }),
    node('ends', 0, { continuesPastRead: 'end' }),
  ]
  expect(nodes.map(drawnBpOf({ nodes }))).toEqual([
    30_000,
    10_000,
    1_000_000,
    40_000 * PAST_READ_SHARE,
    2000,
    0,
  ])
})

test('with no reference to measure against, every node draws at its own bp', () => {
  const nodes = [node('leaves', 9000, { continuesPastRead: 'end' })]
  expect(nodes.map(drawnBpOf({ nodes }))).toEqual([9000])
})

// 40 kb of reference that a walk leaves for `leaving` bp of its own, going on
// past the window
const departed = (leaving: number): Graph => ({
  name: 'departed',
  nodes: [
    { ...node('r1+', 20_000, onReference(0)), depth: 9 },
    { ...node('r2+', 20_000, onReference(20_000)), depth: 9 },
    node('leaves+', leaving, { continuesPastRead: 'end' }),
  ],
  edges: [
    { from: 'r1+', to: 'r2+' },
    { from: 'r1+', to: 'leaves+' },
  ],
})

test('a force layout draws a megabase leaving the window beside its 40 kb no longer than 5 kb, on the graph as given and on the one its walk events were drawn on', async () => {
  const drawn = async (graph: Graph) =>
    (await forceLayout(graph, {}, layoutEngine)).result.nodePositions
  const megabase = departed(1_000_000)
  const capped = await drawn(departed(5000))
  expect(await drawn(megabase)).toEqual(capped)
  expect(await drawn({ ...megabase, walkEventsOn: megabase })).toEqual(
    await drawn({ ...departed(5000), walkEventsOn: departed(5000) }),
  )
  expect(megabase.nodes[2]!.length).toBe(1_000_000)
})

test('mean depth weighs a node leaving the window at the bp it is drawn at', () => {
  expect(meanDepth(departed(1_000_000))).toBe(meanDepth(departed(5000)))
})
