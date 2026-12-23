import { strandSides } from '../util/geometry'
import { pushTo } from '../util/groups'

import type { GraphEdge } from '../types'
import type { LayoutNode } from './referenceSeeds'

/**
 * The longest way through a piece off the reference, from a node the reference
 * leads into to one that leads back to it, each node read end to end. Undefined
 * where no such way is found, as in a piece whose links turn strand or circle.
 */
export function longestWay(
  piece: readonly LayoutNode[],
  edges: readonly GraphEdge[],
  isReference: (id: string) => boolean,
  drawnOf: (node: LayoutNode) => number,
): LayoutNode[] | undefined {
  const byId = new Map(piece.map(n => [n.id, n]))
  const next = new Map<string, string[]>()
  const before = new Map(piece.map(n => [n.id, 0]))
  const starts = new Set<string>()
  const ends = new Set<string>()
  for (const edge of edges) {
    const { from, to } = strandSides(edge)
    // a node that repeats is read once
    if (from === 'end' && to === 'start' && edge.from !== edge.to) {
      const leaves = byId.has(edge.from)
      const enters = byId.has(edge.to)
      if (leaves && enters) {
        pushTo(next, edge.from, edge.to)
        before.set(edge.to, before.get(edge.to)! + 1)
      } else if (enters && isReference(edge.from)) {
        starts.add(edge.to)
      } else if (leaves && isReference(edge.to)) {
        ends.add(edge.from)
      }
    }
  }
  // the longest way to the start of each node, which its last way in settles
  const reached = new Map<string, { drawn: number; from?: string }>(
    [...starts].map(id => [id, { drawn: 0 }]),
  )
  const queue = piece.filter(n => before.get(n.id) === 0).map(n => n.id)
  let last: { id: string; drawn: number } | undefined
  // for-of over an array that grows as it goes
  for (const id of queue) {
    const way = reached.get(id)
    const drawn = way && way.drawn + drawnOf(byId.get(id)!)
    if (drawn !== undefined && ends.has(id) && drawn > (last?.drawn ?? 0)) {
      last = { id, drawn }
    }
    for (const to of next.get(id) ?? []) {
      if (drawn !== undefined && drawn > (reached.get(to)?.drawn ?? -1)) {
        reached.set(to, { drawn, from: id })
      }
      const left = before.get(to)! - 1
      before.set(to, left)
      if (left === 0) {
        queue.push(to)
      }
    }
  }
  const way: LayoutNode[] = []
  for (let id = last?.id; id !== undefined; id = reached.get(id)!.from) {
    way.push(byId.get(id)!)
  }
  return last ? way.reverse() : undefined
}
