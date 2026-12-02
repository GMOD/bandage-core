import { isBackbone } from '../anchoredNodes'
import { departureTails } from '../gfa/departures'
import { ownStrand } from '../util/geometry'

import type { Graph, GraphNode, NodeSegment } from '../types'
import type { LooseEnd, NodeStroke } from './types'

// how a line ends whose sequence leads on outside the loaded region: in a
// small open arrow tip, its apex on the line's tip, or it just stops
export type LineEnds = 'tip' | 'stop'

export const LINE_ENDS: readonly LineEnds[] = ['tip', 'stop']

// css px of each arm of a tip on a thin line
const TIP_ARM_PX = 5

// half the angle between a tip's arms
const TIP_HALF_ANGLE = (32.5 * Math.PI) / 180

// css px each arm of a tip reaches past the side of a thick line, so its
// barbs show outside the line's ink; a thin line's arms reach further
const TIP_BARB_PX = 2.15

// a tip's stroke in css px, the line's own weight within bounds
export const tipStroke = (halfWidth: number) =>
  Math.min(2, Math.max(1, halfWidth * 2))

export type EndSide = 'start' | 'end'

export interface ContinuingEnd {
  node: string
  side: EndSide
}

export const LOOSE_END_REACH_PX = 12

// Where a departure the cut holds steps of runs on past them: into its first
// step where it leaves the reference past the cut, out of its last where it
// rejoins past it, and either side of a break in its steps
function departureEnds(graph: Graph) {
  const tails = departureTails(graph)
  const backbone = graph.nodes.filter(isBackbone)
  const start = backbone.reduce(
    (at, n) => Math.min(at, n.stable.start),
    Infinity,
  )
  const end = backbone.reduce(
    (at, n) => Math.max(at, n.stable.start + n.length),
    -Infinity,
  )
  const off = (pos: number) => pos < start || pos > end
  const ends: ContinuingEnd[] = []
  const d = graph.departures
  if (d) {
    const stepEnd = (j: number, entering: boolean) => {
      const id = graph.nodes[d.steps[j]!]?.id
      if (id !== undefined && tails.has(id)) {
        ends.push({
          node: id,
          side: entering === (d.reversed[j] === 1) ? 'end' : 'start',
        })
      }
    }
    d.names.forEach((_, k) => {
      const first = d.offsets[k]!
      const last = d.offsets[k + 1]! - 1
      const brokenAt = d.breakAt?.[k] ?? -1
      if (last >= first) {
        if (off(d.leavePos[k]!)) {
          stepEnd(first, true)
        }
        if (off(d.rejoinPos[k]!)) {
          stepEnd(last, false)
        }
        if (brokenAt > 0 && first + brokenAt <= last) {
          stepEnd(first + brokenAt - 1, false)
          stepEnd(first + brokenAt, true)
        }
      }
    })
  }
  return ends
}

export function continuingEnds(graph: Graph) {
  const ends = departureEnds(graph)
  for (const node of graph.nodes) {
    const side = node.continuesPastRead
    if (side === 'start' || side === 'both') {
      ends.push({ node: node.id, side: 'start' })
    }
    if (side === 'end' || side === 'both') {
      ends.push({ node: node.id, side: 'end' })
    }
  }
  return ends
}

// Whether `side` is the end the node's drawn line starts at: where its id's
// strand reads it, the line drawn that way where `idForward` (as the links
// that meet the node show it drawn) and the other way round where not
export const drawnAtStart = (
  node: GraphNode,
  side: EndSide,
  idForward: boolean,
) => ((side === 'start') === (ownStrand(node.id) === '+')) === idForward

interface Point {
  x: number
  y: number
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// the stroke of `strokes` that is drawn to `tip`
function strokeTo(strokes: readonly NodeStroke[], tip: Point) {
  const gap = (s: NodeStroke) =>
    Math.min(apart(s.points[0]!, tip), apart(s.points.at(-1)!, tip))
  return strokes.reduce<NodeStroke | undefined>(
    (near, s) => (!near || gap(s) < gap(near) ? s : near),
    undefined,
  )
}

export function looseEndAt(
  node: string,
  segments: readonly NodeSegment[],
  atStart: boolean,
  strokes: readonly NodeStroke[],
): Omit<LooseEnd, 'angle'> | undefined {
  const tip = atStart ? segments[0] : segments.at(-1)
  const inward = (atStart ? segments : segments.toReversed()).find(
    p => p.x !== tip?.x || p.y !== tip.y,
  )
  const stroke = tip && strokeTo(strokes, tip)
  return tip && inward && stroke
    ? {
        node,
        inward,
        tip,
        halfWidth: stroke.thickness,
        color: stroke.color,
        ...(stroke.faded ? { faded: true } : {}),
      }
    : undefined
}

function outward(inward: Point, tip: Point) {
  const length = apart(inward, tip)
  return length > 0
    ? { x: (tip.x - inward.x) / length, y: (tip.y - inward.y) / length }
    : undefined
}

// The tip at the end of a line coming to `tip` from `inward`, drawn
// `halfWidth` css px wide each side at `px` units a css px: arm, apex, arm,
// its apex on the tip and its arms running back along the line
export function tipArms(
  inward: Point,
  tip: Point,
  halfWidth: number,
  px: number,
) {
  const u = outward(inward, tip)
  const { back, side } = tipSize(halfWidth)
  const at = (across: number) =>
    u
      ? {
          x: tip.x + (-u.x * back - u.y * across) * px,
          y: tip.y + (-u.y * back + u.x * across) * px,
        }
      : tip
  return u ? ([at(side), tip, at(-side)] as const) : undefined
}

// How far a tip's arms run back along a line `halfWidth` css px wide each
// side, and out from it, in css px
export function tipSize(halfWidth: number) {
  const side = Math.max(
    TIP_ARM_PX * Math.sin(TIP_HALF_ANGLE),
    halfWidth + TIP_BARB_PX,
  )
  return { back: side / Math.tan(TIP_HALF_ANGLE), side }
}

const n = (v: number) => +v.toFixed(2)

const path = (points: readonly Point[]) =>
  points.map((p, i) => `${i === 0 ? 'M' : 'L'}${n(p.x)},${n(p.y)}`).join('')

// how long the solid line a key's tip swatch ends is, as the key's other lines
const TIP_STUB_PX = 17

// how wide each side the line a key's swatch draws its tip on is, css px
export const LINE_END_SWATCH_HALF_WIDTH = 0.75

// The key's swatch of a tip, drawn as the tip is at the end of a line
// `halfWidth` wide each side, about y 0 from x 0, as svg path data; and how
// wide it is
export function lineEndSwatch(halfWidth: number) {
  const arms = tipArms({ x: 0, y: 0 }, { x: TIP_STUB_PX, y: 0 }, halfWidth, 1)
  return {
    width: Math.ceil(TIP_STUB_PX + halfWidth),
    line: path([
      { x: halfWidth, y: 0 },
      { x: TIP_STUB_PX, y: 0 },
    ]),
    tip: arms ? path(arms) : '',
    lineWidth: halfWidth * 2,
    tipWidth: tipStroke(halfWidth),
  }
}
