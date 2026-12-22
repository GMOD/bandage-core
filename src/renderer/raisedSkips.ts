import { openSkips } from '../layout/openSkips'
import { countLanes, walkLaneWidthPx } from '../nodeWidths'
import { maxOf, minOf } from '../util/minMax'
import { bandScale, bandWidthPx, threadsPasses } from './walkLanes'

import type { Graph, GraphNode, NodeSegment } from '../types'
import type { WalkLift } from '../walkHighlight'

// what shows between an open skip's lanes and the lanes it runs over
const CLEAR_PX = 4

// How far the ink of a node reaches over and under its line, in px
interface Reach {
  over: number
  under: number
}

// How far the lanes of the lifted walks reach either side of each node's line,
// or the node itself where they reach less
function laneReach(
  { walks, slots }: Pick<WalkLift, 'walks' | 'slots'>,
  widthOf: (node: GraphNode) => number,
) {
  const passes = walks.map(w => w.mostPasses)
  const threaded = threadsPasses(walks)
  const threadBand = threaded ? bandWidthPx(passes) * bandScale(passes) : 0
  const counted = threaded ? undefined : countLanes(walks)
  return (node: GraphNode): Reach => {
    const width = widthOf(node)
    const flat = walkLaneWidthPx(width, walks.length)
    const lanes = walks.flatMap((walk, lane) => {
      const off = counted
        ? counted.offsets[lane]!
        : (slots?.get(node.id)?.get(lane) ?? lane - (walks.length - 1) / 2) *
          flat
      return walk.colors.has(node.id)
        ? [{ off, half: (counted?.widths[lane] ?? flat) / 2 }]
        : []
    })
    const own = lanes.length > 0 && threaded ? threadBand / 2 : width / 2
    return threaded || lanes.length === 0
      ? { over: own, under: own }
      : {
          over: Math.max(own, -minOf(lanes.map(l => l.off - l.half))),
          under: Math.max(own, maxOf(lanes.map(l => l.off + l.half))),
        }
  }
}

/**
 * The lines of the open skips a row layout drew too low for a lift, each moved
 * up until its lanes clear those of what it runs over. The layout sets one a
 * row over the reference, which clears the reference's own width, but the lift
 * is not known to it: three haplotypes side by side are wider than that, and a
 * walk keeps its place among them, so the lane of one that skips RHD lay on the
 * lane of those that have it
 */
export function raisedSkips(
  graph: Graph,
  nodePositions: Record<string, NodeSegment[]>,
  lift: Pick<WalkLift, 'walks' | 'slots'>,
  widthOf: (node: GraphNode) => number,
) {
  const skips = openSkips(graph)
  const raised: Record<string, NodeSegment[]> = {}
  if (skips.length === 0) {
    return raised
  }
  const reachOf = laneReach(lift, widthOf)
  const placed = graph.nodes.flatMap(node => {
    const line = nodePositions[node.id]
    return line && line.length > 0
      ? [
          {
            id: node.id,
            from: minOf(line.map(p => p.x)),
            to: maxOf(line.map(p => p.x)),
            top: minOf(line.map(p => p.y)),
            ...reachOf(node),
          },
        ]
      : []
  })
  const open = new Set(skips.map(skip => skip.node))
  const below = placed.filter(p => !open.has(p.id))
  // the lowest first, so one that is nested in another moves it up in turn
  const nested = placed
    .filter(p => open.has(p.id))
    .toSorted((a, b) => b.top - a.top)
  for (const skip of nested) {
    const ceiling = minOf(
      below.flatMap(p =>
        p.from < skip.to && p.to > skip.from ? [p.top - p.over] : [],
      ),
    )
    const up = Math.max(0, skip.top + skip.under + CLEAR_PX - ceiling)
    if (up > 0) {
      raised[skip.id] = nodePositions[skip.id]!.map(p => ({
        ...p,
        y: p.y - up,
      }))
    }
    below.push({ ...skip, top: skip.top - up })
  }
  return raised
}
