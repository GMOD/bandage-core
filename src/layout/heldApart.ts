import { isBackbone } from '../anchoredNodes'
import { compareValues } from '../util/canonicalOrder'
import { strandSides } from '../util/geometry'

import type { AnchoredNode } from '../anchoredNodes'
import type { Graph, GraphEdge, NodeSegment } from '../types'

// Reference segments a cut reached past a gap, which only the links that
// reached them join to the drawing. Only an rGFA's reference has no gap but
// where the cut left reference out: one read off a path has a gap wherever it
// passes a segment a second time.
export function heldApart(graph: Graph) {
  const pieces = new Set<string>()
  const ties: GraphEdge[] = []
  if (graph.anchoredBy === 'tags') {
    const linked = new Set(
      graph.edges.flatMap(e => [`${e.from} ${e.to}`, `${e.to} ${e.from}`]),
    )
    for (const contig of contigs(graph)) {
      const runs = coverageRuns(contig)
      const main = runs.indexOf(
        runs.reduce((widest, run) => (span(run) > span(widest) ? run : widest)),
      )
      const tie = (from: AnchoredNode, to: AnchoredNode) => {
        if (!linked.has(`${from.id} ${to.id}`)) {
          ties.push({ from: from.id, to: to.id })
        }
      }
      runs.forEach((run, r) => {
        if (r !== main) {
          for (const node of run) {
            pieces.add(node.id)
          }
          run.slice(1).forEach((node, i) => {
            tie(run[i]!, node)
          })
          if (r < main) {
            tie(run.at(-1)!, runs[r + 1]![0]!)
          } else {
            tie(runs[r - 1]!.at(-1)!, run[0]!)
          }
        }
      })
    }
  }
  const links = new Set<number>()
  graph.edges.forEach((edge, ei) => {
    if (pieces.has(edge.from) || pieces.has(edge.to)) {
      links.add(ei)
    }
  })
  return { pieces, ties, links }
}

function contigs(graph: Graph) {
  const byContig = new Map<string, AnchoredNode[]>()
  for (const node of graph.nodes) {
    if (isBackbone(node)) {
      const nodes = byContig.get(node.stable.refName) ?? []
      nodes.push(node)
      byContig.set(node.stable.refName, nodes)
    }
  }
  return [...byContig.entries()]
    .sort(([a], [b]) => compareValues(a, b))
    .map(([, nodes]) => nodes.sort((a, b) => a.stable.start - b.stable.start))
}

const end = (node: AnchoredNode) => node.stable.start + node.length

function coverageRuns(nodes: AnchoredNode[]) {
  const runs: AnchoredNode[][] = []
  let reach = -Infinity
  for (const node of nodes) {
    if (node.stable.start > reach) {
      runs.push([node])
    } else {
      runs.at(-1)!.push(node)
    }
    reach = Math.max(reach, end(node))
  }
  return runs
}

const span = (run: AnchoredNode[]) =>
  Math.max(...run.map(end)) - run[0]!.stable.start

const ARCH_SHARE = 0.12
const ARCH_CLEARANCE = 1.15
const ARCH_POINTS = 24
const ARCH_FLATNESS = 8

export function heldArches(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  skips: readonly number[],
) {
  const ink = Object.values(positions).flat()
  const routes: Record<number, NodeSegment[]> = {}
  for (const edgeIndex of skips) {
    const edge = graph.edges[edgeIndex]!
    const from = positions[edge.from]
    const to = positions[edge.to]
    if (from?.length && to?.length) {
      const sides = strandSides(edge)
      const a = sides.from === 'end' ? from.at(-1)! : from[0]!
      const b = sides.to === 'end' ? to.at(-1)! : to[0]!
      const chord = Math.hypot(b.x - a.x, b.y - a.y)
      const ux = chord === 0 ? 1 : (b.x - a.x) / chord
      const uy = chord === 0 ? 0 : (b.y - a.y) / chord
      let above = 0
      let below = 0
      for (const p of ink) {
        const along = (p.x - a.x) * ux + (p.y - a.y) * uy
        if (along > 0 && along < chord) {
          const perp = (p.x - a.x) * -uy + (p.y - a.y) * ux
          above = Math.max(above, perp)
          below = Math.max(below, -perp)
        }
      }
      const side = above <= below ? 1 : -1
      const height = Math.max(
        ARCH_SHARE * chord,
        ARCH_CLEARANCE * Math.min(above, below),
      )
      routes[edgeIndex] = Array.from({ length: ARCH_POINTS + 1 }, (_, k) => {
        const t = k / ARCH_POINTS
        const up = side * height * (1 - Math.abs(2 * t - 1) ** ARCH_FLATNESS)
        return {
          x: a.x + (b.x - a.x) * t - uy * up,
          y: a.y + (b.y - a.y) * t + ux * up,
        }
      })
    }
  }
  return routes
}
