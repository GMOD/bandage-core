---
name: strip-marks-through-a-fold
description:
  Over a graph folded to threads, the walk rows under the drawing are of the
  walks as read, and pointing at a bar or a node finds nothing for most of them
  in the JBrowse plugin and in part in panbandage. The mapping belongs here.
---

# Walk rows over a fold don't find each other's nodes

The rows under a folded drawing measure the walks as read. `stripMarks` and
`segmentAt` (`src/layout/walkStrip.ts`) take one graph, and both hosts give them
the fold's, whose walks are threads.

- **JBrowse plugin:** `walkStripMarks` (`pane/walkRowViews.ts`) and
  `setStripHover` (`pane/settingActions.ts`). With `rows.show` and a fold of
  5000, three haplotypes on one thread: a hovered node is marked on two of four
  rows, and pointing at two of the bars lights nothing. An `auto` fold is right
- **panbandage:** the marks are right, by `heldMarks` and `heldNodes` in its
  `src/heldMarks.ts`. `rowNodeAtScreen` (`src/input.ts`) reads the fold as the
  plugin does; not yet tried on a page

Seen in core alone on 2026-12-24: four walks folded at 5000 to one node and two
threads. `stripMarks` and `segmentAt` find that node on the two rows whose names
the threads took, and nothing on the other two, since both look a row up by its
walk's name in the fold's paths. No mark is in a wrong place.

## What to do

Core has the mapping from 40.0.0, in `src/layout/walkStrip.ts`: `nodeHolders`
gives the drawn node of each node read, `heldNodes` the nodes read of each drawn
node, and `stripMarks` takes a list of nodes. `segmentAt` is given the graph as
read, and `nodeHolders` looks its answer up.

1. Take both hosts to it, and drop panbandage's `src/heldMarks.ts` and the
   `holders` of its `src/transform.ts`
2. The plugin's `runsLoad.test.ts` checks a strip's labels and lengths over a
   fold, and wants its marks and its pointer checked too
