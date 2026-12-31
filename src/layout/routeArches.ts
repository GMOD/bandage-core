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
// of the arch it would rise, and ON_BAND_PX at the fit, under the 10.6 px the
// engine stands a short skip's route off the band. RHD's 70.3 kb skip strays a
// hundredth of its arch, GSTT1's 37 kb allele less, where the engine bows
// skips of 55-93 px at chr15:23.2 Mb a sixth of theirs. An arch lower than
// LOW_ARCH_PX at the fit would not be seen, so its arm is left. An allele
// whose own nodes run over more than ALLELE_SHARE of its chord draws as a bar,
// which clearOfReference sets in a lane of its own; only one that draws as a
// dot between its feet, as GSTT1's 6 bp in 37 kb does, arches with them
const FLAT_SHARE = 0.1
const LOW_ARCH_PX = 4
const ON_BAND_PX = 8
const ALLELE_SHARE = 0.1
// the pieces a line hung under the reference is drawn in
const HUNG_POINTS = 16

// What arches as one: a skip's route, or an allele padded to the reference it
// replaces, its feet's routes and its own nodes, and the reference nodes it
// leaves and rejoins
export interface RouteArm {
  routes: readonly number[]
  nodes: readonly string[]
  anchors: readonly string[]
}

// A line from `a` to `b` that hangs under the straight one as deep as a skip as
// wide arches over the reference, and never under `lowest`
export function hungBetween(
  a: NodeSegment,
  b: NodeSegment,
  lowest: number,
): NodeSegment[] {
  const drop = Math.min(
    ARCH_SHARE * Math.abs(b.x - a.x),
    lowest - Math.max(a.y, b.y),
  )
  return Array.from({ length: HUNG_POINTS + 1 }, (_, i) => {
    const t = i / HUNG_POINTS
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t + drop * 4 * t * (1 - t),
    }
  })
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
// or without two anchors placed. So does an allele a link joins to a node
// neither its own nor an anchor: the allele would rise and leave that link
// hanging from it to the band, as at chr15:23.21-23.31 Mb, where a 135-node
// allele other walks leave and rejoin midway drew a comb of links down from
// its arch. The reference reads left to right along x.
export function archFlatRoutes(
  nodePositions: Positions,
  routes: Routes,
  arms: readonly RouteArm[],
  // the graph's links, which an arched allele must keep within itself
  links: readonly { from: string; to: string }[],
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
  const neighbours = new Map<string, string[]>()
  const join = (id: string, other: string) => {
    if (owners.has(id)) {
      const known = neighbours.get(id)
      if (known) {
        known.push(other)
      } else {
        neighbours.set(id, [other])
      }
    }
  }
  for (const { from, to } of links) {
    join(from, to)
    join(to, from)
  }
  const positions: Positions = { ...nodePositions }
  const arched: Routes = { ...routes }
  for (const arm of arms) {
    const chord = chordOf(arm.anchors, nodePositions)
    const own = new Set([...arm.nodes, ...arm.anchors])
    if (
      !chord ||
      !(scale > 0 && Number.isFinite(scale)) ||
      arm.nodes.some(
        id =>
          owners.get(id)! > 1 ||
          (neighbours.get(id) ?? []).some(other => !own.has(other)),
      )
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
    let left = Infinity
    let right = -Infinity
    for (const id of arm.nodes) {
      for (const p of nodePositions[id] ?? []) {
        left = Math.min(left, p.x)
        right = Math.max(right, p.x)
      }
    }
    const rise = Math.min(ARCH_SHARE * span, ARCH_CAP_PX / scale)
    if (
      !lines.length ||
      stray > FLAT_SHARE * rise ||
      stray * scale > ON_BAND_PX ||
      right - left > ALLELE_SHARE * span ||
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
