# The graph grammar

The graph grammar is one spelling of how a genome graph is drawn, a JSON object
called a graph spec (`GraphSpec`). bandage-core reads it, and so do the hosts
that draw through core:

- GraphGenomeViewer (GGV), the JBrowse graph plugin, in its track config and
  view
- panbandage, in its settings, links and storage
- `bandage-figure`, the CLI, in its spec files
- ggbandage, in R
- tubemap-core and ggtubemap, where they draw the same things

This page is for someone changing the grammar. Two other pages hold the rest:

- [docs/spec.md](../docs/spec.md) lists every key with what it takes, its
  default and what it does, the checks the reader makes between keys, and every
  fallback code. It is generated from the reader
- [ADR-001](architecture-decision-records/adr-001-a-genome-graph-speaks-the-display-grammar.md)
  is the dated record of why the grammar uses these words, which are
  jbrowse-components' (its ADR-238, 240, 241, 243 and 257), and rules on what
  jbrowse has no word for

A key the grammar does not have is refused, with the keys its part takes named,
and no host translates another spelling. A key the grammar does have is never
dropped without a word ([A stated key is never silent](#fallbacks)).

## Words

- **Host**: a program that draws through core. A host's **pane** is the canvas
  it draws on, with a pointer, a scroll and a view; core's **figure** is the
  same drawing as an SVG (`figureSvg`) or as tables (`figureData`), with none of
  those
- **Part**: a top-level key that draws one kind of thing, as `nodes`, `links`,
  `deletions`, `sites`, `threads`, `tubes`, `walks`, `rows`, `genes`, `legend`
- **Channel**: a key under a part's `encoding`,
  `{ field, value, scale, legend }`. `field` maps a column through `scale`, and
  `value` gives every mark one colour or amount
- **Field**: a column of the tables `figureData` returns, named in a channel
- **Reader**: `readGraphSpec`, which takes a spec or refuses it. **Resolver**:
  `resolveGraphSpec`, which fills a read spec in for one graph
- **Walk**: a path through the graph's nodes, a GFA `W` or `P` line. A
  **haplotype** is a walk named by PanSN, `sample#haplotype#contig`
- **Reference**: the walk a graph is anchored on, `data.reference`. An
  **anchored** graph has one, so its nodes have a `position` in reference bp
- **Cut**: the part of a graph read for `data.region`
- **Placeholder**: a node that stands for walk sequence not loaded with the cut
- **Lift**: to draw a walk named in `walks[]` over the graph. The nodes and
  links no lifted walk takes fade
- **Lane**: the stroke a lifted walk draws along a node or link, one per visit
- **Pass**: one trip of a walk round nodes it repeats, numbered from 0
- **Slot**: a lane's place across a band
- **Fold**: the `transform` step that merges differences under a threshold into
  the reference
- **Thread**: after a fold, the walks that take the same route are one path, a
  thread, which holds how many haplotypes take it. A graph with walks folds to
  threads from 50 bp (`THREAD_FOLD_MIN_BP`). A lifted haplotype drawn over the
  graph is also called a thread (README, docs/drawing.md)
- **Site**: the place where haplotypes leave the reference and rejoin it. A fold
  draws a site as one node, a band
- **Run**: a chain of nodes with no branch between, which a `merge` step draws
  as one node
- **Tube map**: the `tubemap` and `tubemapref` layout modes, sequenceTubeMap's
  drawing, where each walk is a **tube** through boxed nodes
- **Route**: the nodes a walk steps through, step for step and strand for
  strand. Walks on one route share a tube under `tubes.stat: 'route'`
  (`tubeMap/bundle.ts`), and the reference keeps a tube of its own
- **Key**: the drawn legend, which the `legend` part sets
- **Fallback**: a record of a stated key the drawing was made without, or with
  another value

## How core draws a spec

![Hosts hand a spec to readGraphSpec. laidOutGraph loads the graph anchored on data.reference, runs the transform steps and lays it out. figureScene resolves the spec on the graph and compiles its scales in graphPaint, which buildGeometry and figureSvg, figureData and the key, reference strip and hit test read](../img/grammar_pipeline.svg)

- **Read.** `readGraphSpec` (`grammar/read.ts`) takes a spec or returns every
  problem in it as `{ path, message }`. `graphSpecOf` is the same, throwing
- **Load.** A host's adapter or the CLI reads the keys of `data` that say where
  the graph is, and hands core GFA text or tables. `loadGraph` anchors it on
  `data.reference`
- **Transform.** `transformedGraph` (`graphTransform.ts`) runs the `transform`
  steps on the graph, on the spec as stated
- **Lay out.** `laidOutGraph` (`figureData.ts`) does the three steps above and
  then runs `layout.mode`, or the force engine where the mode leaves the layout
  to it. A layout follows `layout.along` alone, so specs that differ in their
  reference or genes share one
- **Resolve.** `figureScene` calls `resolveGraphSpec(spec, graph)`
  (`grammar/resolve.ts`), which returns the spec with every default and domain
  filled for this graph, and the fallbacks it took. The transform and the layout
  run before it, so neither reads a resolved value
- **Compile.** `graphPaint` (`renderer/graphPaint.ts`) compiles each channel's
  scale once per drawing, to a function from a value to a colour, px or a share
  of ink (`grammar/scale.ts`)
- **Draw.** `buildGeometry`, the hit test, the key, the reference strip and the
  tube map read the resolved spec, so none derives a range of its own.
  `figureSvg` draws the geometry and `figureData` returns it as tables

One step reads no spec: `clearOfReference` (`layout/referenceClearance.ts`)
moves nodes clear of the reference inside the layout, at the by-depth widths
core ships (`NODE_PX`), whatever `nodes.encoding.strokeWidth` states.

View state stays outside the spec: a host passes its view transform beside the
spec, and a figure draws `frame: 'view'` only at one.

## Changing the grammar

The tests under `src/grammar/` fail until a change is complete. Run
`pnpm autogen` after any of these, which rewrites the generated tables here, in
docs/spec.md and in docs/cli.md.

- **A key.**
  - Add it to `GraphSpec` in `spec.ts` and to the reader's guards in `read.ts`.
    `typecheck/graphSpec.ts` fails `pnpm typecheck` at the key until the two
    agree
  - Give it one line in `descriptions.ts`, and a default in `defaults.ts` where
    it has one. `descriptions.test.ts` holds every key the reader accepts to be
    described
  - Make it draw. `everyKeyDrawn.test.ts` fails until every value it takes draws
    apart from the others ([Host-drawn keys](#host-drawn-keys))
- **A key only a host draws.** Add it to `HOST_DRAWN` in `spec.ts` by its whole
  path, with what the host does with it. `bandage-figure` then draws without it
  and names it `host-drawn` (`cliFallbacks`), unless `CLI_READS` in
  `cli/graphData.ts` lists it
- **A field.**
  - Add it to its rows' table in `spec.ts`: `NODE_FIELDS`, `LINK_FIELDS`,
    `LANE_FIELDS`, `SITE_FIELDS`, `THREAD_FIELDS` or `ROW_FIELDS`
  - Add it to the tables of the channels that take it, `NODE_COLOR_FIELDS`,
    `NODE_WIDTH_FIELDS`, `LINK_NUMBER_FIELDS` and the like, which type the
    channels too
  - Add its accessor in `fields.ts`, which `figureData`'s columns read too, and
    what it is to `FIELD_KINDS` in `descriptions.ts`, where a key takes it
  - A node field that is a column of a `data.nodes` table needs no code
- **A scheme or a scale type.** Add it to `SCHEMES` or `SCALE_TYPES` in
  `spec.ts` and compile it in `scale.ts`. ggbandage builds a
  `scale_*_bandage_*()` per scheme from the bundle
- **A fallback.** Add its code and level to `FALLBACK_CODES` in `fallbacks.ts`
  and what it names to `FALLBACK_KINDS` in `descriptions.ts`
- **A menu entry.** `presets.ts` holds each as a label and a channel

## Fields are table columns

A channel's `field` names a column of the tables `figureData` hands ggbandage,
so the word a config names in `encoding` is the word an R user maps with
`aes()`, and `autoplot()` turns a spec into `aes()` and `scale_*()` calls.

Each field, and the keys the reader accepts it under:

<!-- generated by scripts/autogen/grammarDoc.ts: fields -->
<!-- prettier-ignore-start -->
Auto-generated from the field tables in `spec.ts` and the reader's answer to each field under each key in [`src/grammar`](https://github.com/GMOD/bandage-core/tree/main/src/grammar). Edit the source, not this block, and run `pnpm autogen`.

| Rows | Field | Keys that take it |
| --- | --- | --- |
| Nodes | `node` | `nodes.encoding.color`, `labels.nodes` |
| Nodes | `order` | `nodes.encoding.color`, `nodes.encoding.strokeWidth`, `nodes.encoding.opacity`, `labels.nodes` |
| Nodes | `depth` | `nodes.encoding.color`, `nodes.encoding.strokeWidth`, `nodes.encoding.opacity`, `labels.nodes` |
| Nodes | `haplotypes` | `nodes.encoding.color`, `nodes.encoding.strokeWidth`, `nodes.encoding.opacity`, `labels.nodes` |
| Nodes | `length` | `nodes.encoding.color`, `nodes.encoding.strokeWidth`, `nodes.encoding.width`, `nodes.encoding.opacity`, `labels.nodes` |
| Nodes | `rank` | `nodes.encoding.color`, `nodes.encoding.strokeWidth`, `nodes.encoding.opacity`, `labels.nodes` |
| Nodes | `position` | `nodes.encoding.color`, `labels.nodes` |
| Nodes | `frequency` | `nodes.encoding.color`, `nodes.encoding.strokeWidth`, `nodes.encoding.opacity`, `labels.nodes` |
| Nodes | `lifted` | `nodes.encoding.opacity` |
| Nodes | `walk` | `nodes.encoding.color`, `labels.nodes` |
| Nodes | `sample` | `nodes.encoding.color`, `labels.nodes` |
| Nodes | `haplotype` | `nodes.encoding.color`, `labels.nodes` |
| Nodes | a column of `data.nodes` | `nodes.encoding.color`, `labels.nodes` |
| Links | `from` | `links.encoding.color` |
| Links | `to` | `links.encoding.color` |
| Links | `depth` | `links.encoding.color`, `links.encoding.strokeWidth`, `links.encoding.opacity`, `deletions.encoding.strokeWidth` |
| Links | `haplotypes` | `links.encoding.color`, `links.encoding.strokeWidth`, `links.encoding.opacity` |
| Links | `skipped` | `links.encoding.color`, `links.encoding.strokeWidth`, `links.encoding.opacity`, `deletions.encoding.strokeWidth` |
| Links | `lifted` | none: a column only |
| Lanes | `walk` | `walks[].encoding.color` |
| Lanes | `lane` | none: a column only |
| Lanes | `pass` | `walks[].encoding.color` |
| Lanes | `slot` | none: a column only |
| Lanes | `progress` | `walks[].encoding.color` |
| Lanes | `position` | `walks[].encoding.color` |
| Sites | `reaching` | `sites.encoding.strokeWidth`, `sites.encoding.lightness` |
| Sites | `haplotypes` | `sites.encoding.strokeWidth` |
| Sites | `count` | none: a column only |
| Sites | `total` | none: a column only |
| Threads | `count` | `threads.encoding.strokeWidth` |
| Genes | `gene` | `genes.encoding.color` |
| Genes | a column of `genes.data` | `genes.encoding.color` |
| Rows and tubes | `walk` | `tubes.encoding.color`, `labels.loops`, `labels.loops.encoding.color`, `facet` |
| Rows and tubes | `sample` | `tubes.encoding.color`, `labels.loops`, `labels.loops.encoding.color`, `facet` |
| Rows and tubes | `haplotype` | `tubes.encoding.color`, `labels.loops`, `labels.loops.encoding.color` |
| Rows and tubes | `count` | `tubes.encoding.color`, `tubes.encoding.strokeWidth` |
| Rows and tubes | a column of `data.samples` | `tubes.encoding.color`, `facet` |
<!-- prettier-ignore-end -->
<!-- end generated: fields -->

Each table `figureData` returns, and its columns:

<!-- generated by scripts/autogen/grammarDoc.ts: tables -->
<!-- prettier-ignore-start -->
Auto-generated from the tables `figureData` returns for a small graph with one walk lifted in [`src/figureData.ts`](https://github.com/GMOD/bandage-core/blob/main/src/figureData.ts). Edit the source, not this block, and run `pnpm autogen`.

| Table | Columns |
| --- | --- |
| `panels` | `panel`, `key`, `range` |
| `keys` | `panel`, `walk`, `name`, `color`, `note`, `scale`, `stops`, `field`, `contig`, `start`, `end`, `ownLengths` |
| `threadKeys` | `panel`, `note` |
| `passes` | `walk`, `pass`, `start`, `end`, `repeatBp`, `againBp`, `reversedBp`, `text`, `color`, `reversed` |
| `passRuns` | `walk`, `pass`, `start`, `end`, `color` |
| `passBars` | `walk`, `bp`, `ownLengths` |
| `pins` | `gene`, `label`, `x`, `y`, `covered`, `bp` |
| `exons` | `panel`, `gene`, `node`, `stretch`, `x`, `y`, `inner`, `color`, `fill` |
| `labels` | `kind`, `item`, `text`, `size`, `x`, `y`, `x1`, `y1`, `x2`, `y2`, `color` |
| `halos` | `bubble`, `stroke`, `x`, `y` |
| `haloTicks` | `bubble`, `x`, `y` |
| `pathKey` | `name`, `path`, `color` |
| `nodes` | `panel`, `node`, `stroke`, `mark`, `x`, `y`, `color`, `alpha`, `lifted`, `width`, `dotted`, `walk`, `lane`, `path`, `pass`, `slot`, `visit`, `progress`, `position`, `start`, `end`, `nx`, `ny`, `offset` |
| `edges` | `panel`, `edge`, `from`, `to`, `curve`, `mark`, `x0`, `y0`, `cx0`, `cy0`, `cx1`, `cy1`, `x1`, `y1`, `color`, `alpha`, `lifted`, `width`, `dotted`, `depth`, `haplotypes`, `skipped`, `deletion`, `arch`, `turn`, `along`, `walk`, `lane`, `path`, `pass`, `slot`, `visit`, `progress`, `position`, `nx`, `ny`, `offset`, `nx1`, `ny1`, `offset1` |
| `arrows` | `panel`, `mark`, `edge`, `walk`, `lane`, `node`, `against`, `x`, `y`, `angle`, `length`, `halfWidth`, `chevronPx`, `color`, `alpha`, `lifted`, `halo` |
| `tips` | `panel`, `node`, `mark`, `x`, `y`, `angle`, `back`, `side`, `width`, `color`, `alpha`, `lifted` |
| `sites` | `site`, `refName`, `start`, `end`, `bp`, `x`, `y`, `count`, `total`, `nodes`, `links`, `laneNodes`, `laneLinks` |
| `nodeInfo` | `node`, `name`, `order`, `length`, `leastLength`, `mostLength`, `depth`, `haplotypes`, `rank`, `position`, `frequency`, `walk`, `sample`, `haplotype`, `lifted`, `backbone`, `referenceVisits` |
| `rowLabels` | `label`, `y` |
<!-- prettier-ignore-end -->
<!-- end generated: tables -->

docs/spec.md's Fields table, generated from `FIELD_KINDS`, says what every field
measures. What it leaves out:

- **Nodes.** `nodeInfo` has one row per node, and the `nodes` table a row per
  point of each drawn stroke. `rank` is NA without SR tags, `position` NA off
  the reference and `haplotypes` NA without walks
- **Links.** Every link field is on every row of the `edges` table
- **`depth` counts passes, `haplotypes` counts haplotypes, and `frequency` is a
  share.**
  - A node's and a link's `depth` is the steps the walks take, a walk that
    passes twice counted twice
  - `haplotypes` counts each haplotype once, however often it passes and however
    many records it is in (`nodeWidths.ts` `nodeHaplotypes`, `linkHaplotypes`)
  - `frequency` is `data.frequencies`, else an `AF` tag, else `haplotypes` over
    all the graph's haplotypes. The computed share is never above 1; a stated
    one stands as stated
  - On a fold to threads `depth` already counts each haplotype once, so it
    agrees with `haplotypes` there
- **`position` is an interval field**, painted along a node from its `start` to
  its `end`. A reference node a position ramp paints in pieces has rows in
  `nodes` per piece, each with its own `start` and `end` and `position` its
  middle
- **Lanes** are the rows of `nodes` and `edges` a lifted walk's lane draws, one
  per pass through a node. An edge row's values are those at the node the link
  leaves
  - `walk`: its name
  - `lane`: its key row
  - `pass`: the trip round repeated nodes, -1 for a visit on no pass
  - `slot`: its place across a band
  - `progress` and `position` at that visit, the values its colour scale reads.
    A lane's `position` is where its walk row places the visit on the reference
  - `start` and `end`: the node's length around `position`, or a ramp piece's
    own
- **Stripes.** Under `paths.show` a `stripe` row's `path` is its path as the key
  names it, and `pathKey` has each such path's `name`, that label as `path` and
  its stripes' `color`
- **Bubbles.** Under `bubbles.show`, `halos` has a row per point of each node
  inside a bubble, one `stroke` per node, which the figure strokes over the
  graph in `meta.halo`'s `color` at its `alpha`, `width` px wide. `haloTicks`
  has the foot of the tick that stands over a bubble under 50 bp, `tickWidth` by
  `tickHeight` px, in place of a halo. A bubble's name is a `labels` row of kind
  `bubble`, and a bubble that is the whole drawing has a name and no halo
- **Sites.** `reaching` and `haplotypes` are read off a folded site's node. The
  `sites` table has a row per site folded as too small to draw, where
  `sites.small.show` is off; its `count` and `total` are the shown haplotypes
  that step a site and all of them
- **Threads, rows and tubes.** A thread's `count`, and a row's or tube's `walk`,
  `sample` (PanSN's sample), `haplotype` (`sample#haplotype`, a string) and
  `data.samples` columns, are columns of no table `figureData` returns
- **Resolved columns.** `color`, `alpha` and `width` stay, for `I()` and for
  hosts that do not map. ggplot2 reserves `colour`, `alpha`, `size`, `x`, `y`
  and `group` as aesthetics; ggbandage's layers set `inherit.aes = FALSE`, so
  the columns are safe

Every drawn row's `mark` names what painted it, a column apart from the
`threads.mark` key, under either of whose values a lifted walk is a `lane` row:

<!-- generated by scripts/autogen/grammarDoc.ts: marks -->
<!-- prettier-ignore-start -->
Auto-generated from the marks in `renderer/types.ts` and `MARK_KINDS` in `descriptions.ts` in [`src/renderer/types.ts`](https://github.com/GMOD/bandage-core/blob/main/src/renderer/types.ts). Edit the source, not this block, and run `pnpm autogen`.

| Mark | Tables | What it painted |
| --- | --- | --- |
| `node` | `nodes` | a node, by the nodes' encoding |
| `link` | `edges`, `arrows` | a link, by the links' encoding |
| `deletion` | `edges` | a link that skips reference sequence, by the `deletions` encoding |
| `run` | `nodes`, `edges` | a node or link in a run through folded sites, at the run's width |
| `placeholder` | `nodes` | a node standing for sequence not loaded |
| `skip` | `nodes` | a skip that runs past the region's edge, raised where the drawing ends, at its link's width |
| `lane` | `nodes`, `edges`, `arrows` | a lifted walk's lane |
| `site` | `nodes` | a folded site's band |
| `tick` | `nodes` | a tick across a band or lane |
| `stripe` | `nodes`, `edges` | a path's stripe, under `paths.show` |
| `tip` | `tips` | a line end's tip |
<!-- prettier-ignore-end -->
<!-- end generated: marks -->

## Rulings

Each holds for every host that draws through core. docs/spec.md has each key's
values; a ruling here says why a key is spelled as it is, or what is drawn.

### The schema

- **`$schema` points an editor at the spec's JSON Schema**, `GRAPH_SPEC_SCHEMA`,
  `https://raw.githubusercontent.com/GMOD/bandage-core/main/docs/graph-spec.schema.json`.
  The reader carries the string and reads nothing from it, whatever it names,
  and `statedSpec` writes none
  - The grammar makes no promise yet about old specs: an old key is an unknown
    key (ADR-001). It will name versions once its keys stop moving
  - No drawing reads `$schema`, so `everyKeyDrawn.test.ts` holds it apart from
    the keys that must draw
- **The JSON Schema is generated from the reader's guards** (`specJsonSchema`,
  `scripts/autogen/specSchema.ts`), with each key's description and default:
  keys, types, enumerated values, number bounds, required keys and a channel's
  field or value
  - It leaves to the reader the syntax of a colour, the order of transform
    steps, a field that is a column of `data.samples` or `data.nodes`, a domain
    that suits its scale type, a walk scheme that suits its field and a list of
    passes named one way

### Data and transform

- **`data` holds the read.** `url` and `format` as Vega-Lite's, and the graph's
  own keys, which docs/spec.md lists under `data`. A part reading its own
  source, as genes and repeats do, holds its own `data`
- **`data.resolution`** keeps ADR-238's meaning alone: which of a walk file's
  tiers the adapter reads, `coarse` or `fine`
- **`data.context` is bp, for every host**: the sequence a cut keeps past the
  region's ends
- **`data.hops`** is the other measure, a whole number of link hops a cut of a
  `tabix` segment index follows past the region, as GGV's `GfaTabixAdapter` cuts
  by segment. Only a host with such a cut reads it, and `bandage-figure`, whose
  cuts keep bp, draws without it for every source it reads and names it
  `host-drawn`
- **`transform`** holds the steps that run on the graph before layout. Each runs
  at most once, in the order `unroll`, `fold`, `merge`, `unstrand`, and the
  reader refuses any other order
- **A graph's transform is not a display's.** jbrowse ADR-257 refuses a
  display's transform of feature records, and ADR-001 rules that the refusal
  does not reach this one, which runs on the graph
- **`unroll`** is a tube map's alone (`src/tubeMap/unroll.ts`). It lines the
  walks up, the reference first, and gives each visit out of the order the
  others keep a node of its own, whose `copyOf` names what it copies, so no walk
  turns back and the fold runs on a graph with no repeat (ADR-011)
- **`fold`** takes a `threshold` in bp, or `auto` from the zoom, and `sites`,
  the sites left open
  - On a graph with walks it is foldedCut's foldThreads over graph-fold, from 50
    bp; on one without, foldVariants
  - `auto` is `FOLD_PX` of the figure's px over `data.region`
  - A tube map's fold of short variants is the same step: core's is foldTubeMap,
    reached through `specTubeMapFold`
- **`merge`** is mergeRuns' chains with the walks stepping each once a pass, a
  chain stopping where a walk starts or ends and where the reference does, so
  every walk keeps its length
- **`unstrand`** reads every walk forward, turning round one that reads most of
  its bp reversed, and joins every link end to start, so two links that differed
  by strand alone are one band
- **A turned walk keeps its start and end** and is marked `readsFromEnd`: its
  first step lies at its contig's end, and every reader that places a walk's
  steps on its contig counts them from there, so its progress, key, walk row,
  pass bars and genes lie where they do unturned
- **`layout` is an object.** ADR-238 refused a display's `layout` bag of
  settings; a graph's layout computes the positions every mark is drawn at, as
  ggraph's `layout =` and Vega's force transform do. A part's `show` feeds it:
  shown deletions are laid out, which moves nodes
- **`auto` means automatic, and the anchored layout is `anchored`.** `auto`
  names what the drawing works out for itself: a fold's `threshold` from the
  zoom, `layout.spread` from the nodes' bp, `data.unabridged` from what fits
  - The layout whose x is reference bp, a row per stable rank, is
    `layout.mode: 'anchored'`, the label its entry in `LAYOUT_MODES` has, and
    the default mode stays `force`
  - `layout.mode: 'auto'` is refused as any value outside the list is, with a
    hint that names `anchored`
  - `layoutModeByValue` gives the anchored layout for a name no mode has, so a
    host's stored `auto` still lays out anchored

### Parts and channels

- **Nodes are a part.** A top-level `encoding` is inherited by every layer in
  Vega-Lite and in ggplot2, so the nodes' channels sit in `nodes.encoding`
- **A part takes a `mark` only where it has two.** `threads.mark` draws a lifted
  walk as a `lane` in place of its nodes or a `line` over them, so it is
  Vega-Lite's word there, and no other part has one: a plain link is always a
  cubic Bézier and a deletion always an arch, and a key with one value that
  changes nothing is refused as any unknown key is. Every part takes `show`,
  `encoding` and, where it reads its own source, `data`, beside the keys
  docs/spec.md lists for it
  - `nodes`, `sites`, `threads` and `tubes` take no `show`, since the layout
    mode and the fold step decide whether they are drawn
- **The types say what the reader reads.** `GraphSpec` in `spec.ts` is written
  by hand, and `typecheck/graphSpec.ts` holds it identical, key by key and
  member by member, to the type the reader's guards narrow to (`ReadGraphSpec`),
  so a value `spec.ts` types and the reader refuses, or the reverse, fails
  `pnpm typecheck` at its key
  - A channel is `FieldOrValue`: it maps a field, draws a value or states
    neither, and a channel stating both is a type error as it is a reader's
    refusal
  - What stays the reader's alone is what a type cannot say of a value or of two
    keys together: a number's bounds, a colour's syntax, the order of transform
    steps, a field that needs `data.samples` or `data.nodes`, and `rainbow`
    beside `position`
- **Every line's width is `strokeWidth`.** Nodes, links, sites, threads and
  tubes are drawn as lines, which ADR-240 widens by `strokeWidth`, and ggplot2
  by `linewidth`. `range` is in px; R divides by `.pt`
- **A channel takes only the keys something draws.**
  - A scale takes one set of keys whatever its type, and a key its type does not
    read is named: `scale.unknown` off an ordinal scale is
    `needs-ordinal-scale`, and a `scale` on a channel that maps no field
    `needs-field`
  - A site's band is drawn by its fields, set when the graph folds:
    `sites.encoding.strokeWidth` takes only its `field`, and `lightness` its
    `field` and a `legend.title` for the pale stretch's key
  - A thread's width takes a `field`, a `value` and a scale's `type`, `log` (the
    default) or `linear` (a share of the haplotypes), `range` and `rangeMin`
  - `rangeMin` is Vega-Lite's: the thin end alone, for a scale whose wide end
    the graph sets, as a thread's top is by how many haplotypes there are. A
    floor beside the scale, `threads.minWidth`, said it a second way and won
    over a stated `value` without a word. Other widths have a fixed range to
    restate, so only a thread's takes it
  - A link has a value for every link field, so a link or deletion scale takes
    no `invalid`
- **`legend.title`** names a channel's one key entry or heads its several,
  `legend.descending` lists them highest first, and `scale.names` names the
  domain's values in order
- **Sites keep their own words.** A site's band is one of two encodings
  (`siteEncoding.ts`): `STEPPED_SITE`, `strokeWidth` by `reaching`, which steps
  down in width, or `PLAIN_SITE`, `strokeWidth` by `haplotypes` and `lightness`
  by `reaching`, one width that pales. So `band` is no key of the grammar, and
  names only tubemap-core's stat
- **A spec folding walks to threads draws its nodes thick.** Where it states a
  fold step and no `nodes.encoding.strokeWidth`, and the graph has walks and no
  depth tags, the resolver widens the default by-walks scale's range to 2 to 7
  px, for every host alike
  - It does so whether or not this cut folds anything, so zooming in past the
    fold keeps the threads' thickness
- **A deletion's width is `deletions.encoding.strokeWidth`**, by `depth` or
  `skipped`, or a value. It is the width of the skip's dots. Unset, they are as
  wide as the link, and at least `SKIP_DOT_PX` where every link is one width
- **Every link is `LINK_PX` wide by default**, half a node of one haplotype
  (`MIN_WALKS_PX`), so thickness is a node's alone: a skip as thick as its walks
  read as thin sequence off the reference. A `links.encoding.strokeWidth`
  stating a field, or a scale alone, is drawn by it
- **`strip`** is the reference strip over a drawing in a linear view; `axis` is
  the scale bar
- **`hover`** stays GGV's word: jbrowse has none, and ADR-238 refused
  `condition`

### Scales and colour

- **`resolve`** is Vega-Lite's
  - `strokeWidth` is `shared` across nodes and links by default, so links by
    walks are drawn on the nodes' scale
  - `color` is `independent` by default, so each lifted walk takes a family of
    its own
  - `color: 'shared'` puts every lifted lane on one scale, as ggplot2 takes one
    colour scale a plot. The scale is the colour the first lifted walk off the
    reference states, else the one the reference states. Where neither states a
    field it is `walk` where several are lifted and `progress` where one is,
    over one domain and one scheme, a hue per walk on an ordinal scale by walk.
    The key's stops are that scale's
- **Scale types** add `sqrt`, whose default domain centres on the
  length-weighted mean depth, as by-depth widths do
- **A width scale maps zero to a hairline** beneath its range, as unwalked nodes
  draw at 0.5 px, on a `log` scale too. It reads its range thin to wide, so a
  range stated wide to thin is the scale reversed
- **A `log` scale's domain lies above zero.** The resolver measures its bottom
  as the field's least value above zero. A colour or opacity of 0 or less draws
  at the bottom of the range, and a width at the hairline
- **A stated `range` wins over `scheme`** on every colour scale type, and the
  scheme colours only where no range is stated
  - A ramp runs through the range's colours
  - An ordinal scale deals them
  - A threshold scale paints its bins with them
  - An `identity` scale paints each value as the colour it names, taking neither
- **Core's schemes** keep core's names: jbrowse's ColorBrewer `blues` and `reds`
  draw other colours
  - `rainbow`: the reference ramp, hue 0 to 300
  - `wheel`: the full hue circle by load order, Bandage's rainbow
  - `random`: a hash of the value, stable across cuts, where jbrowse's ordinal
    deals by arrival
  - `rank`: rank 0 blue, then a gradient
  - `depth` and `length`: two gradients
  - the walk families `grey`, `blue` (cyan to navy), `red` (yellow to red),
    `purple`, `green` and `orange`, mixed in oklab
- **A scheme may be Vega-Lite's object**, `{ name, extent: [a, b] }`, for the
  part of a family a walk takes
- **`invalid`** paints what a field has no value for, as ADR-240 rules:
  off-reference nodes charcoal under `position`, unranked grey under `rank`, a
  node without a frequency at full width. `unknown` is a value outside the
  domain
- **A channel stating neither `field` nor `value` keeps its default's field**,
  with the scale keys it states laid over the default's, on every channel
  (`defaults.ts` `merged`)
  - `nodes.encoding.strokeWidth: { scale: { range: [1, 10] } }` is by `depth` on
    the default linear scale over 1 to 10 px, and a thread's
    `{ scale: { type: 'linear' } }` is by `count`
  - A stated `field` whose scale names no type is linear, or ordinal over names,
    on every channel: a thread's `{ field: 'count' }` is a share of the
    haplotypes, where `{}` is the default's log
  - A channel that states a field or a value is stated whole and takes none of
    the default's scale
  - A node colour's default is the graph's:
    `{ scale: { domainMin, domainMax } }` is the position ramp over that domain
    on an anchored graph, one colour on a graph with no anchor
  - Where a channel maps no field, a link's colour and opacity, a deletion's
    width, a tube's colour, that unanchored node colour, or any channel stating
    a `value`, a `scale` it states is named `needs-field` (`inapplicable.ts`
    `scaleWithNothingToMap`, and `scaleBesideValue` for a value)
- **`null` turns off a channel that can be off**: `nodes.encoding.opacity`,
  which then fades nothing, a lift included, and `sites.encoding.lightness`,
  whose band is then one ink throughout
  - The reader takes `null` on those two and no other, since a line has a width
    and a node a colour, and a channel with no default is off unset
  - An empty channel, `{}`, is the default
  - Not every host can state it: a JBrowse track's config reads `null` as a
    reset to its default, so there a channel is turned off from a view's spec
    alone
- **`lightness`** is a graph channel: a colour mixed toward the paper, opaque,
  as a site pales past its shortest haplotypes
  - Each site channel takes its own default (`siteEncoding.ts`
    `siteEncodingOf`): the width is by `haplotypes` unset, and the lightness by
    `reaching` unless stated `null`, whatever the width states, so stating the
    default width leaves the drawing as it was
  - A band by `reaching` steps down in width and pales nothing, so a lightness
    stated beside it is named `needs-plain-band`
- **`opacity`** is a share of full ink, from 0 to 1, with one meaning for nodes
  and links: a `value` fades every node or link to it, and a field fades each by
  its value, from the bottom of `scale.range` at the field's least to its top

### Lifted walks

- **`lifted` is drawn only as `nodes.encoding.opacity`.** By `lifted`, opacity
  is the fade of what no lifted walk takes,
  `{ field: 'lifted', scale: { range: [fade, 1] } }`, and only by `lifted` does
  a lift fade anything
  - Under a lift the lifted nodes and links draw as their walks' lanes and the
    rest fade, so a colour or width by `lifted` would draw nothing, and is
    refused
  - The nodes' opacity by `lifted` fades the links no lifted walk takes with the
    nodes, so no link channel takes `lifted` either, an opacity included
  - `lifted` stays a column of the node and edge tables (`NODE_FIELDS`,
    `LINK_FIELDS`). The fields a channel takes are tables of their own,
    `NODE_COLOR_FIELDS`, `NODE_WIDTH_FIELDS`, `NODE_NUMBER_FIELDS` for the
    opacity, `LINK_COLOR_FIELDS` and `LINK_NUMBER_FIELDS`, and only the
    opacity's holds it
- **One rule names a walk** under every key that takes one (pathAnchoring
  `walkNamed`): in full, by one of its pieces, or by a prefix of one walk's
  PanSN name at a `#`, as `HG00097#1` for `HG00097#1#CM094067.1`, which the
  resolver expands to that walk's name
  - `walks[].name`, `layout.along`, `data.reference`, `facet.sort`, `rows.kept`
    and `data.haplotypes` read one name alike
- **Some keys take a wider name too**, deliberately:
  - `data.reference` and `layout.along` a bare sample, for its first walk, as a
    host hands an assembly's name
  - `rows.kept` and `data.haplotypes` a sample, for every haplotype of it, since
    a row is a haplotype's
  - `facet.sort` under `sample` a sample, since the panels are samples there
- **`walks[].passes[]`** names passes by span, `{ start, end, name }`, the trips
  of a walk whose repeat copies are nodes of their own, or by number,
  `{ pass, name }`, the trips core finds, numbered from 0 as the lane rows'
  `pass` column counts them; a list is one or the other
- **Walk families are assigned across the list**, so the resolver fills each
  `walks[]` entry's colour from the others, as one walk alone shades along
  itself and walks together take a family each
- **A walk's colour** is by `walk`, `pass`, `progress` or `position`
  - `lane` and `slot` stay columns of the lane rows, but a lane's colour by
    either would draw as by `walk`, so the channel refuses them
  - Its scheme is a walk family, or `rainbow` beside `position` alone, and the
    reader refuses any other, which a lane would draw as its family
- **`GraphSpec` types a walk's scheme so**; `ResolvedGraphSpec` is the
  resolver's spec, whose walks under `resolve.scale.color: 'shared'` take
  `wheel` by `walk`, `blue` by `progress` and `rainbow` by `position`

### Fallbacks

- **The reader refuses what is malformed**: a key the grammar does not have, a
  value outside its list, a wrong type, and what no graph could draw, as a field
  beside a value or `labels.nodes.field` by `lifted`
  - It runs its checks between keys on whatever parts did read (read
    `readableParts`), so one problem hides no other
- **A stated key is never silent, as far as `neverSilent.test.ts` reaches.** It
  states every key the reader accepts, but the host-drawn and `$schema`, off its
  default, and holds each to one of three: the figure or its tables differ from
  the same spec without it, a fallback names it or a key over or under it, or it
  stands in the test's table of keys quiet on purpose
  - A part or channel of another mode's is named once, and what lies under it
    not again
  - Each key is tried under every layout mode a figure draws, and each key of a
    channel's scale beside each scale type
  - The converse holds too: a key a fallback calls `inapplicable`, with nothing
    drawn in its place, leaves the drawing as it was
  - It draws one graph, so the rule holds for what that graph has: a key another
    graph leaves nothing to act on may be quiet there. A tube map and walk rows,
    which a host draws, are held by the tests beside `inapplicable.ts`
- **Keys quiet on purpose** are the test's `QUIET_ON_PURPOSE`, which lists each
  with its reason. They are of three kinds:
  - Stated at its default, as `scale.clamp: true`, an opacity `value` of 1 or a
    flag stated `false` that is off unset
  - Read before core or by a host: the host-drawn keys, `$schema`,
    `data.haplotypes` without `rows.show`, which a cut keeps, and a
    `data.reference` no walk has on a graph its tags anchor, which may be a
    host's assembly name
  - Nothing in the graph drawn for it to act on, as `scale.invalid` where every
    mark has a value, `nodes.encoding.opacity` with no walk lifted or
    `rows.sort` where the rows stand so already
- **Past the reader a drawing is refused only where there is none to make**,
  since a host that switches layout mode or loads another graph must not have
  its stored spec turn into an error. `resolveGraphSpec` returns
  `{ spec, fallbacks }` and refuses nothing, and `figureScene` adds what only
  the figure knows. Two refusals remain, each kept because no other drawing
  would be the one asked for:
  - `laidOutGraph` throws for `tubemap`, `tubemapref` and `walkrows`, which a
    figure does not draw
  - `bandage-figure` stops with no `data.url`, no `data.region` for a cut, a
    region past `data.limits.bp` and a `tabix` index (`cliRefusals`)
- **A fallback is one record on one channel**,
  `{ path, code, level, stated, drew, reason }` (`grammar/fallbacks.ts`)
  - docs/spec.md's [Fallbacks](../docs/spec.md#fallbacks) says what each member
    holds and lists every code, generated from `FALLBACK_CODES` and
    `FALLBACK_KINDS`
  - A walk name no walk has is a `walk-unmatched` fallback, with no list of
    names beside it
  - `bandage-figure` prints every fallback but a `default` as a warning
- **`level`** is one of three:
  - `inapplicable`, a well-formed key this drawing has no use for: another
    layout mode's, or one whose own part is off or missing
    (`grammar/inapplicable.ts`), or one the entry point drawing it has no use
    for, `bandage-figure`'s `host-drawn` and `source-inapplicable`
    (`cli/graphData.ts` `cliFallbacks`). The drawing is made without it. A key
    stated `false` asks for nothing, so it is never one
  - `unhonoured`, a well-formed key this graph cannot draw as stated: a name
    that matches nothing (`grammar/unmatched.ts`), a reference its `SN` tags
    overrule, a fold that folds nothing, a field with no data
  - `default`, what the graph decided for a key the spec leaves unset, whatever
    the code
- **Where a reference falls back.** A `data.reference` or `layout.along` the
  graph is not drawn along is named with the walk it is: one no walk has, or any
  other on a graph its `SN` tags place, but for a reference no walk has there,
  which may be an assembly's name
- **Where a fold falls back.** A fold step that folds nothing records why on the
  graph as `foldRefusal`, and the resolver names it at the step's `transform[i]`
  - The refusal is foldedCut's, or the step's own where its threshold is 0 or a
    number under `THREAD_FOLD_MIN_BP`
  - `auto` under it draws the walks whole, with no word from the resolver, as a
    host zoomed in past its fold does. The step records why on the graph as
    `autoFoldShortfall`, and a figure with no host, which has no zoom, names it
    `fold-nothing` (`figureScene`), unless it draws a pane at its `view`

### Tube maps

- **A tube map draws the resolved spec**: core's `tubeMapLayout` and
  `tubeMapReferenceLayout` take it, and draw `tubes.stat`, `tubes.sort`,
  `tubes.encoding`, `tubes.arrows.show` and `nodes.encoding.width`
- **`tubes.stat`** is ggplot2's `stat`
  - `identity` draws each walk, and a folded graph is drawn `identity`
  - `route` draws one tube per route, a route's walks split by the tubes' colour
    field. `sort: 'route'` orders tubes by route without merging them
  - tubemap-core's `band`, a band per edge with its count and share stat
    variables (`after_stat`), is its own: core draws no band, and its reader
    refuses the value
- **`tubes.encoding.color`** is a value, or `walk`, `sample`, `haplotype`, a
  `data.samples` column the host hands over, or `count`, the walks a tube stands
  for, over its scale
- **The two widths of a tube map are tubemap-core's**, key for key, since its
  layout draws them: core hands `tubes.encoding.strokeWidth` and
  `nodes.encoding.width` over as stated (`tubeMapLayout.ts` `widthsOf`)
  - A linear scale runs through zero, `domain: [0, 1], range: [0, 5]` for 5 px a
    walk. It is no `range` of ends as another width's is, since a bundle of
    three draws 15 px, past any one walk's: a range of `[1, 5]` said otherwise,
    and its 1 went unread
  - A tube is by `count` on a `linear` scale unset, where tubemap-core's own
    default is `log`: the default is each host's, and what a spec states draws
    alike in both
  - A tube map's node is a box, so its length along the map is ggplot2's `width`
    aesthetic (`geom_tile`), over the node's `length`: `log`, the default,
    `linear`, 100 bp a character unset, or `identity`, a base a character
- **`tubes.arrows.show`** is on by default: arrowheads along each stretch a walk
  runs right to left through a box, so an inversion does not read as a detour
- **A tube map's boxes take one colour unless the spec colours them**: its tubes
  carry the walks' colours, so an anchored graph's position ramp is not the
  unset colour there as it is for nodes and walk rows
- **A tube map's fold under `auto` folds by its width**, as it has no zoom to
  set one: none where the spec's `width` gives each node 16 px, else the
  smallest of 3, 10, 50 and 1000 bp that does (`autoTubeMapFold`)
- **A tube map has no key in core**, so a tube channel takes no `legend` nor
  `scale.names`
- **What a host draws over core's tube map is not core's to name.** A tube map
  has no figure in core: a host draws its lifted walks and its facet panels over
  `tubeMapLayout`, so `walks` and `facet` under `tubemap` and `tubemapref` are
  the host's keys there, and the resolver names neither

### Rows, facets and genes

- **`rows`** follows ADR-257
  - `kept` lists samples or `sample#haplotype`s in the order the rows take, and
    `lifted` among them stands in its place for the lifted walks' haplotypes
  - `sort` takes `shared`
  - `show` draws walk rows as a panel under a node layout. Under the `walkrows`
    and `samplerows` modes the rows are the drawing
  - `ribbons` and `blocks` are the rows' own parts
- **A figure draws the strip `rows.show` asks for** under a layout that draws
  nodes: `figureSvg` reads the rows off the graph, kept and ordered as
  `rows.kept` and `rows.sort` say (walkStrip `specWalkStrip`)
  - A host hands the rows its pane shows as `walkStrip`, and a figure drawn at a
    host's `view` draws only the strip the host hands, since it draws that pane
- **`facet`** splits by `walk` or `sample` under a node layout, once two or more
  walks are lifted: each panel is one walk lifted over the one layout
  - Under a row layout it sections walk rows by a sample table column, which a
    host draws
  - Core's figure, where it draws nodes, draws one drawing for a column and
    names it `needs-walk-rows`
  - `haplotype` is no facet
- **`facet.columns`** is the graph's, as `facet_wrap(ncol =)`. By `sample` the
  panels are a row per sample and a column per haplotype, whatever it states
- **Genes a figure draws** are those `genes.data.names` lists, or all where the
  key is unset, and none under an empty list or `genes.show: false`, in
  figureSvg and figureData alike (figureScene's shownGenes)
  - The list narrows the graph's pins and exon outlines and the gene boxes on
    the reference walk row together
- **`genes.encoding.color`** colours a gene's stretch of node, never the node: a
  node carries several genes and a gene several nodes, so no node field could
  say it
  - It fixes a gene's colour or leaves the gene gold. Which genes are loaded
    depends on the host and the window, so no domain is measured on them, as a
    node colour's is on the graph
  - It fills only where the spec says a fill hides nothing (`fills` in
    `genes/geneColor.ts`), so a pan or a zoom never turns a fill into an outline
  - A host that reads several values for one gene, as its transcripts' own,
    hands it a `null`, and the gene stays gold
- **`genes.data.contigs`** names the gene source's sequence for each of the
  graph's contigs, `{ chr6: 'NC_000006.12' }`, whether the source is a file
  under `url` or a hub's assembly under `hubs` and `assembly`.
  `genes.data.format` is `{ type }`, as `data.format` is

### The key

- **A figure's key** follows `legend`
  - `show: false` draws none, the walk strip's included
  - `placement: 'column'` lines it above the drawing and `'overlay'` lays it
    over the drawing's top left on a pale backing
  - `compact` and `counts` are the graph key's
- **The key keys every channel drawn**, each read off the scale graphPaint
  compiled for the drawing. The first three are keyed where no walk is lifted:
  - nodes by a colour field other than position as a bar under `Color`
    (`node-color`), or a few hashed hues as bands where the scheme is `random`
  - links by a colour field as a bar under `Color` (`link-color`)
  - node and link opacity by a field as a bar of their ink under `Opacity`
    (`opacity`)
  - a deletion's width by a field at the widest and narrowest skip drawn, under
    link thickness
- **A classed colour scale is keyed by class.** A node or link colour on a
  `threshold` or `ordinal` scale keys a chip for each class the drawing holds,
  up to eight, under the channel's name or its `legend.title` as heading. A
  scale of more classes keeps the bar
  - A threshold class is keyed by its bounds: `under 2`, `2 to under 5`,
    `5 or more`
  - An ordinal class is keyed by its value
  - Either is keyed by `scale.names` where stated
  - `other` keys the values an ordinal domain leaves to `unknown`
  - `no <field>`, in the `invalid` colour, keys a mark with no value, or what
    `legend.invalid` calls it, as on the mark display

### Host-drawn keys

- **`HOST_DRAWN` in `spec.ts` lists them**, each by its whole path, so a key no
  host reads cannot hide under a part one does. docs/spec.md marks each
  **Host**, and docs/cli.md's tables say which `bandage-figure` reads and which
  it draws without
- **A host's pane draws** `hover`, `extent`, `heightMode`, `growMaxHeight`,
  `strip.show`, `labels.repeats.show` (GGV's names over repeats, off unless
  stated as GGV's are), `repeats.data.track` and `repeats.key`: a figure has no
  pointer, no scroll, no pane to fit and no linear view
- **A host's adapter or the CLI reads** the keys of `data` and `genes.data` that
  say where a source is and how much of it to read, before core is handed a
  graph
- **A host-drawn key is never a refusal where no host draws it**, so
  `bandage-figure` draws a spec a pane wrote (`cliFallbacks`, `HOST_ONLY`)
  - It draws without every host-drawn key it neither reads nor draws, the pane's
    keys, `genes.data`'s `hubs`, `assembly` and `track`, `data.hops`,
    `data.resolution` and `data.samples` among them, and names each as a
    `host-drawn` fallback
  - A `data` key that picks what another kind of source reads, as `data.context`
    beside a GFA file read whole, is drawn without as `source-inapplicable`
  - It stops only where no figure can be made as asked, the `cliRefusals` listed
    under [Fallbacks](#fallbacks)
- **Every other key core draws.** `everyKeyDrawn.test.ts` holds each to change
  what core's figure, its tables or its tube map draw for some value: no value
  the reader accepts draws as another or as nothing
  - Every value of a key's table draws apart from each other value it is read
    beside and from the key left unset, unless it is the default
    (`GRAPH_DEFAULTS`)
  - A field the reader refuses with a reason, as `lifted` outside opacity, is in
    no channel's table
  - `walkrows` is drawn as core's row layout
- **`frame: 'view'`** is a value core draws, at the view transform a host passes
  beside the spec. Without one a figure fits the cut and names it `needs-view`

## Where the code is

Core holds its own scale module, with no dependencies: jbrowse's sits in
`@jbrowse/core`, which brings MUI and rxjs that the CLI and the R bundle can't
take. Its vocabulary is jbrowse's and react-msaview's `scales.ts`, and GGV tests
that core's scale spec is assignable to jbrowse's `ColorScaleSlots` and that
shared schemes stop on the same colours.

Under `src/grammar/`:

- `spec.ts`: `GraphSpec`, `HOST_DRAWN`, and the runtime tables of fields, scale
  types and schemes that GGV builds its config schemas from
- `read.ts`: `readGraphSpec(unknown)`, a spec or a list of `{ path, message }`,
  refusing every key it does not have; `graphSpecOf`, the same, throwing;
  `specPaths`, every key the reader accepts, which the generated docs read; and
  `specJsonSchema`, the same guards as a JSON Schema
- `defaults.ts`: `GRAPH_DEFAULTS`, and the stated-only writer, `statedSpec`
- `channels.ts`: the px a width channel draws at, `NODE_PX`, `LINK_PX` and the
  by-depth and by-frequency ranges
- `scale.ts`: `compileColorScale`, `compileWidthScale` and `compileUnitScale`
  over type, domain and its ends and mid, range, scheme, reverse, unknown,
  invalid and clamp, each compiled once per build to `(value) => abgr`, px or a
  share of full ink
- `scaledChannels.ts`: `scaledChannels`, a row per channel that maps a field
  through a scale, with the scale's type. The reader's checks on a domain and
  range and the fallbacks for a scale key nothing reads both walk it, so a new
  channel needs a row
- `fields.ts`: one accessor per field and row type, which `figureData`'s columns
  read too
- `resolve.ts`: `resolveGraphSpec(spec, graph)`, the spec with each auto domain
  filled and walk families assigned, and each fallback named
- `fallbacks.ts`: the fallback record, its levels and `FALLBACK_CODES`
- `inapplicable.ts`: the keys a drawing has no use for, by layout mode and by
  the parts that are off
- `unmatched.ts`: the names that match nothing in a graph
- `descriptions.ts`: one line on each key the reader accepts and on each
  fallback code, from which `pnpm autogen` writes docs/spec.md's tables beside
  the reader's own shapes
- `presets.ts`: the menu entries, each a label and a channel, and the reverse
  lookup the dropdowns check against

## Other repos

### tubemap-core

tubemap-core 6.0 takes the same words in its `TubeMapSpec`.

- `tubeMapLayout` hands it the unstrand step, the merge step where no walk was
  unrolled, the box width's scale type and the tube width by `count`, the walks
  a track stands for, which a bundled track states as its `count`. A placeholder
  states `merge: false`, so the merge step leaves it a box of its own
- It also takes `walks` and `facet: { field: 'walk' }`. Its `liftedWalkNames`
  resolves `walks[].name` as core does, names compared after `pathOrigin`
  (`walkOrigin` there), against the haplotypes the host shows, so a hidden walk
  lifts nothing
- A walk facet gives each lifted walk a panel of every haplotype, with that walk
  lifted over the rest, and the reads a last panel of their own, once two or
  more walks are lifted; fewer leave one panel, as core's figure facets only
  when more than one walk is lifted
- Both order the walks' panels as `walks` names them, so a spec that wants its
  reference first lists it first

### pantubemap

pantubemap's keys below are its own, and core's reader takes neither.

- Its x is the reference position, shared by every layer, so its marked
  positions are the one top-level channel,
  `encoding.x.rules: [{ value, label }]`, as jbrowse spells a value axis's rules
  under `encoding.y`
- A loaded file's palettes are its own `encoding.color`, keyed by `strand` on
  reads and by `reference` on paths, a boolean saying whether a path is the
  reference

### ggbandage

- The layout object carries the resolved spec, which `autoplot()` reads
- `autoplot()` maps each channel with `aes()` and a `scale_*_bandage_*()` per
  core scheme, built from the bundle so R and JS agree. Where `resolve` keeps
  colours independent, the walk lanes' colours come through `I()`
- The fade of unlifted ink is applied in the geom's `draw_panel`, after scales
- `bandage_spec(p)` writes a plot back as a spec for panbandage and JBrowse,
  refusing a mapping that is an expression rather than a field
- R arguments stay R's (`layout =`, `facet =`, `ncol =`) and build the spec; a
  spec's lists are forced with `as.list()`
- The bundle calls core's reader and resolver, so R reads `data` and walk names
  as every other host does
