import type { ThreadTrack, ThreadWalk } from './threadFold'
import type {
  Folded,
  InputNode,
  RunsInput,
  WalkFields,
} from '@jbrowse/graph-fold'

interface Detour {
  walk: number
  haplotype: string
  leaves: number
  rejoins: number
  ownBp: number
}

// The sites a thread fold merges into the reference, each by where its walks
// leave and rejoin it, every walk there under `belowBp` of its own sequence
// and of reference it skips and outside every branch of its own `fold` drew,
// and how many of them most of the fold's haplotypes carry
export function countFoldedSites(
  detours: readonly Detour[],
  belowBp: number,
  fold: Pick<Folded<WalkFields>, 'branches' | 'walks' | 'haplotypes'>,
) {
  const insideDrawn = ({ walk, leaves, rejoins }: Detour) => {
    const lo = Math.min(leaves, rejoins)
    const hi = Math.max(leaves, rejoins)
    const track = fold.walks[walk]?.track
    return fold.branches.some(
      ({ tracks, refStart, refEnd }) =>
        track !== undefined &&
        tracks.includes(track) &&
        (Math.max(lo, refStart) < Math.min(hi, refEnd) ||
          (refStart < lo && hi < refEnd)),
    )
  }
  const bySite = new Map<string, { carriers: Set<string>; under: boolean }>()
  const merged = detours.filter(detour => !insideDrawn(detour))
  for (const { haplotype, leaves, rejoins, ownBp } of merged) {
    const lo = Math.min(leaves, rejoins)
    const hi = Math.max(leaves, rejoins)
    const key = `${lo}:${hi}`
    const site = bySite.get(key) ?? { carriers: new Set(), under: true }
    site.carriers.add(haplotype)
    site.under &&= Math.max(ownBp, hi - lo) < belowBp
    bySite.set(key, site)
  }
  const folded = [...bySite.values()].filter(site => site.under)
  return {
    count: folded.length,
    common: folded.filter(site => 2 * site.carriers.size > fold.haplotypes)
      .length,
  }
}

// Each walk record's departures from the reference's record, the first
export function stepDetours(
  nodes: readonly InputNode[],
  tracks: readonly ThreadTrack[],
) {
  const lengthOf = new Map(nodes.map(node => [node.name, node.sequenceLength]))
  const named = (step: string) =>
    step.startsWith('-') && !lengthOf.has(step) ? step.slice(1) : step
  const bp = (name: string) => lengthOf.get(name) ?? 0
  const [reference, ...others] = tracks
  const startOf = new Map<string, number>()
  let at = reference?.indexOfFirstBase ?? 0
  for (const name of (reference?.sequence ?? []).map(named)) {
    if (!startOf.has(name)) {
      startOf.set(name, at)
    }
    at += bp(name)
  }
  return others.flatMap(({ haplotype, sequence }, other) => {
    const detours: Detour[] = []
    let last: { name: string; start: number } | undefined
    let ownBp = 0
    for (const name of sequence.map(named)) {
      const start = startOf.get(name)
      if (start === undefined) {
        ownBp += bp(name)
      } else {
        if (last) {
          const forward = start > last.start
          const leaves = forward ? last.start + bp(last.name) : last.start
          const rejoins = forward ? start : start + bp(name)
          if (ownBp > 0 || leaves !== rejoins) {
            detours.push({ walk: other + 1, haplotype, leaves, rejoins, ownBp })
          }
        }
        last = { name, start }
        ownBp = 0
      }
    }
    return detours
  })
}

// Each fragment's departures from the reference between its stretches on it
export function runDetours({
  tracks,
  offsets,
  stretches: { starts, bp, against, offBefore },
}: RunsInput<ThreadWalk>) {
  const end = (k: number) => starts[k]! + bp[k]!
  return tracks.flatMap(({ haplotype }, t) => {
    const detours: Detour[] = []
    for (let k = offsets[t]! + 1; k < offsets[t + 1]!; k++) {
      const leaves = against[k - 1] ? starts[k - 1]! : end(k - 1)
      const rejoins = against[k] ? end(k) : starts[k]!
      const ownBp = offBefore[k]!
      if (ownBp > 0 || leaves !== rejoins) {
        detours.push({ walk: t + 1, haplotype, leaves, rejoins, ownBp })
      }
    }
    return detours
  })
}
