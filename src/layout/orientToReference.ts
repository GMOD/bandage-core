import { drawnAlongStable, isBackbone } from '../anchoredNodes'

import type { Graph, NodeSegment } from '../types'

type Positions = Record<string, NodeSegment[]>

// Turn a finished force layout so the reference runs left to right: the
// rotation that best maps the backbone's drawn points onto their reference
// coordinate (a one-dimensional orthogonal Procrustes fit, each segment
// weighted by its length), then a reflection so the off-reference mass sits
// below the axis. A rigid transform, so the drawing FMMM made is unchanged;
// only its frame moves. A backbone on several sequences is fitted sequence by
// sequence, and an allele is above or below the sequence drawn nearest it.
//
// Every point of a segment's line counts, at its share of the segment's span.
// One midpoint per segment left a long segment no say in the angle, which the
// stubs past a window's edges then set: a window folded to one 60 kb segment
// drew it on a slant.
//
// About the length-weighted centroid, and translated back, so a drawing that is
// already oriented comes back where it was rather than recentred on the origin.
//
// The stress engine stands every skip over the reference and hangs the rest
// below it, so its drawing keeps its `sides`: a loop it had no clear place for
// but above outweighed those below, and turned the arches under the reference.
export function orientToReference(
  graph: Graph,
  positions: Positions,
  sides: 'kept' | 'weighed' = 'weighed',
) {
  const backbone = graph.nodes
    .filter(isBackbone)
    .filter(node => (positions[node.id]?.length ?? 0) > 0)
  const points = backbone.flatMap(node => {
    const segments = positions[node.id]!
    const last = segments.length - 1
    const forwards = drawnAlongStable(node)
    return segments.map((p, i) => {
      const along = last === 0 ? 0.5 : i / last
      return {
        refName: node.stable.refName,
        x: p.x,
        y: p.y,
        r: node.stable.start + node.length * (forwards ? along : 1 - along),
        w: node.length / segments.length,
      }
    })
  })
  const weight = points.reduce((sum, p) => sum + p.w, 0)
  if (weight === 0) {
    return positions
  }
  const cx = points.reduce((sum, p) => sum + p.x * p.w, 0) / weight
  const cy = points.reduce((sum, p) => sum + p.y * p.w, 0) / weight
  // cross-covariance of (x, y) against (r, 0); only the first row is non-zero.
  // Each sequence's points are measured from that sequence's own means, since
  // where the engine set one sequence beside another says nothing of the way
  // either reads
  const sums = new Map<string, { w: number; x: number; y: number; r: number }>()
  for (const p of points) {
    const sum = sums.get(p.refName) ?? { w: 0, x: 0, y: 0, r: 0 }
    sums.set(p.refName, {
      w: sum.w + p.w,
      x: sum.x + p.x * p.w,
      y: sum.y + p.y * p.w,
      r: sum.r + p.r * p.w,
    })
  }
  let sxr = 0
  let syr = 0
  for (const p of points) {
    const sum = sums.get(p.refName)!
    if (sum.w > 0) {
      const r = p.r - sum.r / sum.w
      sxr += p.w * (p.x - sum.x / sum.w) * r
      syr += p.w * (p.y - sum.y / sum.w) * r
    }
  }
  if (sxr === 0 && syr === 0) {
    return positions
  }
  // the rotation taking the direction (sxr, syr) onto +x
  const angle = -Math.atan2(syr, sxr)
  const c = Math.cos(angle)
  const s = Math.sin(angle)

  const out: Positions = {}
  for (const [id, segments] of Object.entries(positions)) {
    out[id] = segments.map(p => {
      const x = p.x - cx
      const y = p.y - cy
      return { x: cx + c * x - s * y, y: cy + s * x + c * y }
    })
  }

  if (sides === 'kept') {
    return out
  }

  // each sequence's level once turned, which an allele is above or below: the
  // one nearest it, since sequences the engine stacked each have their own
  const levels = [...sums.values()].flatMap(sum =>
    sum.w > 0 ? [cy + s * (sum.x / sum.w - cx) + c * (sum.y / sum.w - cy)] : [],
  )
  const levelNear = (y: number) =>
    levels.reduce((near, level) =>
      Math.abs(y - level) < Math.abs(y - near) ? level : near,
    )
  // how far below its sequence each allele is drawn, by its drawn length. Points
  // were counted here, and a few specks of many points each outweighed KIV-2's
  // 68 kb loop, which changed sides at every other step of a pan
  let below = 0
  for (const node of graph.nodes) {
    const line = isBackbone(node) ? undefined : out[node.id]
    line?.forEach((p, i) => {
      const from = line[Math.max(0, i - 1)]!
      const y = (p.y + from.y) / 2
      below += Math.hypot(p.x - from.x, p.y - from.y) * (y - levelNear(y))
    })
  }
  if (below < 0) {
    for (const segments of Object.values(out)) {
      for (const p of segments) {
        p.y = 2 * cy - p.y
      }
    }
  }
  return out
}
