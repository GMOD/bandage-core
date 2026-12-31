import { el, elOf } from '../el'
import { ROW_HEIGHT_PX } from './rowSpacing'
import { rowsApart } from './walkRowApart'
import {
  BAR_PX,
  RIBBON_FORWARD,
  RIBBON_REVERSED,
  shiftOf,
  stripesTree,
} from './walkRowDraw'
import { walkRowBlocks, walkRowLinks } from './walkRowLinks'

import type { GraphSpec } from '../grammar/spec'
import type { WalkRowsFrame } from './walkRowDraw'
import type { WalkRowBlock, WalkRowLink } from './walkRowLinks'
import type { WalkRow } from './walkRows'

// Ribbons between walk rows and lettered blocks over their bars, as shapes
// drawn on a canvas or as an element tree for SVG

const BLOCK_COLORS = ['#d4735e', '#d8a94a', '#c98aa4']
const OTHER_BLOCK = '#e6e6e6'
const BLOCK_EDGE = '#555'
const BLOCK_EDGE_PX = 1
const LETTER_INK = '#111'
const LETTER_PX = 11
const LETTER_WEIGHT = 'bold'
const LETTER_FAMILY = 'sans-serif'
const MIN_LETTER_PX = 12
const MIN_LETTER_BAR_PX = 9

export const blockFill = (block: number) => BLOCK_COLORS[block] ?? OTHER_BLOCK

export function blockLetter(block: number): string {
  const letter = String.fromCharCode(65 + (block % 26))
  return block < 26 ? letter : blockLetter(Math.floor(block / 26) - 1) + letter
}

export const COLORED_BLOCKS = BLOCK_COLORS.length

export interface WalkRowPlace {
  x: (offset: number, row: number) => number
  rowCentre: (row: number) => number
  barPx: number
}

export interface WalkRowRibbonShape {
  rgb: string
  // drawn striped, joining what lies on separate paths
  apart?: true
  points: { x: number; y: number }[]
}

export interface WalkRowBlockShape {
  x: number
  y: number
  width: number
  height: number
  fill: string
  letter?: { text: string; x: number; y: number }
}

export type WalkRowParts = Pick<
  NonNullable<GraphSpec['rows']>,
  'ribbons' | 'blocks' | 'align'
>

export function walkRowRibbonShapes(
  links: readonly WalkRowLink[],
  place: WalkRowPlace,
): WalkRowRibbonShape[] {
  const half = place.barPx / 2
  return links.map(({ row, a0, a1, b0, b1, apart }) => {
    const top = place.rowCentre(row) + half
    const bottom = place.rowCentre(row + 1) - half
    return {
      rgb: b0 > b1 ? RIBBON_REVERSED : RIBBON_FORWARD,
      ...(apart ? { apart } : {}),
      points: [
        { x: place.x(a0, row), y: top },
        { x: place.x(a1, row), y: top },
        { x: place.x(b1, row + 1), y: bottom },
        { x: place.x(b0, row + 1), y: bottom },
      ],
    }
  })
}

export function walkRowBlockShapes(
  blocks: readonly WalkRowBlock[],
  place: WalkRowPlace,
): WalkRowBlockShape[] {
  return blocks.map(({ row, start, bp, block }) => {
    const x = place.x(start, row)
    const width = place.x(start + bp, row) - x
    const centre = place.rowCentre(row)
    return {
      x,
      y: centre - place.barPx / 2,
      width,
      height: place.barPx,
      fill: blockFill(block),
      letter:
        width >= MIN_LETTER_PX && place.barPx >= MIN_LETTER_BAR_PX
          ? { text: blockLetter(block), x: x + width / 2, y: centre }
          : undefined,
    }
  })
}

export function walkRowShapes(
  geometry: {
    links?: readonly WalkRowLink[]
    blocks?: readonly WalkRowBlock[]
  },
  place: WalkRowPlace,
  rows: WalkRowParts = {},
) {
  return {
    ribbons:
      rows.ribbons?.show && geometry.links
        ? walkRowRibbonShapes(geometry.links, place)
        : [],
    blocks:
      rows.blocks?.show && geometry.blocks
        ? walkRowBlockShapes(geometry.blocks, place)
        : [],
  }
}

const ribbonCss = (rgb: string) => `rgb(${rgb})`

const edgeOf = ({ x, y, width, height }: WalkRowBlockShape) => ({
  x: x + BLOCK_EDGE_PX / 2,
  y: y + BLOCK_EDGE_PX / 2,
  width: Math.max(0, width - BLOCK_EDGE_PX),
  height: Math.max(0, height - BLOCK_EDGE_PX),
})

export type WalkRowCanvas = Pick<
  CanvasRenderingContext2D,
  | 'fillStyle'
  | 'strokeStyle'
  | 'lineWidth'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'closePath'
  | 'fill'
  | 'fillRect'
  | 'strokeRect'
  | 'fillText'
>

export function paintWalkRowRibbons(
  ctx: WalkRowCanvas,
  ribbons: readonly WalkRowRibbonShape[],
) {
  for (const { rgb, points } of ribbons.filter(({ apart }) => !apart)) {
    ctx.fillStyle = ribbonCss(rgb)
    ctx.beginPath()
    points.forEach(({ x, y }, i) => {
      if (i === 0) {
        ctx.moveTo(x, y)
      } else {
        ctx.lineTo(x, y)
      }
    })
    ctx.closePath()
    ctx.fill()
  }
}

export function paintWalkRowBlocks(
  ctx: WalkRowCanvas,
  blocks: readonly WalkRowBlockShape[],
) {
  ctx.font = `${LETTER_WEIGHT} ${LETTER_PX}px ${LETTER_FAMILY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = BLOCK_EDGE
  ctx.lineWidth = BLOCK_EDGE_PX
  for (const block of blocks) {
    const edge = edgeOf(block)
    ctx.fillStyle = block.fill
    ctx.fillRect(block.x, block.y, block.width, block.height)
    ctx.strokeRect(edge.x, edge.y, edge.width, edge.height)
    if (block.letter) {
      ctx.fillStyle = LETTER_INK
      ctx.fillText(block.letter.text, block.letter.x, block.letter.y)
    }
  }
}

const pointsAttr = (points: readonly { x: number; y: number }[]) =>
  points.map(({ x, y }) => `${x},${y}`).join(' ')

const APART_ID = 'walk-rows-apart'

export function walkRowRibbonsTree(ribbons: readonly WalkRowRibbonShape[]) {
  return elOf(
    'g',
    { class: 'walk-row-ribbons' },
    [
      ribbons.some(({ apart }) => apart) && stripesTree(APART_ID),
      ...ribbons.map(({ rgb, apart, points }) =>
        el('polygon', {
          points: pointsAttr(points),
          fill: apart ? `url(#${APART_ID})` : ribbonCss(rgb),
        }),
      ),
    ].filter(part => part !== false),
  )
}

// One rect at the edge draws what the canvas's fill and inset stroke do
export function walkRowBlocksTree(blocks: readonly WalkRowBlockShape[]) {
  return elOf(
    'g',
    { class: 'walk-row-blocks' },
    blocks.flatMap(block => [
      el('rect', {
        ...edgeOf(block),
        fill: block.fill,
        stroke: BLOCK_EDGE,
        'stroke-width': BLOCK_EDGE_PX,
      }),
      block.letter &&
        el(
          'text',
          {
            x: block.letter.x,
            y: block.letter.y,
            'font-family': LETTER_FAMILY,
            'font-size': LETTER_PX,
            'font-weight': LETTER_WEIGHT,
            'text-anchor': 'middle',
            'dominant-baseline': 'central',
            fill: LETTER_INK,
          },
          block.letter.text,
        ),
    ]),
  )
}

// The links the spec's rows part draws ribbons of or lines rows up by, where
// it asks for either
export const partLinks = (
  bars: { reference: WalkRow; rows: readonly WalkRow[] },
  parts: WalkRowParts = {},
) =>
  parts.ribbons?.show || parts.align === 'shared'
    ? withApart([bars.reference, ...bars.rows])
    : undefined

// The stretches on separate paths first, which ribbons draw over
function withApart(rows: WalkRow[]) {
  const links = walkRowLinks(rows)
  return [...rowsApart(rows, links), ...links]
}

// What walkRowsKey keys of the ribbons drawn
export const ribbonsKeyed = (
  links: readonly WalkRowLink[] | undefined,
  parts: WalkRowParts = { ribbons: { show: true } },
) =>
  parts.ribbons?.show && links && links.length > 0
    ? {
        turned: links.some(({ b0, b1 }) => b0 > b1),
        apart: links.some(({ apart }) => apart),
      }
    : undefined

// The ribbons and blocks the spec's rows part asks of walk rows drawn at
// `frame`, as walkRowsTree places them: the reference row first, each row's
// bar centred on its pitch. A host that draws the same rows at many transforms
// passes the `links` it has.
export function walkRowPartTrees(
  bars: { origin: number; reference: WalkRow; rows: readonly WalkRow[] },
  frame: Omit<WalkRowsFrame, 'width' | 'height'>,
  parts: WalkRowParts = {},
  links: readonly WalkRowLink[] | undefined = partLinks(bars, parts),
) {
  const rows = [bars.reference, ...bars.rows]
  const rowPx = frame.rowPx ?? ROW_HEIGHT_PX
  const shapes = walkRowShapes(
    {
      links,
      blocks: parts.blocks?.show ? walkRowBlocks(rows) : undefined,
    },
    {
      x: (offset, row) =>
        (bars.origin + shiftOf(frame, row) + offset) * frame.scaleX +
        frame.translateX,
      rowCentre: row => row * rowPx * frame.scaleY + frame.translateY,
      barPx: frame.barPx ?? BAR_PX,
    },
    parts,
  )
  return {
    ribbons:
      shapes.ribbons.length > 0
        ? walkRowRibbonsTree(shapes.ribbons)
        : undefined,
    blocks:
      shapes.blocks.length > 0 ? walkRowBlocksTree(shapes.blocks) : undefined,
  }
}
