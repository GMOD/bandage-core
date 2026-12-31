---
name: large-variants-open
description:
  What still reads badly, or does not draw, where a window of 0.4 to 6 Mb holds
  large structural variants, found by drawing 27 HPRC loci on 2026-12-31.
---

# Large structural variants: what is open

27 loci of the HPRC 2.1 walk file were drawn with `bandage-figure`, folded at
`auto`, 1,400 px wide. Two faults were fixed then: lengths of one junction were
a loop each, and the reference dipped toward a common insertion.

## Variants whose breakpoints differ by a few kb are drawn one by one

- At IGH (chr14:105.6-106.9 Mb) and NBPF (chr1:146.0-149.5 Mb) dozens of skips
  and loops run side by side, each from its own breakpoints
- graph-fold's `snap` draws them at the most carried one's. At the fold's
  threshold IGH's SVG went from 793 to 446 KB and NBPF's from 288 to 198, and at
  50 bp only to 728 and 284
- Two things stand in the way. A fold of an events file's totals refuses a
  `snap` over 50 bp (`APART_BP`), so one region would draw differently by the
  file it is read from. And a skip is labelled with the one length it is drawn
  at, where the skips joined to it can differ by up to the threshold: it needs a
  range, as a loop has
- LPA's KIV-2 is another matter: its loops start a 5.5 kb repeat unit apart,
  over the threshold

## bandage-figure runs out of memory on large windows

- chr6:32.4-32.8 Mb and chr8:6.9-12.7 Mb end in "JavaScript heap out of memory".
  With a 24 GB heap the first draws in 89 s, and the second had not finished in
  280 s
- It reads every step of every walk, then folds most of them away. Reading and
  folding were most of the time in the three windows profiled, not layout
- A figure folded to threads could read runs (`getRunsForRange`,
  `foldThreadRuns`), as jb2hubs does where a cut is refused. What the key says
  of hidden variants, and `sites`, have to be checked against a cut's first

## A long junction that turns strand hangs far below the drawing

At 22q11 (chr22:18.5-21.6 Mb) and 3q29 (chr3:195.5-197.7 Mb) a junction between
places over 1 Mb apart is a short node at the bottom of a deep V of two bare
links, which takes about half of the drawing's height. The depth is
graph-stress-layout's. No other depth was tried.
