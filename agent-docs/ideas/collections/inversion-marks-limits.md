---
name: inversion-marks-limits
description:
  Where an inversion's rail, a skip beside it or a swap's label is missing, or
  can be false, after the rails were laid over the reference read backwards.
---

# What the inversion and swap marks still miss

A record of limits, not a list of work. Swaps that go unmarked or unlabelled are
in [swap-marks-missing](../../todo/swap-marks-missing.md).

On whole chromosomes of the four hosted Minigraph-Cactus graphs (arabidopsis,
dog, fly, rice), 80 rails of 10 kb or more are drawn. The haplotype that reads
most of a rail's stretch backwards reads at least 80% of it at 68, 50-80% at 9
and less at 3, rice chr6:13.27-18.51, chr10:7.07-7.38 and chr11:24.60-24.93 Mb,
where it lacks the rest.

## Missing

- An inversion with one of its two links in the file has no rail where no walks
  are loaded, since such a link alone is as often false: over the zooms the
  hosted pages draw without walks, rails less than half read backwards fell from
  32 to 4, and 23 at least half read backwards went too: 9 with one end in the
  file, 11 whose pieces at a breakpoint are too long for it
  (`TURNED_PIECE_SHARE`) and 3 whose pieces fork. gfa-to-tabix has the walks
  when it builds a tier, and could mark such a link. With how many haplotypes
  read at least half of it backwards, where that is known:
  - dog (of 25): chr22:12.42-12.43 Mb 25, chr2:16.25-16.26 22, chr24:19.78-19.85
    10, chr38:21.78-21.80 9, chr4:10.97-10.99 7, chrX:89.13-89.21 7,
    chr21:31.09-31.12 3, chr24:16.69-16.70 1, chr25:5.65-5.99 1
  - rice (of 47): chr11:19.02-19.07 30, chr10:14.62-14.63 26, chr11:21.32-21.35
    7, chr2:23.68-23.69 6, chr7:27.82-27.84 3, chr1:8.51-8.54 2,
    chr1:12.45-12.47 1, chr1:20.48-22.31 1, chr12:6.11-6.13 1
  - arabidopsis (of 26): Chr2:4.66-4.70 7, Chr1:12.31-12.93 1, Chr3:16.83-16.95
    1, Chr3:16.86-16.87 1
  - fly (of 29): chr3L:18.53-18.54 1
  - human, not counted over every zoom: chr1:108.31-108.38 206,
    chr17:19.11-19.19 about 70-100
- An inversion's label has no count where the haplotypes that take its links and
  those that read the stretch backwards differ in number, so 37 of 177 hosted
  windows show one, all right, where 58 did and 9 of those wrong. The readers
  alone would be a few out where a contig is stored against the reference, as
  both haplotypes of the dog MexicanWolf are on many chromosomes, which a window
  can't tell from a larger inversion, and where the fold drops a stretch some
  haplotype lacks, since a folded node counts whole for whoever reads any of it.
  gfa-to-tabix's idea contig-direction-in-walk-files would settle the first.
- Of "N of M", M is the haplotypes with a walk across the stretch: it counts one
  that lacks the stretch, 1 of 29 at fly chr3R:26.42-26.61 Mb where 3 have it,
  and leaves out one whose contigs break in it.
- An inversion whose haplotype is in several records, parted by as much missing
  sequence as the fold's threshold or more, has no rail: 17q21.31 in HG01123#1.
  gfa-to-tabix's todo cut-flattens-split-inversion has it.
- In a view under about 5 kb the walks are not folded, and an inversion with a
  piece off the reference at its breakpoint has no rail.
- Anchored layouts draw no rail where a turning link bows round its stretch.
- Under FMMM an inversion's loop under 45 px long at the fit has no name, as the
  knot at GRCh38 chr5:70.64-70.66 Mb in a 400 kb window, which reads as a fault
  in the drawing.
- Where several rails crowd one place, as at dog chr18:11.53-11.63 Mb with walks
  loaded, none has room for its label.
- A link back along the reference, as a circular rearrangement has, is drawn
  straight under the nodes and can't be told from the reference.
- Three stretches may be inversions the graph has no link for: dog
  chr11:9.67-11.68, arabidopsis Chr1:15.2-17.0 and fly chr3R:0.34-0.65 Mb. They
  need evidence from outside the graph before anything is drawn.
- A link that leaves out part of an inversion, as five of 26 plants do at
  arabidopsis Chr4:1.61-1.77 Mb, has no mark of its own.

## Can be false

- With no walks, "swapped" is read off three links meeting. A deletion of A, one
  of B and a duplication of the two in different haplotypes read the same. Check
  a zoomed-out swap against the walks before hosting a graph.
- A block read backwards elsewhere keeps the arch of the link that passes over
  it, which reads as a deletion.
- An inverted copy is named an inversion.
- At dog chr21:27.37-27.41 Mb the arch beside a rail passes over what 2 of the
  11 haplotypes on its link lack.
- An arch at dog chr38 near 21.8 Mb, drawn since 38.0.0, has not been matched to
  coordinates. It is probably true: 18 of 25 dogs lack 21.776-21.780 Mb and all
  lack 21.812-21.830.
- Swaps are the least tested mark: one is known in the hosted files, at
  arabidopsis Chr1:20.27-21.03 Mb.
- Of the rails on 1,500 random graphs of six blocks, five haplotypes and up to
  two changes each, 20 of 3,346 lie over reference no haplotype reads half of
  backwards on a fold to threads, and 86 of 3,740 with walks not folded. With
  links alone, on 2,500 graphs, 145 of 4,813 do.

## Hard to read

What readers of the pictures tripped on, worst first:

1. The "inversion" label at arabidopsis Chr1:19.6 Mb on the whole chromosome
   stands about 45 px left of its arrow, as near to "swapped" as to its own. One
   at dog chr38 drifts too.
2. The key lists inversions above "Changes drawn larger than scale", though a
   small one is enlarged: 40 kb drawn about 440 kb wide.
3. The arrow near SKIP on fly chr3R has no label.
4. E. coli at 1 Mb with `--tier 1000`: the key says "under 50 kb" and a shape is
   labelled 114 kb.
5. Dark shapes and large grey arrowheads cover the band in E. coli at 1 Mb.
6. A pggb graph's key says "walks" where others say "haplotypes".
7. Under FMMM at dog chr18:11.53 Mb "inversion" stands beside a ladder of links,
   which it can be read as naming.
8. A name beside a loop has no line to it, and at CTRB1/CTRB2 stands under a
   skip's arch.
9. With a bubble open in the JBrowse plugin under FMMM, as in its
   `force_kiv2_open` figure, the inner bubbles' labels pile over the graph.

## Comparing two builds

`ada:~/claude-scratch/inversion-rework-2/` holds 177 hosted views read with
their walks, and scripts that run in about a minute there:

- `cmp-all.sh <coreA> <coreB> <tag>`, then `node verdict.mjs cmp.<tag>/*.json`:
  each rail and arch that differs, and how many haplotypes on its link bear it
  out. Eight views fail, whose haplotypes are in too many pieces to fold from
  runs.
- `tiers.mjs <file> <coreA> <coreB>`: the rails on a zoomed-out file.
- `fz/<core>/cmpfix.ts`: rails on random graphs, against the walks.

A core is a folder with `src/`, built by `build-new.mjs`.
