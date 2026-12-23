import { isBackbone } from '../anchoredNodes'
import { SMUDGE_NODES } from '../foldVariants'
import { NODE_PX } from '../grammar/channels'
import { collapsedNodesAt } from '../levelOfDetail'
import { rereadSites } from '../rereadSites'
import { fitOrAssumed, fitRoom } from './fitAssumptions'
import { KEPT_ARCH, KEPT_CAPSULE, leastCapsulePx } from './keptArches'

import type { Graph, GraphNode, NodeSegment } from '../types'
import type { FitSize } from './fitAssumptions'

// A kept site: a set of off-reference segments links join among themselves,
// with where its links land on the reference and its own bp
export interface KeptSite {
  nodes: string[]
  lo: number
  hi: number
  bp: number
  // whether some way through it leaves an end of the reference for a later start.
  // The pieces at one breakpoint of an inversion land on starts alone, or ends,
  // and pass over nothing: at rice chr6:26.36-26.45 Mb they drew as a deletion
  // that no haplotype has
  skips: boolean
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
  // each site's first landing on an end of the reference and last on a start
  const feet = new Map<KeptSite, { end: number; start: number }>()
  const siteOf = (id: string) => {
    const root = find(id)
    const held = sites.get(root) ?? {
      nodes: [],
      lo: Infinity,
      hi: -Infinity,
      bp: 0,
      skips: false,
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
    const land = (
      reference: GraphNode | undefined,
      end: boolean,
      id: string,
    ) => {
      if (reference?.stable?.refName === refName) {
        const site = siteOf(id)
        const at = reference.stable.start + (end ? reference.length : 0)
        site.lo = Math.min(site.lo, at)
        site.hi = Math.max(site.hi, at)
        const side = feet.get(site) ?? { end: Infinity, start: -Infinity }
        feet.set(site, side)
        if (end) {
          side.end = Math.min(side.end, at)
        } else {
          side.start = Math.max(side.start, at)
        }
        site.skips = side.end < side.start
      }
    }
    if (a && b && isBackbone(a) && !isBackbone(b)) {
      land(a, fromStrand !== '-', to)
    } else if (a && b && isBackbone(b) && !isBackbone(a)) {
      land(b, toStrand === '-', from)
    }
  }
  return [...sites.values()].filter(site => site.lo <= site.hi)
}

/**
 * The off-reference nodes of every kept site with a link that turns strand,
 * an inversion's, which is a capsule or an arch only where its nodes are too
 * crowded to read (keptRule): drawn as either it no longer reads as an
 * inversion. At whole HPRC chr1, chr8 and chr21 and fly chr3R, five such sites
 * were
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

// A reread site is left to the plain fold, which keeps it whole, unless it is
// a smudge: more than SMUDGE_NODES nodes in under SMUDGE_PX, as the 900
// nodes at chr8:85.6 Mb on whole chr8
export const SMUDGE_PX = 40

/**
 * What a cut's kept sites are drawn as, decided once, before the layout, at
 * the px a bp the host will draw the cut at, each site by the px its nodes
 * draw along there: the layout lifts a capsule's loop, keptCapsules places it
 * after, and the layout records it (LayoutResult.kept) for the drawing to
 * leave out an arch's nodes and key each capsule
 */
export interface KeptPlan {
  // each capsule's nodes, by the capsule's px along
  capsules: Map<string, number>
  // the nodes of each deletion drawn as an arch, which the drawing leaves out
  arches: Set<string>
}

/**
 * The rule a kept site is drawn by, from its own px and its landings' span in
 * px at the drawing's scale, its node count and whether a route can reread it:
 * left as laid out, a capsule by its px along, or an arch whose own nodes are
 * left out
 */
export function keptRule(site: {
  // the px its own nodes draw along, as the layout floors them, and to scale
  ownPx: number
  toScalePx: number
  // the bp of the longest way through it, and their px to scale
  wayBp: number
  scalePx: number
  ownBp: number
  spanBp: number
  spanPx: number
  nodes: number
  rereads: boolean
  // whether a link of it turns strand (turningSites)
  turns: boolean
  // KeptSite.skips
  skips: boolean
  // whether the drawing without a pick draws it (liveDrawn)
  live: boolean
}) {
  // nodes that would not fit, each as long as the tube is wide, in the length
  // a site opens at are drawn as a knot until their bp take that length: 41
  // nodes in 6 px at chr8:85.6 Mb, 30 about an inversion in 9 px at chr17:36.4
  // Mb
  const crowded =
    site.nodes * NODE_PX >= KEPT_CAPSULE.underPx &&
    site.toScalePx < KEPT_CAPSULE.underPx
  const smudge =
    crowded ||
    (site.rereads && site.nodes > SMUDGE_NODES && site.spanPx < SMUDGE_PX)
  if ((site.rereads || site.turns || site.live) && !smudge) {
    return undefined
  }
  // a deletion by its bp, under half what it bypasses: the layout's floor
  // draws a 1 bp allele longer than the 70 kb it bypasses on whole chr8
  if (site.skips && 2 * site.ownBp < site.spanBp) {
    return crowded || site.ownPx < NODE_PX ? ('arch' as const) : undefined
  }
  return smudge || site.ownPx < KEPT_CAPSULE.underPx
    ? { capsulePx: Math.max(leastCapsulePx(site.wayBp), site.scalePx) }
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
 * Such a site is drawn as the layout draws it, no capsule, no arch and none
 * of its nodes left out, and at least the plain fold's floor; every other
 * kept site, one the pick added or one the collapse would hide, is drawn
 * at least the size of a capsule, or as an arch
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
  const plan: KeptPlan = { capsules: new Map(), arches: new Set() }
  const refName = graph.nodes.find(isBackbone)?.stable.refName
  const pxPerBp = keptPxPerBp(graph, fit)
  if (refName === undefined || !(pxPerBp > 0)) {
    return plan
  }
  const reread = rereadSites(graph).nodes
  const collapsed = collapsedNodesAt(graph, collapsePxPerBp ?? pxPerBp)
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const turning = turningSites(graph)
  const after = linksAfter(graph)
  for (const site of keptSites(graph, refName)) {
    const rereads = site.nodes.some(id => reread.has(id))
    // a route that rereads a site is longer than any way straight through it
    const wayBp = rereads
      ? site.bp
      : capsuleSteps(site.nodes, after).reduce(
          (sum, ids) => sum + longestBp(ids, byId),
          0,
        )
    const rule = keptRule({
      ownPx: site.nodes.reduce(
        (sum, id) => sum + nodePx(byId.get(id)!, pxPerBp),
        0,
      ),
      toScalePx: site.bp * pxPerBp,
      wayBp,
      scalePx: wayBp * (collapsePxPerBp ?? pxPerBp),
      ownBp: site.bp,
      spanBp: site.hi - site.lo,
      spanPx: (site.hi - site.lo) * pxPerBp,
      nodes: site.nodes.length,
      rereads,
      turns: site.nodes.some(id => turning.has(id)),
      skips: site.skips,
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
        plan.capsules.set(id, rule.capsulePx)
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
  skips,
}: Pick<KeptSite, 'bp' | 'lo' | 'hi' | 'skips'>) => skips && 2 * bp < hi - lo

// The nodes each node's links lead to, each link read the way it runs along
// both its nodes forward
function linksAfter(graph: Graph) {
  const after = new Map<string, string[]>()
  for (const { from, to, fromStrand, toStrand } of graph.edges) {
    const back = fromStrand === '-' && toStrand === '-'
    const [a, b] = back ? [to, from] : [from, to]
    after.set(a, [...(after.get(a) ?? []), b])
  }
  return after
}

// A capsule's nodes by how many of its others the longest way to each passes,
// so that a link runs from left to right along it and alleles in place of one
// another share a stretch of it. Where links go round, the round is cut at the
// first of its nodes reached
function capsuleSteps(
  nodes: readonly string[],
  after: ReadonlyMap<string, readonly string[]>,
) {
  const waits = new Map(nodes.map(id => [id, 0]))
  const own = (id: string) =>
    (after.get(id) ?? []).filter(to => to !== id && waits.has(to))
  for (const id of nodes) {
    for (const to of own(id)) {
      waits.set(to, waits.get(to)! + 1)
    }
  }
  const at = new Map<string, number>()
  const steps: string[][] = []
  const left = new Set(nodes)
  const ready = nodes.filter(id => waits.get(id) === 0)
  while (left.size > 0) {
    const id =
      ready.pop() ?? [...left].find(other => at.has(other)) ?? [...left][0]!
    if (left.delete(id)) {
      const step = at.get(id) ?? 0
      ;(steps[step] ??= []).push(id)
      for (const to of own(id)) {
        if (left.has(to)) {
          at.set(to, Math.max(at.get(to) ?? 0, step + 1))
          waits.set(to, waits.get(to)! - 1)
          if (waits.get(to) === 0) {
            ready.push(to)
          }
        }
      }
    }
  }
  return steps
}

// The bp of the longest of some nodes
const longestBp = (
  ids: readonly string[],
  byId: ReadonlyMap<string, GraphNode>,
) => ids.reduce((most, id) => Math.max(most, byId.get(id)!.length), 0)

// Where marks `widths` wide stand clear of one another, each as near where it
// belongs (`wanted`, ascending) as the rest allow: a run that would overlap is
// set side by side about the mean of where its marks belong
function spacedOut(wanted: readonly number[], widths: readonly number[]) {
  const runs: { from: number; sum: number; count: number }[] = []
  // each mark's place in a row of all of them side by side
  const inRow: number[] = []
  let end = 0
  for (const [i, x] of wanted.entries()) {
    inRow.push(end + widths[i]! / 2)
    end += widths[i]!
    let run = { from: i, sum: x - inRow[i]!, count: 1 }
    let before = runs.at(-1)
    while (before && before.sum / before.count > run.sum / run.count) {
      run = {
        from: before.from,
        sum: before.sum + run.sum,
        count: before.count + run.count,
      }
      runs.pop()
      before = runs.at(-1)
    }
    runs.push(run)
  }
  return runs.flatMap(({ from, sum, count }) =>
    inRow.slice(from, from + count).map(at => at + sum / count),
  )
}

/**
 * On a straight drawing of a cut whose fold kept sites to be drawn, each kept
 * site placed after the layout as `plan` (keptPlan) says it is drawn:
 *
 * - a deletion whose own nodes draw under a tube's width, with its nodes at
 *   the top of an open arch over its landings, which its links draw and the
 *   drawing leaves its nodes out of (levelOfDetail), unless keptArches arched
 *   it already (`arched`)
 * - a site drawn shorter than KEPT_CAPSULE's `underPx` as a level capsule
 *   through its nodes in the order its links take them (capsuleSteps), hung
 *   under the middle of where it lands by its links to the reference, as any
 *   node off it is; its links among its nodes lie inside it, and the drawing
 *   leaves them out. One that would run into its neighbour is moved along
 *   (spacedOut)
 *
 * The engine bent such a site's few px of length into rods, flat ovals and
 * V shapes at whole chromosomes. They were drawn as rings of three sizes in
 * 33.6.0, which read as repeats or circular sequence, as a loop is in every
 * other drawing here, and as another kind of thing than the capsules beside
 * them. Every other site, a reread site the plain fold keeps whole among them,
 * keeps the course the layout gave it
 */
export function keptCapsules(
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
  const after = linksAfter(graph)
  const out = { ...positions }
  const hung: { site: KeptSite; middle: NodeSegment; px: number }[] = []
  for (const site of keptSites(graph, refName)) {
    if (site.nodes.some(id => arched.has(id))) {
      continue
    }
    const middle = at((site.lo + site.hi) / 2)
    const px = plan.capsules.get(site.nodes[0]!)
    if (site.nodes.some(id => plan.arches.has(id))) {
      const top = { x: middle.x, y: middle.y - KEPT_ARCH.risePx * perPx }
      for (const id of site.nodes) {
        out[id] = [top, { ...top }]
      }
    } else if (px !== undefined) {
      hung.push({ site, middle, px })
    }
  }
  hung.sort((a, b) => a.middle.x - b.middle.x)
  const centres = spacedOut(
    hung.map(({ middle }) => middle.x),
    hung.map(({ px }) => (px + NODE_PX + KEPT_CAPSULE.gapPx) * perPx),
  )
  for (const [i, { site, middle, px }] of hung.entries()) {
    const y = middle.y + KEPT_CAPSULE.hangPx * perPx
    const steps = capsuleSteps(site.nodes, after)
    // each step as long as its longest node, none under a quarter of an even
    // share, so that a 1 bp node still shows
    const bps = steps.map(ids => longestBp(ids, byId))
    const least = bps.reduce((sum, bp) => sum + bp, 0) / steps.length / 4
    const weights = bps.map(bp => Math.max(bp, least))
    const sum = weights.reduce((total, w) => total + w, 0)
    let x = centres[i]! - (px / 2) * perPx
    for (const [k, ids] of steps.entries()) {
      const next = x + (weights[k]! / sum) * px * perPx
      for (const id of ids) {
        out[id] = [
          { x, y },
          { x: next, y },
        ]
      }
      x = next
    }
  }
  return out
}
