---
name: swap-marks-missing
description:
  A swap's name says neither block's size, and the key's glyph is what two
  neighbouring deletions draw. Swaps themselves are marked and named in every
  figure since 40.0.1.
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

## Not reviewed

An independent review of d17e6e6d's first version found three faults: the name
took a deletion's length off an arch others take too, a drop of strand could
lose a mark, and blocks laid straight counted as a loop. The fixes have tests
and passed 40.0.1's gates, but nobody has read them. Look at
`swapLabelCandidates`, `swapLoops` and `outerEnds` (`src/inversionLoops.ts`),
and the end of `transformedGraph` (`src/graphTransform.ts`).
