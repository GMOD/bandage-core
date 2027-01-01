# ADR-015: No row per haplotype is drawn from the graph

**Status:** accepted, 2027-01-01.

## Context

- Walk rows drew each haplotype's walk as a bar along its own bp, colored by
  reference position, with ribbons and letters for the nodes that bars share.
- The maintainer wants a row per haplotype to be multi-way synteny: the
  haplotype's own genes, and ribbons to the next row from sequence alignments.
  JBrowse and ggjbrowse draw that from minimap2 output.
- Measured on HPRC v2.1 against minimap2 (ggbandage `docs/adr/0001`):
  - Over 15 random windows the ribbons matched 99.90% of bases, so they were
    right in ordinary regions.
  - At copy-number loci they were not: 59% agreement at AMY1 and 86% at C4. At
    KIV-2 they left out 57 kb that two neighboring rows share.
  - About a third of the bp drawn as off the reference's path had a copy in
    GRCh38 that the row did not already use.
  - Blocks given different letters could be identical in sequence.

## Decision

- The `walkrows` layout, the `rows` part of the spec, `repeats.key`, the strip
  under a figure and every export that served them are removed.
- The choice rests on what a row per haplotype should be, more than on accuracy:
  of two reviews, one advised keeping the bars without letters, and the other
  advised removing them later.
- There is no replacement in core, which has no aligner and no host.

## Consequences

- Nothing here draws a haplotype along its own length but the pass bar. Threads,
  panels and the tube map draw it along the graph.
- Someone with a GFA and no alignments has no row per haplotype. They need
  minimap2 and JBrowse or ggjbrowse.
- `data.haplotypes` is read by a cut alone.
