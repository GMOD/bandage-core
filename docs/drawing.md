# Drawing reference for host apps

For apps that draw with bandage-core on a canvas or export what their pane
shows. [API](api.md) lists the main exports.

## Fitting a drawing to a pane

![Pane size goes to forceLayout, via fitBesideKey when a key sits on the right. A whole drawing is placed with fitTransform; a track panning across a cut uses cutScale, then followTransform, then trackFit](../img/drawing_fit.svg)

- Pass `forceLayout` the pane size you will give `fitTransform`. Some spacing is
  set in px at that size, so the same size always gives the same layout. With no
  size, it uses the default figure width and a JBrowse track's default height
- The stress engine lays the reference straight and moves off-reference nodes
  clear of it (`clearOfReference`). FMMM bends the reference, so nodes stay
  where FMMM put them
- If your key runs down the pane's right edge, take the size from `fitBesideKey`
  (the pane minus the key's column) and pass it to both `fitTransform` and
  `forceLayout`. Nothing is then drawn or labelled under the key

### A track that pans across a larger cut

When a track loads more graph than its window shows, place the drawing with
`cutScale` and `followTransform` instead of `fitTransform`.

```
 cut     |================================================|
 window          [=========]  →  pan slides, zoom scales
 pane            |  ~~~~~~~~ |   same scale for every window
```

- `cutScale` picks one scale for every window of the view's width in the cut, so
  panning never rescales. It depends on the width, not the position
- `followTransform` only translates: the window's reference lines up with its bp
  across the pane, and never slides past the pane's edges
- `referenceProfile` gives the drawn reference in bp order; `shownBounds` gives
  what any window can show

### Track height (`trackFit`)

```
 fit (default)   grow                fixed
┌─────┐          ┌─────┐             ┌─────┐
│ ═╦═ │          │ ═╦═ │             │ ═╦═ │ ← clipped
│  ╚═ │          │  ║  │             └─────┘   below
└─────┘          │  ╚═ │ ← pane
 cut fits        └─────┘   grows     reference
 the pane         cut fits the cap   fills the pane
```

`trackScale` picks the scale for each. `fit` and `grow` fit the cut's counted
nodes (`countedNodes`, which `shownBounds` measures): the reference over the cut
and what hangs off it there, less departure tails and nodes that hang by one end
(`oneEnded`). Those may run past the top or bottom.

- `fit` (`DEFAULT_TRACK_FIT`): the counted nodes fit the pane's height
  (`cutScale`)
- `grow`: they fit your cap (`cutScale` with the cap as the height), and the
  pane grows to hold them (`grownHeight`). The scale never reads the grown
  height, but the height follows each cut
- `fixed`: the reference fits the pane's height (`referenceScale`).
  `windowTranslateY` keeps the window's reference in view (`referenceReach`),
  and what hangs past the top or bottom is clipped. `clipsToReference` is true
  for this one only

## Links, skips and region edges

- Arrowheads show link direction. A simple one-way chain gets one head per
  `LINK_HEAD_SPACING_PX`, so short nodes don't look like a dashed skip.
  Branching links, skips and strand-flipping links always keep their heads
- A skip whose route would lie over the nodes it skips (within
  `ALONG_STRETCH_PX`) is drawn as an arch instead
- With walks, every skip is one solid arch in link ink at its walks' width,
  painted over the nodes (`arch` on the stroke). Without walks, as the rGFA
  track draws, a skip long on screen is dashed and a short one is a solid arch
  in the same ink. The key's row is the skip's arch, solid or dashed, from the
  end of one reference node over a second to a third,
  `deletion from GRCh38 chr6`, and where both are drawn the dashed arch,
  `deletion from GRCh38 chr6, solid where too short to dash`. The key draws its
  nodes at successive places on the position ramp where it keys one
- A plain link has no key line
- A reference node some walks read against the reference carries no mark of its
  own. The links that turn strand into and out of it are painted over the nodes
  with their heads, and a hover on the node names the haplotypes that read it so
  (`againstHoverText`)
- With walks, a skip or padded arm short on screen is a low arch over its feet,
  no wider than its chord and no higher than it is long. Where its span is under
  `SKIP_LEVEL_PX` or three times its stroke, it draws as the plain link it is,
  under the nodes, so the path its walks take, and an allele they carry, stays
  joined to the reference ([Small sites](#small-sites))

## Line ends

A line whose sequence goes on outside the loaded region ends in a small open
arrow tip in the line's own colour. The key draws the tip on a line leaving a
reference node, `continues outside the region`. It is drawn only where the
loaded data shows the sequence goes on: a haplotype that leaves or rejoins the
reference outside the region, or the reference itself where the file holds more
of it. Other line ends just stop. `ends: { show: false }` in the spec turns the
tips off.

## Placeholders

A placeholder stands for walk sequence not loaded with the region.

- Drawn hollow and grey (`placeholder` on the node), so it can't pass for real
  sequence, with a solid grey rim in every drawing: dashes mean a deletion or a
  gap. Key it with `NOT_LOADED_CSS`, `NOT_LOADED_FILL_CSS` and
  `abridgedKeyText(abridged)`, `length only: sequence not read yet`, with
  `abridgedCountText(abridged)`, `3 of 90 haplotypes`, under it. In the tube map
  it is a pale grey box, `300 bp · length only`
- Its length is labelled where it fits on the loop, ranked with every other
  length. Nearby placeholders share one label. `layoutLabels` returns the rest
  as `unlabelled`; pass that to `graphKey` to show
  `N unlabelled, X or less each`
- `loadGraph`'s `maxNodes` counts placeholders
- `graphTablesGFA` tags placeholders `nl:i:1`, which other tools ignore. Export
  GFA for other tools from a fully loaded cut

## Labels

- Lengths of nodes, loops and skips rank by the bp of their event, biggest
  first, a node or loop ahead of a skip of the same bp, then nearest the
  drawing's middle. A length sits on its mark or isn't drawn: no leader lines.
  On a row layout, a node drawn too short for its length writes it just past its
  tip on its row. A length is dropped where one ranked above it lies within half
  its width (on a row layout, where their boxes overlap), so zooming in only
  adds lengths, and gene names take their room before any length
- A skip drawn as an arch writes the reference bp it leaves out, `18.1 kb`, with
  its share where shares show, `18.1 kb · 30%`
- A loop where a walk leaves the reference and returns (`walkLoops`) shows its
  length once it is drawn big enough (`SMALL_SITE_PX`), in place of its nodes'
  own. Nested loops show a range, `20.5–20.9 kb`
- `layoutLabels` needs walks from `graph` and the painted batch as `drawnInk`.
  Use `sameInkOnPane` to skip relayout when a rebuilt batch looks the same
- Genes are named at their pin, or the nearest visible point. A gene partly in
  the cut says how much is drawn: `8.2 kb of 1.4 Mb`. Later copies of a
  collapsed repeat get exons but no name (`GenePin.anchored`). [Genes](genes.md)
  covers gene files and what they add to each layout

## Small sites

At overview, the drawing shows structure, not every SNP.

```
 zoomed out:   ════════════════      (sites under SMALL_SITE_PX hidden)
 zoomed in:    ═══╦═══╦══╗═══════
                  ╚═══╝  ╚═ (allele, skip drawn again)
```

![buildGeometry with small sites hidden produces batch.collapsed, which feeds findHoveredNode and findHoveredEdge, layoutLabels, exonStretches and figureData](../img/drawing_hidden.svg)

- By default, `buildGeometry` hides a site (an off-reference piece or a skip)
  whose bp comes to less than `SMALL_SITE_PX` at the reference's px per bp,
  however long the layout draws it. A spec's `sites: { small: { show: true } }`
  draws every node
- Never hidden: the reference, links that turn it back on itself, unwalked
  parts, strand flips, pieces reaching another reference or an unloaded node,
  structure leading out of the cut, and anything of 0 bp
- Overlapping hidden sites merge into a run, drawn as one even reference line
  (`collapsed.through`, `collapsed.bridges`). Lifted walks cross a run as one
  plain lane
- Hiding depends only on layout and scale, so each node changes state at most
  once during a zoom
- `figureData`'s `meta.notDrawn` says `N nodes and M skips under B bp not drawn`
  when anything in view is hidden or a skip in view is too short on screen to
  arch, in either mode (`collapsed.shortSkips`), and no key line does. A host
  gets the same text from `drawnMarks` and `tooSmallText`. With walks, each skip
  is drawn as its arch or counted there, never both or neither. Everything
  counted is under B bp, and every site and skip of B bp or more is drawn.
  Hidden nodes get no labels and push none aside
- Pass the batch's `collapsed` to `findHoveredNode` and `findHoveredEdge`, and
  its nodes to `layoutLabels` as `folded`. `exonStretches` takes
  `nodesNotDrawn(batch)` so exons aren't outlined on hidden nodes. `figureData`
  lists hidden sites in `sites` and the setting in `meta.smallSites`, and
  `meta.spec` is the spec as resolved on the graph
- Lifted lanes are never thinner than `MIN_LANE_STROKE_PX`

## Sites of a folded graph (`sites`, `encoding`)

`foldThreads`, `foldThreadRuns` and `foldedCut` draw a site, the place where
haplotypes leave the reference and rejoin it, by two options:

- `sites`, the fold step's: unset, each site is one node, a band, for all its
  lengths; `'open'` draws a node for each group of lengths within the fold's
  threshold of the most common length among them; a list of sites, as
  `{ leaves, rejoins }` from a node's `site`, draws those open and bands the
  rest
- `encoding`, how a band is drawn, the spec's `sites.encoding`, each channel
  naming the field it shows (`siteEncoding.ts`):
  - `strokeWidth: { field: 'haplotypes' }` lays the band at its longest group's
    length, one width for all its haplotypes; `{ field: 'reaching' }` lays it at
    its longest length, as wide at each point as the haplotypes at least that
    long
  - `lightness: { field: 'reaching' }` draws the band pale past its shortest
    group's length, since not every haplotype reaches that far

`PLAIN_SITE`, width by `haplotypes` and lightness by `reaching`, is what a band
is where no width is stated; `STEPPED_SITE` is the other usual statement. Width
by `reaching` draws only where node width counts haplotypes (the resolved
`nodes.encoding.strokeWidth` by `depth` on a linear scale); at any other width
the band draws as `PLAIN_SITE`. Width and lightness are read by the fold, which
records its statement in `graph.threadFold.encoding`. Ticks are read when
drawing: the spec's `sites: { ticks: { show: true } }` draws a tick at each
length, under one width at each group's length short of the end, and across a
lit lane through the band at the lengths its haplotypes have there, and
`graphKey` reads the same spec so its entries follow what is drawn.

A band node carries `alleleLengths`, each length its haplotypes have with their
count, which the hover lists, `siteGroups`, the nodes the site would draw open,
and `threadLengths`, the lengths each thread's haplotypes have there. A lit
haplotype crosses a band as a lane of one width.

## The key

The key describes exactly what the pane shows.

- If the pane shows part of the drawing, pass `drawnMarks` a `keyedView`: the
  pane under the reference strip in layout units, key column included. If you
  clip the drawing, pass the width you paint
- `figureSvg` and `figureData` key the whole drawing
- A `skip` or `lineEnd` swatch (`isMotifSwatch`) is a motif wider than the other
  swatches: `keyMotif(swatch)` gives its node blocks and its strokes in css px
  about the line's middle, which every key paints as given. `motifSvg` writes a
  motif as SVG markup and `motifPath` one stroke as path data, and
  `figureData`'s `meta.graphKeyMarks` lists them a row a point
- A hover over a skip names it in the key's words,
  `deletionHoverText('1,839 bp', 'GRCh38 chr5')`,
  `deletion of 1,839 bp from GRCh38 chr5`
- If the pane grows to fit the key, size it for the whole layout, not each view,
  so panning never resizes it. A taller key scrolls

## Threading by pass

On a canvas, passing `walkLift(graph, resolvedSpecOf(spec, graph))` to
`buildGeometry` as `highlight` draws each lifted haplotype as a thread, as
`figureSvg` does when the spec has no `facet`.

A haplotype that loops round a repeat steps on the same nodes once per trip.
With `color: { field: 'pass' }`, its lane splits into one coloured thread per
trip.

```
 node A  ══ pass 1 ══
         ══ pass 2 ══   one thread per visit
         ══ pass 3 ══
```

- `passesOf(walk, lengthOf)` finds passes from the walk alone. A new pass starts
  when the walk returns to a node already visited in this pass. Only repeated
  nodes take pass colours
- Each pass has `repeatBp`, `againBp`, `reversedBp` and `reversed` (data only;
  strand is relative to the walk's first visit, so arrowheads, not this flag,
  show direction on the page)
- Up to six passes get their own colour and name: `pass 1`…, or the name a
  walk's `passes` give it, by span (`{ start, end, name }`) or by its number
  from 0, as the `pass` column counts (`{ pass: 1, name: 'copy B' }` names the
  second). The key and bar add bp, as `pass 3 · 61 bp`. Further passes share a
  colour
- Pass colours come from Okabe–Ito then Tol, kept apart from lane colours
  (`PASS_FROM_WALK`) and each other (`PASS_FROM_PASS`) in OKLab
- `layoutLabels` names passes, `graphKey` keys them, and `passBars` /
  `passBarTree` draw a bar marking each pass's stretches
- Arrowheads show walk direction on reversed nodes and on every pass thread,
  black or white for contrast, or haloed when wider than the lane
- [figures/c4_copies.json](../figures/c4_copies.json) lifts five haplotypes with
  one, two and three C4 copies on impg's syng graph of C4, eleven threads round
  its ring, and [figures/c4_passes.json](../figures/c4_passes.json) colors
  HG01978#2's three trips round it by pass
- Round a loop narrower than the band of threads, the band moves to the loop's
  outside, so the threads go round the loop and none crosses its middle
  ([ADR-005](../agent-docs/architecture-decision-records/adr-005-bands-make-room-where-a-walk-doubles-back.md)).
  A loop under about 10 px across draws its threads bunched over it
- A graph that keeps each repeat copy as separate nodes shows no passes. Supply
  them with a layer's `passes`
- Pass count is not copy number: it depends on which nodes the graph shares
  between copies
- `figureData` adds `pass` (the trip round, from 0), `slot` (the place across a
  band), `visit`, and the `progress` and `position` the lane's colour reads to
  lane rows, plus `passes`, `passRuns`, `passBars` and `pass` labels (not for
  faceted figures). A pass bar's `bp` and its runs run along the walk where
  `ownLengths` is true, and along the route drawn on a graph folded to threads,
  where its runs colour no walk row

## Exporting what a pane shows

Pass `figureSvg` the pane's size as the spec's `width` and `height`, and its
transform, `{ scaleX, scaleY, translateX, translateY }`, as `view` beside the
spec, to export exactly what the pane shows, key included. Without `view` it
fits the whole drawing.
