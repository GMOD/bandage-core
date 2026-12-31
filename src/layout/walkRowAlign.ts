import { barEnd } from './walkRowDraw'

import type { WalkRowLink } from './walkRowLinks'
import type { WalkRow } from './walkRows'

// A match no further off than this share of the view reads as lined up
const LINED_UP = 0.01

// The share of the best placement's lined-up bp that keeps a row where it is
const HOLD = 0.8

// Matches whose offsets differ by no more than this share of the longest bar
// hold one offset
const ONE_OFFSET = 0.0015

/** How far each row's bar is slid right, in bp, the reference's first */
export type WalkRowShifts = readonly number[]

/** A stretch of the rows' axis, 0 where the reference's bar starts */
export interface RowsWindow {
  start: number
  end: number
}

type Stretch = Omit<WalkRowLink, 'row'>

/** What rows are lined up by, from `walkRowGuides` */
export interface WalkRowGuides {
  /** by row, what lines it up with the row above */
  above: readonly (readonly Stretch[])[]
  /** by row, what lines it up with the reference, `a` along the reference */
  reference: readonly (readonly Stretch[])[]
}

const bpOf = ({ a0, a1 }: Stretch) => a1 - a0
const offsetOf = ({ a0, a1, b0, b1 }: Stretch) => (a0 + a1 - b0 - b1) / 2
const totalBp = (stretches: readonly Stretch[]) =>
  stretches.reduce((bp, s) => bp + bpOf(s), 0)

const follows = (next: Stretch, last: Stretch, slack: number) =>
  next.a0 >= last.a1 - slack && next.b0 >= last.b1 - slack

const liesBetween = (s: Stretch, a: Stretch, b: Stretch, slack: number) =>
  (s.a0 >= a.a1 - slack && s.a1 <= b.a0 + slack) ||
  (Math.min(s.b0, s.b1) >= a.b1 - slack && Math.max(s.b0, s.b1) <= b.b0 + slack)

// Two matches at one offset make one across what lies between them, where the
// matches at that offset outweigh those between at any other. A graph can give
// two haplotypes' own copies of a repeat separate nodes and join one to a copy
// elsewhere, and the sequence either side says which copy is in its place.
function bridged(
  stretches: readonly Stretch[],
  forward: readonly Stretch[],
  slack: number,
): Stretch[] {
  const out: Stretch[] = []
  let i = 0
  while (i < forward.length) {
    let held = forward[i]!
    let next = i + 1
    for (let j = forward.length - 1; j >= next; j--) {
      const far = forward[j]!
      if (
        follows(far, held, slack) &&
        Math.abs(offsetOf(far) - offsetOf(held)) <= slack
      ) {
        const between = stretches.filter(
          s => s !== far && liesBetween(s, held, far, slack),
        )
        const agreeing = between.filter(
          s => s.b1 > s.b0 && Math.abs(offsetOf(s) - offsetOf(held)) <= slack,
        )
        if (
          totalBp(between) - totalBp(agreeing) <
          bpOf(held) + bpOf(far) + totalBp(agreeing)
        ) {
          held = { a0: held.a0, a1: far.a1, b0: held.b0, b1: far.b1 }
          next = j + 1
        }
      }
    }
    out.push(held)
    i = next
  }
  return out
}

// The matches with the most bp that run in one order down both rows
function heaviestPath(stretches: readonly Stretch[], slack: number) {
  const best: { bp: number; path: Stretch[] }[] = []
  for (const s of stretches) {
    const before = best.reduce(
      (top, o) =>
        o.bp > top.bp && follows(s, o.path.at(-1)!, slack) ? o : top,
      { bp: 0, path: [] as Stretch[] },
    )
    best.push({ bp: before.bp + bpOf(s), path: [...before.path, s] })
  }
  return best.reduce((top, o) => (o.bp > top.bp ? o : top), {
    bp: 0,
    path: [] as Stretch[],
  }).path
}

function guidesOf(stretches: readonly Stretch[], slack: number) {
  const forward = stretches.filter(s => s.b1 > s.b0).sort((x, y) => x.a0 - y.a0)
  return heaviestPath(bridged(stretches, forward, slack), slack)
}

const slackOf = (rows: readonly Pick<WalkRow, 'bp' | 'runs'>[]) =>
  ONE_OFFSET * rows.reduce((bp, row) => Math.max(bp, barEnd(row)), 0)

/** Of the stretches two rows share, those that line the rows up */
export function inOneOrder<S extends Stretch>(
  rows: readonly Pick<WalkRow, 'bp' | 'runs'>[],
  stretches: readonly S[],
): S[] {
  const slack = slackOf(rows)
  const guides = guidesOf(stretches, slack)
  return stretches
    .filter(
      s =>
        s.b1 > s.b0 &&
        guides.some(
          g =>
            s.a0 >= g.a0 - slack &&
            s.a1 <= g.a1 + slack &&
            s.b0 >= g.b0 - slack &&
            s.b1 <= g.b1 + slack &&
            Math.abs(offsetOf(s) - offsetOf(g)) <= slack,
        ),
    )
    .sort((x, y) => x.a0 - y.a0)
}

/**
 * What `walkRowShifts` lines rows up by: of the ribbons between neighbours,
 * and of those between the reference and each row, the ones that run in one
 * order along both rows. A turned stretch, a moved one, and a copy matched
 * away from the place the sequence round it says are left out.
 */
export function walkRowGuides(
  rows: readonly Pick<WalkRow, 'bp' | 'runs'>[],
  links: readonly WalkRowLink[],
  toReference: readonly WalkRowLink[] = [],
): WalkRowGuides {
  const slack = slackOf(rows)
  const between = Map.groupBy(
    links.filter(link => !link.apart),
    link => link.row + 1,
  )
  const reference = Map.groupBy(toReference, link => link.row)
  const byRow = (of: Map<number, WalkRowLink[]>) =>
    rows.map((_, row) => guidesOf(of.get(row) ?? [], slack))
  return { above: byRow(between), reference: byRow(reference) }
}

interface Offset {
  shift: number
  bp: number
}

// The shift that puts each match in view under its own stretch of the placed
// row, which `a` runs along
function offsetsInView(
  stretches: readonly Stretch[],
  placed: number,
  view: RowsWindow,
): Offset[] {
  return stretches.flatMap(({ a0, a1, b0, b1 }) => {
    const from = Math.max(a0, view.start - placed)
    const to = Math.min(a1, view.end - placed)
    const middle = (from + to) / 2
    const under = b0 + ((middle - a0) / (a1 - a0)) * (b1 - b0)
    return to > from ? [{ shift: placed + middle - under, bp: to - from }] : []
  })
}

const linedUpBp = (offsets: readonly Offset[], shift: number, within: number) =>
  offsets.reduce(
    (bp, o) => (Math.abs(o.shift - shift) <= within ? bp + o.bp : bp),
    0,
  )

function bestShift(offsets: readonly Offset[], held: number, within: number) {
  const best = offsets
    .map(({ shift }) => ({ shift, bp: linedUpBp(offsets, shift, within) }))
    .reduce(
      (top, o) =>
        o.bp > top.bp ||
        (o.bp === top.bp &&
          Math.abs(o.shift - held) < Math.abs(top.shift - held))
          ? o
          : top,
      { shift: held, bp: 0 },
    )
  return linedUpBp(offsets, held, within) >= HOLD * best.bp ? held : best.shift
}

const turnedOver = ({ a0, a1, b0, b1 }: Stretch): Stretch => ({
  a0: b0,
  a1: b1,
  b0: a0,
  b1: a1,
})

/**
 * Where each row slides to so what it shares with its neighbour lines up over
 * `view`. Row `lead` stays at its `held` shift and the rows either side are
 * placed outward from it. A row with nothing in view to line it up with its
 * neighbour goes by the reference, and with nothing there keeps its place
 * against its neighbour.
 */
export function walkRowShifts(
  guides: WalkRowGuides,
  o: { view: RowsWindow; held?: WalkRowShifts; lead?: number },
): WalkRowShifts {
  const { view, held = [], lead = 0 } = o
  const within = (view.end - view.start) * LINED_UP
  const heldAt = (row: number) => held[row] ?? 0
  const shifts = guides.above.map((_, row) => heldAt(row))
  const at = (row: number) => shifts[row] ?? 0
  const kept = (row: number, neighbour: number) =>
    at(neighbour) + heldAt(row) - heldAt(neighbour)
  for (let row = Math.min(lead, shifts.length) - 1; row >= 0; row--) {
    const below = (guides.above[row + 1] ?? []).map(turnedOver)
    shifts[row] = bestShift(
      offsetsInView(below, at(row + 1), view),
      kept(row, row + 1),
      within,
    )
  }
  for (let row = lead + 1; row < shifts.length; row++) {
    const above = offsetsInView(guides.above[row] ?? [], at(row - 1), view)
    shifts[row] = bestShift(
      above.length > 0
        ? above
        : offsetsInView(guides.reference[row] ?? [], at(0), view),
      kept(row, row - 1),
      within,
    )
  }
  return shifts
}

/** The shifts that line rows up over the whole of their bars, the reference's 0 */
export const wholeRowShifts = (
  guides: WalkRowGuides,
  rows: readonly Pick<WalkRow, 'bp' | 'runs'>[],
) =>
  walkRowShifts(guides, {
    view: { start: 0, end: rows[0] ? barEnd(rows[0]) : 0 },
  })
