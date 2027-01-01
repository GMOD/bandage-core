import { inOneOrder } from './walkRowAlign'
import { barEnd } from './walkRowDraw'
import { barOf } from './walkRowLinks'

import type { WalkRowLink } from './walkRowLinks'
import type { WalkRow } from './walkRows'

// Shorter than this share of the longest bar, what a row has between two
// ribbons is too little to say it has sequence there
const LEAST = 0.01

type Stretch = Omit<WalkRowLink, 'row'>

const overlap = (from: number, to: number, x0: number, x1: number) =>
  Math.max(0, Math.min(to, Math.max(x0, x1)) - Math.max(from, Math.min(x0, x1)))

// Whether ribbons that turn cover most of a gap on both rows, which say what
// lies in it
const turnedOver = (gap: Stretch, stretches: readonly Stretch[]) => {
  const turned = stretches.filter(s => s.b0 > s.b1)
  const upper = turned.reduce(
    (bp, s) => bp + overlap(gap.a0, gap.a1, s.a0, s.a1),
    0,
  )
  const lower = turned.reduce(
    (bp, s) => bp + overlap(gap.b0, gap.b1, s.b0, s.b1),
    0,
  )
  return upper * 2 >= gap.a1 - gap.a0 && lower * 2 >= gap.b1 - gap.b0
}

/**
 * Between each two neighbouring rows, the stretches where both have sequence
 * and no ribbon joins them: the graph takes the two by separate paths there,
 * and says nothing of how alike they are.
 */
export function rowsApart(
  rows: readonly WalkRow[],
  links: readonly WalkRowLink[],
): WalkRowLink[] {
  const least = LEAST * rows.reduce((bp, row) => Math.max(bp, barEnd(row)), 0)
  const compared = rows.map(row => barOf(row) !== undefined)
  const between = Map.groupBy(links, link => link.row)
  return rows.flatMap((upper, row) => {
    const lower = rows[row + 1]
    const stretches = between.get(row) ?? []
    const path = inOneOrder(rows, stretches)
    const starts = [{ a1: 0, b1: 0 }, ...path]
    const ends = lower
      ? [...path, { a0: barEnd(upper), b0: barEnd(lower) }]
      : []
    return compared[row] && compared[row + 1]
      ? ends.flatMap((end, i) => {
          const start = starts[i] ?? { a1: 0, b1: 0 }
          const gap = { a0: start.a1, a1: end.a0, b0: start.b1, b1: end.b0 }
          return Math.min(gap.a1 - gap.a0, gap.b1 - gap.b0) >= least &&
            !turnedOver(gap, stretches)
            ? [{ row, ...gap, apart: true as const }]
            : []
        })
      : []
  })
}
