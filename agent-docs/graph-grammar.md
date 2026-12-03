# The graph grammar

One spelling of how a genome graph is drawn, held by bandage-core and spoken by
GraphGenomeViewer's track config and view, BandageJS's settings, links and
storage, bandage-figure specs, ggbandage, and tubemap-core and ggtubemap where
they draw the same things. Its words are jbrowse-components' (ADR-238, 240, 241,
243, 257): a part is a key of its own with `show`, `encoding` and, where it
reads its own, `data`; a channel is `{ field, value, scale, legend }`. What
jbrowse has no word for is ruled on in
[ADR-001](architecture-decision-records/adr-001-a-genome-graph-speaks-the-display-grammar.md),
which records the [Rulings](#rulings) here.

Breaking changes are taken wherever they make the spelling better. No host lifts
or translates old spellings: an unknown key is refused, an old one as any other,
with the keys its part takes named.

## Shape

```js
{
  width: 1600,
  height: 800,
  data: {
    url: 'https://example.org/hprc.GRCh38.walks.gz',
    format: { type: 'walks' },
    region: 'chr6:160,614,798-160,647,758',
    reference: 'GRCh38#0#chr6',
    haplotypes: ['HG00097', 'HG00133#2'],
    expand: ['HG00133#2#CM090050.1'],
    context: 2000,
    links: 'walked',
    resolution: 'coarse',
    frequencies: { s12: 0.4 },
    samples: { url: 'https://example.org/samples.tsv' },
    limits: { nodes: 20000, bp: 5000000 },
  },
  transform: [
    { type: 'fold', threshold: 'auto', sites: [{ leaves: 160620100, rejoins: 160631900 }] },
    { type: 'merge' },
    { type: 'unstrand' },
  ],
  layout: { mode: 'force', engine: 'fmmm', quality: 2, spread: 'auto', spacing: 1, separation: 1, along: 'GRCh38#0#chr6', linear: false },
  resolve: { scale: { strokeWidth: 'shared', color: 'independent' } },
  nodes: {
    encoding: {
      color: { field: 'position', scale: { scheme: 'rainbow', domainMin: 160614798, domainMax: 160647758, invalid: '#333333' } },
      strokeWidth: { field: 'depth', scale: { type: 'linear', range: [1, 6] } },
      opacity: { field: 'lifted', scale: { range: [0.3, 1] } },
    },
  },
  links: { show: true, encoding: { color: { field: 'skipped' }, strokeWidth: { field: 'depth' }, opacity: { field: 'depth' } } },
  deletions: { show: true, encoding: { strokeWidth: { field: 'skipped' } } },
  bubbles: { show: false },
  paths: { show: false },
  ends: { show: true },
  strip: { show: true },
  axis: { show: true },
  genes: { show: true, data: { url: 'genes.gff3.gz', index: 'genes.gff3.gz.tbi', names: ['LPA'] } },
  repeats: { show: true, data: { track: 'rmsk' } },
  sites: {
    small: { show: false },
    encoding: { strokeWidth: { field: 'reaching' }, lightness: { field: 'reaching' } },
    ticks: { show: true },
  },
  threads: { encoding: { strokeWidth: { field: 'count', scale: { type: 'log' } } } },
  tubes: { stat: 'route', sort: 'route', arrows: { show: true }, encoding: { color: { field: 'superpopulation' }, strokeWidth: { field: 'count' } } },
  walks: [
    { name: 'GRCh38#0#chr6' },
    { name: 'HG00133#1#CM090050.1', encoding: { color: { field: 'progress', scale: { scheme: 'purple' } } } },
  ],
  rows: { show: true, kept: ['HG00097'], sort: 'shared', ribbons: { show: false }, blocks: { show: false } },
  labels: { lengths: { show: true }, repeats: { show: true }, shares: { show: false }, loops: { show: true }, reference: { field: 'assembly' } },
  facet: { field: 'walk', columns: 2, sort: ['GRCh38#0#chr6'] },
  legend: { show: true, placement: 'column', compact: false, counts: true },
  hover: 'nodes',
  frame: 'cut',
  extent: 'fetched',
}
```

Every key is optional and takes its default unset. A key is one lowercase word;
a camelCase key means structure that belongs nested. The exceptions are
Vega-Lite's and jbrowse's own words: `domainMin`, `domainMax`, `domainMid`,
`strokeWidth`, `heightMode`, `growMaxHeight`.

What is on screen rather than how it is drawn is not grammar: the pan and zoom,
the selected node and the picked walks. It travels beside the spec, as a jbrowse
session holds view state beside a display's config, and each host keeps its own.
Core's figure takes a transform, `{ scaleX, scaleY, translateX, translateY }`,
from layout units to the px of the spec's `width` by `height`, as figureSvg's
`view` takes it, since core's layouts scale x and y apart. BandageJS's link
carries the layout point at the pane's centre and the zoom, which hold across
window sizes, beside its `node` and picks.

## Fields are table columns

A channel's `field` names a column of the tables `figureData` hands ggbandage,
so the word a config names in `encoding` is the word an R user maps with
`aes()`, and `autoplot()` turns a spec into `aes()` and `scale_*()` calls.

- **Nodes**, one row per node: `node`, `order` (load order), `depth` (passes the
  walks make, each haplotype once in a fold to threads), `length`, `rank` (NA
  without SR tags), `position` (NA off the reference; an interval painted along
  the node, from `start` to `end`), `frequency` (an AF tag, else depth over
  haplotypes), `lifted`. The `nodes` table's rows carry `start`, `end` and
  `position`: a reference node a position ramp paints in pieces has rows per
  piece, each with its own `start` and `end` and `position` its middle
- **Links**: `from`, `to`, `depth`, `skipped` (reference bp a deletion skips),
  `lifted`, on every row of the `edges` table
- **Lanes**, the rows of the `nodes` and `edges` tables a lifted walk's lane
  draws, one per pass through a node: `walk` (its name), `lane` (its key row),
  `pass` (the trip round repeated nodes, from 0), `slot` (the place across a
  band), and `progress` and `position` at that visit, the values its colour
  scale reads; an edge row's at the node the link leaves. A lane's `position` is
  where its walk row places the visit on the reference, and its `start` and
  `end` the node's length around it, or a ramp piece's own
- **Marks**: every drawn row's `mark` names what painted it. Nodes: `node` (the
  nodes' encoding), `run` (a node in a run through folded sites, at the run's
  width), `placeholder` (sequence not loaded), `lane`, `site` (a folded site's
  band), `tick` (across a band or lane) and `stripe` (a path's, under
  `paths.show`). Edges: `link`, `run`, `deletion`, `lane` and `stripe`. Arrows:
  `link` and `lane`. Tips: `tip`
- **Sites**: `reaching` and `haplotypes`, the fields the site channels take,
  read off a folded site's node; the `sites` table's `count` and `total`, the
  shown haplotypes that step a site and all of them, are columns no channel
  takes
- **Threads**: `count`
- **Rows and facets**: `walk`, `sample` (PanSN's sample), `haplotype`
  (`sample#haplotype`, a string), and any column of `data.samples`
- The resolved `color`, `alpha` and `width` columns stay, for `I()` and for
  hosts that do not map. ggplot2 reserves `colour`, `alpha`, `size`, `x`, `y`
  and `group` as aesthetics; ggbandage's layers set `inherit.aes = FALSE`, so
  the columns are safe

## From each old spelling

A design record of where each key came from; no reader reads the old column.

| Old                                                                                     | Where                          | Grammar                                                                                                                                    |
| --------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `gfa=`, `walks=`, `gbz=`, `index=`, CLI `gfa`, `gbz`                                    | BandageJS, CLI                 | `data.url`, `data.format.type`, `data.index`                                                                                               |
| `loc`, `region`                                                                         | BandageJS, core spec           | `data.region`                                                                                                                              |
| `ref`, gbz `referenceSample`, `referencePath`                                           | BandageJS, CLI, core spec, GGV | `data.reference`                                                                                                                           |
| `haps`, `subgraphHaplotypes`, `walkRowSamples`                                          | BandageJS, GGV, CLI            | `data.haplotypes`                                                                                                                          |
| `expand`, `expandedWalks`                                                               | BandageJS, GGV                 | `data.expand`                                                                                                                              |
| `context`, `subgraphContext`, gbz `context`                                             | ggbandage, GGV, CLI            | `data.context`                                                                                                                             |
| gbz `snarls`                                                                            | CLI                            | `data.snarls`                                                                                                                              |
| `links: 'walked' \| 'between'`                                                          | GGV, BandageJS                 | `data.links`                                                                                                                               |
| `drawing: 'threads' \| 'bandage'`                                                       | GGV                            | `transform: [{ type: 'fold', threshold: 'auto' }]` for threads, the threshold set by zoom; no fold step for `bandage`                      |
| `frequencies`                                                                           | core spec                      | `data.frequencies`                                                                                                                         |
| sample table                                                                            | GGV, ggbandage                 | `data.samples`                                                                                                                             |
| `maxGraphNodes`, `maxRegionBp`, `maxNodes`                                              | GGV, BandageJS                 | `data.limits.nodes`, `data.limits.bp`                                                                                                      |
| `layoutMode`, `layout`, `mode`                                                          | GGV, core spec, BandageJS      | `layout.mode`                                                                                                                              |
| `layoutEngine`, `engine`                                                                | GGV, core spec, BandageJS      | `layout.engine`                                                                                                                            |
| `layoutQuality`, `quality`                                                              | GGV, core spec, BandageJS      | `layout.quality`                                                                                                                           |
| `bubbleSpread`, `spread`                                                                | everywhere                     | `layout.spread`                                                                                                                            |
| `spacing`, `componentSeparation`                                                        | core spec, BandageJS           | `layout.spacing`, `layout.separation`                                                                                                      |
| `along`                                                                                 | BandageJS                      | `layout.along`                                                                                                                             |
| `linearLayout`                                                                          | GGV, core                      | `layout.linear`                                                                                                                            |
| `colorScheme`, `color=`                                                                 | core, BandageJS, ggbandage     | `nodes.encoding.color`                                                                                                                     |
| `colorDomain`, `keptDomain`                                                             | core, GGV                      | `nodes.encoding.color.scale.domainMin`, `domainMax`                                                                                        |
| GGV `color.value: 'grey' \| 'uniform'`                                                  | GGV                            | `nodes.encoding.color.value`, the CSS colour each drew                                                                                     |
| `random`                                                                                | core                           | `{ field: 'node', scale: { type: 'ordinal', scheme: 'random' } }`                                                                          |
| `rainbow`                                                                               | core                           | `{ field: 'order', scale: { scheme: 'wheel' } }`                                                                                           |
| `depth`, `node-length` colour                                                           | core                           | `{ field: 'depth', scale: { scheme: 'depth' } }`, `{ field: 'length', scale: { scheme: 'length' } }`                                       |
| `stable-rank`                                                                           | core                           | `{ field: 'rank', scale: { scheme: 'rank' } }`                                                                                             |
| `reference-position`                                                                    | core                           | `{ field: 'position', scale: { scheme: 'rainbow' } }`                                                                                      |
| `nodeWidth: 'walks'`                                                                    | core, BandageJS, GGV           | `nodes.encoding.strokeWidth: { field: 'depth', scale: { type: 'linear' } }`                                                                |
| `nodeWidth: 'depth'`                                                                    | core, BandageJS, GGV           | `{ field: 'depth', scale: { type: 'sqrt' } }`                                                                                              |
| `nodeWidth: 'frequency'`                                                                | core, BandageJS, GGV           | `{ field: 'frequency' }`                                                                                                                   |
| `nodeWidth: 'uniform'`, `contigThickness`, `nodeThickness`, `thickness=`                | core, BandageJS, GGV           | `nodes.encoding.strokeWidth.value`, or the top of `scale.range`                                                                            |
| `edgeWidth`, GGV `size.links`                                                           | core, GGV                      | `links.encoding.strokeWidth`                                                                                                               |
| `connectorThickness`                                                                    | core, GGV                      | `links.encoding.strokeWidth.value`                                                                                                         |
| `width=` (node width)                                                                   | BandageJS                      | `nodes.encoding.strokeWidth`; `width` is the figure's                                                                                      |
| `liftFade`                                                                              | core                           | `nodes.encoding.opacity` by `lifted`                                                                                                       |
| `showDeletionEdges`, `deletions=`, `layers.deletions`                                   | core, BandageJS, GGV           | `deletions.show`                                                                                                                           |
| `showBubbles`, `drawPaths`, `paths=` and their `layers` keys                            | BandageJS, GGV                 | `bubbles.show`, `paths.show`                                                                                                               |
| `showGenes`, `genes=`, `layers.genes`                                                   | BandageJS, GGV                 | `genes.show`                                                                                                                               |
| CLI `genes: { file, index, format, refNames }`, `gene_names`                            | CLI, ggbandage                 | `genes.data: { url, index, format: { type }, contigs, names }`                                                                             |
| `hub`, `assembly`, `contigs`, `geneTrackId`                                             | BandageJS, GGV                 | `genes.data: { hubs, assembly, contigs, track }`, `hubs` a list since a link can name several                                              |
| `repeatTrackId`, `repeatKey`, `repeatNames`                                             | GGV                            | `repeats.data.track`, `repeats.key`, `repeats.names`                                                                                       |
| `lineEnds: 'tip' \| 'stop'`                                                             | GGV, core, BandageJS           | `ends.show`                                                                                                                                |
| `layers.referenceStrip`                                                                 | GGV                            | `strip.show`                                                                                                                               |
| `scaleBar`                                                                              | core                           | `axis.show`                                                                                                                                |
| `referenceName`                                                                         | core                           | `labels.reference`                                                                                                                         |
| `walkStrip`, `bars=`, `layers.walkStrip`                                                | BandageJS, GGV, CLI            | `rows.show`                                                                                                                                |
| `layers.walkRibbons`, `layers.walkBlocks`                                               | GGV                            | `rows.ribbons.show`, `rows.blocks.show`                                                                                                    |
| `rows.order: 'shared'`, R `order =`                                                     | GGV, ggbandage                 | `rows.sort: 'shared'`                                                                                                                      |
| `rows.kept`, R `haplotypes =` on walk rows                                              | GGV, ggbandage                 | `rows.kept`                                                                                                                                |
| `smallSites`, `smallsites=`, `small_sites`, `layers.smallSites`                         | everywhere                     | `sites.small.show`                                                                                                                         |
| `sites: 'collapsed' \| 'open'`, `openSites`                                             | GGV                            | the fold step's `sites`: `'open'`, or a list of `{ leaves, rejoins }`                                                                      |
| `encoding.site.thickness`, `.lightness`, `.ticks`                                       | core, GGV                      | `sites.encoding.strokeWidth`, `sites.encoding.lightness`, `sites.ticks.show`                                                               |
| `countLaneWidth`, `countLaneScale`                                                      | core                           | `threads.encoding.strokeWidth.scale.type`, `range`                                                                                         |
| `tubeMapRoutes: each \| grouped \| bundled`                                             | GGV                            | `tubes.stat: 'route'` for `bundled`, `tubes.sort: 'route'` for `grouped`, neither for `each`                                               |
| `tubeMapFold`                                                                           | GGV                            | `transform: [{ type: 'fold', threshold }]`                                                                                                 |
| `tubeMapColorBy`                                                                        | GGV                            | `tubes.encoding.color.field`                                                                                                               |
| `nodeLengthLabels`, `lengths=`, `nodeLengths`, `layers.lengths`                         | BandageJS, core, GGV           | `labels.lengths.show`                                                                                                                      |
| `nodeShares`, `loopLengths`                                                             | core                           | `labels.shares.show`, `labels.loops.show`                                                                                                  |
| `key: column \| overlay \| hidden`                                                      | GGV                            | `legend.placement`, `legend.show`                                                                                                          |
| `compactKey`, `keyCounts`                                                               | core                           | `legend.compact`, `legend.counts`                                                                                                          |
| `walks`, `walkLayers`, `walk=`                                                          | GGV, core, BandageJS           | `walks[].name`                                                                                                                             |
| `WalkLayer.color: { field, scheme, value }`                                             | core, GGV                      | `walks[].encoding.color`, `scheme` under `scale`                                                                                           |
| walk field `reference`                                                                  | core                           | `position`, the word nodes use                                                                                                             |
| `passes`, `passNames`                                                                   | core walk layers               | `walks[].passes[]: { start, end, name }`, or `{ pass, name }` by number from 0                                                             |
| `facet: 'walk'`, `facetColumns`, `columns=`, R `ncol`                                   | everywhere                     | `facet: { field, columns, sort }`                                                                                                          |
| facet as walk-row sections                                                              | GGV                            | `facet.field`, a sample table column, under a row layout                                                                                   |
| `hover`                                                                                 | GGV                            | `hover`                                                                                                                                    |
| `fitToDrawing`                                                                          | core                           | `frame: 'drawing'`                                                                                                                         |
| `frame`, `extent`, `heightMode`, `growMaxHeight`, `paneHeight`                          | GGV                            | as they are, `frame` one of `view`, `cut` and core's `drawing`; `paneHeight` is `height`                                                   |
| `view=`, `node=`, `scale`, `translateX`, `translateY`, core `frame` transform, `picked` | BandageJS, GGV, core           | view state beside the spec, each host's own: core's figure a transform, BandageJS's link the pane-centre point and zoom                    |
| tubemap-core `facetBy`, `haplotype_sample`                                              | tubemap-core                   | `facet.field`, `sample`; its read field `sample_name` stays a read's                                                                       |
| tubemap-core `trackWidth`, `freqWidth`                                                  | tubemap-core                   | `tubes.encoding.strokeWidth`: its `value`, and `{ field: 'count', scale }`                                                                 |
| tubemap-core `nodeWidthOption`                                                          | tubemap-core                   | `nodes.encoding.width.scale.type`, ggplot2's `width` aesthetic (`geom_tile`): a tube-map node is a box as long as its sequence, not a line |
| tubemap-core `mergeNodes`, `ignoreStrand`, `stat: 'coarsen'`                            | tubemap-core                   | the `merge` and `unstrand` steps; tubemap-core's own `stat: 'band'`                                                                        |

`showPerf` is GGV's own debugging switch, not part of a drawing.

## Rulings

Each goes into jbrowse-components' graph ADR, beside ADR-238 and ADR-257, and
into its spelling rulings once GGV's schema is checked against them.

- **`layout` is an object.** ADR-238 refused a display's `layout` bag of
  settings; a graph's layout computes the positions every mark is drawn at, as
  ggraph's `layout =` and Vega's force transform do. A part's `show` feeds it:
  shown deletions are laid out, which moves nodes
- **`data` holds the read.** `url` and `format` as Vega-Lite's, and the graph's
  own: `region`, `reference`, `haplotypes`, `expand`, `context`, `snarls`,
  `links`, `resolution`, `frequencies`, `samples`, `limits`. A part reading its
  own source, as genes and repeats do, holds its own `data`
- **`data.format.type`** is `gfa`, `gbz` (a gbz-base database), or one of
  gfa-to-tabix's two: `walks`, its walk file, `<prefix>.GRCh38.walks.gz`, and
  `tabix`, its node and link index, `<prefix>.graph.bed.gz` (or format 1's
  `.segs.bed.gz`), the Tabix file @gmod/gfa-tabix's `GfaTabixFile` and GGV's
  `GfaTabixAdapter` read
- **`data.resolution`** keeps ADR-238's meaning alone: which of a walk file's
  tiers the adapter reads, `coarse` or `fine`
- **`transform`** lists the steps that run on the graph before layout, in order:
  `fold` (graph-fold's, `threshold` in bp or `auto` from the zoom, and `sites`,
  the sites left open), `merge` (chains of nodes with no branch between) and
  `unstrand` (strand dropped from every walk and band). Threads are a fold to
  `auto`; a tube map's fold of short variants is the same step. ADR-001 refuses
  a display's transform of feature records, not this one, which runs on the
  graph. `coarsen` names nothing: core's tube-map fold is foldTubeMap, which a
  tube-map mode reaches through the fold step (specTubeMapFold). Core runs them
  in transformedGraph, which laidOutGraph calls: the fold is foldedCut
  (foldThreads over graph-fold, `auto` at FOLD_PX of the figure's px over
  `data.region`), the merge is mergeRuns' chains with the walks stepping each
  once a pass, and unstrand reads every walk forward, turning round one that
  reads most of its bp reversed, and joins every link end to start, so two links
  that differed by strand alone are one band
- **`stat`** is ggplot2's, on a part: `identity` draws each walk; `route` draws
  one tube per route, a route's walks split by the tubes' colour field.
  `sort: 'route'` orders tubes by route without merging them. tubemap-core's
  `band`, a band per edge with its count and share stat variables
  (`after_stat`), is its own: core draws no band. A folded graph is drawn
  `identity`
- **A tube map draws the resolved spec**: core's `tubeMapLayout` and
  `tubeMapReferenceLayout` take it, and draw `tubes.stat` and `tubes.sort`,
  `tubes.encoding.color` (a value, or `walk`, `sample`, `haplotype`, a
  `data.samples` column the host hands over, or `count`, the walks a tube stands
  for, over its scale), `tubes.encoding.strokeWidth` (a value in px for every
  tube, bundles included, or by `count` on a `linear` or `log` scale whose
  range's top is one walk's width), `nodes.encoding.width.scale.type` (`log`,
  the default, `linear`, 100 bp a character, or `identity`, a base a character)
  and `tubes.arrows.show`, on by default: arrowheads along each stretch a walk
  runs right to left through a box, so an inversion does not read as a detour.
  tubemap-core 4.0 takes the same words in its `TubeMapSpec`: tubeMapLayout
  hands it the merge and unstrand steps, the box width with a linear scale's
  `domain` and `range` stated, and the tube width with `count` as its
  `frequency`. A tube map has no key in core, so its channels take no `legend`
- **Nodes are a part.** A top-level `encoding` is inherited by every layer in
  Vega-Lite and in ggplot2, so the nodes' channels sit in `nodes.encoding`
- **A spec folding walks to threads draws its nodes thick**: where it states a
  fold step and no `nodes.encoding.strokeWidth`, and the graph has walks and no
  depth tags, the resolver widens the default by-walks scale's range to 1 to 14
  px, as thick as a lone thread and more, for every host alike. It does so
  whether or not this cut folds anything, so zooming in past the fold keeps the
  threads' thickness; a fold the graph refused, a graph without walks and one
  whose tags state its depth keep their 6 px widths
- **haplotubemap's own words**: its x is the reference position, shared by every
  layer, so its marked positions are the one top-level channel,
  `encoding.x.rules: [{ value, label }]`, as jbrowse spells a value axis's rules
  under `encoding.y`. A loaded file's palettes are its own `encoding.color`,
  keyed by `strand` on reads and by `reference` on paths, a boolean saying
  whether a path is the reference: not the walk colour field `reference` retired
  for `position` above
- **Every line's width is `strokeWidth`.** Nodes, links, sites, threads and
  tubes are drawn as lines, which ADR-240 widens by `strokeWidth`, and ggplot2
  by `linewidth`. `range` is in px; R divides by `.pt`. A tube map's node is a
  box rather than a line: its length along the map is ggplot2's `width`
  aesthetic (`geom_tile`), `nodes.encoding.width`, always over the node's
  `length`, so it states only its scale's type
- **Sites keep their own words.** sitesDrawn.ts's `Band = 'stepped' | 'plain'`
  is the site encoding's `strokeWidth` field (`reaching` or `haplotypes`), so
  "band" names only the stat
- **A channel takes only the keys something draws.** A site's band is drawn by
  its fields, set when the graph folds: `sites.encoding.strokeWidth` takes only
  its `field`, and `lightness` its `field` and a `legend.title` for the pale
  stretch's key. A thread's width takes a `field`, a `value` and a scale's
  `type`, `log` (the default) or `linear` (a share of the haplotypes), and
  `range`. A link has a value for every link field, so a link or deletion scale
  takes no `invalid`. A tube map has no key in core, so a tube channel takes no
  `legend` nor `scale.names`. `legend.title` names a channel's one key entry or
  heads its several, `legend.descending` lists them highest first, and
  `scale.names` names the domain's values in order
- **`resolve`** is Vega-Lite's: `strokeWidth` is `shared` across nodes and links
  by default, as core draws them on one scale; `color` is `independent` by
  default, so each lifted walk takes a family of its own. `color: 'shared'` puts
  every lifted lane on one scale, as ggplot2 takes one colour scale a plot: the
  first walk's field, `walk` where several are lifted and `progress` where one
  is, over one domain and one scheme, a hue per walk on an ordinal scale by
  walk, and the key's stops are that scale's
- **Scale types** add `sqrt`, whose default domain centres on the
  length-weighted mean depth, as by-depth widths do. A width scale maps zero to
  a hairline beneath its range, as unwalked nodes draw at 0.5 px
- **A stated `range` wins over `scheme`** on every colour scale type: a ramp
  runs through the range's colours, an ordinal scale deals them, and a threshold
  scale paints its bins with them. The scheme colours only where no range is
  stated, and an `identity` scale paints each value as the colour it names,
  taking neither
- **Core's schemes:** `rainbow` (the reference ramp, hue 0 to 300), `wheel` (the
  full hue circle by load order, Bandage's rainbow), `random` (a hash of the
  value, stable across cuts, where jbrowse's ordinal deals by arrival), `rank`
  (rank 0 blue, then a gradient), `depth` and `length` (two gradients), and the
  walk families `grey`, `blue` (cyan to navy), `red` (yellow to red), `purple`,
  `green` and `orange`, mixed in oklab. jbrowse's ColorBrewer `blues` and `reds`
  draw other colours, so the names stay core's. A scheme may be Vega-Lite's
  object, `{ name, extent: [a, b] }`, for the part of a family a walk takes
- **`invalid`** paints what a field has no value for, as ADR-240 rules:
  off-reference nodes charcoal under `position`, unranked grey under `rank`, a
  node without a frequency at full width. `unknown` is a value outside the
  domain
- **A node colour stating only a `scale`** is unset, and takes the unset colour
  with its scale kept: `{ scale: { domainMin, domainMax } }` is the position
  ramp over that domain on an anchored graph, one colour on a graph with no
  anchor
- **`position` is an interval field**, painted along a node from its start to
  its end
- **`lightness`** is a graph channel: a colour mixed toward the paper, opaque,
  as a site pales past its shortest haplotypes. `opacity` is a share of full
  ink, from 0 to 1, with one meaning for nodes and links: a `value` fades every
  node or link to it, and a field fades each by its value, from the bottom of
  `scale.range` at the field's least to its top. By `lifted` it is the fade of
  what no lifted walk takes, `{ field: 'lifted', scale: { range: [fade, 1] } }`,
  and only by `lifted` does a lift fade anything
- **`lifted` is drawn only as `nodes.encoding.opacity`.** Under a lift the
  lifted nodes and links draw as their walks' lanes and the rest fade, so a
  colour or width by `lifted` would draw nothing, and is refused
- **A deletion's width is `deletions.encoding.strokeWidth`**, by `depth` or
  `skipped`, or a value. Unset, a dashed deletion is 2.2 times a link's width,
  `LINK_PX` where links are by a field, and an arched one as wide as a link of
  its walks
- **A tube map's boxes take one colour unless the spec colours them**: its tubes
  carry the walks' colours, so an anchored graph's position ramp is not the
  unset colour there as it is for nodes and walk rows. A tube map's fold takes a
  threshold in bp: `auto` is set by a zoom it has none of
- **`walks[].name`** names a walk in full, or by a prefix of one walk's PanSN
  name at a `#`, as `HG00097#1` for `HG00097#1#CM094067.1`, which the resolver
  expands to that walk's name. A prefix several walks begin, or none, is left as
  stated, lifts nothing and is named as a fallback; `figureData` returns every
  name that lifted no walk as `unmatchedWalks`, for a host to warn of
- **Fallbacks reach the reader.** `figureData` returns every fallback the
  resolver took as `fallbacks`, `{ path, reason }`, beside `unmatchedWalks`, and
  `bandage-figure` prints each one on a key the spec states as a warning; a
  fallback on a key left unset only names the default the graph took. A fold
  step that folds nothing records why on the graph as `foldRefusal`
  (foldedCut's), and the resolver names it at the step's `transform[i]`
- **`walks[].passes[]`** names passes by span, `{ start, end, name }`, the trips
  of a walk whose repeat copies are nodes of their own, or by number,
  `{ pass, name }`, the trips core finds, numbered from 0 as the lane rows'
  `pass` column counts them; a list is one or the other
- **Walk families are assigned across the list**, so the resolver fills each
  `walks[]` entry's colour from the others, as one walk alone shades along
  itself and walks together take a family each
- **A walk's colour** is by `walk`, `pass`, `progress` or `position`. `lane` and
  `slot` stay columns of the lane rows, but a lane's colour by either would draw
  as by `walk`, so the channel refuses them. Its scheme is a walk family, or
  `rainbow` beside `position` alone: a lane took its family in place of any
  other scheme, so the reader refuses the rest. `GraphSpec` types a walk's
  scheme so; `ResolvedGraphSpec` is the resolver's spec, whose walks under
  `resolve.scale.color: 'shared'` take `wheel` by walk
- **Genes a figure pins** are those `genes.data.names` lists, or all where it
  lists none, and none under `genes.show: false`, in figureSvg and figureData
  alike (figureScene's shownGenes)
- **`genes.data.contigs`** names the gene source's sequence for each of the
  graph's contigs, `{ chr6: 'NC_000006.12' }`, whether the source is a file
  under `url` or a hub's assembly under `hubs` and `assembly`. The file's map
  was `refnames` and the hub's `contigs`, two keys for one map, and `refnames`
  read as a lowercased camelCase word. `genes.data.format` is `{ type }`, as
  `data.format` is
- **`legend.placement`** adds `column`; `compact` and `counts` are the graph
  key's. In R: `guides_bandage(compact, counts)` and `theme(legend.position)`
- **`hover`** stays GGV's word: jbrowse has none, and ADR-238 refused
  `condition`
- **`rows`** follows ADR-257: `kept` lists samples or `sample#haplotype`s in the
  order the rows take, and `lifted` among them stands in its place for the
  lifted walks' haplotypes; `sort` takes `shared`, and `show` draws walk rows as
  a panel under a node layout. Under the `walkrows` and `samplerows` modes the
  rows are the drawing. `ribbons` and `blocks` are the rows' own parts
- **`facet`** splits by `walk` or `sample` under a node layout, each panel its
  own layout, and sections walk rows by a sample table column under a row
  layout, which a host draws: core's figure refuses a column where it draws
  nodes, and `haplotype` is no facet. `columns` is the graph's, as
  `facet_wrap(ncol =)`
- **Parts have no `mark`.** A part's keys are `show`, `encoding` and, where it
  reads its own, `data`. A plain link is always a cubic Bézier and a deletion
  always an arch, so a key with one value that changes nothing is refused as any
  unknown key is
- **`strip`** is the reference strip over a drawing in a linear view; `axis` is
  the scale bar
- **Host-drawn keys.** `HOST_DRAWN` in `spec.ts` lists them, and
  `everyKeyDrawn.test.ts` holds every other key the reader accepts to change
  what core's figure, its tables or its tube map draw for some value, and every
  value of a key's table to draw apart from each other value it is read beside
  and from the key left unset, unless it is the default (`GRAPH_DEFAULTS`): no
  value the reader accepts draws as another or as nothing. A field the reader
  refuses with a reason, as `lifted` outside opacity, is in no channel's table,
  `walkrows` is drawn as core's row layout, and `frame: 'view'` at a view
  transform. A host's pane (GGV, BandageJS) draws `hover`, `extent`,
  `heightMode`, `growMaxHeight`, `strip.show`, `labels.repeats.show` (GGV's
  names over repeats, off unless stated as GGV's are), the `repeats` part and
  `frame: 'view'`: a figure has no pointer, no scroll, no pane to fit and no
  linear view, and draws `frame: 'view'` only at the view transform a host
  passes beside the spec, refusing it without one. A host's adapter or the CLI
  reads `data.url`, `data.index`, `data.format.type`, `data.expand`,
  `data.context`, `data.snarls`, `data.links`, `data.resolution`,
  `data.samples.url`, `data.limits` and `genes.data`'s `url`, `index`,
  `format.type`, `contigs`, `hubs`, `assembly` and `track` before core is handed
  a graph. The CLI refuses every host-drawn key it neither reads nor draws, the
  pane's keys and `genes.data`'s `hubs`, `assembly` and `track` among them
  (hostRefusals, docs/cli.md). Every other key core draws
- **A figure's key** follows `legend`: `show: false` draws none, the walk
  strip's included, `placement: 'column'` lines it above the drawing and
  `'overlay'` lays it over the drawing's top left on a pale backing
- **The key keys every channel drawn**, each read off the scale graphPaint
  compiled for the drawing: links by a colour field as a bar under `Color`
  (`link-color`), node and link opacity by a field as a bar of their ink under
  `Opacity` (`opacity`), and a deletion's width by a field at the widest and
  narrowest skip drawn, under link thickness

## Core

Core holds its own scale module, with no dependencies: jbrowse's sits in
`@jbrowse/core`, which brings MUI and rxjs that the CLI and the R bundle can't
take. Its vocabulary is jbrowse's and react-msaview's `scales.ts`, and GGV tests
that core's scale spec is assignable to jbrowse's `ColorScaleSlots` and that
shared schemes stop on the same colours.

Under `src/grammar/`:

- `spec.ts`: `GraphSpec`, and the runtime tables of fields, scale types, schemes
  and defaults that GGV builds its config schemas from
- `read.ts`: `readGraphSpec(unknown)`, a spec or a list of `{ path, message }`,
  refusing every key it does not have
- `defaults.ts`: the defaults, and the stated-only writer that replaces
  `figureSpecSettings`
- `scale.ts`: `compileColorScale`, `compileWidthScale` and `compileUnitScale`
  over type, domain and its ends and mid, range, scheme, reverse, unknown,
  invalid and clamp, each compiled once per build to `(value) => abgr`, px or a
  share of full ink
- `fields.ts`: one accessor per field and row type, which `figureData`'s columns
  read too
- `resolve.ts`: `resolveGraphSpec(spec, graph)`, the spec with each auto domain
  filled, walk families assigned and each fallback named (by-depth widths
  without walks, uniform widths where placeholders hide passes, `auto` colour by
  the graph's anchoring)
- `descriptions.ts`: one line on each key the reader accepts, from which
  `pnpm autogen` writes docs/spec.md's tables beside the reader's own shapes
- `presets.ts`: the menu entries, each a label and a channel, and the reverse
  lookup the dropdowns check against

`buildGeometry` takes the resolved spec in place of `colorScheme`, `nodeWidth`,
`edgeWidth`, the two thicknesses and `encoding`. The hit test, the key, the
reference strip, the tube map and `referenceClearance` read the resolved spec
rather than each deriving its own range. `FigureSettings`, GGV's `schemeOfColor`
and `colorOfScheme`, and BandageJS's `Settings` go.

## Clean breaks

- GGV's `frozen` slots, and the view's frozen props, become closed schemas built
  from core's tables with display-kit's colour builders, whose scheme list takes
  core's. `lenientSlotEnum`'s silent fallback goes, and so do the old slot names
- The view's flat `color` prop goes; the view holds the spec as a track does
- BandageJS keeps its settings under a new storage key and drops the old one.
  Its address states the spec whole, spelled as the grammar is, in the hash
  where the query would grow long: length is no reason to abbreviate it
- A figure spec with a key the grammar does not have throws, so an old flat
  field ggbandage passes through `...` fails loudly
- ggbandage's gallery, tests and vignettes move to the grammar in the same
  release

## ggbandage

- The layout object carries the resolved spec, which `autoplot()` reads
- `autoplot()` maps each channel with `aes()` and a `scale_*_bandage_*()` per
  core scheme, built from the bundle so R and JS agree. Where `resolve` keeps
  colours independent, the walk lanes' colours come through `I()`
- The fade of unlifted ink moves into the geom's `draw_panel`, after scales
- `bandage_spec(p)` writes a plot back as a spec for BandageJS and JBrowse,
  refusing a mapping that is an expression rather than a field
- R arguments stay R's (`layout =`, `facet =`, `ncol =`) and build the spec;
  arrays go through `I()` as ggjbrowse's `name_list()` does
- The bundle calls core's reader and resolver, rather than `scripts/figure.mjs`
  reading `data` and walk names on its own

## Order

- This note, then the graph ADR in jbrowse-components
- Core, one major: the grammar modules, the columns, the scale module, the
  renderer on the resolved spec, and walk-row ribbons and blocks drawn by core
  for canvas and SVG alike, so no key the reader accepts goes undrawn
- GGV and ggbandage alongside each other, each on the new core
- BandageJS, once the hosted GGV `latest/` speaks the grammar, since its JBrowse
  link and hub reading target it
- tubemap-core and ggtubemap, onto the words they share: `transform`, `stat`,
  `facet`, `sample`, `tubes`, `strokeWidth` and `nodes.encoding.width`. Done in
  tubemap-core 4.0.0, whose `TubeMapSpec` core's tube map hands its spec as, and
  in ggtubemap, which bundles it
