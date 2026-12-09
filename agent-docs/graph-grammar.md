# The graph grammar

One spelling of how a genome graph is drawn, held by bandage-core and spoken by
GraphGenomeViewer's track config and view, panbandage's settings, links and
storage, bandage-figure specs, ggbandage, and tubemap-core and ggtubemap where
they draw the same things. Its words are jbrowse-components' (ADR-238, 240, 241,
243, 257): a part is a key of its own with `show`, `encoding` and, where it
reads its own, `data`; a channel is `{ field, value, scale, legend }`. What
jbrowse has no word for is ruled on in
[ADR-001](architecture-decision-records/adr-001-a-genome-graph-speaks-the-display-grammar.md),
and the [Rulings](#rulings) here say how each part is spelled and drawn today.

[docs/spec.md](../docs/spec.md) lists every key with what it takes, its default
and what it does, generated from the reader. A key the grammar does not have is
refused, with the keys its part takes named, and no host translates another
spelling. A key the grammar does have is never dropped without a word
([A stated key is never silent](#rulings)).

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

## Rulings

Each holds for every host that draws through core.

- **`layout` is an object.** ADR-238 refused a display's `layout` bag of
  settings; a graph's layout computes the positions every mark is drawn at, as
  ggraph's `layout =` and Vega's force transform do. A part's `show` feeds it:
  shown deletions are laid out, which moves nodes
- **`data` holds the read.** `url` and `format` as Vega-Lite's, and the graph's
  own: `region`, `reference`, `haplotypes`, `unabridged`, `context`, `hops`,
  `snarls`, `links`, `resolution`, `frequencies`, `samples`, `limits`. A part
  reading its own source, as genes and repeats do, holds its own `data`
- **`data.format.type`** is `gfa`, `gbz` (a gbz-base database), or one of
  gfa-to-tabix's two: `walks`, its walk file, `<prefix>.GRCh38.walks.gz`, and
  `tabix`, its node and link index, `<prefix>.graph.bed.gz` (or format 1's
  `.segs.bed.gz`), the Tabix file @gmod/gfa-tabix's `GfaTabixFile` and GGV's
  `GfaTabixAdapter` read
- **`data.resolution`** keeps ADR-238's meaning alone: which of a walk file's
  tiers the adapter reads, `coarse` or `fine`
- **`data.context` is bp, for every host**: the sequence a cut keeps past the
  region's ends. `data.hops` is the other measure, a whole number of link hops a
  cut of a `tabix` segment index follows past the region, as GGV's
  `GfaTabixAdapter` cuts by segment; only a host with such a cut reads it, and
  `bandage-figure`, whose cuts keep bp, refuses it for every source it reads
- **`transform`** lists the steps that run on the graph before layout, in order:
  `fold` (graph-fold's, `threshold` in bp or `auto` from the zoom, and `sites`,
  the sites left open), `merge` (chains of nodes with no branch between) and
  `unstrand` (strand dropped from every walk and band). Threads are a fold to
  `auto`; a tube map's fold of short variants is the same step. ADR-001 refuses
  a display's transform of feature records, not this one, which runs on the
  graph. Core's tube-map fold is foldTubeMap, which a tube-map mode reaches
  through the fold step (specTubeMapFold). Core runs them in transformedGraph,
  which laidOutGraph calls: the fold is foldedCut (foldThreads over graph-fold,
  `auto` at FOLD_PX of the figure's px over `data.region`), the merge is
  mergeRuns' chains with the walks stepping each once a pass, a chain stopping
  where a walk starts or ends and where the reference does, so every walk keeps
  its length, and unstrand reads every walk forward, turning round one that
  reads most of its bp reversed, and joins every link end to start, so two links
  that differed by strand alone are one band. A turned walk keeps its start and
  end and is marked `readsFromEnd`: its first step lies at its contig's end, and
  every reader that places a walk's steps on its contig counts them from there,
  so its progress, key, walk row, pass bars and genes lie where they do unturned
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
  tubemap-core 6.0 takes the same words in its `TubeMapSpec`: tubeMapLayout
  hands it the merge and unstrand steps, the box width's scale type and the tube
  width by `count`, the walks a track stands for, which a bundled track states
  as its `count`; it also takes `walks` and `facet: { field: 'walk' }`. Its
  `liftedWalkNames` resolves `walks[].name` as `walkNamesMatched` does, names
  compared after `pathOrigin` (ported as `walkOrigin`), against the haplotypes
  the host shows, so a hidden walk lifts nothing. A walk facet gives each lifted
  walk a panel of every haplotype, with that walk lifted over the rest, and the
  reads a last panel of their own, once two or more walks are lifted; fewer
  leave one panel, as core's figure facets only when more than one walk is
  lifted. Both order the walks' panels as `walks` names them, so a spec that
  wants its reference first lists it first. A tube map has no key in core, so
  its channels take no `legend`
- **Nodes are a part.** A top-level `encoding` is inherited by every layer in
  Vega-Lite and in ggplot2, so the nodes' channels sit in `nodes.encoding`
- **A spec folding walks to threads draws its nodes thick**: where it states a
  fold step and no `nodes.encoding.strokeWidth`, and the graph has walks and no
  depth tags, the resolver widens the default by-walks scale's range to 1 to 14
  px, as thick as a lone thread and more, for every host alike. It does so
  whether or not this cut folds anything, so zooming in past the fold keeps the
  threads' thickness; a fold the graph refused, a graph without walks and one
  whose tags state its depth keep their 6 px widths
- **pantubemap's own words**: its x is the reference position, shared by every
  layer, so its marked positions are the one top-level channel,
  `encoding.x.rules: [{ value, label }]`, as jbrowse spells a value axis's rules
  under `encoding.y`. A loaded file's palettes are its own `encoding.color`,
  keyed by `strand` on reads and by `reference` on paths, a boolean saying
  whether a path is the reference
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
  a hairline beneath its range, as unwalked nodes draw at 0.5 px, and reads its
  range thin to wide, so a range stated wide to thin is the scale reversed
- **A `log` scale's domain lies above zero.** The resolver measures its bottom
  as the field's least value above zero, the reader refuses a stated `domain`,
  `domainMin`, `domainMid` or `domainMax` of 0 or less, and a value of 0 or less
  draws at the bottom of the range
- **A domain holds numbers on every scale but an ordinal one**, whose domain
  names values: the reader refuses a name in the domain of a `linear`, `log`,
  `sqrt` or `threshold` scale, by the type the scale states or the one its field
  gives it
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
  threshold in bp: `auto` is set by a zoom it has none of, so it folds nothing
  there and is named `mode-inapplicable`
- **One rule names a walk** under every key that takes one (pathAnchoring
  `walkNamed`): in full, by one of its pieces, or by a prefix of one walk's
  PanSN name at a `#`, as `HG00097#1` for `HG00097#1#CM094067.1`, which the
  resolver expands to that walk's name. So `walks[].name`, `layout.along`,
  `data.reference`, `facet.sort`, `rows.kept` and `data.haplotypes` read one
  name alike. Some take a wider form too, deliberately: `data.reference` and
  `layout.along` a bare sample, for its first walk, as a host hands an
  assembly's name; `rows.kept` and `data.haplotypes` a sample, for every
  haplotype of it, since a row is a haplotype's; and `facet.sort` under `sample`
  a sample, since the panels are samples there
- **A stated key is never silent.** The reader refuses what is malformed: a key
  the grammar does not have, a value outside its list, a wrong type, and what no
  graph could draw, as a field beside a value. It runs its checks between keys
  on whatever parts did read (read `readableParts`), so one problem hides no
  other. Past the reader nothing is refused, since a host that switches layout
  mode or loads another graph must not have its stored spec turn into an error,
  and nothing stated is dropped without a word: `resolveGraphSpec` returns
  `{ spec, fallbacks }`, each fallback
  `{ path, code, level, stated, drew, reason }` (grammar/fallbacks.ts), and
  `figureScene` adds what only the figure knows. `code` is a stable kebab-case
  word for the kind, `FALLBACK_CODES` holds every one with its level and
  `FALLBACK_KINDS` what each names, from which docs/spec.md's table is
  generated. `stated` is the value the spec gave and `drew` what was drawn in
  its place, `null` where there is none, and `reason` the sentence a reader is
  shown after the path. One channel carries them all: a walk name no walk has is
  a `walk-unmatched` fallback, with no list of names beside it, and
  `bandage-figure` prints every fallback but a `default` as a warning. `level`
  is:
  - `inapplicable`, a well-formed key this drawing has no use for: another
    layout mode's (`mode-inapplicable`, `engine-inapplicable`), or one whose own
    part is off or missing (`needs-fold`, `needs-field`, `needs-walks`,
    `needs-pass-color`, `needs-ordinal-scale`, `needs-reference-axis`,
    `needs-view`, `needs-walk-rows`, `not-shown`, `walk-repeated`,
    `color-shared`). The drawing is made without it (grammar/inapplicable.ts). A
    key stated `false` asks for nothing, so it is never one
  - `unhonoured`, a well-formed key this graph cannot draw as stated: a name
    that matches nothing (`walk-unmatched`, `walk-ambiguous`,
    `haplotype-unmatched`, `panel-unmatched`, `segment-unmatched`,
    `site-unmatched`, `pass-unmatched`, `gene-unmatched`, grammar/unmatched.ts),
    a reference its `SN` tags overrule (`anchored-by-tags`), a fold that folds
    nothing (`fold-nothing`), a field with no data (`column-unheld`, `no-walks`,
    `no-depth`, `passes-uncounted`, `paths-uncoloured`, `widths-uncounted`,
    `graph-unfolded`)
  - `default`, what the graph decided for a key the spec leaves unset, whatever
    the code: the unset node colour (`color-default`), or any of the above on a
    default
- **What a host draws over core's tube map is not core's to name.** A tube map
  has no figure in core: a host draws its lifted walks and its facet panels over
  `tubeMapLayout`, so `walks` and `facet` under `tubemap` and `tubemapref` are
  the host's keys there, and the resolver names neither
- **Where a reference and a fold fall back.** A `data.reference` or
  `layout.along` the graph is not drawn along is named with the walk it is: one
  no walk has, or any other on a graph its `SN` tags place, but for a reference
  no walk has there, which may be an assembly's name. A fold step that folds
  nothing records why on the graph as `foldRefusal` (foldedCut's, or the step's
  own where its threshold is 0 or a number under `THREAD_FOLD_MIN_BP`, the 50 bp
  walks fold to threads from; `auto` under it draws the walks whole with no
  word, as a host zoomed in past its fold does), and the resolver names it at
  the step's `transform[i]`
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
- **Genes a figure draws** are those `genes.data.names` lists, or all where it
  lists none, and none under `genes.show: false`, in figureSvg and figureData
  alike (figureScene's shownGenes). The list narrows the graph's pins and exon
  outlines and the gene boxes on the reference walk row together
- **`genes.data.contigs`** names the gene source's sequence for each of the
  graph's contigs, `{ chr6: 'NC_000006.12' }`, whether the source is a file
  under `url` or a hub's assembly under `hubs` and `assembly`.
  `genes.data.format` is `{ type }`, as `data.format` is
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
  layout, which a host draws: core's figure, where it draws nodes, draws one
  drawing for a column and names it `needs-walk-rows`, and `haplotype` is no
  facet. `columns` is the graph's, as `facet_wrap(ncol =)`
- **Parts have no `mark`.** A part's keys are `show`, `encoding` and, where it
  reads its own, `data`. A plain link is always a cubic Bézier and a deletion
  always an arch, so a key with one value that changes nothing is refused as any
  unknown key is
- **`strip`** is the reference strip over a drawing in a linear view; `axis` is
  the scale bar
- **Host-drawn keys.** `HOST_DRAWN` in `spec.ts` lists them, each by its whole
  path rather than its part, so a key no host reads cannot hide under a part one
  does, and `everyKeyDrawn.test.ts` holds every other key the reader accepts to
  change what core's figure, its tables or its tube map draw for some value, and
  every value of a key's table to draw apart from each other value it is read
  beside and from the key left unset, unless it is the default
  (`GRAPH_DEFAULTS`): no value the reader accepts draws as another or as
  nothing. A field the reader refuses with a reason, as `lifted` outside
  opacity, is in no channel's table, `walkrows` is drawn as core's row layout,
  and `frame: 'view'` at a view transform. A host's pane (GGV, panbandage) draws
  `hover`, `extent`, `heightMode`, `growMaxHeight`, `strip.show`,
  `labels.repeats.show` (GGV's names over repeats, off unless stated as GGV's
  are), `repeats.data.track`, `repeats.key` and `frame: 'view'`: a figure has no
  pointer, no scroll, no pane to fit and no linear view, and draws
  `frame: 'view'` only at the view transform a host passes beside the spec,
  fitting the cut and naming it `needs-view` without one. A host's adapter or
  the CLI reads `data.url`, `data.index`, `data.format.type`, `data.unabridged`,
  `data.context`, `data.hops`, `data.snarls`, `data.links`, `data.resolution`,
  `data.samples.url`, `data.limits.nodes`, `data.limits.bp` and `genes.data`'s
  `url`, `index`, `format.type`, `contigs`, `hubs`, `assembly` and `track`
  before core is handed a graph. The CLI refuses every host-drawn key it neither
  reads nor draws, the pane's keys and `genes.data`'s `hubs`, `assembly` and
  `track` among them (hostRefusals, docs/cli.md). Every other key core draws
- **A figure draws the strip `rows.show` asks for** under a layout that draws
  nodes: `figureSvg` reads the rows off the graph, kept and ordered as
  `rows.kept` and `rows.sort` say (walkStrip `specWalkStrip`). A host hands the
  rows its pane shows as `walkStrip`, and a figure drawn at a host's `view`
  draws only the strip the host hands, since it draws that pane
- **A figure's key** follows `legend`: `show: false` draws none, the walk
  strip's included, `placement: 'column'` lines it above the drawing and
  `'overlay'` lays it over the drawing's top left on a pale backing
- **The key keys every channel drawn**, each read off the scale graphPaint
  compiled for the drawing: nodes by a colour field other than position as a bar
  under `Color` (`node-color`), or a few hashed hues as bands where the scheme
  is `random`, links by a colour field as a bar under `Color` (`link-color`),
  node and link opacity by a field as a bar of their ink under `Opacity`
  (`opacity`), and a deletion's width by a field at the widest and narrowest
  skip drawn, under link thickness
- **A classed colour scale is keyed by class.** A node or link colour on a
  `threshold` or `ordinal` scale keys a chip for each class the drawing holds,
  up to eight, under the channel's name or its `legend.title` as heading: a
  threshold class by its bounds, `under 2`, `2 to under 5`, `5 or more`, and an
  ordinal class by its value, either by `scale.names` where stated; then `other`
  for the values an ordinal domain leaves to `unknown`, and `no <field>` in the
  `invalid` colour where a mark has no value. A scale of more classes keeps the
  bar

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
- `defaults.ts`: the defaults, and the stated-only writer, `statedSpec`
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

`buildGeometry` takes the resolved spec, and the hit test, the key, the
reference strip, the tube map and `referenceClearance` read it too, so none
derives a range of its own.

## ggbandage

- The layout object carries the resolved spec, which `autoplot()` reads
- `autoplot()` maps each channel with `aes()` and a `scale_*_bandage_*()` per
  core scheme, built from the bundle so R and JS agree. Where `resolve` keeps
  colours independent, the walk lanes' colours come through `I()`
- The fade of unlifted ink is applied in the geom's `draw_panel`, after scales
- `bandage_spec(p)` writes a plot back as a spec for panbandage and JBrowse,
  refusing a mapping that is an expression rather than a field
- R arguments stay R's (`layout =`, `facet =`, `ncol =`) and build the spec;
  arrays go through `I()` as ggjbrowse's `name_list()` does
- The bundle calls core's reader and resolver, so R reads `data` and walk names
  as every other host does
