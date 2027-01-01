---
status: Accepted
summary:
  "A genome graph's drawing is one spec in the displays' grammar, shared by the
  graph plugin, panbandage, bandage-figure and ggbandage: parts with `encoding`,
  `strokeWidth` for every line, `data` for the read, `transform` and `stat` for
  steps and summaries, and `layout` as an object. Departs from jbrowse ADR-238
  on `layout`"
---

# ADR-001: A genome graph speaks the display grammar

## Status

Accepted (2026-12-02), first recorded in jbrowse-components as its ADR-299 and
moved here on 2026-12-03, since it decides for bandage-core and the hosts that
draw through it, none of which jbrowse-components ships. Colin asked for the
most expressive spelling, with breaking changes allowed and no part dropped for
effort, and for a camelCase key to be read as structure that belongs nested. The
field columns, the rulings and core's modules are in
[graph-grammar.md](../graph-grammar.md).

Amended 2026-12-09 so each statement is true of the grammar as built. An
amendment stands where the text it changes stood, says what that text said and
names the ruling in graph-grammar.md that superseded it.

## Context

Four hosts draw the same genome graphs through bandage-core: the graph plugin
(jbrowse-plugin-graphgenomeviewer), panbandage, the `bandage-figure` CLI and
ggbandage in R. Each spelled the drawing its own way. Core took flat enums
(`colorScheme`, `nodeWidth`, `edgeWidth`, `contigThickness`, `liftFade`); the
plugin wrote a grammar in frozen slots (`encoding.color`, `size`, `layers`) and
translated back to core's enums; panbandage kept eighteen flat settings and a
query parameter for each; ggbandage passed core's flat fields through `...` and
drew resolved colours with `aes(fill = I(colour))`. A plugin config, a
panbandage link and an R call could not state the same drawing.

## Decision

One spec, `GraphSpec`, in the vocabulary of jbrowse ADR-238, 240, 241 and 257.
Core reads it, refusing an unknown key, and resolves it against the graph.
Resolving refuses nothing the reader took and drops no stated key without a
word: a key the drawing has no use for, or the graph cannot draw as stated, is
named as a fallback (amended 2026-12-09; graph-grammar.md, A stated key is never
silent).

- **Parts.** `nodes`, `links`, `deletions`, `bubbles`, `paths`, `ends`, `strip`,
  `axis`, `genes`, `repeats`, `sites`, `threads`, `tubes`, `walks`, `rows`,
  `labels`, `legend` and `facet` are keys of their own, each with `show`,
  `encoding` and `data` where it has them, beside what is its own alone, as
  `tubes.stat` or `rows.kept` (amended 2026-12-09, which said only `show`,
  `encoding` and `data`; graph-grammar.md, Parts have no `mark`). Nodes are a
  part, not the top level: a top-level `encoding` is inherited by every layer in
  Vega-Lite and in ggplot2
- **Every line's width is `strokeWidth`.** Nodes as Bandage draws them, links,
  sites, threads and tubes are lines (jbrowse ADR-240). A tube map's node is a
  box whose length along the map is its sequence's, so its extent is `width`, as
  ggplot2's `geom_tile` takes it, and `strokeWidth` would be its outline.
  `range` is in px
- **`resolve`** is Vega-Lite's. `strokeWidth` is `shared` across nodes and links
  by default, as core draws them on one scale; `color` is `independent`, so each
  lifted walk's lanes take a colour family of their own, and `shared` puts every
  lifted walk on one scale (amended 2026-12-09, which said node colours and walk
  lanes each keep their own: the key resolves the lifted walks among themselves,
  and node colours are no part of it; graph-grammar.md, `resolve`)
- **`layout` is an object**,
  `{ mode, engine, quality, spread, spacing, separation, along, linear }`. This
  amends jbrowse ADR-238's refusal of a `layout` bag: a display's bag held
  settings, where a graph's layout computes the positions every mark is drawn
  at, as ggraph's `layout =` and Vega's force transform do. A part's `show`
  feeds it: shown deletions are laid out
- **`data` holds the read**: Vega-Lite's `url` and `format`, and the graph's
  `index`, `region`, `reference`, `haplotypes`, `unabridged`, `context`, `hops`,
  `snarls`, `links` (`walked` or `between`), `resolution`, `frequencies`,
  `samples`, `nodes` and `limits` (amended 2026-12-09: `unabridged` was
  `expand`, and `index`, `hops` and `nodes` were added; docs/spec.md lists every
  key, and graph-grammar.md rules on `data.hops`). Genes and repeats read their
  own source, so each holds its own `data`
- **`data.resolution`** keeps jbrowse ADR-238's meaning, how finely the data is
  read: the walk-file adapter's `coarse` and `fine` tiers
- **`transform` is the graph's steps before layout**, as Vega-Lite's runs before
  encoding:
  `[{ type: 'fold', threshold, sites }, { type: 'merge' }, { type: 'unstrand' }]`.
  It runs on the graph, not on feature records, so jbrowse ADR-257's refusal of
  a row transform does not reach it. A fold to threads is
  `{ type: 'fold', threshold: 'auto' }`, its threshold set by the zoom; the
  graph as Bandage draws it has no fold. A tube map's fold of short variants is
  the same step, with a threshold in bp, since a tube map has no zoom. Each step
  runs at most once, in the order `fold`, `merge`, `unstrand` (amended
  2026-12-09, which gave no order; graph-grammar.md, `transform`).
  `sites: 'open'`, or a list of sites by where they leave and rejoin the
  reference, opens collapsed sites, an option of the fold. `unstrand` drops
  strand from walks and links alike: a walk that runs mostly backwards is turned
  round, and links that differ only by strand merge, so a walk's lane keeps its
  links across an inversion
- **`stat`** is ggplot2's word for what a part computes from many haplotypes:
  `identity` by default, and `route` for a tube per whole route the haplotypes
  take, with `tubes.sort: 'route'` to order tubes by route without merging them.
  `band`, a band per edge as wide as the walks or reads that cross it, whose
  share is a stat variable as ggplot2's `after_stat()`, is tubemap-core's stat
  alone: core draws no band and its reader refuses the value (amended
  2026-12-09, which listed `band` as a stat of this grammar; graph-grammar.md,
  `tubes.stat`). A folded graph is drawn `identity`
- **Fields are columns.** A channel's `field` names a column of the tables core
  hands ggbandage, so an R user maps the same word with `aes()`. Nodes: `node`,
  `order`, `depth`, `length`, `rank`, `position`, `frequency`, `lifted`. Links:
  `from`, `to`, `depth`, `skipped`, `lifted`. Lanes: `walk`, `lane`, `pass`,
  `slot`, `progress`, `position`. A channel takes the fields of its own table,
  and `lifted` is a field of the nodes' opacity alone (amended 2026-12-09, which
  drew no line between a column and a channel's field; graph-grammar.md,
  `lifted` is drawn only as `nodes.encoding.opacity`). Nodes and links also
  carry `haplotypes`, the haplotypes whose walks pass, each once, and
  `frequency` is that count over all the graph's haplotypes (amended 2026-12-09,
  when `frequency` was `depth` over them; graph-grammar.md, `depth` counts
  passes)
- **Scale types** add `sqrt`, whose default domain centres on the
  length-weighted mean depth. A width scale draws zero as a hairline beneath its
  range
- **Core's schemes** are `rainbow` (the reference ramp, red to magenta), `wheel`
  (Bandage's whole hue circle, which its by-order colouring took), `random` (a
  hash of the value, stable across cuts, where an ordinal scale deals by
  arrival), `rank`, `depth` and `length`, each its own gradient, and the walk
  families `grey`, `blue`, `red`, `purple`, `green` and `orange`. Each family
  runs between two hues mixed in oklab, so the names stay core's beside
  ColorBrewer's one-hue `blues` and `reds`. A scheme may take Vega-Lite's
  `{ name, extent }`, as walks lifted together split a family's ramp
- **`invalid`** paints what a field has no value for, as jbrowse ADR-240 rules:
  an off-reference node under `position`, an unranked one under `rank`.
  `unknown` is a value outside the domain
- **`position` is an interval field**, painted along a node from its start to
  its end
- **`lightness`** is a graph channel: a colour mixed toward the paper and kept
  opaque, as a collapsed site pales past its shortest haplotypes. `opacity` is a
  share of full ink for nodes and links, by a value or a field, and by `lifted`
  it is the fade of what no lifted walk takes; `null` turns it off, and a site's
  `lightness` (amended 2026-12-09, which gave `opacity` the lift's fade alone;
  graph-grammar.md, `opacity`, and `null` turns off a channel that can be off)
- **Walk colours are assigned across the list**: the resolver fills each
  `walks[]` entry's colour from the others, as one walk alone shades along
  itself and walks lifted together take a family each
- **`legend`** adds `placement: 'column'` beside jbrowse ADR-272's positions,
  and the graph key's `compact` and `counts`
- **`hover`** stays the plugin's word for what the pointer lights. There is no
  display word for it, and jbrowse ADR-238 refused `condition`
- **`rows`** (removed 2027-01-01, ADR-015) follows jbrowse ADR-257: `kept` takes
  `lifted` beside row names, `sort` takes `shared`, and `show` draws walk rows
  as a panel under a node layout. `ribbons` and `blocks` are the rows' own parts
- **`facet`** splits a node layout by `walk` or `sample`, each panel laid out on
  its own, and sections walk rows by a sample table column. `columns` is the
  graph's, as `facet_wrap(ncol =)`
- **View state stays outside the spec**: the pan, zoom, selected node and picked
  walk travel beside it in a link, as a session holds view state beside a
  display's config. Each host keeps its own: core's figure takes a transform
  (`scaleX`, `scaleY`, `translateX`, `translateY`), and panbandage's link the
  layout point at the pane's centre and the zoom, which hold across window sizes
- **Old spellings**: no host lifts or translates them. An old key is an unknown
  key, refused in a spec, a link, a figure spec, a config or a session like any
  other, and a reader's saved preferences start over. With no users yet, a
  fallback would only carry spellings nothing else speaks. Amended 2026-12-09: a
  spec may name its JSON Schema as `$schema`, which an editor checks it against
  as it is written; the reader carries the key and reads nothing from it, so it
  changes nothing here. A refusal may say what a renamed word is now, as
  `layout.mode: 'auto'` is told the anchored layout is `anchored`: the spec is
  refused all the same, so the hint lifts nothing (graph-grammar.md, `auto`
  means automatic)

## Rejected

| Proposal                                                           | Why not                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nodes' channels at the top level                                   | Every layer inherits a top-level encoding, in Vega-Lite and ggplot2 alike                                                                                                                                                                                                                                                                                                                                                                           |
| `size` for a node's width, `size.links` for a link's               | `size` is a point's diameter (jbrowse ADR-240); both are lines                                                                                                                                                                                                                                                                                                                                                                                      |
| `value` as the top of a width scale                                | A written field paints and `value` is a constant (jbrowse ADR-241); the top is `scale.range`                                                                                                                                                                                                                                                                                                                                                        |
| A `layers` map of on/off switches                                  | It mixed overlays, labels, a level-of-detail filter, panels and marks; tubemap-core's `layers` are layers                                                                                                                                                                                                                                                                                                                                           |
| `encoding.site`                                                    | A part-qualified channel (jbrowse ADR-238); sites are a part                                                                                                                                                                                                                                                                                                                                                                                        |
| `stat: 'coarsen'` for bands, `coarsenTubeMap` for the fold         | One word named a stat in tubemap-core and a fold in bandage-core; the stat is `band` and the fold is `fold`                                                                                                                                                                                                                                                                                                                                         |
| `drawing: 'threads'`, `tubes.fold`, `sites: 'collapsed' \| 'open'` | Three spellings of one fold and its options; a step of `transform` states them once                                                                                                                                                                                                                                                                                                                                                                 |
| `data.resolution` for the fold to threads                          | The fold runs on the graph read, not on how finely it is read                                                                                                                                                                                                                                                                                                                                                                                       |
| `encoding.width` for a line's width                                | Lines widen by `strokeWidth` (jbrowse ADR-240)                                                                                                                                                                                                                                                                                                                                                                                                      |
| `walks` as the node width field                                    | It was depth by another name: both widths read one number, under different scales. Amended 2026-12-09: the haplotypes through a node, each once, are a number of their own, the field `haplotypes`, beside `depth`, which counts passes                                                                                                                                                                                                             |
| jbrowse's `blues` and `reds` for the walk families                 | ColorBrewer's draw from white in one hue; the families' second hue is how a walk reads in hue as well as lightness                                                                                                                                                                                                                                                                                                                                  |
| Sharing `@jbrowse/core`'s scale code                               | It brings MUI and rxjs, which the CLI and the R bundle cannot take; core holds a scale module of its own in this vocabulary, as react-msaview does                                                                                                                                                                                                                                                                                                  |
| Abbreviated link parameters                                        | A panbandage address states the spec whole, in the hash where it grows long                                                                                                                                                                                                                                                                                                                                                                         |
| Reading old spellings quietly                                      | A frozen slot dropped an unknown key without a word; an unknown key is refused                                                                                                                                                                                                                                                                                                                                                                      |
| Lifting or naming old spellings (jbrowse ADR-171's retired map)    | There are no users to carry over; every host refuses an old key as unknown, and no map of retired spellings is kept. Amended 2026-12-09: a refusal may hint at what a renamed word is now, as core's reader tells `layout.mode: 'auto'` it is `anchored` and tubemap-core's tells `frequency` it is `count`, and `fold` and `route` whose step they are. Hinting at a renamed word in a refusal is not lifting it: the spec is refused all the same |

## Consequences

- bandage-core's next major holds the grammar (`src/grammar/`), a scale module,
  the field columns and a renderer drawn from the resolved spec.
  `FigureSettings` and its flat fields go
- The graph plugin's frozen slots become closed schemas built from core's tables
  and display-kit's colour builders, whose scheme list takes core's schemes. Its
  old slots go, refused as unknown
- panbandage drops its flat settings, query parameters and stored settings
- ggbandage's `autoplot()` maps fields with `aes()` and a scale per core scheme,
  and `bandage_spec()` writes a plot back as a spec
- The graph display's schema joins the spelling rulings once its slots are
  closed, so a word it shares with the other displays is held to theirs
