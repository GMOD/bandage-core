import { isBackbone } from '../anchoredNodes'
import { compareValues } from '../util/canonicalOrder'
import { strandSides } from '../util/geometry'
import { maxOf } from '../util/minMax'
import { unclipped } from './trimToWindow'

import type { AnchoredNode } from '../anchoredNodes'
import type { Graph, GraphEdge, NodeSegment } from '../types'

// Reference segments a cut reached past a gap, which only the links that
// reached them join to the drawing. Only an rGFA's reference has no gap but
// where the cut left reference out: one read off a path has a gap wherever it
// passes a segment a second time.
export function heldApart(cut: Graph) {
  const graph = unclipped(cut)
  const pieces = new Set<string>()
  const runOf = new Map<string, string>()
  const ties: GraphEdge[] = []
  if (graph.anchoredBy === 'tags') {
    const linked = new Set(
      graph.edges.flatMap(e => [`${e.from} ${e.to}`, `${e.to} ${e.from}`]),
    )
    contigs(graph).forEach((contig, c) => {
      const runs = coverageRuns(contig)
      const main = runs.indexOf(
        runs.reduce((best, run) =>
          run.length > best.length ||
          (run.length === best.length && span(run) > span(best))
            ? run
            : best,
        ),
      )
      runs.forEach((run, r) => {
        for (const node of run) {
          runOf.set(node.id, `${c} ${r}`)
        }
        if (r !== main) {
          for (const node of run) {
            pieces.add(node.id)
          }
          run.slice(1).forEach((node, i) => {
            if (!linked.has(`${run[i]!.id} ${node.id}`)) {
              ties.push({ from: run[i]!.id, to: node.id })
            }
          })
          ties.push(
            r < main
              ? { from: run.at(-1)!.id, to: runs[r + 1]![0]!.id }
              : { from: runs[r - 1]!.at(-1)!.id, to: run[0]!.id },
          )
        }
      })
    })
  }
  const links = new Set<number>()
  graph.edges.forEach((edge, ei) => {
    const from = runOf.get(edge.from)
    const to = runOf.get(edge.to)
    if (
      (pieces.has(edge.from) || pieces.has(edge.to)) &&
      from !== undefined &&
      to !== undefined &&
      from !== to
    ) {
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

const span = (run: AnchoredNode[]) => maxOf(run.map(end)) - run[0]!.stable.start

const ARCH_SHARE = 0.12
const ARCH_CLEARANCE = 1.15
const ARCH_POINTS = 24
const ARCH_FLATNESS = 8

export function heldArches(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  skips: readonly number[],
) {
  const lines = Object.values(positions)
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
      const along = (p: NodeSegment) => (p.x - a.x) * ux + (p.y - a.y) * uy
      const perp = (p: NodeSegment) => (p.x - a.x) * -uy + (p.y - a.y) * ux
      const reach = (h: number) => {
        above = Math.max(above, h)
        below = Math.max(below, -h)
      }
      for (const line of lines) {
        line.forEach((q, k) => {
          const p = line[k - 1] ?? q
          const [s0, s1] = [along(p), along(q)]
          const [h0, h1] = [perp(p), perp(q)]
          const lo = Math.max(0, Math.min(s0, s1))
          const hi = Math.min(chord, Math.max(s0, s1))
          if (lo < hi || (lo === hi && lo > 0 && lo < chord)) {
            const at = (t: number) =>
              s1 === s0 ? h0 : h0 + ((h1 - h0) * (t - s0)) / (s1 - s0)
            reach(at(lo))
            reach(at(hi))
          }
        })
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
