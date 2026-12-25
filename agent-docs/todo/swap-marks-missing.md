---
name: swap-marks-missing
description:
  A swap's name says neither block's size, and the key's glyph is what two
  neighbouring deletions draw. A swap with a deletion right beside it is
  miscounted. Swaps themselves are marked in every figure since 40.0.1.
---

# A swap's name does not say its blocks' sizes

The name is all that tells a swap from two deletions. The key's glyph is two
arches side by side, as two neighbouring deletions draw, near THO2 at
arabidopsis Chr1:8.45 and 8.77 Mb, and the name, `swapped, 10 hap.`, gives
neither block's size, which the hover does.

Try `278 kb and 486 kb swapped, 10 hap.` where it has room, on a reader who has
not seen it. `swapLabelCandidates` (`src/graphLabels.ts`) already falls back to
shorter words. One swap is known in the hosted files, at arabidopsis
Chr1:20.27-21.03 Mb: draw it before and after, over 20.0-21.3 Mb under FMMM and
stress. Try several folds and widths, since where the name lands turns on them:
40.0.1 changed that drawing at 5 of 9 under FMMM, and at none folded at 10 kb.

## Rarer faults a review found on 2026-12-24

- A haplotype with a deletion right beside its swap is counted as lacking a
  block it has. With REF `>a>x>b>c>d`, H1 `>a>x>c>b>d` and H2-H4 `>a>c>b>d`, all
  four swap b and c, and the name says one does. `swapsOf`
  (`src/rearrangements.ts`) asks that the link over the first block leave where
  the link back arrives, and theirs leaves from before x
- A graph drawn with no strand (`unstrand`) shows an inversion of two blocks as
  two skips, so as two deletions, of sequence its walk has. So it does a block
  moved and turned, `>a<c>b>d`, which 40.0.1 alone called a swap
- A haplotype whose one contig reads two blocks swapped and whose other lacks
  one of them has that deletion drawn as the swap alone, with no length and no
  row in the key: `swappedOn` compares haplotypes, and the two contigs are one

A name is left out where no place for it is free. Of 80 anchored figures of
random graphs folded at 2 kb, each with the length of an arch the swap shares
with a deletion, about 35 have no name. The key's row still says it.
