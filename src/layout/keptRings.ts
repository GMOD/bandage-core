import { isBackbone } from '../anchoredNodes'
import { KEPT_ARCH } from './keptArches'

import type { Graph, GraphNode, NodeSegment } from '../types'

// A kept site: a set of off-reference segments links join among themselves,
// with where its links land on the reference and its own bp
export interface KeptSite {
  nodes: string[]
  lo: number
  hi: number
  bp: number
  // the node its first landing's link enters, which the ring starts with
  first: string | undefined
}

// Each set of off-reference segments that links join among themselves and
// that lands on `refName`
export function keptSites(graph: Graph, refName: string): KeptSite[] {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const off = (id: string) => {
    const node = byId.get(id)
    return !!node && !isBackbone(node)
  }
  const parent = new Map<string, string>()
  for (const node of graph.nodes) {
    if (!isBackbone(node)) {
      parent.set(node.id, node.id)
    }
  }
  const find = (id: string) => {
    let root = id
    while (parent.get(root) !== root) {
      root = parent.get(root)!
    }
    return root
  }
  for (const { from, to } of graph.edges) {
    if (off(from) && off(to)) {
      parent.set(find(from), find(to))
    }
  }
  const sites = new Map<string, KeptSite>()
  const siteOf = (id: string) => {
    const root = find(id)
    const held = sites.get(root) ?? {
      nodes: [],
      lo: Infinity,
      hi: -Infinity,
      bp: 0,
      first: undefined,
    }
    sites.set(root, held)
    return held
  }
  for (const node of graph.nodes) {
    if (!isBackbone(node)) {
      const site = siteOf(node.id)
      site.nodes.push(node.id)
      site.bp += node.length
    }
  }
  for (const { from, to, fromStrand, toStrand } of graph.edges) {
    const a = byId.get(from)
    const b = byId.get(to)
    const land = (reference: GraphNode | undefined, at: number, id: string) => {
      if (reference?.stable?.refName === refName) {
        const site = siteOf(id)
        if (at < site.lo) {
          site.first = id
        }
        site.lo = Math.min(site.lo, at)
        site.hi = Math.max(site.hi, at)
      }
    }
    if (a && b && isBackbone(a) && !isBackbone(b)) {
      land(a, a.stable.start + (fromStrand === '-' ? 0 : a.length), to)
    } else if (a && b && isBackbone(b) && !isBackbone(a)) {
      land(b, b.stable.start + (toStrand === '-' ? b.length : 0), from)
    }
  }
  return [...sites.values()].filter(site => site.lo <= site.hi)
}

// A kept site under half the reference it bypasses is a deletion
export const deletionLike = ({
  bp,
  lo,
  hi,
}: Pick<KeptSite, 'bp' | 'lo' | 'hi'>) => 2 * bp < hi - lo

/**
 * On a straight drawing of a cut whose fold kept sites to be drawn, each kept
 * site placed after the layout as the key says it is drawn, wherever the
 * layout drew it shorter than that:
 *
 * - a site under half the reference it bypasses, a deletion, with its nodes at
 *   the top of an open arch over its landings, which its links draw and the
 *   drawing leaves its nodes out of (levelOfDetail), unless keptArches arched
 *   it already (`arched`)
 *
 * The engine bowed such a site's allele and feet into a ring, a U or a rod,
 * which read as an insertion
 */
export function keptRings(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  arched: ReadonlySet<string>,
  // layout units a px as the drawing will be drawn (pipeline's keptPerPx)
  perPx: number,
) {
  const backbone = graph.nodes.filter(
    node => isBackbone(node) && positions[node.id]?.length,
  )
  const refName = backbone[0]?.stable?.refName
  let minX = Infinity
  let maxX = -Infinity
  let bpTotal = 0
  for (const node of backbone) {
    if (node.stable!.refName === refName) {
      bpTotal += node.length
      for (const p of positions[node.id]!) {
        minX = Math.min(minX, p.x)
        maxX = Math.max(maxX, p.x)
      }
    }
  }
  if (refName === undefined || !(maxX > minX) || !(bpTotal > 0)) {
    return positions
  }
  const onReference = backbone
    .filter(node => node.stable!.refName === refName)
    .toSorted((a, b) => a.stable!.start - b.stable!.start)
  // where `bp` lies on the drawn reference
  const at = (bp: number) => {
    const node =
      onReference.find(
        n => n.stable!.start <= bp && bp <= n.stable!.start + n.length,
      ) ?? onReference.at(-1)!
    const line = positions[node.id]!
    const first = line[0]!
    const last = line.at(-1)!
    const t = node.length > 0 ? (bp - node.stable!.start) / node.length : 0
    const f = Math.min(1, Math.max(0, t))
    return {
      x: first.x + (last.x - first.x) * f,
      y: first.y + (last.y - first.y) * f,
    }
  }
  const out = { ...positions }
  for (const site of keptSites(graph, refName)) {
    if (site.nodes.some(id => arched.has(id))) {
      continue
    }
    const middle = at((site.lo + site.hi) / 2)
    if (deletionLike(site)) {
      const top = { x: middle.x, y: middle.y - KEPT_ARCH.risePx * perPx }
      for (const id of site.nodes) {
        out[id] = [top, { ...top }]
      }
      continue
    }
  }
  return out
}
