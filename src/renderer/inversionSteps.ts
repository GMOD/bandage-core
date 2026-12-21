// A step (threads.reversed: step, docs/drawing.md): where the layout holds the
// reference straight, a lit thread that reads a run of reference nodes against
// the reference is lifted off the band over the run, at the run's own length,
// with a few heads the way it reads. The other lit threads keep their lanes,
// with heads beside the step's and just outside the run.
//
// Everything here is in screen px; GeometryBuilder converts to and from layout
// units.

export interface Point {
  x: number
  y: number
}

// A lit lane's line over one node, its points in the order the node is drawn
export interface LanePiece {
  lane: number
  id: string
  points: readonly Point[]
  halfWidth: number
  // the walk reads the node against the order it is drawn
  back: boolean
  // the node's own line, where the lane changes places with its neighbours
  // along the node and so runs less straight than the node does
  centre?: readonly Point[]
}

export interface Line {
  points: readonly Point[]
  halfWidth: number
}

// The lines within NEAR_PX of a box round `of`, found by each line's own box,
// so a run among many is placed against what is round it alone
const NEAR_PX = 200
const boxOf = (points: readonly Point[]) => {
  const box = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  }
  for (const { x, y } of points) {
    box.minX = Math.min(box.minX, x)
    box.maxX = Math.max(box.maxX, x)
    box.minY = Math.min(box.minY, y)
    box.maxY = Math.max(box.maxY, y)
  }
  return box
}
export function nearby<L extends { points: readonly Point[] }>(
  lines: readonly L[],
) {
  const boxes = lines.map(l => boxOf(l.points))
  return (of: readonly Point[]) => {
    const { minX, maxX, minY, maxY } = boxOf(of)
    return lines.filter((_, i) => {
      const b = boxes[i]!
      return (
        b.maxX > minX - NEAR_PX &&
        b.minX < maxX + NEAR_PX &&
        b.maxY > minY - NEAR_PX &&
        b.minY < maxY + NEAR_PX
      )
    })
  }
}

// whether a run with these points is drawn long enough to step: a head's width
export const longEnough = (points: readonly Point[]) => {
  const { minX, maxX, minY, maxY } = boxOf(points)
  return Math.hypot(maxX - minX, maxY - minY) >= STEP_HEAD_PX
}

export interface RunStep {
  // the walk reads the node against the way the reference reads it
  back: boolean
  onReference: boolean
}

// the white between the band, or a gene outline round it, and a step
export const STEP_GAP_PX = 9
// how far along the run a step's side leans, on a run long enough to spare it
const LEAN_PX = 10
// a head's width, the same on every lit thread, and its length
export const STEP_HEAD_PX = 8
// a step longer than this carries two heads
const TWO_HEADS_PX = 300
// how many levels over the band a step tries before it goes under, and how
// far apart they stand: a head's height and a gap, as an unlit inversion's
// lanes do (util/edgeCurves.ts TURN_LEVEL_PX)
const STEP_LEVELS = 3
const STEP_LEVEL_PX = 12
// the white between two threads' steps over one stretch
const BESIDE_GAP_PX = 1.5
// how far apart two runs' ends may lie along the band and be one stretch
export const SAME_STRETCH_PX = 4
// how far outside a run's end a lit thread's head stands, and how much further
// along the next thread's, where the two would touch
const OUTSIDE_PX = 25
const STAGGER_PX = 13
const TRIES = 4
// a run whose nodes' line is longer than its chord by this is not straight
const STRAIGHT = 1.02

/**
 * The maximal runs of a walk's steps that each read a reference node against
 * the way the reference reads it, each within one piece of the walk: the
 * piece's index and its first and last step's. Two runs parted only by steps
 * off the reference are one inversion with a variant inside: neither is a run
 * here. A piece whose first and last reference steps both read it backwards
 * lies the other way on its contig and has no runs.
 */
export function stepRuns(pieces: readonly (readonly RunStep[])[]) {
  const runs: { piece: number; from: number; to: number }[] = []
  pieces.forEach((steps, piece) => {
    const read = steps.filter(step => step.onReference)
    if (read[0]?.back && read.at(-1)?.back) {
      return
    }
    // the runs since the last step reading the reference its way
    let since: (typeof runs)[number][] = []
    let open: (typeof runs)[number] | undefined
    const close = () => {
      if (since.length === 1) {
        runs.push(since[0]!)
      }
      since = []
    }
    steps.forEach((step, i) => {
      if (step.back && step.onReference) {
        if (open) {
          open.to = i
        } else {
          open = { piece, from: i, to: i }
          since.push(open)
        }
      } else {
        open = undefined
        if (step.onReference) {
          close()
        }
      }
    })
    close()
  })
  return runs
}

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
const minus = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y })
const plus = (a: Point, b: Point, k: number) => ({
  x: a.x + b.x * k,
  y: a.y + b.y * k,
})

// the point of segment a-b nearest `p`
function onSegment(p: Point, a: Point, b: Point) {
  const way = minus(b, a)
  const len = dot(way, way)
  const t = len > 0 ? dot(minus(p, a), way) / len : 0
  return plus(a, way, Math.max(0, Math.min(1, t)))
}

const cross = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)

// whether segment a-b, `halfWidth` wide either side, comes within 2 px of
// `line`
function meets(a: Point, b: Point, halfWidth: number, line: Line) {
  const reach = halfWidth + line.halfWidth + 2
  const minX = Math.min(a.x, b.x) - reach
  const maxX = Math.max(a.x, b.x) + reach
  const minY = Math.min(a.y, b.y) - reach
  const maxY = Math.max(a.y, b.y) + reach
  for (let k = 1; k < line.points.length; k++) {
    const c = line.points[k - 1]!
    const d = line.points[k]!
    if (
      Math.max(c.x, d.x) >= minX &&
      Math.min(c.x, d.x) <= maxX &&
      Math.max(c.y, d.y) >= minY &&
      Math.min(c.y, d.y) <= maxY &&
      ((cross(a, b, c) * cross(a, b, d) < 0 &&
        cross(c, d, a) * cross(c, d, b) < 0) ||
        gap(a, onSegment(a, c, d)) < reach ||
        gap(b, onSegment(b, c, d)) < reach ||
        gap(c, onSegment(c, a, b)) < reach ||
        gap(d, onSegment(d, a, b)) < reach)
    ) {
      return true
    }
  }
  return false
}

interface Corner extends Point {
  // how far along the run it stands
  s: number
}

export interface Step {
  lane: number
  // the thread over each of the run's nodes, in the walk's order
  nodes: { id: string; points: Point[] }[]
  halfWidth: number
  // the run's ends in the walk's order and the way it reads
  ends: readonly [Point, Point]
  way: Point
  // the lifted stretch's ends
  top: readonly [Point, Point]
}

// The way a run's nodes lie, where they lie straight. A lane crossing to its
// neighbour's other side moves a few px across the run, which over a short one
// is a large share of its length, so the nodes' own lines are measured and not
// the lane's
function wayOf(run: readonly LanePiece[]) {
  const line = run.flatMap(({ centre, points, back }) => {
    const own = centre ?? points
    return back ? own.toReversed() : own
  })
  const drawn = line.reduce(
    (sum, p, i) => sum + (i > 0 ? gap(line[i - 1]!, p) : 0),
    0,
  )
  const chord = minus(line.at(-1)!, line[0]!)
  const length = Math.hypot(chord.x, chord.y)
  return length > 0 && drawn <= length * STRAIGHT
    ? { x: chord.x / length, y: chord.y / length }
    : undefined
}

/**
 * `run` (one lane's pieces in the walk's order) lifted off the band: up the
 * screen unless a line of `lit` or `unlit` is in the way there and none is
 * below. Undefined where the run's nodes do not lie straight, or a lit line is
 * in the way on both sides
 */
export function stepOver(
  run: readonly LanePiece[],
  lit: readonly Line[],
  unlit: readonly Line[],
  // every lane and node under the run, which the step clears
  band: readonly Line[],
  // a step already standing over this same stretch, another thread's through
  // the one inversion: this one stands beside it, as the two lie side by side
  // along the band, where a level of its own would read as a second inversion
  beside?: Step,
  // the walk starts at the run's first node, or ends at its last: the step
  // has no side there, where no link brings the thread up from the band or
  // takes it back, and stops at its top as the walk does
  open: { first?: boolean; last?: boolean } = {},
): Step | undefined {
  const lines = run.map(p => (p.back ? p.points.toReversed() : p.points))
  const line = lines.flat()
  const first = line[0]
  const last = line.at(-1)
  if (!first || !last) {
    return undefined
  }
  const way = wayOf(run)
  const length = way ? dot(minus(last, first), way) : 0
  if (!way || length <= 0) {
    return undefined
  }
  const left = { x: way.y, y: -way.x }
  const up =
    left.y < 0 || (left.y === 0 && left.x < 0)
      ? left
      : { x: -left.x, y: -left.y }
  const halfWidth = run.reduce((most, p) => Math.max(most, p.halfWidth), 0)
  // a short run's sides stand straight up, so its step is as long as it is
  const lean = Math.max(0, Math.min(LEAN_PX, (length - 2 * STEP_HEAD_PX) / 2))
  // the step's corners `lift` off the band to `side`, its sides `leans` along
  const cornersAt = (side: Point, lift: number, leans: number): Corner[] => {
    const from = open.first ? 0 : leans
    const to = open.last ? length : length - leans
    return [
      ...(open.first ? [] : [{ ...first, s: 0 }]),
      { ...plus(plus(first, way, from), side, lift), s: from },
      { ...plus(plus(first, way, to), side, lift), s: to },
      ...(open.last ? [] : [{ ...last, s: length }]),
    ]
  }
  const topOf = (corners: readonly Corner[]) =>
    [corners[open.first ? 0 : 1]!, corners[open.first ? 1 : 2]!] as const
  // over the band first, further out where a line is in the way there, as an
  // unlit inversion's lanes stack; under it only where every level over is
  // taken, since under the band is where an insertion's loop hangs
  const down = { x: -up.x, y: -up.y }
  const tries = [
    ...Array.from({ length: STEP_LEVELS }, (_, level) => ({ side: up, level })),
    { side: down, level: 0 },
  ].map(({ side, level }) => {
    const edge = band.reduce(
      (far, b) =>
        b.points.reduce(
          (most, p) => Math.max(most, dot(minus(p, first), side) + b.halfWidth),
          far,
        ),
      0,
    )
    const clear = edge + STEP_GAP_PX + halfWidth
    const lift = clear + level * STEP_LEVEL_PX
    // a step over another's stands on straight sides, clear of the lower
    // one's leaning ones
    const leans = level === 0 ? lean : 0
    const corners = cornersAt(side, lift, leans)
    const top = topOf(corners)
    // its sides from the first level up, which a step under it must not lie
    // across: a step nested in a longer one's stretch finds no level over it
    const sides =
      level === 0
        ? []
        : ([
            [plus(first, side, clear), top[0]],
            [plus(last, side, clear), top[1]],
          ] as const)
    return {
      corners,
      top,
      onLit: lit.some(
        l =>
          meets(top[0], top[1], halfWidth, l) ||
          sides.some(([a, b]) => meets(a, b, halfWidth, l)),
      ),
      onUnlit: unlit.some(l => meets(top[0], top[1], halfWidth, l)),
    }
  })
  const together = () => {
    const off = dot(minus(beside!.top[0], first), up)
    const side = off < 0 ? down : up
    const lift = Math.abs(off) + beside!.halfWidth + halfWidth + BESIDE_GAP_PX
    const corners = cornersAt(side, lift, lean)
    return { corners, top: topOf(corners) }
  }
  const chosen = beside
    ? together()
    : (tries.find(t => !t.onLit && !t.onUnlit) ?? tries.find(t => !t.onLit))
  if (!chosen) {
    return undefined
  }
  const { corners, top } = chosen
  // the step cut where one node of the run ends and the next starts
  const at = (s: number) => {
    const k = Math.max(
      1,
      corners.findIndex(c => c.s >= s),
    )
    const a = corners[k - 1]!
    const b = corners[k]!
    const f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0
    return plus(a, minus(b, a), f)
  }
  let s0 = 0
  const nodes = run.map(({ id }, k) => {
    const isLast = k === run.length - 1
    const s1 = isLast
      ? length
      : Math.max(
          s0,
          Math.min(length, dot(minus(lines[k]!.at(-1)!, first), way)),
        )
    const points = [
      ...(k > 0 ? [at(s0)] : []),
      ...corners
        .filter(c => (k > 0 ? c.s > s0 : true) && (isLast ? true : c.s < s1))
        .map(({ x, y }) => ({ x, y })),
      ...(isLast ? [] : [at(s1)]),
    ]
    s0 = s1
    return { id, points }
  })
  return { lane: run[0]!.lane, nodes, halfWidth, ends: [first, last], way, top }
}

export interface StepHead extends Point {
  lane: number
  angle: number
  // on a step, clear of the band
  onStep: boolean
}

// the place on `pieces` nearest `to`, with the way the walk reads there
function nearestOn(pieces: readonly LanePiece[], to: Point) {
  let best: (Point & { angle: number; off: number }) | undefined
  for (const { points, back } of pieces) {
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1]!
      const b = points[k]!
      const p = onSegment(to, a, b)
      const off = gap(p, to)
      if (gap(a, b) > 0 && (!best || off < best.off)) {
        const way = back ? minus(a, b) : minus(b, a)
        best = { ...p, angle: Math.atan2(way.y, way.x), off }
      }
    }
  }
  return best
}

/**
 * The heads of `steps`: one on each, two on a long one, the way its walk reads;
 * and on every other lit lane of `pieces` one straight across from each of
 * those and one just outside each end of the run, the way that lane's walk
 * reads. `pieces` leaves out the lanes the steps carry
 */
export function stepHeads(
  steps: readonly Step[],
  pieces: readonly LanePiece[],
) {
  const heads: StepHead[] = []
  // the head of `lane` at the first place of its own, from `to` on along
  // `way`, that no other lane's head covers; none where two runs side by side
  // ask for the same one
  const add = (
    lane: number,
    own: readonly LanePiece[],
    to: Point,
    way: Point,
  ) => {
    for (let k = 0; k < TRIES; k++) {
      const place = plus(to, way, k * STAGGER_PX)
      const p = nearestOn(own, place)
      // a gap between two nodes holds no lane
      if (!p || Math.abs(dot(minus(p, place), way)) > 1) {
        continue
      }
      if (heads.some(h => h.lane === lane && gap(h, p) < 2.5 * STEP_HEAD_PX)) {
        return
      }
      if (heads.every(h => gap(h, p) > STEP_HEAD_PX)) {
        heads.push({ lane, x: p.x, y: p.y, angle: p.angle, onStep: false })
        return
      }
    }
  }
  const near = nearby(pieces)
  for (const { lane, ends, way, top } of steps) {
    const local = near(ends)
    const lanes = [...new Set(local.map(p => p.lane))].map(
      other => [other, local.filter(p => p.lane === other)] as const,
    )
    const angle = Math.atan2(way.y, way.x)
    const n = gap(top[0], top[1]) > TWO_HEADS_PX ? 2 : 1
    for (let j = 0; j < n; j++) {
      const p = plus(top[0], minus(top[1], top[0]), (j + 0.5) / n)
      heads.push({ lane, ...p, angle, onStep: true })
      const below = plus(ends[0], way, dot(minus(p, ends[0]), way))
      for (const [other, own] of lanes) {
        add(other, own, below, way)
      }
    }
    for (const [end, out] of [
      [ends[0], { x: -way.x, y: -way.y }],
      [ends[1], way],
    ] as const) {
      for (const [other, own] of lanes) {
        add(other, own, plus(end, out, OUTSIDE_PX), out)
      }
    }
  }
  return heads
}

// the key's words for the heads
export const STEP_HEADS_KEY = 'direction each line runs'

// The step already placed over the stretch a run with these ends lies on,
// its ends within SAME_STRETCH_PX of the run's along the way it lies: of
// several, the one farthest off the band, which the next stands beside
export function stepOverSameStretch(
  steps: readonly Step[],
  ends: readonly Point[],
) {
  const off = ({ ends: [a], top, way }: Step) =>
    Math.abs(dot(minus(top[0], a), { x: way.y, y: -way.x }))
  return steps
    .filter(({ ends: [a, b], way }) => {
      const along = (p: Point) => dot(minus(p, a), way)
      const own = ends.map(along)
      const lo = own.reduce((x, y) => Math.min(x, y), Infinity)
      const hi = own.reduce((x, y) => Math.max(x, y), -Infinity)
      const reach = along(b)
      return (
        Math.abs(lo - Math.min(0, reach)) <= SAME_STRETCH_PX &&
        Math.abs(hi - Math.max(0, reach)) <= SAME_STRETCH_PX
      )
    })
    .reduce<Step | undefined>(
      (far, step) => (far && off(far) >= off(step) ? far : step),
      undefined,
    )
}
