import { isBackbone } from '../anchoredNodes'

import type { Graph, NodeSegment } from '../types'

/**
 * The open arch a skip a cut's fold kept is drawn as where it spans less on
 * screen: `basePx` across its foot, the key's skip glyph's width, rising
 * `risePx` over the reference
 *
 * @category Figures
 */
export const KEPT_ARCH = { basePx: 18, risePx: 9 } as const

/**
 * The capsule a small site a cut's fold kept is drawn as: at least the
 * `lengthPx` of its size, the bp of the longest way through it, and to scale
 * where that is longer, `hangPx` under the reference. One that would come
 * within `gapPx` of its neighbour is moved along, its links leaning, so that
 * all hang at one depth. A site drawn `underPx` or longer keeps the course the
 * layout gives it
 *
 * @category Figures
 */
export const KEPT_CAPSULE = {
  sizes: [
    { underBp: 50_000, lengthPx: 9 },
    { underBp: Infinity, lengthPx: 18 },
  ],
  underPx: 38,
  hangPx: 24,
  gapPx: 3,
} as const

// The least length a capsule of `bp` is drawn at
export const leastCapsulePx = (bp: number) =>
  (
    KEPT_CAPSULE.sizes.find(size => bp < size.underBp) ??
    KEPT_CAPSULE.sizes.at(-1)!
  ).lengthPx

// Whether a capsule `px` long is drawn at its size's least length, longer than
// its bp are to scale
export const isLeastCapsule = (px: number) =>
  KEPT_CAPSULE.sizes.some(size => size.lengthPx === px)

const ARCH_STEPS = 12
// the share of the way to its neighbour's middle an arch's base may take
const ARCH_SHARE = 0.8

// A kept deletion-like allele (pipeline's padded feet with a floor): its
// nodes, and the links that open and close it
export interface KeptAllele {
  nodes: readonly string[]
  opens: number
  closes: number
}

/**
 * On a straight drawing of a cut whose fold kept sites to be drawn, each skip
 * of the reference spanning less than KEPT_ARCH's base on screen, as the fit
 * lays the reference across the pane, drawn as an open arch over the
 * reference, on the side a skip's arch stands: the engine stood such a route on its feet as a filled teardrop
 * 4 px wide and 9 px tall; a wider skip keeps the course the engine bowed. A
 * kept allele under half the reference it bypasses arches over it at any
 * width, from foot to foot where that is wider than the base, its opening
 * link's route the arch's rising half and its closing link's route the falling
 * half, its own nodes, which the drawing leaves out, at the top: at chr8:39.8
 * Mb at 2 Mb, a 2 bp allele over 10.1 kb, as the engine bowed it, hung under
 * the reference as a U
 */
export function keptArches(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  routes: Record<number, NodeSegment[]>,
  skips: readonly number[],
  alleles: readonly KeptAllele[],
  // layout units a px as the drawing will be drawn (pipeline's keptPerPx)
  perPx: number,
) {
  let minX = Infinity
  let maxX = -Infinity
  let y0 = 0
  const refName = graph.nodes.find(
    node => isBackbone(node) && positions[node.id]?.length,
  )?.stable?.refName
  for (const node of graph.nodes) {
    const line = positions[node.id]
    if (isBackbone(node) && line?.length && node.stable.refName === refName) {
      for (const p of line) {
        minX = Math.min(minX, p.x)
        maxX = Math.max(maxX, p.x)
      }
      y0 = line[0]!.y
    }
  }
  if (!(maxX > minX)) {
    return { nodePositions: positions, deletionRoutes: routes }
  }
  const base = KEPT_ARCH.basePx * perPx
  const rise = KEPT_ARCH.risePx * perPx
  // over the reference, as a skip's arch stands (y grows down the screen)
  const dir = -1
  const arch = (centre: number, from: number, to: number, across = base) =>
    Array.from({ length: ARCH_STEPS + 1 }, (_, k) => {
      const t = from + ((to - from) * k) / ARCH_STEPS
      return {
        x: centre - across / 2 + across * t,
        y: y0 + dir * rise * Math.sin(Math.PI * t),
      }
    })
  const narrow = (a: NodeSegment, b: NodeSegment) => Math.abs(b.x - a.x) < base
  // the middle of every arch drawn, so that two side by side take less than
  // the base each rather than overlap into an M
  const middles = [
    ...skips.flatMap(edge => {
      const line = routes[edge]
      const first = line?.[0]
      const last = line?.at(-1)
      return first && last && narrow(first, last)
        ? [(first.x + last.x) / 2]
        : []
    }),
    ...alleles.flatMap(({ opens, closes }) => {
      const foot = routes[opens]?.[0]
      const back = routes[closes]?.at(-1)
      return foot && back ? [(foot.x + back.x) / 2] : []
    }),
  ].toSorted((a, b) => a - b)
  const room = (centre: number) => {
    const k = middles.indexOf(centre)
    const gaps = [middles[k - 1], middles[k + 1]].flatMap(other =>
      other === undefined ? [] : [Math.abs(other - centre) * ARCH_SHARE],
    )
    return gaps.reduce((least, gap) => Math.min(least, gap), base)
  }
  const deletionRoutes = { ...routes }
  for (const edge of skips) {
    const line = routes[edge]
    const first = line?.[0]
    const last = line?.at(-1)
    // one over a swapped block at any width too, so that the two of a pair
    // stand alike
    const swapped = graph.edges[edge]?.swapped !== undefined
    if (line && first && last && (swapped || narrow(first, last))) {
      const centre = (first.x + last.x) / 2
      const width = Math.abs(last.x - first.x)
      deletionRoutes[edge] = arch(centre, 0, 1, swapped ? width : room(centre))
    }
  }
  const nodePositions = { ...positions }
  for (const { nodes, opens, closes } of alleles) {
    const up = routes[opens]
    const down = routes[closes]
    const foot = up?.[0]
    const back = down?.at(-1)
    if (up && down && foot && back) {
      // at any width: from foot to foot where it spans the base or more
      const centre = (foot.x + back.x) / 2
      const across = Math.max(room(centre), Math.abs(back.x - foot.x))
      deletionRoutes[opens] = arch(centre, 0, 0.5, across)
      deletionRoutes[closes] = arch(centre, 0.5, 1, across)
      const top = { x: centre, y: y0 + dir * rise }
      for (const id of nodes) {
        nodePositions[id] = [top, { ...top }]
      }
    }
  }
  return { nodePositions, deletionRoutes }
}

/**
 * Each kept deletion keptCapsules set at the top of an arch, one landing more
 * than twice or turning strand, which keptArches has no allele for: every
 * link landing it on the reference is routed along an open arch over its
 * landings, its rising half for a link leaving the reference and its falling
 * half for one returning, at least KEPT_ARCH's base across, so it draws as
 * the key's skip glyph. Its links ran from their feet to its nodes' one point
 * as plain links: at whole rice chr1 a 516 bp allele landing three times over
 * 110 kb drew as a grey spike over the reference that no key row named
 */
export function keptSiteArches(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  routes: Record<number, NodeSegment[]>,
  // the nodes of each kept deletion drawn as an arch (KeptPlan's arches) and
  // of those keptArches arched already
  arches: ReadonlySet<string>,
  arched: ReadonlySet<string>,
  perPx: number,
) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const refName = graph.nodes.find(
    node => isBackbone(node) && positions[node.id]?.length,
  )?.stable?.refName
  const own = (id: string) => arches.has(id) && !arched.has(id)
  // where a link meets the reference: the end of the node it leaves, or the
  // start of the one it enters, by the strand it takes
  const foot = (id: string, end: boolean) => {
    const node = byId.get(id)
    const line = positions[id]
    return node && isBackbone(node) && node.stable.refName === refName && line
      ? end
        ? line.at(-1)
        : line[0]
      : undefined
  }
  // each arched node's links to the reference, by the point the node is at
  const landings = new Map<
    string,
    { at: NodeSegment; opens: number[]; closes: number[]; feet: NodeSegment[] }
  >()
  graph.edges.forEach((edge, k) => {
    const leaves = own(edge.to)
      ? foot(edge.from, edge.fromStrand !== '-')
      : undefined
    const returns = own(edge.from)
      ? foot(edge.to, edge.toStrand === '-')
      : undefined
    const id = leaves ? edge.to : returns ? edge.from : undefined
    const at = id === undefined ? undefined : positions[id]?.[0]
    const point = leaves ?? returns
    if (id !== undefined && at && point) {
      const key = `${at.x},${at.y}`
      const held = landings.get(key) ?? { at, opens: [], closes: [], feet: [] }
      ;(leaves ? held.opens : held.closes).push(k)
      held.feet.push(point)
      landings.set(key, held)
    }
  })
  const base = KEPT_ARCH.basePx * perPx
  const rise = KEPT_ARCH.risePx * perPx
  const out = { ...routes }
  for (const { at, opens, closes, feet } of landings.values()) {
    const left = feet.reduce((least, p) => Math.min(least, p.x), Infinity)
    const right = feet.reduce((most, p) => Math.max(most, p.x), -Infinity)
    const across = Math.max(base, right - left)
    const y0 = at.y + rise
    const arch = (from: number, to: number) =>
      Array.from({ length: ARCH_STEPS + 1 }, (_, k) => {
        const t = from + ((to - from) * k) / ARCH_STEPS
        return {
          x: at.x - across / 2 + across * t,
          y: y0 - rise * Math.sin(Math.PI * t),
        }
      })
    for (const k of opens) {
      out[k] = arch(0, 0.5)
    }
    for (const k of closes) {
      out[k] = arch(0.5, 1)
    }
  }
  return out
}
