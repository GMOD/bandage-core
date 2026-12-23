---
name: link-overlaps-not-trimmed
description:
  A walk over overlapping links counts the shared sequence twice in its length
  and positions, and a P line whose name states its true range loses its start.
  The start is worth a small fix; trimming the lengths waits for a graph that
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

## Do first: a P line's start

`walkTables` (`src/gfa/gfaTables.ts`) hands `pathRange` the sum of whole segment
lengths, and `pathRange` reads a range in a name only where it spans that many
bp. Four 1 kb segments under `500M` overlaps, named `ref#0#chr1:10000-12500`,
are 2.5 kb and state so, but sum to 4 kb. The range stays in the name: the
reference is drawn as `chr1:10000-12500` from 0 to 4 kb, where the same graph
with `0M` and `10000-14000` is `chr1` from 10 to 14 kb. The warning does not say
this.

Try `pathRange` with the bp less the overlaps the path crosses, which
`overlapsWalked` in the same file already looks up link by link. Nothing without
an overlap changes.

## Not now: trimming the lengths

Subtracting the shared bp from each step would give the true lengths, but it
moves every position drawn, and one node can lose a different amount in each
walk that crosses it. `@gmod/gfa` returns the bp per link in `links.overlaps`.
Take this up when someone has a graph with both overlaps and walks.
