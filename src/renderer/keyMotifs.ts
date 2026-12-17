import { abgrAlpha, abgrHex, packAbgr } from './colorBits'
import { tipArms, tipStroke } from './looseEnds'
import {
  SEAM_APART_PX,
  SEAM_INK,
  SEAM_LEAN,
  SEAM_REACH_PX,
  SEAM_SLASH_HALF_PX,
} from './seamMarks'

import type { GraphKeySwatch } from '../graphKey'

export type KeyMotifSwatch =
  | { kind: 'skip'; ink: number }
  // a tip past a node's end or, with `seam`, a lane broken by a seam's two
  // slashes (seamMarks.ts), where a walk's record ends and the contig goes on:
  // one kind, so a host that draws line ends by keyMotif draws both
  | { kind: 'lineEnd'; ink: number; node: number; seam?: true }

export const isMotifSwatch = (
  swatch: GraphKeySwatch | undefined,
): swatch is KeyMotifSwatch =>
  swatch?.kind === 'skip' || swatch?.kind === 'lineEnd'

export const KEY_NODE_INK = packAbgr(210, 210, 214, 255)

const NODE_PX = 7
const NODE_HEIGHT_PX = 6
const ARCH_RISE_PX = 9
const ARCH_SPAN_PX = 18
const ARCH_SPREAD_PX = 4
const LINE_END_STUB_PX = 17
const LINE_END_HALF_WIDTH = 0.75
const ARCH_STROKE_PX = 1.5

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
    round?: boolean
  },
) => ({
  points,
  curve: o.curve ?? false,
  width: o.width,
  round: o.round ?? false,
  ink: o.ink,
})

function skipMotif(ink: number) {
  const middle = ARCH_RISE_PX / 3
  const top = middle - ARCH_RISE_PX
  return {
    width: ARCH_SPAN_PX,
    blocks: [],
    strokes: [
      stroke(
        [
          { x: 0, y: middle },
          { x: ARCH_SPREAD_PX, y: top },
          { x: ARCH_SPAN_PX - ARCH_SPREAD_PX, y: top },
          { x: ARCH_SPAN_PX, y: middle },
        ],
        {
          ink,
          curve: true,
          width: ARCH_STROKE_PX,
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

const SEAM_LANE_PX = 22
const SEAM_LANE_HALF_PX = 2

// a lane with a seam at its middle, as seamStrokes marks one
function seamMotif(ink: number) {
  const middle = SEAM_LANE_PX / 2
  const cut = SEAM_APART_PX - SEAM_SLASH_HALF_PX
  const reach = SEAM_LANE_HALF_PX + SEAM_REACH_PX
  const slash = (x: number) => [
    { x: x - reach * SEAM_LEAN, y: -reach },
    { x: x + reach * SEAM_LEAN, y: reach },
  ]
  return {
    width: SEAM_LANE_PX,
    blocks: [],
    strokes: [
      stroke(
        [
          { x: 0, y: 0 },
          { x: middle - cut, y: 0 },
        ],
        { ink, width: 2 * SEAM_LANE_HALF_PX },
      ),
      stroke(
        [
          { x: middle + cut, y: 0 },
          { x: SEAM_LANE_PX, y: 0 },
        ],
        { ink, width: 2 * SEAM_LANE_HALF_PX },
      ),
      ...[middle - SEAM_APART_PX, middle + SEAM_APART_PX].map(x =>
        stroke(slash(x), {
          ink: SEAM_INK,
          width: 2 * SEAM_SLASH_HALF_PX,
          round: true,
        }),
      ),
    ],
  }
}

export const keyMotif = (swatch: KeyMotifSwatch) =>
  swatch.kind === 'skip'
    ? skipMotif(swatch.ink)
    : swatch.seam
      ? seamMotif(swatch.ink)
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
        `<path d="${motifPath(s)}" fill="none" ${inkAttrs('stroke', s.ink)} stroke-width="${s.width}"${s.round ? ' stroke-linecap="round" stroke-linejoin="round"' : ''}/>`,
    )
    .join('')}`
}
