import { branchLabel } from '@jbrowse/graph-fold'

import { groupDigits } from './graphLabels'

import type { Branch } from '@jbrowse/graph-fold'

/**
 * A stretch of the reference, `start` to `end`, that the graph has `haplotypes` skip
 * although their own contigs have it near by. The list beside a walk file names them,
 * which @gmod/gfa-tabix's MovedCopiesFile reads.
 */
export interface MovedCopy {
  start: number
  end: number
  haplotypes: readonly string[]
}

/**
 * A branch in words, by what its walks do: `skips 45.5 kb, 306 haplotypes`, `adds
 * 4.9 kb, 1 haplotype` or `skips 707 kb, adds 3.8 kb, 1 haplotype`. A haplotype can
 * have elsewhere what its walk skips, so none of it is called a deletion.
 */
export const routeLabel = (branch: Branch, crossing?: number) =>
  branchLabel(branch, crossing)
    .replace(/^deletion /, 'skips ')
    .replace(/^insertion /, 'adds ')
    .replace(/^(.+?) in place of (\S+ \w+)/, 'skips $2, adds $1')

/**
 * What the list says of the `haplotypes` of a skip: `; 316 of them have as much of
 * their own beside it`, or nothing where it names none, or where they add sequence in
 * place of what they skip, which can be the copy.
 */
export function movedText(
  { kind, refStart, refEnd, beyond = refStart }: Branch,
  haplotypes: readonly string[],
  movedCopies: readonly MovedCopy[],
  belowBp: number,
) {
  const [from, to] = [Math.min(refStart, beyond), Math.max(refEnd, beyond)]
  const size = to - from
  // less of the skip stands out of the stretch than the fold draws, and than half
  const holds = ({ start, end }: MovedCopy) =>
    size - (Math.min(to, end) - Math.max(from, start)) <
    Math.min(belowBp, size / 2)
  const named = new Set(
    kind === 'deletion'
      ? movedCopies.filter(holds).flatMap(copy => copy.haplotypes)
      : [],
  )
  const n = haplotypes.filter(haplotype => named.has(haplotype)).length
  const who =
    n < haplotypes.length
      ? `${groupDigits(n)} of them`
      : n === 1
        ? 'it'
        : 'all of them'
  return n === 0
    ? ''
    : `; ${who} ${n === 1 ? 'has as much of its' : 'have as much of their'} own beside it`
}
