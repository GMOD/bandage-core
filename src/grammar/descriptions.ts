// One line on what each key the reader accepts does, which docs/spec.md is
// generated from (scripts/autogen/specDoc.ts). A channel's own keys, `field`,
// `value`, `scale.*` and `legend.*`, are described once in CHANNEL_KEYS; every
// other path, and each channel as a whole, in SPEC_KEYS.

const CHANNEL_PATH = /^(.*\.encoding\.[A-Za-z]+)\.(.+)$/

// A path inside a channel, split into the channel and its own key
import type {
  ArrowMark,
  LinkMark,
  NodeMark,
  TipMark,
} from '../renderer/types.ts'
import type { FallbackCode } from './fallbacks.ts'

export const REQUIRED_WHERE: Readonly<Record<string, string>> = {
  'transform[].threshold': 'in a `fold` step',
  'walks[].passes[].pass': 'in a pass by number',
  'walks[].passes[].name': 'in a pass by number',
  'walks[].passes[].start': 'in a pass by span',
  'walks[].passes[].end': 'in a pass by span',
}

export function channelOf(path: string) {
  const [, channel, key] = CHANNEL_PATH.exec(path) ?? []
  return channel && key ? { channel, key } : undefined
}

export const SPEC_KEYS: Readonly<Record<string, string>> = {
  $schema:
    "the address of the spec's JSON Schema, `https://raw.githubusercontent.com/GMOD/bandage-core/main/docs/graph-spec.schema.json`, which an editor checks and completes the spec against as it is written. The reader carries the string and reads nothing from it",
  width: "the figure's width in px",
  height: "the figure's maximum height in px; a host's pane or track height",
  heightMode:
    "how a drawing placed by a host's window meets the pane's height: `fit` scales the cut's nodes into it, `grow` scales them into `growMaxHeight` and grows the pane to hold them, `fixed` fits the window's reference alone and clips the rest",
  growMaxHeight: 'the tallest `grow` makes the pane, in px',
  'data.url':
    'the graph: a GFA file, a gbz-base database (`.gbz.db`, or `hprc`) or a gfa-to-tabix walk file (`.walks.gz`), as a path or URL',
  'data.index':
    "a gbz-base database's haplotype index, or a walk file's `.idx` directory; by default the one beside `data.url`",
  'data.format.type':
    "the kind of graph, where `data.url` does not say; `tabix` is gfa-to-tabix's node and link index, which the JBrowse graph plugin reads and `bandage-figure` stops at",
  'data.region':
    "the reference region the graph covers, 0-based and half-open, as BED, so a browser's `chr6:160,614,798-160,647,758` is `chr6:160,614,797-160,647,758`: what a database or walk file is cut to, and the interval layouts along the reference and position colours run over",
  'data.reference':
    'the path the graph is drawn along: a walk as `walks[].name` names one, or wider, a bare sample for its first walk; for a cut, the sample `data.region` lies on, such as `GRCh38`, by default the first reference sample. A graph whose segments carry `SN`, `SO` and `SR` tags, as an rGFA and a walk-file cut do, is drawn along the reference they state, and a walk the graph is not drawn along is named as a fallback',
  'data.haplotypes':
    "the haplotypes a cut keeps, by sample (`HG002`), wider than a walk's name, for every haplotype of it, by haplotype (`HG002#1`) or by a walk as `walks[].name` names one, every one by default; and the samples walk rows show, in order. A name no walk of the graph bears is named as a fallback",
  'data.unabridged':
    'the haplotype walks a walk-file cut reads in full, where a region is too large to read whole and a cut draws the rest of the sequence a walk has off the reference as length only, hollow: `"auto"`, the default, as many walks as fit, the smallest first; a list by sample (`HG002`), haplotype (`HG002#1`) or full name (`HG002#1#chr6`) reads those first, in its order, then fills as `"auto"` does; `{ "only": ["HG002"] }` reads the walks its list names and no others; `"all"` every walk; `"none"` none. A walk named, or every walk under `"all"`, that does not fit fails a figure, as does a name that matches no haplotype',
  'data.unabridged.only':
    'the walks read in full, with no others: names as a list under `data.unabridged` gives them; an empty list reads none',
  'data.context':
    "the bp a cut keeps past the region's ends; 1000 in `bandage-figure`",
  'data.hops':
    "the link hops a cut of a `tabix` segment index follows past the region's ends; only a host with such a cut reads it, as the JBrowse graph plugin does, and `bandage-figure` draws without it and names it as a fallback",
  'data.snarls':
    'which snarls a gbz-base cut keeps whole: `none`; `contained`, those that start and end inside the cut; or `overlapping`, also those that start inside it and end outside, and the one the whole cut lies in. `contained` by default, and `overlapping` with `rows.show` in `bandage-figure`',
  'data.links':
    'the links a walk-file cut keeps: `walked` (the default), those the kept haplotypes walk, or `between`, also those any haplotype takes between the nodes kept',
  'data.resolution':
    "which tier of a walk file a host's adapter reads: `fine`, the graph itself, or `coarse`, the coarser one it keeps for a view zoomed out; by default the host picks by zoom",
  'data.frequencies':
    'each segment\'s frequency, by segment name, such as `{ "146684935": 0.5 }`, which stands as stated in place of its `AF` tag and of the share its walks give: a share of the haplotypes, or passes per haplotype, above 1 where they walk it again; the segments the graph does not hold are named as a fallback',
  'data.samples.url':
    'a sample table, whose columns `facet.field` and `tubes.encoding.color.field` may name',
  'data.nodes.url':
    'a node table: a TSV whose header starts `node`, a row per node by its segment name, each other column a node field `nodes.encoding.color` or `labels.nodes.field` may name',
  'data.limits.nodes':
    'the most nodes a cut reads before it stops; 100,000 for a gbz-base cut by default',
  'data.limits.bp': 'the longest `data.region` a spec may ask for',
  'transform[].type':
    "the step: `unroll`, under a tube map alone, lines the walks up so that none turns back, and draws each further copy of a repeat and each stretch read backwards as a box of its own; `fold` folds the walks to threads, merging differences under `threshold` into the reference; `merge` draws each chain of nodes with no branch between as one node, a chain stopping where a walk starts or ends and where the reference does; `unstrand` reads every walk forward and joins every link end to start. Each step runs at most once, in the order `unroll`, `fold`, `merge`, `unstrand`, and `threshold` and `sites` are a `fold` step's alone",
  'transform[].threshold':
    "the size in bp a fold merges under; `auto` is 10 px of the figure's width over `data.region`, set by the zoom in a host; under a tube map, which has no zoom, it folds nothing where the spec's `width` (1200 px unset) gives 16 px to each node the walks need once the reference between their variants is one node, else under the smallest of 3, 10, 50 and 1000 bp whose nodes each get 16 px, or 1000. It counts nodes, not columns, so where a site's alleles share a column it folds a little sooner than its columns need. A graph with walks folds to threads only from 50 bp, the size a host stops folding at as it zooms in, so a number from 1 to 49 folds nothing there and is named as a fallback, as 0 is on every graph and as `auto` is where it comes to under 50 bp in a figure with no host",
  'transform[].sites':
    "the fold's sites left open: `open` keeps a node for each allele of every site, or a list of the sites by span, one that spans no site the fold made named as a fallback, as either is on a graph without walks",
  'transform[].sites[].leaves':
    'the reference position where a site left open leaves the reference',
  'transform[].sites[].rejoins':
    'the reference position where it rejoins the reference',
  'layout.mode':
    "the layout: `force`, force-directed; `anchored`, x reference bp, a row per stable rank; `ordered`, x reference order; `samplerows`, a row per assembly; `walkrows`, a bar per haplotype; `tubemap`, sequenceTubeMap's tubes through boxed nodes; `tubemapref`, the tube map at reference bp",
  'layout.engine':
    "the force engine: `stress`, which holds the reference straight, or `fmmm`, Bandage's, which bends it. Unset, `stress` where the graph has a reference that passes no segment twice, else `fmmm`",
  'layout.quality': "FMMM's iteration budget, fastest to best",
  'layout.spread':
    'how far the force layout opens a bubble: `auto` draws nodes proportional to bp, `open` gives every allele a drawn length and `wide` a longer one, `compress` pulls node lengths toward the mean',
  'layout.spacing': 'the length of links, as a multiple of the default',
  'layout.separation':
    'the gap between disconnected parts of the graph, as a multiple of the default',
  'layout.along':
    'the walk the layout is drawn along, named as `data.reference` names its own, which it is by default; it moves nodes only, so specs that differ in their reference or genes but state one `along` share one layout. It moves no node of a graph whose segments carry `SN`, `SO` and `SR` tags, and a walk the layout does not follow is named as a fallback',
  'layout.linear':
    'passes the force engine its linear-layout option, and draws strand arrows only where a layout unit is over 1 px, where they otherwise draw from 0.45 px',
  'resolve.scale.strokeWidth':
    'whether nodes and links by walks share one width scale',
  'resolve.scale.color':
    '`independent` gives each lifted walk a colour family of its own; `shared` puts every lifted walk on one scale, by `walk` where several are lifted and `progress` where one is',
  'nodes.encoding.color':
    "the nodes' colour, by `node`, `order`, `depth`, `length`, `rank`, `position`, `frequency` or a `data.nodes` column; unset, by `position` on an anchored graph and `#3498db` on any other, and one colour for a tube map's boxes",
  'nodes.encoding.strokeWidth':
    "a node's width as a line, as wide as the walks through it by default; 2 to 7 px where the spec folds walks to threads, states no node width, and the graph has walks and no depth tags. Not drawn under `tubemap` and `tubemapref`, and named as a fallback there",
  'nodes.encoding.width':
    "a tube map box's length along the map, by its node's `length` on a `log` scale, a `linear` one, whose `domain` of `[0, bp]` maps to its `range` of `[0, px]` and is 100 bp a character unset, or an `identity` one, a base a character; or a px `value` for every box. Not drawn under any other mode, and named as a fallback there",
  'nodes.encoding.opacity':
    'fades nodes: by `lifted`, what no lifted walk takes; by another field, from the bottom of the range at its least; `null` fades nothing, a lift included',
  'links.show': 'draws the links',
  'links.arrows.show':
    'draws an arrowhead on each link that goes back along the reference or turns strand, and in a graph with no reference on every link with room for one. `false` draws none on any link; the rail over an inversion keeps its own',
  'links.arrows.every':
    'draws an arrowhead on every link with room for one, once zoomed in far enough for heads',
  'links.encoding.color': "the links' colour; grey unset",
  'links.encoding.strokeWidth':
    "a link's width, one width for every link and skip by default. By `depth`, or where only a `scale` is stated, it is as wide as the walks that take it, over the nodes' domain under `resolve.scale.strokeWidth: shared`; its `range` is its own, and the key gives links a row of their own where it differs from the nodes'",
  'links.encoding.opacity':
    'fades links by a field, or all to a `value`; full ink unset',
  'deletions.show':
    'draws the links that skip reference sequence; `false` leaves them out except where one is the only connection between its ends',
  'deletions.encoding.strokeWidth':
    "the width of a skip's dots; unset, as wide as its link, and at least 2 px where every link is one width",
  'bubbles.show': 'marks each bubble with a halo over its nodes and a name',
  'paths.show': 'draws each path in a colour of its own, for up to 16 paths',
  'ends.show':
    "an arrow tip where a line's sequence continues outside the region",
  'strip.show': 'the reference strip over a drawing in a linear view',
  'strip.collapsed':
    "draws every block on the reference strip in one band, as a feature track's records.collapsed packs features onto one row; false, the default, alternates touching blocks between two tiers while the blocks on screen are wide enough to read one by one",
  'strip.walks.show':
    "a row per lifted walk on the reference strip, in its lane's colours and pale where the walk skips the segment, or under `threads.mark: line` a line per lifted walk under the band, labelled at its left end; false draws the band alone in the nodes' own colours, as where the lifted walks visit every segment their rows or lines would add nothing the key does not say",
  'axis.show':
    'a scale bar at the lower right, on a layout whose x is reference bp',
  'axis.ticks.show':
    "coordinate ticks along the reference's own nodes, each a short tick across the reference where its bp lies and the coordinate written as a genome browser's ruler writes it, on the side clear of other nodes where one is; on any layout that draws nodes. Unset, shown where `axis.ticks.interval` is stated",
  'axis.ticks.interval':
    "the bp between ticks, which shows them unless `axis.ticks.show` is false; unset, a ruler's interval of 1, 2 or 5 times a power of ten that puts 3 to 8 ticks over the region",
  'genes.show': 'draws the genes `genes.data` names',
  'genes.copies':
    "the copies of a gene whose exons are outlined: `all`, every copy, the reference's and each haplotype's on its own nodes, as on a loop off the reference; or `reference`, the reference's alone, so such a loop is not outlined. A copy left unoutlined keeps its hover",
  'genes.encoding.color':
    "each gene's colour, by `gene`, its name, or an attribute of its row in a GFF3 or GTF file, on an `ordinal` scale unset. Gold outlines with the channel unset, and for a gene whose value `scale.domain` leaves out where `scale.unknown` is unset. A `range`, or a `linear`, `log` or `sqrt` scale, with no domain stated colours no gene and is named as a fallback, as its colours would follow the genes loaded. A gene's stretch of node is filled with its colour inside a darker outline where that hides nothing: the nodes are one colour by `value`, or it lies on the reference under `field: 'rank'`, with no node opacity by a field, no `paths.show` and no walk lifted as a `lane`. Elsewhere the outline alone takes the colour. Where two genes overlap, the shorter exon lies over the longer",
  'genes.encoding.strokeWidth':
    "the px width of each exon outline's line; the box it draws round its stretch of node stays clear of the node's ink",
  'genes.encoding.opacity':
    'the opacity of the exon outlines, from 0 to 1, so they recede behind the nodes and walks',
  'genes.data.url':
    'a GFF3, GTF or BED file or URL, plain, gzipped or bgzipped',
  'genes.data.index':
    "a bgzipped file's `.tbi` or `.csi`, with which only the graph's stretch of the reference is read",
  'genes.data.format.type':
    "the file's format, where its name or contents do not show it; `gff3` and `gtf` are read alike, so either names a GFF3 or a GTF file",
  'genes.data.names':
    'the genes drawn, by name as the file writes it, every one by default; a name no gene read has is named as a fallback',
  'genes.data.hubs': 'JBrowse `config.json` URLs a host reads genes from',
  'genes.data.assembly': 'the assembly a host reads genes for',
  'genes.data.contigs':
    'the gene source\'s name for each graph contig it names differently, such as `{ "chr6": "NC_000006.12" }`',
  'genes.data.track': 'the track a host reads genes from',
  'repeats.data.track':
    "the tandem repeat track GGV's walk rows measure between",
  'repeats.key': "the repeat array GGV's walk rows tile by",
  'sites.small.show':
    "draws every site however small; by default a site too small to see at the figure's scale is left out",
  'sites.encoding.strokeWidth':
    "a folded site's band: by `haplotypes`, as thick as every haplotype through it, or by `reaching`, as thick at each point as the haplotypes at least that long",
  'sites.encoding.lightness':
    'pales a band of one width past its shortest haplotypes; `legend.title` names the pale stretch in the key, and `null` draws the band one ink throughout. A band by `reaching` steps down in width, so its lightness is named as a fallback',
  'sites.ticks.show': "a tick across a band at each haplotype's length",
  'threads.reversed':
    'how a lit thread shows a run of reference nodes it reads the other way. `step`, the default under the `stress` engine, lifts it off the band over the run, at the length the run is drawn, with a few heads on every lit thread for the way each runs. It does so where the layout holds the reference straight; where the layout bends it (FMMM), over a contig lying the other way, and over a run with no clear side, the lane keeps its heads there as under `heads`, and a `step-undrawn` fallback says so where the spec states `step`. `heads`, the default in every other layout, puts heads on its lane there',
  'threads.mark':
    "how a lifted walk is drawn along the nodes it visits. `lane` (the default) draws it in its colour in place of them, as wide as the node shared among the walks on it, and greys what no lifted walk takes. `line` draws it as a thin line in its colour, cased in the paper's colour so it reads over any node, over the nodes, side by side with the other lifted walks where they share a node and peeling off with it where it leaves the reference, while the reference's nodes and links keep their own colours and widths, so `nodes.encoding.color` still shows under it. A node off the reference is drawn thin and light grey, so the line shows inside it, and thinner and paler where no lifted walk takes it, so other haplotypes' variants recede; the reference strip writes each walk's label at the left end of its line. A thread of passes is a line either way; a counted thread's count then sets only where its line lies",
  'threads.encoding.strokeWidth':
    "a lifted walk's thread's width: on a `log` scale 4.5 px plus 1 px per e-fold of haplotypes; on a `linear` scale its share of the haplotypes, 12 px for all, on a folded graph. A channel stating a `scale` alone is by `count`, on the default `log` scale unless it names a type. Lanes are laid side by side at these widths, so one never covers its neighbour; a thread of passes keeps its own",
  'tubes.stat':
    "`identity` draws a tube per walk, `route` one per route, split by the tubes' colour field",
  'tubes.sort': 'orders tubes by route without merging them',
  'tubes.arrows.show':
    'arrowheads along each stretch a walk runs right to left through a box',
  'tubes.encoding.color':
    "the tubes' colour, by `walk`, `sample`, `haplotype`, `count` or a `data.samples` column; the walks' colours unset",
  'tubes.encoding.strokeWidth':
    "a tube's width: a px `value` for every tube, or by `count`, the walks a tube stands for. On a `linear` scale its `domain` of `[0, walks]` maps to its `range` of `[0, px]`, unset one walk to 15 px or less, as many tubes need; on a `log` one a tube is (ln n + 1) × 4 px, and `invalid` px where it states no count, as every tube does but under `tubes.stat: route`",
  'walks[].name':
    "the walk lifted, in full, by one of its pieces or by the start of one walk's name up to a `#`, as `HG00097#1`, the rule every key that names a walk reads by; a name that begins several walks, or none, lifts nothing and is named as a fallback, as a walk named twice is",
  'walks[].label':
    "the walk's name as a reader sees it, in its key entry, the reference strip under `threads.mark` `line`, a loop's names and its copy of a gene's name, in its hover where the reference names the gene, its case aside, and on the drawing otherwise; unset, the walk is named by its walk name, and on the strip by its sample",
  'walks[].encoding.color':
    "the walk's colour; unset, each walk takes a colour family of its own. Its scheme is a walk family, or `rainbow` beside `position` alone",
  'walks[].passes[].pass':
    'a pass core finds, by number from 0; a list names passes by span or by number, not both, and each number once, and a number past the passes the walk makes is named as a fallback',
  'walks[].passes[].name': "the pass's name, which a pass by number must state",
  'walks[].passes[].start':
    'the start of a pass named by its span, for a graph whose repeat copies are nodes of their own',
  'walks[].passes[].end':
    'its end; a span that takes no step of the walk is named as a fallback, and draws nothing, takes no colour of the palette and no row of the pass table',
  'rows.show': 'walk rows under a node layout, one bar per haplotype',
  'rows.kept':
    "the rows shown, in order: each a sample, wider than a walk's name, for every haplotype of it, a `sample#haplotype`, or a walk as `walks[].name` names one, for its haplotype's row; `lifted` stands for the lifted walks' haplotypes, and a name no walk bears is named as a fallback",
  'rows.sort': 'stacks each row under the one it shares the most sequence with',
  'rows.align':
    'slides each row to line up what it shares with the row above, in the walk rows layout, where every bar starts at one x',
  'rows.ribbons.show':
    'joins each row to the next where they walk the same nodes, blue where one walks them backwards and salmon elsewhere',
  'rows.blocks.show':
    'letters the blocks of nodes off the reference that two or more rows walk',
  'labels.lengths.show':
    "writes every node's length on it, every skip's, and every loop's that `labels.loops.show` writes; `false` writes only a placeholder's, and of a loop or a skip only how many haplotypes have it",
  'labels.repeats.show': "GGV's names over collapsed sites, by repeat family",
  'labels.haplotypes.show':
    'writes after a size how many of the haplotypes drawn have it, where some lack it, as `skips 94.2 kb, 373 hap.`, and the count alone on a loop or a skip where `labels.lengths.show` is `false`. Unset, `true` on a graph folded to threads, whose loops and skips each stand for some of its haplotypes, else `false`',
  'labels.carriers.show':
    'writes after the name of a gene on a loop off the reference how many haplotypes take the loop, as `GSTT1, 215 hap.`, or where not each of those read has the gene there, how many do, as `FCGR3B, 43 of 82 hap.`; `false` writes the name alone',
  'labels.loops.show':
    'writes each loop off the reference its length, or how many haplotypes have it alone where `labels.lengths.show` is `false`; `false` writes nothing on a loop',
  'labels.loops.field':
    "writes before each loop's length the names of the walks stepping on exactly its nodes, by `walk`, `sample` or `haplotype`; a folded thread, or a walk whose run of nodes is drawn merged into the loop, is counted as similar, never named",
  'labels.loops.encoding.color':
    "the colour a loop's names are written in: a `value`, a colour as `#rrggbb`, `rgb()` or `hsl()`; or a `field`, `walk`, `sample` or `haplotype`, which writes them in the colour the nodes take that only walks of the loop's one value of it step on, where `nodes.encoding.color.field` is that field. By default `labels.loops.field` where the nodes are coloured by it. A loop whose walks have several values, or with no node so coloured, is named in the lengths' ink",
  'labels.loops.max':
    'the most names a loop writes before counting the rest as `+N`; 3 by default',
  'labels.reference.field':
    "names the reference in the key by its sample or by its walk; by default its sample and contig, such as `GRCh38 chr6`. Under `threads.mark: line` it names the reference strip's band too, by default by its sample alone, and not at all where the reference's walk names none. Stated beside `labels.reference.value`, it is refused",
  'labels.reference.value':
    "the reference's name in the key, such as `hg38 chr6`, and under `threads.mark: line` at the left end of the reference strip's band, in dark grey over a box of the paper's colour as each lifted walk's label is written on its line",
  'labels.nodes.field':
    "writes each node its value of this field on it, such as a `data.nodes` column of names, at its middle or a quarter of the way from either end; a node with no value is left unnamed, and so is one whose name would cover a longer node's or another label",
  'facet.field':
    'a panel per `walk`, in the order `walks` names them, or by `sample` a row per sample and a column per haplotype, under a node layout; a section per value of a `data.samples` column under a row layout, which a host draws',
  'facet.columns': 'panels across; fitted unset',
  'facet.sort':
    'the panels to put first, in order: each a walk as `walks[].name` names one, or under `sample` a sample; a name no panel has is named as a fallback',
  'legend.show': 'draws the key',
  'legend.placement':
    "lines the key above the drawing, or lays it over the drawing's top left; `corner` lays it over a host's drawing in the first corner its ink leaves clear, bottom right first, with the fit as it is with no key, and lines it above a figure's drawing as `column` does",
  'legend.compact': 'lays the key in two lines where it can',
  'legend.counts':
    "keys counts: a lifted thread's count line, the width entry and the count of folded sites; false keys a lifted thread whose colour is one value only by that colour's `legend.title`, one entry per colour and title drawn, as a host that names its own rows states it",
  hover:
    'what the pointer lights: `off` nothing, `nodes` a hovered node, `everything` its links too',
  frame:
    "what the drawing is fitted to: `cut`, the region read; `drawing`, what is drawn; `view`, a host's pane, which a figure draws only at the transform a host passes as `view`",
  extent:
    "how much of the cut a host's pane draws: the whole stretch `fetched`, or only what branches inside the `view`",
}

export const CHANNEL_KEYS: Readonly<Record<string, string>> = {
  field:
    "the column of the graph's tables the channel maps through its scale, each measured as [Fields](#fields) says; a channel holds a field or a value, not both",
  value: 'one colour or amount for every mark',
  'scale.type':
    "how a value meets the range: `ordinal` gives each value of the domain an entry of the range in turn; `linear`, `log` and `sqrt` run between the range's two ends; `threshold` gives each interval between the domain's cuts an entry. Unset, `ordinal` for `node`, `from`, `to`, `walk`, `sample`, `haplotype`, a `data.nodes` column of text and any field of a gene, else `linear`. `sqrt` centres its default domain on the length-weighted mean depth; `identity` paints each value as the colour it names, or draws it as the px it is",
  'scale.domain':
    "an ordinal scale's values, a threshold scale's cuts, or a continuous scale's ends; numbers on every scale but an ordinal one, and above 0 under `log`",
  'scale.domainMin':
    "a continuous domain's bottom; unset, measured on the graph, and `data.region` under `position`. Above 0 under `log`, where the least value above 0 is measured and a value of 0 or less draws at the bottom of the range",
  'scale.domainMax': "a continuous domain's top",
  'scale.domainMid': "the value a ramp's middle stop sits at",
  'scale.reverse': 'turns the range round',
  'scale.names': "names the domain's values in order, in the key",
  'scale.scheme':
    "a colour scale's palette: `rainbow`, the reference ramp; `wheel`, the hue circle by load order; `random`, a hue hashed from each value; `rank`, `depth` and `length`; or a walk family, each a ramp from light to dark: `grey`, grey to black; `blue`, cyan to navy; `red`, yellow to red; `purple`, pink to plum; `green`, lime to forest green; `orange`, peach to rust. Unset, a node colour takes its field's: `node` `random`, `order` `wheel`, `depth` `depth`, `length` `length`, `rank` `rank`, `position` `rainbow`; a link colour by `depth` `depth`, by `skipped` `length`, on an ordinal scale `random`; a gene's colour on an ordinal scale `random`",
  'scale.scheme.name': 'the scheme, where it is stated as an object',
  'scale.scheme.extent': 'the part of the scheme taken, from 0 to 1',
  'scale.range':
    'what the domain maps to: colours, px or shares of full ink; a stated colour range wins over `scheme`, and a width range stated wide to thin draws the least value widest. Amounts under a `linear`, `log` or `sqrt` scale are its two ends. A `domain` and `range` of `tubes.encoding.strokeWidth` and `nodes.encoding.width` each start at 0, and only a `linear` scale reads them',
  'scale.rangeMin':
    "a thread width's thin end alone, in px, under the wide end the graph's haplotypes set, so a row of few haplotypes shows beside the reference's lane, wider than its share",

  'scale.unknown': 'a value outside the domain',
  'scale.invalid':
    'a mark the field has no value for: unset, charcoal off the reference under `position`, grey unranked under `rank`, full width without a frequency',
  'scale.clamp': 'holds a value past the domain at its end',
  'legend.title': "names the channel's one key entry, or heads its several",
  'legend.invalid':
    "names the key's row for what the field has no value for, `no rank` and the like unset",
  'legend.descending': "lists the key's entries highest first",
}

export const FIELD_KINDS: Readonly<Record<string, string>> = {
  'Nodes: node': "the node's id: its name and the strand it is drawn in",
  'Nodes: order': 'its place in the order the graph lists its nodes, from 0',
  'Nodes: depth':
    'the passes the walks make through it, a walk that passes twice counted twice, or the depth its tags state; on a graph folded to threads, its haplotypes',
  'Nodes: haplotypes':
    'the haplotypes whose walks pass it, each counted once however often it passes; none in a graph without walks',
  'Nodes: length': 'its length in bp',
  'Nodes: rank':
    'its stable rank, 0 on the reference: as an `SR` tag states it, or, on a graph anchored by its reference walk, 0 where that walk steps on it; a graph nothing anchors has none',
  'Nodes: position':
    'the reference bp of its middle; a node off the reference has none',
  'Nodes: frequency':
    'the share of the haplotypes that pass it, `haplotypes` over all the haplotypes of the graph, never above 1; its `AF` tag or its `data.frequencies` entry stands in its place, as stated',
  'Nodes: lifted':
    '1 where a lifted walk takes it or no walk is lifted, else 0',
  'Nodes: walk':
    'the walk stepping on it where only one does; none where several walks or none do, or the cut did not load every step of every walk',
  'Nodes: sample':
    "the sample of the walks stepping on it where they all have one, as on a loop one sample's haplotypes alone take, a walk's sample being its W line's or its PanSN name's, never a generic one such as `_gbwt_ref`; none where walks of several samples or none do, a walk states no sample, a folded thread names fewer haplotypes than it holds, or the cut did not load every step of every walk",
  'Nodes: haplotype':
    'the `sample#haplotype` of the walks stepping on it where they all have one, read as `sample` is; none where several haplotypes or none do, or a walk states none',
  'Nodes: data.nodes':
    "the node's value in that column of the node table: a number where every value in the column is one, as a score is, so its scale is `linear` unset, else text, `ordinal` unset",
  'Links: from': 'the node it leaves',
  'Links: to': 'the node it enters',
  'Links: depth':
    'the steps the walks take along it, a walk that crosses twice counted twice; on a graph folded to threads, its haplotypes',
  'Links: haplotypes':
    'the haplotypes whose walks take it, each counted once; none in a graph without walks',
  'Links: skipped': 'the reference bp it skips, 0 where it skips none',
  'Lanes: walk': "the lifted walk's name",
  'Lanes: pass': 'which of its passes through a repeat the walk is on, from 0',
  'Lanes: progress':
    "how far along the walk the step lies: where `data.region` is stated, along the walk's stretch across it, from where it enters the region on a reference node to where it leaves it, so the ramp spans the region however far a cut runs past it",
  'Lanes: position': 'the reference bp the step lies at',
  'Sites: reaching':
    'at each point along a site, the haplotypes whose allele is at least that long',
  'Sites: haplotypes': 'every haplotype through the site',
  'Threads: count': 'the haplotypes a thread stands for',
  'Genes: gene': "the gene's name, or its `gene` attribute where it has one",
  'Genes: genes.data':
    "the attribute of that name on the gene's own row of a GFF3 or GTF file, or what a host reads off its track",
  'Rows and tubes: walk': "the walk's name",
  'Rows and tubes: sample': "the walk's sample, as its PanSN name gives it",
  'Rows and tubes: haplotype': "the walk's `sample#haplotype`",
  'Rows and tubes: count': 'the walks a tube stands for',
  'Rows and tubes: data.samples':
    "the value in that column of the sample table for the walk's sample",
}

export const FALLBACK_KINDS: Readonly<Record<FallbackCode, string>> = {
  'color-default':
    '`nodes.encoding.color` left unset: by `position` on an anchored graph, one colour on any other',
  'walk-unmatched':
    'a name no walk has, under `walks[].name`, `layout.along` or `data.reference`',
  'walk-ambiguous': 'a `walks[].name` that begins several walks',
  'anchored-by-tags':
    "a `data.reference` or `layout.along` other than the walk a graph's `SN` tags place its segments on",
  'haplotype-unmatched':
    'a `rows.kept` or `data.haplotypes` name no walk of the graph bears',
  'panel-unmatched': 'a `facet.sort` name no panel has',
  'segment-unmatched':
    '`data.frequencies` for segments the graph does not hold',
  'site-unmatched':
    "a fold step's `sites` span the fold made no site at, or its `sites` on a graph without walks",
  'pass-unmatched':
    'a `walks[].passes[].pass` past the passes the walk makes, or a pass by span that takes no step of the walk',
  'gene-unmatched': 'a `genes.data.names` name no gene read has',
  'overlaps-ignored':
    'a graph whose walks cross links with an overlap, as `L a + b + 55M` states: the shared sequence counts twice in lengths and positions along those walks',
  'fold-nothing':
    'a fold step that folds nothing: a graph with no reference walk, a threshold of 0, one under the 50 bp walks fold from, or in a figure with no host `auto` where it comes to under 50 bp; or an unroll step on a graph with reads',
  'column-unheld':
    'a node field no node of `data.nodes` has, or a `genes.encoding.color.field` no gene read has',
  'walks-unloaded':
    'a node field of the one walk, sample or haplotype stepping on a node, on a cut that did not load every step of every walk',
  'column-shadowed':
    "a column of `data.nodes` named as one of the grammar's node fields, which stands in for it in a channel and the node tables",
  'no-walks': 'widths by walks in a graph without walks',
  'no-depth': 'widths by depth where no node has any',
  'passes-uncounted':
    'widths by walks where nodes read as length only hide passes',
  'paths-uncoloured':
    '`paths.show` with no paths, or more than a drawing can tell apart',
  'widths-uncounted':
    'site bands by `reaching` where node widths count no haplotypes',
  'graph-unfolded':
    'thread widths as a share of the haplotypes on a graph not folded',
  'mode-unavailable':
    'a `layout.mode` that cannot lay out this graph, as `anchored` one with no reference or one whose reference lies on more than one contig: laid out by force',
  'step-undrawn':
    '`threads.reversed: "step"` where a run read backwards gets no step: under FMMM, over a run with no clear side or drawn too short, or on a contig lying the other way. Its lane keeps the heads `heads` draws',
  'mode-inapplicable':
    "another layout mode's key: `tubes` and `nodes.encoding.width` outside a tube map; `nodes.encoding.strokeWidth`, `paths.show` and `deletions` under one or under walk rows",
  'engine-inapplicable':
    "a force engine's key, `layout.engine`, `quality`, `spread`, `spacing` or `separation`, under a mode that lays the graph out itself, or `layout.quality` under `stress`",
  'needs-fold':
    '`sites.encoding`, `sites.ticks`, or `threads.encoding` with a walk lifted, where `transform` has no fold step',
  'needs-field':
    '`facet.columns` or `facet.sort` without `facet.field`, `facet.columns` by `sample`, or a channel\'s `scale` where the channel maps no field: beside its `value`, or where it states neither and has no field unset; and `resolve.scale.strokeWidth: "independent"` where links are one width',
  'needs-plain-band':
    '`sites.encoding.lightness` where `sites.encoding.strokeWidth` is by `reaching`, which steps a band down in width where a plain band pales',
  'needs-walks':
    'a `facet.field` of `walk` or `sample` with fewer than two lifted walks, and `resolve.scale.color: "shared"` or `threads` with none',
  'needs-pass-color': '`walks[].passes` on a walk not coloured by `pass`',
  'needs-ordinal-scale': '`scale.unknown` on a scale that is not ordinal',
  'needs-reference':
    '`links.arrows.every` on a graph with no reference, where every link has a head already',
  'needs-reference-axis': '`axis.show` on a layout whose x is not reference bp',
  'needs-view': '`frame: "view"` in a figure handed no view transform',
  'needs-walk-rows':
    'a sample table column as `facet.field` in a figure that draws nodes',
  'log-from-zero':
    'a `log` scale on a walk coloured by `progress`, which runs from 0 where a log scale cannot start: one colour',
  'needs-genes': '`genes.data.names` in a figure handed no genes',
  'needs-domain':
    'a `threshold` scale that states no `domain` to cut at, and `scale.unknown`, or `scale.names` of a node or link colour, on an ordinal colour scale that states none',
  'scale-unread':
    'a scale key its scale type does not read: `domainMin`, `domainMax`, `domainMid`, `reverse` or `clamp` on an ordinal, threshold or identity scale, and `domain`, `range` and `scheme` on an identity one; for the widths a tube map draws, `domain` or `range` off a linear scale and `invalid` on one',
  'lifted-over':
    'what a lift draws over: the `scale` and `legend` of a `nodes.encoding.color` not by `position`, `nodes.encoding.opacity` by a field other than `lifted`, `labels.haplotypes.show` on a graph not folded and `deletions.encoding` on a folded one',
  'key-shared':
    'a link width\'s `legend` or `scale.names` where links are keyed with the nodes under `resolve.scale.strokeWidth: "shared"`',
  'not-shown':
    "a key of a part that is off: `rows.kept`, `sort`, `ribbons` or `blocks` without `rows.show`; and where its part's `show` is false, `axis.ticks.interval`, `genes.copies`, `genes.encoding`, `genes.data.names`, `deletions.encoding` or a key of the legend's",
  'walk-repeated': 'a walk `walks` names twice',
  'color-shared': 'a walk\'s own colour under `resolve.scale.color: "shared"`',
  'host-drawn':
    "a key a host's pane draws or its adapter reads, stated to `bandage-figure`, which has neither: `hover`, `extent`, `heightMode`, `strip.show`, `data.hops`, `data.resolution`, `data.samples`, `genes.data.hubs` and the rest of [its list](cli.md)",
  'source-inapplicable':
    'a `data` key that picks what another kind of source reads, stated to `bandage-figure`: `data.index`, `context` or `limits` beside a GFA file, which is read whole, `data.links` or `data.unabridged` beside anything but a walk file, `data.snarls` beside anything but a gbz-base database',
}

export const MARK_KINDS: Readonly<
  Record<NodeMark | LinkMark | ArrowMark | TipMark, string>
> = {
  node: "a node, by the nodes' encoding",
  link: "a link, by the links' encoding",
  deletion: 'a link that skips reference sequence, by the `deletions` encoding',
  run: "a node or link in a run through folded sites, at the run's width",
  placeholder: 'a node standing for sequence not loaded',
  skip: "a skip that runs past the region's edge, raised where the drawing ends, at its link's width",
  lane: "a lifted walk's lane",
  site: "a folded site's band",
  tick: 'a tick across a band or lane',
  stripe: "a path's stripe, under `paths.show`",
  tip: "a line end's tip",
}
