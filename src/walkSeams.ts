import type { PathEnd } from './gfa/walkRuns'

// A seam: where a haplotype's contig goes on from one of its walk records to
// the next across sequence the graph has no step for. gfa-to-tabix from-gaf
// opens a new walk record wherever an assembly's alignment drifts 1 kb from
// the graph, so its seams are a little over 1 kb; a walk file states each as
// a departure whose own bp the file lacks (`missingBp`).

/**
 * The most bp of its contig a seam leaves out. Two records parted by more
 * stay two records with nothing drawn between: a break that long is not a
 * hop in an alignment
 */
export const SEAM_MAX_BP = 10_000

type SeamEnd = Pick<PathEnd, 'kind' | 'ownBp' | 'missingBp'>

export interface SeamRecord {
  start?: number
  end?: number
  ends?: { before: SeamEnd; after: SeamEnd }
}

// an end at a departure across bp the file holds no step of
const lacks = (end: SeamEnd | undefined): end is SeamEnd =>
  end?.kind === 'elsewhere' && end.missingBp > 0

/**
 * The bp the graph leaves out between two records of one contig, `last` the
 * lower on it, where they meet at a seam: the walk file states one departure
 * out of `last` and into `next` that lacks them, no more than SEAM_MAX_BP;
 * undefined where they do not
 */
export function seamBp(last: SeamRecord, next: SeamRecord) {
  const after = last.ends?.after
  const before = next.ends?.before
  return last.end !== undefined &&
    next.start !== undefined &&
    next.start > last.end &&
    lacks(after) &&
    lacks(before) &&
    after.ownBp === before.ownBp &&
    after.missingBp === before.missingBp &&
    after.missingBp <= SEAM_MAX_BP
    ? after.missingBp
    : undefined
}
