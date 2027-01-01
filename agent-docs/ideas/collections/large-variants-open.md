---
name: large-variants-open
description:
  What still reads badly, or does not draw, where a window of 0.4 to 6 Mb holds
  large structural variants, found by drawing 27 HPRC loci on 2026-12-31.
---

# Large structural variants: what is open

27 loci of the HPRC 2.1 walk file were drawn with `bandage-figure`, folded at
`auto`, 1,400 px wide. Fixed then: lengths of one junction were a loop each, the
reference dipped toward a common insertion, and `bandage-figure` ran out of
memory on the largest.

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

## A change in pieces is one change in graph-fold and none in jb2hubs' rows

- graph-fold's `joinPieces` draws an insertion or a deletion that the graph
  splits into pieces, each under the fold's threshold, as one change. It is off
  (`JOINS`), since jb2hubs' rows and its check go by gfa-tabix's
  `joinDepartures`, which jb2hubs holds a copy of
- With it on, 10 of 339 HPRC windows of that check fail beside AMY1: the graph
  draws a change of 1 to 1.9 kb where a row says "No change of 1 kb or more", as
  for 111 haplotypes at chr6:32,667,886 and 127 at chr22:17,876,721. The others
  are in chr2:240.6, chr8:38.5, chr10:133.4, chr12:130.0 and 133.0, chr19:2.7,
  chr22:45.1 and chrX:149.9 Mb
- One rule should serve both, in a package both take. Which of the two is right
  at those windows was not looked into

## Some loops still do not say how many haplotypes have them

- Size labels give the count since 2026-12-31, and 26 of 186 over these loci
  have none. Of AMY1's loops the one most haplotypes have, 75-77.9 kb, is one:
  no place beside it is clear for two lines
- A tip that leaves the drawing, as `33.6 kb replaced by 41.3 kb`, is another,
  and an inversion whose links and readers differ in number

## A long junction that turns strand hangs far below the drawing

At 22q11 (chr22:18.5-21.6 Mb) and 3q29 (chr3:195.5-197.7 Mb) a junction between
places over 1 Mb apart is a short node at the bottom of a deep V of two bare
links, which takes about half of the drawing's height. The depth is
graph-stress-layout's. No other depth was tried.
