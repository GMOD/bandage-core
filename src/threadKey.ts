import { formatBp, groupDigits } from './graphLabels'

import type { GraphPath } from './types'

// What a key or a hover calls a thread: the picks of a host's it holds by
// their own names, else its haplotype count, or the one walk it is
export function threadLabel(
  thread: Pick<GraphPath, 'count' | 'pieces'>,
  own: string,
  picked: readonly string[] = [],
) {
  const count = thread.count ?? 1
  return picked.length > 0 && count > 1
    ? picked.join(', ')
    : count > 1
      ? threadCount(thread)
      : thread.pieces
        ? `${own}, one of its ${thread.pieces} pieces here`
        : own
}

export const threadCount = ({ count = 1 }: Pick<GraphPath, 'count'>) =>
  `${groupDigits(count)} ${count === 1 ? 'haplotype' : 'haplotypes'}`

// What a key says a fold's marks off the reference are, each where drawn
export const SITE_PALE_KEY = 'not every haplotype this long'
export const SITE_TICK_KEY = 'tick: a length'
export const siteGroupTickKey = (belowBp: number) =>
  `tick: a length, within ${formatBp(belowBp)}`
export const offReferenceKey = (reference: string) =>
  `sequence not on ${reference}'s path`
export const siteOffKey = (reference: string) =>
  `not on ${reference}'s path: sequence not compared`
