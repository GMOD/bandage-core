import { hasGeneSymbol } from '../genes/geneNames'
import { panSNContig } from '../pansn'

import type { GeneModel } from '../genes/genePins'
import type { Span } from './walkChanges'

// The share of a gene in a stretch from which it is wholly in it, its ends and
// a breakpoint's being uncertain, and of the length of the reference's coding
// sequence from which a copy is a whole one: 98 of 100 annotated copies have
// more
export const WHOLLY = 0.9
// The share of a gene up to which what is left or taken of it is next to none,
// and the share of haplotypes up to which what they have is not said of the rest
export const HARDLY = 0.1

export const overlapBp = (a: Span, b: Span) =>
  Math.min(a.end, b.end) - Math.max(a.start, b.start)

export const bpIn = (gene: Span, spans: readonly Span[]) =>
  spans.reduce((sum, span) => sum + Math.max(0, overlapBp(gene, span)), 0)

export const shareIn = (gene: Span, spans: readonly Span[]) =>
  bpIn(gene, spans) / (gene.end - gene.start)

export const isWhollyIn = (gene: Span, span: Span) =>
  shareIn(gene, [span]) >= WHOLLY

// A gene's coding sequence, or its exons where nothing states that: a deletion
// can take most of a last exon and none of the protein, as the one of APOBEC3B
// does of APOBEC3A
export const codingOf = ({ coding, exons }: GeneModel) => coding ?? exons

export const codingBp = (gene: GeneModel) =>
  codingOf(gene).reduce((sum, { start, end }) => sum + end - start, 0)

export const codingShareIn = (gene: GeneModel, spans: readonly Span[]) =>
  codingOf(gene).reduce((sum, part) => sum + bpIn(part, spans), 0) /
  codingBp(gene)

// Whether a variant ends inside the region
export const isWithin = (v: Span, region: Span) =>
  v.start >= region.start && v.end <= region.end

// Those of `genes` on the chromosome a region is on, under its name alone or
// with its assembly's
export const genesOn = (genes: readonly GeneModel[], refName: string) =>
  genes.filter(g => panSNContig(g.refName) === panSNContig(refName))

// The genes of `region` with a symbol, and how many of each the reference has.
// One that runs on past its edge is in `across` alone, since a haplotype's own
// can end up on either side of it
export function referenceCounts(genes: readonly GeneModel[], region: Span) {
  const counts = new Map<string, number>()
  const met = genes.filter(
    g => hasGeneSymbol(g.name) && overlapBp(g, region) > 0,
  )
  const across = new Set(
    met.filter(g => !isWhollyIn(g, region)).map(g => g.name),
  )
  for (const { name } of met) {
    if (!across.has(name)) {
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return { counts, across }
}
