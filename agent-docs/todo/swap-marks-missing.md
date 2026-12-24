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
   `threshold` of 0, which folds nothing, marks them. On 2026-12-24 none of 10
   random swaps was marked with no fold step, and all 200 were at 0
2. **No label under FMMM.** The word `swapped` has one place to stand, between
   its two arches (`swapLabelCandidates`, `graphLabels.ts`), which there is
   among the loop's own nodes. Of 200 random swaps on 2026-12-24 (blocks of 10
   to 100 kb, a figure 860 by 300 px), 185 had the key's row and no label, and
   so had all of 60 folded at 5 kb. Under stress all 200 had the label. An
   inversion's loop has places beside, over and under it: give a swap the same
3. **The label is all that tells a swap from two deletions.** The key's glyph is
   two arches side by side, as two neighbouring deletions draw, near THO2 at
   arabidopsis Chr1:8.45 and 8.77 Mb, and the label gives neither block's size.
   Look at this once 1 and 2 are in

One swap is known in the hosted files, at arabidopsis Chr1:20.27-21.03 Mb: check
each step on it.
