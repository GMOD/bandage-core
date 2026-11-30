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

// What a key says a fold's marks off the reference are, each where drawn
export const SITE_PALE_KEY = 'not every haplotype this long'
export const SITE_TICK_KEY = 'tick: a length'
export const siteGroupTickKey = (belowBp: number) =>
  `tick: a length, within ${formatBp(belowBp)}`
export const siteOffKey = (reference: string) =>
  `off ${reference}: sequence not compared`
