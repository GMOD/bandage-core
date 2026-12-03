# Command-line tools

```bash
npx -p @jbrowse/bandage-core bandage-figure spec.json -o figure.svg
npx -p @jbrowse/bandage-core bandage-fold graph.rgfa.gz --below 10000 -o fold.gfa
```

- `bandage-figure` draws a graph to an SVG file from a JSON spec, without a
  browser
- `bandage-fold` merges small variants into the reference, for a graph track to
  show when zoomed out

## bandage-figure

`bandage-figure` uses the same layout and drawing code as the JBrowse graph
plugin and BandageJS, so a figure matches what those viewers show. Running the
same spec twice writes the same file.

The spec is a graph spec, the grammar every host that draws through the core
speaks ([agent-docs/graph-grammar.md](../agent-docs/graph-grammar.md)). Its
`data.url` names a GFA file, plain or gzipped. To draw a region of a walk file,
read the region with [@gmod/gfa-tabix](https://github.com/GMOD/gfa-tabix-js),
write it as GFA with `graphTablesGFA`, and name that file under `data.url`.
[figures/kiv2_walks.gfa.gz](../figures/kiv2_walks.gfa.gz) was made this way. It
contains LPA's KIV-2 repeat, chr6:160,614,798-160,647,758, from the HPRC release
2.1 walk file, with GRCh38 and three haplotypes.

Instead of a GFA file, `data.url` can name a
[gbz-base](https://github.com/GMOD/gbz-base-js) database with
`data.format: { "type": "gbz" }` and a `data.region`, which `bandage-figure`
reads by range and cuts itself. A `.gbz.db` url, or `"hprc"`, needs no format.

```console
npx -p @jbrowse/bandage-core bandage-figure figures/kiv2_walks.json -o kiv2.svg
```

[figures/kiv2_walks.json](../figures/kiv2_walks.json) draws the force-directed
layout with one panel per haplotype:

```json
{
  "width": 1000,
  "data": { "url": "kiv2_walks.gfa.gz" },
  "layout": { "mode": "force" },
  "walks": [
    { "name": "GRCh38#0#chr6" },
    { "name": "HG00097#1#JBIRDD010000043.1" },
    { "name": "HG01960#1#JBHIHM010000036.1" },
    { "name": "HG00133#1#CM090050.1" }
  ],
  "facet": { "field": "walk", "columns": 2 }
}
```

![LPA's KIV-2 repeat, one panel per haplotype on the same layout: GRCh38 passes through the small loops, HG00097 adds one (+22.2 kb), HG01960 skips most of them for the large loop (+49.9 kb), and HG00133 passes through both (+116 kb)](../img/figure_kiv2_walks.svg)

Each panel colors one haplotype's path yellow at its start and red at its end,
on the same layout, so the panels show which loops each haplotype passes
through. GRCh38 passes through the small loops. HG00097 adds one (+22.2 kb),
HG01960 skips most of GRCh38's loops for the large one (+49.9 kb), and HG00133
passes through both (+116 kb).

### The spec

Every key is optional. A key the grammar does not have, such as one of the flat
fields earlier versions read, stops `bandage-figure` with every problem named
and the new spelling of a retired one.

| Key                                                | What it sets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data.url`                                         | a GFA file, plain or gzipped, or a URL; a relative path is read from the spec's folder. Or a gbz-base database: a `.gbz.db` file or URL, or `"hprc"` for the HPRC release 2 Minigraph-Cactus graph                                                                                                                                                                                                                                                                                                  |
| `data.format`                                      | `{ "type": "gbz" }` for a gbz-base database whose url does not say so                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `data.index`                                       | the database's haplotype index, which names its walks by sample. Without one, the `.haplotype-index.db` file beside a `.gbz.db` is used if it is there                                                                                                                                                                                                                                                                                                                                              |
| `data.region`                                      | the reference region the graph covers, for the layouts along the reference and the position colors; the region a gbz-base database is cut to. It is 0-based and half-open, as in BED, so a browser's `chr6:160,614,798-160,647,758` is `chr6:160,614,797-160,647,758`                                                                                                                                                                                                                               |
| `data.reference`                                   | the path to draw the graph along; for a gbz-base database, the sample whose path `data.region` lies on, such as `GRCh38` (`hg38` and `hs1` name GRCh38 and CHM13), by default the database's first reference sample                                                                                                                                                                                                                                                                                 |
| `data.haplotypes`                                  | the haplotypes to cut from a gbz-base database, by sample (`HG002`) or haplotype (`HG002#1`), every haplotype by default; and the samples the walk rows show, in order                                                                                                                                                                                                                                                                                                                              |
| `data.context`, `data.snarls`                      | `context` is the bp of graph to keep past the region's ends, 1000 by default. `snarls` says which snarls the cut keeps whole: `contained` (the default), `overlapping` (the default with `rows.show`) or `none`                                                                                                                                                                                                                                                                                     |
| `data.frequencies`                                 | the share of haplotypes through each segment, by segment name, such as `{ "146684935": 0.5 }`; these override a segment's `AF` tag and the walks' counts                                                                                                                                                                                                                                                                                                                                            |
| `genes.data`                                       | a GFF3 or BED file or URL under `url`, with its `.tbi` or `.csi` file under `index` if it has one; the figure outlines and names the genes on the reference. `refnames` gives the file's names for contigs it names differently from the graph, such as `{ "chr6": "NC_000006.12" }` (`6` for `chr6` needs no entry), and `format` is `gff3` or `bed` for a file whose format its name or contents do not show                                                                                      |
| `genes.show`                                       | `false` draws none of the genes `genes.data` names                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `labels.reference.value`                           | the reference's name in the key, such as `hg38 chr6`; by default its sample and contig, such as `GRCh38 chr6`                                                                                                                                                                                                                                                                                                                                                                                       |
| `labels.reference.field`                           | `"walk"` names the reference by its walk, such as `GRCh38#0#chr6`, `"assembly"` by its sample, such as `GRCh38`                                                                                                                                                                                                                                                                                                                                                                                     |
| `transform`                                        | steps run on the graph before layout, in this order: `{ "type": "fold", "threshold": 500 }` folds the walks to threads, each difference under 500 bp merged into the reference, `"auto"` at 10 px of the figure's width over `data.region`, and `"sites": "open"` keeps a node for each allele of a site; `{ "type": "merge" }` draws each chain of nodes with no branch between as one node; `{ "type": "unstrand" }` reads every walk forward on each node and joins every link from end to start |
| `layout.mode`                                      | `force` (the default), `auto`, `ordered` or `samplerows`                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `layout.engine`, `layout.quality`, `layout.spread` | force-directed layout settings; `engine` is `fmmm` (Bandage's, the default) or `stress`                                                                                                                                                                                                                                                                                                                                                                                                             |
| `layout.spacing`, `layout.separation`              | the length of links, and the gap between disconnected parts of the graph, each as a multiple of the default                                                                                                                                                                                                                                                                                                                                                                                         |
| `layout.linear`                                    | `true` passes the force-directed engine its linear-layout option, and draws strand arrows only where a layout unit is over 1 pixel, where they are otherwise drawn from 0.45 pixels                                                                                                                                                                                                                                                                                                                 |
| `walks`                                            | the haplotypes to highlight, each `{ "name", "encoding": { "color": { "field", "scale": { "scheme" } } } }`. `"field": "pass"` draws a separate thread and color for each trip round a repeat; for a graph that keeps each copy of a repeat apart, list the trips under `passes` as `{ "start", "end", "name" }` ([Threading by pass](drawing.md#threading-by-pass)). `"color": { "value": "#2a9fd0" }` draws a haplotype, or the reference, in one color                                           |
| `facet`                                            | `{ "field": "walk" }` for a panel per haplotype, or `"sample"` for a row per sample and a column per haplotype; `sort` lists the panels to put first and `columns` sets how many go across                                                                                                                                                                                                                                                                                                          |
| `width`, `height`                                  | the figure's width, and its maximum height                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `nodes.encoding.color`                             | a channel: `{ "field": "position" }` colors the reference by position, `{ "value": "#3498db" }` every node one color; the fields are `node`, `order`, `depth`, `length`, `rank`, `position` and `frequency`, each with its own default scheme. `scale.domainMin` and `domainMax` set the interval the position colors run over, where it is not `data.region`                                                                                                                                       |
| `nodes.encoding.strokeWidth`                       | a node's width: by default `{ "field": "depth", "scale": { "type": "linear" } }`, as wide as the walks through it, up to 6 px; `"type": "sqrt"` by depth against the mean; `{ "field": "frequency" }` as wide as the share of haplotypes through it; `{ "value": 6 }` every node 6 px                                                                                                                                                                                                               |
| `nodes.encoding.opacity`                           | `{ "field": "lifted", "scale": { "range": [0.3, 1] } }` by default: everything off the lifted walks at 0.3; a figure with thin nodes can raise it so a branch no lifted walk takes still shows                                                                                                                                                                                                                                                                                                      |
| `nodes.encoding.opacity` by another field          | `{ "field": "depth" }` fades each node by its depth, from 0.3 at the least to full ink at the most                                                                                                                                                                                                                                                                                                                                                                                                  |
| `links.encoding.strokeWidth`                       | by default as wide as the walks that take a link, on the nodes' scale; `{ "value": 2 }` every link 2 px                                                                                                                                                                                                                                                                                                                                                                                             |
| `links.encoding.color`                             | a channel: `{ "field": "depth" }` or `"skipped"` colors each link by the walks that take it or the bp it skips, `{ "value": "#555555" }` every link one color; by default links are grey                                                                                                                                                                                                                                                                                                            |
| `links.encoding.opacity`                           | `{ "field": "depth" }` or `"skipped"` fades each link by it, from 0.3 at the least to full ink; `{ "value": 0.5 }` every link                                                                                                                                                                                                                                                                                                                                                                       |
| `deletions.encoding.strokeWidth`                   | how wide a link that skips reference sequence draws: `{ "value": 4 }`, or by `depth` or `skipped` bp; by default 2.2 links wide where dashed and as wide as a link of its walks where arched                                                                                                                                                                                                                                                                                                        |
| `threads.encoding.strokeWidth`                     | how wide a thread of a folded graph draws: by default `{ "field": "count", "scale": { "type": "log" } }`, 9 px plus 2 px per e-fold of haplotypes; `"type": "linear"` as wide as its share of the haplotypes, 12 px for all of them, so two threads compare by width. `scale.range` sets the widths its ends draw at                                                                                                                                                                                |
| `labels.lengths.show`                              | every node's length written on it, `true` by default; `false` writes only a "nodes not shown" placeholder's length, as turning off the viewer's node lengths does                                                                                                                                                                                                                                                                                                                                   |
| `labels.shares.show`                               | `true` writes the share of the drawn haplotypes that walk a node or loop some of them leave out: after its length, such as `81.8 kb · 8%`, or alone on a node whose length is not written, as on the reference stretch a deletion skips; none is written where a walk has steps not loaded                                                                                                                                                                                                          |
| `labels.loops.show`                                | `false` writes no loop off the reference its length, for a host whose own rows give each size; a placeholder still writes its own; `true` by default                                                                                                                                                                                                                                                                                                                                                |
| `legend.compact`                                   | `true` lays the key in two lines where it can: the lifted threads by their counts and the other haplotypes, then the shares, the skips and what the fold does not draw. A width is keyed, in one entry, only where the unlit nodes or links vary in width                                                                                                                                                                                                                                           |
| `legend.counts`                                    | `false` keys no count of haplotypes: no lifted thread's count line and no width entry, for a host whose own rows give each count; `true` by default                                                                                                                                                                                                                                                                                                                                                 |
| `legend.show`, `legend.placement`                  | `false` draws no key; `placement` `"column"` (the default) lines the key above the drawing, `"overlay"` lays it over the drawing's top left                                                                                                                                                                                                                                                                                                                                                         |
| `sites.small.show`                                 | `true` draws every node, however small. By default a site too small to see at the figure's scale is left out. Either way a skip too short on screen to arch is drawn as its plain link ([Small sites](drawing.md#small-sites))                                                                                                                                                                                                                                                                      |
| `ends.show`                                        | `false` ends a line whose sequence leads on outside the loaded region without its arrow tip                                                                                                                                                                                                                                                                                                                                                                                                         |
| `deletions.show`                                   | `false` leaves out the links that skip reference sequence, except where such a link is the only connection between its ends                                                                                                                                                                                                                                                                                                                                                                         |
| `bubbles.show`, `paths.show`                       | `true` marks each bubble with a halo over its nodes and names it; `true` draws each path in a color of its own along the nodes and links it takes, and keys it, for up to 16 paths                                                                                                                                                                                                                                                                                                                  |
| `axis.show`                                        | `true` draws a scale bar at the lower right, on a layout whose x is reference bp                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `frame`                                            | `"drawing"` fits the figure to what is drawn, where a layout along the reference otherwise fits it to `data.region`; `"view"` is a host's pane, which a figure draws only at the transform a host passes as `view`                                                                                                                                                                                                                                                                                  |
| `rows.show`                                        | adds walk rows under the graph, one bar per haplotype                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `rows.ribbons.show`, `rows.blocks.show`            | `true` joins each walk row to the next where they walk the same nodes, lavender where backwards; `true` letters the blocks of nodes off the reference that two or more rows walk                                                                                                                                                                                                                                                                                                                    |

- `bandage-figure` warns about a name under `walks` that no walk in the graph
  has, and draws the figure without it
- In walk rows, the figure outlines the spec's genes on the reference row only,
  since the gene positions are on the reference, and the key marks the other
  rows "no gene track"
- `bandage-figure` saves the spec and its own version, such as
  `@jbrowse/bandage-core@4.0.25`, in each SVG's `<metadata>`. To draw the figure
  again, run that version on the spec:
  `npx -p @jbrowse/bandage-core@4.0.25 bandage-figure spec.json`
- The JBrowse graph plugin and BandageJS save the same drawing with **Export
  SVG**. `bandage-figure` cannot draw a layout without nodes, such as walk rows
  alone or a tube map
- To redraw every spec in [figures/](../figures) to `img/figure_<name>.svg`, run
  `pnpm build`, then `node scripts/render-figures.mjs`

## bandage-fold

`bandage-fold` simplifies a graph for viewing zoomed out. It merges every
variant shorter than `--below` bp into the reference and writes the result as
rGFA. Indexed with gfa-to-tabix, the simplified graph is what a graph track
shows when zoomed out too far for the full graph, so a whole chromosome fits on
screen.
[`gfa-to-tabix fold`](https://github.com/GMOD/gfa-to-tabix/blob/main/docs/subcommands.md#fold)
explains the simplification and when a graph track switches to it.

```console
npx -p @jbrowse/bandage-core bandage-fold graph.rgfa.gz --below 10000 \
  | gfa-to-tabix - -o graph.fold10000
```

- **Input and output:** a GFA or rGFA, plain or gzipped, or `-` for standard
  input. The output goes to standard output, or to a file with `-o out.gfa`
- **The reference:** in an rGFA, the segments tagged `SR:i:0`. For a plain GFA,
  name the reference path with `--reference PATH`
- **What bandage-fold keeps:** the reference, every variant at least `--below`
  bp long in its own sequence or in the reference sequence it replaces, and the
  shortest route from each kept variant's ends back to the reference. It merges
  each stretch of reference between kept variants into one segment
- **Paths:** the output has no paths or walks. A segment that a plain GFA's
  reference path reads in reverse is written forward, with its links flipped to
  match, so the output describes the same graph
- **Indexing:** give gfa-to-tabix the same `--layout anchored|contig` as the
  full graph's index. With `anchored`, a region inside a large bubble returns
  the whole bubble from both indexes; with `contig`, only what links reach from
  the region
- **When to switch:** the graph track already simplifies each region it draws,
  merging variants shorter than 10 pixels (`FOLD_PX` in
  jbrowse-plugin-graphgenomeviewer), and simplifying an already simplified graph
  at a larger size gives nearly the same result as simplifying the original. A
  graph simplified at N bp and shown from N / 10 bp per pixel, such as
  `coarse: { uri: "graph.fold10000", aboveBpPerPx: 1000 }`, therefore looks
  nearly the same as the full graph at that zoom
- **Size limit:** Node.js caps a string at 512 MB, and `bandage-fold` reads the
  whole graph into one string, so it cannot simplify a whole human pangenome.
  `gfa-to-tabix fold` runs the same simplification and writes the index in one
  pass: `gfa-to-tabix fold graph.rgfa.gz --below 10000 -o graph.fold10000`
