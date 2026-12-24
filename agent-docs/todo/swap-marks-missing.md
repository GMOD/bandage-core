---
name: swap-marks-missing
description:
  Swaps are marked and named in every figure since 2026-12-24. Left are
  panbandage, which marks none where its spec has no transform, and a name that
  says neither block's size.
---

# What the swap marks still lack

Two blocks some haplotypes read in swapped order are marked with or without a
fold step, and named under FMMM as under stress: all of 100 random swaps, where
FMMM had named 15 of 200.

1. **panbandage marks none without a transform.** `transformed` in its
   `src/transform.ts` calls `transformedGraph` once a step, so never for a spec
   with no steps. Call it once there with the spec as it is, after the core
   release that has this
2. **The name is all that tells a swap from two deletions.** The key's glyph is
   two arches side by side, as two neighbouring deletions draw, near THO2 at
   arabidopsis Chr1:8.45 and 8.77 Mb, and the name gives neither block's size,
   which the hover does. Try `278 kb and 486 kb swapped, 10 hap.` where it has
   room, on a reader who has not seen it

One swap is known in the hosted files, at arabidopsis Chr1:20.27-21.03 Mb: check
each step on it. It draws the same before and after the marks of 2026-12-24.
