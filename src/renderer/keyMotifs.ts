import {
  LINK_PX,
  NODE_PX as TUBE_PX,
  SKIP_DOT_GAP_PX,
  SKIP_DOT_PX,
} from '../grammar/channels'
import { abgrAlpha, abgrHex, packAbgr } from './colorBits'
import { tipArms, tipStroke } from './looseEnds'

import type { GraphKeySwatch } from '../graphKey'

export type KeyMotifSwatch =
  // `open`: with one end in view, raised where the drawing ends. Not a kind of
  // its own, so a host that draws skips by keyMotif draws it
  // `swap`: two side by side, over two blocks read in swapped order
  // `lane`: a lifted walk's, which is solid where any other skip is dots
  | { kind: 'skip'; ink: number; open?: true; swap?: true; lane?: true }
  | { kind: 'turn'; ink: number }
  | { kind: 'lineEnd'; ink: number; node: number }
  // a node off the reference as the drawing draws one: a piece of tube, `px`
  // along between its round ends where its length says its size
  | { kind: 'tube'; ink: number; px?: number }

type SkipSwatch = Extract<KeyMotifSwatch, { kind: 'skip' }>

export const isMotifSwatch = (
  swatch: GraphKeySwatch | undefined,
): swatch is KeyMotifSwatch =>
  swatch?.kind === 'skip' ||
  swatch?.kind === 'turn' ||
  swatch?.kind === 'lineEnd' ||
  swatch?.kind === 'tube'

export const KEY_NODE_INK = packAbgr(210, 210, 214, 255)

const NODE_PX = 7
const NODE_HEIGHT_PX = 6
const ARCH_RISE_PX = 9
const ARCH_SPAN_PX = 18
const ARCH_SPREAD_PX = 4
const LINE_END_STUB_PX = 17
const LINE_END_HALF_WIDTH = 0.75
// as the drawing draws a link
const ARCH_STROKE_PX = LINK_PX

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

const SKIP_DASH = `0 ${SKIP_DOT_PX + SKIP_DOT_GAP_PX}`
const skipLine = (lane: boolean | undefined) =>
  lane
    ? { width: ARCH_STROKE_PX, round: true }
    : { width: SKIP_DOT_PX, round: true, dotted: true }

const stroke = (
  points: readonly Point[],
  o: {
    ink: number
    width: number
    curve?: boolean
    round?: boolean
    dotted?: boolean
  },
) => ({
  points,
  curve: o.curve ?? false,
  width: o.width,
  round: o.round ?? false,
  // the dash array of a line of round dots
  dash: o.dotted ? SKIP_DASH : undefined,
  ink: o.ink,
})

function skipMotif({ ink, lane }: SkipSwatch) {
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
          ...skipLine(lane),
        },
      ),
    ],
  }
}

// two arches that share a foot, each narrower than one alone
const SWAP_ARCH_PX = 14

function swapMotif({ ink, lane }: SkipSwatch) {
  const middle = ARCH_RISE_PX / 3
  const top = middle - ARCH_RISE_PX
  const arch = (x: number) =>
    stroke(
      [
        { x, y: middle },
        { x: x + ARCH_SPREAD_PX, y: top },
        { x: x + SWAP_ARCH_PX - ARCH_SPREAD_PX, y: top },
        { x: x + SWAP_ARCH_PX, y: middle },
      ],
      { ink, curve: true, ...skipLine(lane) },
    )
  return {
    width: 2 * SWAP_ARCH_PX,
    blocks: [],
    strokes: [arch(0), arch(SWAP_ARCH_PX)],
  }
}

function openSkipMotif({ ink, lane }: SkipSwatch) {
  const middle = ARCH_RISE_PX / 3
  const top = middle - ARCH_RISE_PX * 0.75
  const width = ARCH_SPAN_PX + ARCH_SPREAD_PX
  const level = { x: 2 * ARCH_SPREAD_PX, y: top }
  const tip = { x: width, y: top }
  const line = skipLine(lane)
  // the tip as the drawing puts it on a line this wide
  const halfWidth = line.width / 2
  const arms = tipArms(level, tip, halfWidth, 1)
  return {
    width,
    blocks: [],
    strokes: [
      stroke(
        [
          { x: 0, y: middle },
          { x: ARCH_SPREAD_PX / 2, y: top },
          { x: ARCH_SPREAD_PX, y: top },
          level,
        ],
        { ink, curve: true, ...line },
      ),
      stroke([level, tip], { ink, ...line }),
      ...(arms
        ? [stroke(arms, { ink, width: tipStroke(halfWidth), round: true })]
        : []),
    ],
  }
}

// An inversion as a straight layout draws it: the band, and over it, clear
// of it, the rail with a chevron at the end it is read towards. The rail meets
// the band nowhere, as in the drawing
const TURN_SPAN_PX = 30
const TURN_BAND_Y = 3
const TURN_RAIL_Y = -3
const TURN_RAIL_X = 4
const TURN_HEAD_PX = 3
const TURN_BAND_PX = 3

function turnMotif(ink: number) {
  return {
    width: TURN_SPAN_PX,
    blocks: [
      {
        x: 0,
        y: TURN_BAND_Y - TURN_BAND_PX / 2,
        width: TURN_SPAN_PX,
        height: TURN_BAND_PX,
        ink: KEY_NODE_INK,
      },
    ],
    strokes: [
      stroke(
        [
          { x: TURN_RAIL_X, y: TURN_RAIL_Y },
          { x: TURN_SPAN_PX - TURN_RAIL_X, y: TURN_RAIL_Y },
        ],
        { ink, width: ARCH_STROKE_PX, round: true },
      ),
      stroke(
        [
          { x: TURN_RAIL_X + TURN_HEAD_PX, y: TURN_RAIL_Y - TURN_HEAD_PX },
          { x: TURN_RAIL_X, y: TURN_RAIL_Y },
          { x: TURN_RAIL_X + TURN_HEAD_PX, y: TURN_RAIL_Y + TURN_HEAD_PX },
        ],
        { ink, width: ARCH_STROKE_PX, round: true },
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

// A piece of a node's tube (TUBE_PX) with its round ends, as the drawing
// draws a node off the reference
const TUBE_LENGTH_PX = 12

function tubeMotif(ink: number, px = TUBE_LENGTH_PX) {
  return {
    width: px + TUBE_PX,
    blocks: [],
    strokes: [
      stroke(
        [
          { x: TUBE_PX / 2, y: 0 },
          { x: TUBE_PX / 2 + px, y: 0 },
        ],
        { ink, width: TUBE_PX, round: true },
      ),
    ],
  }
}

// a motif's blocks and strokes, `width` across
interface MotifShape {
  width: number
  blocks: ReturnType<typeof block>[]
  strokes: ReturnType<typeof stroke>[]
}

export const keyMotif = (swatch: KeyMotifSwatch): MotifShape =>
  swatch.kind === 'skip'
    ? swatch.open
      ? openSkipMotif(swatch)
      : swatch.swap
        ? swapMotif(swatch)
        : skipMotif(swatch)
    : swatch.kind === 'turn'
      ? turnMotif(swatch.ink)
      : swatch.kind === 'tube'
        ? tubeMotif(swatch.ink, swatch.px)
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
        `<path d="${motifPath(s)}" fill="none" ${inkAttrs('stroke', s.ink)} stroke-width="${s.width}"${s.round ? ' stroke-linecap="round" stroke-linejoin="round"' : ''}${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`,
    )
    .join('')}`
}
