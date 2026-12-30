import { segmentMeetsBox } from './util/hitDetection'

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
  // that text only where `text` fits nowhere the label may stand
  fallbackLast?: boolean
  // where the label stands if it can, first to last: the first of these that is
  // free and costs nothing is taken, whatever else is nearer
  first?: (w: number) => readonly { x: number; y: number }[]
  // where to try when no row from `y` is inside the pane and costs nothing,
  // such as above a pin whose node runs on under it; its rows stack away from
  // `y`
  flipY?: number
  // what standing in a box costs the label, in px added to the box's distance
  // from where it would stand, with its leader there: 0 by default, UNFIT
  // where it may stand only for want of any other spot
  cost?: (box: Box, leader?: Leader) => number
  // how far sideways, in px, the label may move to find a box on a row
  slide?: number
  // where no row from `y` or `flipY` takes it at no cost, the label stands at
  // the cheapest free spot of the pane counted from this point, where that is
  // cheaper than its rows' best: a node, an exon or a reserved box does not
  // drop it, and a crowd of labels keeps it within its stack's reach once
  // `leaders` labels stand apart beyond theirs
  nearest?: { x: number; y: number }
  // the line the label's leader runs from a box at baseline (x, y), which no
  // other label may cover nor it cross another
  leader?: (x: number, y: number) => Leader
  // true: the label stands within its stack's reach of `nearest` or nowhere
  near?: boolean
  // how many rows that reach is, where not as many as its stack's
  reach?: number
  // the label's width for a text, labelWidth's unless its chip is drawn
  // otherwise
  width?: (text: string) => number
  // how far, in px, the label stands sideways from another that keeps a gap,
  // where the two share a row: a name's, whose chip has no edge, so two names
  // side by side do not read as one
  gap?: number
}

export interface Leader {
  x1: number
  y1: number
  x2: number
  y2: number
}

export const UNFIT = 1e12
// what a label pays, in px of leader, for each leader its own would cross
const CROSSING_PX = 80
// a leader passing nearer a chip than this grazes it
const GRAZE_PX = 2

export interface PlacedLabel<T> extends LabelCandidate<T> {
  w: number
}

// Takes a label's box, the box its leader's path runs in and the line it
// runs along where it has them, all or none, `gap` px sideways from any other
// box taken with a gap; `free` says whether it would take a box and line,
// taking nothing, and `crossings` how many leaders taken a line crosses
export interface TakeBox {
  (box: Box, path?: Box, leader?: Leader, gap?: number): boolean
  free: (box: Box, leader?: Leader, gap?: number) => boolean
  crossings: (leader: Leader) => number
  taken: () => number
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

const widened = (box: Box, by: number) => ({
  ...box,
  x0: box.x0 - by,
  x1: box.x1 + by,
})

export function grown(box: Box, by: number) {
  return {
    x0: box.x0 - by,
    x1: box.x1 + by,
    y0: box.y0 - by,
    y1: box.y1 + by,
  }
}

// whether a leader runs under a box or along its edge
export const crosses = ({ x1, y1, x2, y2 }: Leader, box: Box) =>
  segmentMeetsBox({ x: x1, y: y1 }, { x: x2, y: y2 }, grown(box, GRAZE_PX))

// A leader may run under or along a label standing over the point it runs to,
// as any leader to that point would, or one whose own leader runs to the same
// point, as both then name what lies there; past any other it would read as
// that label's
const holdsEnd = ({ x2, y2 }: Leader, box: Box) =>
  x2 >= box.x0 && x2 <= box.x1 && y2 >= box.y0 && y2 <= box.y1

const SAME_END_PX = 4

const sameEnd = (a: Leader, b: Leader) =>
  Math.hypot(a.x2 - b.x2, a.y2 - b.y2) <= SAME_END_PX

// which side of the line p a point lies, by the sign
const side = (p: Leader, x: number, y: number) =>
  (p.x2 - p.x1) * (y - p.y1) - (p.y2 - p.y1) * (x - p.x1)

const linesCross = (p: Leader, q: Leader) =>
  side(p, q.x1, q.y1) * side(p, q.x2, q.y2) < 0 &&
  side(q, p.x1, p.y1) * side(q, p.x2, p.y2) < 0

// A leader may cross a reserved box, such as the strip it runs out of, but no
// other label's. Two boxes taken with a gap stand the narrower gap apart
export function occupancy(frame: Frame, reserved: Box[] = []): TakeBox {
  const placed = [...reserved]
  const labels: { box: Box; leader?: Leader }[] = []
  const leaders: Leader[] = []
  const spaced: { box: Box; gap: number }[] = []
  const free = (taken: Box[], leader?: Leader, gap = 0) =>
    !offFrame(taken[0]!, frame) &&
    !placed.some(p => taken.some(t => overlaps(p, t))) &&
    !(
      gap > 0 &&
      spaced.some(s =>
        overlaps(widened(s.box, Math.min(gap, s.gap)), taken[0]!),
      )
    ) &&
    !leaders.some(
      l => !(leader && sameEnd(l, leader)) && taken.some(t => crosses(l, t)),
    ) &&
    !(
      leader &&
      labels.some(
        l =>
          crosses(leader, l.box) &&
          !(l.leader ? sameEnd(leader, l.leader) : holdsEnd(leader, l.box)),
      )
    )
  const take = (box: Box, path?: Box, leader?: Leader, gap = 0) => {
    const taken = path ? [box, path] : [box]
    const took = free(taken, leader, gap)
    if (took) {
      for (const t of taken) {
        placed.push(t)
        labels.push({ box: t, leader })
      }
      if (leader) {
        leaders.push(leader)
      }
      if (gap > 0) {
        spaced.push({ box, gap })
      }
    }
    return took
  }
  return Object.assign(take, {
    free: (box: Box, leader?: Leader, gap?: number) => free([box], leader, gap),
    crossings: (leader: Leader) =>
      leaders.filter(l => linesCross(l, leader)).length,
    taken: () => placed.length,
  })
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

export const ROW_PX = LABEL_PX + LABEL_PAD * 2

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
      const leader = c.leader?.(x, y)
      const cost =
        (insideFrame(box, frame) ? (c.cost?.(box, leader) ?? 0) : Infinity) +
        (leader ? CROSSING_PX * take.crossings(leader) : 0)
      if (distance + cost < (best?.score ?? under)) {
        if (take.free(box, leader, c.gap)) {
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
    const w = (c.width ?? labelWidth)(text)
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
  const firstOf = (c: LabelCandidate<T>, w: number) =>
    c.first?.(w).find(({ x, y }) => {
      const box = boxAt(x, y, w)
      const leader = c.leader?.(x, y)
      return (
        insideFrame(box, frame) &&
        (c.cost?.(box, leader) ?? 0) === 0 &&
        !(leader && take.crossings(leader) > 0) &&
        take.free(box, leader, c.gap)
      )
    })
  const spotOf = (c: LabelCandidate<T>) => {
    const width = (c.width ?? labelWidth)(c.text)
    const first = firstOf(c, width)
    if (first) {
      return { spot: { ...first, cost: 0 }, text: c.text, w: width }
    }
    const full = place(c, c.text)
    const short =
      full.best?.cost === 0 || c.fallback === undefined || c.fallbackLast
        ? undefined
        : place(c, c.fallback)
    const stacked =
      short?.best && cheaper(full.best, short.best) === short.best
        ? short
        : full
    const crowded = full.crowded || short?.crowded === true
    const from = c.nearest
    const led =
      stacked.best?.cost === 0 || !from
        ? undefined
        : nearestFree(
            c,
            full.w,
            from,
            Math.min(
              stacked.best?.score ?? Infinity,
              c.near || (crowded && apart >= leaders)
                ? stackReach(c, from)
                : Infinity,
            ),
          )
    if (
      led &&
      from &&
      Math.hypot(led.x - from.x, led.y - from.y) > stackReach(c, from)
    ) {
      apart++
    }
    const text = led ? c.text : stacked.text
    return {
      spot: led ?? stacked.best,
      text,
      w: (c.width ?? labelWidth)(text),
    }
  }
  for (const c of candidates) {
    const whole = spotOf(c)
    const { spot, text, w } =
      c.fallbackLast &&
      c.fallback !== undefined &&
      !(whole.spot && whole.spot.cost < UNFIT)
        ? spotOf({ ...c, text: c.fallback, fallback: undefined })
        : whole
    if (
      spot &&
      take(
        boxAt(spot.x, spot.y, w),
        undefined,
        c.leader?.(spot.x, spot.y),
        c.gap,
      )
    ) {
      out.push({ ...c, x: spot.x, y: spot.y, text, w })
    }
  }
  return out
}

// How far from `nearest` the label's own stack reaches, within which a spot
// is beside the label's pin rather than apart from it
const stackReach = (
  c: Pick<LabelCandidate<unknown>, 'y' | 'stack' | 'reach' | 'slide'>,
  from: { y: number },
) =>
  Math.hypot(
    c.slide ?? 0,
    Math.abs(c.y - from.y) + (c.reach ?? c.stack ?? 0) * ROW_PX,
  )

interface Spot {
  x: number
  y: number
  cost: number
  score: number
}

const cheaper = (a: Spot | undefined, b: Spot | undefined) =>
  !b || (a && a.score <= b.score) ? a : b
