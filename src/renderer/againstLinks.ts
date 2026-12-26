import { footBp, isBackbone, readsAsReference } from '../anchoredNodes'
import { pushTo } from '../util/groups'
import { weakMemo } from '../util/weakMemo'
import { walkHighlight } from '../walkHighlight'

import type { AnchoredNode } from '../anchoredNodes'
import type { Graph, GraphEdge, GraphNode } from '../types'

type Side = 'start' | 'end'

interface Step {
  edge: number
  // taken from `to` to `from`, against the way the link is spelled
  flipped: boolean
  node: string
  side: Side
}

const strandLeaving = (side: Side): '+' | '-' => (side === 'end' ? '+' : '-')
const strandEntering = (side: Side): '+' | '-' => (side === 'start' ? '+' : '-')

const isReference = (node: GraphNode | undefined): node is AnchoredNode =>
  !!node && isBackbone(node) && !node.placeholder

function stepsBySide(edges: readonly GraphEdge[]) {
  const at = new Map<string, Step[]>()
  edges.forEach(({ from, to, fromStrand, toStrand }, edge) => {
    const leaves: Side = fromStrand === '-' ? 'start' : 'end'
    const enters: Side = toStrand === '-' ? 'end' : 'start'
    pushTo(at, `${from}\t${leaves}`, {
      edge,
      flipped: false,
      node: to,
      side: enters,
    })
    pushTo(at, `${to}\t${enters}`, {
      edge,
      flipped: true,
      node: from,
      side: leaves,
    })
  })
  return (node: string, side: Side) => at.get(`${node}\t${side}`) ?? []
}

// The links the reference's own walk takes, a circle's closing one with them,
// and the nodes it passes more than once and the ones it reads both ways: a
// node states one position and strand, so its walk through a repeat goes back
// over them on its own way forward. A graph that names no reference walk has
// none to leave out
function ownWalk(graph: Graph) {
  const walk =
    graph.referencePath === undefined
      ? undefined
      : walkHighlight(graph, graph.referencePath)
  const repeated = new Set<string>()
  const bothWays = new Set<string>()
  for (const [id, turned] of walk?.backwards ?? []) {
    if (turned.length > 1) {
      repeated.add(id)
    }
    if (new Set(turned).size > 1) {
      bothWays.add(id)
    }
  }
  return { links: walk?.edgeIndexes ?? new Set<number>(), repeated, bothWays }
}

const cache = weakMemo<Graph, ReadonlyMap<number, boolean> | undefined>()

/**
 * The links that go back or turn strand: one that joins two reference nodes
 * read on opposite strands, or that comes back to the reference before where
 * it left it, in one link or through a chain of nodes off the reference. Every
 * other link leaves the reference on one side and rejoins it further along.
 *
 * Left out are the links the reference's own walk takes, one back to or from a
 * node that walk passes more than once, whose place on the reference is no one
 * place, a turn onto one it reads both ways, one between two contigs, and a
 * chain that branches off the reference.
 *
 * Each link's value is whether its `from` and `to` are spelled against the way
 * it is drawn: as the reference takes it, or on a strand turn from the end
 * lower on the reference. Undefined for a graph with no reference, where no
 * link has a way to run.
 */
export function linksAgainstReference(
  graph: Graph,
  nodeById: ReadonlyMap<string, GraphNode>,
) {
  return cache(graph, [nodeById], () => {
    const reference = graph.nodes.filter(isReference)
    if (reference.length === 0) {
      return undefined
    }
    const own = ownWalk(graph)
    const stepsAt = stepsBySide(graph.edges)
    const against = new Map<number, boolean>()
    // the chain a link starts, to the reference node it rejoins
    const follow = (first: Step) => {
      const chain = [first]
      const visited = new Set<string>()
      let last = first
      let into = nodeById.get(last.node)
      while (into && !isReference(into)) {
        const on = stepsAt(into.id, last.side === 'start' ? 'end' : 'start')
        const [next] = on
        if (
          !next ||
          visited.has(into.id) ||
          on.length > 1 ||
          stepsAt(into.id, last.side).length > 1
        ) {
          return undefined
        }
        visited.add(into.id)
        chain.push(next)
        last = next
        into = nodeById.get(last.node)
      }
      return into && { chain, into, strand: strandEntering(last.side) }
    }
    for (const from of reference) {
      for (const side of ['end', 'start'] as const) {
        const leaving = strandLeaving(side)
        const asReference = readsAsReference(from, leaving)
        for (const first of stepsAt(from.id, side)) {
          const met = own.links.has(first.edge) ? undefined : follow(first)
          if (met && met.into.stable.refName === from.stable.refName) {
            const { chain, into, strand } = met
            const left = footBp(from, leaving, true)
            const rejoined = footBp(into, strand, false)
            const turns = readsAsReference(into, strand) !== asReference
            // each chain is met from both its ends, and read here from one
            const marked = turns
              ? left <= rejoined &&
                !own.bothWays.has(from.id) &&
                !own.bothWays.has(into.id)
              : asReference &&
                rejoined < left &&
                !own.repeated.has(from.id) &&
                !own.repeated.has(into.id)
            if (marked) {
              for (const { edge, flipped } of chain) {
                against.set(edge, flipped)
              }
            }
          }
        }
      }
    }
    return against
  })
}
