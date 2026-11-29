import { formatBp, groupDigits } from './graphLabels'

import type { GraphPath } from './types'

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
// reference, any one stretch it has off it, skips of it or inverts of it
// shorter than `belowBp`, however many such stretches add up to
export const threadFoldKey = (
  { belowBp }: { belowBp: number },
  reference: string,
) =>
  `not drawn: sequence shorter than ${groupDigits(belowBp)} bp that a haplotype adds to ${reference}, or skips or inverts of it, before rejoining it`

export const threadFoldShortKey = ({ belowBp }: { belowBp: number }) =>
  `differences under ${formatBp(belowBp)} not drawn`

// What a key says a fold's marks off the reference are, each where drawn
export const SITE_BAND_KEY = 'band: one site, several lengths'
export const SITE_STEPS_KEY = 'thickness: haplotypes this long or longer'
export const SITE_PALE_KEY = 'pale: not every haplotype this long'
export const SITE_RANGE_KEY = 'range: shortest to longest'
export const SITE_TICK_KEY = 'tick: a length'
export const siteGroupTickKey = (belowBp: number) =>
  `tick: a length, within ${formatBp(belowBp)}`
export const siteOffKey = (reference: string) =>
  `off ${reference}: sequence not compared`
// what a length written beside a line of a graph with walks measures
export const lengthLabelKey = (reference: string) =>
  `length: sequence off ${reference}`

// What a key says a lane of a fold is
export const THREAD_LANE_KEY =
  'a lane is the haplotypes that take one drawn route'
