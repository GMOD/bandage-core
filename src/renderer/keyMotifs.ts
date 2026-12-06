import { abgrAlpha, abgrHex, packAbgr } from './colorBits'
import { tipArms, tipStroke } from './looseEnds'

import type { GraphKeySwatch } from '../graphKey'

export type KeyMotifSwatch =
  | {
      kind: 'skip'
      ink: number
      dashed: boolean
      nodes: readonly [number, number, number]
    }
  | { kind: 'lineEnd'; ink: number; node: number }

export const isMotifSwatch = (
  swatch: GraphKeySwatch | undefined,
): swatch is KeyMotifSwatch =>
  swatch?.kind === 'skip' || swatch?.kind === 'lineEnd'

export const KEY_NODE_INK = packAbgr(210, 210, 214, 255)

const NODE_PX = 7
const NODE_HEIGHT_PX = 6
const NODE_GAP_PX = 5
const ARCH_RISE_PX = 9
const ARCH_SPREAD_PX = 4
const LINE_END_STUB_PX = 17
const LINE_END_HALF_WIDTH = 0.75
const ARCH_STROKE_PX = 1.5
const DASHED_STROKE_PX = 3
const DASH: readonly [number, number] = [4, 3]

interface Point {
  x: number
  y: number
}

const block = (x: number, middle: number, ink: number) => ({
  x,
  y: middle - NODE_HEIGHT_PX / 2,
  width: NODE_PX,
  height: NODE_HEIGHT_PX,
  ink,
})

const stroke = (
  points: readonly Point[],
  o: {
    ink: number
    width: number
    curve?: boolean
    dash?: readonly [number, number]
    round?: boolean
  },
) => ({
  points,
  curve: o.curve ?? false,
  width: o.width,
  dash: o.dash,
  round: o.round ?? false,
  ink: o.ink,
})

function skipMotif(
  ink: number,
  dashed: boolean,
  nodes: readonly [number, number, number],
) {
  const middle = ARCH_RISE_PX / 3
  const from = { x: NODE_PX, y: middle }
  const to = { x: 2 * NODE_PX + 2 * NODE_GAP_PX, y: middle }
  const top = middle - ARCH_RISE_PX
  return {
    width: 3 * NODE_PX + 2 * NODE_GAP_PX,
    blocks: nodes.map((node, i) =>
      block(i * (NODE_PX + NODE_GAP_PX), middle, node),
    ),
    strokes: [
      stroke(
        [
          from,
          { x: from.x + ARCH_SPREAD_PX, y: top },
          { x: to.x - ARCH_SPREAD_PX, y: top },
          to,
        ],
        {
          ink,
          curve: true,
          width: dashed ? DASHED_STROKE_PX : ARCH_STROKE_PX,
          ...(dashed ? { dash: DASH } : {}),
        },
      ),
    ],
  }
}

function lineEndMotif(ink: number, node: number) {
  const start = { x: NODE_PX, y: 0 }
  const tip = { x: NODE_PX + LINE_END_STUB_PX, y: 0 }
  const arms = tipArms(start, tip, LINE_END_HALF_WIDTH, 1)
  return {
    width: Math.ceil(tip.x + LINE_END_HALF_WIDTH),
    blocks: [block(0, 0, node)],
    strokes: [
      stroke([start, tip], {
        ink,
        width: 2 * LINE_END_HALF_WIDTH,
        round: true,
      }),
      ...(arms
        ? [
            stroke(arms, {
              ink,
              width: tipStroke(LINE_END_HALF_WIDTH),
              round: true,
            }),
          ]
        : []),
    ],
  }
}

export const keyMotif = (swatch: KeyMotifSwatch) =>
  swatch.kind === 'skip'
    ? skipMotif(swatch.ink, swatch.dashed, swatch.nodes)
    : lineEndMotif(swatch.ink, swatch.node)

export type KeyMotif = ReturnType<typeof keyMotif>
export type KeyMotifBlock = KeyMotif['blocks'][number]
export type KeyMotifStroke = KeyMotif['strokes'][number]

const n = (v: number) => +v.toFixed(2)

// A stroke as svg path data
export function motifPath({ points, curve }: KeyMotifStroke) {
  const [first, ...rest] = points
  return first
    ? `M${n(first.x)},${n(first.y)}${curve ? 'C' : 'L'}${rest.map(p => `${n(p.x)},${n(p.y)}`).join(curve ? ' ' : 'L')}`
    : ''
}

const inkAttrs = (attr: 'fill' | 'stroke', ink: number) => {
  const alpha = abgrAlpha(ink)
  return `${attr}="${abgrHex(ink)}"${alpha < 255 ? ` ${attr}-opacity="${+(alpha / 255).toFixed(3)}"` : ''}`
}

// A motif's blocks and strokes as svg markup about y 0 from x 0
export function motifSvg(motif: KeyMotif) {
  return `${motif.blocks
    .map(
      b =>
        `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" ${inkAttrs('fill', b.ink)}/>`,
    )
    .join('')}${motif.strokes
    .map(
      s =>
        `<path d="${motifPath(s)}" fill="none" ${inkAttrs('stroke', s.ink)} stroke-width="${s.width}"${s.dash ? ` stroke-dasharray="${s.dash.join(' ')}"` : ''}${s.round ? ' stroke-linecap="round" stroke-linejoin="round"' : ''}/>`,
    )
    .join('')}`
}
