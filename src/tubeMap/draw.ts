import { hollowMarkText, LENGTH_ONLY_TEXT } from '@gmod/gfa-tabix/text'
import {
  curvePaths,
  flattenPath,
  nodeOutlinePath,
  readColor,
} from '@jbrowse/tubemap-core'

import { isOffReference } from '../anchoredNodes'
import { cssAbgr } from '../grammar/scale'
import { formatBpSpan } from '../graphLabels'
import { referenceWalkName } from '../layout/walkRows'
import { pathOrigin } from '../pathAnchoring'
import {
  NOT_LOADED_CSS,
  abgrAlpha,
  abgrToCssRgba,
  fadeAbgr,
} from '../renderer/colorBits'
import {
  ARROW_NOTCH,
  LANE_HEAD_LENGTH,
  LANE_HEAD_MIN_PX,
  LANE_HEAD_SPACING_PX,
  laneHeadInk,
} from '../renderer/laneHeads'
import { groupBy } from '../util/groups'
import { weakMemo } from '../util/weakMemo'
import { crowdedBoxAlphas, rowsOnScreen, sortRows } from './crowding'
import { tubeMapMismatches } from './mismatches'
import { MAX_GAP_PX } from './warp'

import type { TubeMapDrawing } from '../layout/tubeMapLayout'
import type { Mark } from './crowding'
import type { TubeMapTransform } from './frame'
import type { TubeMapMismatch } from './mismatches'
import type { TrackType, TubeMapLayout } from '@jbrowse/tubemap-core'

// Paints a tube map layout on a 2D canvas, in the order sequenceTubeMap's d3
// drawing stacks it: haplotype tubes, their lane changes and turnarounds, then
// reads the same way, then the node boxes over all of them. Everything goes
// through `x` and `y`, tube coordinates to screen px, so the one painter serves
// the tube map's own axis (an affine map) and the reference axis (warp.ts).
//
// The package states curves, corners and node outlines as SVG path data. They
// are parsed once per layout into commands whose points can be mapped, since
// a Path2D built from the string could only be transformed affinely.

type Command =
  | { op: 'M' | 'L'; x: number; y: number }
  | { op: 'Q'; x1: number; y1: number; x: number; y: number }
  | {
      op: 'C'
      x1: number
      y1: number
      x2: number
      y2: number
      x: number
      y: number
    }
  | { op: 'H'; x: number }
  | { op: 'V'; y: number }
  | { op: 'Z' }

// The absolute M/L/H/V/Q/C/Z subset tubemap-core writes
export function parsePath(d: string): Command[] {
  const tokens = d.trim().split(/[\s,]+/)
  const commands: Command[] = []
  let i = 0
  const num = () => Number(tokens[i++])
  while (i < tokens.length) {
    const op = tokens[i++]
    if (op === 'M' || op === 'L') {
      commands.push({ op, x: num(), y: num() })
    } else if (op === 'H') {
      commands.push({ op, x: num() })
    } else if (op === 'V') {
      commands.push({ op, y: num() })
    } else if (op === 'Q') {
      commands.push({ op, x1: num(), y1: num(), x: num(), y: num() })
    } else if (op === 'C') {
      commands.push({
        op,
        x1: num(),
        y1: num(),
        x2: num(),
        y2: num(),
        x: num(),
        y: num(),
      })
    } else if (op === 'Z') {
      commands.push({ op })
    }
  }
  return commands
}

interface Filled {
  color: string
  // the track's id: a haplotype's is its path's index in the graph
  id: number
  // a haplotype's fill is its path's, which a host may restyle (tubeColors)
  haplotype: boolean
  // filled last, so no tube crossing it can cut the line
  reference: boolean
  // tube x extent, for culling
  x0: number
  x1: number
}

interface Span {
  x0: number
  x1: number
}

interface Rect extends Filled {
  y0: number
  y1: number
  // where a haplotype runs a node's box right to left; a lane running back
  // under the boxes, as a repeat's does, runs none
  backwards: Span[]
}

interface Shape extends Filled {
  commands: Command[]
  // the hit test's polygon, in tube coordinates
  outline: [number, number][]
}

interface Layer {
  rects: Rect[]
  shapes: Shape[]
}

export interface TubeMapPicture {
  bounds: TubeMapLayout['bounds']
  layers: Layer[]
  nodes: {
    name: string
    commands: Command[]
    x0: number
    x1: number
    y0: number
    y1: number
    notShown?: { bp: number; y: number }
    offReference?: {
      bp: number
      least: number
      // the word for a copy, before its length
      word?: string
      y0: number
      y1: number
    }
  }[]
  mismatches: TubeMapMismatch[]
}

function extentOf(commands: Command[]) {
  let x0 = Infinity
  let x1 = -Infinity
  for (const c of commands) {
    if ('x' in c) {
      x0 = Math.min(x0, c.x)
      x1 = Math.max(x1, c.x)
    }
    if ('x1' in c) {
      x0 = Math.min(x0, c.x1)
      x1 = Math.max(x1, c.x1)
    }
  }
  return { x0, x1 }
}

function shapeOf(
  d: string,
  color: string,
  id: number,
  haplotype: boolean,
  reference: boolean,
) {
  const commands = parsePath(d)
  return {
    commands,
    outline: flattenPath(d, 12),
    color,
    id,
    haplotype,
    reference,
    ...extentOf(commands),
  }
}

// Each track's fill by id: a read takes its strand's palette, a haplotype its
// path's colour
export function trackColors(
  layout: TubeMapLayout,
  pathColors: readonly string[],
): ReadonlyMap<number, string> {
  return new Map(
    layout.tracks.map(track => [
      track.id,
      track.type === 'read' ? readColor(track) : pathColors[track.id]!,
    ]),
  )
}

interface Box extends Span {
  y0: number
  y1: number
}

function boxesOf(layout: TubeMapLayout): Box[] {
  return layout.nodes
    .filter(node => node.order >= 0)
    .map(node => ({
      x0: node.x,
      x1: node.x + node.pixelWidth,
      y0: node.y - node.pad,
      y1: node.y + node.contentHeight + node.pad,
    }))
}

function inBoxes(
  rect: { x0: number; x1: number; y0: number; y1: number },
  boxes: readonly Box[],
) {
  const y = (rect.y0 + rect.y1) / 2
  return boxes
    .filter(b => b.y0 <= y && y <= b.y1 && b.x0 < rect.x1 && rect.x0 < b.x1)
    .map(b => ({ x0: Math.max(b.x0, rect.x0), x1: Math.min(b.x1, rect.x1) }))
}

function layerOf(
  layout: TubeMapLayout,
  type: TrackType,
  colors: ReadonlyMap<number, string>,
  referenceIds: ReadonlySet<number>,
  gapWidth: number | undefined,
  boxes: readonly Box[],
): Layer {
  const { shapes } = layout
  const haplotype = type === 'haplotype'
  const colorOf = (s: { id: number }) => colors.get(s.id)!
  const isReference = (s: { id: number }) => haplotype && referenceIds.has(s.id)
  const rects = shapes.rectangles
    .filter(r => r.type === type)
    .map(r => {
      const rect = {
        color: colorOf(r),
        id: r.id,
        haplotype,
        reference: isReference(r),
        x0: r.xStart,
        x1: r.xEnd + 1,
        y0: r.yStart,
        y1: r.yEnd + 1,
      }
      return {
        ...rect,
        backwards: haplotype && r.reverse === true ? inBoxes(rect, boxes) : [],
      }
    })
  const curves = curvePaths(shapes.curves, type, { gapWidth }).map(c =>
    shapeOf(c.path!, colorOf(c), c.id, haplotype, isReference(c)),
  )
  const turns = shapes.turns
    .filter(t => t.type === type)
    .map(t => shapeOf(t.path, colorOf(t), t.id, haplotype, isReference(t)))
  return { rects, shapes: [...curves, ...turns] }
}

// The track ids of the reference's paths: a path's track id is its index
function referenceTrackIds(graph: TubeMapDrawing['graph'] | undefined) {
  const ids = new Set<number>()
  const name = graph && referenceWalkName(graph)
  graph?.paths?.forEach((path, i) => {
    if (pathOrigin(path.name).name === name) {
      ids.add(i)
    }
  })
  return ids
}

/**
 * A tube map's shapes, for `drawTubeMap`: a tube map does not go through
 * `buildGeometry`
 *
 * Everything a frame needs that does not depend on the transform
 *
 * @category Drawing to a canvas
 */
export function tubeMapPicture({
  layout,
  pathColors,
  graph,
  columns,
  arrows = true,
}: Pick<TubeMapDrawing, 'layout' | 'pathColors'> &
  Partial<
    Pick<TubeMapDrawing, 'graph' | 'columns' | 'arrows'>
  >): TubeMapPicture {
  const colors = trackColors(layout, pathColors)
  const referenceIds = referenceTrackIds(graph)
  // the reference axis draws a gap at most this wide (warp.ts)
  const gapWidth = columns ? MAX_GAP_PX : undefined
  const placeholders = new Map(
    (graph?.nodes ?? []).flatMap(node =>
      node.placeholder ? [[node.id, node.length] as const] : [],
    ),
  )
  const offReference = new Map(
    (graph?.nodes ?? []).flatMap(node =>
      isOffReference(node) ? [[node.id, node] as const] : [],
    ),
  )
  const nodes: TubeMapPicture['nodes'] = []
  // the boxes a backwards stretch draws heads in, none where arrows are off
  const boxes = arrows ? boxesOf(layout) : []
  layout.nodes.forEach(node => {
    if (node.order >= 0) {
      const commands = parsePath(nodeOutlinePath(node))
      const bp = placeholders.get(node.name)
      const own = offReference.get(node.name)
      nodes.push({
        name: node.name,
        commands,
        ...extentOf(commands),
        y0: node.y - node.pad,
        y1: node.y + node.contentHeight + node.pad,
        ...(bp === undefined
          ? {}
          : { notShown: { bp, y: node.y + node.contentHeight / 2 } }),
        ...(own === undefined
          ? {}
          : {
              offReference: {
                bp: own.length,
                least: own.lengthSpan?.least ?? own.length,
                ...(own.copyOf
                  ? {
                      word: own.copyOf.reversed
                        ? 'reversed'
                        : own.copyOf.moved
                          ? 'moved'
                          : 'copy',
                    }
                  : {}),
                y0: node.y - node.pad,
                y1: node.y + node.contentHeight + node.pad,
              },
            }),
      })
    }
  })
  return {
    bounds: layout.bounds,
    layers: [
      layerOf(layout, 'haplotype', colors, referenceIds, gapWidth, boxes),
      layerOf(layout, 'read', colors, referenceIds, gapWidth, boxes),
    ],
    nodes,
    mismatches: tubeMapMismatches(layout),
  }
}

function trace(
  ctx: TubeMapContext,
  commands: Command[],
  x: (tx: number) => number,
  y: (ty: number) => number,
) {
  let cx = 0
  let cy = 0
  for (const c of commands) {
    switch (c.op) {
      case 'M':
        cx = c.x
        cy = c.y
        ctx.moveTo(x(cx), y(cy))
        break
      case 'L':
        cx = c.x
        cy = c.y
        ctx.lineTo(x(cx), y(cy))
        break
      case 'H':
        cx = c.x
        ctx.lineTo(x(cx), y(cy))
        break
      case 'V':
        cy = c.y
        ctx.lineTo(x(cx), y(cy))
        break
      case 'Q':
        cx = c.x
        cy = c.y
        ctx.quadraticCurveTo(x(c.x1), y(c.y1), x(cx), y(cy))
        break
      case 'C':
        cx = c.x
        cy = c.y
        ctx.bezierCurveTo(x(c.x1), y(c.y1), x(c.x2), y(c.y2), x(cx), y(cy))
        break
      case 'Z':
        ctx.closePath()
        break
    }
  }
}

export interface TubeMapFrame extends TubeMapTransform {
  width: number
  highlightNode?: string | null
  darkMode?: boolean
  // a haplotype tube's colour by track id, where it is not the layout's
  tubeColors?: readonly string[]
  // a box's tint by node name; a box with none is clear
  nodeColors?: ReadonlyMap<string, string>
}

const byColor = <T extends Filled>(items: T[]) =>
  [...groupBy(items, item => item.color).values()].flat()

const paintOrders = weakMemo<Layer, Layer>()

// A layer's items in the order they are painted, later over earlier: those
// of one colour together, the colours in the order each first appears. The
// order is the layout's alone, so neither a restyle nor what is on screen
// changes which of two crossing tubes covers the other, and the pointer can
// name the one on top.
function paintOrder(layer: Layer) {
  return paintOrders(layer, [layer.rects, layer.shapes], () => ({
    rects: byColor(layer.rects),
    shapes: byColor(layer.shapes),
  }))
}

// One fill per run of a colour, since a fill per shape costs a draw call each
function fillRuns<T extends Filled>(
  ctx: TubeMapContext,
  items: T[],
  visible: (item: T) => boolean,
  colorOf: (item: T) => string,
  addTo: (item: T) => void,
) {
  let open: string | undefined
  for (const item of items) {
    if (visible(item)) {
      const color = colorOf(item)
      if (color !== open) {
        if (open !== undefined) {
          ctx.fill()
        }
        ctx.fillStyle = color
        ctx.beginPath()
        open = color
      }
      addTo(item)
    }
  }
  if (open !== undefined) {
    ctx.fill()
  }
}

// Zoomed out, a box is a few px of outline and a cut's boxes ink over the
// tubes between them, so an outline fades as its box narrows
const FULL_OUTLINE_PX = 12
const MIN_OUTLINE_ALPHA = 0.15
// fainter ink is no colour a canvas holds
const LEAST_ALPHA = 1 / 255

function outlineAlpha(screenWidth: number) {
  return Math.max(MIN_OUTLINE_ALPHA, Math.min(1, screenWidth / FULL_OUTLINE_PX))
}

type NodeBox = TubeMapPicture['nodes'][number]

const orderMemo = weakMemo<
  readonly NodeBox[],
  { sorted: NodeBox[]; rows: ReturnType<typeof sortRows> }
>()

// A frame's x only ever rises and its y never turns back, so both orders hold in
// every one
function acrossTheMap(nodes: readonly NodeBox[]) {
  return orderMemo(nodes, [], () => {
    const sorted = [...nodes].sort((a, b) => a.x0 + a.x1 - (b.x0 + b.x1))
    return { sorted, rows: sortRows(sorted) }
  })
}

// The opacity of each outline that is fainter than its box's width alone makes
// it. Boxes narrower than a full outline fade further where they crowd: at 15%
// each, thousands of them over a 160 kb cut made black bands.
function crowdedOutlines(
  nodes: readonly NodeBox[],
  { x, y, width }: TubeMapFrame,
  lineWidth: number,
) {
  const { sorted, rows } = acrossTheMap(nodes)
  const boxes: (Mark & { node: NodeBox; alpha: number })[] = []
  const at: number[] = []
  sorted.forEach((node, i) => {
    const left = x(node.x0)
    const right = x(node.x1)
    // as far past the pane as a box in it can be crowded from
    if (
      right - left < FULL_OUTLINE_PX &&
      right >= -FULL_OUTLINE_PX * 2 &&
      left <= width + FULL_OUTLINE_PX * 2
    ) {
      at.push(i)
      boxes.push({
        node,
        alpha: outlineAlpha(right - left),
        px: (left + right) / 2,
        ink: 2 * lineWidth,
      })
    }
  })
  const crowded = crowdedBoxAlphas(boxes, rowsOnScreen(rows, y, at))
  return new Map(
    boxes.map(({ node, alpha }, i) => [node, Math.min(alpha, crowded[i]!)]),
  )
}

// What the tube map draws with: a 2D canvas, or anything that takes the same
// calls
export type TubeMapContext = Pick<
  CanvasRenderingContext2D,
  | 'beginPath'
  | 'bezierCurveTo'
  | 'closePath'
  | 'fill'
  | 'fillStyle'
  | 'fillText'
  | 'font'
  | 'globalAlpha'
  | 'lineTo'
  | 'lineWidth'
  | 'moveTo'
  | 'quadraticCurveTo'
  | 'rect'
  | 'stroke'
  | 'strokeStyle'
  | 'strokeText'
  | 'textAlign'
  | 'textBaseline'
> & { measureText: (text: string) => { width: number } }

// A tinted box lets the tubes through it show, as the clear box's wash does
const NODE_TINT_ALPHA = 0.55
const HOLLOW_FILL = 'rgba(244,244,244,0.6)'
const HOLLOW_DARK_FILL = 'rgba(90,90,90,0.5)'
const CAPTION_PAD_PX = 8

// A box standing for steps the cut did not load says so in its own words,
// shortened to what fits inside it
export function notShownCaption(
  bp: number,
  widthPx: number,
  textPx: (text: string) => number,
) {
  return [hollowMarkText(bp), LENGTH_ONLY_TEXT].find(
    text => textPx(text) + CAPTION_PAD_PX <= widthPx,
  )
}

const CAPTION_FONT_PX = 11
const CAPTION_LINE_PX = 14

export function lengthCaption(
  bp: number,
  box: { width: number; height: number },
  textPx: (text: string) => number,
  least = bp,
  word?: string,
) {
  const length = formatBpSpan(least, bp)
  return box.height >= CAPTION_LINE_PX
    ? [
        ...(word === undefined ? [] : [`${word}, ${length}`, word]),
        length,
      ].find(text => textPx(text) + CAPTION_PAD_PX <= box.width)
    : undefined
}

function drawCaptions(
  ctx: TubeMapContext,
  picture: TubeMapPicture,
  { x, y, width, darkMode }: TubeMapFrame,
) {
  ctx.font = `${CAPTION_FONT_PX}px sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 3
  ctx.strokeStyle = darkMode ? 'rgb(30, 30, 30)' : '#ffffff'
  ctx.fillStyle = darkMode ? '#e0e0e0' : '#000000'
  const textPx = (caption: string) => ctx.measureText(caption).width
  for (const { x0, x1, notShown, offReference } of picture.nodes) {
    const left = x(x0)
    const right = x(x1)
    if (right >= 0 && left <= width) {
      const caption = notShown
        ? {
            text: notShownCaption(notShown.bp, right - left, textPx),
            cy: y(notShown.y),
          }
        : offReference
          ? {
              text: lengthCaption(
                offReference.bp,
                {
                  width: right - left,
                  height: y(offReference.y1) - y(offReference.y0),
                },
                textPx,
                offReference.least,
                offReference.word,
              ),
              cy: (y(offReference.y0) + y(offReference.y1)) / 2,
            }
          : undefined
      if (caption?.text) {
        const cx = (left + right) / 2
        ctx.strokeText(caption.text, cx, caption.cy)
        ctx.fillText(caption.text, cx, caption.cy)
      }
    }
  }
}

/**
 * Draws a `tubeMapPicture` to a canvas in a frame
 *
 * @category Drawing to a canvas
 */
export function drawTubeMap(
  ctx: TubeMapContext,
  picture: TubeMapPicture,
  frame: TubeMapFrame,
) {
  const { x, y, width } = frame
  const visible = (item: { x0: number; x1: number }) =>
    x(item.x1) >= 0 && x(item.x0) <= width
  const colorOf = (item: Filled) =>
    (item.haplotype ? frame.tubeColors?.[item.id] : undefined) ?? item.color
  ctx.globalAlpha = 1
  for (const layer of picture.layers) {
    const { rects, shapes } = paintOrder(layer)
    for (const reference of [false, true]) {
      const inPass = (item: Filled) => item.reference === reference
      fillRuns(
        ctx,
        rects,
        r => inPass(r) && visible(r),
        colorOf,
        r => {
          const left = x(r.x0)
          const top = y(r.y0)
          ctx.rect(left, top, x(r.x1) - left, y(r.y1) - top)
        },
      )
      fillRuns(
        ctx,
        shapes,
        s => inPass(s) && visible(s),
        colorOf,
        s => {
          trace(ctx, s.commands, x, y)
        },
      )
    }
  }
  const stroke = frame.darkMode ? '#d0d0d0' : '#000000'
  const fill = frame.darkMode ? 'rgba(40,40,40,0.4)' : 'rgba(255,255,255,0.4)'
  const hollowFill = frame.darkMode ? HOLLOW_DARK_FILL : HOLLOW_FILL
  ctx.lineWidth = outlineWidth(frame)
  const outlines = crowdedOutlines(picture.nodes, frame, outlineWidth(frame))
  for (const node of picture.nodes) {
    if (visible(node) && node.name !== frame.highlightNode) {
      ctx.beginPath()
      trace(ctx, node.commands, x, y)
      const tint = frame.nodeColors?.get(node.name)
      ctx.fillStyle = node.notShown ? hollowFill : (tint ?? fill)
      ctx.strokeStyle = node.notShown ? NOT_LOADED_CSS : stroke
      ctx.globalAlpha = tint && !node.notShown ? NODE_TINT_ALPHA : 1
      ctx.fill()
      const alpha = outlines.get(node) ?? outlineAlpha(x(node.x1) - x(node.x0))
      if (alpha >= LEAST_ALPHA) {
        ctx.globalAlpha = alpha
        ctx.stroke()
      }
      ctx.globalAlpha = 1
    }
  }
  for (const layer of picture.layers) {
    drawBackwardsHeads(ctx, layer.rects, frame, colorOf)
  }
  drawCaptions(ctx, picture, frame)
  drawTubeMapHighlight(ctx, picture, frame)
  drawMismatches(ctx, picture.mismatches, frame)
}

// Without heads, a walk running a node backwards reads as a detour round it.
// They go over the boxes, whose wash would grey them, in black or white
// against their tube, faded as it is.
export function backwardsHeadInk(tube: string) {
  const ink = cssAbgr(tube)
  return ink === undefined
    ? 'rgba(0,0,0,0.6)'
    : abgrToCssRgba(fadeAbgr(laneHeadInk(ink, true), abgrAlpha(ink) / 255))
}

// Only the heads that land in the pane are made, so a long inversion zoomed
// deep costs what the pane shows.
export function backwardsHeads(
  rect: { x0: number; x1: number; y0: number; y1: number },
  { x, y, width }: Pick<TubeMapFrame, 'x' | 'y' | 'width'>,
) {
  const left = x(rect.x0)
  const right = x(rect.x1)
  const top = y(rect.y0)
  const bottom = y(rect.y1)
  const halfWidth = Math.min(bottom - top, LANE_HEAD_MIN_PX * 2) * 0.35
  const length = 2 * halfWidth * LANE_HEAD_LENGTH
  const run = right - left
  const count =
    bottom - top >= LANE_HEAD_MIN_PX && run >= 2 * length
      ? Math.max(1, Math.floor(run / LANE_HEAD_SPACING_PX))
      : 0
  const step = count > 0 ? run / count : Infinity
  const first = Math.max(0, Math.ceil((-length / 2 - left) / step - 0.5))
  const last = Math.min(
    count - 1,
    Math.floor((width + length / 2 - left) / step - 0.5),
  )
  const cy = (top + bottom) / 2
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => {
    const tip = left + (first + i + 0.5) * step - length / 2
    return [
      { x: tip, y: cy },
      { x: tip + length, y: cy - halfWidth },
      { x: tip + length * (1 - ARROW_NOTCH), y: cy },
      { x: tip + length, y: cy + halfWidth },
    ]
  })
}

// Whether the frame shows a head, for a key that names only what is drawn
export function drawsBackwardsHeads(
  picture: TubeMapPicture,
  frame: Pick<TubeMapFrame, 'x' | 'y' | 'width'>,
) {
  return picture.layers.some(layer =>
    layer.rects.some(rect =>
      rect.backwards.some(
        span => backwardsHeads({ ...rect, ...span }, frame).length > 0,
      ),
    ),
  )
}

function drawBackwardsHeads(
  ctx: TubeMapContext,
  rects: readonly Rect[],
  frame: TubeMapFrame,
  colorOf: (item: Filled) => string,
) {
  const byInk = groupBy(
    rects.flatMap(rect =>
      rect.backwards.flatMap(span =>
        backwardsHeads({ ...rect, ...span }, frame).map(head => ({
          ink: backwardsHeadInk(colorOf(rect)),
          head,
        })),
      ),
    ),
    h => h.ink,
  )
  for (const [ink, heads] of byInk) {
    ctx.fillStyle = ink
    ctx.beginPath()
    for (const { head } of heads) {
      head.forEach((p, i) => {
        if (i === 0) {
          ctx.moveTo(p.x, p.y)
        } else {
          ctx.lineTo(p.x, p.y)
        }
      })
      ctx.closePath()
    }
    ctx.fill()
  }
}

function outlineWidth(frame: TubeMapFrame) {
  return 2 * Math.max(0.25, Math.min(1, frame.yScale))
}

// The lit box alone, for a hover layer over a tube map drawn without it
export function drawTubeMapHighlight(
  ctx: TubeMapContext,
  picture: TubeMapPicture,
  frame: TubeMapFrame,
) {
  const node = frame.highlightNode
    ? picture.nodes.find(n => n.name === frame.highlightNode)
    : undefined
  if (node) {
    ctx.beginPath()
    trace(ctx, node.commands, frame.x, frame.y)
    ctx.globalAlpha = 1
    ctx.lineWidth = outlineWidth(frame)
    ctx.fillStyle = 'rgba(255,192,203,0.5)'
    ctx.strokeStyle = '#ff0000'
    ctx.fill()
    ctx.stroke()
  }
}

// sequenceTubeMap's marks, which it draws at 12px and hides once zoomed out
// below half size
const MISMATCH_FONT_PX = 12
const MIN_MISMATCH_FONT_PX = 6

export function mismatchesLegible(yScale: number) {
  return MISMATCH_FONT_PX * yScale >= MIN_MISMATCH_FONT_PX
}

export function mismatchOnScreen(
  m: TubeMapMismatch,
  { x, width }: Pick<TubeMapFrame, 'x' | 'width'>,
) {
  const [x0, x1] = m.kind === 'insertion' ? [m.x, m.x] : [m.x0, m.x1]
  return x(x1) >= 0 && x(x0) <= width
}

function drawMismatches(
  ctx: TubeMapContext,
  marks: readonly TubeMapMismatch[],
  frame: TubeMapFrame,
) {
  const { x, y, yScale, darkMode } = frame
  if (!mismatchesLegible(yScale) || marks.length === 0) {
    return
  }
  const fontPx = MISMATCH_FONT_PX * yScale
  ctx.fillStyle = 'grey'
  ctx.beginPath()
  for (const m of marks) {
    if (m.kind === 'deletion' && mismatchOnScreen(m, frame)) {
      const left = x(m.x0)
      const top = y(m.y)
      ctx.rect(left, top, x(m.x1) - left, y(m.y + m.height) - top)
    }
  }
  ctx.fill()
  ctx.font = `${fontPx}px monospace`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = darkMode ? '#ffffff' : '#000000'
  for (const m of marks) {
    if (!mismatchOnScreen(m, frame)) {
      continue
    }
    if (m.kind === 'substitution') {
      ctx.fillText(m.seq, x(m.x0) + 1, y(m.y + m.height))
    } else if (m.kind === 'insertion') {
      ctx.fillText('*', x(m.x) - 3, y(m.y + m.height))
    }
  }
}

function inside(points: [number, number][], sx: number, sy: number) {
  let hit = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i]!
    const [xj, yj] = points[j]!
    if (yi > sy !== yj > sy && sx < ((xj - xi) * (sy - yi)) / (yj - yi) + xi) {
      hit = !hit
    }
  }
  return hit
}

// The track whose tube is painted on top at a screen point: reads over
// haplotypes, the reference over other tubes, lane changes over runs, and of
// two alike the one painted later (paintOrder). A curve is tested against its
// outline, not its bounds, since tubes cross between columns.
export function tubeMapTrackAt(
  picture: TubeMapPicture,
  { x, y }: TubeMapTransform,
  sx: number,
  sy: number,
) {
  const onRect = (r: Rect) =>
    x(r.x0) <= sx && sx <= x(r.x1) && y(r.y0) <= sy && sy <= y(r.y1)
  const onShape = (s: Shape) =>
    x(s.x0) <= sx &&
    sx <= x(s.x1) &&
    inside(
      s.outline.map(([px, py]) => [x(px), y(py)]),
      sx,
      sy,
    )
  let hit: number | undefined
  for (let l = picture.layers.length - 1; l >= 0 && hit === undefined; l--) {
    const { rects, shapes } = paintOrder(picture.layers[l]!)
    for (const reference of [true, false]) {
      hit ??= (
        shapes.findLast(s => s.reference === reference && onShape(s)) ??
        rects.findLast(r => r.reference === reference && onRect(r))
      )?.id
    }
  }
  return hit
}

// an insertion's star is a point, so the pointer gets a few px either side
const INSERTION_SLOP_PX = 4

// The mismatch mark under a screen point, while the marks are drawn
export function tubeMapMismatchAt(
  picture: TubeMapPicture,
  frame: TubeMapTransform,
  sx: number,
  sy: number,
) {
  const { x, y, yScale } = frame
  return mismatchesLegible(yScale)
    ? picture.mismatches.find(
        m =>
          y(m.y) <= sy &&
          sy <= y(m.y + m.height) &&
          (m.kind === 'insertion'
            ? Math.abs(x(m.x) - sx) <= INSERTION_SLOP_PX
            : x(m.x0) <= sx && sx <= x(m.x1)),
      )
    : undefined
}
