import { linkKey } from '../gfa/linkKey'
import { ownStrand, slideAt } from '../util/geometry'

import type { NodeSegment } from '../types'
import type { LiftedWalk } from '../walkHighlight'
import type { LaneSlide } from './types'

export const THREAD_PX = 2
// a lifted walk's line under threads.mark 'line', over the node it visits;
// the casing in the paper's colour either side of it, so it reads over a
// node of any colour; and the least of the node that shows beside the
// outermost line's casing where the lines lie in threads or counted lanes,
// which pack edge to edge
export const LANE_LINE_PX = 3
export const LINE_CASING_PX = 1.5
export const LINE_RIM_PX = LINE_CASING_PX + 1
// a flat lane under a line on a reference node: the line and its casing, so
// the walks' lines pack as one bundle with their casings touching and the
// node's colour shows only beside it, never between two lines; and the least
// of the node's colour that shows either side of the bundle
export const LINE_PITCH_PX = LANE_LINE_PX + 2 * LINE_CASING_PX
export const LINE_BUNDLE_RIM_PX = 3
export const THREAD_GAP_PX = 1.5
export const SLOT_GAP_PX = 4
export const LANE_SMOOTHING_PX = 12
export const THREAD_REACH_PX = 64
export const THREAD_TAPER_PX = 24
export const MAX_BAND_PX = 48
export const MIN_LANE_STROKE_PX = 1
// how wide a lifted walk's lane is along reference it skips, as a share of its
// width along sequence
export const SKIP_LANE_SHARE = 0.4
export const PASSES_KEY = 'a thread per pass through a node'
// bandShifts: how far apart it samples a run, the reach either side a
// sample's heading is taken over, how much further along the run than across
// the page two stretches must lie to be two, how far against each other they
// must head (the cosine), and how nearly square to its heading one must lie
// of the other (the sine)
const BAND_SAMPLE_PX = 2
const BAND_TANGENT_PX = 8
const BAND_DETOUR = 1.2
const BAND_TURNED = [0.2, 0.7] as const
const BAND_BESIDE = [0.6, 0.9] as const

const BAND_GRID = 1 << 20
const NO_EXTENT = { lo: 0, hi: 0 }

const ramp = (value: number, from: number, to: number) =>
  Math.max(0, Math.min(1, (value - from) / (to - from)))

export const threadsPasses = (
  walks: readonly { mostPasses: number; encoding?: { field: string } }[],
) =>
  walks.some(w => w.mostPasses > 1) &&
  (walks.length > 1 || walks.some(w => w.encoding?.field === 'pass'))

export interface Normal {
  nx: number
  ny: number
}

export interface Shift {
  dx: number
  dy: number
}

const threadsWidth = (threads: number) =>
  threads * THREAD_PX + Math.max(0, threads - 1) * THREAD_GAP_PX

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0)

function slotLayout(
  spans: readonly number[],
  mostPasses: readonly number[],
  laneWidth: number,
) {
  const widths = spans.map((m, i) =>
    mostPasses[i]! > 1 ? threadsWidth(m) : laneWidth * Math.min(1, m),
  )
  let seen = 0
  const gaps = spans.map(m => {
    const share = Math.min(1, m)
    const gap = SLOT_GAP_PX * share * seen
    seen = Math.max(seen, share)
    return gap
  })
  return { widths, gaps, band: sum(widths) + sum(gaps) }
}

export const THREAD_PITCH_PX = THREAD_PX + THREAD_GAP_PX

export const MIN_THREAD_PITCH_PX = 2
const FUSED_SEAM_PX = 0.5

export const threadsFuse = (thinned: number) =>
  THREAD_PITCH_PX * thinned < MIN_THREAD_PITCH_PX

export const threadHalfWidthPx = (thinned: number, bundled: boolean) =>
  ((bundled && threadsFuse(thinned)
    ? THREAD_PITCH_PX + FUSED_SEAM_PX
    : THREAD_PX) /
    2) *
  thinned

// Where each walk's first thread runs, in px from the band's middle; a walk's
// later threads step THREAD_PITCH_PX on from there
export function slotCentres(
  spans: readonly number[],
  mostPasses: readonly number[],
  held: readonly number[] = spans,
) {
  const { widths, gaps, band } = slotLayout(spans, mostPasses, THREAD_PX)
  let at = -band / 2
  return widths.map((width, i) => {
    at += gaps[i]!
    const slack =
      mostPasses[i]! > 1 ? Math.max(0, width - threadsWidth(held[i]!)) : 0
    const centre = at + slack / 2 + THREAD_PX / 2
    at += width
    return centre
  })
}

export const bandWidthPx = (mostPasses: readonly number[]) =>
  slotLayout(mostPasses, mostPasses, THREAD_PX).band

export const bandScale = (mostPasses: readonly number[]) =>
  Math.min(1, MAX_BAND_PX / (bandWidthPx(mostPasses) || 1))

export const passesKey = (walks: readonly { mostPasses: number }[]) =>
  bandScale(walks.map(w => w.mostPasses)) < 1
    ? `${PASSES_KEY}, thinned to fit`
    : PASSES_KEY

const slideVector = ({ normal, offsetX }: LaneSlide) => ({
  dx: normal.nx * offsetX,
  dy: normal.ny * offsetX,
})

export function laneSlideAt(
  start: LaneSlide,
  end: LaneSlide,
  along: number,
): LaneSlide {
  const { dx, dy } = slideAt(slideVector(start), slideVector(end), along)
  const offsetX = Math.hypot(dx, dy)
  return offsetX > 0
    ? { normal: { nx: dx / offsetX, ny: dy / offsetX }, offsetX }
    : { normal: { nx: 0, ny: 0 }, offsetX: 0 }
}

// A walk's route between the jumps that break it: one entry per step, a visit
// to a node, and the step's points in the order the walk reads them
export interface LaneRun {
  walk: number
  ids: string[]
  // the walk's own visits to the node before this one
  visits: number[]
  forward: boolean[]
  // the first visit any walk makes to the node
  owned: boolean[]
  // where each step's points start, and one more where the last ends
  starts: number[]
  xs: Float64Array
  ys: Float64Array
  stepOf: Int32Array
}

// The node point a run's point `p` is: its index along the node's segments
function pointIndex(run: LaneRun, p: number) {
  const i = run.stepOf[p]!
  const k = p - run.starts[i]!
  return run.forward[i] ? k : run.starts[i + 1]! - run.starts[i]! - 1 - k
}

const gapOf = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const dx = b.x - a.x
  const dy = b.y - a.y
  return Math.sqrt(dx * dx + dy * dy)
}

function arcOf(run: readonly { x: number; y: number }[]) {
  const s = new Float64Array(run.length)
  for (let i = 1; i < run.length; i++) {
    s[i] = s[i - 1]! + gapOf(run[i - 1]!, run[i]!)
  }
  return s
}

// One step of a walk: its visit to a node, the walk's earlier visits to the
// node, and whether it is the first visit any walk makes to the node. None of
// it changes with zoom, so a host can keep it across rebuilds.
export interface WalkStep {
  id: string
  visit: number
  owned: boolean
  segments: NodeSegment[] | undefined
}

// Each walk's steps, piece by piece
export function walkSteps(
  walkRoutes: readonly (readonly (readonly string[])[])[],
  nodePositions: Record<string, NodeSegment[]>,
) {
  const seen = new Set<string>()
  return walkRoutes.map(routes => {
    const visits = new Map<string, number>()
    return routes.map(route =>
      route.map((id): WalkStep => {
        const visit = visits.get(id) ?? 0
        visits.set(id, visit + 1)
        const segments = nodePositions[id]
        const owned = !!segments?.length && !seen.has(id)
        if (owned) {
          seen.add(id)
        }
        return { id, visit, owned, segments }
      }),
    )
  })
}

// Each walk's steps as runs, broken where the walk jumps further than `jump`
export function laneRuns(
  steps: readonly (readonly (readonly WalkStep[])[])[],
  yToX: number,
  jump: number,
) {
  const gap = (x: number, y: number, p: NodeSegment) => {
    const dx = p.x - x
    const dy = p.y * yToX - y
    return Math.sqrt(dx * dx + dy * dy)
  }
  const runs: LaneRun[] = []
  steps.forEach((pieces, walk) => {
    let total = 0
    for (const piece of pieces) {
      for (const { segments } of piece) {
        total += segments?.length ?? 0
      }
    }
    const xs = new Float64Array(total)
    const ys = new Float64Array(total)
    let at = 0
    let from = 0
    let run: Omit<LaneRun, 'xs' | 'ys' | 'stepOf'> = fresh()
    function fresh() {
      return {
        walk,
        ids: [] as string[],
        visits: [] as number[],
        forward: [] as boolean[],
        owned: [] as boolean[],
        starts: [0],
      }
    }
    const breakRun = () => {
      if (run.ids.length) {
        const stepOf = new Int32Array(at - from)
        for (let i = 0; i < run.ids.length; i++) {
          stepOf.fill(i, run.starts[i], run.starts[i + 1])
        }
        runs.push({
          ...run,
          xs: xs.subarray(from, at),
          ys: ys.subarray(from, at),
          stepOf,
        })
      }
      run = fresh()
      from = at
    }
    for (const piece of pieces) {
      piece.forEach(({ id, visit, owned, segments }, k) => {
        if (!segments?.length) {
          breakRun()
          return
        }
        const first = segments[0]!
        const last = segments.at(-1)!
        let forward: boolean
        if (at > from) {
          const x = xs[at - 1]!
          const y = ys[at - 1]!
          const toFirst = gap(x, y, first)
          const toLast = gap(x, y, last)
          forward = toFirst <= toLast
          if (Math.min(toFirst, toLast) > jump) {
            breakRun()
          }
        } else {
          const next = piece[k + 1]?.segments
          const toNext = (p: NodeSegment) =>
            next?.length
              ? Math.min(
                  gap(p.x, p.y * yToX, next[0]!),
                  gap(p.x, p.y * yToX, next.at(-1)!),
                )
              : 0
          forward = toNext(last) <= toNext(first)
        }
        run.ids.push(id)
        run.visits.push(visit)
        run.forward.push(forward)
        run.owned.push(owned)
        for (let j = 0; j < segments.length; j++) {
          const p = segments[forward ? j : segments.length - 1 - j]!
          xs[at] = p.x
          ys[at] = p.y * yToX
          at++
        }
        run.starts.push(at - from)
      })
      breakRun()
    }
  })
  return runs
}

function ownedWindows(
  s: ArrayLike<number>,
  owned: readonly boolean[],
  margin: number,
) {
  const windows: [number, number][] = []
  for (let i = 0; i < owned.length; i++) {
    if (!owned[i]) {
      continue
    }
    let j = i
    while (j + 1 < owned.length && owned[j + 1]) {
      j++
    }
    const last = windows.at(-1)
    const floor = last ? last[1] : 0
    let lo = i
    while (lo > floor && s[i]! - s[lo - 1]! <= margin) {
      lo--
    }
    let hi = j
    while (hi + 1 < s.length && s[hi + 1]! - s[j]! <= margin) {
      hi++
    }
    if (last && lo <= last[1] + 1) {
      last[1] = hi
    } else {
      windows.push([lo, hi])
    }
    i = j
  }
  return windows
}

export function smoothedNormals(
  run: readonly { x: number; y: number }[],
  reach: number,
) {
  const s = arcOf(run)
  const end = s.at(-1)!
  const pointAt = (at: number, j: number) => {
    const a = run[j]!
    const b = run[Math.min(j + 1, run.length - 1)]!
    const span = s[Math.min(j + 1, run.length - 1)]! - s[j]!
    const f = span > 0 ? (at - s[j]!) / span : 0
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
  }
  let lo = 0
  let hi = 0
  return run.map((_, i): Normal | undefined => {
    const back = Math.max(0, s[i]! - reach / 2)
    const ahead = Math.min(end, s[i]! + reach / 2)
    while (lo < run.length - 1 && s[lo + 1]! <= back) {
      lo++
    }
    while (hi < run.length - 1 && s[hi + 1]! <= ahead) {
      hi++
    }
    const a = pointAt(back, lo)
    const b = pointAt(ahead, hi)
    const len = gapOf(a, b)
    return len > 0
      ? { nx: -(b.y - a.y) / len, ny: (b.x - a.x) / len }
      : undefined
  })
}

function rounded(run: readonly { x: number; y: number }[], half: number) {
  const n = run.length
  const s = arcOf(run)
  const end = s[n - 1]!
  const sumW = new Float64Array(n + 1)
  const sumX = new Float64Array(n + 1)
  const sumY = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) {
    const p = run[i]!
    const w = (s[Math.min(i + 1, n - 1)]! - s[Math.max(i - 1, 0)]!) / 2
    sumW[i + 1] = sumW[i]! + w
    sumX[i + 1] = sumX[i]! + w * p.x
    sumY[i + 1] = sumY[i]! + w * p.y
  }
  const out = new Array<{ x: number; y: number }>(n)
  let lo = 0
  let hi = 0
  for (let i = 0; i < n; i++) {
    const p = run[i]!
    const reach = Math.min(half, s[i]!, end - s[i]!)
    const from = s[i]! - reach
    const to = s[i]! + reach + 1e-9 * (1 + end)
    while (lo < n && s[lo]! < from) {
      lo++
    }
    while (hi < n && s[hi]! < to) {
      hi++
    }
    const w = sumW[hi]! - sumW[lo]!
    out[i] =
      w > 0
        ? { x: (sumX[hi]! - sumX[lo]!) / w, y: (sumY[hi]! - sumY[lo]!) / w }
        : { x: p.x, y: p.y }
  }
  return out
}

// Each point's turning radius, the circle through it and the points `reach`
// either side of it along the line; a point within `reach` of an end, or on a
// straight stretch, turns on no circle at all
function turningRadii(
  line: readonly { x: number; y: number }[],
  reach: number,
) {
  const n = line.length
  const s = arcOf(line)
  const end = s[n - 1] ?? 0
  const radii = new Float64Array(n).fill(Infinity)
  // which side of the line, as it runs, the circle's middle lies: 1 on its
  // left, the side of (-dy, dx), and -1 on its right
  const sides = new Int8Array(n)
  const along = (j: number, at: number) => {
    const a = line[j]!
    const b = line[j + 1] ?? a
    const span = s[j + 1]! - s[j]!
    const f = span > 0 ? (at - s[j]!) / span : 0
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }
  }
  let lo = 0
  let hi = 0
  for (let i = 0; i < n; i++) {
    if (s[i]! >= reach && end - s[i]! >= reach) {
      while (lo + 1 < n && s[lo + 1]! <= s[i]! - reach) {
        lo++
      }
      while (hi + 1 < n && s[hi + 1]! <= s[i]! + reach) {
        hi++
      }
      const p = line[i]!
      const a = along(lo, s[i]! - reach)
      const b = along(hi, s[i]! + reach)
      const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
      const twice = Math.abs(cross)
      if (twice > 0) {
        radii[i] = (gapOf(a, b) * gapOf(a, p) * gapOf(p, b)) / (2 * twice)
        sides[i] = cross < 0 ? 1 : -1
      }
    }
  }
  return { radii, sides }
}

// The share of its offset each point's threads keep: all of it where the line
// turns no tighter than `inner`, how far the band's threads there run off it
// on the side it turns to, and the turning radius over `inner` where it does,
// held over `half` either side and eased, so the inner thread rounds a tight
// loop or hairpin on the node rather than folding back on itself
function spreadAlong(
  s: ArrayLike<number>,
  radii: ArrayLike<number>,
  inner: (p: number) => number,
  half: number,
) {
  const tightest = windowed(
    s,
    Array.from(radii, (r, p) => {
      const within = inner(p)
      return within > 0 ? -Math.min(1, r / within) : -1
    }),
    half,
  )
  return windowMean(
    s,
    tightest.map(f => -f),
    half,
  )
}

export interface VisitFrame {
  normals: (Normal | undefined)[]
  shifts: (Shift | undefined)[]
  // px from the band's middle that the visit's thread runs: `offset` along
  // the whole node, or `offsets` at each point where it changes along it
  offset?: number
  offsets?: number[]
  // a flat lane's place in lanes, as `offset` is in px, and where it ramps
  slot?: number
  ramp?: SlotKnot[]
}

// Which way each point's normal faces, so a walk's lanes keep the side the
// node's first visit set. A point takes the sign its neighbours within `half`
// agree on with the normals already set, in arc order; a stretch none of them
// has seen takes the sign before it, and a run that meets no set normal at
// all keeps the side its nodes read forward on.
function runSigns(
  s: ArrayLike<number>,
  own: readonly (Normal | undefined)[],
  canonical: (k: number) => Normal | undefined,
  forward: (k: number) => boolean,
  settle: (k: number, sign: 1 | -1) => void,
  half: number,
) {
  const n = own.length
  const agreement = new Float64Array(n)
  let hi = 0
  let lo = 0
  let agreed = 0
  let decided: 0 | 1 | -1 = 0
  let pending = 0
  for (let i = 0; i < n; i++) {
    while (hi < n && s[hi]! - s[i]! <= half) {
      const theirs = canonical(hi)
      const mine = own[hi]
      agreement[hi] =
        theirs && mine ? theirs.nx * mine.nx + theirs.ny * mine.ny : 0
      agreed += agreement[hi]!
      hi++
    }
    while (s[i]! - s[lo]! > half) {
      agreed -= agreement[lo++]!
    }
    if (Math.abs(agreed) > 1e-9) {
      decided = agreed < 0 ? -1 : 1
    }
    if (!decided) {
      continue
    }
    for (; pending <= i; pending++) {
      settle(pending, decided)
    }
  }
  if (pending < n) {
    let along = 0
    for (let k = 0; k < n; k++) {
      along += forward(k) ? 1 : -1
    }
    for (; pending < n; pending++) {
      settle(pending, along < 0 ? -1 : 1)
    }
  }
}

// Each walk's visit to a node gets the walk's own frame there: the normal of
// its smoothed route and, when `smooth`, the shift onto that route, so a lane
// follows its own walk through a junction rather than whichever walk reached
// the node first. A visit whose route runs the first visit's way for `context`
// either side would smooth to the same frame, so it shares that one, and only
// the stretches where routes part are smoothed again. `frames` holds each
// node's frames by walk, then by the walk's visit.
export function laneLines(
  runs: readonly LaneRun[],
  yToX: number,
  reach: number,
  band: number,
  smooth: boolean,
) {
  const turn = Math.max(reach, 2 * band)
  const context = smooth ? (Math.PI + 3) * band + turn / 2 : turn / 2
  const frames = new Map<string, VisitFrame[][]>()
  const firsts = new Map<
    string,
    { run: number; step: number; frame: VisitFrame }
  >()
  const arcs: Float64Array[] = []
  const radii: Float64Array[] = []
  const sides: Int8Array[] = []
  const stepFrames: VisitFrame[][] = []
  const newFrame = (length: number): VisitFrame => ({
    normals: new Array<Normal | undefined>(length),
    shifts: smooth ? new Array<Shift | undefined>(length) : [],
  })
  const place = (id: string, walk: number, visit: number, f: VisitFrame) => {
    let byWalk = frames.get(id)
    if (!byWalk) {
      byWalk = []
      frames.set(id, byWalk)
    }
    ;(byWalk[walk] ??= [])[visit] = f
  }
  runs.forEach((run, r) => {
    const { walk, ids, visits, owned, starts, xs, ys, stepOf } = run
    const steps = ids.length
    const n = xs.length
    const own = new Array<VisitFrame>(steps)
    for (let i = 0; i < steps; i++) {
      if (owned[i]) {
        own[i] = newFrame(starts[i + 1]! - starts[i]!)
        firsts.set(ids[i]!, { run: r, step: i, frame: own[i]! })
        place(ids[i]!, walk, visits[i]!, own[i]!)
      }
    }
    const raw = new Float64Array(n)
    for (let p = 1; p < n; p++) {
      const dx = xs[p]! - xs[p - 1]!
      const dy = ys[p]! - ys[p - 1]!
      raw[p] = raw[p - 1]! + Math.sqrt(dx * dx + dy * dy)
    }
    const end = raw[n - 1]!
    const firstRun = new Int32Array(steps).fill(-1)
    const firstStep = new Int32Array(steps)
    const firstFrame = new Array<VisitFrame | undefined>(steps)
    for (let i = 0; i < steps; i++) {
      const first = owned[i] ? undefined : firsts.get(ids[i]!)
      if (first) {
        firstRun[i] = first.run
        firstStep[i] = first.step
        firstFrame[i] = first.frame
      }
    }
    const plus = new Int32Array(steps)
    const minus = new Int32Array(steps)
    for (let i = 0; i + 1 < steps; i++) {
      const same = firstRun[i]! >= 0 && firstRun[i + 1] === firstRun[i]
      const d = same ? firstStep[i + 1]! - firstStep[i]! : 0
      plus[i + 1] = plus[i]! + (d === 1 ? 1 : 0)
      minus[i + 1] = minus[i]! + (d === -1 ? 1 : 0)
    }
    // a step shares when every step whose points or links fall within
    // `context` of its own points runs the first visit's way; without threads,
    // flat lanes tile a node, so every visit shares the first visit's frame
    const shared = new Array<boolean>(steps)
    let reachFrom = 0
    let reachTo = 0
    for (let i = 0; i < steps; i++) {
      if (!smooth) {
        shared[i] = !owned[i]
        continue
      }
      const from = raw[starts[i]!]! - context
      const to = raw[starts[i + 1]! - 1]! + context
      while (raw[reachFrom]! < from) {
        reachFrom++
      }
      while (reachTo + 1 < n && raw[reachTo + 1]! <= to) {
        reachTo++
      }
      const lo = stepOf[Math.max(0, reachFrom - 1)]!
      const hi = stepOf[Math.min(n - 1, reachTo + 1)]!
      const span = hi - lo
      const forward = plus[hi]! - plus[lo]!
      const backward = minus[hi]! - minus[lo]!
      shared[i] =
        !owned[i] &&
        from >= 0 &&
        to <= end &&
        span > 0 &&
        (forward === span || backward === span)
    }
    for (let i = 0; i < steps; i++) {
      if (owned[i]) {
        continue
      }
      const first = firstFrame[i]!
      own[i] = shared[i]
        ? { normals: first.normals, shifts: first.shifts }
        : newFrame(first.normals.length)
      place(ids[i]!, walk, visits[i]!, own[i]!)
    }
    stepFrames.push(own)
    const apart = new Array<boolean>(n)
    for (let p = 0; p < n; p++) {
      apart[p] = !shared[stepOf[p]!]
    }
    for (const [from, to] of ownedWindows(raw, apart, context)) {
      const points: { x: number; y: number }[] = []
      for (let p = from; p <= to; p++) {
        points.push({ x: xs[p]!, y: ys[p]! })
      }
      const line: readonly { x: number; y: number }[] = smooth
        ? rounded(points, band / 2)
        : points
      const normals = smoothedNormals(line, turn)
      runSigns(
        arcOf(line),
        normals,
        k => {
          const i = stepOf[from + k]!
          return (owned[i] ? own[i] : firstFrame[i])?.normals[
            pointIndex(run, from + k)
          ]
        },
        k => run.forward[stepOf[from + k]!]!,
        (k, sign) => {
          const p = from + k
          const i = stepOf[p]!
          if (shared[i]) {
            return
          }
          const index = pointIndex(run, p)
          const m = normals[k]
          own[i]!.normals[index] =
            m && (sign > 0 ? m : { nx: -m.nx, ny: -m.ny })
          if (smooth) {
            own[i]!.shifts[index] = {
              dx: line[k]!.x - points[k]!.x,
              dy: (line[k]!.y - points[k]!.y) / yToX,
            }
          }
        },
        turn,
      )
    }
    if (!smooth) {
      arcs.push(raw)
      return
    }
    const s = new Float64Array(n)
    const line = new Array<{ x: number; y: number }>(n)
    for (let p = 0; p < n; p++) {
      const shift = own[stepOf[p]!]!.shifts[pointIndex(run, p)]
      line[p] = {
        x: xs[p]! + (shift?.dx ?? 0),
        y: ys[p]! + (shift?.dy ?? 0) * yToX,
      }
      s[p] = p ? s[p - 1]! + gapOf(line[p - 1]!, line[p]!) : 0
    }
    arcs.push(s)
    const turning = turningRadii(line, band / 2)
    radii.push(turning.radii)
    sides.push(turning.sides)
  })
  return { frames, arcs, stepFrames, radii, sides, turn }
}

function windowed(s: ArrayLike<number>, v: readonly number[], half: number) {
  const out = new Array<number>(v.length)
  const deque: number[] = []
  let head = 0
  let next = 0
  for (let i = 0; i < v.length; i++) {
    while (next < v.length && s[next]! - s[i]! <= half) {
      while (deque.length > head && v[deque.at(-1)!]! <= v[next]!) {
        deque.pop()
      }
      deque.push(next++)
    }
    while (s[i]! - s[deque[head]!]! > half) {
      head++
    }
    out[i] = v[deque[head]!]!
  }
  return out
}

function windowMean(
  s: ArrayLike<number>,
  v: ArrayLike<number>,
  half: number,
  counted: (value: number) => boolean = () => true,
) {
  const n = v.length
  const sumW = new Float64Array(n + 1)
  const sumWV = new Float64Array(n + 1)
  for (let i = 0; i < n; i++) {
    const w = !counted(v[i]!)
      ? 0
      : n > 1
        ? (s[Math.min(i + 1, n - 1)]! - s[Math.max(i - 1, 0)]!) / 2
        : 1
    sumW[i + 1] = sumW[i]! + w
    sumWV[i + 1] = sumWV[i]! + w * v[i]!
  }
  const out = new Float64Array(n)
  let lo = 0
  let hi = 0
  for (let i = 0; i < n; i++) {
    while (s[i]! - s[lo]! > half) {
      lo++
    }
    while (hi < n && s[hi]! - s[i]! <= half) {
      hi++
    }
    const w = sumW[hi]! - sumW[lo]!
    out[i] = w > 0 ? (sumWV[hi]! - sumWV[lo]!) / w : v[i]!
  }
  return out
}

export interface WalkThreads {
  span: ReadonlyMap<string, number>
  nodeThreads: Map<string, readonly number[]>
  // which of the walk's visits to a node each of its threads carries
  threadPasses: Map<string, readonly number[]>
  // where a node the walk visits once runs its thread, in thread pitches,
  // where that falls between threads
  threadAt: Map<string, readonly number[]>
  // the threads each link joins, by its linkKey and then by the node the walk
  // leaves along it
  linkThreads: Map<string, Map<string, [number, number][]>>
}

const ONE_THREAD: readonly number[] = [0]

function repeats(passes: ReadonlyMap<string, number>) {
  for (const p of passes.values()) {
    if (p > 1) {
      return true
    }
  }
  return false
}

export function walkThreads(
  route: readonly (readonly string[])[],
  passes: ReadonlyMap<string, number>,
  nodePositions: Record<string, NodeSegment[]>,
  yToX: number,
  reach: number,
  routeSteps: readonly (readonly { strand: string }[])[] = [],
  circular = false,
): WalkThreads {
  if (!repeats(passes)) {
    return {
      span: passes,
      nodeThreads: new Map(),
      threadPasses: new Map(),
      threadAt: new Map(),
      linkThreads: new Map(),
    }
  }
  const index = new Map<string, number>()
  const ids: string[] = []
  const widths: number[] = []
  const visits: number[] = []
  const steps: number[][] = []
  const stepVisits: number[][] = []
  const stepWants: number[][] = []
  const stepGlides: number[][] = []
  for (const piece of route) {
    const points: { x: number; y: number }[] = []
    const nodes: number[] = []
    for (const id of piece) {
      let k = index.get(id)
      if (k === undefined) {
        k = ids.length
        index.set(id, k)
        ids.push(id)
        widths.push(0)
        visits.push(0)
      }
      nodes.push(k)
      const segments = nodePositions[id]
      const mid = segments?.[Math.floor(segments.length / 2)]
      points.push(
        mid ? { x: mid.x, y: mid.y * yToX } : (points.at(-1) ?? { x: 0, y: 0 }),
      )
    }
    const s = arcOf(points)
    const p = piece.map(id => passes.get(id) ?? 1)
    const most = windowed(s, p, reach / 2)
    const copy = nodes.map(k => ++visits[k]!)
    const n = piece.length
    const before = new Int32Array(n)
    let last = -1
    for (let i = 0; i < n; i++) {
      last = p[i] === most[i] ? i : last
      before[i] = last
    }
    const after = new Int32Array(n)
    last = -1
    for (let i = n - 1; i >= 0; i--) {
      last = p[i] === most[i] ? i : last
      after[i] = last
    }
    const wants = new Array<number>(n)
    const glides = new Array<number>(n).fill(NaN)
    for (let i = 0; i < n; i++) {
      const b = before[i]!
      const a = after[i]!
      const nearest =
        b < 0 ? a : a < 0 ? b : s[i]! - s[b]! <= s[a]! - s[i]! ? b : a
      const want = (k: number) => Math.min(copy[k]!, most[i]!) - 1
      wants[i] = want(nearest)
      // a node the walk passes once has no other thread of its own to dodge,
      // so it slides from the thread behind it to the one ahead
      if (p[i] === 1 && b >= 0 && a >= 0 && want(a) !== want(b)) {
        const f = (s[i]! - s[b]!) / (s[a]! - s[b]! || 1)
        glides[i] = want(b) + (want(a) - want(b)) * f
      }
      widths[nodes[i]!] = Math.max(widths[nodes[i]!]!, most[i]!)
    }
    steps.push(nodes)
    stepVisits.push(copy)
    stepWants.push(wants)
    stepGlides.push(glides)
  }
  const taken: (Set<number> | undefined)[] = []
  const threadOf: (number[] | undefined)[] = []
  const free = (k: number, want: number) => {
    const width = widths[k]!
    const own = (taken[k] ??= new Set())
    for (let d = 0; d < width; d++) {
      for (const c of [want - d, want + d]) {
        if (c >= 0 && c < width && !own.has(c)) {
          return c
        }
      }
    }
    return want
  }
  const glideOf: (number[] | undefined)[] = []
  steps.forEach((nodes, piece) => {
    nodes.forEach((k, i) => {
      if (widths[k]! > 1) {
        const glide = stepGlides[piece]![i]!
        const t = free(
          k,
          Number.isNaN(glide) ? stepWants[piece]![i]! : Math.round(glide),
        )
        taken[k]!.add(t)
        ;(threadOf[k] ??= [])[stepVisits[piece]![i]!] = t
        if (!Number.isNaN(glide)) {
          ;(glideOf[k] ??= [])[t] = glide
        }
      }
    })
  })
  const span = new Map<string, number>()
  const nodeThreads = new Map<string, readonly number[]>()
  const threadPasses = new Map<string, readonly number[]>()
  const threadAt = new Map<string, readonly number[]>()
  ids.forEach((id, k) => {
    if (glideOf[k]) {
      threadAt.set(id, glideOf[k])
    }
    span.set(id, widths[k]!)
    nodeThreads.set(
      id,
      taken[k] ? [...taken[k]].sort((a, b) => a - b) : ONE_THREAD,
    )
    const passOf: number[] = []
    threadOf[k]?.forEach((thread, visit) => {
      passOf[thread] = visit - 1
    })
    threadPasses.set(id, passOf)
  })
  const linkThreads = new Map<string, Map<string, [number, number][]>>()
  const strandOf = (piece: number, i: number) =>
    routeSteps[piece]?.[i]?.strand ?? ownStrand(ids[steps[piece]![i]!]!)
  const take = (
    from: { piece: number; i: number },
    to: { piece: number; i: number },
  ) => {
    const a = steps[from.piece]![from.i]!
    const b = steps[to.piece]![to.i]!
    const pair: [number, number] = [
      threadOf[a]?.[stepVisits[from.piece]![from.i]!] ?? 0,
      threadOf[b]?.[stepVisits[to.piece]![to.i]!] ?? 0,
    ]
    const link = linkKey(
      ids[a]!,
      strandOf(from.piece, from.i),
      ids[b]!,
      strandOf(to.piece, to.i),
    )
    let leaving = linkThreads.get(link)
    if (!leaving) {
      leaving = new Map()
      linkThreads.set(link, leaving)
    }
    const list = leaving.get(ids[a]!)
    if (!list) {
      leaving.set(ids[a]!, [pair])
    } else if (!list.some(([x, y]) => x === pair[0] && y === pair[1])) {
      list.push(pair)
    }
  }
  steps.forEach((nodes, piece) => {
    for (let i = 1; i < nodes.length; i++) {
      take({ piece, i: i - 1 }, { piece, i })
    }
  })
  const lastPiece = steps.length - 1
  if (circular && lastPiece >= 0 && steps[0]!.length > 0) {
    take(
      { piece: lastPiece, i: steps[lastPiece]!.length - 1 },
      { piece: 0, i: 0 },
    )
  }
  return { span, nodeThreads, threadPasses, threadAt, linkThreads }
}

export function bandSpans(
  runs: readonly LaneRun[],
  arcs: readonly ArrayLike<number>[],
  spans: readonly ReadonlyMap<string, number>[],
  { reach, taper }: { reach: number; taper: number },
) {
  const out = new Map<string, { slot: number[]; held: number[] }>()
  runs.forEach((run, r) => {
    const s = arcs[r]!
    const along = run.ids.map((_, i) => {
      const length = run.starts[i + 1]! - run.starts[i]!
      const middle = Math.floor(length / 2)
      return s[
        run.starts[i]! + (run.forward[i] ? middle : length - 1 - middle)
      ]!
    })
    for (const [lo, hi] of ownedWindows(
      along,
      run.owned,
      reach / 2 + taper / 2,
    )) {
      const at = along.slice(lo, hi + 1)
      const ids = run.ids.slice(lo, hi + 1)
      const eased = spans.map(own => {
        const raw = ids.map(id => own.get(id) ?? 0)
        return raw.every(v => v === raw[0])
          ? { slot: raw, held: raw }
          : {
              slot: windowMean(at, windowed(at, raw, reach / 2), taper / 2),
              held: windowMean(at, raw, taper / 2, v => v > 0),
            }
      })
      ids.forEach((id, i) => {
        if (run.owned[lo + i]) {
          out.set(id, {
            slot: eased.map(e => e.slot[i]!),
            held: eased.map(e => e.held[i]!),
          })
        }
      })
    }
  })
  return out
}

function groupPush<K>(groups: Map<K, number[]>, key: K, value: number) {
  const held = groups.get(key)
  if (held) {
    held.push(value)
  } else {
    groups.set(key, [value])
  }
}

// A run's points taken every `spacing` along it, with how far along each
// lies and the way the run heads there, over `tangent` either side
function runSamples(run: LaneRun, spacing: number, tangent: number) {
  const { xs, ys } = run
  const n = xs.length
  const s = new Float64Array(n)
  for (let p = 1; p < n; p++) {
    s[p] = s[p - 1]! + Math.hypot(xs[p]! - xs[p - 1]!, ys[p]! - ys[p - 1]!)
  }
  const points: number[] = []
  for (let p = 0; p < n; p++) {
    if (
      points.length === 0 ||
      p === n - 1 ||
      s[p]! - s[points.at(-1)!]! >= spacing
    ) {
      points.push(p)
    }
  }
  const count = points.length
  const tx = new Float64Array(count)
  const ty = new Float64Array(count)
  let back = 0
  let ahead = 0
  for (let k = 0; k < count; k++) {
    const at = s[points[k]!]!
    while (at - s[points[back]!]! > tangent) {
      back++
    }
    while (ahead + 1 < count && s[points[ahead + 1]!]! - at <= tangent) {
      ahead++
    }
    const a = points[Math.min(back, Math.max(0, k - 1))]!
    const b = points[Math.max(ahead, Math.min(count - 1, k + 1))]!
    const length = Math.hypot(xs[b]! - xs[a]!, ys[b]! - ys[a]!)
    tx[k] = length > 0 ? (xs[b]! - xs[a]!) / length : 0
    ty[k] = length > 0 ? (ys[b]! - ys[a]!) / length : 0
  }
  return { s, points, tx, ty }
}

// How far one run's bands must move off their nodes at each of its samples,
// in px of the band along the frame's normal, to leave the stretches it
// doubles back beside room for their threads
function runShifts(
  run: LaneRun,
  frames: readonly VisitFrame[],
  extentAt: (id: string) => { lo: number; hi: number },
  worldPerBandPx: number,
) {
  const { xs, ys, stepOf, ids, starts } = run
  const spacing = BAND_SAMPLE_PX * worldPerBandPx
  const room = (THREAD_PX + SLOT_GAP_PX) / 2
  const extents = ids.map(extentAt)
  // how far a stretch may lie from each step's node and still be in the way
  // of its band's threads on one side
  const within = extents.map(
    ({ lo, hi }) => 2 * (Math.max(hi, -lo) + room) * worldPerBandPx,
  )
  const reach = within.reduce((a, b) => Math.max(a, b), 0)
  const { s, points, tx, ty } = runSamples(
    run,
    spacing,
    BAND_TANGENT_PX * worldPerBandPx,
  )
  const count = points.length
  const moved = new Float64Array(count)
  if (count >= 4 && reach > 2 * room * worldPerBandPx) {
    const column = (x: number) => Math.floor(x / reach)
    const cell = (gx: number, gy: number) => gx * BAND_GRID + gy
    const grid = new Map<number, number[]>()
    points.forEach((p, k) => {
      groupPush(grid, cell(column(xs[p]!), column(ys[p]!)), k)
    })
    const stepsOf = new Map<string, number[]>()
    ids.forEach((id, i) => {
      groupPush(stepsOf, id, i)
    })
    // whether the run, within `window` of the point `q` along it, steps the
    // node of the step `i`, or of the step before or after it, again
    const stepsAgain = (i: number, q: number, window: number) =>
      [i - 1, i, i + 1].some(near =>
        (stepsOf.get(ids[near] ?? '') ?? []).some(
          again =>
            Math.abs(again - i) > 1 &&
            s[starts[again]!]! - s[q]! <= window &&
            s[q]! - s[starts[again + 1]! - 1]! <= window,
        ),
      )
    const oneStretch = (p: number, q: number) => {
      const window = Math.max(
        spacing,
        Math.min(reach, Math.abs(s[q]! - s[p]!) / 4),
      )
      return (
        stepsAgain(stepOf[p]!, q, window) || stepsAgain(stepOf[q]!, p, window)
      )
    }
    for (let k = 0; k < count; k++) {
      const p = points[k]!
      const i = stepOf[p]!
      const frame = frames[i]?.normals[pointIndex(run, p)]
      const near = within[i]!
      if (frame && (tx[k] !== 0 || ty[k] !== 0)) {
        // the frame's normal against the heading's own left side
        const facing = frame.nx * -ty[k]! + frame.ny * tx[k]! < 0 ? -1 : 1
        const { lo, hi } = extents[i]!
        const lacking = [0, 0]
        const gx = column(xs[p]!)
        const gy = column(ys[p]!)
        for (let cx = gx - 1; cx <= gx + 1; cx++) {
          for (let cy = gy - 1; cy <= gy + 1; cy++) {
            for (const j of grid.get(cell(cx, cy)) ?? []) {
              const q = points[j]!
              const dx = xs[q]! - xs[p]!
              const dy = ys[q]! - ys[p]!
              const against = -(tx[j]! * tx[k]! + ty[j]! * ty[k]!)
              if (
                against > BAND_TURNED[0] &&
                Math.abs(dx) <= near &&
                Math.abs(dy) <= near
              ) {
                const apart = Math.hypot(dx, dy)
                const sideways = dx * -ty[k]! + dy * tx[k]!
                const side = sideways * facing < 0 ? 0 : 1
                const lack =
                  apart > spacing / 2
                    ? Math.max(
                        0,
                        (side ? hi : -lo) + room - apart / worldPerBandPx / 2,
                      ) *
                      ramp(against, BAND_TURNED[0], BAND_TURNED[1]) *
                      ramp(
                        Math.abs(sideways) / apart,
                        BAND_BESIDE[0],
                        BAND_BESIDE[1],
                      )
                    : 0
                if (
                  lack > lacking[side]! &&
                  Math.abs(s[q]! - s[p]!) >= BAND_DETOUR * apart &&
                  (stepOf[q] === i || ids[stepOf[q]!] !== ids[i]) &&
                  !oneStretch(p, q)
                ) {
                  lacking[side] = lack
                }
              }
            }
          }
        }
        moved[k] = lacking[0]! - lacking[1]!
      }
    }
  }
  return {
    s,
    points,
    moved: moved.some(shift => shift !== 0)
      ? windowMean(
          points.map(p => s[p]!),
          moved,
          reach / 4,
        )
      : undefined,
  }
}

// How far a band moves off its node's line at each of the node's points, in
// px of the band along the node's own normals, where a walk doubles back
// beside itself nearer than its bands are wide: round a loop narrower than
// the band, or a hairpin whose arms lie on nodes of their own. Each stretch
// keeps half the room between the two and moves its band away from the
// other by what its threads on that side lack, so the threads go round the
// loop instead of over it. A stretch the walk steps again, as a palindrome's
// arm, is one band and makes no room for itself. Every walk on a node moves
// with its band, by the most any run asks of the node.
export function bandShifts(
  runs: readonly LaneRun[],
  stepFrames: readonly (readonly VisitFrame[])[],
  extentAt: (id: string) => { lo: number; hi: number },
  worldPerBandPx: number,
) {
  const shifts = new Map<string, Float64Array>()
  runs.forEach((run, r) => {
    const { stepOf, ids, starts } = run
    const { s, points, moved } = runShifts(
      run,
      stepFrames[r]!,
      extentAt,
      worldPerBandPx,
    )
    const eased = moved ?? []
    const count = moved ? s.length : 0
    let k = 0
    for (let p = 0; p < count; p++) {
      while (k + 1 < points.length - 1 && points[k + 1]! <= p) {
        k++
      }
      const a = points[k]!
      const b = points[k + 1]!
      const f = s[b]! > s[a]! ? (s[p]! - s[a]!) / (s[b]! - s[a]!) : 0
      const shift = eased[k]! + (eased[k + 1]! - eased[k]!) * f
      if (shift !== 0) {
        const i = stepOf[p]!
        const own =
          shifts.get(ids[i]!) ?? new Float64Array(starts[i + 1]! - starts[i]!)
        shifts.set(ids[i]!, own)
        const at = pointIndex(run, p)
        own[at] = Math.abs(shift) > Math.abs(own[at]!) ? shift : own[at]!
      }
    }
  })
  return shifts
}

// How far each walk's visit runs its thread from the band's middle at each
// of its points, eased along the walk's own route so a thread slides over
// smoothly where the band gains or loses a walk or the thread changes place,
// rather than stepping sideways at whichever node boundary the change falls on
function easeOffsets(
  runs: readonly LaneRun[],
  { stepFrames, arcs, radii, sides }: ReturnType<typeof laneLines>,
  spans: ReadonlyMap<string, { slot: number[]; held: number[] }>,
  passes: readonly number[],
  threads: readonly WalkThreads[],
  half: number,
  halfBand: number,
  worldPerBandPx: number,
) {
  const plain = slotCentres(passes, passes)
  const byNode = new Map<string, number[]>()
  const centresAt = (id: string) => {
    let centres = byNode.get(id)
    if (!centres) {
      const own = spans.get(id)
      centres = own ? slotCentres(own.slot, passes, own.held) : plain
      byNode.set(id, centres)
    }
    return centres
  }
  const placed = runs.map(run => {
    const { walk, ids, visits, starts } = run
    const { threadPasses, threadAt } = threads[walk]!
    const raw = new Float64Array(run.xs.length)
    ids.forEach((id, i) => {
      const thread = Math.max(0, threadPasses.get(id)?.indexOf(visits[i]!) ?? 0)
      const place = threadAt.get(id)?.[thread] ?? thread
      raw.fill(
        centresAt(id)[walk]! + place * THREAD_PITCH_PX,
        starts[i],
        starts[i + 1],
      )
    })
    return raw
  })
  const extents = new Map<string, { lo: number; hi: number }>()
  runs.forEach((run, r) => {
    run.ids.forEach((id, i) => {
      const at = placed[r]![run.starts[i]!]!
      const extent = extents.get(id)
      if (extent) {
        extent.lo = Math.min(extent.lo, at)
        extent.hi = Math.max(extent.hi, at)
      } else {
        extents.set(id, { lo: at, hi: at })
      }
    })
  })
  const moved = bandShifts(
    runs,
    stepFrames,
    id => extents.get(id) ?? NO_EXTENT,
    worldPerBandPx,
  )
  runs.forEach((run, r) => {
    const { starts } = run
    const raw = placed[r]!
    const shift = new Float64Array(raw.length)
    if (moved.size > 0) {
      run.ids.forEach((id, i) => {
        const own = moved.get(id)
        if (own) {
          for (let p = starts[i]!; p < starts[i + 1]!; p++) {
            shift[p] = own[pointIndex(run, p)]!
          }
        }
      })
    }
    const shifted =
      moved.size > 0
        ? windowMean(arcs[r]!, shift, Math.max(half, halfBand))
        : shift
    // how far the band's threads run off the line on the side it turns to,
    // in the line's own units
    const inner = (p: number) => {
      const i = run.stepOf[p]!
      const normal = stepFrames[r]![i]?.normals[pointIndex(run, p)]
      const a = Math.max(0, p - 1)
      const b = Math.min(raw.length - 1, p + 1)
      const facing =
        normal &&
        normal.nx * -(run.ys[b]! - run.ys[a]!) +
          normal.ny * (run.xs[b]! - run.xs[a]!) <
          0
          ? -1
          : 1
      const extent = extents.get(run.ids[i]!) ?? NO_EXTENT
      return (
        ((sides[r]![p]! * facing > 0
          ? extent.hi + shifted[p]!
          : -(extent.lo + shifted[p]!)) +
          THREAD_PX / 2) *
        worldPerBandPx
      )
    }
    const spread = spreadAlong(arcs[r]!, radii[r]!, inner, half)
    const eased = windowMean(arcs[r]!, raw, half).map(
      (o, p) => (o + shifted[p]!) * spread[p]!,
    )
    stepFrames[r]!.forEach((frame, i) => {
      const from = starts[i]!
      const to = starts[i + 1]!
      let constant = true
      for (let p = from + 1; constant && p < to; p++) {
        constant = Math.abs(eased[p]! - eased[from]!) < 1e-9
      }
      if (constant) {
        frame.offset = eased[from]
        return
      }
      const offsets = new Array<number>(to - from)
      for (let p = from; p < to; p++) {
        offsets[pointIndex(run, p)] = eased[p]!
      }
      frame.offsets = offsets
    })
  })
}

// where along its node, from the node's first point, a flat lane's slot
// ramps from one value to the next
export interface SlotKnot {
  s: number
  slot: number
}

// a flat lane's slot `s` along its node, past its knots the nearest's
export function slotAt(frame: VisitFrame, s: number) {
  const knots = frame.ramp ?? []
  const after = knots.findIndex(k => k.s >= s)
  const a = knots[after - 1]
  const b = knots[after]
  return a && b && b.s > a.s
    ? a.slot + ((b.slot - a.slot) * (s - a.s)) / (b.s - a.s)
    : ((b ?? knots.at(-1))?.slot ?? frame.slot ?? 0)
}

// A node's line and normals with a point put in at each of a lane's knots,
// and how far along the line each point lies
export function knotted(
  points: readonly NodeSegment[],
  normals: readonly Normal[],
  knots: readonly SlotKnot[],
  yToX: number,
) {
  const line: NodeSegment[] = [points[0]!]
  const facing: Normal[] = [normals[0]!]
  const along = [0]
  let s = 0
  let k = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!
    const b = points[i]!
    const length = Math.hypot(b.x - a.x, (b.y - a.y) * yToX)
    while (k < knots.length && knots[k]!.s <= s) {
      k++
    }
    for (; k < knots.length && knots[k]!.s < s + length; k++) {
      const f = (knots[k]!.s - s) / length
      const na = normals[i - 1]!
      const nb = normals[i]!
      const nx = na.nx + (nb.nx - na.nx) * f
      const ny = na.ny + (nb.ny - na.ny) * f
      const n = Math.hypot(nx, ny) || 1
      line.push({ ...a, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f })
      facing.push({ nx: nx / n, ny: ny / n })
      along.push(knots[k]!.s)
    }
    s += length
    line.push(b)
    facing.push(normals[i]!)
    along.push(s)
  }
  return { line, normals: facing, along }
}

// Slots along a run with each stretch of one slot shorter than `least` taking
// the slot before it, so no lane changes place and back within an ease
function settled(
  slots: readonly number[],
  first: (i: number) => number,
  last: (i: number) => number,
  least: number,
) {
  const out = [...slots]
  let start = 0
  for (let i = 1; i <= slots.length; i++) {
    if (i === slots.length || slots[i] !== slots[start]) {
      if (start > 0 && last(i - 1) - first(start) < least) {
        out.fill(out[start - 1]!, start, i)
      }
      start = i
    }
  }
  return out
}

// lanePlan's slots along each walk, held through a folded site: where a slot
// changes the lane ramps over `rampLength` of the narrower stretch from the joint,
// so it leaves a fork where it was and only then glides
function slotLanes(
  runs: readonly LaneRun[],
  { stepFrames, arcs }: ReturnType<typeof laneLines>,
  slots: ReadonlyMap<string, ReadonlyMap<number, number>>,
  rampLength: number,
  folded: ReadonlySet<string>,
) {
  runs.forEach((run, r) => {
    const s = arcs[r]!
    const steps = run.ids.length
    const own = run.ids.map(id =>
      folded.has(id) ? undefined : slots.get(id)?.get(run.walk),
    )
    let kept = own.find(slot => slot !== undefined) ?? 0
    const planned = own.map(slot => (kept = slot ?? kept))
    const first = (i: number) => s[run.starts[i]!]!
    const last = (i: number) => s[run.starts[i + 1]! - 1]!
    const held = settled(planned, first, last, 2 * rampLength)
    const lanes = (i: number) =>
      folded.has(run.ids[i]!) ? Infinity : (slots.get(run.ids[i]!)?.size ?? 0)
    const knots = run.ids.map((): SlotKnot[] => [])
    const rampOver = (from: number, to: number, a: number, b: number) => {
      for (let j = 0; j < steps; j++) {
        const lo = Math.max(a, first(j))
        const hi = Math.min(b, last(j))
        if (lo < hi) {
          for (const at of [lo, hi]) {
            knots[j]!.push({
              s: run.forward[j] ? at - first(j) : last(j) - at,
              slot: b > a ? from + ((to - from) * (at - a)) / (b - a) : to,
            })
          }
        }
      }
    }
    for (let i = 1; i < steps; i++) {
      const from = held[i - 1]!
      const to = held[i]!
      if (from !== to && lanes(i) <= lanes(i - 1)) {
        let end = i
        while (end + 1 < steps && held[end + 1] === to) {
          end++
        }
        const span = Math.min(rampLength, (last(end) - first(i)) / 2)
        rampOver(from, to, first(i), first(i) + span)
      } else if (from !== to) {
        let start = i - 1
        while (start > 0 && held[start - 1] === from) {
          start--
        }
        const span = Math.min(rampLength, (last(i - 1) - first(start)) / 2)
        rampOver(from, to, last(i - 1) - span, last(i - 1))
      }
    }
    stepFrames[r]!.forEach((frame, i) => {
      frame.slot = held[i]!
      if (knots[i]!.length > 0) {
        frame.ramp = knots[i]!.sort((a, b) => a.s - b.s)
      }
    })
  })
}

export function liftLanes(
  walks: readonly LiftedWalk[],
  nodePositions: Record<string, NodeSegment[]>,
  yToX: number,
  worldPerScreenPx: number,
  steps = walkSteps(
    walks.map(w => w.route),
    nodePositions,
  ),
  slots?: ReadonlyMap<string, ReadonlyMap<number, number>>,
  folded: ReadonlySet<string> = new Set(),
) {
  const threaded = threadsPasses(walks)
  const passes = walks.map(w => w.mostPasses)
  const reach = THREAD_REACH_PX * worldPerScreenPx
  const runs = laneRuns(steps, yToX, LANE_SMOOTHING_PX * worldPerScreenPx)
  const band =
    bandWidthPx(passes) * (threaded ? bandScale(passes) : 1) * worldPerScreenPx
  const lines = laneLines(
    runs,
    yToX,
    LANE_SMOOTHING_PX * worldPerScreenPx,
    band,
    threaded,
  )
  const threads = threaded
    ? walks.map(w =>
        walkThreads(
          w.route,
          w.passes,
          nodePositions,
          yToX,
          reach,
          w.routeSteps,
          w.circular,
        ),
      )
    : undefined
  const spans = threads
    ? bandSpans(
        runs,
        lines.arcs,
        threads.map(t => t.span),
        { reach, taper: THREAD_TAPER_PX * worldPerScreenPx },
      )
    : undefined
  if (spans && threads) {
    easeOffsets(
      runs,
      lines,
      spans,
      passes,
      threads,
      (THREAD_TAPER_PX / 2) * worldPerScreenPx,
      band / 2,
      bandScale(passes) * worldPerScreenPx,
    )
  } else if (slots) {
    slotLanes(runs, lines, slots, THREAD_TAPER_PX * worldPerScreenPx, folded)
  }
  const furthestShift = { dx: 0, dy: 0 }
  const seenShifts = new Set<VisitFrame['shifts']>()
  for (const byWalk of lines.frames.values()) {
    for (const { shifts } of byWalk.flat()) {
      if (seenShifts.has(shifts)) {
        continue
      }
      seenShifts.add(shifts)
      for (const shift of shifts) {
        furthestShift.dx = Math.max(furthestShift.dx, Math.abs(shift?.dx ?? 0))
        furthestShift.dy = Math.max(furthestShift.dy, Math.abs(shift?.dy ?? 0))
      }
    }
  }
  return { lines, threads, spans, furthestShift }
}
