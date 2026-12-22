import { EdgeSpatialIndex } from './SpatialIndex'
import { nodeWidthsOf } from './edgeCurves'
import { findHoveredEdge } from './hitDetection'

import type { Graph } from '../types'

vi.mock(import('./SpatialIndex'), { spy: true })

const graph: Graph = {
  name: 't',
  nodes: [
    { id: 'A', name: 'A', length: 50, depth: 1 },
    { id: 'B', name: 'B', length: 50, depth: 1 },
  ],
  edges: [{ from: 'A', to: 'B' }],
}
const nodePositions = {
  A: [
    { x: 0, y: 0 },
    { x: 50, y: 0 },
  ],
  B: [
    { x: 100, y: 0 },
    { x: 150, y: 0 },
  ],
}

// A host's spec is made anew, and with it the widths drawnOf reads off it,
// though it paints the same widths: the hit index is built once for them
test('the hit index is built once for widths made anew that paint the same', () => {
  const hit = (width: number) =>
    findHoveredEdge(
      {
        nodePositions,
        graph,
        axis: { scaleX: 1, scaleY: 1 },
        drawPaths: false,
        version: 0,
        deletions: undefined,
        hiddenEdges: undefined,
        deletionRoutes: undefined,
        stranded: false,
        collapsed: undefined,
        strokes: undefined,
        straight: true,
        widths: nodeWidthsOf(graph, () => width),
      },
      75,
      0,
    )
  vi.mocked(EdgeSpatialIndex).mockClear()
  expect(hit(4)).toBe(0)
  expect(hit(4)).toBe(0)
  expect(vi.mocked(EdgeSpatialIndex)).toHaveBeenCalledTimes(1)
  // other widths are another index
  expect(hit(8)).toBe(0)
  expect(vi.mocked(EdgeSpatialIndex)).toHaveBeenCalledTimes(2)
})
