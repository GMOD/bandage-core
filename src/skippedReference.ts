import { bpLabel, branchLabel } from '@jbrowse/graph-fold'

import { groupDigits } from './graphLabels'
import { maxOf, minOf } from './util/minMax'

import type { Branch } from '@jbrowse/graph-fold'

// A deletion is reference a haplotype lacks at a place. A walk that skips a stretch
// is one unless the haplotype has another walk on the stretch, as dog Sonar#1 has
// on 388 of the 413 kb one pass of its contig skips at chr26:25,858,085, or the
// walk's two sides of it run opposite ways, as beside an inversion. Of those, and
// of a skip that the read holds one side of, a label says only that it is skipped

export interface Stretch {
  start: number
  end: number
  // read reversed
  against: boolean
}

// The reference each walk record of a haplotype steps in a read, in its order
export type WalkedReference = ReadonlyMap<
  string,
  readonly (readonly Stretch[])[]
>

function heldBp(records: readonly (readonly Stretch[])[], span: Span) {
  const held = records
    .flatMap(record =>
      record.filter(({ start, end }) => start < span.end && end > span.start),
    )
    .sort((a, b) => a.start - b.start)
  let at = span.start
  let bp = 0
  for (const { start, end } of held) {
    const from = Math.max(at, start)
    at = Math.max(at, Math.min(end, span.end))
    bp += Math.max(0, at - from)
  }
  return bp
}

type Span = Pick<Stretch, 'start' | 'end'>

// Whether a record leaves the reference at one side of `span` and comes back on at
// the other the same way round. A thread can go from side to side over two breaks,
// with a turn between them too short to draw, which no one record does
function crosses(record: readonly Stretch[], span: Span) {
  let forward = false
  let reversed = false
  return record.some(({ start, end, against }) => {
    const back = against
      ? reversed && end === span.start
      : forward && start === span.end
    forward ||= !against && end === span.start
    reversed ||= against && start === span.end
    return back
  })
}

// graph-fold's label of a branch, `deletion 413 kb, 1 haplotype` or `3.8 kb in place
// of 707 kb, 1 haplotype`, saying only that the reference is skipped
const skipLabel = (label: string, elsewhere: string) =>
  label
    .replace(/^deletion (\S+ \w+)/, `skips $1${elsewhere}`)
    .replace(/^(.+?) in place of (\S+ \w+)/, `skips $2${elsewhere}, adds $1`)

/**
 * How many of `haplotypes` lack what `branch` skips, and its label: what lacks it,
 * then one count of the others, `deletion 94.2 kb, 246 of 452 spanning haplotypes;
 * 127 more skip it and have some of it elsewhere`, or where none lacks it, how much
 * they have, `skips 413 kb, has 388 kb of it elsewhere, 1 haplotype`. Nothing is
 * said of what they have where the read does not show it of each. Of the bp a
 * haplotype has and the bp it lacks, the lesser is left out where it is under
 * `belowBp`, as a fold under it draws no difference that small
 */
export function skippedReference(
  branch: Branch,
  haplotypes: readonly string[],
  walked: WalkedReference,
  belowBp: number,
  crossing: number | undefined,
) {
  const span = { start: branch.refStart, end: branch.refEnd }
  const size = span.end - span.start
  // what each haplotype that does not lack it has, 0 where the read does not show it
  const had = haplotypes.flatMap(haplotype => {
    const records = walked.get(haplotype) ?? []
    if (!records.some(record => crosses(record, span))) {
      return [0]
    }
    const bp = heldBp(records, span)
    const lacks = bp < belowBp && bp < size - bp
    return lacks ? [] : [size - bp < belowBp ? size : bp]
  })
  const [least, most] = [minOf(had), maxOf(had)]
  const lacking = haplotypes.length - had.length
  const range =
    bpLabel(least) === bpLabel(most)
      ? bpLabel(most)
      : `${bpLabel(least)} to ${bpLabel(most)}`
  const label = (n: number) =>
    branchLabel({ ...branch, haplotypes: n, open: false }, crossing)
  const [skip, have] = had.length === 1 ? ['skips', 'has'] : ['skip', 'have']
  const elsewhere =
    least === 0
      ? ''
      : ` and ${have} ${least === size ? 'it' : 'some of it'} elsewhere`
  return {
    lacking,
    label:
      lacking === 0
        ? skipLabel(
            label(had.length),
            least === 0
              ? ''
              : `, has ${least === size ? 'it' : `${range} of it`} elsewhere`,
          )
        : had.length === 0
          ? label(lacking)
          : `${label(lacking)}; ${groupDigits(had.length)} more ${skip} it${elsewhere}`,
  }
}
