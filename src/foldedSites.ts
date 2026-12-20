import type { HiddenSite } from './types'
import type { Folded, WalkFields } from '@jbrowse/graph-fold'

// The sites a thread fold merged into the reference, each where its walks
// leave the reference and rejoin it, on the reference graph-fold counts from
// the reference track's `indexOfFirstBase`, and whether most of the fold's
// haplotypes carry it
export const foldedSitesOf = (
  {
    mergedSites,
    haplotypes,
  }: Pick<Folded<WalkFields>, 'mergedSites' | 'haplotypes'>,
  refName: string,
): HiddenSite[] =>
  mergedSites.map(site => ({
    refName,
    start: Math.min(site.leaves, site.rejoins),
    end: Math.max(site.leaves, site.rejoins),
    common: 2 * site.haplotypes > haplotypes,
  }))
