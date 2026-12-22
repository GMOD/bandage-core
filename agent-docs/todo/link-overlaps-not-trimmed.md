---
name: link-overlaps-not-trimmed
description:
  A walk over overlapping links counts the shared sequence twice in its length
  and positions. A warning says so; trimming the lengths is undecided.
---

# Link overlaps are warned of, not trimmed

An `L` line's overlap, such as `500M`, is the sequence two linked segments
share. A walk is placed by its segments' whole lengths, so each overlap it
crosses counts twice in its length, in the positions along it and in the bp a
deletion skips. `Graph.walkOverlaps` counts the walks this affects, and the
`overlaps-ignored` fallback warns of them.

A graph with overlaps and no walks, as most assembly graphs are, has correct
numbers and gets no warning. Pangenome builders write `0M`, and gfa-to-tabix
refuses any other overlap, so indexed graphs are unaffected.

## Left to decide

Whether to subtract the shared bp from each step. It would give the true
lengths, but it moves every position drawn, and one node can lose a different
amount in each walk that crosses it. `@gmod/gfa` returns the bp per link in
`links.overlaps`. Take this up when someone has a graph that needs it.
