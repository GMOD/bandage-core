import { labelBox, labelHalfWidth, openSkipText } from './graphLabels'
import { openSkips } from './layout/openSkips'
import { tipArms, tipSize, tipStroke } from './renderer/looseEnds'
import { curvePointAt } from './util/geometry'
import { maxOf, minOf } from './util/minMax'

import type { GraphLabel } from './graphLabels'
import type { Box } from './overlayLabels'
import type { RenderBatch } from './renderer/types'
import type { Graph, NodeSegment } from './types'

interface Point {
  x: number
  y: number
}

// A skip's line on the pane, left to right, in px, and the heights of its two
// feet where it has them
interface SkipLine {
  key: string
  node: string
  points: Point[]
  feet: readonly [number | undefined, number | undefined]
  halfWidth: number
  color: number
  bp: number | undefined
}

/**
 * The open arrow tip where a skip's line runs out of the pane, in px: its two
 * arms and its apex, stroked `width` px wide
 */
export interface EdgeTip {
  key: string
  node: string
  halfWidth: number
  points: readonly [Point, Point, Point]
  width: number
  color: number
}

type DrawnLines = Pick<
  RenderBatch,
  'edgeCurves' | 'edgeCurveRuns' | 'nodeStrokes' | 'nodeStrokeRuns' | 'raised'
>

interface Pane {
  width: number
  height: number
  scaleX: number
  scaleY: number
  translateX: number
  translateY: number
}

// the points a skip's line is followed by, at the least
const LEAST_POINTS = 32
// how far in from the pane's edge a tip's apex is, so its stroke shows whole
const TIP_INSET_PX = 1.5
// the line shows this far either side of a length standing on it
const LEAD_PX = 14
// over how many px of pan a length leaves a line grown too short for it
const LIFT_PX = 24
// how far a length stands off a line too short for it, and off the pane's edge
const OFF_PX = 11
const EDGE_PX = 4

/**
 * Each skip drawn as a line of its own and no walk's lane, by its link: the
 * points it runs through in layout units, and its stroke
 */
export function skipCourses(
  batch: Pick<RenderBatch, 'edgeCurves' | 'edgeCurveRuns'>,
) {
  return [...batch.edgeCurveRuns].flatMap(([edge, run]) => {
    const strokes = batch.edgeCurves
      .slice(run.start, run.start + run.count)
      .filter(s => s.skip && s.walk === undefined && s.faded !== true)
    const curves = strokes.flatMap(s => s.curves)
    const [stroke, first] = [strokes[0], curves[0]]
    const steps = Math.ceil(LEAST_POINTS / curves.length)
    return stroke && first
      ? [
          {
            edge,
            stroke,
            points: [
              { x: first.x0, y: first.y0 },
              ...curves.flatMap(c =>
                Array.from({ length: steps }, (_, k) =>
                  curvePointAt(c, (k + 1) / steps),
                ),
              ),
            ],
          },
        ]
      : []
  })
}

const ordered = (line: Point[]) =>
  line[0]!.x <= line.at(-1)!.x ? line : line.toReversed()

// The lines of the skips drawn, those that pass a side of the pane
function skipLines(
  graph: Pick<Graph, 'nodes' | 'edges'>,
  batch: DrawnLines,
  nodePositions: Readonly<Record<string, NodeSegment[]>>,
  skippedBp: ReadonlyMap<number, number>,
  pane: Pane,
) {
  const screen = (p: Point) => ({
    x: p.x * pane.scaleX + pane.translateX,
    y: p.y * pane.scaleY + pane.translateY,
  })
  const passes = (line: readonly Point[]) => {
    const xs = line.map(p => p.x)
    const [from, to] = [minOf(xs), maxOf(xs)]
    return (from < 0 && to > 0) || (from < pane.width && to > pane.width)
  }
  const lines: SkipLine[] = []
  for (const { edge, stroke, points: course } of skipCourses(batch)) {
    const points = ordered(course.map(screen))
    if (passes(points)) {
      lines.push({
        key: `skip:${edge}`,
        node: graph.edges[edge]?.from ?? '',
        points,
        feet: [points[0]!.y, points.at(-1)!.y],
        halfWidth: stroke.thickness,
        color: stroke.color,
        bp: skippedBp.get(edge),
      })
    }
  }
  for (const { node, bp } of openSkips(graph)) {
    const run = batch.nodeStrokeRuns.get(node)
    const stroke = run && batch.nodeStrokes[run.start]
    const line = (batch.raised?.[node] ?? nodePositions[node] ?? []).map(screen)
    if (stroke && line.length > 1 && passes(line)) {
      lines.push({
        key: `open-skip:${node}`,
        node,
        points: ordered(line),
        feet: [undefined, undefined],
        halfWidth: stroke.thickness,
        color: stroke.color,
        bp,
      })
    }
  }
  return lines
}

const between = (a: Point, b: Point, x: number) => ({
  x,
  y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x || 1),
})

// The longest stretch of a line between two heights of x, with the points it is
// cut at, and which of its two ends are such a cut
function stretchBetween(line: readonly Point[], from: number, to: number) {
  let best: { points: Point[]; cut: [boolean, boolean] } | undefined
  let open: { points: Point[]; cut: [boolean, boolean] } | undefined
  const span = (points: readonly Point[]) => points.at(-1)!.x - points[0]!.x
  const close = () => {
    if (open && (!best || span(open.points) > span(best.points))) {
      best = open
    }
    open = undefined
  }
  const inside = ({ x }: Point) => x >= from && x <= to
  line.forEach((p, i) => {
    const before = line[i - 1]
    if (before) {
      const cuts = [from, to]
        .filter(x => (before.x - x) * (p.x - x) < 0)
        .map(x => between(before, p, x))
        .toSorted((a, b) => Math.abs(a.x - before.x) - Math.abs(b.x - before.x))
      for (const at of cuts) {
        if (open) {
          open.points.push(at)
          open.cut[1] = true
          close()
        } else {
          open = { points: [at], cut: [true, false] }
        }
      }
    }
    if (inside(p)) {
      open ??= { points: [], cut: [false, false] }
      open.points.push(p)
    }
  })
  close()
  return best
}

/**
 * What a pane says of the skips whose lines run out of it: a tip where each
 * leaves, and all it skips, over the part in view. A foot out of view counts once
 * the line leaves clear of the reference, `bandPx` thick
 *
 * Every place is a continuous function of the pan, so nothing jumps between
 * two frames of one: the length stands at the middle of what is in view, on the
 * line, and off it as that grows shorter than the words
 */
export function skipsPastPane(
  graph: Pick<Graph, 'nodes' | 'edges'>,
  batch: DrawnLines,
  nodePositions: Readonly<Record<string, NodeSegment[]>>,
  skippedBp: ReadonlyMap<number, number>,
  pane: Pane,
  { bandPx, lengths }: { bandPx: number; lengths: boolean },
) {
  const tips: EdgeTip[] = []
  const labels: { label: GraphLabel; bp: number; box: Box }[] = []
  const leaving = new Set<string>()
  for (const line of skipLines(graph, batch, nodePositions, skippedBp, pane)) {
    const seen = stretchBetween(
      line.points,
      TIP_INSET_PX,
      pane.width - TIP_INSET_PX,
    )
    if (!seen || seen.points.length < 2) {
      continue
    }
    const { points, cut } = seen
    const size = tipSize(line.halfWidth)
    const clear = bandPx / 2 + size.side
    // less of a line than its tip and the reference take is no arrow
    const long = points.reduce(
      (sum, p, i) =>
        i > 0
          ? sum + Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y)
          : 0,
      0,
    )
    if (long < 2 * (clear + size.back)) {
      continue
    }
    const leaves = cut.map((at, side) => {
      const foot = line.feet[side]
      const { y } = points.at(side === 0 ? 0 : -1)!
      return at && (foot === undefined || Math.abs(y - foot) > clear)
    })
    if (!leaves[0] && !leaves[1]) {
      continue
    }
    leaving.add(line.key)
    leaves.forEach((out, side) => {
      const run = side === 0 ? points : points.toReversed()
      const apex = run[0]!
      const inward = run.find(p => Math.hypot(p.x - apex.x, p.y - apex.y) > 1)
      const arms =
        out && inward ? tipArms(inward, apex, line.halfWidth, 1) : undefined
      if (arms && apex.y >= 0 && apex.y <= pane.height) {
        tips.push({
          key: `${line.key} ${side === 0 ? 'left' : 'right'}`,
          node: line.node,
          halfWidth: line.halfWidth,
          points: arms,
          width: tipStroke(line.halfWidth),
          color: line.color,
        })
      }
    })
    if (lengths && line.bp !== undefined && line.bp > 0) {
      const text = openSkipText(line.bp)
      const halfW = labelHalfWidth(text)
      const [from, to] = [points[0]!.x, points.at(-1)!.x]
      const middle = (from + to) / 2
      const i = Math.max(
        1,
        points.findIndex(p => p.x >= middle),
      )
      const { y } = between(points[i - 1]!, points[i]!, middle)
      const short = Math.min(
        1,
        Math.max(0, (2 * (halfW + LEAD_PX) - (to - from)) / LIFT_PX),
      )
      const foot = line.feet[0] ?? line.feet[1]
      const away = foot !== undefined && y > foot ? 1 : -1
      const at = {
        x: Math.min(
          Math.max(middle, halfW + EDGE_PX),
          pane.width - halfW - EDGE_PX,
        ),
        y: y + away * (OFF_PX + line.halfWidth) * short,
      }
      const box = labelBox(halfW, at.x, at.y)
      if (box.y0 < 0 || box.y1 > pane.height) {
        continue
      }
      labels.push({
        label: { key: line.key, node: line.node, text, ...at },
        bp: line.bp,
        box,
      })
    }
  }
  labels.sort((a, b) => b.bp - a.bp || (a.label.key < b.label.key ? -1 : 1))
  return { tips, labels, leaving }
}
