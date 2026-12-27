import { panSNSample } from '../pansn'
import { genesOn, isWhollyIn, overlapBp } from './geneSpans'

import type { GeneModel } from '../genes/genePins'
import type { HaplotypeGenes } from './haplotypeGenes'
import type { HaplotypeStructures, StructureVariant } from './structures'

const NOT_KNOWN = 'NA'

// `skips:25265419-25335744:-70326`, the reference's bases from 1 as a region
// is written, or for a variant that skips none the base it goes in after, and
// then the bp skipped and added
function variantId({
  kind,
  start,
  end,
  deletedBp,
  insertedBp,
}: StructureVariant) {
  const does =
    kind === 'deletion' ? 'skips' : kind === 'insertion' ? 'adds' : kind
  const place = start === end ? `${start}` : `${start + 1}-${end}`
  const change =
    kind === 'inversion'
      ? ''
      : `:${deletedBp > 0 ? `-${deletedBp}` : ''}${insertedBp > 0 ? `+${insertedBp}` : ''}`
  return `${does}:${place}${change}`
}

/**
 * The haplotypes of `structures` as a tab-separated table for R or a
 * spreadsheet, a line for each: its sample, its stretch of its own contig, its
 * variants, and how many it has of each gene, or of near copies counted
 * together, by `haplotypeGenes`. `NA` is a number not settled, and all there is
 * of a haplotype that cannot be followed across the region. A gene the region's
 * edge cuts is in no column, since only copies inside the region are counted
 *
 * @category Figures
 */
export function haplotypeTable(
  structures: HaplotypeStructures,
  genes: readonly GeneModel[] = [],
  haplotypeGenes?: HaplotypeGenes,
) {
  const { variants, combinations, regionSpans, notCounted } = structures
  const cut = new Set(
    genesOn(genes, structures.refName)
      .filter(g => overlapBp(g, structures) > 0 && !isWhollyIn(g, structures))
      .map(g => g.name),
  )
  const columns = (haplotypeGenes?.groups ?? []).flatMap((group, i) => {
    const inside = group.names.filter(name => !cut.has(name))
    return group.referenceCopies === 0 && inside.length < group.names.length
      ? []
      : [{ name: (inside.length > 0 ? inside : group.names).join('/'), i }]
  })
  const spans = new Map(regionSpans.map(span => [span.haplotype, span]))
  const counted = combinations.flatMap(({ haplotypeNames, variantIndexes }) =>
    haplotypeNames.map(name => {
      const span = spans.get(name)
      const own = haplotypeGenes?.byHaplotype.get(name)
      return [
        name,
        panSNSample(name),
        span?.contig ?? NOT_KNOWN,
        span ? span.start + 1 : NOT_KNOWN,
        span?.end ?? NOT_KNOWN,
        span ? (span.reversed ? '-' : '+') : NOT_KNOWN,
        variantIndexes.map(i => variantId(variants[i]!)).join(';') || 'none',
        ...columns.map(({ i }) => own?.groups[i]!.copies ?? NOT_KNOWN),
      ]
    }),
  )
  const heads = [
    'haplotype',
    'sample',
    'contig',
    'start',
    'end',
    'strand',
    'variants',
    ...columns.map(({ name }) => name),
  ]
  const others = notCounted.map(({ haplotypeName }) => [
    haplotypeName,
    panSNSample(haplotypeName),
    ...heads.slice(2).map(() => NOT_KNOWN),
  ])
  return `${[
    heads,
    ...[...counted, ...others].sort(([a], [b]) =>
      String(a).localeCompare(String(b), 'en', { numeric: true }),
    ),
  ]
    .map(cells => cells.join('\t'))
    .join('\n')}\n`
}
