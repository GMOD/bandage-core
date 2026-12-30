# Genes

Name a gene file in a graph spec and the drawing shows where the reference's
genes lie on the graph. On a layout that draws nodes, each exon is outlined in
gold on the nodes that hold it and each gene is named at a pin. In walk rows,
the reference row has a box around each gene. Over a tube map, a host app draws
the genes in rows above the tubes.

![LPA's KIV-2 repeat as a force-directed graph over four walk rows. Gold outlines mark LPA's exons along the rainbow-coloured reference, a label reads LPA, and the GRCh38 row below has a box labelled LPA along its whole bar, open at both ends](../img/figure_kiv2_genes.svg)

## A worked example

[figures/kiv2_genes.json](../figures/kiv2_genes.json) draws LPA's KIV-2 repeat
from the GFA file in this repo, with the genes of the RefSeq GFF3 on
jbrowse.org:

```json
{
  "width": 1000,
  "data": { "url": "kiv2_walks.gfa.gz" },
  "layout": { "mode": "force" },
  "genes": {
    "data": {
      "url": "https://jbrowse.org/ucsc/hg38/ncbiRefSeq.gff.gz",
      "index": "https://jbrowse.org/ucsc/hg38/ncbiRefSeq.gff.gz.csi"
    }
  },
  "rows": { "show": true }
}
```

```console
npx -p @jbrowse/bandage-core bandage-figure figures/kiv2_genes.json -o kiv2_genes.svg
```

The figure at the top of this page is the result. Compared with the same spec
without `genes`, it has:

- **Gold outlines** where an LPA exon lies on a reference node. The loops that
  leave the reference have none, because the file annotates GRCh38 and those
  nodes are not on it
- **A pin named `LPA`** on its outlined exon nearest its middle. The graph holds
  35 kb of the gene's 132.8 kb, and the pin's hover says `35 of 132.8 kb`. A
  gene the graph holds none of is pinned where its walks run
- **A key entry**, `exon`, beside the gold outline
- **A box named LPA on the GRCh38 row** of the walk rows, open at both ends
  since the gene runs on past the bar. A box is open wherever its gene goes past
  the bar, even by 1 bp, so a row's box can be open where the graph's label is
  the name alone. The rows' key adds `gene` and `no gene track for 3 rows`,
  because the file has no genes for the other three haplotypes

The graph's reference is `GRCh38#0#chr6` and the file writes `chr6`, so the spec
needs no `genes.data.contigs`. With the index, `bandage-figure` reads the 35 kb
of chr6 in the graph from the 40 MB file, and not the rest.

## The gene file

`genes.data.url` is a path or URL of one file. A relative path is read from the
spec's folder.

| Format | How genes are read                                                                                                                                                                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GFF3   | each top-level feature whose type ends in `gene`, `gene_segment`, `RNA` or `transcript` is a gene, and the `exon` rows under it, found through `Parent`, are its exons                                 |
| GTF    | rows are grouped by `gene_id`, and the `gene` row gives the span. A GTF with no `gene` rows gives each gene the span of its rows                                                                       |
| BED    | each row is a gene named by column 4. BED12 blocks are its exons, and a row without blocks is one exon over its whole span. Rows that share a name and overlap, as a gene's transcripts do, are merged |

- The exons of every transcript of a gene are merged into one set
- A GFF3 or GTF gene with transcripts and no `exon` rows takes its `CDS` rows as
  exons. A gene with no rows under it, as in many bacterial annotations, is
  outlined over its whole span, and the key then says `gene` in place of `exon`
- GFF3 and GTF positions are 1-based and BED positions 0-based, as each format
  defines them

The file can be plain, gzipped or bgzipped:

- **Without `genes.data.index`**, the whole file is downloaded or read and
  decompressed. That suits a file of one region or a small genome
- **With `genes.data.index`**, the `.tbi` or `.csi` of a bgzipped, sorted file,
  only the stretch of the reference in the graph is read. Use it for a
  genome-wide file. The index is not looked for beside the file, so name it

`genes.data.format.type` is `gff3`, `gtf` or `bed`. GFF3 and GTF are read by the
same reader, so either word reads either file. Leave it out in most cases:

- A file read whole is taken for BED when the second and third columns of its
  first data line are numbers, and for GFF3 or GTF otherwise
- An indexed file is taken for BED when its name ends in `.bed` or `.bed.gz`,
  and for GFF3 or GTF otherwise

## Contig names

Genes are placed on the graph's reference path, so the file's sequence names
have to match it. A file's name matches a reference contig when it is:

- the path's full name, such as `GRCh38#0#chr6`
- the contig part of that name, `chr6`
- the contig with or without `chr`, so `6` matches `chr6`, and `M` and `MT`
  match `chrM`

A file that names the contig any other way needs `genes.data.contigs`, an object
from the graph's contig to the file's name for it. NCBI's own GFF3 files write
RefSeq accessions:

```json
{
  "genes": {
    "data": {
      "url": "GCF_000001405.40_GRCh38.p14_genomic.gff.gz",
      "index": "GCF_000001405.40_GRCh38.p14_genomic.gff.gz.tbi",
      "contigs": { "chr6": "NC_000006.12" }
    }
  }
}
```

When no name in the file matches, `bandage-figure` draws the figure without
genes and prints a warning that lists the graph's contigs and the first few
names in the file.

A graph with no reference path draws no genes.

## Gene names

A gene's name is the first of these that its row has:

- GFF3 and GTF: the `Name` attribute, then `gene_name`, `gene`, `gene_id`, then
  the row's `ID`
- BED: column 4. A row with no name, or with `.`, is named by its position, as
  `chr6:101-200`

A gene whose name is an identifier keeps its outlines and gets no label. The
identifiers are an Ensembl id such as `ENSG00000198670`, NCBI's `LOC105378878`,
a RefSeq accession such as `NR_046018`, and a BED row's position. Where no gene
in the drawing has a symbol, every gene is labelled.

A graph that folds a repeat onto one set of nodes can place several genes on the
same nodes. Their names share one label, each written out, or counted when three
or more differ only in a final number: `C4A, C4B`, `6 TSPY genes`.

A reference that passes a node more than once, as a circular genome stored from
a point inside a gene, or a repeat folded onto one set of nodes, has a gene on
each pass: its exons are outlined on the node at every pass they lie on, read
the way that pass reads the node, and each pass counts toward the share of the
gene the drawing holds.

A crowded drawing names some genes and not others. Names are kept in one order,
the same at every zoom and pan: a gene the host highlights first, then the one
with the most exon bp drawn, the longer gene, the gene nearer the middle of the
cut, and by name. A name is drawn beside its pin, never far off on a long
leader, and is kept where at most one name ranked above it lies within half its
width of its pin, one above the line and one below. Names beside the drawing
side by side in a row, a gene's, a loop's or a node's, stand at least two
characters apart, so two never read as one. Zooming in spreads the pins, so it
only adds names. Genes no zoom would part, as several pinned on one point, are
named once with a count of the rest, as `CFH +4`. The key says how many are
named, as `8 of 20 genes named; zoom in for the rest`, and in a figure
`8 of 20 genes named`. Hovering a gene still names it, and a host's gene search
finds every gene.

A host app names the genes it highlights whatever the crowd, beside their pins
where there is room. The JBrowse graph plugin highlights the feature selected in
a linear view and every gene of the view's assembly that one of its highlights
covers half or more of. Panbandage highlights the gene the location box last
framed, until another graph is opened.

`genes.data.names` lists the genes to draw, by name as the file writes it, with
the same capitals. Every other gene is left out of the outlines, the labels and
the walk rows:

```json
{
  "genes": {
    "data": { "url": "genes.gff3.gz", "names": ["LPA", "PLG"] }
  }
}
```

`genes.show: false` draws no genes and keeps `genes.data` in the spec.

## Outlines and names

- **An outline is a box, flat at its ends**, where its exon starts and ends. One
  too short to show the node inside is opened to 3 px, and exons whose boxes
  would touch share one box
- **A name points at one of its gene's own exons**: the nearest to the gene's
  midpoint of those no other gene has an exon over, or of all of them where each
  is shared. RSRP1's midpoint on GRCh38 lies beside an exon of RHD, and its name
  points at 25,267,739, its own. A gene with no exon in the drawing is named at
  its midpoint. Where a pane shows part of a gene, the name moves to the next of
  its exons in view, and stands clear of the pane's edge
- **Packed genes are not outlined.** Where most of the genes have no end of a
  box to themselves, the boxes of those that touch would run into one gold line
  that marks none of them, as 341 genes do over 323 kb of _E. coli_. A gene
  standing clear of them keeps its boxes. The names stay, and the key says how
  many are named

## Gene colours

Exons are outlined in gold unless `genes.encoding.color` gives the genes colours
of their own. It is a channel as `nodes.encoding.color` is: a `value` for every
gene, or a `field` and a `scale`. The field is `gene`, the gene's name or its
`gene` attribute where it has one, or another attribute of its own row in a GFF3
or GTF file, such as `gene_biotype`, written as the file has it or in lower
case:

```json
{
  "nodes": {
    "encoding": {
      "color": {
        "field": "rank",
        "scale": {
          "type": "threshold",
          "domain": [1],
          "range": ["#c9ced6", "#3b3f46"],
          "names": ["reference", "not in the reference"],
          "invalid": "#3b3f46"
        },
        "legend": { "invalid": "not in the reference" }
      }
    }
  },
  "genes": {
    "encoding": {
      "color": {
        "field": "gene_biotype",
        "scale": {
          "domain": ["protein_coding", "lncRNA"],
          "range": ["#d62728", "#1f77b4"],
          "unknown": "#9a9a9a"
        },
        "legend": { "title": "Biotype" }
      }
    }
  }
}
```

The `nodes` part here draws the reference grey and every node off it charcoal,
so the genes carry the colour and what is off it still stands out. The two
`invalid` keys are for a graph whose nodes off the reference have no rank.

- **Fill or outline.** A gene's exons are filled with its colour inside a darker
  outline where that hides nothing: the nodes are one colour by
  `nodes.encoding.color.value`, or the gene lies on the reference under
  `field: 'rank'`. By any other node field, off the reference under `rank`, with
  a `nodes.encoding.opacity` field, with `paths.show`, or with a walk lifted as
  a `lane`, the outline alone takes the colour. Under `threads.mark: 'line'` the
  walks' lines run on over the fill
- **Node width still shows.** A fill is as wide as the node under it, so a
  thickness by depth or haplotypes reads through the genes
- **Overlapping genes.** The shorter exon lies over the longer
- **Genes left gold.** A gene whose value `scale.domain` leaves out keeps its
  gold outline, unless `scale.unknown` gives it a colour. A `range`, or a
  `linear`, `log` or `sqrt` scale, with no domain stated colours no gene, since
  the colours would change with the genes loaded. `bandage-figure` warns of it.
  A field whose scale states no `range` or `scheme` gives each value a hue
  hashed from it, the same in every drawing, and a `domain` then says which
  values get one
- **The key** names each class of an `ordinal` or `threshold` scale, up to
  eight, and gives a ramp's bar its two ends. `legend.title` heads it, and
  `legend.invalid` names the row for genes with no value

## What genes add to each layout

| Layout                                                                   | What the genes add                                                                                                                                                                                               | Drawn by                                                      |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Graph layouts: `force`, `anchored`, `ordered`, `samplerows`              | a gold outline round each stretch of reference node under an exon, a label on each gene's own exon nearest its midpoint, and `exon` in the key                                                                   | `bandage-figure`, `figureSvg`, `figureData` and the host apps |
| Walk rows: `rows.show` under a graph layout, or `walkrows` in a host app | a box round each gene on the reference row, with its name, and `gene` in the rows' key with a count of the rows that have no gene annotation                                                                     | `bandage-figure`, `figureSvg` and the host apps               |
| Tube maps: `tubemap`, `tubemapref`                                       | up to four rows of genes above the tubes, each gene a line with a block per exon and its name, with an arrow for its strand. A name slides off another's, and is left out where that would take it from its gene | host apps, with `tubeMapGenes` and `drawTubeMapGenes`         |

The JBrowse graph plugin also lists the genes over a node when the pointer is on
it.

## bandage-figure and host apps

`bandage-figure` reads one gene file and honours these keys:

- `genes.show`
- `genes.data.url`, `genes.data.index` and `genes.data.format.type`
- `genes.data.contigs`
- `genes.data.names`

`genes.data.hubs`, `genes.data.assembly` and `genes.data.track` name a gene
track that a host app reads through JBrowse. `bandage-figure` draws a spec that
states any of them without it, and warns that it reads genes from
`genes.data.url` alone, and that no genes draw where the spec names no such
file. `bandage-figure` draws no tube map, so gene rows over a tube map are seen
in a host app.

[spec.md](spec.md#genes) lists every `genes` key with what it takes.

## Limitations

- **A node has no gene field.** `nodes.encoding.color` takes none. A gene's
  colour is drawn over the stretch of node under its exons, as
  [Gene colours](#gene-colours) says, and a node between exons keeps its own
- **Walk rows and tube maps draw genes in one colour.** `genes.encoding.color`
  colours the exons on a graph layout's nodes alone
- **A gene file's genes stay on the reference.** A gene file annotates the
  reference, and exons are outlined on reference nodes. A node on an alternate
  allele gets no outline, even where that haplotype has the same exon, and the
  walk rows of the other haplotypes get no boxes. A host that draws each
  haplotype's own gene track, as the JBrowse plugin does in its walk rows and
  lanes, can get such tracks by lifting the reference's genes onto each assembly
  with [Liftoff](https://github.com/agshumate/Liftoff). JBrowse's
  [C. elegans pangenome tutorial](https://jbrowse.org/jb2/docs/tutorials/pangenome_celegans/#lane-genes)
  does this for 39 strains and colours each lifted gene by its identity to the
  reference gene. A lifted gene is the reference's model placed on the strain,
  so a gene the strain has and the reference lacks is not among them. To draw
  lifted genes with this package, pass them [from code](#from-code) with each
  `refName` set to that haplotype's walk
- **One gene file per spec.** To draw genes from two files, join them into one
- **Transcripts are merged.** A gene is drawn as the union of its transcripts'
  exons, with no row per isoform and no CDS and UTR distinction

## From code

`backboneGenes` reads a file's text or an indexed file, matches its contig names
to the graph's reference and returns the genes to hand to `figureSvg` or
`figureData`:

```ts
import { TabixIndexedFile } from '@gmod/tabix'
import { backboneGenes, figureSvg } from '@jbrowse/bandage-core'

const url = 'https://jbrowse.org/ucsc/hg38/ncbiRefSeq.gff.gz'
const { genes, unbound } = await backboneGenes(graph, {
  indexed: new TabixIndexedFile({ url, csiUrl: `${url}.csi` }),
  format: 'gff3',
})
const svg = figureSvg(graph, result, { spec, genes })
```

- Pass `{ text }` in place of `{ indexed }` for a file already read, and
  `refNames` for what the spec calls `genes.data.contigs`
- `unbound` is set when no name in the file matches a reference contig. It holds
  the file's names and the graph's contigs, for an error message
- `figureSvg` and `figureData` apply `genes.show` and `genes.data.names` to the
  genes they are given
- A host that has a haplotype's own annotation can add genes whose `refName` is
  that haplotype's walk, such as `HG00133#1#CM090050.1`. They are pinned on the
  nodes of that haplotype's own sequence
- `layoutLabels` takes `highlighted: { genes, regions }`, the genes to name
  first whatever the crowd: genes by name, and regions on the graph's own contig
  names, each naming the genes it covers half or more of
- `layoutLabels` returns `genesNamed`: how many of the genes whose pins the pane
  draws are named, and how many more a deeper zoom would name. Pass it to
  `graphKey`, which writes it under the gene outline: in the app only where a
  deeper zoom names some, with advice to zoom in, and in print wherever some are
  left unnamed
- `genesForDeeperZoom` gives the second count without placing any label, so a
  host that sizes its pane by the key knows beforehand whether the key has that
  line

[api.md](api.md#genes-and-variants) lists the other gene exports: the parsers,
`genePins`, `namedGenePins`, `exonStretches` and the tube map's `tubeMapGenes`.
