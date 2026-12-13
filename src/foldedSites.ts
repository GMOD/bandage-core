import type { Folded, WalkFields } from '@jbrowse/graph-fold'

// The sites a thread fold merged into the reference, and how many of them
// most of its haplotypes carry
export const foldedSitesOf = ({
  mergedSites,
  haplotypes,
}: Pick<Folded<WalkFields>, 'mergedSites' | 'haplotypes'>) => ({
  count: mergedSites.length,
  common: mergedSites.filter(site => 2 * site.haplotypes > haplotypes).length,
})
