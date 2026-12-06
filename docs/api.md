# API

The main exports of `@jbrowse/bandage-core`, grouped by task.
[`src/index.ts`](../src/index.ts) lists the rest.

## Loading a graph

| Export                             | What it does                                                                                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `loadGraph(source, name, options)` | reads GFA or rGFA text, or a region read from a walk file with @gmod/gfa-tabix, into a `Graph`. `referencePath` names the reference path of a plain GFA, and `maxNodes` makes it throw an error for a larger graph |
| `graphTablesGFA(tables)`           | writes a region read from a walk file as GFA                                                                                                                                                                       |
| `departureTable()`                 | an empty list of departures, for a source that has none                                                                                                                                                            |

Decompress a `.gfa.gz` before passing its text to `loadGraph`.

## Layouts

| Export                                        | What it does                                                                                                                                                                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `forceLayout(graph, spec, layoutEngine, fit)` | Bandage's force-directed layout as the spec's `layout` and `deletions` ask, or with `layout: { engine: 'stress' }` a stress layout that keeps the reference in a straight line. `fit` is the pane size the drawing will be fitted to |
| `ENGINE_DEFAULTS`                             | what the engine reads where the spec leaves it out: engine, quality, linear, spread, spacing, separation and deletions                                                                                                               |
| `layoutModeByValue(mode).run(graph, region)`  | a layout along the reference, or `undefined` when that layout cannot draw the graph                                                                                                                                                  |
| `LAYOUT_MODES`                                | every layout, with its label: `auto` (anchored), `ordered`, `samplerows`, `walkrows`, `tubemap`, `tubemapref` and `force`                                                                                                            |
| `loadBandage()`                               | loads the WebAssembly module of Bandage's layout ahead of time; otherwise the first force layout loads it                                                                                                                            |

## Drawing to a canvas

| Export                                  | What it does                                                                                                                                  |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `buildGeometry(options)`                | turns a layout into the shapes to draw, as the resolved spec under `spec` says                                                                |
| `layoutGeometryInputs(layout, drawing)` | the options to `buildGeometry` that come from the layout                                                                                      |
| `Canvas2DRenderer`                      | draws those shapes to a canvas, with `uploadGeometry`, `updateTransform` and `render`                                                         |
| `drawingBounds(layout)`, `fitTransform` | the size of the drawing, and the zoom and offset that fit it to a canvas                                                                      |
| `findHoveredNode`, `findHoveredEdge`    | the node or link under the mouse pointer; pass them the batch's `collapsed`, so a point on a small site that is not drawn finds the reference |
| `tubeMapPicture`, `drawTubeMap`         | draw a tube map, which does not go through `buildGeometry`                                                                                    |

panbandage's
[`src/view.ts`](https://github.com/GMOD/panbandage/blob/main/src/view.ts)
connects these to panning, zooming and hover. [Drawing reference](drawing.md)
covers fitting the drawing to a pane, labels with `layoutLabels`, the key with
`graphKey`, and small sites.

## The graph spec

| Export                                                                                       | What it does                                                                                                                       |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `readGraphSpec(value)`, `graphSpecOf(value)`                                                 | read a spec, refusing a key the grammar does not have; `graphSpecOf` throws with every problem listed                              |
| `resolveGraphSpec(spec, graph)`, `resolvedSpecOf(value, graph)`                              | the spec as drawn on a graph: every default filled, each domain measured, the walk lanes' colours assigned and each fallback named |
| `graphPaint(spec, graph)`                                                                    | a resolved spec compiled against its graph: each node's colour and width, each link's width and a thread's width by its count      |
| `statedSpec(spec)`, `GRAPH_DEFAULTS`                                                         | the spec as written down, only what differs from the defaults                                                                      |
| `widthAt(channel, px)`, `nodeThickness(channel)`                                             | a width channel stated `px` thick, its field over the range the resolver gives it there, and the thickness read back off a channel |
| `specPaths()`, `HOST_DRAWN` (`grammar/read`, `grammar/spec`)                                 | every path the reader accepts, from its own guards, and the keys a host draws or reads rather than core, each with why             |
| `tubeMapLayout(graph, spec)`, `tubeMapReferenceLayout(graph, spec)` (`layout/tubeMapLayout`) | the tube map as the resolved spec draws it: its tubes' stat, sort, colour, width and arrows, and its boxes' width                  |

## Figures

| Export                                                         | What it does                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `figureSvg(graph, layout, options)`                            | an SVG file of the drawing, with highlighted haplotypes, a panel per haplotype, genes and a key                                                                                                                                                                             |
| `figureData(graph, layout, options)`                           | the same drawing as tables of coordinates, which ggbandage draws in ggplot2, each drawn row with the `mark` that painted it and the grammar's fields as columns ([Fields are table columns](../agent-docs/graph-grammar.md#fields-are-table-columns))                       |
| `laidOutGraph(source, name, spec)`                             | the graph and the layout a graph spec asks for, from GFA text or a region read from a walk file, its `transform` run before layout, to pass to `figureSvg` or `figureData`. It throws an error for a spec the grammar does not read and a `layout.mode` that draws no nodes |
| `gfaFigureData(text, name, spec)`                              | `figureData` from GFA text and a graph spec                                                                                                                                                                                                                                 |
| `specFigureInputs(source, name, spec, genesOf)` (`specFigure`) | what bandage-figure hands `figureSvg`: the laid-out graph and the strip's walk rows, kept and sorted as `rows` says                                                                                                                                                         |
| `transformedGraph(graph, spec)`                                | the graph a spec's `transform` makes of a loaded one: the fold to threads, or a tube map's fold under its modes, the merge of chains and the drop of strand, in that order                                                                                                  |
| `foldedCut(graph, bp, options)`, `FOLD_PX`                     | a cut folded to threads under `bp`, or its small alleles folded into the reference where it has no walks; a fold to `auto` folds under `FOLD_PX` px of the view                                                                                                             |

## Haplotypes

| Export                                                                                            | What it does                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `walkLift(graph, spec)`                                                                           | highlights the resolved spec's `walks`: draws each along the nodes it passes through, colored from its start to its end, and fades the rest of the graph                                                                                                                                                       |
| `facetLifts(graph, lift, spec)`                                                                   | splits a highlight into one per haplotype, for a panel each, from the spec as stated                                                                                                                                                                                                                           |
| `walkKey(walk)`                                                                                   | the text of a highlighted haplotype's key: its coordinates, its length compared with the reference, and the sequence not drawn                                                                                                                                                                                 |
| `walkRows(graph, region)`                                                                         | one bar per haplotype, showing its length across the region; see [Walk rows and departures](departures.md)                                                                                                                                                                                                     |
| `abridgedKeyText(abridged, medium)`, `abridgedCountText(abridged)`                                | a hollow mark's key row and the count under it, `length only: sequence not read yet` and `3 of 90 haplotypes`, from a walk-file cut's `abridged`; `graphKey`, `walkRowsKey` and a figure's options take `abridged` and write both                                                                              |
| `placeholderHoverText(node, abridged, medium)`, `hollowWalkOf(abridged, name)`                    | a hollow node's hover in the reader's words for its walk among the cut's `abridged.walks`: `not read yet`, `too large to read in this region` or `sequence could not be read` by the walk's `status`, and `not read` under the `'print'` medium, which is what a GFA file's length-only node and a figure take |
| `unabridgedOf(data)`                                                                              | what a walk-file read takes as `unabridged` for a spec's `data.unabridged`: `'auto'`, `'all'`, `'none'`, a list of names or `{ only }`                                                                                                                                                                         |
| `hollowWalks`, `missedWalks`, `hollowByHaplotype`, `displacedSince`, `readUnabridged`             | the reader's helpers over a cut's `abridged`, re-exported with its types (`AbridgedCut`, `AbridgedWalk`, `WalkStatus`, `HollowStatus`, `FitAdvice`, `Unabridged`) so an app takes them from the core it draws with                                                                                             |
| `hollowHoverText`, `loadInFullText`, `missedText`, `unmatchedText`, `hollowNoteText` and the rest | every string for a hollow walk, re-exported from `@gmod/gfa-tabix/text` so the apps say the same thing; its [reads page](https://github.com/GMOD/gfa-tabix-js/blob/main/docs/reads.md#words-for-hollow-walks) lists them                                                                                       |

## Genes and variants

[Genes](genes.md) explains gene files and what they add to each layout.

| Export                                                                                  | What it does                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backboneGenes(graph, source)`                                                          | the genes of a GFF3, GTF or BED file on the graph's reference, from the file's text or an indexed file such as @gmod/tabix's `TabixIndexedFile`, with `unbound` set where no name in the file matches a reference contig |
| `genesFromText(text, format)`                                                           | genes from the text of a GFF3, GTF or BED file, the format found from the first data line where it is left out                                                                                                           |
| `genesFromGff3Lines(lines)`, `genesFromBed(text)`                                       | genes from GFF3 or GTF lines, and from BED3 to BED12 text                                                                                                                                                                |
| `graphBackbone(graph)`                                                                  | the graph's reference, and the contigs it covers                                                                                                                                                                         |
| `featuresOnBackbone(genes, backbone, aliases)`                                          | renames genes' contigs to the names the graph's reference uses, and drops genes on other contigs                                                                                                                         |
| `genePins(graph, genes, positions, stranded)`                                           | where each gene lies on the laid-out nodes. `stranded` is the layout's own `stranded`, which a force layout sets                                                                                                         |
| `namedGenePins(pins, liftedWalks)`                                                      | the pins a drawing labels, each with its label                                                                                                                                                                           |
| `genesOverNode(pins, nodeId)`, `hasGeneSymbol(name)`                                    | the names of the genes over a node, for its hover, and whether a name is a symbol or an identifier such as `ENSG00000198670`                                                                                             |
| `exonStretches(pins, halfWidthPx)`, `exonOutlineTree(stretches, options)`, `EXON_COLOR` | the stretches of node under exons, the gold outlines round them as an element tree, and the gold                                                                                                                         |
| `tubeMapGenes(byRefName, genes)`, `drawTubeMapGenes(ctx, genes, frame, bottom, top)`    | genes in a tube map's x, and their rows drawn on a canvas above the tubes                                                                                                                                                |
| `graphBubbles(graph)`                                                                   | the graph's bubbles (variant sites), found along the reference, or as superbubbles without one                                                                                                                           |
| `deletionEdges(graph)`                                                                  | the links that skip reference sequence, which are deletions                                                                                                                                                              |
