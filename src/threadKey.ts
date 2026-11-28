import { formatBp, groupDigits } from './graphLabels'

import type { GraphPath, Sites } from './types'

// What a key or a hover calls a thread: its haplotype count with the picks
// of a host's it holds, or the one walk it is
export function threadLabel(
  thread: Pick<GraphPath, 'count' | 'pieces'>,
  own: string,
  picked: readonly string[] = [],
) {
  const count = thread.count ?? 1
  return count > 1
    ? `${threadCount(thread)}${
        picked.length > 0 ? `, ${picked.join(', ')} among them` : ''
      }`
    : thread.pieces
      ? `${own}, one of its ${thread.pieces} pieces here`
      : own
}

export const threadCount = ({ count = 1 }: Pick<GraphPath, 'count'>) =>
  `${groupDigits(count)} ${count === 1 ? 'haplotype' : 'haplotypes'}`

// What a key says a fold leaves out: between two places a haplotype meets the
// reference, any one stretch it has off it or skips of it shorter than
// `belowBp`, however many such stretches add up to
export const threadFoldKey = (
  { belowBp }: { belowBp: number },
  reference: string,
) =>
  `not drawn: sequence shorter than ${groupDigits(belowBp)} bp that a haplotype adds to ${reference} or skips of it before rejoining it`

export const threadFoldShortKey = ({ belowBp }: { belowBp: number }) =>
  `differences under ${formatBp(belowBp)} not drawn`

// What a key says one node a fold draws off the reference stands for: the
// haplotypes that leave and rejoin the reference at the same places, at every
// length they have there where sites are collapsed and at near lengths where
// they are open, which graph-fold never compares base by base
export const threadBranchKey = (reference: string, sites: Sites = 'open') =>
  sites === 'collapsed'
    ? `a node off ${reference} holds the haplotypes that leave and rejoin it at the same places, at every length they have there: as thick at each point as those at least that long, with a tick at each length; their sequence is not compared, so it may differ inside it`
    : `a node off ${reference} groups the haplotypes that leave and rejoin it at the same places with sequence of similar length; that sequence is not compared, so theirs may differ inside it`

export const threadBranchShortKey = (sites: Sites = 'open') =>
  sites === 'collapsed'
    ? 'a node off the reference holds every length at its place, thick as the haplotypes at least so long; not compared by sequence'
    : 'a node off the reference groups by place and length, not by sequence'

// What a key says a lane of a fold is
export const THREAD_LANE_KEY =
  'a lane is the haplotypes that take one drawn route'
