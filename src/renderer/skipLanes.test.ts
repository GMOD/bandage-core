import { drawnMarks } from '../graphKey'
import { layoutModeByValue } from '../layoutModes'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { drawnSpec } from './specFixtures.fixture'
import { SKIP_LANE_SHARE } from './walkLanes'

import type { GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'

const joined = (from: string, to: string) => ({
  from,
  to,
  fromStrand: '+' as const,
  toStrand: '+' as const,
})

// REF walks r0 to r3; SHORT jumps r0 to r2; OPEN leaves r0 for a deletion that
// runs past the window
const graph: Graph = {
  name: 'skips',
  nodes: [
    ...[0, 1, 2, 3].map(i => ({
      id: `r${i}+`,
      name: `r${i}`,
      length: 10_000,
      depth: 9,
      stable: { refName: 'chr', start: i * 10_000, rank: 0 },
    })),
    {
      id: 'open+',
      name: 'open',
      length: 0,
      depth: 2,
      replaces: { start: 10_000, end: 57_000 },
      continuesPastRead: 'end',
    },
  ],
  edges: [
    joined('r0+', 'r1+'),
    joined('r1+', 'r2+'),
    joined('r2+', 'r3+'),
    joined('r0+', 'r2+'),
    joined('r0+', 'open+'),
  ],
  paths: [
    { name: 'REF#1#c', nodeIds: ['r0+', 'r1+', 'r2+', 'r3+'] },
    { name: 'SHORT#1#c', nodeIds: ['r0+', 'r2+', 'r3+'] },
    { name: 'OPEN#1#c', nodeIds: ['r0+', 'open+'] },
  ],
}

function lanes(walks: GraphSpec['walks']) {
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const spec = drawnSpec(graph, {
    nodes: { encoding: { strokeWidth: { value: 40 } } },
    walks,
  })
  const batch = buildGeometry({
    nodePositions: layout.nodePositions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    highlight: walkLift(graph, spec)!,
    axis: { scaleX: 1, scaleY: 1, pixelRows: true },
    deletions: new Map([[3, ['r1+']]]),
  })
  const onNode = (id: string, walk: number) => {
    const { start, count } = batch.nodeStrokeRuns.get(id)!
    return batch.nodeStrokes
      .slice(start, start + count)
      .find(s => s.mark === 'lane' && s.walk === walk)!.thickness
  }
  const onLink = (ei: number, walk: number) => {
    const { start, count } = batch.edgeCurveRuns.get(ei)!
    return batch.edgeCurves
      .slice(start, start + count)
      .find(s => s.mark === 'lane' && s.walk === walk)!.thickness
  }
  return { onNode, onLink, batch, marks: drawnMarks([batch]) }
}

const ALL = [{ name: 'REF#1' }, { name: 'SHORT#1' }, { name: 'OPEN#1' }]

test('a lifted walk is thinner over reference it skips than along sequence, both ends of the skip in view or one', () => {
  const { onNode, onLink } = lanes(ALL)
  const sequence = onNode('r0+', 1)
  expect(onNode('r0+', 2)).toBe(sequence)
  expect(onLink(3, 1)).toBeCloseTo(sequence * SKIP_LANE_SHARE)
  expect(onNode('open+', 2)).toBeCloseTo(sequence * SKIP_LANE_SHARE)
  expect(onLink(4, 2)).toBeCloseTo(sequence * SKIP_LANE_SHARE)
})

test('a link of a lifted walk that skips nothing is as wide as the walk', () => {
  const { onNode, onLink } = lanes(ALL)
  expect(onLink(0, 0)).toBe(onNode('r0+', 0))
  expect(onLink(2, 1)).toBe(onNode('r2+', 1))
})

test('the key is told a lifted walk skips where one does, and not where only others do', () => {
  expect(lanes(ALL).marks).toMatchObject({ litSkip: true, litOpenSkip: true })
  expect(lanes([{ name: 'REF#1' }]).marks).toMatchObject({
    litSkip: false,
    litOpenSkip: false,
  })
})

test("a skip is dots for the walks not lifted, and a lifted walk's own lane along it a line", () => {
  const strokes = (walks: GraphSpec['walks']) => {
    const { batch } = lanes(walks)
    return [...batch.edgeCurves, ...batch.nodeStrokes].map(s => ({
      lane: s.mark === 'lane',
      dotted: s.dotted === true,
    }))
  }
  // both skips, one with an end past the window: its line and its foot
  const others = strokes([{ name: 'REF#1' }])
  expect(others.filter(s => s.dotted)).toHaveLength(3)
  expect(others.filter(s => s.dotted && s.lane)).toEqual([])
  expect(strokes(ALL).filter(s => s.dotted)).toEqual([])
})
