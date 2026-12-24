---
name: link-overlaps-not-trimmed
description:
  A walk over overlapping links counts the shared sequence twice in its length
  and positions. A warning says so; trimming the lengths waits for a graph that
  needs it.
---

# Link overlaps are warned of, not trimmed

An `L` line's overlap, such as `500M`, is the sequence two linked segments
share. A walk is placed by its segments' whole lengths, so each overlap it
crosses counts twice in its length, in the positions along it and in the bp a
deletion skips. `Graph.walkOverlaps` counts the walks this affects, and the
`overlaps-ignored` fallback warns of them.

A graph with overlaps and no walks, as most assembly graphs are, has correct
numbers and gets no warning. Pangenome builders write `0M`, and gfa-to-tabix
refuses any other overlap, so indexed graphs are unaffected. Of the 163 GFAs
tracked in panbandage, ggbandage, ggbandagepaper, gfa-to-tabix and the JBrowse
plugin, one has overlaps, `assembly_graph.gfa`, and it has no walks.

A W line's columns and a P line's name state the range the walk spans with each
overlap counted once, so a walk starts and ends where its file says. Only what
is added up along its steps runs long.

## Not now: trimming the lengths

Subtracting the shared bp from each step would give the true lengths, but it
moves every position drawn, and one node can lose a different amount in each
walk that crosses it. `@gmod/gfa` returns the bp per link in `links.overlaps`.
Take this up when someone has a graph with both overlaps and walks.
