import { isBackbone, readsAsReference } from '../anchoredNodes'
import { weakMemo } from '../util/weakMemo'

import type { Graph, NodeSegment } from '../types'

// The nodes a walk turns strand through between two of its joined records: a
// thread fold's node of a contig's stretch (notInFile) whose two links join a
// reference node read along the reference to one read against it, as the step
// strands state. Each holds its two links, by index into the graph's edges,
// and whether it leads into the run read against the reference, which a
// straight layout draws over the band, or out of it, under, as liftTurns
// (util/edgeCurves.ts) arches a link that turns with nothing between

export interface HollowTurn {
  node: string
  edges: [number, number]
  over: boolean
}

const flip = (strand: '+' | '-' | undefined) => (strand === '-' ? '+' : '-')

const turnsCache = weakMemo<Graph, HollowTurn[]>()

export function hollowTurns(graph: Graph): HollowTurn[] {
  return turnsCache(graph, [], () => {
    const byId = new Map(graph.nodes.map(node => [node.id, node]))
    const incident = new Map<string, number[]>()
    graph.edges.forEach((edge, ei) => {
      for (const id of new Set([edge.from, edge.to])) {
        if (byId.get(id)?.notInFile) {
          incident.set(id, [...(incident.get(id) ?? []), ei])
        }
      }
    })
    return [...incident].flatMap(([id, edges]): HollowTurn[] => {
      if (edges.length !== 2) {
        return []
      }
      // each link's reference end, read with the hollow node read forward:
      // the end before it, or the end after it, and the way the walk reads it
      const ends = edges.map(ei => {
        const edge = graph.edges[ei]!
        const leaves = edge.from === id
        const other = byId.get(leaves ? edge.to : edge.from)
        const own = leaves ? edge.fromStrand : edge.toStrand
        const strand = leaves ? edge.toStrand : edge.fromStrand
        const forward = (own ?? '+') === '+'
        return other && isBackbone(other) && !other.placeholder
          ? {
              node: other,
              after: leaves === forward,
              strand: forward ? strand : flip(strand),
            }
          : undefined
      })
      const before = ends.find(end => end && !end.after)
      const after = ends.find(end => end?.after)
      if (
        !before ||
        !after ||
        before.node.stable.refName !== after.node.stable.refName ||
        readsAsReference(before.node, before.strand) ===
          readsAsReference(after.node, after.strand)
      ) {
        return []
      }
      return [
        {
          node: id,
          edges: [edges[0]!, edges[1]!],
          over: !readsAsReference(after.node, after.strand),
        },
      ]
    })
  })
}

type Positions = Record<string, NodeSegment[]>

// How far below the band a point lies, in layout units, or undefined where the
// reference is not drawn: the band is the line from the reference's first
// node to its last, in reference order, which a straight layout holds it to,
// and up is -y, as on screen
function bandDepth(graph: Graph, positions: Positions) {
  const backbone = graph.nodes
    .filter(isBackbone)
    .filter(node => !node.placeholder && positions[node.id]?.length)
    .sort((a, b) => a.stable.start - b.stable.start)
  const first = backbone[0] && positions[backbone[0].id]![0]
  const last = backbone.at(-1) && positions[backbone.at(-1)!.id]!.at(-1)
  const length = first && last && Math.hypot(last.x - first.x, last.y - first.y)
  if (!first || !last || !length) {
    return undefined
  }
  // the band's normal, pointing down the screen where the band runs right
  const normal = {
    x: -(last.y - first.y) / length,
    y: (last.x - first.x) / length,
  }
  return {
    normal,
    below: (p: NodeSegment) =>
      (p.x - first.x) * normal.x + (p.y - first.y) * normal.y,
  }
}

const leanOf = (
  line: readonly NodeSegment[],
  below: (p: NodeSegment) => number,
) => line.reduce((sum, p) => sum + below(p), 0)

// The hollow turns a drawing draws as the turn's loop: each node over the
// band where it leads into the run read against the reference, under it where
// it leads out
export function drawnHollowTurns(graph: Graph, positions: Positions) {
  const band = bandDepth(graph, positions)
  return band
    ? hollowTurns(graph).filter(({ node, over }) => {
        const lean = leanOf(positions[node] ?? [], band.below)
        return lean !== 0 && lean < 0 === over
      })
    : []
}

// The positions with each hollow node a walk turns through on the side of
// the band its turn takes, mirrored across the band where the layout put it on
// the other
export function hollowTurnSides(graph: Graph, positions: Positions) {
  const turns = hollowTurns(graph)
  const band = turns.length > 0 ? bandDepth(graph, positions) : undefined
  if (!band) {
    return positions
  }
  const { normal, below } = band
  const sided: Positions = { ...positions }
  for (const { node, over } of turns) {
    const line = positions[node]
    const lean = line ? leanOf(line, below) : 0
    if (line && lean !== 0 && lean > 0 === over) {
      sided[node] = line.map(p => {
        const d = below(p)
        return { ...p, x: p.x - 2 * d * normal.x, y: p.y - 2 * d * normal.y }
      })
    }
  }
  return sided
}
