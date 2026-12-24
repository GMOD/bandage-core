---
name: swap-marks-missing
description:
  Two blocks in swapped order go unmarked in a figure with no fold step, and
  under FMMM the key has the swap's row but the drawing seldom has its label.
---

# Swaps that go unmarked or unlabelled

1. **No mark without a fold step.** `withWalkedSwaps` marks swaps from the
   walks, and a figure reaches it only through `foldedCut`, which
   `graphTransform.ts` calls for a fold step alone. The same graph drawn with no
   fold shows two plain skips, which read as two deletions. A fold step with a
   `threshold` of 0, which folds nothing, marks them: seen on 2026-12-24 with
   blocks of 30 and 50 kb and three P lines
2. **No label under FMMM.** The word `swapped` has one place to stand, between
   its two arches (`swapLabelCandidates`, `graphLabels.ts`), which there is
   among the loop's own nodes, so 190 of 200 random swaps had the key's row and
   no label, and 3 of 200 under stress. An inversion's loop has places beside,
   over and under it: give a swap the same
3. **The label is all that tells a swap from two deletions.** The key's glyph is
   two arches side by side, as two neighbouring deletions draw, near THO2 at
   arabidopsis Chr1:8.45 and 8.77 Mb, and the label gives neither block's size.
   Look at this once 1 and 2 are in

One swap is known in the hosted files, at arabidopsis Chr1:20.27-21.03 Mb: check
each step on it.
