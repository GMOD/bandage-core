import { isBackbone } from '../anchoredNodes'
import { fitOrAssumed, fitRoom } from './fitAssumptions'

import type { Graph, NodeSegment } from '../types'
import type { FitSize } from './fitAssumptions'

/**
 * The open arch a skip a cut's fold kept is drawn as where it spans less on
 * screen: `basePx` across its foot, the key's skip glyph's width, rising
 * `risePx` over the reference
 *
 * @category Figures
 */
export const KEPT_ARCH = { basePx: 18, risePx: 9 } as const

const ARCH_STEPS = 12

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
 * 4 px wide and 9 px tall. A kept allele under half the reference it bypasses
 * arches the same way, its opening link's route the arch's rising half and its
 * closing link's route the falling half, its own nodes, which the drawing
 * leaves out, at the top. Anything wider keeps its course
 */
export function keptArches(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  routes: Record<number, NodeSegment[]>,
  skips: readonly number[],
  alleles: readonly KeptAllele[],
  fit?: FitSize,
) {
  let minX = Infinity
  let maxX = -Infinity
  let y0 = 0
  for (const node of graph.nodes) {
    const line = positions[node.id]
    if (isBackbone(node) && line?.length) {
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
  const perPx = (maxX - minX) / fitRoom(fitOrAssumed(fit)).width
  const base = KEPT_ARCH.basePx * perPx
  const rise = KEPT_ARCH.risePx * perPx
  // over the reference, as a skip's arch stands (y grows down the screen)
  const dir = -1
  const arch = (centre: number, from: number, to: number) =>
    Array.from({ length: ARCH_STEPS + 1 }, (_, k) => {
      const t = from + ((to - from) * k) / ARCH_STEPS
      return {
        x: centre - base / 2 + base * t,
        y: y0 + dir * rise * Math.sin(Math.PI * t),
      }
    })
  const narrow = (a: NodeSegment, b: NodeSegment) => Math.abs(b.x - a.x) < base
  const deletionRoutes = { ...routes }
  for (const edge of skips) {
    const line = routes[edge]
    const first = line?.[0]
    const last = line?.at(-1)
    if (line && first && last && narrow(first, last)) {
      deletionRoutes[edge] = arch((first.x + last.x) / 2, 0, 1)
    }
  }
  const nodePositions = { ...positions }
  for (const { nodes, opens, closes } of alleles) {
    const up = routes[opens]
    const down = routes[closes]
    const foot = up?.[0]
    const back = down?.at(-1)
    if (up && down && foot && back && narrow(foot, back)) {
      const centre = (foot.x + back.x) / 2
      deletionRoutes[opens] = arch(centre, 0, 0.5)
      deletionRoutes[closes] = arch(centre, 0.5, 1)
      const top = { x: centre, y: y0 + dir * rise }
      for (const id of nodes) {
        nodePositions[id] = [top, { ...top }]
      }
    }
  }
  return { nodePositions, deletionRoutes }
}
