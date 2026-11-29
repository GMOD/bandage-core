import { isBackbone } from '../anchoredNodes'
import { departureTails } from '../gfa/departures'
import { ownStrand } from '../util/geometry'

import type { Graph, GraphNode, NodeSegment } from '../types'
import type { LooseEnd } from './types'

// an end of a node's own sequence, or of the reference's span on it
export type EndSide = 'start' | 'end' | 'low' | 'high'

export interface ContinuingEnd {
  node: string
  side: EndSide
}

export const BREAK_STROKE_PX = 1.5
const BREAK_GAP_PX = 5
const BREAK_REACH_PX = 4
const BREAK_SLANT = Math.PI / 3

// Where a departure the cut holds steps of runs on past them: into its first
// step where it leaves the reference past the cut, out of its last where it
// rejoins past it, and either side of a break in its steps
function departureEnds(graph: Graph) {
  const tails = departureTails(graph)
  const backbone = graph.nodes.filter(isBackbone)
  const start = backbone.reduce(
    (at, n) => Math.min(at, n.stable.start),
    Infinity,
  )
  const end = backbone.reduce(
    (at, n) => Math.max(at, n.stable.start + n.length),
    -Infinity,
  )
  const off = (pos: number) => pos < start || pos > end
  const ends: ContinuingEnd[] = []
  const d = graph.departures
  if (d) {
    const stepEnd = (j: number, entering: boolean) => {
      const id = graph.nodes[d.steps[j]!]?.id
      if (id !== undefined && tails.has(id)) {
        ends.push({
          node: id,
          side: entering === (d.reversed[j] === 1) ? 'end' : 'start',
        })
      }
    }
    d.names.forEach((_, k) => {
      const first = d.offsets[k]!
      const last = d.offsets[k + 1]! - 1
      const brokenAt = d.breakAt?.[k] ?? -1
      if (last >= first) {
        if (off(d.leavePos[k]!)) {
          stepEnd(first, true)
        }
        if (off(d.rejoinPos[k]!)) {
          stepEnd(last, false)
        }
        if (brokenAt > 0 && first + brokenAt <= last) {
          stepEnd(first + brokenAt - 1, false)
          stepEnd(first + brokenAt, true)
        }
      }
    })
  }
  return ends
}

// The reference's two ends in the drawing, unless the read reaches that end of
// its contig: from its first base, and to `contigLength`, which nothing says
// where it is not given
function referenceEnds(graph: Graph, contigLength: number | undefined) {
  const backbone = graph.nodes.filter(isBackbone)
  const lowest = backbone.reduce<(typeof backbone)[number] | undefined>(
    (low, n) => (!low || n.stable.start < low.stable.start ? n : low),
    undefined,
  )
  const highest = backbone.reduce<(typeof backbone)[number] | undefined>(
    (high, n) =>
      !high || n.stable.start + n.length > high.stable.start + high.length
        ? n
        : high,
    undefined,
  )
  const ends: ContinuingEnd[] = []
  if (lowest && lowest.stable.start > 0) {
    ends.push({ node: lowest.id, side: 'low' })
  }
  if (
    highest &&
    highest.stable.start + highest.length < (contigLength ?? -Infinity)
  ) {
    ends.push({ node: highest.id, side: 'high' })
  }
  return ends
}

// Every end the drawing holds that the data says goes on past what was loaded:
// a departure's own steps on their way past the cut, a fold's node for a
// branch whose carriers leave or rejoin the reference past the read, and the
// reference's own ends short of its contig's
export function continuingEnds(graph: Graph, contigLength?: number) {
  const ends = departureEnds(graph)
  for (const node of graph.nodes) {
    const side = node.continuesPastRead
    if (side === 'start' || side === 'both') {
      ends.push({ node: node.id, side: 'start' })
    }
    if (side === 'end' || side === 'both') {
      ends.push({ node: node.id, side: 'end' })
    }
  }
  for (const end of referenceEnds(graph, contigLength)) {
    ends.push(end)
  }
  return ends
}

// Whether `side` is the end the node's drawn line starts at: the reference's
// low end where `alongReference`, an end of its own sequence by its id's strand
export const drawnAtStart = (
  node: GraphNode,
  side: EndSide,
  alongReference: boolean,
) =>
  side === 'low'
    ? alongReference
    : side === 'high'
      ? !alongReference
      : (side === 'start') === (ownStrand(node.id) === '+')

export function breakAt(
  node: string,
  segments: readonly NodeSegment[],
  atStart: boolean,
  halfWidth: number,
  ink: number,
): LooseEnd | undefined {
  const tip = atStart ? segments[0] : segments.at(-1)
  const inward = (atStart ? segments : segments.toReversed()).find(
    p => p.x !== tip?.x || p.y !== tip.y,
  )
  return tip && inward
    ? { node, points: [inward, tip], halfWidth, color: ink }
    : undefined
}

interface Point {
  x: number
  y: number
}

// the two slashes across a tip, on screen: `points` toward the tip,
// `halfWidth` the stroke's in css px
export function breakStrokes(
  points: readonly Point[],
  halfWidth: number,
  dpr: number,
) {
  const tip = points.at(-1)
  const inner = points.at(-2)
  const length = tip && inner ? Math.hypot(tip.x - inner.x, tip.y - inner.y) : 0
  const ux = tip && inner && length > 0 ? (tip.x - inner.x) / length : 0
  const uy = tip && inner && length > 0 ? (tip.y - inner.y) / length : 0
  const vx = Math.cos(BREAK_SLANT) * ux - Math.sin(BREAK_SLANT) * uy
  const vy = Math.cos(BREAK_SLANT) * uy + Math.sin(BREAK_SLANT) * ux
  const reach = ((halfWidth + BREAK_REACH_PX) * dpr) / Math.sin(BREAK_SLANT)
  return tip && length > 0
    ? [-1, 1].map(side => {
        const cx = tip.x + (side * ux * BREAK_GAP_PX * dpr) / 2
        const cy = tip.y + (side * uy * BREAK_GAP_PX * dpr) / 2
        return {
          from: { x: cx - vx * reach, y: cy - vy * reach },
          to: { x: cx + vx * reach, y: cy + vy * reach },
        }
      })
    : []
}
