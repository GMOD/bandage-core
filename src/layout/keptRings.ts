import { isBackbone } from '../anchoredNodes'
import { SMUDGE_NODES } from '../foldVariants'
import { NODE_PX } from '../grammar/channels'
import { collapsedNodesAt } from '../levelOfDetail'
import { rereadSites } from '../rereadSites'
import { KEPT_RINGS, keptRing } from './drawnScale'
import { fitOrAssumed, fitRoom } from './fitAssumptions'
import { KEPT_ARCH } from './keptArches'

import type { Graph, GraphNode, NodeSegment } from '../types'
import type { FitSize } from './fitAssumptions'

// points a ring's node takes for each turn of the circle it covers
const RING_STEPS = 48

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

/**
 * The off-reference nodes of every kept site with a link that turns strand,
 * an inversion's, which is never ringed or arched: drawn as a ring or an arch
 * it would no longer read as an inversion. At whole HPRC chr1, chr8 and chr21
 * and fly chr3R, five such sites were ringed or arched
 */
export function turningSites(graph: Graph) {
  const refName = graph.nodes.find(isBackbone)?.stable.refName
  const turning = new Set<string>()
  if (refName === undefined) {
    return turning
  }
  const siteOf = new Map<string, readonly string[]>()
  for (const site of keptSites(graph, refName)) {
    for (const id of site.nodes) {
      siteOf.set(id, site.nodes)
    }
  }
  for (const { from, to, fromStrand, toStrand } of graph.edges) {
    if ((fromStrand ?? '+') !== (toStrand ?? '+')) {
      for (const id of [
        ...(siteOf.get(from) ?? []),
        ...(siteOf.get(to) ?? []),
      ]) {
        turning.add(id)
      }
    }
  }
  return turning
}

// A site drawn shorter than this round is drawn as a ring: the smallest
// ring's, π × 12 px; a longer one keeps the course the layout gives it
export const RING_UNDER_PX = Math.PI * KEPT_RINGS[0].diameterPx
// A reread site is left to the plain fold, which keeps it whole, unless it is
// a smudge: more than SMUDGE_NODES nodes in under SMUDGE_PX, as the 900
// nodes at chr8:85.6 Mb on whole chr8
export const SMUDGE_PX = 40

/**
 * What a cut's kept sites are drawn as, decided once, before the layout, at
 * the px a bp the host will draw the cut at, each site by the px its nodes
 * draw along there: the layout lifts a ring's loop, keptRings places it
 * after, and the layout records it (LayoutResult.kept) for the drawing to
 * leave out an arch's nodes and key each ring
 */
export interface KeptPlan {
  // each ringed site's nodes, by the ring's px across
  rings: Map<string, number>
  // the nodes of each deletion drawn as an arch, which the drawing leaves out
  arches: Set<string>
}

/**
 * The rule a kept site is drawn by, from its own px and its landings' span in
 * px at the drawing's scale, its node count and whether a route can reread it:
 * left as laid out, a ring of its size step, or an arch whose own nodes are
 * left out
 */
export function keptRule(site: {
  // the px its own nodes draw along, as the layout floors them
  ownPx: number
  ownBp: number
  spanBp: number
  spanPx: number
  nodes: number
  rereads: boolean
  // whether the drawing without a pick draws it (liveDrawn)
  live: boolean
}) {
  const smudge =
    site.rereads && site.nodes > SMUDGE_NODES && site.spanPx < SMUDGE_PX
  if ((site.rereads || site.live) && !smudge) {
    return undefined
  }
  // a deletion by its bp, under half what it bypasses: the layout's floor
  // draws a 1 bp allele longer than the 70 kb it bypasses on whole chr8
  if (2 * site.ownBp < site.spanBp) {
    return site.ownPx < NODE_PX ? ('arch' as const) : undefined
  }
  return site.ownPx < RING_UNDER_PX
    ? { ringPx: keptRing(Math.max(site.ownBp, site.spanBp)).diameterPx }
    : undefined
}

// The px a bp a host draws a cut at, before it is laid out: its view's span
// across the fit's room, or the cut's where the view takes in more, as
// windowScale does with the reference drawn to scale
export function keptPxPerBp(graph: Graph, fit?: FitSize) {
  const drawn = graph.variantFold?.drawn
  const width = fitRoom(fitOrAssumed(fit)).width
  const refBp = graph.nodes
    .filter(isBackbone)
    .reduce((sum, node) => sum + node.length, 0)
  const span = drawn ? Math.min(drawn.viewBp, drawn.end - drawn.start) : refBp
  return span > 0 ? width / span : 0
}

/**
 * Whether a cut's fold keeps a kept site without its pick: one at or over the
 * fold's size by the larger of its own bp and the reference between its
 * landings, or one a route can reread
 */
export const plainlyKept = (
  site: Pick<KeptSite, 'bp' | 'lo' | 'hi' | 'nodes'>,
  belowBp: number,
  reread: ReadonlySet<string>,
) =>
  Math.max(site.bp, site.hi - site.lo) >= belowBp ||
  site.nodes.some(id => reread.has(id))

/**
 * Whether the drawing without a pick draws a kept site: the plain fold keeps
 * it (plainlyKept) and the render-time collapse would not fold it away
 * (`collapsed`, collapsedNodesAt at the reference's px a bp: the host's
 * before the layout, the drawn reference's after it).
 * Such a site is drawn as the layout draws it, with no ring, no arch and none
 * of its nodes left out, and at least the plain fold's floor; every other
 * kept site, one the pick added or one the collapse would hide, is drawn
 * larger than its scale, as a ring or an arch
 */
export const liveDrawn = (
  site: Pick<KeptSite, 'bp' | 'lo' | 'hi' | 'nodes'>,
  belowBp: number,
  reread: ReadonlySet<string>,
  collapsed: ReadonlySet<string>,
) =>
  plainlyKept(site, belowBp, reread) &&
  !site.nodes.every(id => collapsed.has(id))

export function keptPlan(
  graph: Graph,
  fit?: FitSize,
  // the px a node draws along at `pxPerBp`, as the layout lengthens a short
  // one to its floor; its bp at scale where not given
  nodePx: (node: GraphNode, pxPerBp: number) => number = (node, pxPerBp) =>
    node.length * pxPerBp,
  // the reference's px a bp the render-time collapse reads sites at, the
  // drawn reference's once laid out; the host's before
  collapsePxPerBp?: number,
): KeptPlan {
  const plan: KeptPlan = { rings: new Map(), arches: new Set() }
  const refName = graph.nodes.find(isBackbone)?.stable.refName
  const pxPerBp = keptPxPerBp(graph, fit)
  if (refName === undefined || !(pxPerBp > 0)) {
    return plan
  }
  const reread = rereadSites(graph).nodes
  const collapsed = collapsedNodesAt(graph, collapsePxPerBp ?? pxPerBp)
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const turning = turningSites(graph)
  for (const site of keptSites(graph, refName)) {
    if (site.nodes.some(id => turning.has(id))) {
      continue
    }
    const rule = keptRule({
      ownPx: site.nodes.reduce(
        (sum, id) => sum + nodePx(byId.get(id)!, pxPerBp),
        0,
      ),
      ownBp: site.bp,
      spanBp: site.hi - site.lo,
      spanPx: (site.hi - site.lo) * pxPerBp,
      nodes: site.nodes.length,
      rereads: site.nodes.some(id => reread.has(id)),
      live: liveDrawn(
        site,
        graph.variantFold?.belowBp ?? Infinity,
        reread,
        collapsed,
      ),
    })
    for (const id of rule ? site.nodes : []) {
      if (rule === 'arch') {
        plan.arches.add(id)
      } else if (rule) {
        plan.rings.set(id, rule.ringPx)
      }
    }
  }
  return plan
}

// A kept site under half the reference it bypasses is a deletion
export const deletionLike = ({
  bp,
  lo,
  hi,
}: Pick<KeptSite, 'bp' | 'lo' | 'hi'>) => 2 * bp < hi - lo

/**
 * On a straight drawing of a cut whose fold kept sites to be drawn, each kept
 * site placed after the layout as `plan` (keptPlan) says it is drawn:
 *
 * - a deletion whose own nodes draw under a tube's width, with its nodes at
 *   the top of an open arch over its landings, which its links draw and the
 *   drawing leaves its nodes out of (levelOfDetail), unless keptArches arched
 *   it already (`arched`)
 * - a site drawn shorter than the smallest ring's round as a circle of its
 *   size step (KEPT_RINGS) through its nodes in the order its links take
 *   them, hung under the reference at the middle of where it lands, its top
 *   on the reference
 *
 * The engine bent such a site's few px of length into rods, flat ovals and
 * V shapes at whole chromosomes, which no key row matched. Every other site,
 * a reread site the plain fold keeps whole among them, keeps the course the
 * layout gave it
 */
export function keptRings(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  arched: ReadonlySet<string>,
  // layout units a px as the drawing will be drawn (pipeline's keptPerPx)
  perPx: number,
  plan: KeptPlan,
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
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const neighbours = new Map<string, string[]>()
  for (const { from, to } of graph.edges) {
    neighbours.set(from, [...(neighbours.get(from) ?? []), to])
    neighbours.set(to, [...(neighbours.get(to) ?? []), from])
  }
  const out = { ...positions }
  for (const site of keptSites(graph, refName)) {
    if (site.nodes.some(id => arched.has(id))) {
      continue
    }
    const middle = at((site.lo + site.hi) / 2)
    if (site.nodes.some(id => plan.arches.has(id))) {
      const top = { x: middle.x, y: middle.y - KEPT_ARCH.risePx * perPx }
      for (const id of site.nodes) {
        out[id] = [top, { ...top }]
      }
      continue
    }
    const diameterPx = plan.rings.get(site.nodes[0]!)
    if (diameterPx === undefined) {
      continue
    }
    // its nodes in the order its links take them from its first landing
    const own = new Set(site.nodes)
    const order: string[] = []
    const seen = new Set<string>()
    const visit = (id: string) => {
      const stack = [id]
      while (stack.length > 0) {
        const next = stack.pop()!
        if (!seen.has(next)) {
          seen.add(next)
          order.push(next)
          for (const n of (neighbours.get(next) ?? []).toReversed()) {
            if (own.has(n) && !seen.has(n)) {
              stack.push(n)
            }
          }
        }
      }
    }
    visit(site.first ?? site.nodes[0]!)
    for (const id of site.nodes) {
      visit(id)
    }
    // each node's share of the circle by its bp, none under a quarter of an
    // even share, so that a 1 bp node still shows
    const even = 1 / order.length
    const weights = order.map(id =>
      Math.max(byId.get(id)!.length / site.bp, even / 4),
    )
    const sum = weights.reduce((a, b) => a + b, 0)
    const r = (diameterPx / 2) * perPx
    const centre = { x: middle.x, y: middle.y + r }
    let turn = 0
    order.forEach((id, k) => {
      const share = weights[k]! / sum
      const steps = Math.max(2, Math.ceil(share * RING_STEPS))
      out[id] = Array.from({ length: steps + 1 }, (_, j) => {
        // from the top, round the way the reference reads
        const angle = -Math.PI / 2 + 2 * Math.PI * (turn + (share * j) / steps)
        return {
          x: centre.x + r * Math.cos(angle),
          y: centre.y + r * Math.sin(angle),
        }
      })
      turn += share
    })
  }
  return out
}

/**
 * Each link to a node keptRings drew as a ring, routed round the ring: from
 * the ring's top, where its site hangs off the reference, or from another of
 * its nodes, along the circle the shorter way to the node's end, so no link
 * cuts across the ring. A link to a node partway round the ring ran as a
 * chord from the top across its middle: two such links drew a grey wedge
 * inside a ring at whole HPRC chr15 near THSD4. A link `routes` already
 * holds keeps its route, and one whose ends lie together on the ring is left
 * as it is
 */
export function keptRingRoutes(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  routes: Record<number, NodeSegment[]>,
  // each ringed node's ring, by its px across (KeptPlan's rings)
  rings: ReadonlyMap<string, number>,
  // layout units a px as the drawing will be drawn
  perPx: number,
) {
  // the ringed nodes linked among themselves, each set one circle
  const parent = new Map<string, string>()
  for (const id of rings.keys()) {
    parent.set(id, id)
  }
  const find = (id: string) => {
    let root = id
    while (parent.get(root) !== root) {
      root = parent.get(root)!
    }
    return root
  }
  for (const { from, to } of graph.edges) {
    if (rings.has(from) && rings.has(to)) {
      parent.set(find(from), find(to))
    }
  }
  // each ring's top, where keptRings starts it, its highest point
  const tops = new Map<string, NodeSegment>()
  for (const id of rings.keys()) {
    const root = find(id)
    for (const p of positions[id] ?? []) {
      const top = tops.get(root)
      if (!top || p.y < top.y) {
        tops.set(root, p)
      }
    }
  }
  const circleOf = (id: string) => {
    const top = tops.get(find(id))
    const r = (rings.get(id)! / 2) * perPx
    return top && { x: top.x, y: top.y + r, r }
  }
  // where a link meets a node, by the strand it takes
  const end = (id: string, last: boolean) => {
    const line = positions[id]
    return line?.length ? (last ? line.at(-1)! : line[0]!) : undefined
  }
  const out = { ...routes }
  graph.edges.forEach((edge, k) => {
    const ringed = rings.has(edge.from)
      ? edge.from
      : rings.has(edge.to)
        ? edge.to
        : undefined
    const a = end(edge.from, edge.fromStrand !== '-')
    const b = end(edge.to, edge.toStrand === '-')
    const c = ringed === undefined ? undefined : circleOf(ringed)
    if (!c || out[k] || !a || !b) {
      return
    }
    const angle = (p: NodeSegment) => Math.atan2(p.y - c.y, p.x - c.x)
    const onRing = (p: NodeSegment) =>
      Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - c.r) <= c.r / 10
    const top = { x: c.x, y: c.y - c.r }
    // the circle's points strictly between angles `from` and `to`, the
    // shorter way round
    const arc = (from: number, to: number) => {
      let turn = to - from
      turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI))
      const steps = Math.ceil((Math.abs(turn) / (2 * Math.PI)) * RING_STEPS)
      return Array.from({ length: Math.max(0, steps - 1) }, (_, j) => {
        const t = from + (turn * (j + 1)) / steps
        return { x: c.x + c.r * Math.cos(t), y: c.y + c.r * Math.sin(t) }
      })
    }
    const route =
      onRing(a) && onRing(b)
        ? arc(angle(a), angle(b))
        : onRing(b)
          ? [top, ...arc(-Math.PI / 2, angle(b))]
          : onRing(a)
            ? [...arc(angle(a), -Math.PI / 2), top]
            : []
    // a link whose ends lie together on the ring needs no route
    if (route.length > 1) {
      out[k] = route
    }
  })
  return out
}
