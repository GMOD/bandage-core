// Every label drawn over the graph claims a box in screen px from one
// occupancy, so a label that would land on one already placed, or off the pane,
// is dropped whichever overlay it belongs to. Callers take in priority order.
// A chip is drawn whole or not at all.

export interface Box {
  x0: number
  x1: number
  y0: number
  y1: number
}

export const LABEL_PX = 11
export const LABEL_CHAR_PX = 6.2
export const LABEL_PAD = 4

export interface LabelCandidate<T> {
  item: T
  x: number
  y: number
  text: string
  // how many rows down to try when the spot is taken, for a label that is
  // worth a column beside its neighbours rather than dropping
  stack?: number
  // a shorter text to try where `text` does not fit, such as against the
  // pane's edge
  fallback?: string
  // where to try when no row from `y` is inside the pane and costs nothing,
  // such as above a pin whose node runs on under it; its rows stack away from
  // `y`
  flipY?: number
  // what standing in a box costs the label, in px added to the box's distance
  // from where it would stand: 0 by default, UNFIT where it may stand only
  // for want of any other spot
  cost?: (box: Box) => number
  // how far sideways, in px, the label may move to find a box on a row
  slide?: number
  // where no row from `y` or `flipY` takes it at no cost, the label stands at
  // the cheapest free spot of the pane counted from this point, where that is
  // cheaper than its rows' best: a node, an exon or a reserved box does not
  // drop it, and a crowd of labels drops it once `leaders` labels stand apart
  // from their stacks
  nearest?: { x: number; y: number }
}

export const UNFIT = 1e12

export interface PlacedLabel<T> extends LabelCandidate<T> {
  w: number
}

// Takes a label's box, and the path its leader runs where it has one, both
// or neither; `free` says whether it would take a box, taking nothing
export interface TakeBox {
  (box: Box, path?: Box): boolean
  free: (box: Box) => boolean
}

export function labelWidth(text: string) {
  return text.length * LABEL_CHAR_PX + LABEL_PAD * 2
}

export function overlaps(a: Box, b: Box) {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0
}

interface Frame {
  width: number
  height: number
}

function offFrame(box: Box, frame: Frame) {
  return (
    box.x1 <= 0 ||
    box.x0 >= frame.width ||
    box.y1 <= 0 ||
    box.y0 >= frame.height
  )
}

export function insideFrame(box: Box, frame: Frame) {
  return (
    box.x0 >= 0 &&
    box.x1 <= frame.width &&
    box.y0 >= 0 &&
    box.y1 <= frame.height
  )
}

export function grown(box: Box, by: number) {
  return {
    x0: box.x0 - by,
    x1: box.x1 + by,
    y0: box.y0 - by,
    y1: box.y1 + by,
  }
}

export function occupancy(frame: Frame, reserved: Box[] = []): TakeBox {
  const placed = [...reserved]
  const free = (taken: Box[]) =>
    !offFrame(taken[0]!, frame) &&
    !placed.some(p => taken.some(t => overlaps(p, t)))
  const take = (box: Box, path?: Box) => {
    const taken = path ? [box, path] : [box]
    const took = free(taken)
    if (took) {
      placed.push(...taken)
    }
    return took
  }
  return Object.assign(take, { free: (box: Box) => free([box]) })
}

const SLIDE_STEP_PX = 8

// The sideways moves a label may try on a row, nearest first
function slides(slide: number) {
  const out = [0]
  for (let d = SLIDE_STEP_PX; d < slide; d += SLIDE_STEP_PX) {
    out.push(-d, d)
  }
  if (slide > 0) {
    out.push(-slide, slide)
  }
  return out
}

const ROW_PX = LABEL_PX + LABEL_PAD * 2

// A label w wide centred on x, its text's baseline at y
export const boxAt = (x: number, y: number, w: number) => ({
  x0: x - w / 2,
  x1: x + w / 2,
  y0: y - LABEL_PX - LABEL_PAD,
  y1: y + LABEL_PAD,
})

interface Offset {
  dx: number
  dy: number
  distance: number
}

// Each row up to `rows` up and down, slid either way by up to `slide`, nearest
// first
function offsetsWithin(rows: number, slide: number) {
  const offsets: Offset[] = []
  for (let k = -rows; k <= rows; k++) {
    for (const dx of slides(slide)) {
      offsets.push({ dx, dy: k * ROW_PX, distance: Math.hypot(dx, k * ROW_PX) })
    }
  }
  return offsets.sort((a, b) => a.distance - b.distance)
}

// The pane's offsets, kept while the pane stays the size it was, as every
// frame of a pan asks for them again
let paneOffsets: { rows: number; width: number; offsets: Offset[] } | undefined

function offsetsAcrossPane(rows: number, width: number) {
  if (paneOffsets?.rows !== rows || paneOffsets.width !== width) {
    paneOffsets = { rows, width, offsets: offsetsWithin(rows, width) }
  }
  return paneOffsets.offsets
}

// A row another label took is a crowd, which keeps a dense gene track to one
// lane; a row only a `reserved` box (the key, the strip, the row labels) took
// is not, so a label it refuses still tries above
export function placeLabels<T>(
  candidates: LabelCandidate<T>[],
  frame: Frame,
  take: TakeBox,
  reserved: readonly Box[] = [],
  leaders = 0,
): PlacedLabel<T>[] {
  const out: PlacedLabel<T>[] = []
  let apart = 0
  // the cheapest free spot of these, nearest first, tried for less than
  // `under`: the first of the cheapest, so of two as dear the nearer
  const cheapest = (
    c: LabelCandidate<T>,
    w: number,
    from: { x: number; y: number },
    offsets: readonly Offset[],
    under = Infinity,
  ) => {
    let best: Spot | undefined
    let crowded = false
    for (const { dx, dy, distance } of offsets) {
      if (distance >= (best?.score ?? under)) {
        break
      }
      const x = from.x + dx
      const y = from.y + dy
      const box = boxAt(x, y, w)
      const cost = insideFrame(box, frame) ? (c.cost?.(box) ?? 0) : Infinity
      if (distance + cost < (best?.score ?? under)) {
        if (take.free(box)) {
          best = { x, y, cost, score: distance + cost }
        } else {
          crowded ||= cost < UNFIT && !reserved.some(r => overlaps(r, box))
        }
      }
    }
    return { best, crowded }
  }
  // the label's spot in its stack, rows down from `from` and slides sideways
  // measured alike, so a row's long slide waits for the next row's short one,
  // at less than UNFIT; and whether another label took a spot it could
  // otherwise stand on
  const stackFrom = (
    c: LabelCandidate<T>,
    w: number,
    from: number,
    direction: number,
  ) => {
    const offsets: Offset[] = []
    for (let tries = 0; tries <= (c.stack ?? 0); tries++) {
      const dy = direction * tries * ROW_PX
      if (offFrame(boxAt(c.x, from + dy, w), frame)) {
        break
      }
      for (const dx of slides(c.slide ?? 0)) {
        offsets.push({ dx, dy, distance: Math.hypot(dx, tries * ROW_PX) })
      }
    }
    return cheapest(
      c,
      w,
      { x: c.x, y: from },
      offsets.sort((a, b) => a.distance - b.distance),
      UNFIT,
    )
  }
  // a stack grows away from the nearer edge of the pane. A label moves to flipY
  // when every row costs or the pane refused it, and stays put when another
  // label took one, which keeps a dense gene track to one lane
  const place = (c: LabelCandidate<T>, text: string) => {
    const w = labelWidth(text)
    const first = stackFrom(c, w, c.y, c.y > frame.height / 2 ? -1 : 1)
    const flipped =
      first.best?.cost === 0 || c.flipY === undefined || first.crowded
        ? undefined
        : stackFrom(c, w, c.flipY, c.flipY < c.y ? -1 : 1)
    return {
      best: cheaper(first.best, flipped?.best),
      crowded: first.crowded || flipped?.crowded === true,
      text,
      w,
    }
  }
  const rows = Math.ceil(frame.height / ROW_PX)
  // rows up and down from `nearest` to the pane's edges, nearest first, and
  // of two as near the higher, then the one to the left; slid either way to
  // the pane's edges from a point on the pane, so a spot past a reserved box
  // is found, else as `stackFrom` slides. Points on the pane share one sorted
  // list of offsets, as a slide past the pane's far edge is off it for each
  const nearestFree = (
    c: LabelCandidate<T>,
    w: number,
    from: { x: number; y: number },
    under: number,
  ) => {
    const offsets = insideFrame(
      { x0: from.x, x1: from.x, y0: from.y, y1: from.y },
      frame,
    )
      ? offsetsAcrossPane(rows, frame.width)
      : offsetsWithin(rows, c.slide ?? 0)
    return cheapest(c, w, from, offsets, under).best
  }
  for (const c of candidates) {
    const full = place(c, c.text)
    const short =
      full.best?.cost === 0 || c.fallback === undefined
        ? undefined
        : place(c, c.fallback)
    const stacked =
      short?.best && cheaper(full.best, short.best) === short.best
        ? short
        : full
    const crowded = full.crowded || short?.crowded === true
    const led =
      stacked.best?.cost === 0 ||
      c.nearest === undefined ||
      (crowded && apart >= leaders)
        ? undefined
        : nearestFree(c, full.w, c.nearest, stacked.best?.score ?? Infinity)
    if (led) {
      apart++
    }
    const spot = led ?? stacked.best
    const text = led ? c.text : stacked.text
    if (spot && take(boxAt(spot.x, spot.y, labelWidth(text)))) {
      out.push({ ...c, x: spot.x, y: spot.y, text, w: labelWidth(text) })
    }
  }
  return out
}

interface Spot {
  x: number
  y: number
  cost: number
  score: number
}

const cheaper = (a: Spot | undefined, b: Spot | undefined) =>
  !b || (a && a.score <= b.score) ? a : b
