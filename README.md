# @jbrowse/bandage-core

@jbrowse/bandage-core is the code that lays out and draws pangenome graphs in
the
[JBrowse graph plugin](https://github.com/GMOD/jbrowse-plugin-graphgenomeviewer),
[BandageJS](https://github.com/GMOD/BandageJS) and
[ggbandage](https://github.com/GMOD/ggbandage), packaged so you can build your
own viewer or figures with it.

- **In:** a pangenome graph as GFA, or a region of one read from a
  [gfa-to-tabix](https://github.com/GMOD/gfa-to-tabix) walk file with
  [@gmod/gfa-tabix](https://github.com/GMOD/gfa-tabix-js)
- **Out:** a layout of the graph, drawn on an HTML canvas (as in the JBrowse
  plugin and BandageJS), to an SVG file, or as tables of coordinates for another
  plotting library (ggbandage plots them with ggplot2)
- **Layouts:** Bandage's force-directed layout, which shows the graph's loops
  and bubbles, or layouts along the reference genome, such as one bar per
  haplotype or a tube map

## Install

```bash
npm install @jbrowse/bandage-core
```

Reading walk files also needs `@gmod/gfa-tabix`.

## Usage

The example below reads LPA's KIV-2 repeat from the HPRC release 2.1 walk file
on jbrowse.org and draws it with one panel per haplotype. It keeps three
haplotypes besides GRCh38 and draws two of them:

```ts
import { WalkFile } from '@gmod/gfa-tabix'
import {
  figureSvg,
  forceLayout,
  layoutEngine,
  loadGraph,
} from '@jbrowse/bandage-core'

const walks = new WalkFile({
  walksUrl:
    'https://jbrowse.org/demos/hprc/hprc-v2.1-mc-grch38-f8.GRCh38.walks.gz',
})
const refName = 'GRCh38#0#chr6'
const { tables } = await walks.getGraphForRange(
  'chr6',
  160_614_798,
  160_647_758,
  {
    haplotypes: ['HG00097', 'HG01960', 'HG00133'],
  },
)
const graph = loadGraph(tables, 'KIV-2')
const spec = {
  walks: [
    { name: refName },
    { name: 'HG00097#1#JBIRDD010000043.1' },
    { name: 'HG00133#1#CM090050.1' },
  ],
  facet: { field: 'walk', columns: 3 },
}
const { result } = await forceLayout(graph, spec, layoutEngine)
const svg = figureSvg(graph, result, { spec })
```

![GRCh38, HG00097 and HG00133 at LPA's KIV-2 repeat, a panel each, colored yellow to red along each haplotype. HG00097 is 22.2 kb longer than GRCh38, with one extra small loop, and HG00133 is 116 kb longer, with two extra small loops and the large loop](img/figure_kiv2_facets.svg)

## Haplotype threads

Leave out `facet` in the example above, and `figureSvg` draws the same three
haplotypes on the same graph, but on one layout, each in a different color along
the nodes it passes through. Where haplotypes pass through the same nodes, their
threads run side by side, so a loop drawn in one color is a loop only that
haplotype passes through. On a canvas, passing
`walkLift(graph, resolvedSpecOf(spec, graph))` to `buildGeometry` as `highlight`
draws the same threads. A haplotype colored by `pass` splits into one thread per
trip round a repeat; see [Threading by pass](docs/drawing.md#threading-by-pass).

![The same graph as above with GRCh38 in grey, HG00097 in blue and HG00133 in orange on one layout. The three run side by side through the shared loops. HG00097 also passes through one small loop that GRCh38 skips, and HG00133 through two other small loops and the large loop below](img/figure_kiv2_threads.svg)

## Docs

- [API](docs/api.md): the main exports, by task: loading, layouts, drawing to a
  canvas, figures, haplotypes, and genes and variants
- [Walk rows and departures](docs/departures.md): where a haplotype leaves the
  reference, what the text beside each walk row means, and what a host app does
- [Drawing reference](docs/drawing.md): fitting a drawing to a pane, labels,
  small sites and threading by pass, for an app that draws with bandage-core
- [Graph spec reference](docs/spec.md): every key a graph spec takes, with its
  values, default and what it does, generated from the reader
- [Command-line tools](docs/cli.md): `bandage-figure` draws a figure from a JSON
  graph spec, and `bandage-fold` merges small variants into the reference for
  viewing zoomed out

## See also

- [jbrowse-plugin-graphgenomeviewer](https://github.com/GMOD/jbrowse-plugin-graphgenomeviewer):
  browses these graphs by locus in JBrowse 2
- [BandageJS](https://github.com/GMOD/BandageJS): browses GFA files and walk
  files in a web browser
- [ggbandage](https://github.com/GMOD/ggbandage) (R): Bandage-style figures as
  ggplot2 layers

A similar project for tube maps:

- [@jbrowse/tubemap-core](https://github.com/GMOD/tubemap-core):
  sequenceTubeMap's layout, without the DOM

JBrowse tutorials:

- [HPRC part 1: graph alleles and haplotypes](https://jbrowse.org/jb2/docs/tutorials/pangenome_hprc/)
- [HPRC part 3: repeat lengths](https://jbrowse.org/jb2/docs/tutorials/pangenome_hprc_repeats/)

## License

GPL-3.0-or-later, as [Bandage](https://github.com/rrwick/Bandage) and
[OGDF](https://www.ogdf.uni-osnabrueck.de/) are.
