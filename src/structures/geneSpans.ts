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

// The share of a gene in another from which one is where the other is
const MOSTLY = 1 / 2

export const sizeOf = (g: Span) => g.end - g.start

// Genes of one group, each place once: one copy can be annotated twice, as five of
// a haplotype's eleven AMY1 are, or by two names, as NUTM2E and NUTM2B. The
// shorter is kept, since a longer one can run over two
export function eachOnce(genes: readonly GeneModel[]) {
  const kept: GeneModel[] = []
  for (const gene of genes.toSorted((a, b) => sizeOf(a) - sizeOf(b))) {
    if (
      !kept.some(
        g =>
          g.strand * gene.strand >= 0 &&
          overlapBp(g, gene) >= MOSTLY * sizeOf(g),
      )
    ) {
      kept.push(gene)
    }
  }
  return kept.sort((a, b) => a.start - b.start)
}

export const isWhollyIn = (gene: Span, span: Span) =>
  shareIn(gene, [span]) >= WHOLLY

// A gene's exons, or its whole span where a file has none of them
export const exonsOf = ({ exons, start, end }: GeneModel) =>
  exons.length > 0 ? exons : [{ start, end }]

// A gene's coding sequence, or its exons where nothing states that: a deletion
// can take most of a last exon and none of the protein, as the one of APOBEC3B
// does of APOBEC3A
export const codingOf = (gene: GeneModel) =>
  gene.coding?.length ? gene.coding : exonsOf(gene)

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
