import { bpLabel, branchLabel } from '@jbrowse/graph-fold'

import { groupDigits } from './graphLabels'
import { pushTo } from './util/groups'
import { maxOf, minOf } from './util/minMax'

import type { ReferenceGaps } from './referenceGaps'
import type { Branch } from '@jbrowse/graph-fold'

// A deletion is reference a haplotype lacks at a place. A walk that skips a stretch
// is one unless the haplotype has another walk on the stretch, as dog Sonar#1 has
// on 388 of the 413 kb one pass of its contig skips at chr26:25,858,085, or has it
// near by as sequence of its own, or the walk's two sides of it run opposite ways, as
// beside an inversion. Of those, and of a skip that the read holds one side of, a
// label says only that it is skipped

export interface Stretch {
  start: number
  end: number
  // read reversed
  against: boolean
  // bp off the reference that the walk has since its stretch before this one
  own: number
}

type Records = readonly (readonly Stretch[])[]

type Span = Pick<Stretch, 'start' | 'end'>

/**
 * A stretch of the reference, `start` to `end`, that the graph has `haplotypes` skip
 * although their own contigs have it near by, at `copies` on the reference. The list
 * beside a walk file names them, which @gmod/gfa-tabix's MovedCopiesFile reads.
 */
export interface MovedCopy extends Span {
  copies: readonly Span[]
  haplotypes: readonly string[]
}

/**
 * The listed stretches of a read's sequence, or `unread` where a host can't read the
 * list.
 */
export type MovedCopies = readonly MovedCopy[] | 'unread'

// Every skip this long that is no loss is on the list
const LISTED_BP = 1000

// What a read holds of the reference: the stretches each walk record of a haplotype
// steps, in its order, and from where to where it was read, without an end on a side
// where the reference has no more. `moved` is what the list says of each haplotype,
// where there is one
export interface WalkedReference {
  records: ReadonlyMap<string, Records>
  read: Span
  moved?: ReadonlyMap<string, readonly MovedCopy[]> | 'unread'
}

// where a read cannot say what a haplotype has of the reference, so that no skip in
// it is called a deletion
export const WALKED_UNTOLD: WalkedReference = {
  records: new Map(),
  read: { start: -Infinity, end: Infinity },
}

// `reference` is the stretches of its own walk, which goes on past the read's sides
// that `goesOn` names
export const walkedReference = (
  records: WalkedReference['records'],
  reference: readonly Stretch[],
  goesOn: { start: boolean; end: boolean },
): WalkedReference => ({
  records,
  read: {
    start: goesOn.start ? minOf(reference.map(s => s.start)) : -Infinity,
    end: goesOn.end ? maxOf(reference.map(s => s.end)) : Infinity,
  },
})

/**
 * `walked` with what a host knows beside the read. Where it can't read the
 * reference's runs of N or the list of moved copies, no skip is called a deletion.
 */
export function walkedBeside(
  walked: WalkedReference,
  referenceGaps: ReferenceGaps | undefined,
  movedCopies: MovedCopies | undefined,
): WalkedReference {
  const told =
    referenceGaps === 'unread' || movedCopies === 'unread'
      ? WALKED_UNTOLD
      : walked
  if (movedCopies === undefined || movedCopies === 'unread') {
    return movedCopies ? { ...told, moved: movedCopies } : told
  }
  const moved = new Map<string, MovedCopy[]>()
  for (const copy of movedCopies) {
    for (const haplotype of copy.haplotypes) {
      pushTo(moved, haplotype, copy)
    }
  }
  return { ...told, moved }
}

function heldBp(stretches: readonly Span[], span: Span) {
  const held = stretches
    .filter(({ start, end }) => start < span.end && end > span.start)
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

// How near in size a piece of a haplotype's own is to what it skips, for the two to
// be said together
const LIKE_SIZE = 0.02

// Whether a haplotype has one piece of its own of the size of `span`, within its
// length on either side. The graph does not say what sequence that is. At C4 and
// GSTM1 it is the copy the haplotype is drawn without, in 191 of HPRC's haplotypes,
// set down beside the place it is skipped. Elsewhere it can be an insertion of like
// size, so a label says only that it is there. Its own sequence there taken together
// has the size of the skip by chance, beside 26% of the deletions in rice
function hasLikeBeside(records: Records, { start, end }: Span) {
  const size = end - start
  const near = (base: number) => base >= start - size && base <= end + size
  return records.some(record =>
    record.some((stretch, k) => {
      const last = record[k - 1]
      const left = last?.against ? last.start : last?.end
      const back = stretch.against ? stretch.end : stretch.start
      return (
        left !== undefined &&
        Math.abs(stretch.own - size) < LIKE_SIZE * size &&
        (near(left) || near(back)) &&
        // and not in place of it
        !(Math.min(left, back) === start && Math.max(left, back) === end)
      )
    }),
  )
}

/**
 * Whether what `branch` adds is a listed copy of any of `haplotypes`, which then gained
 * nothing: it stands inside the place of the copy, but for less than the fold draws
 */
export function addsMovedCopy(
  { insertedBp, refStart, refEnd }: Branch,
  haplotypes: readonly string[],
  { moved }: WalkedReference,
  belowBp: number,
) {
  const isInside = ({ start, end }: Span) =>
    refStart > start - belowBp && refEnd < end + belowBp
  return (
    insertedBp > 0 &&
    (moved === 'unread' ||
      haplotypes.some(haplotype =>
        moved?.get(haplotype)?.some(({ copies }) => copies.some(isInside)),
      ))
  )
}

/**
 * graph-fold's label of a branch, `deletion 413 kb, 1 haplotype`, `3.8 kb in place of
 * 707 kb, 1 haplotype` or `insertion 4.9 kb, 1 haplotype`, saying only what the route
 * does: `skips 413 kb`, `skips 707 kb, adds 3.8 kb` or `adds 4.9 kb`
 */
export const routeLabel = (label: string, elsewhere = '') =>
  label
    .replace(/^deletion (\S+ \w+)/, `skips $1${elsewhere}`)
    .replace(/^insertion /, 'adds ')
    .replace(/^(.+?) in place of (\S+ \w+)/, `skips $2${elsewhere}, adds $1`)

/**
 * How many of `haplotypes` lack what `branch` skips, and its label: what lacks it,
 * then one count of the others and what is true of each, `deletion 32.7 kb, 46
 * haplotypes; 109 more skip it and have as much of their own beside it`. Where none
 * lacks it, that they skip it, `skips 413 kb, has 388 kb of it elsewhere, 1
 * haplotype`. Nothing more is said where the read does not show both sides of the
 * skip on one walk of each, or what it adds there is a listed copy, or the read ends
 * within the skip's length of it, where a copy set down beside it would not be seen. Of
 * the bp a haplotype has and the bp it does not, the lesser is left out where it is
 * under `belowBp`, as a fold under it draws no difference that small
 */
export function skippedReference(
  branch: Branch,
  haplotypes: readonly string[],
  walked: WalkedReference,
  belowBp: number,
  crossing: number | undefined,
) {
  const { records: recordsOf, read, moved } = walked
  const span = { start: branch.refStart, end: branch.refEnd }
  const size = span.end - span.start
  const has = (bp: number) => bp >= belowBp || bp >= size - bp
  const list = moved === 'unread' ? undefined : moved
  // the list would name whoever has a stretch this long near by, in the read or past
  // it, so no length tells
  const listed = list !== undefined && size >= LISTED_BP
  const sawBeside =
    listed || (span.start - size >= read.start && span.end + size <= read.end)
  const had: number[] = []
  let [lacking, beside, untold] = [0, 0, 0]
  for (const haplotype of haplotypes) {
    const records = recordsOf.get(haplotype) ?? []
    const told =
      records.some(record => crosses(record, span)) &&
      !addsMovedCopy(branch, [haplotype], walked, belowBp)
    const bp = heldBp(records.flat(), span)
    const nearBp = heldBp(list?.get(haplotype) ?? [], span)
    if (!told) {
      untold += 1
    } else if (has(bp)) {
      had.push(size - bp < belowBp ? size : bp)
    } else if (
      has(nearBp)
        ? size - nearBp < belowBp
        : !listed && hasLikeBeside(records, span)
    ) {
      beside += 1
    } else if (has(nearBp) || !sawBeside) {
      untold += 1
    } else {
      lacking += 1
    }
  }
  const others = had.length + beside + untold
  const [least, most] = [bpLabel(minOf(had)), bpLabel(maxOf(had))]
  // what the others have, `amount` said only where it is of all of them
  const have = (verb: string, their: string, amount?: string) =>
    [
      ...(had.length > 0
        ? [
            minOf(had) === size
              ? 'it elsewhere'
              : `${amount && beside === 0 ? amount : 'some'} of it elsewhere`,
          ]
        : []),
      ...(beside > 0 ? [`as much of ${their} own beside it`] : []),
    ]
      .map((words, i) => (i === 0 ? `${verb} ${words}` : words))
      .join(' or ')
  const label = (n: number) =>
    branchLabel({ ...branch, haplotypes: n, open: false }, crossing)
  const one = others === 1
  const more = `${groupDigits(others)} more ${one ? 'skips' : 'skip'} it${untold > 0 ? '' : ` and ${one ? have('has', 'its') : have('have', 'their')}`}`
  return {
    lacking,
    label:
      lacking === 0
        ? routeLabel(
            label(others),
            untold > 0
              ? ''
              : `, ${have('has', 'its', least === most ? most : `${least} to ${most}`)}`,
          )
        : others === 0
          ? label(lacking)
          : `${label(lacking)}; ${more}`,
  }
}
