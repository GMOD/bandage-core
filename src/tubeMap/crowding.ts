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

// A mark with an extent down the pane, which crowds only those beside it
export interface MarkBox extends Mark {
  y0: number
  y1: number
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
function besideCounter(boxes: readonly MarkBox[]) {
  const ys = new Set<number>()
  for (const { y0, y1 } of boxes) {
    ys.add(y0)
    ys.add(y1)
  }
  const rankOf = new Map([...ys].sort((a, b) => a - b).map((y, i) => [y, i]))
  const top = boxes.map(b => rankOf.get(b.y0)!)
  const foot = boxes.map(b => rankOf.get(b.y1)!)
  const tops = tally(ys.size)
  const feet = tally(ys.size)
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
function crowds(
  marks: readonly Mark[],
  step: -1 | 1,
  boxes?: readonly MarkBox[],
) {
  const n = marks.length
  const out = new Float64Array(n)
  const rows = boxes && besideCounter(boxes)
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
export function crowdedBoxAlphas(boxes: readonly MarkBox[]) {
  return mostAlphas(crowds(boxes, -1, boxes), crowds(boxes, 1, boxes))
}
