import {
  countedText,
  labelBox,
  openSkipText,
  pastPaneHalfWidth,
} from './graphLabels'
import { openSkips } from './layout/openSkips'
import { FADED_ALPHA, fadeAbgr } from './renderer/colorBits'
import { tipArms, tipSize, tipStroke } from './renderer/looseEnds'
import { curvePointAt } from './util/geometry'
import { groupBy } from './util/groups'
import { maxOf, minOf } from './util/minMax'

import type { GraphLabel, LabelledHaplotypes } from './graphLabels'
import type { Box } from './overlayLabels'
import type { RenderBatch } from './renderer/types'
import type { Graph, NodeSegment } from './types'

interface Point {
  x: number
  y: number
}

// One stroke of a skip on the pane, left to right, in px
interface SkipLane {
  points: Point[]
  halfWidth: number
  color: number
}

// A skip on the pane: its lanes, the line down the middle of them and half their
// width together, and the heights of its two feet where it has them
interface SkipLine extends Omit<SkipLane, 'color'> {
  key: string
  node: string
  lanes: readonly SkipLane[]
  feet: readonly [number | undefined, number | undefined]
  bp: number | undefined
  // how many haplotypes take it, where the labels say so
  haplotypes: number | undefined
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
> &
  Partial<Pick<RenderBatch, 'fadedAlpha'>>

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
 * Each line a skip is drawn as, by its link: the points it runs through in
 * layout units, and its stroke. A skip lifted walks take is a line for each of
 * their lanes, in the order they lie, and one that none takes a line of its own
 */
export function skipCourses(
  batch: Pick<RenderBatch, 'edgeCurves' | 'edgeCurveRuns'>,
) {
  return [...batch.edgeCurveRuns].flatMap(([edge, run]) => {
    const strokes = batch.edgeCurves
      .slice(run.start, run.start + run.count)
      .filter(s => s.skip)
    const lanes = groupBy(
      strokes.filter(s => s.walk !== undefined),
      s => `${s.walk} ${s.pass}`,
    )
    return (lanes.size > 0 ? [...lanes.values()] : [strokes]).flatMap(lane => {
      const curves = lane.flatMap(s => s.curves)
      const [stroke, first] = [lane[0], curves[0]]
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
  })
}

const ordered = (line: Point[]) =>
  line[0]!.x <= line.at(-1)!.x ? line : line.toReversed()

// The line midway between the outer two lanes of a skip, which run side by side
function middleOf(lanes: readonly SkipLane[]) {
  const [first, last] = [lanes[0]!, lanes.at(-1)!]
  const points =
    first.points.length === last.points.length
      ? first.points.map((p, i) => ({
          x: (p.x + last.points[i]!.x) / 2,
          y: (p.y + last.points[i]!.y) / 2,
        }))
      : first.points
  const at = points.length >> 1
  const [a, b] = [first.points[at]!, points[at]!]
  return {
    points,
    halfWidth:
      Math.hypot(a.x - b.x, a.y - b.y) +
      Math.max(first.halfWidth, last.halfWidth),
  }
}

// The lines of the skips drawn, those that pass a side of the pane
function skipLines(
  graph: Pick<Graph, 'nodes' | 'edges'>,
  batch: DrawnLines,
  nodePositions: Readonly<Record<string, NodeSegment[]>>,
  skippedBp: ReadonlyMap<number, number>,
  pane: Pane,
  taken: Partial<Pick<LabelledHaplotypes, 'nodes' | 'links'>>,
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
  const inkOf = ({ color, faded }: { color: number; faded?: true }) =>
    faded ? fadeAbgr(color, batch.fadedAlpha ?? FADED_ALPHA) : color
  const lines: SkipLine[] = []
  const add = (
    skip: Pick<SkipLine, 'key' | 'node' | 'bp' | 'haplotypes'>,
    lanes: readonly SkipLane[],
    footed: boolean,
  ) => {
    if (lanes.length > 0) {
      const middle = middleOf(lanes)
      if (passes(middle.points)) {
        lines.push({
          ...skip,
          ...middle,
          lanes,
          feet: footed
            ? [middle.points[0]!.y, middle.points.at(-1)!.y]
            : [undefined, undefined],
        })
      }
    }
  }
  for (const [edge, courses] of groupBy(skipCourses(batch), c => c.edge)) {
    add(
      {
        key: `skip:${edge}`,
        node: graph.edges[edge]?.from ?? '',
        bp: skippedBp.get(edge),
        haplotypes: taken.links?.get(edge),
      },
      courses.map(({ stroke, points }) => ({
        points: ordered(points.map(screen)),
        halfWidth: stroke.thickness,
        color: inkOf(stroke),
      })),
      true,
    )
  }
  for (const { node, bp } of openSkips(graph)) {
    const run = batch.nodeStrokeRuns.get(node) ?? { start: 0, count: 0 }
    const strokes = batch.nodeStrokes.slice(run.start, run.start + run.count)
    const lanes = strokes.filter(s => s.walk !== undefined)
    const own = batch.raised?.[node] ?? nodePositions[node] ?? []
    add(
      {
        key: `open-skip:${node}`,
        node,
        bp,
        haplotypes: taken.nodes?.get(node)?.size,
      },
      (lanes.length > 0 ? lanes : strokes.slice(0, 1)).flatMap(stroke => {
        const line = lanes.length > 0 ? stroke.points : own
        return line.length > 1
          ? [
              {
                points: ordered(line.map(screen)),
                halfWidth: stroke.thickness,
                color: inkOf(stroke),
              },
            ]
          : []
      }),
      false,
    )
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
  {
    bandPx,
    lengths,
    taken = {},
  }: {
    bandPx: number
    lengths: boolean
    // how many haplotypes take each skip, by its link or its node
    taken?: Partial<Pick<LabelledHaplotypes, 'nodes' | 'links'>>
  },
) {
  const tips: EdgeTip[] = []
  const labels: { label: GraphLabel; bp: number; box: Box }[] = []
  const leaving = new Set<string>()
  for (const line of skipLines(
    graph,
    batch,
    nodePositions,
    skippedBp,
    pane,
    taken,
  )) {
    const seen = stretchBetween(
      line.points,
      TIP_INSET_PX,
      pane.width - TIP_INSET_PX,
    )
    if (!seen || seen.points.length < 2) {
      continue
    }
    const { points, cut } = seen
    const size = tipSize(maxOf(line.lanes.map(lane => lane.halfWidth)))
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
    line.lanes.forEach((lane, k) => {
      const inView = stretchBetween(
        lane.points,
        TIP_INSET_PX,
        pane.width - TIP_INSET_PX,
      )
      leaves.forEach((out, side) => {
        const run = side === 0 ? inView?.points : inView?.points.toReversed()
        const apex = run?.[0]
        const inward =
          apex && run.find(p => Math.hypot(p.x - apex.x, p.y - apex.y) > 1)
        const arms =
          out && inward ? tipArms(inward, apex, lane.halfWidth, 1) : undefined
        if (arms && apex && apex.y >= 0 && apex.y <= pane.height) {
          tips.push({
            key: `${line.key} ${side === 0 ? 'left' : 'right'}${k > 0 ? ` ${k}` : ''}`,
            node: line.node,
            halfWidth: lane.halfWidth,
            points: arms,
            width: tipStroke(lane.halfWidth),
            color: lane.color,
          })
        }
      })
    })
    if (lengths && line.bp !== undefined && line.bp > 0) {
      const { haplotypes } = line
      const text = countedText(openSkipText(line.bp), haplotypes)
      const halfW = pastPaneHalfWidth(text)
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
        label: {
          key: line.key,
          node: line.node,
          text,
          ...(haplotypes === undefined ? {} : { haplotypes }),
          pastPane: true,
          ...at,
        },
        bp: line.bp,
        box,
      })
    }
  }
  labels.sort((a, b) => b.bp - a.bp || (a.label.key < b.label.key ? -1 : 1))
  return { tips, labels, leaving }
}
