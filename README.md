# @jbrowse/bandage-core

@jbrowse/bandage-core lays out and draws pangenome graphs for the
[JBrowse graph plugin](https://github.com/GMOD/jbrowse-plugin-graphgenomeviewer),
[panbandage](https://github.com/GMOD/panbandage) and
[ggbandage](https://github.com/GMOD/ggbandage). It reads GFA, or a region of a
[gfa-to-tabix](https://github.com/GMOD/gfa-to-tabix) walk file, and draws with
Bandage's force-directed layout or along the reference genome, to a canvas, an
SVG file or tables for another plotting library.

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

Leave out `facet` and the three haplotypes share one layout, each a thread in
its own colour, side by side where they pass through the same nodes. The
[drawing reference](docs/drawing.md#threading-by-pass) covers threads on a
canvas and one thread per trip round a repeat.

![The same graph as above with GRCh38 in grey, HG00097 in blue and HG00133 in orange on one layout. The three run side by side through the shared loops. HG00097 also passes through one small loop that GRCh38 skips, and HG00133 through two other small loops and the large loop below](img/figure_kiv2_threads.svg)

## Genes

Name a GFF3, GTF or BED file under `genes` in the spec and the drawing shows
where the reference's genes lie.
[figures/kiv2_genes.json](figures/kiv2_genes.json) adds these keys to the KIV-2
graph's spec, for RefSeq's genes and for walk rows under the graph, and
[`bandage-figure`](docs/cli.md) draws it:

```json
{
  "genes": {
    "data": {
      "url": "https://jbrowse.org/ucsc/hg38/ncbiRefSeq.gff.gz",
      "index": "https://jbrowse.org/ucsc/hg38/ncbiRefSeq.gff.gz.csi"
    }
  },
  "rows": { "show": true }
}
```

![The KIV-2 graph with the reference coloured red to violet by position, gold outlines along it and a gold-edged label LPA · 35 of 132.8 kb. Four walk rows below, where the GRCh38 row has a box labelled LPA](img/figure_kiv2_genes.svg)

Each gold outline is an LPA exon on a reference node, the label names the gene
and says the graph holds 35 kb of its 132.8 kb, and the GRCh38 walk row has a
box around the gene. [Genes](docs/genes.md) covers the file formats, contig
names, and what the genes add to each layout.

## Docs

- [API](docs/api.md): the main exports, by task
- [Walk rows and departures](docs/departures.md): where a haplotype leaves the
  reference
- [Genes](docs/genes.md): a gene file's exons and names on a drawing
- [Drawing reference](docs/drawing.md): for an app that draws with bandage-core
- [Graph spec reference](docs/spec.md): every key a graph spec takes
- [Command-line tools](docs/cli.md): `bandage-figure` and `bandage-fold`

## See also

- [jbrowse-plugin-graphgenomeviewer](https://github.com/GMOD/jbrowse-plugin-graphgenomeviewer):
  these graphs in JBrowse 2
- [panbandage](https://github.com/GMOD/panbandage): these graphs in a web
  browser
- [ggbandage](https://github.com/GMOD/ggbandage) (R): Bandage-style figures in
  ggplot2
- [@jbrowse/tubemap-core](https://github.com/GMOD/tubemap-core): the same for
  tube maps
- [Pangenome tutorials on jbrowse.org](https://jbrowse.org/jb2/docs/tutorials/#pangenomes)

## License

GPL-3.0-or-later, as [Bandage](https://github.com/rrwick/Bandage) and
[OGDF](https://www.ogdf.uni-osnabrueck.de/) are.
