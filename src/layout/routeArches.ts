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
// An arm lies on the band where it strays no further than this off its chord
// at the fit: the half width of the thickest node at the defaults
const ON_BAND_PX = 12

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
// An arm lying on the band, within ON_BAND_PX at the fit of the chord between
// the ends of the reference it leaves and rejoins, is bent into an arch over
// the reference: each point moves up by the rise times 4t(1-t), t its share
// of the way along that chord. An arm off the band keeps its course. The
// reference reads left to right along x.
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
    const lines = [
      ...arm.routes.flatMap(ei => (routes[ei] ? [routes[ei]] : [])),
      ...arm.nodes.flatMap(id =>
        nodePositions[id] ? [nodePositions[id]] : [],
      ),
    ]
    let lo: NodeSegment | undefined
    let hi: NodeSegment | undefined
    for (const line of lines) {
      for (const p of line) {
        lo = !lo || p.x < lo.x ? p : lo
        hi = !hi || p.x > hi.x ? p : hi
      }
    }
    if (!lo || !hi) {
      continue
    }
    // the chord runs between the anchors' ends nearest the arm
    const ends = arm.anchors.flatMap(id => nodePositions[id] ?? [])
    const left = ends.filter(p => p.x <= lo.x)
    const right = ends.filter(p => p.x >= hi.x)
    const a = left.length ? left.reduce((m, p) => (p.x > m.x ? p : m)) : lo
    const b = right.length ? right.reduce((m, p) => (p.x < m.x ? p : m)) : hi
    const span = b.x - a.x
    if (
      !(span > 0) ||
      !(scale > 0 && Number.isFinite(scale)) ||
      arm.nodes.some(id => owners.get(id)! > 1)
    ) {
      continue
    }
    const rise = Math.min(ARCH_SHARE * span, ARCH_CAP_PX / scale)
    const from = a
    const slope = (b.y - a.y) / span
    const offChord = (p: NodeSegment) => p.y - (from.y + slope * (p.x - from.x))
    let stray = 0
    for (const line of lines) {
      for (const p of line) {
        stray = Math.max(stray, Math.abs(offChord(p)))
      }
    }
    if (stray * scale > ON_BAND_PX) {
      continue
    }
    const bent = (line: NodeSegment[]) =>
      line.map(p => {
        const t = (p.x - from.x) / span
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
