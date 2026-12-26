import { pushTo } from '../util/groups'
import { contrastRatio, mixAbgr, packAbgr } from './colorBits'

import type { Arrowhead } from './types'

export const LINK_HEADS_KEY = 'link direction'
export const LINK_HEADS_AGAINST_KEY = 'link goes back or turns strand'
export const LANE_HEADS_KEY = 'the way the walk runs'
export const LANE_HEADS_AGAINST_KEY = 'walk runs backwards along the node'

export const LANE_HEAD_MIN_PX = 6
export const LANE_HEAD_SPACING_PX = 40
export const LANE_HEAD_TURNS = 6
export const LANE_HEAD_LENGTH = 1.4
export const LANE_HEAD_HALO_PX = 1.5

// How far the back of the head is cut in toward the tip, as a fraction of its
// length. The notch leaves the edge showing through the back of the head, so
// the head reads as the end of the edge rather than a triangle laid over it.
export const ARROW_NOTCH = 0.25
export const HEAD_CONTRAST = 3

const BLACK = packAbgr(0, 0, 0, 255)
const WHITE = packAbgr(255, 255, 255, 255)
const MIX_STEPS = 32
const inks = new Map<number, number>()

// Inside its lane a head is black or white, whichever contrasts more; wider,
// it is the lane's colour darkened the least that keeps HEAD_CONTRAST with white
export function laneHeadInk(ink: number, inside: boolean) {
  const key = ink * 2 + (inside ? 1 : 0)
  let head = inks.get(key)
  if (head === undefined) {
    head = inside
      ? contrastRatio(BLACK, ink) > contrastRatio(WHITE, ink)
        ? BLACK
        : WHITE
      : (Array.from({ length: MIX_STEPS + 1 }, (_, i) =>
          mixAbgr(ink, BLACK, i / MIX_STEPS),
        ).find(mixed => contrastRatio(mixed, WHITE) >= HEAD_CONTRAST) ?? BLACK)
    inks.set(key, head)
  }
  return head
}

interface Spot {
  x: number
  y: number
}

const NO_SPOTS: readonly Spot[] = []

function grid(size: number) {
  const columns = new Map<number, Map<number, Spot[]>>()
  return {
    clear(at: Spot, reach: number) {
      const cx = Math.floor(at.x / size)
      const cy = Math.floor(at.y / size)
      let clear = true
      for (let i = cx - 1; i <= cx + 1 && clear; i++) {
        const column = columns.get(i)
        for (let j = cy - 1; j <= cy + 1 && clear; j++) {
          clear = (column?.get(j) ?? NO_SPOTS).every(
            p => Math.hypot(p.x - at.x, p.y - at.y) >= reach,
          )
        }
      }
      return clear
    },
    add(at: Spot) {
      const cx = Math.floor(at.x / size)
      const cy = Math.floor(at.y / size)
      let column = columns.get(cx)
      if (!column) {
        column = new Map()
        columns.set(cx, column)
      }
      pushTo(column, cy, at)
    },
  }
}

export interface LaneHeadStroke {
  // layout units
  points: readonly Spot[]
  // where the walk's line runs before the stroke and on past it, in the
  // order it runs: a head points along the line over its own length, ending
  // where the line ends if it ends sooner, except that on a stroke at least as
  // long as it is wide a head the line would turn against the stroke points
  // along the stroke
  behind?: readonly Spot[]
  ahead?: readonly Spot[]
  halfWidth: number
  color: number
  walk: number
  thread: number
  threads: number
  node: string
  // the walk runs against the order of `points`
  back: boolean
  // the walk reads the node against the way the reference reads it, which the
  // key names; a stranded layout can draw the node against its reference too
  against: boolean
  // a stroke a spacing long whose heads all fall by other strokes' keeps
  // its middle one
  keepOne?: boolean
}

interface Leg {
  a: Spot
  b: Spot
  from: number
  run: number
}

export const laneHeadWidth = (halfWidth: number) =>
  Math.max(2 * halfWidth, LANE_HEAD_MIN_PX)

export function laneHeadPlacer(scale: number, yToX: number) {
  const lanes = new Map<number, ReturnType<typeof grid>>()
  const threadGrids = new Map<number, Map<number, ReturnType<typeof grid>>>()
  const laneGrid = (walk: number) => {
    let held = lanes.get(walk)
    if (!held) {
      held = grid(LANE_HEAD_SPACING_PX)
      lanes.set(walk, held)
    }
    return held
  }
  const threadGrid = (walk: number, thread: number) => {
    let byThread = threadGrids.get(walk)
    if (!byThread) {
      byThread = new Map()
      threadGrids.set(walk, byThread)
    }
    let held = byThread.get(thread)
    if (!held) {
      held = grid(LANE_HEAD_SPACING_PX * LANE_HEAD_TURNS)
      byThread.set(thread, held)
    }
    return held
  }
  return (stroke: LaneHeadStroke) => {
    const {
      points,
      halfWidth,
      color,
      walk,
      thread,
      threads,
      node,
      back,
      against,
    } = stroke
    const turn =
      LANE_HEAD_SPACING_PX * Math.min(Math.max(1, threads), LANE_HEAD_TURNS)
    const width = laneHeadWidth(halfWidth)
    const length = width * LANE_HEAD_LENGTH
    const behind = stroke.behind ?? []
    const ahead = stroke.ahead ?? []
    const n = points.length
    const own = (i: number) => points[back ? n - 1 - i : i]!
    // the walk's line in the way it runs, in px
    const line = Array.from(
      { length: behind.length + n + ahead.length },
      (_, i) => {
        const p =
          i < behind.length
            ? behind[i]!
            : i < behind.length + n
              ? own(i - behind.length)
              : ahead[i - behind.length - n]!
        return { x: p.x * scale, y: p.y * scale * yToX }
      },
    )
    const arcs = [0]
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!
      const b = line[i]!
      arcs.push(arcs[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y))
    }
    // measured from the stroke's start
    const start = arcs[behind.length]!
    const legs: Leg[] = arcs.slice(1).map((arc, i) => ({
      a: line[i]!,
      b: line[i + 1]!,
      from: arcs[i]! - start,
      run: arc - arcs[i]!,
    }))
    const lineStart = -start
    const lineEnd = arcs.at(-1)! - start
    const total = arcs[behind.length + n - 1]! - start
    const ran = legs.filter(leg => leg.run > 0)
    const pointAt = (along: number) => {
      let lo = 0
      let hi = ran.length - 1
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if (ran[mid]!.from <= along) {
          lo = mid
        } else {
          hi = mid - 1
        }
      }
      const leg = ran[lo]
      const f = leg ? Math.min(1, Math.max(0, (along - leg.from) / leg.run)) : 0
      return (
        leg && {
          x: leg.a.x + (leg.b.x - leg.a.x) * f,
          y: leg.a.y + (leg.b.y - leg.a.y) * f,
        }
      )
    }
    const count =
      total > 0 ? Math.max(1, Math.floor(total / LANE_HEAD_SPACING_PX)) : 0
    const inside = 2 * halfWidth >= LANE_HEAD_MIN_PX
    const ink = laneHeadInk(color, inside)
    const ownThread = threadGrid(walk, thread)
    const ownLane = laneGrid(walk)
    const heads: Arrowhead[] = []
    const heading = (along: number, first: number, last: number) => {
      const upTo = Math.min(along + length, last)
      const from = pointAt(Math.max(upTo - length, first))
      const tip = pointAt(upTo)
      const run = from && tip && Math.hypot(tip.x - from.x, tip.y - from.y)
      return run
        ? { x: (tip.x - from.x) / run, y: (tip.y - from.y) / run }
        : undefined
    }
    const headingAt = (along: number) => {
      const byLine = heading(along, lineStart, lineEnd)
      const byNode =
        total >= 2 * halfWidth ? heading(along, 0, total) : undefined
      return byNode &&
        (!byLine || byLine.x * byNode.x + byLine.y * byNode.y < 0)
        ? byNode
        : byLine
    }
    const place = (along: number, cleared: boolean) => {
      const base = pointAt(along)
      const way = headingAt(along)
      if (
        base &&
        way &&
        (cleared ||
          (ownThread.clear(base, turn) &&
            ownLane.clear(base, LANE_HEAD_SPACING_PX)))
      ) {
        ownThread.add(base)
        ownLane.add(base)
        heads.push({
          x: (base.x + (way.x * length) / 2) / scale,
          y: (base.y + (way.y * length) / 2) / (scale * yToX),
          angle: Math.atan2(way.y, way.x),
          length,
          halfWidth: width / 2,
          color: ink,
          walk,
          pass: thread,
          node,
          against,
          ...(inside ? {} : { halo: true }),
        })
      }
    }
    for (let k = 0; k < count; k++) {
      place(((k + 0.5) * total) / count, false)
    }
    if (stroke.keepOne && heads.length === 0 && total >= LANE_HEAD_SPACING_PX) {
      place(total / 2, true)
    }
    return heads
  }
}
