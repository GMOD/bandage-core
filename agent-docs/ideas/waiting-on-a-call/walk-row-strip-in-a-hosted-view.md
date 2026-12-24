---
name: walk-row-strip-in-a-hosted-view
description:
  An unmerged commit on the branch host-rows lets a hosted view draw the strip
  of walk rows under its drawing. main still holds the strip back there, and
  nothing says whether that was decided.
---

# The walk-row strip in a hosted view

`walkStripApplies` (`src/layout/walkStrip.ts`) refuses the strip where `host` is
set, since a hosted view has no room under its drawing. Commit `9fb63a97` of
2026-12-21, the tip of the branch `host-rows`, drops that rule and adds
`walkStripPx`, the height a host sets aside for so many rows. The rest of the
branch landed, and main has since rewritten much of it, so take that commit
alone.

The JBrowse plugin still passes `host` (`pane/walkRowViews.ts`), so landing it
changes what a graph track draws where a spec has `rows.show`. Land it with the
plugin's share of the height, or delete the branch and this file.

[strip-marks-through-a-fold](../../todo/strip-marks-through-a-fold.md) comes
first: a strip under a fold doesn't yet find its nodes.
