import { fitScale } from './referenceClearance'

import type { NodeSegment } from '../types'
import type { FitSize } from './fitAssumptions'

type Positions = Record<string, NodeSegment[]>
type Routes = Record<number, NodeSegment[]>

// How high a skip's route arches over the reference, as a share of its span,
// and at most, in px at the fit: the stress engine's seed for a route (BOW and
// BOW_CAP in @jbrowse/graph-stress-layout), but with the cap in px, as
// clearOfReference sizes its gap
const ARCH_SHARE = 0.25
const ARCH_CAP_PX = 150
// An arm lies flat where it strays off its chord no further than this share
// of the arch it would rise: the engine bows a short skip's route a third of
// its chord off the band, and RHD's 70.3 kb skip strayed 1.7 px in 857. An
// arch lower than LOW_ARCH_PX at the fit would not be seen, so its arm is left
const FLAT_SHARE = 0.2
const LOW_ARCH_PX = 4

// What arches as one: a skip's route, or an allele padded to the reference it
// replaces, its feet's routes and its own nodes, and the reference nodes it
// leaves and rejoins
export interface RouteArm {
  routes: readonly number[]
  nodes: readonly string[]
  anchors: readonly string[]
}

// The stress engine holds the reference straight, and lays a skip from 18% of
// the reference as long as what it skips (routeShareOfSkip), and a short
// allele padded to as long (paddedFeet). Such a route has no room to bow off
// the straight stretch it skips, and its seed's rise is capped in layout
// units, which an unfolded cut makes about a px: at RHD unfolded the 70.3 kb
// skip's route lay along the band for 857 px and strayed 1.7 px off it, and
// at GSTT1 a 6 bp allele in place of 37 kb lay on the band with both feet.
// An arm lying flat on the chord between the facing ends of the reference
// nodes it leaves and rejoins (FLAT_SHARE) is bent into an arch over
// the reference: each point moves up by the rise times 4t(1-t), t its share of
// the way along that chord, and a point past either end stays. An arm the
// engine bows keeps its course exactly, as does one too short to rise LOW_ARCH_PX
// or without two anchors placed. The reference reads left to right along x.
export function archFlatRoutes(
  nodePositions: Positions,
  routes: Routes,
  arms: readonly RouteArm[],
  extent: { minX: number; minY: number; maxX: number; maxY: number },
  fit: FitSize,
) {
  const scale = fitScale(extent, fit)
  const owners = new Map<string, number>()
  for (const arm of arms) {
    for (const id of arm.nodes) {
      owners.set(id, (owners.get(id) ?? 0) + 1)
    }
  }
  const positions: Positions = { ...nodePositions }
  const arched: Routes = { ...routes }
  for (const arm of arms) {
    const chord = chordOf(arm.anchors, nodePositions)
    if (
      !chord ||
      !(scale > 0 && Number.isFinite(scale)) ||
      arm.nodes.some(id => owners.get(id)! > 1)
    ) {
      continue
    }
    const { a, b } = chord
    const span = b.x - a.x
    const lines = [
      ...arm.routes.flatMap(ei => (routes[ei] ? [routes[ei]] : [])),
      ...arm.nodes.flatMap(id =>
        nodePositions[id] ? [nodePositions[id]] : [],
      ),
    ]
    const slope = (b.y - a.y) / span
    let stray = 0
    for (const line of lines) {
      for (const p of line) {
        stray = Math.max(stray, Math.abs(p.y - (a.y + slope * (p.x - a.x))))
      }
    }
    const rise = Math.min(ARCH_SHARE * span, ARCH_CAP_PX / scale)
    if (
      !lines.length ||
      stray > FLAT_SHARE * rise ||
      rise * scale < LOW_ARCH_PX
    ) {
      continue
    }
    const bent = (line: NodeSegment[]) =>
      line.map(p => {
        const t = Math.min(1, Math.max(0, (p.x - a.x) / span))
        return { ...p, y: p.y - rise * 4 * t * (1 - t) }
      })
    for (const ei of arm.routes) {
      const route = routes[ei]
      if (route) {
        arched[ei] = bent(route)
      }
    }
    for (const id of arm.nodes) {
      const line = nodePositions[id]
      if (line) {
        positions[id] = bent(line)
      }
    }
  }
  return { nodePositions: positions, deletionRoutes: arched }
}

// The chord an arm arches over: from the right end of the anchor further left
// to the left end of the anchor further right, so it does not hang on how the
// arm's own points are sampled. None where fewer than two anchors are placed
// or they leave no room between them
function chordOf(anchors: readonly string[], nodePositions: Positions) {
  let left: { lo: NodeSegment; hi: NodeSegment } | undefined
  let right: { lo: NodeSegment; hi: NodeSegment } | undefined
  let placed = 0
  for (const id of anchors) {
    const line = nodePositions[id]
    if (!line?.length) {
      continue
    }
    let lo = line[0]!
    let hi = line[0]!
    for (const p of line) {
      lo = p.x < lo.x ? p : lo
      hi = p.x > hi.x ? p : hi
    }
    placed++
    const mid = lo.x + hi.x
    left = !left || mid < left.lo.x + left.hi.x ? { lo, hi } : left
    right = !right || mid > right.lo.x + right.hi.x ? { lo, hi } : right
  }
  return placed >= 2 && left && right && right.lo.x > left.hi.x
    ? { a: left.hi, b: right.lo }
    : undefined
}
