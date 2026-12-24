import { partitionPoint } from '../util/partitionPoint'
import { spreadApart } from '../util/spreadApart'

import type { TubeMapColumn } from '../layout/tubeMapLayout'

// Tube x to screen x under the reference axis. A column covers the screen span
// of the reference bp its backbone node covers, which puts the tubes under the
// linear view's other tracks. But the tube map changes lanes BETWEEN columns,
// and adjacent reference nodes abut in bp, so the curves would have no width
// at all. Each boundary gets back the gap the tube map drew (its curves, and
// any columns of inserted sequence, which cover no reference), up to
// MAX_GAP_PX, and the column edges move as little as they can to make room.
// A run of columns only a few bp wide has no room of its own, so it slides
// apart into the wide columns either side; otherwise every curve in it would
// be a vertical cliff. Zoomed out the gaps share at most half the screen and
// the curves steepen. The share is then of the screen near them: of the whole,
// the 190 short columns over the amylase genes pushed the wide ones, and the
// genes on them, up to 90 px off their bp for curves 4 px wide.
//
// Piecewise linear, so a curve's bezier, which lies inside one gap, maps
// exactly by mapping its control points.

interface Knot {
  tx: number
  sx: number
}

// The most screen a boundary claims. The tube map spaces its columns to keep
// the lane changes shallow, which with many haplotypes is hundreds of px a
// gap; on the reference axis the curves steepen instead.
export const MAX_GAP_PX = 24
const MAX_GAP_SHARE = 0.5
// How far along the screen a gap counts against another's share, less the
// farther it is: from the first, where the gaps are many times what fits, to
// the second, about a pane, where two thirds of what they ask for fits. Shorter
// puts a gene nearer its bp and leaves a run of variants narrower. It stops at
// a pane because a run of variants pushes what is beside it by an amount that
// grows with this: with no limit, zooming in slid the amylase genes off screen
const NEAR_PX = 200
const FAR_PX = 1200
const FAR_AT = 2 / 3

const isReal = (c: TubeMapColumn) => c.bp1 > c.bp0

export function referenceKnots(
  columns: readonly TubeMapColumn[],
  bpToScreen: (bp: number) => number,
): Knot[] {
  const real = columns.filter(isReal)
  if (real.length === 0) {
    const first = columns[0]
    return first ? [{ tx: first.x0, sx: bpToScreen(first.bp0) }] : []
  }
  const tx: number[] = []
  const target: number[] = []
  // gap[k]: the least screen between knot k-1 and knot k
  const gap: number[] = []
  real.forEach((c, i) => {
    tx.push(c.x0, c.x1)
    target.push(bpToScreen(c.bp0), bpToScreen(c.bp1))
    gap.push(i === 0 ? 0 : Math.min(c.x0 - real[i - 1]!.x1, MAX_GAP_PX), 0)
  })
  const claimed = claimsNear(target, gap)
  return spreadApart(target, claimed).map((sx, k) => ({ tx: tx[k]!, sx }))
}

// Each gap, cut down where the gaps near it ask for more than their share of
// the screen near it
function claimsNear(target: readonly number[], gap: readonly number[]) {
  const first = target[0]!
  const last = target.at(-1)!
  const wanted = gap.reduce((a, b) => a + b, 0)
  const got =
    wanted > 0 ? Math.min(1, (MAX_GAP_SHARE * (last - first)) / wanted) : 1
  const near = NEAR_PX + (FAR_PX - NEAR_PX) * Math.min(1, got / FAR_AT) ** 3
  const at = gap.map((_, k) =>
    k === 0 ? target[0]! : (target[k - 1]! + target[k]!) / 2,
  )
  // running sums of the gaps, and of each times its place, so a sum over a
  // window weighted by distance is a difference of two
  const sum = [0]
  const moment = [0]
  gap.forEach((g, k) => {
    sum.push(sum[k]! + g)
    moment.push(moment[k]! + g * at[k]!)
  })
  return gap.map((g, k) => {
    if (g === 0) {
      return 0
    }
    const x = at[k]!
    const lo = partitionPoint(k, i => at[i]! < x - near)
    const hi = partitionPoint(at.length, i => at[i]! <= x + near)
    const left = x * (sum[k]! - sum[lo]!) - (moment[k]! - moment[lo]!)
    const right = moment[hi]! - moment[k]! - x * (sum[hi]! - sum[k]!)
    const demand = sum[hi]! - sum[lo]! - (left + right) / near
    const room = roomTo(x - first, near) + roomTo(last - x, near)
    return g * Math.min(1, (MAX_GAP_SHARE * room) / demand)
  })
}

// The screen on one side of a point as far as `reach`, weighted as the gaps
// near it are
function roomTo(reach: number, near: number) {
  const r = Math.min(reach, near)
  return r - (r * r) / (2 * near)
}

// Beyond the first and last knot the drawing continues at one screen px per
// tube px, which is where the track stubs past the end nodes go.
export function warpX(knots: readonly Knot[], tx: number) {
  const n = knots.length
  if (n === 0) {
    return tx
  }
  const first = knots[0]!
  const last = knots[n - 1]!
  if (tx <= first.tx) {
    return first.sx + (tx - first.tx)
  }
  if (tx >= last.tx) {
    return last.sx + (tx - last.tx)
  }
  const hi = 1 + partitionPoint(n - 2, i => knots[i + 1]!.tx <= tx)
  const a = knots[hi - 1]!
  const b = knots[hi]!
  const span = b.tx - a.tx
  return span > 0 ? a.sx + ((tx - a.tx) / span) * (b.sx - a.sx) : a.sx
}
