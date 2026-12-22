import { SMALL_SITE_PX } from '../levelOfDetail'
import { BoxGrid, cellSizeFrom } from '../util/SpatialIndex'
import { segmentMeetsBox } from '../util/hitDetection'

import type { Box } from '../overlayLabels'

// Plain links paint under the nodes. One whose ends the layout lays
// SMALL_SITE_PX or more apart, with node lines along half the line between
// them or more, and whose line the nodes' ink leaves under LEAST_SHOWN_PX or
// under half its length clear, is hidden by them unless painted over them,
// as a skip is. A lifted walk's link is its lane, so it is painted over them
// wherever the unfaded nodes of other lanes leave it that little clear, along
// them or across.
export const ALONG_NODE_PX = 1
export const LEAST_SHOWN_PX = 2
const END_INSET_PX = 0.75
const SAMPLE_STEP_PX = 0.5
const MOST_SAMPLES = 64
const CELL_PX = 8
const MOST_CELLS_ACROSS = 512
const CELL_SPAN = 2 ** 26
const CELL_OFFSET = 2 ** 25

interface Point {
  x: number
  y: number
}

export interface NodeLine {
  points: Point[]
  halfWidth: number
  faded?: boolean
  walk?: number
}

export interface LinkEnds {
  id: number
  a: Point
  b: Point
  walk?: number
}

interface Segment {
  a: Point
  b: Point
  halfWidth: number
  faded: boolean
  walk: number | undefined
}

function squaredDistanceToSegment(p: Point, { a, b }: Segment) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const u =
    len2 > 0
      ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
      : 0
  const x = a.x + u * dx - p.x
  const y = a.y + u * dy - p.y
  return x * x + y * y
}

const longEnough = ({ a, b }: LinkEnds) =>
  Math.hypot(b.x - a.x, b.y - a.y) >= SMALL_SITE_PX

const within = ({ x, y }: Point, box: Box) =>
  x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1

/**
 * Whether a node line, its ink reaching `reachX` and `reachY` off it, lies
 * beside one of the links linksAlongNodes judges that runs on out of `view`,
 * all in screen px
 */
export function linksLeaving(links: readonly LinkEnds[], view: Box) {
  const leaving = links
    .filter(
      link =>
        longEnough(link) && !(within(link.a, view) && within(link.b, view)),
    )
    .map(({ a, b }) => ({
      a,
      b,
      minX: Math.min(a.x, b.x),
      minY: Math.min(a.y, b.y),
      maxX: Math.max(a.x, b.x),
      maxY: Math.max(a.y, b.y),
    }))
  if (leaving.length === 0) {
    return () => false
  }
  const grid = new BoxGrid<(typeof leaving)[number]>(
    cellSizeFrom(
      leaving,
      leaving.reduce((sum, l) => sum + l.maxX - l.minX, 0),
      leaving.reduce((sum, l) => sum + l.maxY - l.minY, 0),
    ),
  )
  for (const link of leaving) {
    grid.add(link.minX, link.minY, link.maxX, link.maxY, link)
  }
  return (line: readonly Point[], reachX: number, reachY: number) => {
    const growX = Math.max(ALONG_NODE_PX, reachX)
    const growY = Math.max(ALONG_NODE_PX, reachY)
    return line.some((b, i) => {
      const a = line[Math.max(0, i - 1)]!
      const box = {
        x0: Math.min(a.x, b.x) - growX,
        x1: Math.max(a.x, b.x) + growX,
        y0: Math.min(a.y, b.y) - growY,
        y1: Math.max(a.y, b.y) + growY,
      }
      return grid.some(
        (box.x0 + box.x1) / 2,
        (box.y0 + box.y1) / 2,
        (box.x1 - box.x0) / 2,
        (box.y1 - box.y0) / 2,
        link => segmentMeetsBox(link.a, link.b, box),
      )
    })
  }
}

// The box round the links long enough to be judged, outside which no node line
// can hide one
function boxRound(links: readonly LinkEnds[]) {
  const box = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  }
  for (const { a, b } of links) {
    box.minX = Math.min(box.minX, a.x, b.x)
    box.minY = Math.min(box.minY, a.y, b.y)
    box.maxX = Math.max(box.maxX, a.x, b.x)
    box.maxY = Math.max(box.maxY, a.y, b.y)
  }
  return box
}

// node lines and link ends, in screen px. A link is judged by its whole
// length, so a build for a window gives every node line beside one that runs
// on out of the window, drawn there or not, and a pan never takes a link from
// over the nodes to under them. A grid of segments is kept at most
// MOST_CELLS_ACROSS cells across the lines, and a long link is sampled at
// MOST_SAMPLES points, so a drawing zoomed far in costs about what it costs at
// the fit
export function linksAlongNodes(lines: NodeLine[], links: LinkEnds[]) {
  const along = new Set<number>()
  const judged = links.filter(longEnough)
  if (judged.length === 0) {
    return along
  }
  const box = boxRound(judged)
  const span = {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  }
  let widest = ALONG_NODE_PX
  for (const line of lines) {
    widest = Math.max(widest, line.halfWidth)
    for (const p of line.points) {
      span.minX = Math.min(span.minX, p.x)
      span.minY = Math.min(span.minY, p.y)
      span.maxX = Math.max(span.maxX, p.x)
      span.maxY = Math.max(span.maxY, p.y)
    }
  }
  const across = Math.max(span.maxX - span.minX, span.maxY - span.minY, 0)
  const cellPx = Math.max(CELL_PX, 4 * widest, across / MOST_CELLS_ACROSS)
  const stepPx = cellPx / 4
  const reachPx = widest + stepPx / 2
  const cellAt = (x: number, y: number) =>
    (Math.floor(x / cellPx) + CELL_OFFSET) * CELL_SPAN +
    Math.floor(y / cellPx) +
    CELL_OFFSET
  const cells = new Map<number, Segment[]>()
  const hold = (cell: number, segment: Segment) => {
    const held = cells.get(cell)
    if (!held) {
      cells.set(cell, [segment])
    } else if (held.at(-1) !== segment) {
      held.push(segment)
    }
  }
  for (const { points, halfWidth, faded = false, walk } of lines) {
    for (let i = points.length > 1 ? 1 : 0; i < points.length; i++) {
      const a = points[Math.max(0, i - 1)]!
      const b = points[i]!
      if (
        Math.max(a.x, b.x) >= box.minX - reachPx &&
        Math.min(a.x, b.x) <= box.maxX + reachPx &&
        Math.max(a.y, b.y) >= box.minY - reachPx &&
        Math.min(a.y, b.y) <= box.maxY + reachPx
      ) {
        const segment = { a, b, halfWidth, faded, walk }
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / stepPx)
        for (let k = 0; k <= steps; k++) {
          const x = a.x + ((b.x - a.x) * k) / Math.max(1, steps)
          const y = a.y + ((b.y - a.y) * k) / Math.max(1, steps)
          hold(cellAt(x - reachPx, y - reachPx), segment)
          hold(cellAt(x + reachPx, y - reachPx), segment)
          hold(cellAt(x - reachPx, y + reachPx), segment)
          hold(cellAt(x + reachPx, y + reachPx), segment)
        }
      }
    }
  }
  for (const { id, a, b, walk } of judged) {
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const inner = length - 2 * END_INSET_PX
    const samples = Math.min(
      MOST_SAMPLES,
      Math.floor(inner / SAMPLE_STEP_PX) + 1,
    )
    const spacing =
      samples < MOST_SAMPLES ? SAMPLE_STEP_PX : inner / (MOST_SAMPLES - 1)
    let on = 0
    let clear = 0
    let clearOfOtherLanes = 0
    for (let k = 0; k < samples; k++) {
      const u = (END_INSET_PX + k * spacing) / length
      const p = { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u }
      let onNode = false
      let covered = false
      let coveredByOtherLane = false
      const near = cells.get(cellAt(p.x, p.y)) ?? []
      for (let i = 0; i < near.length && !(onNode && coveredByOtherLane); i++) {
        const s = near[i]!
        const d2 = squaredDistanceToSegment(p, s)
        const under = d2 <= s.halfWidth * s.halfWidth
        onNode ||= d2 <= ALONG_NODE_PX * ALONG_NODE_PX
        covered ||= under
        coveredByOtherLane ||= under && !s.faded && s.walk !== walk
      }
      on += onNode ? 1 : 0
      clear += covered ? 0 : 1
      clearOfOtherLanes += coveredByOtherLane ? 0 : 1
    }
    const leastShown = Math.max(LEAST_SHOWN_PX, length / 2)
    if (
      (2 * on >= samples && clear * spacing < leastShown) ||
      (walk !== undefined && clearOfOtherLanes * spacing < leastShown)
    ) {
      along.add(id)
    }
  }
  return along
}
