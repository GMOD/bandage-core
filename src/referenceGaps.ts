import { END_KINDS } from './gfa/walkRuns'

import type { FoldedChanges, RunsFoldedAway } from '@jbrowse/graph-fold'

/**
 * The runs of N in the reference, `[start, end)` in order, as @gmod/gfa-tabix
 * takes them.
 */
export type ReferenceGaps = readonly (readonly [number, number])[]

function gapBp(gaps: ReferenceGaps, start: number, end: number) {
  let bp = 0
  for (const [a, b] of gaps) {
    bp += Math.max(0, Math.min(b, end) - Math.max(a, start))
  }
  return bp
}

// Whether a walk with `ownBp` in place of the reference from `start` to `end` says
// nothing of what it lacks, by the rule of `gfa-to-tabix fold --drop-n-skips`: at
// least half of it is N, so how long it is isn't known, or the bases that are known
// come to less than the fold draws
export function saysNothing(
  gaps: ReferenceGaps,
  start: number,
  end: number,
  ownBp: number,
  belowBp: number,
) {
  const bp = end - start
  const n = gapBp(gaps, start, end)
  return (
    n > 0 && ((ownBp < bp && 2 * n >= bp) || Math.max(ownBp, bp - n) < belowBp)
  )
}

// The stretches of the reference that tracks walk, in the order they walk them, and
// what each does past its last and before its first, as graph-fold's foldRuns
// takes them
interface Tracks {
  offsets: Int32Array
  stretches: {
    starts: Float64Array
    bp: Float64Array
    against: Uint8Array
    offBefore: Float64Array
  }
  leadBp: Float64Array
  tailBp: Float64Array
  ends: Record<
    'before' | 'after',
    {
      kinds: Uint8Array
      pos: Float64Array
      ownBp: Float64Array
      missingBp: Float64Array
    }
  >
  foldedAway?: RunsFoldedAway
}

// The changes folded away that say something of a walk, and by stretch the reference
// that those which say nothing skip
function saidChanges(
  folded: FoldedChanges,
  gaps: ReferenceGaps,
  belowBp: number,
): { said: FoldedChanges; silent: Map<number, Stretch[]> } {
  const { from, to, starts, skippedBp, addedBp } = folded
  const isSilent = Uint8Array.from(starts, (start, c) =>
    skippedBp[c]! > 0 &&
    saysNothing(gaps, start, start + skippedBp[c]!, addedBp[c]!, belowBp)
      ? 1
      : 0,
  )
  const silent = new Map<number, Stretch[]>()
  if (!isSilent.includes(1)) {
    return { said: folded, silent }
  }
  const order: number[] = []
  const bounds = [0]
  for (let k = 0; k < from.length; k++) {
    for (let i = from[k]!; i < to[k]!; i++) {
      const change = folded.order[i]!
      if (isSilent[change]) {
        const start = starts[change]!
        const skipped = { start, end: start + skippedBp[change]! }
        silent.set(k, [...(silent.get(k) ?? []), skipped])
      } else {
        order.push(change)
      }
    }
    bounds.push(order.length)
  }
  return {
    said: { ...folded, from: bounds.slice(0, -1), to: bounds.slice(1), order },
    silent,
  }
}

interface Stretch {
  start: number
  end: number
}

// The parts of `spans` that none of `walked` covers
const without = (spans: readonly Stretch[], walked: readonly Stretch[]) =>
  walked.reduce<Stretch[]>(
    (left, { start, end }) =>
      left.flatMap(span =>
        end <= span.start || span.end <= start
          ? [span]
          : [
              { start: span.start, end: start },
              { start: end, end: span.end },
            ].filter(part => part.start < part.end),
      ),
    [...spans],
  )

/**
 * Has each of `tracks` walk the reference it skips where nothing is said of that
 * (saysNothing), as a fold draws a walk past a difference too small to draw. A
 * stretch grows to the next one, or to the edge of what is `drawn` where the walk
 * comes back past it. Beside an inversion the stretch outside it grows, where the
 * track holds both its sides. A change the read folded away of which nothing is said
 * is no longer listed. Returns, for each track, the reference it is drawn along and
 * does not walk, so that what counts haplotypes leaves it out there.
 */
export function walkReferenceGaps(
  tracks: Tracks,
  drawn: { start: number; end: number },
  belowBp: number,
  gaps: ReferenceGaps,
) {
  const crossed: Stretch[][] = Array.from(
    { length: tracks.offsets.length - 1 },
    () => [],
  )
  if (gaps.length === 0) {
    return crossed
  }
  const { offsets, stretches, leadBp, tailBp, ends, foldedAway } = tracks
  const { starts, bp, against, offBefore } = stretches
  const inside = gaps.filter(([a, b]) => a < drawn.end && b > drawn.start)
  const changes = foldedAway?.kind === 'changes' ? foldedAway : undefined
  const { said, silent } = changes
    ? saidChanges(changes, inside, belowBp)
    : { said: undefined, silent: new Map<number, Stretch[]>() }
  if (said) {
    tracks.foldedAway = said
  }
  const endOf = (k: number) => starts[k]! + bp[k]!
  // where the reference read on the near side of the gap before stretch `next`, its
  // own or the last one's, starts and ends: a change folded away in a stretch parts it
  const facing = (k: number, next: number) => {
    const { from, to, order } = changes ?? {}
    const [first, past] = [from?.[k] ?? 0, to?.[k] ?? 0]
    const whole = { start: starts[k]!, end: endOf(k) }
    if (!changes || !order || first === past) {
      return whole
    }
    const c = order[k === next ? first : past - 1]!
    return (k === next) === (against[k] === 0)
      ? { ...whole, end: changes.starts[c]! }
      : { ...whole, start: changes.starts[c]! + changes.skippedBp[c]! }
  }
  const walked = Array.from(starts, (start, k) => ({
    start,
    end: start + bp[k]!,
  }))
  const grow = (k: number, start: number, end: number) => {
    starts[k] = start
    bp[k] = end - start
  }
  for (let p = 0; p + 1 < offsets.length; p++) {
    const [first, last] = [offsets[p]!, offsets[p + 1]! - 1]
    // whether the walk is on `strand` again past the turn away from k, by `step`
    const comesBack = (k: number, step: 1 | -1, strand: 0 | 1) => {
      let i = k
      while (i >= first && i <= last && against[i] !== strand) {
        i += step
      }
      return i >= first && i <= last
    }
    for (let k = first + 1; k <= last; k++) {
      const [from, onto] = [facing(k - 1, k), facing(k, k)]
      const up = onto.start >= from.end
      const [low, high] = up ? [k - 1, k] : [k, k - 1]
      const [start, end] = up ? [from.end, onto.start] : [onto.end, from.start]
      const strand = up ? 0 : 1
      const outside = [k - 1, k].find(i => against[i] === strand)
      if (
        outside !== undefined &&
        start < end &&
        comesBack(k - 1, -1, strand) &&
        comesBack(k, 1, strand) &&
        saysNothing(inside, start, end, offBefore[k]!, belowBp)
      ) {
        offBefore[k] = against[k] === against[k - 1] ? 0 : offBefore[k]!
        if (outside === low) {
          grow(low, starts[low]!, end)
        } else {
          grow(high, start, endOf(high))
        }
      }
    }
    for (const [side, k, offBp] of [
      ['before', first, leadBp],
      ['after', last, tailBp],
    ] as const) {
      const { kinds, pos, ownBp, missingBp } = ends[side]
      const up = (side === 'after') === (against[k] === 0)
      const [start, end] = up ? [endOf(k), pos[p]!] : [pos[p]!, starts[k]!]
      if (
        first <= last &&
        END_KINDS[kinds[p]!] === 'beyond' &&
        missingBp[p] === 0 &&
        saysNothing(gaps, start, end, ownBp[p]!, belowBp)
      ) {
        grow(k, up ? starts[k]! : drawn.start, up ? drawn.end : endOf(k))
        kinds[p] = END_KINDS.indexOf('edge')
        pos[p] = NaN
        ownBp[p] = NaN
        offBp[p] = 0
      }
    }
    const held = walked.slice(first, last + 1)
    const own = held.flatMap((stretch, i) =>
      without([stretch], silent.get(first + i) ?? []),
    )
    crossed[p] = without(
      held
        .flatMap(({ start, end }, i) => [
          { start: starts[first + i]!, end: start },
          { start: end, end: endOf(first + i) },
          ...(silent.get(first + i) ?? []),
        ])
        .filter(({ start, end }) => start < end),
      own,
    )
  }
  return crossed
}

const nameOf = (step: string) => step.replace(/^-/, '')

interface ReferenceStep {
  step: string
  start: number
  end: number
}

/**
 * walkReferenceGaps of tracks that are steps, each a node's name after `-` where it
 * is read reversed. `reference` holds the steps of the reference that `drawn`
 * spans, in its order, and `lengths` the bp of the others. Returns the steps with what
 * walkReferenceGaps returns, and marks in `ends` what no longer leaves the window.
 */
export function stepReferenceGaps(
  tracks: readonly string[][],
  ends: Tracks['ends'],
  {
    reference,
    lengths,
    drawn,
  }: {
    reference: readonly ReferenceStep[]
    lengths: ReadonlyMap<string, number>
    drawn: { start: number; end: number }
  },
  belowBp: number,
  gaps: ReferenceGaps,
) {
  if (gaps.length === 0) {
    return { steps: tracks, crossed: tracks.map((): Stretch[] => []) }
  }
  const byName = new Map(reference.map(node => [nameOf(node.step), node]))
  const offsets = [0]
  const held: { start: number; end: number; against: number; off: string[] }[] =
    []
  const stepsOf: string[][] = []
  const tails: string[][] = []
  for (const steps of tracks) {
    let off: string[] = []
    let last: (typeof held)[number] | undefined
    for (const step of steps) {
      const node = byName.get(nameOf(step))
      if (!node) {
        off.push(step)
        continue
      }
      const against = step === node.step ? 0 : 1
      const joins =
        last?.against === against &&
        off.length === 0 &&
        (against ? last.start === node.end : last.end === node.start)
      if (last && joins) {
        last.start = Math.min(last.start, node.start)
        last.end = Math.max(last.end, node.end)
        stepsOf.at(-1)!.push(step)
      } else {
        last = { start: node.start, end: node.end, against, off }
        held.push(last)
        stepsOf.push([step])
        off = []
      }
    }
    tails.push(off)
    offsets.push(held.length)
  }
  const bpOf = (steps: readonly string[]) =>
    steps.reduce((bp, step) => bp + (lengths.get(nameOf(step)) ?? 0), 0)
  const first = new Set(offsets)
  const walked = {
    offsets: Int32Array.from(offsets),
    stretches: {
      starts: Float64Array.from(held, ({ start }) => start),
      bp: Float64Array.from(held, ({ start, end }) => end - start),
      against: Uint8Array.from(held, ({ against }) => against),
      offBefore: Float64Array.from(held, ({ off }, k) =>
        first.has(k) ? 0 : bpOf(off),
      ),
    },
    leadBp: Float64Array.from(tracks, (_, p) =>
      bpOf(held[offsets[p]!]?.off ?? []),
    ),
    tailBp: Float64Array.from(tails, bpOf),
    ends,
  }
  const lead = walked.leadBp.slice()
  const crossed = walkReferenceGaps(walked, drawn, belowBp, gaps)
  const { starts, bp, offBefore } = walked.stretches
  // How many of the reference's steps start before `pos`. They are in its order, and
  // each stretch asks twice, so reading them all takes minutes in a wide view
  const startBefore = (pos: number) => {
    let [low, high] = [0, reference.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (reference[middle]!.start < pos) {
        low = middle + 1
      } else {
        high = middle
      }
    }
    return low
  }
  const between = (start: number, end: number, against: number) => {
    if (start >= end) {
      return []
    }
    const steps = reference
      .slice(startBefore(start), startBefore(end))
      .filter(node => node.end <= end)
      .map(({ step }) =>
        against ? (step.startsWith('-') ? nameOf(step) : `-${step}`) : step,
      )
    return against ? steps.reverse() : steps
  }
  const drawnSteps = tracks.map((steps, p) => {
    if (offsets[p] === offsets[p + 1]) {
      return steps
    }
    const out: string[] = []
    for (let k = offsets[p]!; k < offsets[p + 1]!; k++) {
      const { start, end, against, off } = held[k]!
      const grown = { start: starts[k]!, end: starts[k]! + bp[k]! }
      const below = between(grown.start, start, against)
      const above = between(end, grown.end, against)
      const skipsOff =
        k === offsets[p]
          ? lead[p]! > 0 && walked.leadBp[p] === 0
          : bpOf(off) > 0 && offBefore[k] === 0
      for (const part of [
        skipsOff ? [] : off,
        against ? above : below,
        stepsOf[k]!,
        against ? below : above,
      ]) {
        for (const step of part) {
          out.push(step)
        }
      }
    }
    return bpOf(tails[p]!) > 0 && walked.tailBp[p] === 0
      ? out
      : [...out, ...tails[p]!]
  })
  return { steps: drawnSteps, crossed }
}
