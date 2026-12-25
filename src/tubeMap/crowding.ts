// Marks too close to tell apart are drawn fainter, so that together they shade
// a stretch and never blacken it. A mark with room round it keeps its ink.
const MAX_SHADE = 0.15
const REACH_PX = 16
// px of play, so rounding in a pan moves no mark in or out of reach
export const PLAY_PX = 1e-6

export interface Mark {
  // the mark's place across the pane, in screen px
  px: number
  // px of ink it lays across the pane
  ink: number
}

// A mark's extent down the pane
export interface Span {
  y0: number
  y1: number
}

// Where boxes start and end, as ranks among `ranks` y values: equal values
// share a rank and a higher one ranks higher
export interface Rows {
  top: Int32Array
  foot: Int32Array
  ranks: number
}

// Boxes' y values in order, each once, and where each box's two lie among
// them. Sorting is most of what boxes cost, so a picture does it once.
export function sortRows(boxes: readonly Span[]) {
  const ys = new Set<number>()
  for (const { y0, y1 } of boxes) {
    ys.add(y0)
    ys.add(y1)
  }
  const values = Float64Array.from(ys).sort()
  const placeOf = new Map<number, number>()
  values.forEach((v, i) => placeOf.set(v, i))
  return {
    values,
    top: Int32Array.from(boxes, b => placeOf.get(b.y0)!),
    foot: Int32Array.from(boxes, b => placeOf.get(b.y1)!),
  }
}

// The rows of the boxes `at` those places, as `y` puts them on screen, where it
// only rises or only falls. Values it rounds together share a rank.
export function rowsOnScreen(
  { values, top, foot }: ReturnType<typeof sortRows>,
  y: (v: number) => number,
  at: readonly number[],
): Rows {
  const n = values.length
  const falls = n > 0 && y(values[n - 1]!) < y(values[0]!)
  const rank = new Int32Array(n)
  let ranks = 0
  let last: number | undefined
  for (let k = 0; k < n; k++) {
    const i = falls ? n - 1 - k : k
    const on = y(values[i]!)
    if (on !== last) {
      ranks++
      last = on
    }
    rank[i] = ranks - 1
  }
  return {
    top: Int32Array.from(at, i => rank[top[i]!]!),
    foot: Int32Array.from(at, i => rank[foot[i]!]!),
    ranks,
  }
}

// Counts of ranked values, for how many lie at or under a rank: a Fenwick tree
function tally(ranks: number) {
  const tree = new Int32Array(ranks + 1)
  return {
    add(rank: number, n: number) {
      for (let i = rank + 1; i <= ranks; i += i & -i) {
        tree[i]! += n
      }
    },
    upTo(rank: number) {
      let n = 0
      for (let i = rank + 1; i > 0; i -= i & -i) {
        n += tree[i]!
      }
      return n
    },
  }
}

// How many of the boxes let in lie beside one of them: all but those that end
// above it or start below it
function besideCounter({ top, foot, ranks }: Rows) {
  const tops = tally(ranks)
  const feet = tally(ranks)
  return {
    move(i: number, n: 1 | -1) {
      tops.add(top[i]!, n)
      feet.add(foot[i]!, n)
    },
    count: (i: number) => tops.upTo(foot[i]! - 1) - feet.upTo(top[i]!),
  }
}

// Per mark, the ink over the px from it to REACH_PX to one side, `step` -1 or
// 1, of the marks it lies beside: 0 for a mark alone there, 1 and over where
// no px is clear
function crowds(marks: readonly Mark[], step: -1 | 1, beside?: Rows) {
  const n = marks.length
  const out = new Float64Array(n)
  const rows = beside && besideCounter(beside)
  const begin = step === 1 ? n - 1 : 0
  let far = begin
  let ink = 0
  for (let k = 0, i = begin; k < n; k++, i -= step) {
    const mark = marks[i]!
    ink += mark.ink
    rows?.move(i, 1)
    while (Math.abs(marks[far]!.px - mark.px) > REACH_PX + PLAY_PX) {
      ink -= marks[far]!.ink
      rows?.move(far, -1)
      far -= step
    }
    const all = Math.abs(far - i) + 1
    const count = rows ? rows.count(i) : all
    // boxes all lay the same ink
    out[i] = ((ink * count) / all / REACH_PX) * (1 - 1 / count)
  }
  return out
}

function mostAlphas(before: Float64Array, after: Float64Array) {
  return Array.from(before, (b, i) => {
    const crowd = Math.max(b, after[i]!)
    return crowd > MAX_SHADE ? MAX_SHADE / crowd : 1
  })
}

// The most opacity each mark of one row, in order across the pane, can have
// beside its neighbours: 1 where it stands clear. Off the more crowded of its
// two sides, so the end of a crowded stretch is no darker than its middle, and
// off the marks alone, so a pan changes none.
export function crowdedAlphas(marks: readonly Mark[]) {
  return mostAlphas(crowds(marks, -1), crowds(marks, 1))
}

// The same for boxes of one ink each, on rows of their own
export function crowdedBoxAlphas(boxes: readonly Mark[], rows: Rows) {
  return mostAlphas(crowds(boxes, -1, rows), crowds(boxes, 1, rows))
}
