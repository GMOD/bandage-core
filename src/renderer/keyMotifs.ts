import { packAbgr } from './colorBits'
import { tipArms, tipStroke } from './looseEnds'

export interface KeyMotifBlock {
  x: number
  y: number
  width: number
  height: number
  ink: number
}

export interface KeyMotifStroke {
  // a polyline, or with `curve` one cubic bezier's start, controls and end
  points: readonly { x: number; y: number }[]
  curve: boolean
  width: number
  dash?: readonly [number, number]
  // round caps and joins, as the drawing's tips; else butt caps
  round: boolean
  ink: number
}

export interface KeyMotif {
  width: number
  blocks: KeyMotifBlock[]
  strokes: KeyMotifStroke[]
}

export type SkipStroke = 'arch' | 'dashed' | 'plain'

export type KeyMotifSwatch =
  | { kind: 'skip'; ink: number; stroke: SkipStroke }
  | { kind: 'lineEnd'; ink: number }

export const KEY_NODE_INK = packAbgr(210, 210, 214, 255)

const NODE_PX = 8
const NODE_HEIGHT_PX = 6
const NODE_GAP_PX = 3
const ARCH_RISE_PX = 13
const LINE_END_STUB_PX = 17
const LINE_END_HALF_WIDTH = 0.75
const SKIP_STROKE_PX = 1.5
const DASHED_STROKE_PX = 2
const DASH: readonly [number, number] = [4, 3]

const node = (x: number, middle: number, ink: number) => ({
  x,
  y: middle - NODE_HEIGHT_PX / 2,
  width: NODE_PX,
  height: NODE_HEIGHT_PX,
  ink,
})

function skipMotif(ink: number, stroke: SkipStroke): KeyMotif {
  const arches = stroke !== 'plain'
  const middle = arches ? ARCH_RISE_PX / 4 : 0
  const from = { x: NODE_PX, y: middle }
  const to = { x: 2 * NODE_PX + 2 * NODE_GAP_PX, y: middle }
  const top = middle - ARCH_RISE_PX
  return {
    width: 3 * NODE_PX + 2 * NODE_GAP_PX,
    blocks: [0, 1, 2].map(i =>
      node(i * (NODE_PX + NODE_GAP_PX), middle, KEY_NODE_INK),
    ),
    strokes: [
      {
        points: arches
          ? [from, { x: from.x + 1, y: top }, { x: to.x - 1, y: top }, to]
          : [from, to],
        curve: arches,
        width: stroke === 'dashed' ? DASHED_STROKE_PX : SKIP_STROKE_PX,
        ...(stroke === 'dashed' ? { dash: DASH } : {}),
        round: false,
        ink,
      },
    ],
  }
}

function lineEndMotif(ink: number): KeyMotif {
  const start = { x: NODE_PX, y: 0 }
  const tip = { x: NODE_PX + LINE_END_STUB_PX, y: 0 }
  const arms = tipArms(start, tip, LINE_END_HALF_WIDTH, 1)
  return {
    width: Math.ceil(tip.x + LINE_END_HALF_WIDTH),
    blocks: [node(0, 0, KEY_NODE_INK)],
    strokes: [
      {
        points: [start, tip],
        curve: false,
        width: 2 * LINE_END_HALF_WIDTH,
        round: true,
        ink,
      },
      ...(arms
        ? [
            {
              points: arms,
              curve: false,
              width: tipStroke(LINE_END_HALF_WIDTH),
              round: true,
              ink,
            },
          ]
        : []),
    ],
  }
}

export const keyMotif = (swatch: KeyMotifSwatch) =>
  swatch.kind === 'skip'
    ? skipMotif(swatch.ink, swatch.stroke)
    : lineEndMotif(swatch.ink)

const n = (v: number) => +v.toFixed(2)

// A stroke as svg path data
export function motifPath({ points, curve }: KeyMotifStroke) {
  const [first, ...rest] = points
  return first
    ? `M${n(first.x)},${n(first.y)}${curve ? 'C' : 'L'}${rest.map(p => `${n(p.x)},${n(p.y)}`).join(curve ? ' ' : 'L')}`
    : ''
}
