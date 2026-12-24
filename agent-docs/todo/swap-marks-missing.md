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
Chr1:20.27-21.03 Mb: draw it before and after.
