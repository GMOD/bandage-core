---
name: link-overlaps-ignored
description:
  An L line overlap such as 500M is not read, so shared sequence is drawn and
  counted twice with no warning; the parser has to return overlaps first.
---

# Link overlaps are ignored

An `L` line's overlap, such as `500M`, is not read, so sequence two segments
share is drawn and counted twice, and nothing warns. Checked on 35.1.0 with four
1 kb segments joined by `500M` links and `W` lines stating the true spans:

|                                 | True             | Drawn            |
| ------------------------------- | ---------------- | ---------------- |
| Reference                       | 2.5 kb           | 4.0 kb           |
| Haplotype skipping two segments | 1.5 kb (−1.0 kb) | 2.0 kb (−2.0 kb) |

Pangenome builders write `0M`, and no GFA in `test_data/` has an overlap.
Assembly graphs, SPAdes' among them, do.

1. `@gmod/gfa` drops the overlap column, so it needs to return each link's
   overlap in bp, or the largest and how many links have one.
2. `gfaTables` keeps that on the graph, and a new `unhonoured` fallback says
   lengths and positions run long. `bandage-figure` and ggbandage already print
   those.
3. Trimming the shared bp would move every position drawn, so it is a separate
   decision.
