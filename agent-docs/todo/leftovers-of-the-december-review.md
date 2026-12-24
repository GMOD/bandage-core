---
name: leftovers-of-the-december-review
description:
  Small faults found by reviewing 37.0.0 to 39.3.0 on 2026-12-24 and left, each
  with where it is and how to see it. None states a wrong number.
---

# Left from the review of 24 December

## The haplotype figure

- A gene named `LOC…` or `ENS…` that a haplotype lacks is not in its row where
  annotations are given (`hasGeneSymbol` in `haplotypeGenes.ts`), and is where
  they are not. It matters most for a species with few gene symbols
- `removes KRTAP4-11 and KRTAP4-12, replaces KRTAP4-16 and KRTAP4-9, but both still have both`
  reads as if nothing was lost (`stillText`, `geneEffect.ts`)
- Insertions at different places in one gene can pass for a repeat in a panel of
  a few haplotypes (`innerRepeat`, `copyNumbers.ts`): 4 of 60,200 random draws
  of 5 to 40 haplotypes. They would have to overlap, or be duplications
- Of three variants that look alike, two can be told apart by the same words

## Layouts and keys

- Under FMMM the word `swapped` has one place to stand, among the loop's own
  nodes, so 190 of 200 random swaps had the key's row and no label, and 3 of 200
  under stress (`graphLabels.ts`). An inversion's loop has places beside, over
  and under it
- `legend.invalid` is read for ordinal and threshold scales alone
  (`graphKey.ts`), and nothing says so for the others
- An unrolled tube map can still turn back where a walk starts in the middle of
  the graph: 2 of 900 random graphs. The order is tubemap-core's
