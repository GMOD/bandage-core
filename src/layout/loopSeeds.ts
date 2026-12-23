import { buildNeighbors } from '../referenceSpan'
import { entering, isSeededReference, leaving, merged } from './archSeeds'
import { LANE_GAP } from './referenceSeeds'

import type { Graph } from '../types'
import type { Stretch } from './archSeeds'
import type { LayoutNode } from './referenceSeeds'

type Edge = Graph['edges'][number]

// The nodes of each connected part of the graph
function connectedParts(nodes: LayoutNode[], edges: Edge[]) {
  const byId = new Map(nodes.map(n => [n.id, n]))
  const neighbors = buildNeighbors({ edges })
  const seen = new Set<string>()
  return nodes.flatMap(start => {
    if (seen.has(start.id)) {
      return []
    }
    seen.add(start.id)
    const part = [start]
    // for-of over an array that grows as it goes
    for (const node of part) {
      for (const id of neighbors.get(node.id) ?? []) {
        const next = byId.get(id)
        if (next && !seen.has(id)) {
          seen.add(id)
          part.push(next)
        }
      }
    }
    return [part]
  })
}

/**
 * FMMM's forces act along the line between two nodes, so a connected part
 * whose nodes are all seeded on one line stays on it: an inversion lies folded
 * on itself and a tandem duplication's link back lies under its nodes. This
 * seeds the stretch such a link closes a lane off the line, and FMMM opens it
 * as a loop. A part with any node off the line is left as it was, since FMMM
 * opens that one's loops already.
 */
export function loopSeeds(nodes: LayoutNode[], edges: Edge[]): LayoutNode[] {
  const lines = connectedParts(nodes, edges).flatMap(part => {
    const line = part.filter(isSeededReference)
    return line.length === part.length ? [line.sort((a, b) => a.x - b.x)] : []
  })
  const at = new Map(
    lines.flatMap(line => line.map((node, i) => [node.id, { line, i, node }])),
  )
  const closed = new Map<LayoutNode[], Stretch[]>()
  for (const edge of edges) {
    const from = at.get(edge.from)
    const to = at.get(edge.to)
    if (from && to) {
      const side = leaving(from.node, edge.fromStrand)
      const turns = side === entering(to.node, edge.toStrand)
      // the gap between nodes each end of the link stands in, counted from 0
      // before the first
      const a = side === 'right' ? from.i + 1 : from.i
      const b = entering(to.node, edge.toStrand) === 'right' ? to.i + 1 : to.i
      const back = side === 'right' ? b < a : a < b
      if (a !== b && (turns || back)) {
        const list = closed.get(from.line) ?? []
        list.push({ lo: Math.min(a, b), hi: Math.max(a, b) - 1 })
        closed.set(from.line, list)
      }
    }
  }
  const off = new Set(
    [...closed].flatMap(([line, stretches]) => {
      const lifted = merged(stretches.sort((a, b) => a.lo - b.lo)).flatMap(
        ({ lo, hi }) => line.slice(lo, hi + 1),
      )
      // stretches that cover the whole part between them keep its first node
      // on the line, since a part lifted whole is as flat as before
      return (lifted.length === line.length ? lifted.slice(1) : lifted).map(
        node => node.id,
      )
    }),
  )
  return off.size > 0
    ? nodes.map(n => (off.has(n.id) ? { ...n, y: LANE_GAP } : n))
    : nodes
}
