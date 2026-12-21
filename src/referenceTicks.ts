import { drawnAlongStable, isLoadedBackbone } from './anchoredNodes'
import { grown } from './overlayLabels'
import { compareIds } from './util/canonicalOrder'

import type { Box, TakeBox } from './overlayLabels'
import type { GraphNode, NodeSegment } from './types'

// Coordinate ticks along the reference's own nodes, `axis.ticks`: at each
// multiple of an interval, a short tick across the reference where that bp
// lies, interpolated inside the node that holds it, and the coordinate written
// past it as a genome browser's ruler writes it. Where a force or stress layout
// winds the reference about, the ticks say where along it a stretch is, which
// leaves colour free for walks.

export const TICK_INK = '#555'
export const TICK_FONT_PX = 10
// a glyph's advance at TICK_FONT_PX in Helvetica: a digit's, a comma's or
// point's, and the M of a coordinate in Mb
const DIGIT_PX = 5.56
const POINT_PX = 2.78
const M_PX = 8.33
// how far the tick reaches past the edge of the reference's ink
const TICK_LENGTH_PX = 5
// between the tick's end and its label
const TICK_GAP_PX = 2
// the white halo round a label's glyphs
export const TICK_HALO_PX = 3
// what a label's box looks out over for other nodes, so it keeps to the side
// of the reference away from a bubble's alleles where it can
const CLEAR_PX = 6
// how much further out a label may stand, its tick reaching it, where the
// spot by the reference is crowded on both sides; each step costs as much as
// an eighth of the label over ink
const STAND_OFF_PX = 12
const STANDS_OFF = [0, STAND_OFF_PX]
// a ruler of an unstated interval puts at most this many ticks over the span
const MOST_TICKS = 8
// the most ticks tried in one placement, whatever the interval
const MOST_TRIED = 2000

export interface ReferenceTickSpec {
  show?: boolean
  interval?: number
}

// The ruler's interval for a span, as a genome browser picks its major ticks:
// the least of 1, 2 or 5 times a power of ten that puts no more than `most`
// ticks over it, so 3 to 8 of them on the default
export function tickInterval(span: number, most = MOST_TICKS) {
  if (!(span > 0)) {
    return undefined
  }
  let power = 10 ** Math.floor(Math.log10(span / most))
  for (;;) {
    for (const step of [1, 2, 5]) {
      const interval = power * step
      if (interval >= 1 && span / interval <= most) {
        return interval
      }
    }
    power *= 10
  }
}

const grouped = (n: number) => {
  const [whole = '', fraction] = String(n).split('.')
  const digits = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return fraction === undefined ? digits : `${digits}.${fraction}`
}

// A coordinate as JBrowse's ruler writes it at `bpPerPx`: in full with commas,
// `75,080,000`, and in Mb to two places, `75.08M`, from 1000 bp a px
export function tickText(coordinate: number, bpPerPx: number) {
  return bpPerPx >= 1000
    ? `${grouped(+(coordinate / 1_000_000).toFixed(2))}M`
    : grouped(Math.floor(coordinate))
}

export interface TickPoint {
  node: string
  refName: string
  // the 1-based coordinate the tick names; it stands at the start of that
  // base, as a genome browser's ruler puts it
  coordinate: number
  // where on screen, in px, and the reference's direction there, a unit
  // vector
  x: number
  y: number
  dx: number
  dy: number
}

interface Transform {
  scaleX: number
  scaleY: number
  translateX: number
  translateY: number
}

// The point a fraction of the way along a line in screen px, by length, and
// the line's direction there
function along(line: readonly NodeSegment[], fraction: number) {
  let total = 0
  const lengths: number[] = []
  for (let i = 1; i < line.length; i++) {
    const d = Math.hypot(
      line[i]!.x - line[i - 1]!.x,
      line[i]!.y - line[i - 1]!.y,
    )
    lengths.push(d)
    total += d
  }
  if (!(total > 0)) {
    return undefined
  }
  let left = fraction * total
  for (let i = 0; i < lengths.length; i++) {
    const d = lengths[i]!
    if (d > 0 && (left <= d || i === lengths.length - 1)) {
      const a = line[i]!
      const b = line[i + 1]!
      const f = Math.min(1, left / d)
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        dx: (b.x - a.x) / d,
        dy: (b.y - a.y) / d,
      }
    }
    left -= d
  }
  return undefined
}

// Where each multiple of `interval` lies on the reference's drawn nodes, in
// screen px: inside the node whose stretch holds it, as far along its line as
// the bp is into it, from the end the reference reads it from. A node's
// first visit by the reference is the one ticked.
export function referenceTickPoints(
  nodes: readonly GraphNode[],
  nodePositions: Readonly<Record<string, readonly NodeSegment[]>>,
  interval: number,
  t: Transform,
  skip?: (nodeId: string) => boolean,
) {
  const out: TickPoint[] = []
  if (!(interval >= 1)) {
    return out
  }
  for (const node of nodes) {
    const line = nodePositions[node.id]
    if (
      !isLoadedBackbone(node) ||
      !line ||
      line.length < 2 ||
      node.length <= 0 ||
      skip?.(node.id)
    ) {
      continue
    }
    const { start, refName } = node.stable
    const screen = line.map(p => ({
      x: p.x * t.scaleX + t.translateX,
      y: p.y * t.scaleY + t.translateY,
    }))
    const forward = drawnAlongStable(node)
    for (
      let coordinate = Math.ceil((start + 1) / interval) * interval;
      coordinate - 1 < start + node.length;
      coordinate += interval
    ) {
      const into = (coordinate - 1 - start) / node.length
      const at = along(screen, forward ? into : 1 - into)
      if (at) {
        // the direction the reference reads the node in
        out.push({
          node: node.id,
          refName,
          coordinate,
          x: at.x,
          y: at.y,
          dx: forward ? at.dx : -at.dx,
          dy: forward ? at.dy : -at.dy,
        })
      }
      if (out.length >= MOST_TRIED) {
        return out
      }
    }
  }
  return out
}

export interface ReferenceTick {
  node: string
  refName: string
  coordinate: number
  text: string
  // the tick, from the reference's centreline out past its ink
  x1: number
  y1: number
  x2: number
  y2: number
  // the label's anchor: its middle, at its baseline
  x: number
  y: number
  box: Box
}

// How round a multiple is: the ticks a crowd keeps first are those at ten
// times the interval, then five, then two
function roundness(coordinate: number, interval: number) {
  const k = Math.round(coordinate / interval)
  return k % 10 === 0 ? 0 : k % 5 === 0 ? 1 : k % 2 === 0 ? 2 : 3
}

// a tick label's width in px at TICK_FONT_PX
export function textWidth(text: string) {
  let w = 0
  for (const c of text) {
    w += c === ',' || c === '.' ? POINT_PX : c === 'M' ? M_PX : DIGIT_PX
  }
  return w
}

// How much ink a label would cover: the eighths of its box along its text
// with any in them, or a half where ink lies only near it
const INK_SLICES = 8

function inkCost(box: Box, crowded: (box: Box) => boolean) {
  if (!crowded(grown(box, CLEAR_PX))) {
    return 0
  }
  let cost = 0
  const slice = (box.x1 - box.x0) / INK_SLICES
  for (let i = 0; i < INK_SLICES; i++) {
    const x0 = box.x0 + i * slice
    if (crowded({ ...box, x0, x1: x0 + slice })) {
      cost += 1
    }
  }
  return Math.max(cost, 0.5)
}

// The label's box and the tick on one side of the reference
function onSide(
  p: TickPoint,
  nx: number,
  ny: number,
  text: string,
  halfWidth: number,
  extra: number,
) {
  const reach = halfWidth + TICK_LENGTH_PX + extra
  const x2 = p.x + nx * reach
  const y2 = p.y + ny * reach
  const w = textWidth(text) + TICK_HALO_PX
  const h = TICK_FONT_PX + TICK_HALO_PX
  const off = TICK_GAP_PX + (Math.abs(nx) * w) / 2 + (Math.abs(ny) * h) / 2
  const cx = x2 + nx * off
  const cy = y2 + ny * off
  return {
    // from the ink's edge out, so it marks the reference beside its lines
    // rather than crossing the first of them
    tick: { x1: p.x + nx * halfWidth, y1: p.y + ny * halfWidth, x2, y2 },
    x: cx,
    y: cy + TICK_FONT_PX * 0.35,
    box: { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2 },
    path: {
      x0: Math.min(p.x, x2) - 1,
      x1: Math.max(p.x, x2) + 1,
      y0: Math.min(p.y, y2) - 1,
      y1: Math.max(p.y, y2) + 1,
    },
    up: ny < 0 || (ny === 0 && nx > 0),
    extra,
  }
}

// The ticks that stand: each on the side of the reference whose label covers
// no node, upward where both are clear, taken from `take` so no two
// labels overlap, and the round ones first where they crowd. A tick whose
// point is off the pane, or whose label finds no free side, is left out.
export function placeReferenceTicks(
  points: readonly TickPoint[],
  {
    interval,
    bpPerPx,
    halfWidth,
    frame,
    take,
    crowded,
  }: {
    interval: number
    bpPerPx: number
    // half the width of a node's ink, which the tick reaches past
    halfWidth: (node: string) => number
    frame: { width: number; height: number }
    take: TakeBox
    // whether any node's ink lies in a box, the tick's own included: its
    // line stands clear of a label off a straight stretch, and a node the
    // reference winds through or visits twice may lie anywhere
    crowded?: (box: Box) => boolean
  },
) {
  const out: ReferenceTick[] = []
  const ordered = points
    .filter(
      p => p.x >= 0 && p.x <= frame.width && p.y >= 0 && p.y <= frame.height,
    )
    .sort(
      (a, b) =>
        roundness(a.coordinate, interval) - roundness(b.coordinate, interval) ||
        a.coordinate - b.coordinate ||
        compareIds(a.refName, b.refName),
    )
  for (const p of ordered) {
    const text = tickText(p.coordinate, bpPerPx)
    const half = halfWidth(p.node)
    const sides = STANDS_OFF.flatMap(extra => [
      onSide(p, -p.dy, p.dx, text, half, extra),
      onSide(p, p.dy, -p.dx, text, half, extra),
    ])
      .map(side => ({
        side,
        cost:
          (crowded ? inkCost(side.box, crowded) : 0) +
          side.extra / STAND_OFF_PX,
      }))
      .sort((a, b) => a.cost - b.cost || Number(b.side.up) - Number(a.side.up))
    const chosen = sides.find(({ side }) => take(side.box, side.path))?.side
    if (chosen) {
      out.push({
        node: p.node,
        refName: p.refName,
        coordinate: p.coordinate,
        text,
        ...chosen.tick,
        x: chosen.x,
        y: chosen.y,
        box: chosen.box,
      })
    }
  }
  return out.sort(
    (a, b) => compareIds(a.refName, b.refName) || a.coordinate - b.coordinate,
  )
}

// The bp the reference's drawn nodes span on their widest contig
export function drawnReferenceSpan(
  nodes: readonly GraphNode[],
  nodePositions: Readonly<Record<string, readonly NodeSegment[]>>,
) {
  const extent = new Map<string, { start: number; end: number }>()
  for (const node of nodes) {
    if (isLoadedBackbone(node) && nodePositions[node.id]) {
      const { refName, start } = node.stable
      const was = extent.get(refName)
      extent.set(refName, {
        start: Math.min(was?.start ?? start, start),
        end: Math.max(was?.end ?? start, start + node.length),
      })
    }
  }
  let most = 0
  for (const { start, end } of extent.values()) {
    most = Math.max(most, end - start)
  }
  return most
}
