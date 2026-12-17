import { packAbgr } from './colorBits'

import type { NodeSegment } from '../types'
import type { NodeStroke } from './types'

// A seam's mark: the break an axis takes where it leaves a stretch out, two
// slashes across the lane with the lane cut between them, at the end of the
// node the walk's record stops on. It says the haplotype's contig goes on
// there across sequence the graph has no step for (walkSeams.ts).

export const SEAM_KEY = 'left out of graph'

export const SEAM_INK = packAbgr(24, 24, 28, 255)
const PAPER = packAbgr(255, 255, 255, 255)

// css px: how far the slashes reach past the lane's side, how far each lies
// from the seam along the lane, their half-width, and how far they lean
// along the lane for each px across it
export const SEAM_REACH_PX = 3
export const SEAM_APART_PX = 2.5
export const SEAM_SLASH_HALF_PX = 0.6
export const SEAM_LEAN = 0.5

// ends of two nodes no further apart on screen are one place, marked once
export const SEAM_ADJACENT_PX = 12

interface Point {
  x: number
  y: number
}

export interface SeamTip {
  walk: number
  // the node's end the seam is at, in layout units
  tip: Point
  bp: number
}

const apart = (a: Point, b: Point, yToX: number) =>
  Math.hypot(a.x - b.x, (a.y - b.y) * yToX)

/**
 * The ends two nodes' lines face each other by, `from` the one a seam leaves
 * and `to` the one it comes back in: the nearest pair of their ends, and
 * whether those are one place on screen at `scale` css px a layout unit
 */
export function seamEnds(
  from: readonly NodeSegment[],
  to: readonly NodeSegment[],
  yToX: number,
  scale: number,
) {
  const pairs = [from[0], from.at(-1)].flatMap(a =>
    [to[0], to.at(-1)].flatMap(b => (a && b ? [{ from: a, to: b }] : [])),
  )
  const gap = (pair: { from: Point; to: Point }) =>
    apart(pair.from, pair.to, yToX)
  const nearest = pairs.reduce<(typeof pairs)[number] | undefined>(
    (near, pair) => (!near || gap(pair) < gap(near) ? pair : near),
    undefined,
  )
  return (
    nearest && {
      ...nearest,
      adjacent: gap(nearest) * scale <= SEAM_ADJACENT_PX,
    }
  )
}

/**
 * A seam's mark on the lane stroke of `lanes` that comes nearest `tip`, at
 * that stroke's end: the lane cut in the paper's colour and a slash either
 * side of the cut, each reaching SEAM_REACH_PX past the lane
 */
export function seamStrokes(
  lanes: readonly NodeStroke[],
  { tip, bp, walk }: SeamTip,
  worldPerScreenPx: number,
  yToX: number,
): NodeStroke[] {
  const ended = lanes.flatMap(lane => {
    const first = lane.points[0]
    const last = lane.points.at(-1)
    return first && last && lane.points.length > 1
      ? [
          { lane, atStart: true, gap: apart(first, tip, yToX) },
          { lane, atStart: false, gap: apart(last, tip, yToX) },
        ]
      : []
  })
  const near = ended.reduce<(typeof ended)[number] | undefined>(
    (best, end) => (!best || end.gap < best.gap ? end : best),
    undefined,
  )
  if (!near) {
    return []
  }
  const points = near.atStart ? near.lane.points.toReversed() : near.lane.points
  const end = points.at(-1)!
  const inward = points.findLast(p => p.x !== end.x || p.y !== end.y)
  if (!inward) {
    return []
  }
  // on screen, at one css px a unit
  const ux = (end.x - inward.x) / worldPerScreenPx
  const uy = ((end.y - inward.y) * yToX) / worldPerScreenPx
  const norm = Math.hypot(ux, uy) || 1
  const along = { x: ux / norm, y: uy / norm }
  const across = { x: -along.y, y: along.x }
  const half = near.lane.thickness
  const at = (alongPx: number, acrossPx: number): Point => ({
    x: end.x + (along.x * alongPx + across.x * acrossPx) * worldPerScreenPx,
    y:
      end.y +
      ((along.y * alongPx + across.y * acrossPx) * worldPerScreenPx) / yToX,
  })
  const slash = (offset: number, reach: number) => [
    at(offset - reach * SEAM_LEAN, -reach),
    at(offset + reach * SEAM_LEAN, reach),
  ]
  const mark = (
    line: Point[],
    thickness: number,
    color: number,
  ): NodeStroke => ({
    points: line,
    mark: 'seam',
    thickness,
    color,
    walk,
    seam: bp,
  })
  return [
    mark(slash(0, half), SEAM_APART_PX - SEAM_SLASH_HALF_PX, PAPER),
    mark(
      slash(-SEAM_APART_PX, half + SEAM_REACH_PX),
      SEAM_SLASH_HALF_PX,
      SEAM_INK,
    ),
    mark(
      slash(SEAM_APART_PX, half + SEAM_REACH_PX),
      SEAM_SLASH_HALF_PX,
      SEAM_INK,
    ),
  ]
}
