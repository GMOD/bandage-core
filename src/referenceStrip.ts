import { isBackbone } from './anchoredNodes'
import { panSNSample } from './pansn'
import { isPicked } from './pickedFold'
import { LIFT_BACKDROP_CSS } from './renderer/GeometryBuilder'
import { abgrToCssRgba } from './renderer/colorBits'
import { graphPaint } from './renderer/graphPaint'

import type { ResolvedGraphSpec } from './grammar/spec'
import type { Graph, NodeSegment } from './types'

// A force or ordered drawing inside a linear view has no bp axis, so a strip
// along the top of the track draws each reference segment at its bp there, in
// the colour its node has in the graph below: the reference-position ramp's
// hue, or while walks are lifted a row per walk in its lane's colours, pale
// where that walk skips the segment. The strip leaves the linear view's
// gridlines showing, so each block reads as a feature at its bp, and while the
// blocks on screen are wide enough to read one by one, touching ones alternate
// between two tiers, as a feature track stacks features that would touch:
// under lifted walks, within each walk's row, which is why the strip grows a
// row's height for each walk past the first. A
// base-level cut splits the backbone at every SNP, and tiers there would be a
// barcode that reads as data, so it draws as one band. The lit node's span is
// outlined on the strip, as far as the strip shows it, and the graph outlines
// the node in the same ink. Under threads.mark 'line', where the graph keeps
// its node colours under the walks' lines, the strip keeps its one band as
// drawn with no walk lifted, staggered as that band is, and each lifted walk
// is a thin line of its own under it, in its colour where the walk visits the
// segment and broken where it does not, in the order the walks are lifted.

export const REFERENCE_STRIP_PX = 12
// the gap under the strip the fit leaves the drawing
const STRIP_GAP_PX = 8
// the strip, and the gap under it, with no walk lifted or one
export const REFERENCE_STRIP_ZONE_PX = REFERENCE_STRIP_PX + STRIP_GAP_PX
// a lifted walk's row, two tiers of 4 px, where several are lifted: in 12 px
// shared, two walks' tiers would be 3 px and read as one band
const STRIP_ROW_PX = 8

// a lifted walk's label on its line, over a box of the paper's colour padded
// STRIP_LABEL_PAD_PX all round, so a host's gridlines showing through the
// strip do not strike it through, and the room it leaves at the left
const STRIP_LABEL_PX = 11
const STRIP_LABEL_PAD_PX = 2
const STRIP_LABEL_INSET_PX = 4
// the reference's label on its band
const REFERENCE_LABEL_INK = '#555'
// a lifted walk's line under the band, in the middle of a row of its own as
// tall as its label's box
const STRIP_LINE_PX = 3
const STRIP_LINE_PITCH_PX = STRIP_LABEL_PX + 2 * STRIP_LABEL_PAD_PX
const STRIP_LINE_GAP_PX = (STRIP_LINE_PITCH_PX - STRIP_LINE_PX) / 2

// the height in css px of the rows of blocks, without the walks' lines
const rowsPx = (rows: number) =>
  rows > 1 ? rows * STRIP_ROW_PX : REFERENCE_STRIP_PX

// The strip's height in css px for blocks of `rows` rows, a row per lifted walk:
// 12 px for one, else 8 px a row, each row staggered in two tiers; and under
// them `lines` rows of 15 px, one per lifted walk drawn as a line, with its
// 11 px label at its left end over a box 2 px past it all round
export const referenceStripPx = (rows = 1, { lines = 0 }: StripLines = {}) =>
  rowsPx(rows) + lines * STRIP_LINE_PITCH_PX

// The strip's height and the gap under it that the fit leaves the drawing
export const referenceStripZonePx = (rows = 1, lines: StripLines = {}) =>
  referenceStripPx(rows, lines) + STRIP_GAP_PX

// the lines under the strip's rows, one per lifted walk drawn as a line
export interface StripLines {
  lines?: number
}

// The rows the strip's blocks draw: one per lifted walk, else one
export const stripRows = (blocks: readonly StripBlock[]) =>
  blocks[0]?.colors.length ?? 1

// The lines under the strip's rows: one per lifted walk drawn as a line
export const stripLines = (blocks: readonly StripBlock[]) =>
  blocks[0]?.lines?.length ?? 0

// What the strip writes on each lifted walk's line under threads.mark 'line':
// its walks[].label, else its sample
export const stripLabels = (
  walks: readonly { name: string; label?: string }[] = [],
) => walks.map(w => w.label ?? panSNSample(w.name))

// The top and bottom, in css px, of lifted walk `line`'s line under `rows`
// rows, at whole device pixels
export function stripLineBand(
  line: number,
  rows: number,
  dpr = 1,
): [number, number] {
  // the line's row, and the line in the middle of it
  const top = rowsPx(rows) + line * STRIP_LINE_PITCH_PX + STRIP_LINE_GAP_PX
  return [
    Math.round(top * dpr) / dpr,
    Math.round((top + STRIP_LINE_PX) * dpr) / dpr,
  ]
}

// the average width, in css px, the blocks on screen need to be staggered
const MIN_STAGGER_PX = 12

export interface StripBlock {
  node: string
  bp0: number
  bp1: number
  // top to bottom: a row per lifted walk, else the node's own colour
  colors: string[]
  // pale on some row
  faded: boolean
  // where the ramp paints the block in more than one colour: its flat
  // pieces, as fractions of the block from bp0, each with its rows' colours
  pieces?: StripPiece[]
  // under threads.mark 'line', top to bottom: each lifted walk's line's
  // colour, none where the walk does not visit the segment, and where a
  // line takes more than one colour along it, its flat pieces
  lines?: (string | undefined)[]
  linePieces?: StripLinePiece[]
  // set on a cut whose fold picked a site a column (Graph.variantFold's
  // columnBp): the reference is split at every site kept, not where it is
  // missing, so its blocks are not staggered
  unstaggered?: true
}

export interface StripPiece {
  from: number
  to: number
  colors: string[]
}

export interface StripLinePiece {
  from: number
  to: number
  lines: (string | undefined)[]
}

export function referenceStripBlocks(
  graph: Graph,
  {
    spec,
    walks,
  }: {
    // the resolved spec the graph below is drawn with
    spec: ResolvedGraphSpec
    // the lifted walks' lane colours at the nodes each visits, and along a
    // reference node where a lane takes more than one
    walks?: readonly {
      colors: ReadonlyMap<string, number>
      rampColors?: ReadonlyMap<string, readonly StripRampPiece[]>
    }[]
  },
) {
  const paint = graphPaint(spec, graph)
  const out: StripBlock[] = []
  const lined = !!walks?.length && spec.threads?.mark === 'line'
  // strip.walks.show: false keeps the band alone in the nodes' own colours,
  // with no row or line per lifted walk, whichever way the walks are drawn
  const bandOnly = !!walks?.length && spec.strip?.walks?.show === false
  const flat = isPicked(graph) ? { unstaggered: true as const } : {}
  graph.nodes.forEach(node => {
    if (isBackbone(node) && bandOnly) {
      const pieces = paint.pieces(node).map(({ from, to, color }) => ({
        from,
        to,
        colors: [abgrToCssRgba(color)],
      }))
      out.push({
        node: node.id,
        bp0: node.stable.start,
        bp1: node.stable.start + node.length,
        colors: [abgrToCssRgba(paint.color(node))],
        faded: false,
        ...(pieces.length > 1 ? { pieces } : {}),
        // no line, but still the band's, which its label is written on
        lines: [],
      })
    } else if (isBackbone(node) && lined) {
      const pieces = paint.pieces(node).map(({ from, to, color }) => ({
        from,
        to,
        colors: [abgrToCssRgba(color)],
      }))
      const lines = walks.map(w => {
        const lane = w.colors.get(node.id)
        return lane === undefined ? undefined : abgrToCssRgba(lane)
      })
      const linePieces = laneRampPieces(node.id, walks, lines)
      out.push({
        node: node.id,
        bp0: node.stable.start,
        bp1: node.stable.start + node.length,
        colors: [abgrToCssRgba(paint.color(node))],
        faded: false,
        ...(pieces.length > 1 ? { pieces } : {}),
        ...flat,
        lines,
        ...(linePieces.length > 1
          ? {
              linePieces: linePieces.map(({ from, to, colors }) => ({
                from,
                to,
                lines: colors,
              })),
            }
          : {}),
      })
    } else if (isBackbone(node)) {
      const colors = walks
        ? walks.map(w => {
            const lane = w.colors.get(node.id)
            return lane === undefined ? LIFT_BACKDROP_CSS : abgrToCssRgba(lane)
          })
        : [abgrToCssRgba(paint.color(node))]
      const pieces = walks
        ? laneRampPieces(node.id, walks, colors)
        : paint.pieces(node).map(({ from, to, color }) => ({
            from,
            to,
            colors: [abgrToCssRgba(color)],
          }))
      out.push({
        node: node.id,
        bp0: node.stable.start,
        bp1: node.stable.start + node.length,
        colors,
        faded: colors.includes(LIFT_BACKDROP_CSS),
        ...(pieces.length > 1 ? { pieces } : {}),
        ...flat,
      })
    }
  })
  return out.sort((a, b) => a.bp0 - b.bp0)
}

interface StripRampPiece {
  from: number
  to: number
  color: number
}

// A block's pieces under lanes: where some lane takes more than one colour
// along the node, every row is cut where it is, each lane in its piece's
// colour and the rest in their one colour
function laneRampPieces<C extends string | undefined>(
  node: string,
  walks: readonly {
    rampColors?: ReadonlyMap<string, readonly StripRampPiece[]>
  }[],
  colors: readonly C[],
): { from: number; to: number; colors: (C | string)[] }[] {
  const cut = walks.find(w => w.rampColors?.has(node))?.rampColors?.get(node)
  return (cut ?? []).map(({ from, to }, k) => ({
    from,
    to,
    colors: walks.map((w, row) => {
      const piece = w.rampColors?.get(node)?.[k]
      return piece ? abgrToCssRgba(piece.color) : colors[row]!
    }),
  }))
}

// bp to screen x, as the linear view places it; a reversed block's is negative
export interface BpFrame {
  scale: number
  translateX: number
}

function span(frame: BpFrame, bp0: number, bp1: number): [number, number] {
  const a = bp0 * frame.scale + frame.translateX
  const b = bp1 * frame.scale + frame.translateX
  return a < b ? [a, b] : [b, a]
}

// A SNP's block is a sliver, so the pointer gets a few px either side of one
const HIT_SLOP_PX = 2

// Whether a block drawn pale on some row lies inside the window, so a key
// names the grey only while some shows
export function stripFadedShown(
  blocks: readonly StripBlock[],
  frame: BpFrame,
  width: number,
) {
  return blocks.some(b => {
    const [x0, x1] = span(frame, b.bp0, b.bp1)
    return b.faded && x1 > 0 && x0 < width
  })
}

export function stripBlockAt(
  blocks: readonly StripBlock[],
  frame: BpFrame,
  sx: number,
  sy: number,
) {
  if (
    sy < 0 ||
    sy >
      referenceStripPx(stripRows(blocks), { lines: stripLines(blocks) }) +
        HIT_SLOP_PX
  ) {
    return undefined
  }
  let hit: string | undefined
  let best = HIT_SLOP_PX
  for (const b of blocks) {
    const [x0, x1] = span(frame, b.bp0, b.bp1)
    const dist = Math.max(0, x0 - sx, sx - x1)
    if (dist <= best) {
      best = dist
      hit = b.node
    }
  }
  return hit
}

// Where the graph drew a node, in screen px: the middle of its polyline
export function nodeAnchor(
  segments: readonly NodeSegment[] | undefined,
  toScreen: (p: NodeSegment) => { x: number; y: number },
) {
  const last = (segments?.length ?? 0) - 1
  const a = segments?.[Math.floor(last / 2)]
  const b = segments?.[Math.ceil(last / 2)]
  return a && b
    ? toScreen({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
    : undefined
}

export interface StripLit {
  start: number
  end: number
}

// Each block in whole device pixels, left to right, none sharing a pixel.
// Fractional edges antialias: two opaque neighbours leave a pale seam between
// them and two faded ones a dark seam where they overlap, stripes that read
// as data. A block narrower than a pixel gets its pixel unless a block to its
// left already has it.
export interface StripPixel {
  colors: string[]
  x0: number
  x1: number
  // the tier a staggered strip draws the block in
  tier?: number
  // a block the ramp paints in pieces, each in whole device pixels
  pieces?: { colors: string[]; x0: number; x1: number }[]
  // the lifted walks' lines across the block, and their pieces
  lines?: (string | undefined)[]
  linePieces?: { lines: (string | undefined)[]; x0: number; x1: number }[]
}

// a block's pieces from `from` to `to` of it, in device px
function piecesPx<P extends { from: number; to: number }>(
  frame: BpFrame,
  b: StripBlock,
  pieces: readonly P[] | undefined,
) {
  const bp = b.bp1 - b.bp0
  return pieces?.map(piece => {
    const [p0, p1] = span(frame, b.bp0 + piece.from * bp, b.bp0 + piece.to * bp)
    return { piece, p0, p1 }
  })
}

// pieces in device px cut to the pixels a block claimed, in css px
function cutPieces<P>(
  pieces: readonly { piece: P; px0: number; px1: number }[] | undefined,
  start: number,
  end: number,
  dpr: number,
) {
  return pieces?.flatMap(({ piece, px0, px1 }) => {
    const a = Math.max(px0, start)
    const b = Math.min(px1, end)
    return b > a ? [{ piece, x0: a / dpr, x1: b / dpr }] : []
  })
}

export function stripPixels(
  blocks: readonly StripBlock[],
  frame: BpFrame,
  width: number,
  dpr: number,
  // strip.collapsed: every block in one band
  { collapsed = false }: { collapsed?: boolean } = {},
): StripPixel[] {
  const placed = blocks
    .map(b => {
      const [x0, x1] = span(frame, b.bp0, b.bp1)
      const px0 = Math.round(x0 * dpr)
      const toPx = <P>(
        pieces: { piece: P; p0: number; p1: number }[] | undefined,
      ) =>
        pieces?.map(({ piece, p0, p1 }) => ({
          piece,
          px0: Math.round(p0 * dpr),
          px1: Math.round(p1 * dpr),
        }))
      return {
        colors: b.colors,
        lines: b.lines,
        x0,
        px0,
        px1: Math.max(Math.round(x1 * dpr), px0 + 1),
        pieces: toPx(piecesPx(frame, b, b.pieces)),
        linePieces: toPx(piecesPx(frame, b, b.linePieces)),
      }
    })
    .filter(b => b.px1 > 0 && b.px0 < width * dpr)
    .sort((a, b) => a.x0 - b.x0)
  const out: StripPixel[] = []
  let claimed = -Infinity
  // where each tier's last block ends, in device px
  const tierEnds = [-Infinity, -Infinity]
  for (const { colors, lines, px0, px1, pieces, linePieces } of placed) {
    const start = Math.max(px0, claimed)
    if (px1 > start) {
      const tier = tierEnds[0]! < start ? 0 : 1
      tierEnds[tier] = px1
      const cut = cutPieces(pieces, start, px1, dpr)?.map(
        ({ piece, x0, x1 }) => ({ colors: piece.colors, x0, x1 }),
      )
      const lineCut = cutPieces(linePieces, start, px1, dpr)?.map(
        ({ piece, x0, x1 }) => ({ lines: piece.lines, x0, x1 }),
      )
      out.push({
        colors,
        x0: start / dpr,
        x1: px1 / dpr,
        tier,
        ...(cut?.length ? { pieces: cut } : {}),
        ...(lines ? { lines } : {}),
        ...(lineCut?.length ? { linePieces: lineCut } : {}),
      })
      claimed = px1
    }
  }
  const covered = out.length > 0 ? out.at(-1)!.x1 - out[0]!.x0 : 0
  return !collapsed &&
    covered >= out.length * MIN_STAGGER_PX &&
    !blocks.some(b => b.unstaggered)
    ? out
    : out.map(({ tier: _, ...b }) => b)
}

// The ink the strip outlines a lit span in, and the graph its node
export const stripInk = (darkMode?: boolean) =>
  darkMode ? '#ffffff' : '#18181c'

const LIT_PX = 1.5
const LIT_MIN_PX = 3

// A lit span's outline, as the polylines to stroke: over the part of it the
// pane shows, open on a side the pane cuts, so it runs on past the edge there,
// and nothing for a span wholly past an edge
export function litOutline(
  [x0, x1]: readonly [number, number],
  width: number,
  height = REFERENCE_STRIP_PX,
) {
  const cutLeft = x0 < 0
  const cutRight = x1 > width
  const v0 = Math.max(x0, 0)
  const v1 = Math.min(x1, width)
  const top = LIT_PX / 2
  const bottom = height - LIT_PX / 2
  const w = Math.max(v1 - v0, LIT_MIN_PX)
  const left = cutRight ? v1 - w : cutLeft ? v0 : (v0 + v1) / 2 - w / 2
  const right = left + w
  return v1 >= v0
    ? cutRight
      ? [
          [
            ...(cutLeft ? [] : [{ x: left, y: bottom }]),
            { x: left, y: top },
            { x: right, y: top },
          ],
          [
            { x: right, y: bottom },
            { x: left, y: bottom },
          ],
        ]
      : [
          [
            ...(cutLeft ? [] : [{ x: left, y: bottom }]),
            { x: left, y: top },
            { x: right, y: top },
            { x: right, y: bottom },
            { x: left, y: bottom },
          ],
        ]
    : []
}

// Rows split the strip's height at whole device pixels, as blocks split its
// width
function rowEdge(row: number, rows: number, height: number, dpr: number) {
  return Math.round((row * height * dpr) / rows) / dpr
}

// The band, top and bottom in css px, that row `row` of `rows` draws a block
// in: the whole row, or under a stagger the half of it the block's tier takes,
// so every walk's row steps where the blocks touch, as one strip does
export function stripBand(
  row: number,
  rows: number,
  tier: number | undefined,
  dpr = 1,
): [number, number] {
  const height = referenceStripPx(rows)
  return tier === undefined
    ? [rowEdge(row, rows, height, dpr), rowEdge(row + 1, rows, height, dpr)]
    : [
        rowEdge(row * 2 + tier, rows * 2, height, dpr),
        rowEdge(row * 2 + tier + 1, rows * 2, height, dpr),
      ]
}

export function drawReferenceStrip(
  ctx: CanvasRenderingContext2D,
  blocks: readonly StripBlock[],
  frame: BpFrame,
  {
    width,
    lit,
    darkMode,
    dpr = 1,
    labels,
    referenceLabel,
    collapsed,
  }: {
    width: number
    lit?: StripLit
    darkMode?: boolean
    dpr?: number
    // under threads.mark 'line', what each lifted walk's line is labelled
    // at its left end, stripLabels'
    labels?: readonly string[]
    // under threads.mark 'line', what the reference's band is labelled at
    // its left end, stripReferenceLabel's
    referenceLabel?: string
    // strip.collapsed: every block in one band
    collapsed?: boolean
  },
) {
  const ink = stripInk(darkMode)
  const rows = stripRows(blocks)
  const lines = { lines: stripLines(blocks) }
  ctx.clearRect(0, 0, width, referenceStripZonePx(rows, lines))
  // each line's colour where it first shows, which its label is written in
  const firstInk: (string | undefined)[] = []
  for (const b of stripPixels(blocks, frame, width, dpr, { collapsed })) {
    // a row per lifted walk, each in the block's tier where it has one
    for (const piece of b.pieces ?? [b]) {
      piece.colors.forEach((color, row) => {
        const [y0, y1] = stripBand(row, piece.colors.length, b.tier, dpr)
        ctx.fillStyle = color
        ctx.fillRect(piece.x0, y0, piece.x1 - piece.x0, y1 - y0)
      })
    }
    // under them a line per lifted walk, unstaggered, so a walk's line runs
    // on unbroken over the segments it visits
    const { lines: own } = b
    for (const piece of b.linePieces ?? (own ? [{ ...b, lines: own }] : [])) {
      piece.lines.forEach((color, line) => {
        if (color !== undefined) {
          firstInk[line] ??= color
          const [y0, y1] = stripLineBand(line, rows, dpr)
          ctx.fillStyle = color
          ctx.fillRect(piece.x0, y0, piece.x1 - piece.x0, y1 - y0)
        }
      })
    }
  }
  // the band's label first, so the first line's box lies over the foot of
  // the band's; under strip.walks.show false, the band's alone
  if (blocks[0]?.lines && referenceLabel) {
    labelBand(ctx, referenceLabel, { rows, width, darkMode })
  }
  if (lines.lines > 0 && labels) {
    labelLines(ctx, labels.slice(0, lines.lines), firstInk, {
      rows,
      width,
      darkMode,
    })
  }
  if (lit) {
    ctx.strokeStyle = ink
    ctx.lineWidth = LIT_PX
    ctx.beginPath()
    for (const line of litOutline(
      span(frame, lit.start, lit.end),
      width,
      referenceStripPx(rows, lines),
    )) {
      line.forEach(({ x, y }, i) => {
        if (i === 0) {
          ctx.moveTo(x, y)
        } else {
          ctx.lineTo(x, y)
        }
      })
    }
    ctx.stroke()
  }
}

// Each lifted walk's label at the left end of its line, in the line's colour
// over a box of the paper's colour, so the strip keys the lines and a host's
// gridlines under the strip do not cross it; one the strip has no room for is
// left out
// The reference's band labelled at its left end as a walk's line is, in a
// dark grey, at the middle of the band's rows
function labelBand(
  ctx: CanvasRenderingContext2D,
  text: string,
  {
    rows,
    width,
    darkMode,
  }: { rows: number; width: number; darkMode?: boolean },
) {
  ctx.save()
  ctx.font = `${STRIP_LABEL_PX}px sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const w = ctx.measureText(text).width
  if (w + 2 * STRIP_LABEL_INSET_PX <= width) {
    const y = rowsPx(rows) / 2
    ctx.fillStyle = darkMode ? 'rgb(30, 30, 30)' : '#ffffff'
    ctx.fillRect(
      STRIP_LABEL_INSET_PX - STRIP_LABEL_PAD_PX,
      y - STRIP_LINE_PITCH_PX / 2,
      w + 2 * STRIP_LABEL_PAD_PX,
      STRIP_LINE_PITCH_PX,
    )
    ctx.fillStyle = darkMode ? '#bbb' : REFERENCE_LABEL_INK
    ctx.fillText(text, STRIP_LABEL_INSET_PX, y)
  }
  ctx.restore()
}

function labelLines(
  ctx: CanvasRenderingContext2D,
  labels: readonly string[],
  inks: readonly (string | undefined)[],
  {
    rows,
    width,
    darkMode,
  }: { rows: number; width: number; darkMode?: boolean },
) {
  ctx.save()
  ctx.font = `${STRIP_LABEL_PX}px sans-serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const paper = darkMode ? 'rgb(30, 30, 30)' : '#ffffff'
  labels.forEach((text, line) => {
    const ink = inks[line]
    const [y0, y1] = stripLineBand(line, rows)
    const w = ctx.measureText(text).width
    if (
      ink !== undefined &&
      text !== '' &&
      w + 2 * STRIP_LABEL_INSET_PX <= width
    ) {
      const y = (y0 + y1) / 2
      ctx.fillStyle = paper
      ctx.fillRect(
        STRIP_LABEL_INSET_PX - STRIP_LABEL_PAD_PX,
        y - STRIP_LINE_PITCH_PX / 2,
        w + 2 * STRIP_LABEL_PAD_PX,
        STRIP_LINE_PITCH_PX,
      )
      ctx.fillStyle = ink
      ctx.fillText(text, STRIP_LABEL_INSET_PX, y)
    }
  })
  ctx.restore()
}
