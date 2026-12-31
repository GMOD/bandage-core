# Drawing reference

For apps that draw with bandage-core on a canvas or export what their pane
shows, and for reading walk rows. [API](api.md) lists the main exports.

## Fitting a drawing to a pane

![Pane size goes to forceLayout, via fitBesideKey when a key sits on the right. A whole drawing is placed with fitTransform; a track panning across a cut uses cutScale, then followTransform, then trackFit](../img/drawing_fit.svg)

- Pass `forceLayout` the pane size you will give `fitTransform`. Some spacing is
  set in px at that size, so the same size always gives the same layout. With no
  size, it uses the default figure width and a JBrowse track's default height
- The stress engine lays the reference straight, arches skips over it and hangs
  everything else below it, each loop as long as the same bases of the
  reference. `forceLayout` tells it how far apart two lines read as two at that
  size (`laneGap`), and lays the graph out again where deep loops shrink the
  drawing by a fifth or more. A piece that would lie in the reference's ink is
  moved clear of it (`clearOfReference`). FMMM bends the reference. It lays out
  only variants that reach 80 px or more along the reference at that size;
  smaller ones are hung on the curve it drew (`twoScaleLayout`), and what is
  small beside a big loop is hung on that loop. Of up to eight drawings it keeps
  the one with the fewest crossings. A reference that passes a segment twice is
  laid out whole, once
- If your key runs down the pane's right edge, take the size from `fitBesideKey`
  (the pane minus the key's column) and pass it to both `fitTransform` and
  `forceLayout`. Nothing is then drawn or labelled under the key

### A track that pans across a larger cut

When a track loads more graph than its window shows, place the drawing with
`cutScale` and `followTransform` instead of `fitTransform`.

- `cutScale` picks one scale for every window of the view's width in the cut, so
  panning never rescales. It depends on the width, not the position
- `followTransform` only translates: the window's reference lines up with its bp
  across the pane, and never slides past the pane's edges
- `referenceProfile` gives the drawn reference in bp order; `shownBounds` gives
  what any window can show

### Track height (`trackFit`)

`trackScale` picks the scale for each. `fit` and `grow` fit the cut's counted
nodes (`countedNodes`, which `shownBounds` measures): the reference over the cut
and what hangs off it there, less departure tails and nodes that hang by one end
(`oneEnded`). Those may run past the top or bottom.

- `fit` (`DEFAULT_TRACK_FIT`): the counted nodes fit the pane's height
  (`cutScale`)
- `grow`: they fit your cap (`cutScale` with the cap as the height), and the
  pane grows to hold them (`grownHeight`). The scale never reads the grown
  height, but the height follows each cut
- `fixed`: the reference fits the pane's height (`referenceScale`).
  `windowTranslateY` keeps the window's reference in view (`referenceReach`),
  and what hangs past the top or bottom is clipped. `clipsToReference` is true
  for this one only

## Links, skips and region edges

- A link leaves the reference on one side and rejoins it further along, so an
  arrowhead is drawn only on one that goes back or turns strand
  (`linksAgainstReference`), straight or through an unbranched chain. Not marked
  are the links the reference's own walk takes, one back to or from a node that
  walk passes more than once, a turn onto one it reads both ways, and one
  between two contigs. A head is drawn at any zoom, shrunk on a short link, and
  one stands for all that would end within `AGAINST_HEAD_CLEAR_PX` of it. A
  chain of such links gets one head per `LINK_HEAD_SPACING_PX`
- `links.arrows.every`, and any graph with no reference, draws heads on every
  link at least `MIN_LINK_HEADS` heads long on screen, from the zoom
  `MIN_ARROW_SCALE` sets. A simple one-way chain then gets one head per
  `LINK_HEAD_SPACING_PX`, so a run of heads doesn't read as a broken line.
  Branching links, skips and strand-flipping links always keep theirs
- `links.arrows.show: false` draws no head on any link. An inversion's rail
  keeps its chevrons
- While a walk is lifted no link draws an arrowhead, since the lanes take the
  link's stroke. The walks' own heads stay
- A skip whose route would lie over the nodes it skips (within
  `ALONG_STRETCH_PX`) is drawn as an arch instead
- A force layout lays a skip out as a node of its own. Where the reference it
  skips is under 9% of the reference drawn, the node is half as long as that
  reference, which draws as a ring on the skip. From 18% it is as long, so the
  two draw as a lens and the reference stays level (`routeShareOfSkip`)
- Under stress the reference stays straight, so a route as long as what it skips
  has no room to bow, and the engine arches it. Where a drawing still has one
  flat, a skip's route, or a padded allele with its feet, that lies flat on the
  chord between the facing ends of the reference nodes it leaves and rejoins is
  bent into an arch over the reference, a quarter of that chord high and at most
  150 px at the fit. Flat is off the chord by no more than a tenth of that arch
  and 8 px at the fit; a route the engine bows, as it bows a short skip, keeps
  its course, as does one whose arch would rise under 4 px. An allele arches
  only where it draws as a dot between its feet, its nodes over no more than a
  tenth of the chord, and no link joins it to a node neither its own nor the
  reference either side; one drawn as a bar keeps the lane `clearOfReference`
  sets it in (`archFlatRoutes`)
- An allele shorter than the reference it replaces is laid out as long as that
  reference, the difference drawn as a skip at each end (`paddedFeet`). Without
  walks, an allele is a group of nodes off the reference that two links join to
  it
- A skip a lifted walk takes arches clear of the lanes side by side there
  (`clearancePx`), less what the stretch it skips bows off it already, and is
  painted under the nodes (`under` on the stroke), so the lanes of the walks
  that have the stretch stay whole where the skip's cross them. Where the
  reference is level it is painted over them, to its own walk's lane: its arch
  rises steeply there, and under them it seemed to land on another walk's. Give
  `baseEdgeCurves` the same `laneBandOf` where a curve is worked out apart from
  the drawing, as a fit does
- Every skip is a row of round dots (`dotted` on the stroke), so it reads apart
  from a link, an inversion's rail and a thin node, each a line. The dots are 2
  px wide and 3 px apart (`SKIP_DOT_PX`, `SKIP_DOT_GAP_PX`), which still shows
  as dots in a figure at half its size, or as wide as their link where that is
  more or links are by a field. A stated `deletions.encoding.strokeWidth` is the
  width of the dots. They are drawn one by one, with one on each foot, so a
  canvas and a figure's SVG lay the same ones. A lifted walk's lane stays solid
  along a skip: it is one haplotype's line from end to end, and the key's arch
  is then solid too
- With walks a skip is an arch in link ink, painted over the nodes (`arch` on
  the stroke). Without walks it is in near-black ink, and
  `deletions.encoding.strokeWidth` sets the width of one long on screen
  (`longSkip`). The key's row is the skip's arch alone in the ink it is drawn
  in, `skips part of GRCh38 chr6`. It says what the link does, and no more
  ([Words](#words))
- A plain link has no key line. Its arrowhead does,
  `link runs against the reference`, or `link direction` where every link takes
  one
- A cut of an rGFA that follows links past its window takes in reference
  segments far along the reference without the reference between, joined only by
  the links that reached them. A force layout holds each such piece at its end
  of the reference with links only the engine sees, keeps its own links out of
  the engine, and draws its skips as flat-topped arches over what they skip
  (`heldApart`, `heldArches`)
- A reference node some walks read against the reference carries no mark of its
  own. The links that turn strand into and out of it are painted over the nodes
  with their heads, and a hover on the node names the haplotypes that read it so
  (`againstHoverText`). Where the layout holds the reference straight (stress,
  the anchored and ordered modes: `straightLayout`), such a link would lie along
  the stretch it turns over, unseen. Where the stretch lies along its chord and
  is drawn 12 px long or more (`TURN_MIN_PX`), its links draw as one rail: a
  level line along the band, 4 px clear of it (`TURN_RAIL_GAP_PX`), from the
  stretch's first base to its last, with a small open chevron at the end it is
  read towards and one each 60 px back from it, pointing against the reference,
  at any zoom. It is as wide as any link its walks make it, and takes a skip's
  ink in the same drawing (`turnRailInk`): near-black with no walks, a link's
  grey with them. On a cut whose fold picked the sites to draw, a rail over a
  small skip's arch stands 6 px clear of the arch's top (`TURN_ARCH_CLEAR_PX`).
  A hover on a link that turns strand says `inversion`, how many bp it turns and
  where (`turnedStretch`). An ordinary link between two nodes of the stretch
  draws no head, which would point along the reference right under the rail's.
  The rail touches the band nowhere. A line that leaves the band and comes back
  to it is a route, a skip's or an allele's, and an inversion is no route: it is
  the band's own nodes read the other way, which a mark laid along them says and
  a lane with sides to the band, which drew as a loop, did not. Every link that
  turns over one stretch shares its rail (`turnLanes`): a fold's inversion event
  names its two links, other links pair with the one whose span is closest to
  their own, and a link over nearly the same stretch as a rail joins it, as
  where an inversion's link out goes on to two nodes a bp apart. Rails over
  stretches that share reference nest as brackets do, the shorter stretch's the
  nearer the band and the longer's 9 px further (`TURN_LEVEL_PX`). Where a link
  also skips reference at the stretch's edge, more than 12 px of it, a low arch,
  a skip's mark, goes from the stretch's end to the node it joins, which the
  key's `skips part of` row names (`turnSkip`). The rail's chevrons are drawn
  once, by whichever of its links is drawn. A lit thread reads the stretch along
  the band, with its heads, or takes its step, and the rail is drawn behind it
  as every link it leaves is, unless a step stands for it. Each rail is named
  over its middle, or over a quarter of it or past an end where that is taken,
  with its length and who carries it: `inversion, 86 kb, 1 of 8 hap.`, the
  haplotypes that read at least half of the stretch backwards, of those shown
  aside from the reference with a walk across it, where a fold counts them;
  `inversion, 3 hap.` where the walks give the first number alone; and the word
  `inversion` where they give neither, where the rail shares reference with
  another, since a count beside one of two rails that overlap could be read of
  either, or where neither the links into the stretch nor those out of it are
  taken by as many haplotypes as read it backwards (`backwardsReaders`). An
  inversion with an end past the window has its rail on past the end of the
  drawing on that side, by the room a fit leaves there, or to the bp it ends at
  where x is bp (the anchored modes). Every rail gives the length of its whole
  stretch, `inversion, 10.9 Mb, 3 hap.`, as a skip gives its own, and so does a
  loop of FMMM's. One that shows less than its whole stretch is named over the
  part in view. The names of rails take their places before any length does, the
  longest rail's first (`layoutLabels`), so a whole chromosome's rails are named
  wherever there is room. Where `labels.lengths.show` is false, which writes no
  number on the drawing, a rail is named by the word alone. The key's row,
  `inversion`, its swatch the band with the rail and its head, shows wherever a
  rail or a step is drawn. FMMM bends the stretch away from the links, which
  keep their course there at any zoom, with no key row (`liftTurns`)
- With walks, a skip or padded arm short on screen is a low arch over its feet,
  no wider than its chord and no higher than it is long. Where its span is under
  `SKIP_LEVEL_PX` or three times its stroke, it draws as the plain link it is,
  under the nodes, so the path its walks take, and an allele they carry, stays
  joined to the reference ([Small sites](#small-sites))

## Line ends

A line whose sequence goes on outside the loaded region ends in a small open
arrow tip in the line's own colour. The key draws the tip on a line leaving a
reference node, `continues outside the region`. It is drawn only where the
loaded data shows the sequence goes on: a haplotype that leaves or rejoins the
reference outside the region, or the reference itself where the file holds more
of it. Other line ends just stop. `ends: { show: false }` in the spec turns the
tips off.

## The edge of the region

A drawing ends where its haplotypes were all read. A walk file is read for the
region with 1 kb past each end, and a haplotype that turns out of it is followed
further: at RHD nine of 464 are read 16 kb past the rest. None of that is drawn,
since the reference there would look as if nearly everyone lacked it. A graph
without walks ends at `data.region` itself. `data.context` states the bp to keep
past each end.

What goes on past the edge says so:

- A skip with one end outside rises from the end inside and never comes down.
  Its label gives all it skips, `skips 86 kb`
- An allele with one end outside ends in the open tip. One too small to draw is
  the skip it leaves
- An inversion's arrow runs on past the end of the reference

A pane that shows part of a drawing, as a genome browser's track does, says the
same of a skip whose line runs out of it (`skipsPastPane`, `viewEdges.ts`): an
open tip where it leaves, and `skips 13.6 kb`, all of it, over the part in view.
Both places are continuous in the pan, so neither jumps from one frame to the
next. An inversion's name stands over the part of its arrow in view, in fewer
words where an arch comes down over it, and never beside it.

Inside the edge every node keeps its length, its place and its counts
(`cutAtRegion`,
[ADR-014](../agent-docs/architecture-decision-records/adr-014-a-drawing-ends-where-its-haplotypes-were-read.md)).

## What the haplotypes have (`haplotypeStructures`)

Every other drawing here shows a graph. This one shows what the haplotypes of a
region carry, for a reader who wants the finding rather than the shape: at RHD,
`86 of 463 · 19% · skips 70.3 kb · skips RHD`.
[`bandage-haplotypes`](cli.md#bandage-haplotypes) draws it from the command
line.

```ts
import {
  haplotypeStructures,
  haplotypeStructuresSvg,
} from '@jbrowse/bandage-core'

const structures = haplotypeStructures(graph, 1000)
if (!structures) {
  throw new Error('the graph has no reference walk')
}
const svg = haplotypeStructuresSvg(structures, genes, { title: 'RHD' })
```

- `graph` is the graph as loaded, not one `foldThreads` has folded, which does
  not keep a haplotype's length
- `1000` is the smallest difference to report, in bp. Smaller ones are left out,
  and two haplotypes whose variants differ by less have the same variant
- `genes` are all of the reference's, as `genesFromText` reads them. Those of
  other chromosomes are not drawn, but tell a gene the reference lacks from one
  it has elsewhere

`structures.variants` has each difference from the reference once, the most
carried first, with its `haplotypeNames`. `structureVariantText(variant)` is
what it does and its size in words, such as `skips 70.3 kb`. In numbers, what it
adds is its `insertedBp`, what it skips its `deletedBp`, and an inversion's
size, which has neither, its `end - start`. `structures.combinations` has each
set of variants found together, as `variantIndexes` into that list. Positions
are 0-based and half-open.

### Reading the figure

- **Copies**, at the top, is the answer for a gene whose number varies: at AMY1,
  `GRCh38 has 3. Of the 456 haplotypes annotated, 52 have 1, 19 have 2, 232 have 3`
  and so on. It has the genes that more than one haplotype in 20 has another
  number of, at most four, and needs `haplotypeGenes`. Only copies inside the
  region are counted. For a repeat inside a gene it has the repeat's length and
  number instead: at LPA,
  `a repeat of 5.5 kb inside it, of which there are 5 fewer to 26 more than in GRCh38`
- The line under a gene's is of samples, which is what a test of a person finds:
  at RHD,
  `Of 231 samples with both haplotypes here, added together, 12 have none, 62 have 1, 156 have 2, 1 unclear`.
  A sample is in it where the graph has two or more haplotypes of it here and
  each is counted and annotated, so a man's one X is not
- `390 have none here, though 84 of those have it elsewhere` is a gene some have
  past the region, which a wider region would count
- The haplotypes come next, a row for each combination, and then the variants
  one by one. Where no haplotype has two, one table says both
- The names of a row's haplotypes are in the SVG `title` of their number, which
  a browser shows on hover, and under the number where they are one or two
- `same length overall` is followed by what cancels out:
  `skips 94.2 kb, adds 94.1 kb`. `still has 3 AMY1A/AMY1B/AMY1C` is said where a
  gene is skipped in one place and added at another
- What is **skipped** is a dashed gap and an **inversion** a block of arrows
  against the reference. What is **added** is a triangle where it goes in, with
  its length, since it lies nowhere on the reference. It is a **duplication**
  where nearly all of it is reference the haplotype has besides
- A stretch is **replaced** where other sequence is in its place, as in 84
  haplotypes at GSTM1, which have another copy of the gene there
- A variant may `run on past the region`, and what it leaves out may be put back
  beyond it. `all of the region turned round` is a haplotype that goes through
  it backwards, inside a longer inversion, as 42 of 463 do inside MAPT
- `length cancelled out by other variants in 179 of 245` is said of a skip where
  those carriers add as much elsewhere, to within a tenth of it
- `adds 94.1 kb (A)` and `adds 94.1 kb (B)` are two that look the same, of one
  length at one place. A line under each says what tells them apart:
  `19.1 kb of it aligned to GRCh38 in this graph` of A, and
  `none of it aligned to GRCh38 in this graph` of B
- A row is as much longer or shorter as what is drawn of it adds up to, which
  leaves out a few hundred bases of other sequence in place of what is skipped

`widerRegion(structures)` is the region that holds every variant that runs on
past this one and that 1 haplotype in 20 or more has, or undefined where there
is none. The figure's notes name it. Drawing it can settle a gene's number: at
SULT1A1, 21% of the numbers are unclear over 202 kb and under 1% over 317 kb. It
is not always better, since fewer contigs may cross it, 291 haplotypes where 341
did at TBC1D3D, so compare the two.

Counts are of the haplotypes with a contig that goes through the region once,
from side to side, or that skips all of it. The others are in `notCounted`: a
contig that breaks off, leaves without crossing, or comes back. Where they are
the most, as at SMN2, the figure says so and has no rows. It says how many are
left out for any of three reasons, which `because` has for each:

- `inversionEnd`: an inversion ends in the region. In the middle of MAPT all 42
  with it are left out, and a wider region counts them
- `unaligned`: in place of the region is sequence the graph lacks, about as long
  as what is skipped. It can be the region turned round, as in 169 at SULT1A1
- `assemblyGap`: its assembly has a gap in the region, and nothing says how the
  contig goes across it

### Genes a haplotype has (`haplotypeGenes`)

Without it, the figure goes by where a variant lies on the reference, which can
mislead between near copies and says nothing of new sequence. `haplotypeGenes`
reads what each haplotype has from its walk and its own annotation.

```ts
const annotated = haplotypeGenes(structures, genes, name =>
  genesByName.get(name),
)
const svg = haplotypeStructuresSvg(structures, genes, {
  haplotypeGenes: annotated,
})
```

The function is given a haplotype's name, `HG00438#1`, and returns its genes, as
`genesFromText` reads them, on its own contigs, or undefined where it has no
annotation. `structures.regionSpans` says which stretch of which contig is the
region. Give the genes for a few Mb either side of it too: one a haplotype has
there is not one it has lost.

An annotation has holes, and gives near copies each other's names. So genes that
go by each other's names are counted together, but for a slip in one haplotype
in a hundred or fewer between genes that code for different lengths:
`annotated.groups` has the names of each group and how many the reference has,
and each haplotype in `annotated.byHaplotype` its `copies` of each. That is
undefined where its walk and its annotation do not settle it:

- A gene is there where it is annotated, or where the walk has all it codes. It
  is gone only where the walk lacks most of what it codes, and extra only where
  it has an exon in sequence the haplotype has put in
- Less than half of what a gene codes, annotated at its place, is not the gene.
  In sequence put in it may be a copy annotated in part, and settles nothing: at
  HLA-DRB5, 69 haplotypes have one exon of six there
- Sequence put in can have a copy the annotation missed. It is counted where the
  haplotype goes through the same nodes of the graph as others do there, and
  most of those have the gene annotated on them: 104 of the 264 haplotypes with
  102 kb more at BOLA2B have no BOLA2 annotated in it, and all of them have its
  sequence
- Where others with the same variant still have more annotated in it, nothing is
  settled. In a repeat, the count stands only if the haplotype is as much longer
  or shorter as that many copies make it
- A gene that runs on out of sequence put in may leave room for the rest of
  another there. It is the only one where that sequence is too short or lies
  inside it, as 5.5 kb repeats do in LPA, or where nine in ten or more of at
  least ten haplotypes with the variant agree: 207 of 214 with GSTT1 have one
  GSTT4, and beside it is the pseudogene GSTTP2. Of the few that differ the
  number is not known
- What is annotated of a gene the walk lacks most of is not the gene: 200
  haplotypes have 222 of the 405 bases DDTL codes, and `no DDTL`
- Where the walk goes through a whole gene again and no annotation has it there,
  nothing is settled. Nor is it where as much sequence as a gene is put in with
  nothing annotated, unless that goes in further from the gene than it is long,
  which a tandem copy cannot, or none of ten or more with it has one
- Two genes of a group annotated over each other are one copy

```ts
const group = annotated.groups.findIndex(g => g.names.includes('CYP2D6'))
const copies = [...annotated.byHaplotype].map(([name, own]) => [
  name,
  own.groups[group]?.copies,
])
```

The rows say what is not as in the reference:

- `no RHD`, `extra CYP2D6`, `2 extra DEFA1/DEFA1B/DEFA3`, or `has GSTT1` for a
  gene the reference lacks. A count follows where only some of a row have it.
  What a tenth or fewer have is left out
- `extra KIR2DL3 (unclear in 1 haplotype)` is one more in every haplotype of the
  row whose number is settled, which that of 1 is not
- `one fewer GSTT2B/GSTT2` is said where which of the two is left cannot be
  told: these haplotypes lack the stretch GSTT2B is on, and have GSTT2B
  annotated where GSTT2 is
- `number of SULT1A1 unclear` is said where the number is not settled for most
  of a row. A row that has nothing else to say of genes has
  `new sequence holds part of C4B` first
- `one gene fewer: C4A joined to C4B` is a skip from inside one gene to inside
  the next, with nothing added

A variant's own line goes by where it lies, and near copies are counted there as
in the rows:

- `skips 1 of the 2 GSTT2B/GSTT2` does not say which one is left, since its
  annotation can have either name. `new sequence holds 2 AMY1A/AMY1B/AMY1C` is
  the same of what is added, and has a gene's own name where nine in ten
  carriers agree on it
- `skips 2 of the 3 AMY1A/AMY1B/AMY1C and part of AMY2A, but 240 of 244 still have the whole coding sequence of AMY2A`
  is a gene cut where it lies, whose rest the sequence beside it makes up. Of a
  stretch with other sequence in its place it is `replaces`
- `skips CCL3L3 and CCL4L2, but the number of CCL3L3 and CCL4L2 is unclear in 6 of 6`
  has the number open, as the rows do
- `skips most of the coding sequence of DDTL` is a gene the rows count as gone
- `new sequence annotated with KIR3DL1 in 5 of 6` says nothing of the sixth,
  whose annotation can have missed it
- `445 of 453 still have DHRS4L2, elsewhere` is a gene most have outside the
  region
- `still has GSTM1, in the new sequence` is a stretch replaced by another allele
  of itself
- `in an exon of RHD, outside its coding sequence` leaves the protein whole. So
  does an inversion that `ends inside RHD, outside its coding sequence`

## Walk rows and departures

A walk row is a bar for one haplotype, showing how much sequence it has across
the region you are viewing. When bandage-core reads a region from a walk file,
it also gets each haplotype's departures: the places where the haplotype stops
following the reference, and where it starts following it again. Every skip,
inversion and duplication is a departure, and so is what a haplotype adds.

- When both ends of a departure are inside the region, the bar shows the variant
  directly
- When one end is outside the region, the bar stops early, and the text beside
  it starts with `≥`: the haplotype runs on past the edge. Its hover says where
  it goes next, so the short bar does not read as all that it has
- Each bar is the haplotype's own sequence at one scale for every row, not the
  ruler's: the bar of one that adds sequence is longer than the region, and of
  one that skips some shorter. Every bar starts at the left edge; its colors say
  where on the reference each part of it lies
- A haplotype that crosses the region more than once, as a contig with a
  duplication or an inversion can, is one bar from its first base in the region
  to its last. A trip it takes away from the region in between is a thin gap no
  wider than one width, marked `//` where it is drawn shorter than it is, and a
  stretch it walks against the reference's direction runs its colors backwards
  under white chevrons

### A skip at GSTM1

In the HPRC graph, HG002#2, HG00097#1, HG00097#2 and HG01960#2 skip 18 kb of
GRCh38 around GSTM1, from chr1:109,683,912 to 109,702,357.

In the region chr1:109,680,000-109,700,000, the skip starts inside the region
and ends 2.4 kb past it. The four bars stop after 3.9 kb, and the text beside
each reads `≥ 3.9 kb`: at least 3.9 kb of the haplotype is in view. The hover
over each adds `goes on near chr1:109.7 Mb`: the haplotype follows the reference
again near 109.7 Mb, and the hover names no sequence of its own in between.

![Walk rows for chr1:109,680,000-109,700,000. GRCh38, HG01960#1 and HG002#1 run the full 20 kb. HG00097#1, HG00097#2, HG002#2 and HG01960#2 stop after 3.9 kb, each labelled "≥ 3.9 kb"](../img/departure_gstm1_cut.svg)

In the wider region chr1:109,680,000-109,720,000, both ends of the skip are
inside the region, and the four bars are drawn 18 kb shorter than GRCh38:

![Walk rows for chr1:109,680,000-109,720,000. GRCh38, HG01960#1 and HG002#1 run 40 kb. The four other rows run 22 kb, labelled "22 kb (−18 kb)", their color jumping from orange to cyan where they skip 18 kb](../img/departure_gstm1_whole.svg)

### The text beside a bar

In a bar, the rainbow colors are positions on the reference, and charcoal is
sequence off the reference. White chevrons pointing left mark a stretch the
haplotype walks against the reference's direction, where its colors run
backwards. A row reads its contig in the order it is stored, so a contig stored
back to front has chevrons from end to end, and its colors run from high to low.
Every bar starts at the left edge, on a scale of its own.

The text beside a bar is one line:

| Text             | Meaning                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `22 kb`          | the haplotype's sequence the bar shows                                                                                         |
| `≥ 3.9 kb`       | at least this much: the contig runs on past the bar, or the file leaves that open                                              |
| `22 kb (−18 kb)` | the haplotype crosses the whole region, none of it away, and is this much longer or shorter than the reference over the region |
| `// 853 kb`      | the haplotype's sequence away from the region between two stretches in it, which the bar leaves out                            |

Everything else is in the hover over the bar:

| Text                                                   | Meaning                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `5199 kb of its contig`                                | a bar that leaves the region and comes back: its contig from its first base in the region to its last                                                                                                                                                                                           |
| `first pass: 4.0 kb · passes again: 0 bp (−4.0 kb)`    | each time such a haplotype crosses the region, measured over the region, a pass that skips it included                                                                                                                                                                                          |
| `goes on near chr1:109.7 Mb`                           | where the haplotype follows the reference again, outside the region                                                                                                                                                                                                                             |
| `comes from away from the window`                      | the haplotype's contig runs on before the start of the bar; no place is given for it                                                                                                                                                                                                            |
| `turns back out of the window`                         | the haplotype comes into the region and leaves it on the same side                                                                                                                                                                                                                              |
| `120 kb of its own`                                    | the haplotype's sequence between leaving the reference and following it again; nothing is said of a jump with none                                                                                                                                                                              |
| `no step on GRCh38 across 54 kb`                       | the haplotype skips the whole region, so it is drawn as a thin line between where it leaves and returns                                                                                                                                                                                         |
| `contig starts inside the window`                      | the haplotype's contig begins at the bar's end                                                                                                                                                                                                                                                  |
| `9183 kb before it not drawn or left out of graph`     | the haplotype's contig goes on before the bar's end, in sequence that is missing from the graph or in pieces that never follow the reference                                                                                                                                                    |
| `no more of the contig on GRCh38 chr22`                | the walk file holds none of the haplotype's contig past the bar's end on that reference sequence; a GFA, which states nothing past a path's end, gets no such text                                                                                                                              |
| `of which 4.0 kb reversed`                             | the bar's bp walked against the reference's direction, drawn with chevrons                                                                                                                                                                                                                      |
| `743 kb away from the window`                          | sequence the haplotype walks outside the region, on the reference or off it, between two stretches in the region                                                                                                                                                                                |
| `538 kb not drawn or left out of graph`                | sequence between two stretches in the region that the departures read do not account for: it may lie outside the region or be missing from the graph                                                                                                                                            |
| `left out of graph`                                    | sequence of the haplotype that is missing from the graph                                                                                                                                                                                                                                        |
| `at least 600 bp left out of graph`                    | the cut did not read every departure across the gap, so more may be missing                                                                                                                                                                                                                     |
| `122 bp at a gap in the assembly`                      | sequence missing from the graph where the haplotype's assembly has a run of N. The run's length is often a placeholder, so the bar states no change in length                                                                                                                                   |
| `own sequence not drawn`                               | sequence of the haplotype that was not loaded with the region                                                                                                                                                                                                                                   |
| `off GRCh38's path`                                    | replaces `of its own` and `own sequence not drawn` when the walk file counts reference nodes the reference passes more than once, as in a collapsed repeat; sequence off the reference may then be a copy of that repeat. `walkRows` takes a `revisited` option that overrides the file's count |
| `1.0 kb GRCh38 from elsewhere`                         | reference sequence the haplotype follows at another pass of the reference, outside the region; it is drawn off the path, and counted as reference sequence                                                                                                                                      |
| `· 20 departures on 4 other contigs`                   | on a haplotype's first row: departures in the region from its other contigs, which are not given separate rows                                                                                                                                                                                  |
| `placement choice`                                     | the haplotype leaves or returns at a node the reference passes more than once, and the file's writer picked which pass                                                                                                                                                                          |
| `length only: sequence not read yet`, `· not compared` | part of the haplotype was loaded as a length only ([Placeholders](#placeholders))                                                                                                                                                                                                               |

### Walk rows in a host app

- Pass `departures` to `loadGraph` with the rest of the tables. The field is
  required, so for a source with no departures, such as GFA text, pass
  `departureTable()`
- Place the text beside each bar with `walkRowReadoutAt`: it gives the line to
  draw, cut by whole parts only where there is no room, and the full text for
  the hover. `walkRowsExtent`, given the width the bars and lines have, makes
  the bars short enough that every line fits
- Show each row's `departures` in its hover text
- When `rowsNeedingRoutes(rows)` is above zero, load those rows' `abridgedSteps`
  before relying on ribbons or the shared row order
- `graphTablesGFA` writes the walk file's count of nodes the reference passes
  more than once in the GFA header, as `rv:i:3`. A region cut from a gbz-base
  database writes `rv:Z:*`, because the cut cannot count the reference's passes
  outside it, so its rows read `off GRCh38's path` whether it is loaded as
  tables or as GFA. `loadGraph` reads the tag. It counts the walks of a GFA with
  no tag, which it takes for a whole graph

## Placeholders

A placeholder stands for walk sequence not loaded with the region. Where some
haplotypes pass through very many nodes, usually in a satellite array,
gfa-to-tabix stores those haplotypes' nodes separately, and a viewer that does
not ask for them gets only the length of each such part. Ribbons, shared blocks
and the shared row order compare nodes, so they leave these haplotypes out, and
the text beside their walk rows ends with `· not compared`.

- Drawn hollow and grey (`placeholder` on the node), so it can't pass for real
  sequence, with a solid grey rim in every drawing. Key it with
  `NOT_LOADED_CSS`, `NOT_LOADED_FILL_CSS` and `abridgedKeyText(abridged)`,
  `length only: sequence not read yet`, with `abridgedCountText(abridged)`,
  `3 of 90 haplotypes`, under it. A walk row draws it as a hollow grey bar, and
  the tube map as a pale grey box, `300 bp · length only`
- A `merge` step joins it to no other node, so it keeps its own box and length
- Its length is labelled where it fits on the loop, ranked with every other
  length. Nearby placeholders share one label. `layoutLabels` returns the rest
  as `unlabelled`; pass that to `graphKey` to show
  `N unlabelled, X or less each`
- `loadGraph`'s `maxNodes` counts placeholders
- `graphTablesGFA` tags placeholders `nl:i:1` on their S line, which other tools
  ignore and would read as real segments. Export GFA for other tools from a
  fully loaded cut

A fold to threads joins two walk records of a haplotype's contig only where the
contig between them, with what each holds off the reference at the facing ends,
is less than the fold's threshold: the fold leaves that out as it does any
difference that small. Two records that are two alignments are not joined over
any reference either (`withBrokenSkip`, below). A gap of the threshold or more
always leaves the records apart, drawn as pieces, whichever way the haplotype
turns across it. The graph holds no node for that sequence, so one link across
it would read as the two ends touching in the haplotype. At GSTT1 (chr22:23.97
Mb) HG02583#1 holds 15,804 bp of its own between a record read forward and one
read reversed, and at chr7:13,506,579 HG03017#2 holds 62.8 kb between two
forward records: each is drawn as 2 pieces

Where a haplotype leaves the window for reference past its edge, the fold draws
a node of its own sequence there with the tip that says it goes on. A skip that
runs past the edge has none, and ends on a node of 0 bp. No layout places that
node (`withoutOpenSkips`): it is drawn as a skip that never comes down, in a
link's ink and width, up from where its haplotypes leave the reference, along
the stretch they skip, and level with the end of the drawn reference
(`layout/openSkips.ts`). Coming down there would say they rejoin. Its label and
hover give the whole of what it skips, `skips 11.8 kb`, the part past the window
included. The label is placed before any length, on the line, beside it or
before its foot, and gives the length alone where the words do not fit. On a
straight reference it lies a row over it, those further out over the rest, so
none crosses another, and higher where the lanes of lit haplotypes would meet
(`renderer/raisedSkips.ts`); in a force layout it takes whichever side crosses
least. A departure of which the graph lacks the fold's threshold or more draws
nothing, as between two records: at chr10:46.80 Mb the 0.5 to 1.1 Mb the graph
lacks past the window are GRCh38 46.84-47.50 Mb inverted in 28 of 29 haplotypes'
own assemblies, not sequence off GRCh38. Where such walks break off inside the
drawing, further than the fold's threshold from the end of the reference drawn,
the key counts them (`breaksText`):
`347 haplotypes break off near 2.65 Mb: 10.1–320 kb of each is left out` at
chr1:2.60-2.68 Mb. It counts those that stop at a break too, however little the
graph lacks there. It does not say they leave the reference, which the graph
does not say. In a force layout such a node is drawn no longer than an eighth of
the window's reference (`drawnBpOf`), so that a megabase of it does not squeeze
the window into a corner; its label and hover give its own bp

## Labels

- Lengths of nodes, loops and skips rank by the bp of their event, biggest
  first, a node or loop ahead of a skip of the same bp, then nearest the
  drawing's middle. A length sits on its mark or isn't drawn: no leader lines.
  On a row layout, a node drawn too short for its length writes it just past its
  tip on its row. A length is dropped where one ranked above it lies within half
  its width (on a row layout, where their boxes overlap), so zooming in only
  adds lengths. Gene names take their room before any length, but move within
  their stack rather than leave a length no spot
- A skip drawn as an arch writes the reference bp it leaves out,
  `skips 18.1 kb`, with its share where shares show, `skips 18.1 kb · 30%`, and
  `18.1 kb` alone where the words do not fit
- A loop where a walk leaves the reference and returns (`walkLoops`) shows its
  length once it is drawn big enough (`SMALL_SITE_PX`), in place of its nodes'
  own. Nested loops show a range, `20.5–20.9 kb`
- A length off the reference says what it stands in place of
  (`replacedReference.ts`): `adds 200 bp` where its walks leave no reference out
  for it, `872 bp replaced by 407 bp` where they do. On a fold, reference under
  its threshold counts as none, as the key says changes that small are hidden.
  The length stands alone where some of its walks leave reference out and some
  leave none, where that can't be told, and where `adds` does not fit. One in
  place of reference is written in full or not at all, outside its bend where it
  does not fit on the line
- `layoutLabels` needs walks from `graph` and the painted batch as `drawnInk`.
  Use `sameInkOnPane` to skip relayout when a rebuilt batch looks the same
- Genes are named at their pin, or the nearest visible point. A gene partly in
  the cut is pinned on its drawn exon nearest its middle, labelled with its name
  alone, and its hover says how much is drawn: `8.2 kb of 1.4 Mb`. Later copies
  of a collapsed repeat get exons but no name (`GenePin.anchored`).
  [Genes](genes.md) covers gene files and what they add to each layout

## Small sites

At overview, the drawing shows structure, not every SNP.

![buildGeometry with small sites hidden produces batch.collapsed, which feeds findHoveredNode and findHoveredEdge, layoutLabels, exonStretches and figureData](../img/drawing_hidden.svg)

- By default, `buildGeometry` hides a site (an off-reference piece or a skip)
  whose bp comes to less than `collapsed.smallPx` at the reference's px per bp,
  however long the layout draws it: `SMALL_SITE_PX` in most layouts, and in a
  force layout 2π times the widest node drawn (`smallSitePx`), since a loop
  shorter than that cannot clear the reference. Where a spec folds walks to
  threads and states no node width, it is 2π times twice that (`siteTubePx`), so
  its thin nodes bring in no more sites. A spec's
  `sites: { small: { show: true } }` draws every node
- A skip under the line the fold holds it to (`foldLinePx`) lifts no arch over
  it: `collapsed.smallPx`, or `SMALL_SITE_PX` where no zoom draws the skip that
  long. `baseEdgeCurves` takes the limit as `smallPx`, and `findHoveredEdge`
  reads it from the `collapsed` it is passed
- In a force layout, an allele shorter than the reference it replaces, whose two
  links to that reference the layout routed
  ([ADR-008](../agent-docs/architecture-decision-records/adr-008-a-long-skip-and-a-short-allele-are-laid-out-as-long-as-the-reference-they-skip.md)),
  draws as one skip of that reference where its own bp comes to under the limit
  and the reference it replaces does not (`collapsed.skipAlleles`). Its nodes
  are left out, its first link draws both as one line from the reference to the
  reference, and its second link draws nothing. The skip is labelled and keyed
  as any other, each half is found under the pointer as its own link, and figure
  data lists the one line under the first link with the reference bp it skips.
  MHC class II's 1 bp node in place of 24 kb and CFH's 2.5 kb in place of 31.1
  kb draw so at overview
- A skip allele is not taken on a thread fold, with small sites shown, with a
  walk lifted, with a ribbon a walk, with links not shown or one of its links
  hidden, or where the deepest zoom would not draw the allele again. A
  duplication's links are not routed, so it is never one. A host's
  `layoutLabels` labels it where the host passes `skipAlleles`, as it passes
  `folded`
- Never hidden: the reference, links that turn it back on itself, in a graph
  with walks the parts no shown walk steps, strand flips, pieces reaching
  another reference or an unloaded node, structure leading out of the cut, and
  anything of 0 bp
- Overlapping hidden sites merge into a run, drawn as one even reference line
  (`collapsed.through`, `collapsed.bridges`). Lifted walks cross a run as one
  plain lane
- Hiding depends only on layout and scale, so each node changes state at most
  once during a zoom
- `figureData`'s `meta.notDrawn` says `N nodes and M skips under B bp not drawn`
  when anything in view is hidden or a skip in view is too short on screen to
  arch, in either mode (`collapsed.shortSkips`). A host gets the same text from
  `drawnMarks` and `tooSmallText`. The key's one line counts the hidden sites in
  view, `23 variants under 11 kb hidden, 4 in most haplotypes`
  (`foldedSitesText`), its bound rounded up, with the sites a fold hid before
  the drawing (`graph.hiddenSites`) where the reference they lie on is drawn in
  view (`batch.hiddenSites`). Under graphKey's `coarseTier`, a cut of a tier
  folded when it was built, it states no number: `Variants under 250 kb hidden`.
  With walks, each skip is drawn as its arch or counted there, never both or
  neither. Everything counted is under B bp, and every site and skip of B bp or
  more is drawn. Hidden nodes get no labels and push none aside
- No walk is drawn across a gap in its assembly, which a walk file states as
  `nBp`. The key counts the haplotypes with one in view
  (`graph.threadFold.gaps`, `batch.gaps`):
  `3 haplotypes have a gap in their assembly here`
- Reference a contig skips across a break between two alignments is not drawn or
  named as skipped, nor is the contig's own sequence there said to be added.
  Neither alignment steps over it, and the second can lie on a copy the aligner
  took for the sequence there. That holds however little is skipped and however
  much the contig has there. The thread ends on either side, what the contig has
  between is not drawn, and the key says where and how much of it the graph
  lacks (`breaksText`). Minigraph-Cactus clips 10 kb or more out of one
  alignment, and nothing tells a skip across that from a break where the second
  side lies on another copy. Not covered:
  - a break the source states no missing bp at, as a plain GFA doesn't, or where
    two records touch
  - an inversion or a repeat with such a skip inside it: it is named by the part
    on one side of the break, or not at all
- `findHoveredNode` and `findHoveredEdge` take `drawnOf(options, batch)`, the
  options `buildGeometry` drew from and the batch it gave, which carries the
  batch's `collapsed` and its link strokes: a link lifted walks take is found on
  the lanes it is drawn as. Pass the batch's folded nodes to `layoutLabels` as
  `folded`. `exonStretches` takes `nodesNotDrawn(batch)` so exons aren't
  outlined on hidden nodes. `figureData` lists hidden sites in `sites` and the
  setting in `meta.smallSites`, and `meta.spec` is the spec as resolved on the
  graph
- Lifted lanes are never thinner than `MIN_LANE_STROKE_PX`

## Sites of a folded graph (`sites`, `encoding`)

`foldThreads`, `foldThreadRuns` and `foldedCut` draw a site, the place where
haplotypes leave the reference and rejoin it, by two options:

- `sites`, the fold step's: unset, each site is one node, a band, for all its
  lengths; `'open'` draws a node for each group of lengths within the fold's
  threshold of the most common length among them; a list of sites, as
  `{ leaves, rejoins }` from a node's `site`, draws those open and bands the
  rest
- `encoding`, how a band is drawn, the spec's `sites.encoding`, each channel
  naming the field it shows (`siteEncoding.ts`):
  - `strokeWidth: { field: 'haplotypes' }` lays the band at its longest group's
    length, one width for all its haplotypes; `{ field: 'reaching' }` lays it at
    its longest length, as wide at each point as the haplotypes at least that
    long
  - `lightness: { field: 'reaching' }` draws the band pale past its shortest
    group's length, since not every haplotype reaches that far

`PLAIN_SITE`, width by `haplotypes` and lightness by `reaching`, is what a band
is where no width is stated; `STEPPED_SITE` is the other usual statement. Width
by `reaching` draws only where node width counts haplotypes (the resolved
`nodes.encoding.strokeWidth` by `depth` on a linear scale); at any other width
the band draws as `PLAIN_SITE`. Width and lightness are read by the fold, which
records its statement in `graph.threadFold.encoding`. Ticks are read when
drawing: the spec's `sites: { ticks: { show: true } }` draws a tick at each
length, under one width at each group's length short of the end, and across a
lit lane through the band at the lengths its haplotypes have there, and
`graphKey` reads the same spec so its entries follow what is drawn.

The fold also keeps the sites it merges into the reference, those where every
walk's own sequence and every skip of the reference is under its threshold, in
`graph.hiddenSites`: where each leaves the reference and rejoins it, and whether
most haplotypes carry it. A site counts as folded only where no walk draws a
branch at it, and a run the fold drops or trims is part of the site between the
steps around it, never a site of its own. The key says them in the one line a
fold of a graph with no walks writes,
`661 variants under 6.4 kb hidden, 81 in most haplotypes`, counting those whose
reference is drawn in view.

A band node carries `alleleLengths`, each length its haplotypes have with their
count, which the hover lists, `siteGroups`, the nodes the site would draw open,
and `threadLengths`, the lengths each thread's haplotypes have there. A lit
haplotype crosses a band as a lane of one width.

### Wide windows

`foldThreadRuns` takes a window's runs, and @gmod/gfa-tabix from 14.8.0 on can
fold the small changes away as it reads them. Give the read the fold's size as
its `threshold`, pass the runs on as they are, and fold at that size. Runs of
the walk file fold at a larger one too. Read an events file's lines again for
it, which takes no request once the sequence is read: a fold that needs more
than they hold is refused, with a `reason`:

```ts
// megabases, from the walk file
const runs = await walks.getRunsForRange(refName, start, end, {
  contained: true,
  threshold: belowBp,
})
// a whole chromosome, from the lines of its events file
const lines = await walks.getLineRunsForRange(refName, start, end, {
  contained: true,
  threshold: belowBp,
})
const fold = foldThreadRuns(lines, belowBp, { movedCopies })
if (!fold.folded) {
  // say `fold.reason`: nothing was drawn, and that is not a window with no change
}
```

- **Runs of the walk file** give the graph that whole runs give. Only a node's
  `members` can be named otherwise, and next to N in the reference its name
- **Runs of an events file's lines** give the same changes, threads and counts
  of who carries a change. They say how many bp of small changes a stretch has
  and not where, so a number that can't be known from them is absent, and absent
  is not 0:

  | Absent                                                                                               | In its place                                                                                                                        |
  | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
  | `graph.hiddenSites`, how many variants the fold hides                                                | `graph.threadFold.uncounted`, for which the key says `Variants under 1.6 Mb hidden`, the fold's size                                |
  | A reference node's `walkedBy` and `walkedAgainstBy`, its haplotypes and share, its links' and turns' | `countsDrawn` on the node and the link: `depth` and `passes`, so the widths, count the haplotypes drawn through it, as the key says |
  | A thread's `variation`, how much each of its haplotypes differs by                                   |                                                                                                                                     |
  | A thread's `start`, `end` and `memberSpans`, where the read cuts the walk                            | In the fold's `walks`, `unplaced`, and a `start` and `end` that are near                                                            |
  | The bp of an inversion on its rail, and the stretch turned by a link that no counted inversion is at | The inversion's `label`, with its bp and who carries it                                                                             |

- A fold from runs is refused past `RUNS_FOLD_STRETCHES`, or the `maxStretches`
  a host with more memory gives. A fold from lines isn't held to it, and is
  refused past `LINES_FOLD_STEPS`

### Words

A fold's `events`, one `ThreadEvent` per branch it kept, give each its `label`:
`skips 45.5 kb, 306 haplotypes`, `adds 4.9 kb, 1 haplotype` or
`skips 1.1 kb, adds 4.9 kb, 14 haplotypes`. It says what the walks do and calls
nothing a deletion or an insertion, since a graph can have a haplotype skip a
stretch that its own contig has near by. The words are the same at every zoom.

- `skips 45.5 kb, 263 of 406 spanning haplotypes` is said where fewer haplotypes
  than the fold took have a walk across the site, as one whose contig ends
  inside the window has not. There `crossing` is that count, the haplotypes
  graph-fold's `crossingHaplotypes` finds across the site; elsewhere it is unset
- The
  [list of moved copies](https://github.com/GMOD/gfa-to-tabix/blob/main/docs/moved-copies.md)
  beside a walk file names the haplotypes that have near by what they skip, and
  those that could not be checked. `foldThreadRuns` and `foldedCut` take its
  lines on the read's sequence as `movedCopies`, and the label of a skip then
  counts them:
  `skips 94.2 kb, 373 of 452 spanning haplotypes; 316 of them may have it near by`
- A host that writes an event in words prints `label` rather than its own

A hover finds the events with `nodeEventLines`, the labels of the events a node
is drawn for, and `linkEventLines`, those of a link, the one a skip's threads
take from one breakpoint to the other. An event the graph draws no node or link
for, as a branch that continues past the window, or a skip beside an inversion
whose threads leave its first breakpoint for the far end of the stretch they
turn, is on the nodes at its breakpoints instead, as
`breakpoint: skips 86 kb, 2 haplotypes`. A walk's end has no breakpoint in the
graph and is in no hover; the walk rows show where a walk stops. The plugin puts
a node's under its length and a skip's above where it lies. The graph a fold to
threads draws carries its events as `threadEvents`, so a host that draws a
spec's `transform` finds them there, and a merge of chains after the fold moves
each to the node that holds its nodes.

## The key

The key describes exactly what the pane shows.

- If the pane shows part of the drawing, pass `drawnMarks` a `keyedView`: the
  pane under the reference strip in layout units, key column included. If you
  clip the drawing, pass the width you paint
- `figureSvg` and `figureData` key the whole drawing
- A node or link colour on a `threshold` or `ordinal` scale is keyed as a chip
  for each class the drawing holds, up to eight, under the channel's name or its
  `legend.title`: a threshold class by its bounds, `2 to under 5`, an ordinal
  class by its value, or by `scale.names`, with `no depth` in the `invalid`
  colour where a mark has no value. Any other colour scale is keyed as one bar
  over its range
- A `skip` or `lineEnd` swatch (`isMotifSwatch`) is a motif wider than the other
  swatches: `keyMotif(swatch)` gives its node blocks, none for a skip, and its
  strokes in css px about the line's middle, which every key paints as given.
  `motifSvg` writes a motif as SVG markup and `motifPath` one stroke as path
  data, and `figureData`'s `meta.graphKeyMarks` lists them a row a point
- A hover over a skip names it in the key's words,
  `deletionHoverText('1,839 bp', 'GRCh38 chr5')`,
  `skips 1,839 bp of GRCh38 chr5`
- A link over one of two neighbouring blocks that its haplotypes read in swapped
  order skips neither, so `edgeHoverText` returns `swap` for it, in place of
  `deletion`. `swapHoverText(swap.bp, swap.other, swap.first, 'GRCh38 chr1')`
  names it, `278,000 bp of GRCh38 chr1, swapped with the 486,000 bp after it`,
  and `swap.where` places it
- If the pane grows to fit the key, size it for the whole layout, not each view,
  so panning never resizes it. A taller key scrolls

## Threading by pass

On a canvas, passing `walkLift(graph, resolvedSpecOf(spec, graph))` to
`buildGeometry` as `highlight` draws each lifted haplotype as a thread, as
`figureSvg` does when the spec has no `facet`.

A haplotype that loops round a repeat steps on the same nodes once per trip.
With `color: { field: 'pass' }`, its lane splits into one coloured thread per
trip.

- `passesOf(walk, lengthOf)` finds passes from the walk alone. A new pass starts
  when the walk returns to a node already visited in this pass. Only repeated
  nodes take pass colours
- Each pass has `repeatBp`, `againBp`, `reversedBp` and `reversed` (data only;
  strand is relative to the walk's first visit, so arrowheads, not this flag,
  show direction on the page)
- Up to six passes get their own colour and name: `pass 1`…, or the name a
  walk's `passes` give it, by span (`{ start, end, name }`) or by its number
  from 0, as the `pass` column counts (`{ pass: 1, name: 'copy B' }` names the
  second). The key and bar add bp, as `pass 3 · 61 bp`. Further passes share a
  colour
- Pass colours come from Okabe–Ito then Tol, kept apart from lane colours
  (`PASS_FROM_WALK`) and each other (`PASS_FROM_PASS`) in OKLab
- `layoutLabels` names passes, `graphKey` keys them, and `passBars` /
  `passBarTree` draw a bar marking each pass's stretches
- Arrowheads show walk direction on reversed nodes and on every pass thread,
  black or white for contrast, or haloed when wider than the lane
- [figures/c4_copies.json](../figures/c4_copies.json) lifts five haplotypes with
  one, two and three C4 copies on impg's syng graph of C4, eleven threads round
  its ring, and [figures/c4_passes.json](../figures/c4_passes.json) colors
  HG01978#2's three trips round it by pass
- Round a loop narrower than the band of threads, the band moves to the loop's
  outside, so the threads go round the loop and none crosses its middle
  ([ADR-005](../agent-docs/architecture-decision-records/adr-005-bands-make-room-where-a-walk-doubles-back.md)).
  A loop under about 10 px across draws its threads bunched over it
- A graph that keeps each repeat copy as separate nodes shows no passes. Supply
  them with a layer's `passes`
- Pass count is not copy number: it depends on which nodes the graph shares
  between copies
- `figureData` adds `pass` (the trip round, from 0), `slot` (the place across a
  band), `visit`, and the `progress` and `position` the lane's colour reads to
  lane rows, plus `passes`, `passRuns`, `passBars` and `pass` labels (not for
  faceted figures). A pass bar's `bp` and its runs run along the walk where
  `ownLengths` is true, and along the route drawn on a graph folded to threads,
  where its runs colour no walk row

## A run read the other way

An inversion adds no node: a haplotype that carries one reads a run of the
reference's nodes backwards. `threads.reversed` says how a lit thread (a walk
the spec's `walks` lifts) shows it.

- `heads`, the default but under the `stress` engine: heads on the thread's lane
  wherever it reads a node backwards
- `step`, the default under `stress`: the thread leaves the band at the run's
  first base, runs above it and rejoins it at the run's last base. The step is
  exactly as long as the run is drawn. Runs are stepped shortest first, and
  where a link, a node or another thread's step is in the way above, a step
  stands a level further out, 12 px, on straight sides, up to three levels, so a
  run nested in a longer one steps under the longer one's step as brackets nest.
  It goes below the band only where none of those levels is clear. Threads
  through one inversion, their runs' ends within 4 px, step together: each
  stands beside the last, 1.5 px of white between, as they lie side by side
  along the band and in that order, since a level apart they read as two
  inversions. Where the walk starts at the run's first node or ends at its last,
  the step has no side there and stops at its top, as the walk does
- Under `step` the heads say which way each lit thread runs: one on the step, or
  two past 300 px, one on each other lit thread straight across from it, and one
  on every lit thread just outside each end of the run. The key names them
  "direction each line runs"

`step` needs a layout that holds the reference straight (`anchored`,
`samplerows`, `ordered` and the `stress` engine). FMMM bends an inverted run
into a loop, or squashes a short one flat, and there `step` draws no step.

A run drawn under 8 px long gets no step until a zoom draws it longer. Nor does
one where a variant lies inside the inversion, or where the walk visits one of
its nodes again. Where the walk also skips reference at the inversion's edge,
its thread is absent there. A walk whose first and last reference steps both
read backwards lies the other way on its contig, and has no runs.

Wherever a backward run gets no step, its lane keeps the heads `heads` draws,
and the key keeps their row, so every lit line still shows its direction. The
figure's fallbacks name this as `step-undrawn` where the spec states `step`.

An inversion is named `inversion` where it is drawn: over the thread that steps
off the reference, over the rail of one no lit thread steps over, and beside the
loop FMMM bends one into (`inversionLoops`), which alone reads as added sequence
does.

`threads.encoding.strokeWidth.scale.rangeMin` is the px of a thread's thin end,
so a row of few haplotypes shows beside the reference's lane. It then looks
wider than its share of the haplotypes.

`renderer/inversionSteps.ts` finds the runs and places the steps and heads
([ADR-009](../agent-docs/architecture-decision-records/adr-009-a-lit-thread-steps-off-a-run-it-reads-the-other-way.md)).

## Exporting what a pane shows

Pass `figureSvg` the pane's size as the spec's `width` and `height`, and its
transform, `{ scaleX, scaleY, translateX, translateY }`, as `view` beside the
spec, to export exactly what the pane shows, key included. Without `view` it
fits the whole drawing.
