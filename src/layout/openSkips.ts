import { isBackbone, isWindowExit } from '../anchoredNodes'
import { compareIds } from '../util/canonicalOrder'
import { strandSides } from '../util/geometry'
import { weakMemo } from '../util/weakMemo'
import { fitRoom } from './fitAssumptions'
import { ROW_HEIGHT_PX } from './rowSpacing'

import type { AnchoredNode } from '../anchoredNodes'
import type { Graph, NodeSegment } from '../types'
import type { FitSize } from './fitAssumptions'

// A skip that runs past the window has one end in view. The fold ends it
// on a node of 0 bp (isWindowExit), and it draws as a skip that never comes
// down: up from where its haplotypes leave the reference, along the stretch they
// skip, and on to where the drawn reference ends, still raised. Coming down
// would say they rejoin there. One that runs past both ends has no foot, and is
// raised from one end of the drawn reference to the other. The node is that raised line, so its hover, its
// lanes and its open tip are any node's; no layout is asked to place it, and it
// pulls on nothing.

export interface OpenSkip {
  // the node of 0 bp, and its link to the reference
  node: string
  edgeIndex?: number
  // the reference node the link meets, and which of its sides
  foot?: { node: string; side: 'start' | 'end' }
  // which way along the reference it runs out of the window
  towards: 'start' | 'end' | 'both'
  // the reference it skips, its far breakpoint past the window, and that of
  // it the graph holds, from the foot outwards
  bp: number
  skipped: string[]
}

type SkippedGraph = Pick<Graph, 'nodes' | 'edges'>

const refEnd = (n: AnchoredNode) => n.stable.start + n.length

const cache = weakMemo<SkippedGraph, OpenSkip[]>()

/**
 * The skips that run past the window, each with the reference it skips
 *
 * @category Genes and variants
 */
export function openSkips(graph: SkippedGraph) {
  return cache(graph, [], () => {
    const exits = new Map(
      graph.nodes.filter(isWindowExit).map(node => [node.id, node]),
    )
    if (exits.size === 0) {
      return []
    }
    const backbone = new Map(
      graph.nodes.filter(isBackbone).map(node => [node.id, node]),
    )
    const inOrder = [...backbone.values()].sort(
      (a, b) => a.stable.start - b.stable.start,
    )
    const over = [...exits.values()].flatMap((exit): OpenSkip[] =>
      exit.replaces && exit.continuesPastRead === 'both'
        ? [
            {
              node: exit.id,
              towards: 'both',
              bp: exit.replaces.end - exit.replaces.start,
              skipped: inOrder.map(n => n.id),
            },
          ]
        : [],
    )
    const footed = graph.edges.flatMap((edge, edgeIndex): OpenSkip[] => {
      const into = exits.has(edge.to)
      const exit = exits.get(into ? edge.to : edge.from)
      const ref = backbone.get(into ? edge.from : edge.to)
      if (!exit?.replaces || !ref) {
        return []
      }
      const { start, end } = exit.replaces
      const towards = ref.stable.start >= end ? 'start' : 'end'
      const past = inOrder.filter(
        n =>
          n.stable.refName === ref.stable.refName &&
          (towards === 'end'
            ? n.stable.start >= refEnd(ref)
            : refEnd(n) <= ref.stable.start),
      )
      const sides = strandSides(edge)
      return [
        {
          node: exit.id,
          edgeIndex,
          foot: { node: ref.id, side: into ? sides.from : sides.to },
          towards,
          bp: end - start,
          skipped: (towards === 'end' ? past : past.toReversed()).map(
            n => n.id,
          ),
        },
      ]
    })
    return [...footed, ...over]
  })
}

/**
 * The graph a layout places: `graph` without the nodes openSkips draws, and
 * `edgeAt`, each link's index in `graph`
 */
export function withoutOpenSkips(graph: Graph) {
  const drawn = new Set(openSkips(graph).map(skip => skip.node))
  if (drawn.size === 0) {
    return { graph, edgeAt: (i: number) => i }
  }
  const kept = graph.edges.flatMap((edge, i) =>
    drawn.has(edge.from) || drawn.has(edge.to) ? [] : [i],
  )
  return {
    graph: {
      ...graph,
      nodes: graph.nodes.filter(node => !drawn.has(node.id)),
      edges: kept.map(i => graph.edges[i]!),
    },
    edgeAt: (i: number) => kept[i]!,
  }
}

type Positions = Readonly<Record<string, NodeSegment[]>>

interface Point {
  x: number
  y: number
}

// Two on one side stand this far apart, a label's height and room about it, so
// the name over one is not level with the next, and all of them within
// MOST_RISE_PX of the lowest however many there are
const APART_PX = 26
const MOST_RISE_PX = 56

const stepPx = (count: number) =>
  Math.min(APART_PX, MOST_RISE_PX / Math.max(1, count - 1))

// By how much reference each has in view, the least first: a longer one is
// drawn over a shorter one, so neither's foot crosses the other
const shortestFirst = (skips: readonly OpenSkip[]) =>
  skips.toSorted(
    (a, b) =>
      a.skipped.length - b.skipped.length ||
      a.bp - b.bp ||
      compareIds(a.node, b.node),
  )

// Ordered as every node's line is, start to end, by which end is open
const asDrawn = (skip: OpenSkip, outwards: NodeSegment[]) =>
  skip.towards === 'start' ? outwards.toReversed() : outwards

// The skips each side of the drawing has, those over all of it with the right's
const onSide = (skips: readonly OpenSkip[], towards: 'start' | 'end') =>
  shortestFirst(
    skips.filter(s => (s.towards === 'start') === (towards === 'start')),
  )

// Where a skip's line is measured from: its foot, or with none the start of the
// first reference drawn
const originOf = (positions: Positions, skip: OpenSkip) =>
  skip.foot
    ? endOf(positions, skip.foot)
    : skip.skipped.flatMap(id => positions[id] ?? [])[0]

// how far along the drawing the line rises, and the least it runs level, as
// shares of the drawing's width. One that comes back on the reference in view
// takes longer, for the head there
const RISE_SHARE = 0.014
const RETURN_SHARE = 0.03
const LEAST_RUN_SHARE = 0.03

/**
 * Each open skip on a layout whose reference is one straight row and whose y is
 * screen px: level, a row over the reference and over whatever else is drawn
 * above it on the way
 */
export function levelOpenSkips(graph: Graph, positions: Positions) {
  const skips = openSkips(graph)
  const lines: Record<string, NodeSegment[]> = {}
  if (skips.length === 0) {
    return lines
  }
  const drawn = Object.values(positions).filter(line => line.length > 0)
  const spans = drawn.map(line => ({
    from: line.reduce((least, p) => Math.min(least, p.x), Infinity),
    to: line.reduce((most, p) => Math.max(most, p.x), -Infinity),
    top: line.reduce((least, p) => Math.min(least, p.y), Infinity),
  }))
  const width =
    spans.reduce((most, s) => Math.max(most, s.to), -Infinity) -
    spans.reduce((least, s) => Math.min(least, s.from), Infinity)
  for (const towards of ['start', 'end'] as const) {
    const side = onSide(skips, towards)
    side.forEach((skip, level) => {
      const foot = originOf(positions, skip)
      if (foot) {
        const out = towards === 'end' ? 1 : -1
        const far = skip.skipped.reduce(
          (most, id) =>
            (positions[id] ?? []).reduce(
              (m, p) => (out > 0 ? Math.max(m, p.x) : Math.min(m, p.x)),
              most,
            ),
          foot.x,
        )
        const rise = skip.foot ? (out > 0 ? RISE_SHARE : -RETURN_SHARE) : 0
        const from = foot.x + rise * width
        const to =
          out > 0
            ? Math.max(far, from + LEAST_RUN_SHARE * width)
            : Math.min(far, from - LEAST_RUN_SHARE * width)
        const top = spans.reduce(
          (least, s) =>
            s.to > Math.min(foot.x, to) && s.from < Math.max(foot.x, to)
              ? Math.min(least, s.top)
              : least,
          foot.y,
        )
        const y = top - ROW_HEIGHT_PX - level * stepPx(side.length)
        lines[skip.node] = asDrawn(skip, [
          { x: from, y },
          { x: to, y },
        ])
      }
    })
  }
  return lines
}

function endOf(
  positions: Positions,
  { node, side }: { node: string; side: 'start' | 'end' },
) {
  const line = positions[node]
  return side === 'start' ? line?.[0] : line?.at(-1)
}

// A force layout's open skip stands this far off the reference it passes, ends
// no further off its tip than END_PX, and runs at least RUN_PX
const CLEAR_PX = 22
const END_PX = 48
const RUN_PX = 34
const RISE_PX = 16
const SAMPLES = 60
// what one line crossed costs against the px of a longer way round
const CROSSING_PX = 90

const crosses = (a: Point, b: Point, c: Point, d: Point) => {
  const side = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

// The least concave line over `points` (u along, v off, every u in [0, length])
// from its first to its last
function hullOver(points: readonly { u: number; v: number }[]) {
  const hull: { u: number; v: number }[] = []
  for (const p of points.toSorted((a, b) => a.u - b.u || a.v - b.v)) {
    let a = hull.at(-2)
    let b = hull.at(-1)
    while (a && b && (b.v - a.v) * (p.u - a.u) <= (p.v - a.v) * (b.u - a.u)) {
      hull.pop()
      a = hull.at(-2)
      b = hull.at(-1)
    }
    hull.push(p)
  }
  return hull
}

function heightAt(hull: readonly { u: number; v: number }[], u: number) {
  const i = Math.max(
    1,
    hull.findIndex(p => p.u >= u),
  )
  const a = hull[i - 1]!
  const b = hull[i] ?? a
  return b.u > a.u ? a.v + ((b.v - a.v) * (u - a.u)) / (b.u - a.u) : b.v
}

// The heights with their corners rounded, the first and last held
const EASE_SAMPLES = 4
const EASE_PASSES = 3
function eased(heights: readonly number[]) {
  let now = [...heights]
  for (let pass = 0; pass < EASE_PASSES; pass++) {
    now = now.map((_, i) => {
      const reach = Math.min(EASE_SAMPLES, i, now.length - 1 - i)
      const near = now.slice(i - reach, i + reach + 1)
      return near.reduce((sum, v) => sum + v, 0) / near.length
    })
  }
  return now
}

/**
 * Each open skip on a force layout: over the stretch it skips on whichever side
 * crosses least of what is drawn, ending beside the reference's tip. `routes`
 * is where the layout ran the closed skips, and `fit` the pane it is drawn in
 */
export function archedOpenSkips(
  graph: Graph,
  positions: Positions,
  routes: Readonly<Record<number, NodeSegment[]>>,
  fit: FitSize,
) {
  const skips = openSkips(graph)
  const lines: Record<string, NodeSegment[]> = {}
  if (skips.length === 0) {
    return lines
  }
  const ink = [...Object.values(positions), ...Object.values(routes)]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { x, y } of ink.flat()) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const room = fitRoom(fit)
  const px =
    1 /
    Math.min(room.width / (maxX - minX || 1), room.height / (maxY - minY || 1))
  for (const towards of ['start', 'end'] as const) {
    const side = onSide(skips, towards)
    const step = stepPx(side.length) * px
    const placed: NodeSegment[][] = []
    for (const skip of side) {
      const foot = originOf(positions, skip)
      if (!foot) {
        continue
      }
      const under = skip.skipped.flatMap(id => {
        const line = positions[id] ?? []
        return towards === 'end' ? line : line.toReversed()
      })
      const tip = under.at(-1) ?? foot
      const own = (skip.foot && positions[skip.foot.node]) ?? under
      const inward = skip.foot?.side === 'start' ? own.at(-1)! : own[0]!
      const reach = Math.hypot(tip.x - foot.x, tip.y - foot.y)
      // along the reference where it goes nowhere in view
      const aim =
        reach > px
          ? { x: tip.x - foot.x, y: tip.y - foot.y }
          : { x: foot.x - inward.x, y: foot.y - inward.y }
      const long = Math.hypot(aim.x, aim.y) || 1
      const along = { x: aim.x / long, y: aim.y / long }
      const length = Math.max(reach, (RISE_PX + RUN_PX) * px)
      const wayOver = (up: 1 | -1, over: readonly Point[]) => {
        const off = { x: along.y * up, y: -along.x * up }
        const local = (p: Point) => ({
          u: (p.x - foot.x) * along.x + (p.y - foot.y) * along.y,
          v: (p.x - foot.x) * off.x + (p.y - foot.y) * off.y,
        })
        // one that starts just past this one's tip would read as more of it
        const beside = placed.flat().flatMap(p => {
          const { u, v } = local(p)
          return u > 0 && u < length + RISE_PX * px && v > 0
            ? [{ u: Math.min(u, length * 0.999), v: v + step }]
            : []
        })
        const clearOf = [
          ...over
            .map(local)
            .map(p => ({ ...p, v: p.v + CLEAR_PX * px }))
            .filter(p => p.u > 0 && p.u < length && p.v > 0),
          ...beside,
        ]
        const end = (points: readonly { v: number }[]) =>
          Math.max(
            CLEAR_PX * px,
            Math.min(
              points.reduce((most, p) => Math.max(most, p.v), 0),
              END_PX * px,
            ),
          )
        const hull = hullOver([
          { u: 0, v: end(beside) },
          ...clearOf,
          { u: length, v: end(clearOf) },
        ])
        const rise = skip.foot ? Math.min(RISE_PX * px, length / 3) : 0
        const at = Array.from(
          { length: SAMPLES + 1 },
          (_, i) => rise + ((length - rise) * i) / SAMPLES,
        )
        const line = eased(at.map(u => heightAt(hull, u))).map((v, i) => ({
          x: foot.x + along.x * at[i]! + off.x * v,
          y: foot.y + along.y * at[i]! + off.y * v,
        }))
        const whole = skip.foot ? [foot, ...line] : line
        let cost = 0
        for (let i = 1; i < whole.length; i++) {
          const a = whole[i - 1]!
          const b = whole[i]!
          cost += Math.hypot(b.x - a.x, b.y - a.y)
          for (const other of [...ink, ...placed]) {
            for (let k = 1; k < other.length; k++) {
              if (crosses(a, b, other[k - 1]!, other[k]!)) {
                cost += CROSSING_PX * px
              }
            }
          }
        }
        // a tie goes up the page
        return { line, cost: cost + (off.y > 0 ? px : 0) }
      }
      const all = ink.flat()
      const best = ([1, -1] as const)
        .flatMap(up => [wayOver(up, under), wayOver(up, all)])
        .reduce((a, b) => (b.cost < a.cost ? b : a))
      placed.push(best.line)
      lines[skip.node] = asDrawn(skip, best.line)
    }
  }
  return lines
}
