## [46.2.0](https://github.com/GMOD/bandage-core/compare/v46.1.0...v46.2.0) (2027-01-02)

### Bug Fixes

- A haplotype counts on no reference that it skips beside a run of N ([e348c1f](https://github.com/GMOD/bandage-core/commit/e348c1f6b9d3dd80568a57d275bcf1f81fec018b))

  A haplotype whose skip runs into N in the reference is drawn along the reference up
  to it, since nothing says how long the skip is. It counted as walking what it was
  drawn along: at chr14:19.61 Mb a node said 463 haplotypes where 1 walks it, and a
  count changed with the window. Nodes, links, widths and the haplotypes that span a
  site now leave it out, and a node's hover says how many are drawn through it and
  skip it (`drawnAcrossBy`).

  It takes graph-fold 7.0.0, whose labels say skips and adds themselves.

### Chores

- The plugin's main is tested on this core again ([d9cf0fe](https://github.com/GMOD/bandage-core/commit/d9cf0fed461de0833ea117c7a30c8dbc5ad14699))

## [46.1.0](https://github.com/GMOD/bandage-core/compare/v46.0.0...v46.1.0) (2027-01-02)

### Documentation

- BandageJS is named by its own name throughout, and CI tests its main again ([85c6256](https://github.com/GMOD/bandage-core/commit/85c6256e66c0adde91909c6b9a878d8d84ce9991))

### Features

- The key's line on the haplotypes chosen is shorter, "GRCh38 + 8 chosen of 463 haplotypes" ([27aaca9](https://github.com/GMOD/bandage-core/commit/27aaca97364a42cb9d069c1d4e51df8f583f6fe8))

## [46.0.0](https://github.com/GMOD/bandage-core/compare/v45.0.0...v46.0.0) (2027-01-01)

### Chores

- BandageJS's main is tested on this core again ([442fc3d](https://github.com/GMOD/bandage-core/commit/442fc3db2e8266f158764646b36091a9fa07710b))
- The plugin's main is tested on this core again ([acea871](https://github.com/GMOD/bandage-core/commit/acea87101e64d90fd8a1eff307c5f597bf34f4cf))
- The plugin and BandageJS are tested on their core-46 branches, which take the key's two-ink swatch and the layouts' names ([5f41113](https://github.com/GMOD/bandage-core/commit/5f41113baae50e3b0200ffe38370c2826cb7965a))
- BandageJS is named by its own name ([b943065](https://github.com/GMOD/bandage-core/commit/b9430655e9799139ba12b3180d7e7eec0305be47))

### Features

- **BREAKING** The key draws a band's pale stretch dark to pale, "pale: fewer haplotypes this long", and says lengths are not to scale only where they aren't ([37ddaaf](https://github.com/GMOD/bandage-core/commit/37ddaaf80e3c3e2ccc8b4fa0ed5a45cd3703f4b6))

  A grey bar alone, "not every haplotype this long", read as a thick link.
  NodeStroke.pale is the ink of the band's solid stretch, and the width swatch has
  it as solid. Both are as faint as the drawing where a lift fades the band.

  On a ruler compress changes no length but another contig's, yet the key said
  "lengths not to scale": at cattle HSPA1A the 11 kb loop is drawn 11 kb long.

  The bands' rows come before the notes, so none heads a swatch, and the count in
  a size label is keyed in one line. haplotypesShortKey is gone.
- The two force layouts are named FMMM (Bandage-style) and Stress layout ([a3f605a](https://github.com/GMOD/bandage-core/commit/a3f605a6a8ce104d33a3c75b45a307972c96a1e3))
- **BREAKING** No row per haplotype is drawn from the graph: the walkrows layout, the rows part of the spec and the strip under a figure are removed ([9864f68](https://github.com/GMOD/bandage-core/commit/9864f68f95fa37e9c753e9ecf0a500eadc231b22))

  A row per haplotype should be multi-way synteny, with the haplotype's own genes
  and ribbons from alignments, which JBrowse and ggjbrowse draw from minimap2
  output. ADR-015 has the measurements: the ribbons were right in ordinary regions
  and wrong or missing at copy-number loci.

  - The `walkrows` layout mode, `rows.*` and `repeats.key` are unknown keys.
    `repeats.data.track` stays, since GGV names bubbles by it
  - `figureSvg` takes no `walkRows`, `walkRowPitch`, `rowGenes`, `rowGeneGaps`,
    `rowAnnotation`, `walkStrip` or `whole`, and `passBars` one argument
  - About 120 exports go: everything of layout/walkRow*, walkStrip and rowInks,
    `walkRowInks`, `departureText`, `placementChoice`, `rampStops`, `rampHueCss`,
    `wholeWalks` of a layout mode and the `extent` option of `drawingBounds`
  - `referenceWalkName` is exported from `referenceWalk`
  - `data.haplotypes` is read by a cut alone, and beside a GFA file it is named as
    a fallback
  - A sample table column as `facet.field` is named `needs-tube-map`, where it was
    `needs-walk-rows`

  Figures that had no rows are the same to the byte.
- FigureData's graphKey table gives a width swatch's second ink, as `solid` ([47eec2c](https://github.com/GMOD/bandage-core/commit/47eec2c59f58ead229d6b9837c7fbc15976209d4))

  The bar that keys a band's pale stretch is half the band's solid ink and half
  its pale one. The table had the pale ink alone, so ggbandage, which draws the
  key from it, would have drawn a grey bar beside "pale: fewer haplotypes this
  long".

## [45.0.0](https://github.com/GMOD/bandage-core/compare/v44.0.0...v45.0.0) (2027-01-01)

### Features

- **BREAKING** Runs are refused by how much work their fold is, not by how many pieces the haplotypes are in, so MAPT, NPHP1 and IGH fold from them ([c32e294](https://github.com/GMOD/bandage-core/commit/c32e294e1a26fb89c8664cc85a92a68c04a7dd99))

  RUNS_FOLD_STRETCHES, 3 million stretches of the reference, takes the place of
  RUNS_WALKS_PER_HAPLOTYPE, and maxStretches states another. MAPT's 5,774
  stretches fold in half a second and were refused, where 2.3 million over the MHC
  were not. chr9:38.8-39.9 Mb, 4.3 million and 2.7 GB, is refused as before. Six
  loci refused before draw from runs as from their cut, to the byte.
- **BREAKING** A size label says how many haplotypes have what it is on, as "skips 94.2 kb, 373 hap.", on every graph folded to threads ([de830f9](https://github.com/GMOD/bandage-core/commit/de830f90feef87fd17c4d02836518fe78c8c4e49))

  A loop's width said it, and nearly all look alike: a reader shown AMY1, SMN and
  17q12 took this for the worst obstacle. Over 25 HPRC loci 160 of 186 size labels
  now have a count, and 35 more sizes are written. RHD's 86, GSTM1's 391 and
  UGT2B17's 229 are as established before.

  - labels.haplotypes takes the place of labels.shares, which wrote a percentage,
    "1%" for three haplotypes and for six. Unset, it is on where the graph is
    folded to threads, as layout.engine is the graph's to choose
  - A label short of room puts the count on a second line, or stands off its loop's
    bend, before it goes without, and then keeps its size, where it was left out
  - labelledHaplotypes gives numbers, and a GraphLabel its `haplotypes`, for a host
    to word as it likes, where both were strings
  - A skip read from an events file's lines takes its count from its event. An arch
    that a walk swapping two blocks also takes has none, as that walk lacks neither
  - The reference's nodes no longer have a percentage alone
- Sequence that haplotypes have between the same two places on the reference, at lengths near each other, is one loop with its range, where each length was a loop of its own ([f1ff1ae](https://github.com/GMOD/bandage-core/commit/f1ff1ae6845701b59fa2ecfa179e88ceaf61e635))

  At AMY1 a fan of some 60 loops is a dozen that can be read, "75-77.9 kb" among
  them, and SMN's ten routes side by side are one. Lengths join only where they
  are less than the fold's threshold apart or within a tenth of the longer
  (graph-fold's clusterJunctions).

  jb2hubs' change check passes at 338 of its 339 HPRC windows. AMY1 fails: its
  page refused that window as too tangled, and now draws it, so the check judges
  it for the first time. With the refusal lifted it finds 391 problems in the
  drawing before this change and 161 after, so its list in
  scripts/pangenomeUndrawnChanges.json has to take AMY1's before a release.
- Bandage-figure folds a walk file's walks from runs, as the JBrowse plugin and jb2hubs do, in seconds where a cut took minutes or ran out of memory ([39af3d0](https://github.com/GMOD/bandage-core/commit/39af3d027c093e41cf7d84e68ea405f045ac34fd))

  22q11, 3.1 Mb of 463 haplotypes, took 132 s and takes 5, and 0.4 Mb of MHC class
  II and 5.8 Mb of 8p23, which ended out of memory, take 10 and 14. 25 loci and 48
  specs of six of them are drawn as before, to the byte. foldedWalks reads and
  folds a region for any host that calls laidOutGraph. A spec that draws what runs
  lack, as walk rows or nodes' names, is cut as before.

### Bug Fixes

- A level reference stays level beside an insertion most haplotypes have, where its end and the exons on it dipped toward the insertion ([b7065e8](https://github.com/GMOD/bandage-core/commit/b7065e8aee4f36c4a749912fbbc39d7352d5699b))
- A loop joined of several lengths is not said to be short of a haplotype that has all of it, nor its sequences to be one read again, and a pass bar names the walk asked for ([9760a08](https://github.com/GMOD/bandage-core/commit/9760a082c8035042ed11d0b4376607fa6d12a55f))

  Found by a review of f1ff1ae6, which joins more loops. Where one haplotype has
  both a short and a long sequence there, the loop was pale past the short one, as
  one not every haplotype has. Coloured by pass, the second was counted as the first
  read again. The bar under a figure was titled with the first haplotype on the
  thread. nodeInfo gains leastLength and mostLength.
- A walk asked for in full is read however long its region, and a label counts who it is about: those that skip a block and invert the next, those a skip over all of the drawing is for, and a loop's own ([c1bafb1](https://github.com/GMOD/bandage-core/commit/c1bafb1484f370e173fb5304aaf11f35ecb881dc))

  Runs were read for bandage-figure under a page's step budget, so
  data.unabridged was refused where the cut drew it. The cut such a spec falls
  back to keeps each walk within the region, as its runs are read and as jb2hubs
  cuts. A walk coloured by pass counts a sequence it reads twice at the length it
  has there, whatever length another haplotype has. The key says what "hap."
  counts with legend.counts off too.

  labelledHaplotypes' nodes are the haplotypes themselves, not how many.

### Chores

- BandageJS's main is tested on this core again ([9d6bd22](https://github.com/GMOD/bandage-core/commit/9d6bd2243e179171c22e43330e2bb4b6d23d3fc1))
- Tubemap-core 10.1.0, whose tubes turn less, so C4's folded map has 8 turns before it is unrolled ([8d64c0b](https://github.com/GMOD/bandage-core/commit/8d64c0b5b7e413687181520fc1838b1c12a30bb8))
- The plugin and BandageJS are tested on their core-45 branches, which take the counts on labels ([d7bc329](https://github.com/GMOD/bandage-core/commit/d7bc329e1d38d7c3d8759a21c6c58b4954c32015))

## [44.0.0](https://github.com/GMOD/bandage-core/compare/v43.1.1...v44.0.0) (2027-01-01)

### Chores

- Test this core on BandageJS's synteny-rows branch ([5fdfd03](https://github.com/GMOD/bandage-core/commit/5fdfd03b68c4f1caeb178be6c566fc2a22546e6f))

### Features

- **BREAKING** Walk rows' ribbons join every stretch two rows share ([410cf9e](https://github.com/GMOD/bandage-core/commit/410cf9e61aad07305f14827fd4902f5e7a8a7019))

  - `walkRowLinks` pairs rows with `pairWalks` of `@gmod/gfa-tabix/pairs`. It
    joins what follows a copy-number change, a row walked backwards past its own
    insertions, and moved or turned blocks, which it left blank
  - Ribbons are salmon, and blue where one row walks the stretch backwards, as
    JBrowse's synteny views draw them. They were pale blue and lavender
  - The key names the ribbons: `walkRowsKey` takes `ribbons`, from `ribbonsKeyed`,
    and `comparing.fetchLimit` is optional
  - `ribbonPitch` gives a row pitch with room for ribbons, up to
    `MAX_RIBBON_ROWS` rows. `walkRowPartTrees` takes links a host already has,
    which `partLinks` finds
  - A figure keys its ribbons, and says which rows were not compared
  - The `walkrows` layout's label is "Synteny rows", where it was "Walk rows"
- **BREAKING** Walk rows slide to line up what they share, and stripes mark separate paths ([4b4dff6](https://github.com/GMOD/bandage-core/commit/4b4dff65f8f2eb291835f3b2bf6c5ab4cfab5d85))

  - `rows.align: 'shared'` slides each row of the walk rows layout, in a figure
    as in a host. `walkRowGuides` finds what lines rows up and `walkRowShifts`
    places them over a view, outward from a lead row; `WalkRowsFrame.shifts`
    draws them there
  - Matches at one offset on both sides of a stretch hold a row in place across
    it, so a match to a copy elsewhere or an inversion does not move it. At the
    amylase genes a row went 94 kb from sequence 99.9% alike
  - Stripes join what two neighbours both have on separate paths, in place of a
    key line that said a blank can be similar
  - A row that does not cross the window is said not to be compared
  - A short stretch in its own place inside an inversion keeps its ribbon
  - The `walkrows` layout's label is "Haplotype rows"

## [43.1.1](https://github.com/GMOD/bandage-core/compare/v43.0.0...v43.1.1) (2027-01-01)

### Chores

- The main of the plugin and of panbandage are tested on this core again ([e0f14df](https://github.com/GMOD/bandage-core/commit/e0f14df6f60fa9cf7c0ea0b394a6f0439481666a))
- Take @jbrowse/graph-fold 6.3.2 and @jbrowse/autogen 2.0.3 ([c8cf1cc](https://github.com/GMOD/bandage-core/commit/c8cf1cce4c223806391e1f117adda5f621dac982))

  graph-fold folds a walk of thousands of runs in time that grows with them, not
  with their square. 1,141 windows of eight species, 1 kb to 1 Mb, fold to the same
  graphs as with 6.3.1.
- Take @gmod/gfa-tabix 14.10.0 ([2756ff9](https://github.com/GMOD/bandage-core/commit/2756ff9eda49964a4c62767c5c19195156e43938))

  It adds an entry nothing here loads, and reads with @gmod/bgzf-filehandle 6.9.0:
  556 windows of eight species read as with 14.9.0.

### Features

- On a ruler a small variant of an insertion is left out as one of the reference is ([fd9a85f](https://github.com/GMOD/bandage-core/commit/fd9a85f7038ce22930b93ee2b462e4a85e647921))

  At dog ASIP 23 haplotypes put in 1.5 kb, and the variants of it under 89 bp, the
  size the key says are hidden, each had a loop of its own 35 px or more long: they
  lay in a knot over its first leg and tilted it along the reference.

  An insertion's line, the way through it most haplotypes take, is to its variants
  what the reference is to its own: one whose bases and those of the line it passes
  over come to less than the key's number is left out, and nothing of the line is.
  So is a small variant of the reference that a haplotype goes on from into an
  insertion, whose way in is then hung under the reference from there, a plain link
  (LayoutResult.courses). An insertion some haplotype has in place of a longer
  stretch of the reference is a skip of it, and is left whole. A skip smaller than
  the key's number is hidden like any variant, and may lose one of its dotted links
  or both.

  The host says what it hides and at what zoom (Ruler.hides), and hiddenUnderPx says
  the size, which is the one the key states. What is left is laid out at the scale of
  the whole graph and with the feet of its skips. Loops still share one scale, which
  the longest sets: where clearing an insertion makes its loop longer, the other
  loops of the view are drawn smaller.

### Tests

- A name the spell check takes ([2df590a](https://github.com/GMOD/bandage-core/commit/2df590ac2ba5533fb0273a883b3ea775000e4d10))

## [43.1.0](https://github.com/GMOD/bandage-core/compare/v43.0.0...v43.1.0) (2026-12-31)

Not published to npm. Its commits that 43.1.1 lacks are in 45.0.0.

## [43.0.0](https://github.com/GMOD/bandage-core/compare/v42.1.0...v43.0.0) (2026-12-31)

### Bug Fixes

- A gene's name points at one of its own exons, by choice one no other gene's exon is over: at RHD, RSRP1 was named beside an exon of RHD ([cab4734](https://github.com/GMOD/bandage-core/commit/cab4734b617ac89c77b01b7f01abd57e3622e57d))
- A drawing ends where its haplotypes were all read, and what leaves by its edge says so: RHD's reference went on 16.4 kb at the width of nine haplotypes, and an 86 kb skip that starts 24 kb left of the MHC window seemed to start in it. ADR-014 ([9ab5cbc](https://github.com/GMOD/bandage-core/commit/9ab5cbc8e4883bdc5575f93269e577d4b0f8a688))
- The edge of a drawing with walks is read off the segments the reference steps, not off where its walk line says it starts, which a file's tags need not agree with ([af1415b](https://github.com/GMOD/bandage-core/commit/af1415b63b3d60f887f889d1362572cba2733e02))
- A skip that starts and ends past the region runs over all of the drawing and lands at neither end of it, in every tool: inside RHD's 70.3 kb, 86 haplotypes that lack it were drawn nowhere, and with no walks such a skip came down at the drawing's two ends ([6c763e3](https://github.com/GMOD/bandage-core/commit/6c763e3c7d8c34cc3aa657d164e01ff267523e1a))
- A gene with no exon in view is not named beside another's, and a skip with less of its line in view than an arrow takes has no tip ([a29ec51](https://github.com/GMOD/bandage-core/commit/a29ec516532e5ed61d518a367898196b8af30a21))
- A gene whose exons all lie outside the read is not named beside another's either ([7758551](https://github.com/GMOD/bandage-core/commit/7758551e161fc06e9eab2ce705f1033add332f00))
- A skip that leaves a zoomed pane by its top has no tip or length off the pane ([9523c53](https://github.com/GMOD/bandage-core/commit/9523c536b0747d9bc9d7407fe33bc530c09f87cb))
- An inversion says how many haplotypes have it wherever that fits over its arrow, on a second line where one is too long ([b628280](https://github.com/GMOD/bandage-core/commit/b628280c1d4de280962575fc0acf348fdc103b80))

  At RHD the arrow in view is cut by the skip coming down over it, and the
  name fell back to its length alone.
- Genes on one stretch are each named, C4A, C4B, and only counted, C4A +1, where the names fit nowhere ([4754281](https://github.com/GMOD/bandage-core/commit/475428127a0131b821f9ed5b9ef2e5de29fa9d73))
- Genes standing clear of a packed run keep their exon boxes: the T-cell receptor's segments, out of view, took those of PRSS1 and PRSS2 ([43e9d94](https://github.com/GMOD/bandage-core/commit/43e9d94704f2ab223dab6f5f8cfab8c0bec433b2))
- The ruler counts the contig the host names, and a node takes no more points than a line round the pane ([2b0a6fd](https://github.com/GMOD/bandage-core/commit/2b0a6fd460fb29716462a28636f72db3bb9200ec))

  The one covering most of the stretch could be another contig of the reference
  linked to it, drawn under a ruler that was not its own.
- A view inside a long inversion has its arrow, and its length stands on a second line where one has no room ([cffd232](https://github.com/GMOD/bandage-core/commit/cffd232434dcca38c1142d99e02c566b6e3ac948))

  The stub at the inversion's far end lost the link that joins it to the
  reference, so it was laid out below the drawing and the arrow had nowhere to
  run: 28 of 812 views in four of eight hosted graphs.
- A skip over the whole view is drawn where it carries sequence of its own, and an inversion's length stands over no other's arrow ([b933019](https://github.com/GMOD/bandage-core/commit/b9330192be8eb893f8ae2734679a64489f034dc9))

  Both its links had their feet past the edge and none passed over it, so 76 of
  99 views inside a skip of 300 kb or more said nothing of it. A gate now holds
  every such skip of the hosted graphs.
- A skip over the whole view is one a haplotype's own sequence is under half of, and whose bases the graph holds ([3d2e13c](https://github.com/GMOD/bandage-core/commit/3d2e13c83fb574e01b4adbff51d35a6b503ecb0e))

  A way through the graph that leaves the reference before the view and comes back
  after it was drawn as skipping all of it however much sequence of its own it
  carried: at rice chr11:28,982,169-29,002,169 a way with 103 kb of its own stood
  under "skips 99.9 kb", and of 343 such labels over 35 of the hosted coarse tiers'
  views, 33 stood over as much sequence as they left out. allelesOver now reads the
  least own bases any way carries from foot to foot and draws a skip only where
  that is under half of what it stands over, the rule gfa-to-tabix's own skips and
  scripts/skips-gate.mjs already hold: a way carrying as much as it stands in for
  replaces that stretch, and is kept and drawn as the allele it is. The 310 true
  skips are all still drawn, and the gate's 99 views still say what they skip.

  statedOver, which reads the same skips off a walk file's departures, left out
  neither what the graph lacks nor how long the haplotype's own sequence is, where
  statedSkips forty lines away holds a skip past one edge to both: at human
  chr21:15,360,271 HG00253#2 stood under "skips 1.27 Mb", all of it sequence the
  graph does not hold, which is not known to be skipped, and at chr7:61,400,000 of
  412 haplotypes drawn as skipping 285 had such a gap. Both rules now hold there
  too: 116 haplotypes are drawn as skipping that view, none over a gap, and of 41
  walk views in human, arabidopsis and dog none loses a skip, an inversion, a length
  or a haplotype count the released 42.1.0 states.
- A skip over the whole view is one a fold would draw with its feet in view, by haplotypes counted once, and with no walks a link alone ([c4498bf](https://github.com/GMOD/bandage-core/commit/c4498bf6498e289b130e7c7a82fa79c4c7cce118))

  3d2e13c8 drew a way over all of the view as "skips" where its own sequence
  was under half of what it stood over, and called that the rule gfa-to-tabix's
  own skips hold. It is not: over every forward event of 10 kb or more in the
  hosted human walk file, 1,480 carry no sequence, 1,250 under 1 kb and 21,970
  more, with no step at half. At chr14:105,950,000-105,970,000 it stood 92 lines
  over one view, most over kilobases of a haplotype's own array.

  With walks, the rule is the fold's own. Given both feet, a fold to threads
  draws a walk carrying less than it folds under as the skip from one to the
  other, and one carrying that much as the allele it is: so a walk file's skip
  over all of the view is a jump forward whose own sequence is under the fold's
  threshold (none, where nothing is folded), all of it sequence the graph holds,
  and at least as long as the fold draws. One predicate, skipsOnly, holds a skip
  past one edge and one over the whole view to it, where two rules disagreed.
  Of 41 walk views in human, arabidopsis and dog, RHD's, UGT2B17's and the
  MHC's lines are as they were (86, 229 and 26 haplotypes), and the 92 lines are
  2.

  Three more faults of that line, found by an independent review:

  - A haplotype was counted once for each of its contigs that takes the skip.
    Inside AMY1, chr1:103,620,893-103,715,097, the line said 382 haplotypes,
    which are 247.
  - The runs of N in the reference, which the fold is given, were not given to
    it: a skip of reference that is N for half of it or more says nothing of
    who lacks it (saysNothing, the rule a fold already draws by).
  - A figure with nothing folded took the size of a site too small to show for
    a fold's threshold, and drew a haplotype with 451 bp of its own as skipping
    217 kb at rice chr1:21,933,147.

  With no walks, only a link is a skip over all of the view, and allelesOver,
  which searched for a way through segments off the reference, is gone. A tier
  says of such a segment neither whether it is sequence or a gap in an
  assembly, nor that any haplotype takes two of them one after the other. At
  dog chr14:2,047,732-2,640,149 it drew "skips 592 kb" over a segment of 119 bp
  that the walk file gives as all missing from the graph, 100 of it N.

  Each clause of the rule, deleted by itself, fails a test: 18 of 18.
- A view inside a skip says so however its walks were read: a fold of a window's runs draws the line a fold of its cut does ([b3cac67](https://github.com/GMOD/bandage-core/commit/b3cac6747b12f84a7f344946734cbff0c988ff9b))

  A fold of runs, which JBrowse's track tries first on every graph with a walk
  file, added no line over a view that lies wholly inside a skip: only
  foldedCut did. At human chr1:25,290,001-25,300,000, inside the 70.3 kb that 86
  haplotypes skip at RHD, the track drew the reference alone, and the line came
  and went with the zoom, there once one foot of the skip was inside the cut.

  The rule is held once. statedOver takes what was read over the span drawn,
  by either route (ReadOver: the span, the haplotypes with a step there, the
  departures over it), and withStatedSkips adds its lines to a fold. A cut's
  tables give that as before, and foldThreadRuns gives it from the runs' own
  `drawn`, walks and `departing`, with the fold's threshold and the runs of N it
  was given.

  On the hosted files the two routes state the same lines, the same feet and the
  same haplotypes: at 42 of 43 views in human, arabidopsis and dog, the runs
  refusing the other, and at 123 of 125 more inside a departure over five
  species, the runs refusing two. Without the runs of N the runs route drew 463
  haplotypes skipping 50 kb of N at chr1:223.58 Mb, as the cut route once did.

  Each clause and each argument handed over, 31 in all, fails a test when
  deleted or changed by itself. scripts/fold-runs/equality.entry.ts compares a
  cut's foldThreads with the runs' fold less these lines, which foldThreads has
  none of.
- A gene standing alone keeps its exon boxes: PRSS2's went, each taken for its own neighbour by rounding ([f6d65bb](https://github.com/GMOD/bandage-core/commit/f6d65bb0d56b448479c81f3b1a4d426a87a45b90))

  An outline's end is its own where no other outline lies up to two lines' width past it. The first point looked at is half a line past the end, just as far from the outline it was measured from, so on a node a fiftieth of a unit off level rounding put PRSS2's points 1e-13 px inside their own boxes, and all five exons at chr7:142,740,001-142,780,000 went. An outline no longer counts as its own neighbour.

  The T-cell receptor's segments beside it failed the same way. By the ends they have, most genes there stand apart at every zoom tried.
- Sequence that alone goes on from an end of the reference no longer takes the reference off the ruler ([1fc5169](https://github.com/GMOD/bandage-core/commit/1fc516931b86dcbdde5bc1ee47beb8217b7205a4))

  At mouse Myo5a one strain leaves at the last base of the cut's reference, with
  492 bp of its own. mergeRuns made one run of the two, and splitRuns shared it
  out by the reference's length in the ruler's units and the strain's in
  Bandage's, whose floor is 5: the last 108 kb of the reference were drawn 4,355 bp
  short, 1 kb of it in view. At the reference's start it moved all that follows.

  On a ruler a run is now the reference alone, of one contig, or none of it
  (offRuler). Of 750 views of the cattle graph at 20, 60 and 200 kb, 103 were more
  than 3 px off the ruler, and of 737 of the mouse graph 15; none is now.
- The size a label counts replaced reference as none under is the one the key says is hidden, at any zoom ([30d54bc](https://github.com/GMOD/bandage-core/commit/30d54bc03d06e715d35c31f514ec3a6c3d786dba))

  It was a fold's threshold alone. Unfolded, small variants are hidden by the zoom:
  at dog ASIP the key says those under 89 bp are, and one walk of 24 leaves out 81
  bp, so its loop was written "1.6 kb" and not "adds 1.6 kb".

### Chores

- This core is tested with panbandage's and the plugin's level-by-default branches ([5d85221](https://github.com/GMOD/bandage-core/commit/5d85221ff908ef53f9ee46fa83ff8e19f40438b6))
- Graph-stress-layout ^2.0.0, and this core is tested with the plugin's open-items branch ([38e01c5](https://github.com/GMOD/bandage-core/commit/38e01c53f8c0f27d9086756d847b9b7a035e8313))
- The spell check passes over a file of gene names ([220f6cb](https://github.com/GMOD/bandage-core/commit/220f6cba47a3543297d3f45cae7bef0d2900ffdb))
- The claims gate runs where the release is made ([65cd49e](https://github.com/GMOD/bandage-core/commit/65cd49e7ef69c60ad55c506300f5bc010c756805))
- The skips gate judges every tier in both directions, reads what it judges by itself, and fails where it looked at nothing ([d2cdecc](https://github.com/GMOD/bandage-core/commit/d2cdeccbc4ef9434e73755ba08f3b058507e3385))

  It passed without looking: its only guard was that some tier file was there,
  and a tier with no view to judge printed ok, as fly did. It also asked the
  package's own loadGraph whether a cut states a skip before counting it, so a
  change that stopped a skip being read took it out of the gate rather than
  failing it: on a build whose loadGraph returns no links, 23 skips left the
  gate unreported.

  It now finds every way of 300 kb or more by its own search of a tier's rows,
  through any number of segments, and reads whether a view's cut holds one off
  the reader's text. A view inside a link must say "skips", and a view inside
  ways that carry sequence must not: 305 views over the eight tiers, 23 and 282.
  A missing tier, a tier with no view to judge, and a way the reader did not
  return are each red, and so is a planted fault a passing view does not catch.

  It is red on the build of 3d2e13c8, where 271 views say "skips" over an
  allele, and on a build that draws no line at all.
- Take @gmod/gfa-tabix 14.9.0 ([a31cf0d](https://github.com/GMOD/bandage-core/commit/a31cf0de650035dfb5dca6b6aa01219a6636761b))
- Take @jbrowse/graph-stress-layout 2.0.1 ([8b78fd8](https://github.com/GMOD/bandage-core/commit/8b78fd8c03566651e1446dad3246c9302f75bd1f))

  A loop stands on the feet of the way that carries the most bases, and skips are
  drawn in only as far as the longest loop needs: at dog ASIP the 1.5 kb insertion
  lay flat along the reference.
- The claims gate lets the gate's own script lay out the website it reads ([74ecb7b](https://github.com/GMOD/bandage-core/commit/74ecb7b0aa3f266c545d461838bd0c46680aa5df))

  It archived jb2hubs' sources itself, with the lockfile and hubtools one folder
  above where hubs-stack.sh reads them, so the stage that reads the pages stopped
  on a missing pnpm-lock.yaml. The stage had never run: an earlier stage was red
  first.
- Take @jbrowse/graph-stress-layout 2.0.2, whose search for clear places ends ([be0bfbc](https://github.com/GMOD/bandage-core/commit/be0bfbcaaa01f447e467a791e9ebff260949ae07))

  Tomato chr5:38,432,301-38,432,658 and fly chr2L:5,210,646-5,213,646 had not
  drawn after 85 s.

### Features

- **BREAKING** A graph with a reference is drawn level where no engine is stated; one whose reference passes a node twice keeps its rings ([c93c043](https://github.com/GMOD/bandage-core/commit/c93c043ef5639c8067167de9eb567c64b0427b5b))

  engineSettingsOf takes the graph, and GRAPH_DEFAULTS no longer names an engine: layoutEngineOf does.
- **BREAKING** Exon outlines are boxes, flat at their ends, in every drawing, and none is drawn where most genes' boxes run into one another, as over 323 kb of E. coli; exonStretches takes no spanPx ([c6fb1c2](https://github.com/GMOD/bandage-core/commit/c6fb1c2bbe0d15737e73d08d904efc8d3ab12370))
- A skip that runs out of the pane has a tip at the edge and says all it skips over the part in view, at places continuous in the pan; an inversion is named over the part of its arrow in view and never beside it, and a gene on its own exons in view, clear of the pane's edge ([8c44376](https://github.com/GMOD/bandage-core/commit/8c443760a53a416b3a02c73e788e81623e2e60ab))
- **BREAKING** A rainbow with a period gives each value its own hue, whatever the domain, and walkRowsKey's ramp swatch holds the stops of its range ([2e6b8f1](https://github.com/GMOD/bandage-core/commit/2e6b8f1d6775d5cfd75446c71b2ff0242e530a91))

  scale.period is how much of the field the hues go once round the circle in,
  counted from 0, so two cuts of overlapping regions paint a base alike.
  rampGradientStops and rampGradientCss take the ramp's domain, in place of the
  constants RAMP_GRADIENT_STOPS and RAMP_GRADIENT_CSS and walkRowsKey's rampCss.
- **BREAKING** A skip a lifted walk takes, or that a lift fades, has its tip and its length where it leaves the pane ([f25e786](https://github.com/GMOD/bandage-core/commit/f25e786b4a3dbee25066830bcca74b306533020b))

  labelsSkips, which was labelsOpenSkips, has every skip write how much it
  skips for a host that writes no other length while walks are lifted. Each
  lane of a skip has a tip of its own ink, and the skip one length.
- **BREAKING** A gene on the reference is named under the middle one of its exons in view, else over it, else a row further out, and a loop's name keeps to its loop's side ([ccc6276](https://github.com/GMOD/bandage-core/commit/ccc6276776006112aed9f7a25cef89c4912d225c))

  One rule for every pan: straight under or over the exon, in from the pane's
  side by as much as holds the name whole. A plain link is not in its way, an
  inversion's arrow is. TNXB, which runs off the view of C4, was named at its
  edge. GenePin's exonsAt is now drawnExons.
- **BREAKING** A rainbow with a period runs from green to violet and back, clear of the gold exons are outlined in ([4cfcf48](https://github.com/GMOD/bandage-core/commit/4cfcf48ed297a95627ddd0363eed4761d2ca28cc))

  Round the whole hue circle, RHD's bar was red to orange and its exon boxes were lost on it.
- What a skip that runs out of the pane skips is written larger, in bold ([854139f](https://github.com/GMOD/bandage-core/commit/854139fbc199ad00ace8dd2e9944aa8563201d1e))
- **BREAKING** A size label says what its number is: skips, adds, or N replaced by M ([8029ba8](https://github.com/GMOD/bandage-core/commit/8029ba8f1c96458d0fe72ae5433460ead5073e15))

  A bare number meant what is left out on an arch and what is carried on a loop.
  At tomato CSR an arch over 872 bp of reference read "407 bp", its own sequence;
  it now reads "872 bp replaced by 407 bp".

  - `skips 5.9 kb` on every skip, as on those that run past the window
  - `adds 200 bp` where the haplotypes leave no reference out for it, or less than
    the size the key says is hidden
  - the length alone where some leave reference out and some leave none, where it
    can't be told, and where "skips" or "adds" does not fit
  - `872 bp replaced by 407 bp` in full or not at all, outside the bend where it
    does not fit on the line

### Other Changes

- A level drawing's loops run down to the reference, spaced for the size it is fitted at ([d9f3f81](https://github.com/GMOD/bandage-core/commit/d9f3f8107e4f5b4ffe75224edd83ae2614d81599))

  - forceLayout tells the stress engine how far apart two lines read as two,
    and lays the graph out again where deep loops shrink the drawing
  - only a piece lying in the reference's ink is moved off it; moving each
    node of a loop left it on square steps and bare stubs
  - the engine's sides are kept, so an arch is never turned under
  - a lifted walk's skip is painted over the other lanes to its own

  Needs the graph-stress-layout after 1.1.0: src/layout/levelLoops.test.ts
  fails on 1.1.0.
- A lifted walk's short skips no longer cut through the foot of another walk's arch ([08aa9b0](https://github.com/GMOD/bandage-core/commit/08aa9b0241ba4ede5b9353d9d650c59575cd8aad))

  CFH's HG02055 lane arched from its own lane and seemed to land on
  HG00097's: a skip of that walk two px long was painted over the foot.
- Loops are spaced on the ruler a host passes, unfinished when its builder stopped ([4985b51](https://github.com/GMOD/bandage-core/commit/4985b513c653e44d280f54c5ccf5ea293d1a12a9))
- Tests of loop lengths and short skips say what they are for, not one grid's numbers ([510cf1a](https://github.com/GMOD/bandage-core/commit/510cf1a94930c4766bded71c4f06d9dfc49d1cf1))

  A loop's length has 48 places along it, tried nearest its middle first
  with no tie left to rounding.
- Tests of a drawing laid out on a host's ruler ([7c3c246](https://github.com/GMOD/bandage-core/commit/7c3c2464f9d2f769bf6262be792114bd16892b6f))
- Two loops a walk takes one after the other each write their own length ([7a7fb48](https://github.com/GMOD/bandage-core/commit/7a7fb48646feb2e6485c563b2d7d2edb4659e86a))

  CYP2D6 unfolded wrote 27.3-27.4 kb on a loop of 13.7 kb, drawn no larger
  than the 13.7 kb one beside it, and C4 26.4-32.8 kb on one of 26.4 kb.
- Every link and skip is 1 px, and a node of one haplotype 2 px, so thickness counts haplotypes on nodes alone ([4540155](https://github.com/GMOD/bandage-core/commit/4540155d7dd875f68fa3e0064339a525fb07d142))

  A skip as thick as its walks read as a thin insertion: both are lines of grey.
  The key has one thickness row, and its skip and inversion rows are drawn at the
  drawing's weight. LINK_PX is 1 and MIN_WALKS_PX 2; links.encoding.strokeWidth
  defaults to that one value. A spec stating a field, or a scale alone, still
  draws links by it, on the nodes' scale; resolve.scale.strokeWidth 'independent'
  with links at one width is named as doing nothing. The layout's clearance
  allows for the new least width.

  A skip arches from three times its stroke, so thinner ones arch at shorter
  spans, and an open skip's words fit where thicker lines left them no room.
- Every skip is a row of round dots, so it reads apart from a link, an inversion's rail and a thin node ([dde518b](https://github.com/GMOD/bandage-core/commit/dde518bfecb15a687d0eabcaada6a3850b559bc2))

  A skip and a plain link were one grey line with opposite meanings: a skip leaves
  sequence out, a link joins it. The dots are 2 px wide and 3 px apart, drawn one by
  one with one on each foot, the same on a canvas and in a figure's SVG, and still
  dots in a figure at half its size. The key's skip rows are dotted too. A lifted
  walk's lane stays solid along a skip, and the key's arch with it.

  deletions.encoding.strokeWidth is the width of the dots. figureData's nodes and
  edges gain a dotted column and graphKeyMarks a dash one, a KeyMotifStroke gains
  dash, and a skip's KeyMotifSwatch gains lane.

  An exception to jbrowse-components ADR-268, whose dashes broke up at a hairline
  and in a downscaled figure.
- Nodes of a fold to threads are drawn up to 7 px, where they were 14, and hide the same small sites ([50720c9](https://github.com/GMOD/bandage-core/commit/50720c959b309db4e40c715954a4e291e6cfb9f4))

  At 14 px a loop every haplotype takes drew as a slab and a tangle on it as a
  blot, as at dog ASIP. The limit a site is hidden under is 2π times the widest
  node, so it would have halved too: it stays that of a 14 px node.
- The key no longer says "loops: coding genes, may miss some" ([ce793c4](https://github.com/GMOD/bandage-core/commit/ce793c415b46477a31a837a0119420623c112c6c))

  It said that of the genes on a loop only protein-coding ones are drawn, and that
  a loop with no gene named may still carry one. Two readers new to the drawing
  could not tell what it meant. The JBrowse plugin's docs/genes.md says both.
  GraphKeyOptions loses siteGenes, which only held the line's place.
- A highlighted haplotype's lane is half as wide, as the nodes under it are ([75b1d17](https://github.com/GMOD/bandage-core/commit/75b1d1789f925b08d20bac4bac80ab4d342dc4aa))

  4.5 px plus 1 px per e-fold of haplotypes, where it was 9 and 2: over a band of
  at most 7 px a lane of 9 to 21 px covered what it lit.

### Performance Improvements

- On a ruler a line is laid down with the points its bends need, and the sites on a node measure it once ([36cdf3f](https://github.com/GMOD/bandage-core/commit/36cdf3f34a46dd50979593523f8dd2a2ab9cb8c0))

  At 6 px a piece a straight reference had hundreds of points. Each of thousands
  of hidden sites measured it anew, which held the page 2.7 s over 800 kb of chr12,
  and each step of a pan weighed every label against every piece, 1.5 s at AMY1.

### Reverts

- Position colours run over the stretch drawn again, a full rainbow, as released ([778dac3](https://github.com/GMOD/bandage-core/commit/778dac371f4df97167e6e16e10147afb8a18439a))

  The owner's choice: hues by coordinate gave two places in a view one colour and
  left a view nearly one hue. A pan that fetches a new stretch changes colours
  again.

### Tests

- The view-edge tests' pane holds the top of the arch, which the loops' spacing draws taller ([e5f7f47](https://github.com/GMOD/bandage-core/commit/e5f7f47a03258c362e408e433299bf4b47164042))
- C4's loops hang from one bare link, not four ([e692471](https://github.com/GMOD/bandage-core/commit/e69247199198d5016a3b26491ff131ed00d1fa94))

  graph-stress-layout stands a loop on the feet of the way through it that carries
  the most bases. Each 33 kb loop at C4 now starts and ends at one place, where it
  stood across the 6.3 kb between the outermost links into it, and those links hung
  bare. It needs the engine release that follows 2.0.0.

## [42.1.0](https://github.com/GMOD/bandage-core/compare/v42.0.0...v42.1.0) (2026-12-28)

### Chores

- Take @gmod/tabix 3.13.4 ([43be377](https://github.com/GMOD/bandage-core/commit/43be3770b6d176ccd27df17ba12947d3a7e43a4f))
- Take @jbrowse/graph-fold 6.3.1 ([3eb1be8](https://github.com/GMOD/bandage-core/commit/3eb1be8d351533eba18e9c876fb1f3f75247770e))

  Two passes of the same reference that differ at many small places are a
  repeat, so whole chr14, chr16 and chr22 no longer fill with 1 bp events.
- This core is tested with the plugin's wide-windows branch, which draws from an events file's lines ([882f44c](https://github.com/GMOD/bandage-core/commit/882f44c8a6256dc24c2b69835f7e66d13787b757))

  The skips-only branches of panbandage and gfa-to-tabix are on their mains.

### Other Changes

- Preversion starts with own-deps, and our packages move to latest ([352fa53](https://github.com/GMOD/bandage-core/commit/352fa53261cc679dba3be8f39e1b21be4616261b))

  @gmod/gfa 1.2.0 to 1.2.1, @gmod/gfa-tabix 14.6.0 to 14.7.0, @gmod/tabix 3.13.2 to 3.13.3, @jbrowse/autogen 2.0.1 to 2.0.2. '@gmod/*' and '@jbrowse/*' are exempt from the release-age quarantine.
- Generic-filehandle2 moves from 2.7.3 to 2.7.4 ([6dbadb7](https://github.com/GMOD/bandage-core/commit/6dbadb7bf562acb54f4245cd83fefbdaa95f67bb))
- Runs that a reader has folded at a threshold fold to the graph that whole runs give, with graph-fold 6.3.0 ([e78f2eb](https://github.com/GMOD/bandage-core/commit/e78f2eb13787e242912adf7a2d22f1a4d277b61e))

  @gmod/gfa-tabix 14.8.0 leaves the small changes of a window out of its stretches and lists them in
  `foldedAway`. The fold passes the list on. A listed change over reference that is N is no change,
  as before.
- Wide windows and whole chromosomes fold from the lines of an events file, and a number they can't give is left out ([d399903](https://github.com/GMOD/bandage-core/commit/d399903c19edf4f2e97475027ec158954464f3ec))

  `getLineRunsForRange` says how many bp of small changes a stretch has, and not where. The same
  changes, threads and counts of who carries a change are drawn. There is no count of hidden variants:
  the key says `Not every change is drawn`. A reference node and its links have no count, share or
  names of haplotypes, in the hover, the labels or the key. Their width is by the haplotypes drawn
  through them, and the key says so. A thread has no amount of smaller differences, and no place on
  its contig where the read cuts it. An inversion's rail has no bp.
- A fold of an events file's lines is limited by the steps it draws, not by how many pieces a haplotype is in ([cbc97fa](https://github.com/GMOD/bandage-core/commit/cbc97fa66cb2795aa54cdc74ae74cbf965201587))

  A haplotype is in 5.8 to 7.8 pieces over chr1, so the limit of 1.5 refused every whole chromosome.
  It guards against the work of a window with every small change in it, and stays for those. Lines
  have few stretches there. What makes a fold of them too large is its steps: 12.6 million over chr14
  with 463 haplotypes, where chr1 has 250,000. Past 3 million the fold is refused with the count.
- Takes @gmod/gfa-tabix 14.8.0, and refuses a fold of lines read for a smaller one where it joins pieces the lines can't answer for ([d13345c](https://github.com/GMOD/bandage-core/commit/d13345cc263881496a950d816a1b27896e7410ff))

  - `getLineRunsForRange` keeps what a fold at its `threshold` needs of a contig's pieces with less than that between them. A fold at more joins pieces further apart, and could draw small events that no walk has. Such a fold is refused with a `reason`, and the host reads the lines again at the new size
- Where how many variants a fold hides can't be known, the key says the size they are under ([e255b56](https://github.com/GMOD/bandage-core/commit/e255b56363dbaa2eac413c13b91d14ab943b723a))

  A fold of an events file's lines hides variants whose number the lines
  don't hold, and the key said "Not every change is drawn". It now says
  "Variants under 1.6 Mb hidden", as a counted fold's line does without its
  number. A coarse tier's cut keeps the old words, since no size holds there.

## [42.0.0](https://github.com/GMOD/bandage-core/compare/v41.0.0...v42.0.0) (2026-12-27)

### Chores

- A core that rewords a spec key's description no longer fails on the plugin's generated doc ([e0635d6](https://github.com/GMOD/bandage-core/commit/e0635d682db295a3ecbea4ba61a73bc82c26b1f4))

  The plugin's configDoc.test.ts holds its docs/config.md to the descriptions
  of the core it has installed. Run here on the packed core, it failed the Push
  of 40.4.0 on main, where labels.carriers.show was new, though nothing in the
  plugin was broken: the doc is rewritten by the plugin's autogen when it takes
  the release. The job leaves that one test out, so a change of words needs no
  core-next branch in the plugin.
- A core commit names the consumer branches it is tested with ([d75efcd](https://github.com/GMOD/bandage-core/commit/d75efcd4f2c5b40d0f967b22d6ed2c4a2e3e8fc2))

  The consumer and known-variants jobs took a core-next branch wherever a
  consumer had one, so while one session's core-next was up, every other core
  branch was tested with a plugin made for a different core. push.yml now states
  a branch for each consumer, main unless a commit says otherwise, and main is
  tested where the named branch has been deleted. The lookup fails where GitHub
  does not answer, where it had gone on with main.
- This core is tested with the skips-only branches of the plugin, panbandage and gfa-to-tabix, whose tests expect its words ([ab9decd](https://github.com/GMOD/bandage-core/commit/ab9decda141f6ed0982db2fbb968eb1908df3822))

### Features

- **BREAKING** A label says what a haplotype's walk does, skips 45.5 kb or adds 4.9 kb, and never deletion or insertion, in every species. A graph can have a haplotype skip a stretch that its own contig has near by, and nothing in the walks tells that from a loss ([573e810](https://github.com/GMOD/bandage-core/commit/573e81089ec2b5973a2c3d482239ece827b3db41))

  With a list of moved copies, a skip says how many of its haplotypes are on it: at AMY1, skips 94.2 kb, 373 of 452 spanning haplotypes; 316 of them may have it near by. It says may, since the list also names haplotypes that could not be checked. The label was a deletion of 57 haplotypes and 316 more, counted by what else each walked in the window, which another width of view could change. Its words are the same at every zoom now.

  The hover over a node off the reference says which two bases it lies between, for one that replaces reference too. The marks of a coarse tier, the key and bandage-haplotypes' figure and table use the same words.

## [41.0.0](https://github.com/GMOD/bandage-core/compare/v40.4.0...v41.0.0) (2026-12-27)

### Features

- **BREAKING** A gene on a loop is labelled with how many haplotypes have it there. Where each one read has it that is all who take the loop, GSTM1, 86 hap.; where some lack it, how many of those read do, FCGR3B, 43 of 82 hap., and the genes most have together are drawn. In how many it is an extra copy is no longer said: 11 were given for FCGR3A at chr1:161.511 Mb, where 3 of them have FCGR3B in place of the reference's, and 82 for that FCGR3B, where 42 have one. No gene is named with a question mark. siteGenePins takes no reference genes ([7697248](https://github.com/GMOD/bandage-core/commit/7697248d595e2ee4c391e467d9f594b92a6b77f1))
- A list of moved copies tells a deletion from a stretch that the haplotype has near by. The graph has 463 HPRC haplotypes skip 21.7 kb at chr11:1,894,044 that their own contigs have turned round, 24 kb further on, and the label said deletion 21.7 kb, 463 haplotypes. foldThreadRuns, foldThreads and foldedCut take the list's lines on the read's sequence as movedCopies, as @gmod/gfa-tabix's MovedCopiesFile gives them. A haplotype that is named for a stretch has as much of its own beside every skip inside it, however short, and one that skips 1 kb or more and is not named lacks it: no length is compared. What it adds inside the place of a copy is no insertion: skips 79 bp, adds 23.2 kb to 24.3 kb, where it said 23.2 kb to 24.3 kb in place of 79 bp. movedCopies: 'unread', for a list that can't be read, calls nothing a deletion or an insertion ([f91fa0d](https://github.com/GMOD/bandage-core/commit/f91fa0de654afbf5c7da30a8a3cd9c3557e28069))

## [40.4.0](https://github.com/GMOD/bandage-core/compare/v40.3.0...v40.4.0) (2026-12-27)

### Bug Fixes

- A wide view with a gap in the reference is folded in seconds again. Each stretch of each walk searched all of the reference twice, so dog chr26:25.75-26.37 Mb took over 13 minutes and froze JBrowse, where 40.1.6 took 23 seconds ([e99113d](https://github.com/GMOD/bandage-core/commit/e99113d4df49178c9f9f338968d188b0adbb2da0))

### Features

- Labels.carriers.show: false names a gene on a loop with no count of haplotypes, for a page that states none: GSTT1 where it read GSTT1, 215 hap. A gene with several copies on one loop is named once, where HPR's four had a name each ([fced667](https://github.com/GMOD/bandage-core/commit/fced6672eaa794baa6a2802b5e0517f2d44dca83))

### Other Changes

- Gfa-tabix 14.6.0, tabix 3.13.2, generic-filehandle2 2.7.3, TypeScript 7.1.2 and tsrs 7.1.0, both out of prerelease, jsdom 31.3.0, oxlint 1.99.0 and oxfmt 0.84.0 ([c1b0486](https://github.com/GMOD/bandage-core/commit/c1b0486afd4b192f36bf3842732e0e165a51107c))

## [40.3.0](https://github.com/GMOD/bandage-core/compare/v40.2.0...v40.3.0) (2026-12-26)

### Bug Fixes

- Reference is said to be deleted only for the haplotypes that lack it at the place. One with another walk on the stretch, on its contig or another, skips it and has it elsewhere, one with a piece of its own of the same size beside it has as much there, and one whose contig runs opposite ways at the two sides, or of which the read holds one side, skips it. Dog Sonar#1 was said to have a 413 kb deletion at chr26:25,858,085 with 388 kb of it on its contig's other pass, and 109 human haplotypes with two C4 genes one of 32.7 kb, their second copy set down 12 kb before it ([41526c2](https://github.com/GMOD/bandage-core/commit/41526c26a22f0fbcd4ea487082d8474dbfcf698f))

  The key says of haplotypes that break off that some of each is left out, in place of what the graph lacks.
- A bubble where no allele's length is known, the reference's having a gap too, is labelled `unknown length`, as the next gfa-to-tabix writes them. It would have read `NaN bp`. The gap is said to be in an assembly, not the assembly, since it can be the reference's ([da3273d](https://github.com/GMOD/bandage-core/commit/da3273d4fe6b85a8172d33865f3e7c06719ebdf6))
- A haplotype is no longer said to lack a gap in the reference, or to have something in place of one. Human chr10:47.78 Mb said 47.4 kb in place of 90 kb for 459 haplotypes, where GRCh38 has 90 kb of N ([ae39b30](https://github.com/GMOD/bandage-core/commit/ae39b30d2f21f03c0febfa8c85610dcb667f4489))

  foldThreadRuns takes the reference's runs of N, `referenceGaps`, as @gmod/gfa-tabix does. A walk that skips reference at
  least half N, with less sequence of its own there, is drawn on the reference and nothing is said of it, and so is one
  whose known bases come to less than the fold draws. It is the rule of gfa-to-tabix fold --drop-n-skips.

  Beside an inversion the stretch outside it grows over the gap, where the window holds both sides of the inversion.
  Mouse chrX:168.86 Mb said "skips 50 kb" beside one.

  foldThreads and foldedCut take the same list, so a window folds alike from its runs and from its cut. With `unread` a skip is
  said to be one and not a deletion, since nobody knows whether the reference is N there.
- Reference is said to be deleted only where the read reaches the skip's own length to each side of it, or the reference ends there. A copy set down beside a skip was missed where the read stopped before it: at C4 a read of chr6:31,990,000-32,035,000 said 155 haplotypes lack 32.7 kb that 46 lack, and says now that 155 skip it ([541e370](https://github.com/GMOD/bandage-core/commit/541e3700d96789e0643f38e0c370529d738107ef))

### Chores

- The known variants are read from gfa-to-tabix's core-next branch where it has one, as the plugin and panbandage are ([53edf30](https://github.com/GMOD/bandage-core/commit/53edf300192a3e9b7810178c3f6b5a820aa83eaf))

### Features

- An arrowhead is drawn only on a link that goes back along the reference or turns strand, straight or through an unbranched chain off it. A head was drawn wherever one fit, so of two insertions a small one had a head and a 48 kb one none. The links the reference's own walk takes back through a repeat are not marked: 0 of LPA's 5,195 and 32 of C4's 4,501 are. A head is drawn at any zoom, shrunk on a short link, one for all that end within 24 px, and keyed "link goes back or turns strand". `links.arrows.show: false` draws none, and `links.arrows.every` one on every link with room, as a graph with no reference has. `links` is named as a fallback under a tube map and walk rows, which draw none ([5ee23c3](https://github.com/GMOD/bandage-core/commit/5ee23c34f8afdd7766265285a31acf83eafabbbf))

### Other Changes

- Steps are pushed one at a time, as a window of a base-level graph has more than a call takes arguments ([f2a668d](https://github.com/GMOD/bandage-core/commit/f2a668d40904f8ba58d503d71075e0e7de2b6d00))
- An inversion says how long it is, as a deletion does: "inversion, 3.7 Mb". It said so only where part of it was out of view, and chrY's, 8p23.1's and 17q21.31's said "inversion" and no more ([803ddf7](https://github.com/GMOD/bandage-core/commit/803ddf7da4b8064adda57159ce63e7caf60a2c81))
- The length of an inversion stands only where its own arrow is the nearest under it, and the inversions gate asks for it wherever no other overlaps ([d872c99](https://github.com/GMOD/bandage-core/commit/d872c9999c65077780df9b9a1ed072e64d4e6e49))

  At human chr16:70-74 Mb "inversion, 16.6 kb" stood past the end of an arrow of 4.3 Mb.
- Two inversions drawn on one spot give no length, and no spread over a rail's lines ([8c7a1d0](https://github.com/GMOD/bandage-core/commit/8c7a1d08dd57c3e2ad8d7ce78c23964c65d762b0))
- An inversion gives its length where both its links are drawn: a turn with no link back, as one of 57 kb in human chr7:69 Mb, says where one end is and no more ([8c339fe](https://github.com/GMOD/bandage-core/commit/8c339feca41fc3de697efa2f5cbe4083664cd040))
- The fold's tests hold the length an inversion states: 866 kb at 17q21.31, where HG01123#1 reads GRCh38 45,578,419-46,444,470 reversed, and 8 and 12 kb on the graphs made by hand ([6b94cbb](https://github.com/GMOD/bandage-core/commit/6b94cbb4a491eb53921757131a8734866861067b))
- The hosted HLA class II cut starts 6.6 kb before a deletion of 24 kb, so its label says skips ([cad49fd](https://github.com/GMOD/bandage-core/commit/cad49fd3d780fb32e95a6bc04af5bc0a0fede0dc))
- An inversion gives its length only where a haplotype reads the whole stretch backwards. At dog chr15:17.12 Mb the label said 25.5 kb, where 22 dogs read 15.8 kb of it so and have a piece of their own in place of the rest ([9fbf2a7](https://github.com/GMOD/bandage-core/commit/9fbf2a79f012629b28431b18cc154f02e36e74a4))

## [40.2.0](https://github.com/GMOD/bandage-core/compare/v40.1.6...v40.2.0) (2026-12-26)

### Bug Fixes

- A gene on a site named AMY1 is a copy of the reference's AMY1A, AMY1B and AMY1C, as in a file that names copies by their bases and gives the name they share to one it cannot tell. Its label had read as of a gene the reference lacks ([5b48878](https://github.com/GMOD/bandage-core/commit/5b48878fa53456c180ee6232f5b521f767e4e18e))

### Chores

- Each push draws the variants we know on the live files, the true ones and the false ones we once drew. 40.1.5 drew a 90.7 Mb deletion in mouse and nothing here saw it ([744e2b3](https://github.com/GMOD/bandage-core/commit/744e2b3e34a57308befe21114b1e37a2fdb4986a))

  The table and the check are gfa-to-tabix's, scripts/check-deletions/known-variants.tsv. It takes a minute.

### Features

- SiteGenes names the genes some haplotypes carry on their own sequence off the reference, from the annotation of a few of a site's carriers, and figureSvg and figureData draw them on its node with how many haplotypes it has: GSTT1, 215 hap. on the 54 kb insertion GRCh38 lacks. Where the reference has the gene too, the label says in how many of them it is an extra copy: 2 of 86 at GSTM1, where the other 84 skip the reference's, and 10 of 106 at C4. A gene is given where more than half of the carriers read have three quarters of it there, with a question mark where fewer do, and not where their annotations put different genes in one place ([915e78e](https://github.com/GMOD/bandage-core/commit/915e78e3a821687547fb4fb350109aa66e799d39))

## [40.1.6](https://github.com/GMOD/bandage-core/compare/v40.1.5...v40.1.6) (2026-12-25)

### Bug Fixes

- Nothing is said of the reference between two alignments of a contig: not that it is deleted, nor that what the contig has there is in its place, at any zoom. Mouse chrX:31.4 Mb said 57.9 kb was in place of 90.7 Mb, across a break of 7 bp, and human chr22:25.3 Mb said an 82.9 kb deletion that the assembly doesn't have ([3dcbf75](https://github.com/GMOD/bandage-core/commit/3dcbf753196e1ec53e1438a135f3b0dbe25f66bb))

  40.1.3 stopped at such a break unless the skip was under the fold's threshold, the contig had that much
  sequence of its own there, or the graph lacks 10 kb or more of the contig, as where Minigraph-Cactus
  clipped it. All three are gone: a thread stops wherever the graph lacks bp of the contig and the
  reference goes on further along. Nothing in the file tells a true deletion from a false one there.

  The key says where such threads stop and how much of the contig the graph lacks, however little that is.
  Before it said so only from the fold's threshold up. In a figure the line goes beside the scale's, where it
  takes no room from the drawing.

  Real deletions that only such a break shows lose their label. In human that takes a fold of over 10 kb:
  at 14.1 kb, the widest a track draws, 27 real ones at 15 places go with 25 false ones.
- A small change that starts where a long inversion does is drawn on a wide view of a coarse tier. The inversion took the one place its column of the reference has for a small change, though its size alone gets it drawn ([08245e5](https://github.com/GMOD/bandage-core/commit/08245e5468ffac8262852799024afd050b53fcb2))

  A cut's fold keeps every site at or over its size and, in each 24 px column, the largest that starts
  there. An inversion's link at or over the size is now left out of that contest. One under it is picked
  as before.

  At chr15:30.6 Mb over 20 Mb a 52 kb deletion had folded for a 1.5 Mb inversion. Over every 2, 5 and
  20 Mb tile of the human, dog and rice tiers, 4,265 cuts, this draws 257 more pieces and skips and
  leaves none out.

## [40.1.5](https://github.com/GMOD/bandage-core/compare/v40.1.4...v40.1.5) (2026-12-25)

### Bug Fixes

- A bubble's label says when an allele's length is not known, for a gap in its assembly, as gfa-to-tabix 6.8.2 counts them. With every other allele so, it stated the reference's length as every allele's ([717d5e9](https://github.com/GMOD/bandage-core/commit/717d5e91064ee0ea7530f06f87e60e675cc984e9))

### Performance Improvements

- A tube map's box outlines take less time to draw on each frame of a pan or zoom. The boxes' y values are sorted once per picture, where every frame sorted them twice. The outlines are drawn as before ([94e2dec](https://github.com/GMOD/bandage-core/commit/94e2dece7f9c790fa631033f5d8713d5b6adf7a9))

## [40.1.4](https://github.com/GMOD/bandage-core/compare/v40.1.3...v40.1.4) (2026-12-25)

### Bug Fixes

- A gene's name over a tube map stays whole at the edge of the pane, where in a crowded row it slid past the edge and was cut off, as ATP6V1G2-DDX39B's was in the HLA region ([5d5b881](https://github.com/GMOD/bandage-core/commit/5d5b881e875ecdeac48b6e6a17ee97e2b74b42b9))

### Other Changes

- Tubemap-core 10.0.0, which refuses two nodes of one name and two tracks or reads of one id. It draws every tube map here as 9.1.1 does: its new count of haplotypes is for bands, which are not drawn here ([4f4c378](https://github.com/GMOD/bandage-core/commit/4f4c378b120196450ff3575f20c93339f849e981))

## [40.1.3](https://github.com/GMOD/bandage-core/compare/v40.1.2...v40.1.3) (2026-12-25)

### Bug Fixes

- No deletion is drawn or named where a contig's alignment breaks off and another picks up further along the reference: neither steps over what is skipped, and the second can lie on a copy the aligner took for it. Mouse chr6:20.15 Mb said it skips 59.6 Mb. A break of 10 kb or more, as Minigraph-Cactus clips out of one alignment, is read as before ([9cc50ff](https://github.com/GMOD/bandage-core/commit/9cc50ff89bf4723962dd7ddb684485341670cbe5))

## [40.1.2](https://github.com/GMOD/bandage-core/compare/v40.1.1...v40.1.2) (2026-12-25)

### Bug Fixes

- A tube map under a merge step joins every run but a placeholder's: one placeholder beside a node only its own walk visits left the whole graph unmerged, so 160 kb over the amylase genes drew 6,054 boxes for 220. Each placeholder states merge: false to @jbrowse/tubemap-core 9.1.0, so it keeps its own box, width and length. Two placeholders in a row, once joined to one box, are two, as in a node layout ([6133d6c](https://github.com/GMOD/bandage-core/commit/6133d6cd82c97114289b778420afb7522790a26d))
- A tube map on the reference axis no longer pushes boxes and genes far off their bp where many short nodes sit beside a long one. The gaps its curves change lanes in shared half the whole drawing, so once the amylase genes' 6,054 boxes merge to 220, the push ran to hundreds of px and took genes off the pane. A gap now shares half the screen near it, out to 1200 px at most, so the push is bounded at every zoom and grows gradually. Two costs: curves in a dense run are narrower, and on the merged amylase graph AMY2A and AMY1A are drawn up to 81 and 45 px off, where the unmerged one, its variants too narrow to see, had them in place. Names of genes closer together than their names slide apart, where they were written over each other; where they do not all fit, the longest genes are named first and a name that would leave its gene is left out, so a name can shift or drop out as the view pans ([4de45a5](https://github.com/GMOD/bandage-core/commit/4de45a597331239f907fb85d474db4f6a384d216))
- Small variants and narrow boxes crowded on a tube map shade it and no longer blacken it. Each folded variant was a tick at 80% black and each box outline kept 15%, however many shared a px, so four samples over CFHR, 115 kb, had solid black blocks under JBrowse's default fold. Side by side they now add up to about 15% ink; one with room round it is as dark as before, and a variant drawn 8 px wide or more is a block at 35% ([4b71903](https://github.com/GMOD/bandage-core/commit/4b71903a552aa52fd224277d31d86cce839de009))

### Other Changes

- Tubemap-core 9.1.1: a read stored on the reverse strand draws as its forward twin does, where one with an insertion no haplotype shown has looped back to it ([a3bffcc](https://github.com/GMOD/bandage-core/commit/a3bffcc026a5333ae4670e3d2e7751b521fc7f10))

## [40.1.1](https://github.com/GMOD/bandage-core/compare/v40.1.0...v40.1.1) (2026-12-25)

### Bug Fixes

- An inversion with an end past the window keeps its arrow, lost since 39.0.0: its far end lay on reference the window's cut clips away, and the arrow was dropped where that end was not found. It runs to where the drawn reference stops, and is named over the part in view with the length of the whole inversion, "inversion, 10.9 Mb" ([eb551ce](https://github.com/GMOD/bandage-core/commit/eb551ceb3df7e7e117a19128c56c8c59de417bdd))

  At each end of every inversion of 100 kb or more on four hosted tiers, in a 60 kb
  window: human 70 of 70 drawn where 2 were, rice 15 of 15 where 2 were, fly 4 of 4
  where 1 was, arabidopsis 10 of 12 where 1 was. The cut of the last two holds one of
  the inversion's two links, which alone names no stretch.
- An inversion drawn only in part says the length of all of it, where the drawn reference stops in view too, as at human 17q21.31 zoomed out to fit a tall loop, and in more places along its arrow before the length is left off ([33b7c2b](https://github.com/GMOD/bandage-core/commit/33b7c2b2c3ac5d4c685a48bc7086181023d5a51c))
- An inversion with an end past the window has its arrow on to the end of the drawing on that side, where it stopped at the stub of reference its link reaches: in view, at human chr17:45.54-45.60 Mb zoomed out to fit a tall loop, a first-time reader took 916 kb for the 30 kb between its ends ([479ce17](https://github.com/GMOD/bandage-core/commit/479ce173ac1db604b423442d22326409bd384fdb))
- Of two inversions a window lies inside, the outer is named: measured by what is in view they were as long as each other, and the inner took the first place, where the outer's arrow left its name no room ([357253f](https://github.com/GMOD/bandage-core/commit/357253f2d3919548b6849f011342725463b61092))
- The arrow of an inversion with an end past the window runs past the end of the drawing there, by the room a fit leaves, so that it leaves the pane: where it stopped with the drawing, a second first-time reader took it for an inversion that ends there ([4aa3f8d](https://github.com/GMOD/bandage-core/commit/4aa3f8dda4db1428ef9a4126a66361a4ec40ba39))
- An arrow past the window ends at the inversion's own bp on the anchored layouts, where x is bp, in place of the end of the drawing: arabidopsis Chr5:12.44-13.05 Mb, 613 kb, drew 770 kb. What is past the window is read off the window the cut was clipped to, which the graph now states (clippedTo), and no longer guessed from the longest run of reference: a stub longer than the window, as a stated fold makes, put an arrow over reference before the inversion ([078195e](https://github.com/GMOD/bandage-core/commit/078195e5735d1d9530ae0882930262b61e25ed03))

  The inversions gate judges every arrow of a view, its ends, direction and length, and not only that one fits, takes inversions of 20 kb up, and draws the anchored layout, where the file alone says where an arrow ends. 337 faults in 40.1.0, 116 in the commit before this one, none now, over 840 views.
- An inversion wholly outside a cut's window, as one on another sequence, keeps its arrow over it alone, and the inversions gate no longer reads a file another of its processes is still downloading ([2d7721f](https://github.com/GMOD/bandage-core/commit/2d7721f142e75d914054cd90b7398d5066357af3))

### Chores

- A release and every push draw each inversion of 100 kb or more in the eight hosted coarse tiers, at both ends, in its middle and whole, and fail where its arrow, its place or its length is not what the file's rows say. 40.1.0 fails it on six tiers with 156 faults ([4ad8637](https://github.com/GMOD/bandage-core/commit/4ad863753194fdb76cc3a3e323c2026f527d07cc))

  Seven faults planted in what each view was seen to draw must each turn it red.

### Documentation

- How far an inversion's arrow runs past the window, and when it says its length ([56083f9](https://github.com/GMOD/bandage-core/commit/56083f96b15d268f12a635b5c6718f84f4170941))

## [40.1.0](https://github.com/GMOD/bandage-core/compare/v40.0.2...v40.1.0) (2026-12-25)

### Features

- A contig is never joined across a gap in its assembly, which a walk file states as nBp, so the reference there is no longer drawn or named as deleted ([cfdfd8a](https://github.com/GMOD/bandage-core/commit/cfdfd8a28d7a542d9ec472cb07d45a69c48a6648))

  The key counts the haplotypes with a gap in view, and rows, hovers and haplotype
  structures say it is one. A break without nBp is read as before.

## [40.0.2](https://github.com/GMOD/bandage-core/compare/v40.0.1...v40.0.2) (2026-12-25)

### Bug Fixes

- A swap's name leaves a deletion its length, and an inversion of two blocks is no swap once strand is dropped ([e9c0f13](https://github.com/GMOD/bandage-core/commit/e9c0f13cbf2fa13773c16c8dd8e3acc7e8a33d7c))

  The name could stand on an arch that other haplotypes take to lack its block, or over it, and the length written there was lost: in 41 of 80 anchored figures of random graphs folded at 2 kb. It stands on no such arch now, and nowhere the length could still be written.

  The marks were computed after the unstrand step, where an inversion of two blocks reads as the two in swapped order: 160 of 4,000 random graphs with inversions alone had one. They are computed before it and kept through the links it joins.
- A swap's name leaves every deletion its length, and a fold counts a haplotype once where two of its contigs read the swap ([e2e0176](https://github.com/GMOD/bandage-core/commit/e2e0176f7cc5dc36d80e4b61a5b2c46914111a25))

  The name was kept off the arches the swap shares with a deletion, but could cover the length of another deletion beside them.

  A fold to threads summed the threads that read two blocks swapped, so a haplotype with two contigs there counted as two, and a deletion others have on the same link was drawn as part of the swap, with no length and no row in the key.

## [40.0.1](https://github.com/GMOD/bandage-core/compare/v40.0.0...v40.0.1) (2026-12-24)

### Bug Fixes

- Two blocks in swapped order are marked and named in every figure of a graph with walks ([d17e6e6](https://github.com/GMOD/bandage-core/commit/d17e6e6da7c7d15ecffbbd27c0eed922d9a602a7))

  Without a fold step they drew as two plain skips, which read as two deletions: transformedGraph marks them now, on what its steps have made, so a drop of strand that joins two links loses no mark either.

  Under FMMM the name had one place, between the two arches, which is among the blocks' own nodes: of 200 random swaps 185 had the key's row and no name. It may now stand on an arch, or beside, over or under the loop the blocks are drawn as, the places an inversion's loop has, and last on an arch others take to lack its block, whose length is written there.

### Other Changes

- A coarse tier's key says not every change is drawn, without "at this zoom": a track that shows a tier alone draws no more at any zoom ([4e4a223](https://github.com/GMOD/bandage-core/commit/4e4a223559c18410514b212eab428cf0acbacecf))

## [40.0.0](https://github.com/GMOD/bandage-core/compare/v39.3.0...v40.0.0) (2026-12-24)

### Bug Fixes

- A fold's labels say `2 of 4 spanning haplotypes`, by @jbrowse/graph-fold 6.2.1, which a new install of bandage-core already took while the tests here ran on 6.1.0 ([7563b04](https://github.com/GMOD/bandage-core/commit/7563b04663879487af39d0932a82919e0528a89e))

  Its other change, which lengths at one junction are drawn as one, is of an option a fold here has off
- The haplotype figure states no number of a gene where the haplotypes with the same new sequence do not agree on it. At ARHGEF5 104 haplotypes go through the same nodes, and by whether each was annotated were said to have 2 or 1; so is a gene walked twice in one stretch put in and annotated there once. Of 301 regions 342 counts are now unclear, and none is another number ([d0ba9e4](https://github.com/GMOD/bandage-core/commit/d0ba9e416d9eb2e65f0b7d37c9d39c2402891e61))

  A variant's line no longer says who still has a gene whose number its rows have as unclear: 14 of 31 at KIR3DL1, where 30 are unclear

  A gene the reference has twice at one place, as two gene ids of one name, is one: it was `removes MATR3 and MATR3`, and one too many in each count. A gene with no exons in its file is read by its whole span, where any base kept was the gene. `widerRegion` starts at 0 at the least
- An unrolled tube map has a walk that reads the reference's node on it, where it could be on another walk's copy of it and drawn to skip the reference. In C4's syng graph 77 of 89 walks went through a copy of 3 kb or more, and 5 do, and the map is half as wide ([952ab99](https://github.com/GMOD/bandage-core/commit/952ab990abc86fdaf8f5b1c666e505cc41128c96))
- A force drawing no longer depends on the order of a file's links where a loop is turned off other ink ([d4f7d80](https://github.com/GMOD/bandage-core/commit/d4f7d8076675984212669ab34dd9b800a03e587c))
- `genes.encoding.color` under walk rows or a tube map is said not to be drawn, where it was ignored with no word ([6bee05c](https://github.com/GMOD/bandage-core/commit/6bee05c94a8e72132661f199625fb91f2a415545))
- A folded tube map has each haplotype where it is on its own contig, in `pathVisits`, where every one started at 0: 900,000 on a contig was read as the first base ([00bec46](https://github.com/GMOD/bandage-core/commit/00bec46d65a3cad5256f9a258069e5b7673dc656))

  What follows a variant folded away is still off by that variant's length, so a place to the base is read from the graph that was folded

### Features

- **BREAKING** The haplotype figure's variant lines count near copies as its rows do, and say what tells apart two that look the same. At AMY1 a deletion is `removes 2 of the 3 AMY1A/AMY1B/AMY1C`, where three counts had to be matched to three names, and two insertions of 94.1 kb at one place are A and B, one with 19.1 kb of GRCh38's own sequence and one with none ([fa391a4](https://github.com/GMOD/bandage-core/commit/fa391a48482146f8d7bff91de769876d755bc126))

  A gene known to be gone from a stretch replaced is `removes NPHP1`, where the one haplotype without it was said to have it replaced. Who still has a gene is by the number the rows go by: 47 of the 245 with the AMY1 deletion were said to lack AMY2A, whose annotation missed it. `length cancelled out by other variants in 179 of 245` was `58 of them end up shorter than GRCh38 overall`

  A row is as much longer or shorter as what is drawn of it: 45 of 362 rows of one variant had another length than it. Words no longer run past the edge where names are long

  `insertedGenes` counts by group, with how many each haplotype has, as `InsertedCopies` and `InsertedCount`, in place of `GeneCount`. `netChangedHaplotypes` is gone
- `bandage-haplotypes` draws what the haplotypes of a region have from the command line, and writes a table of a line per haplotype with its variants and its number of copies of each gene. RHD in 463 haplotypes takes 22 s from the files on jbrowse.org ([62be83f](https://github.com/GMOD/bandage-core/commit/62be83f43c720c3b6d7cc2f1135faf44e52671c1))

  `haplotypeTable` is the table, for a host that has the structures and genes. The readers of files and urls bandage-figure had are in src/cli/readSource.ts, for both
- **BREAKING** Walk rows under a folded drawing can be linked to it: `nodeHolders` gives the drawn node of each node read, `heldNodes` the nodes read of each drawn one, and `stripMarks` takes a list of nodes, `[node]` for one ([5edb0d4](https://github.com/GMOD/bandage-core/commit/5edb0d447cc22573e07933cf0efab5084dd840e1))

  A folded drawing has one walk per thread, and the rows under it one per haplotype. Given the fold, `stripMarks` marked only the haplotype a thread is named for, and `segmentAt` found nothing on the others' bars. Give both the graph as read: mark a drawn node by `stripMarks(read, rows, heldNodes(read, holders).get(id))`, and look up in `holders` what `segmentAt` finds.

### Other Changes

- Gfa-tabix 14.4.2, where cancelling one read of a one-file graph no longer fails the others waiting on its header ([746089b](https://github.com/GMOD/bandage-core/commit/746089b6595ca98124796eb867982c5eed383576))

### Performance Improvements

- Inversion marks are found five times faster on a cut of many inversions and haplotypes: 27 s is 5 s at 450 haplotypes over 10,000 nodes with 2,196 links that turn ([e9f3de6](https://github.com/GMOD/bandage-core/commit/e9f3de6c9a997e9e066237e3120a893886bad4e9))

## [39.3.0](https://github.com/GMOD/bandage-core/compare/v39.2.0...v39.3.0) (2026-12-24)

### Bug Fixes

- Genes given a colour by `genes.encoding.color` had no outline or fill when a figure's SVG was opened in Inkscape or converted by ImageMagick, which draw no stroke whose colour is written as rgba() ([0bfaa8c](https://github.com/GMOD/bandage-core/commit/0bfaa8cfc59df56f7f1f0fa6f8a86fd0174705d5))
- A piece of a gene is no longer counted as the gene in the haplotype figure. At HLA-DRB5 69 haplotypes have one exon of six annotated by that name beside a whole HLA-DRB4, so five rows, of 124 haplotypes, were `extra HLA-DRB5/HLA-DRB3/HLA-DRB4`; they are said to have part of HLA-DRB5 in new sequence. One with less than half of what the gene codes counts only in a repeat, where the length tells. The haplotype whose 1.4 kb deletion takes most of HBB has `no HBB`, where its number was unclear ([dbae881](https://github.com/GMOD/bandage-core/commit/dbae8815d3286a2b17ecc7e9f21c032c75416a9b))
- A row of the haplotype figure that says what is known of some genes also says which others' number is not. 144 haplotypes at GSTT1 were `one fewer GSTT2B/GSTT2, has GSTT1`, with nothing of GSTT4, whose number is known of none of them, beside nine with the same insertion and `extra GSTT4 (4 unclear)`. They now end with `number of DDTL and GSTT4 unclear`. 108 of 1,071 rows over 159 regions left such genes out ([a4a52f9](https://github.com/GMOD/bandage-core/commit/a4a52f9d542eb127ee8a8c76d1d97e2e888770fd))
- The haplotype figure counts a gene an annotation missed, and one annotated twice once. A gene that most others going through the same nodes have annotated there is counted: at BOLA2B the number was unclear of 151 of 456 haplotypes, and is of 7, and at XAGE1 of 92 of 342, and is of 1. Two genes of a group annotated over each other are one: an AMY1 haplotype had 16 copies and has 11, and 183 at POLR2J3 without one gene had 2 fewer. Copies that each face against the one before are checked by length, which with the rest leaves 18 of 456 unclear at AMY1, where 98 were ([cc70b17](https://github.com/GMOD/bandage-core/commit/cc70b17a3c09cc1eee5ac0265c961b519ca67994))

  `contigSpans` of a variant that puts sequence in has the graph's nodes it goes through, as `steps`
- The haplotype figure settles 3,239 of the 39,559 counts of genes it had as unclear over 301 regions, most where a gene runs on out of the sequence a variant puts in. At GSTT1 the 144 haplotypes of the first row were `number of DDTL and GSTT4 unclear`, and are `no DDTL, one fewer GSTT2B/GSTT2, has GSTT1` ([cdc2426](https://github.com/GMOD/bandage-core/commit/cdc2426b6b24995d711a2ba3908413fef6599a59))

  A gene that runs on out of new sequence is the only one there where that is too short for another or lies inside the gene, as in LPA, or where nine in ten of ten or more haplotypes with the variant agree. What is annotated of a gene the walk lacks most of, or of a piece beside it, is not the gene. Where a walk goes through a whole gene again and no annotation has it, the number is unclear: 6 were said to be as in the reference

  It says whether an insertion in an exon or an inversion that ends in a gene is outside its coding sequence, as the insertions at RHD are, that a deletion removes `most of` a gene where its rows count it as gone, and how a duplication differs from an insertion
- The haplotype figure no longer has the number of a gene as unclear for sequence put in too far from it to hold a copy. At HBA2, 1.4 kb put in 90 kb away left 7 haplotypes unclear in a wide region that are settled in a narrow one. A tandem copy goes in no further from the gene than it is long, as all but 31 of the 44,690 genes annotated in new sequence do, from the reference's or another haplotype's. A gene the haplotype lacks may still be anywhere ([d8b429a](https://github.com/GMOD/bandage-core/commit/d8b429a9f6a919c98c766aa81c325b69395ca393))

### Features

- The haplotype figure says at the top how many copies of a gene the haplotypes have, where that varies. At AMY1 `52 have 1, 19 have 2, 232 have 3 as GRCh38, 12 have 4, 82 have 5`, which its rows left to be added up over 96 combinations. Of a repeat inside a gene it says the length and how many more or fewer there are: at LPA 5.5 kb, 5 fewer to 26 more than in GRCh38. It says how many haplotypes have no annotation ([f246d93](https://github.com/GMOD/bandage-core/commit/f246d9338633d82148d49e20c27d39724adbda17))
- The haplotype figure says what samples have, both haplotypes together, and who is behind a row. At RHD `of 231 samples, both haplotypes together, 12 have none, 62 have 1, 156 have 2`, which 86 of 462 haplotypes with none did not tell. A row's haplotypes are in the title of its number, and under it where they are one or two ([9e46378](https://github.com/GMOD/bandage-core/commit/9e46378751c29bb2fabf79519e6576e7ed5bf9dc))

  A row whose variants cancel out says so: `same length overall`, `94.2 kb missing, 94.1 kb extra`, `still has 3 AMY1A/AMY1B/AMY1C`, where 123 haplotypes at AMY1 were only `same length` beside a 94 kb deletion. A deletion of a gene whose name another copy has is `removes this GSTT2B, but another of the same name is in 205 of 209`, where it `covers GSTT2B, still annotated in 205 of 209`

  `widerRegion(structures)` is the region that holds the variants that run on past the one drawn, and the figure names it. Of 30 regions drawn again over it, the numbers unclear went from 8.7% to 5.7%, though at 5 of them 8% to 19% fewer haplotypes could be followed

## [39.2.0](https://github.com/GMOD/bandage-core/compare/v39.1.0...v39.2.0) (2026-12-23)

**Force-directed layouts now need a browser with WebAssembly SIMD: Chrome 91, Firefox 89, Safari 16.4, or later.**

Force drawings of a graph laid along a reference differ from 39.1.0's, and some are mirrored, so saved screenshots of them will not match. New for haplotype figures: `haplotypeStructures`, `haplotypeGenes`, `haplotypeStructuresSvg` and `structureVariantText`.

### Bug Fixes

- A force drawing keeps its sides as a track pans. It is mirrored so that what is off the reference hangs below it, and that was judged by counting points, so a few specks of many points outvoted KIV-2's 68 kb loop. Each piece now weighs its drawn length times its distance from the reference: over eight pan steps at each of six loci the drawing changed sides 8 times, and now never ([612dfe7](https://github.com/GMOD/bandage-core/commit/612dfe752ddf427d75809747cb6e45402b9a662c))
- Under FMMM a wide loop is no longer turned off its own feet. A loop over other ink is turned about its foot where its links meet within a quarter of its reach, which on KIV-2's 111 kb loop is 150 px, and the turn left nine links strung across the drawing. The links must now also lie within 15 px of their middle ([2791a75](https://github.com/GMOD/bandage-core/commit/2791a75f5f8a3af49da01ebb1f70237cfa964e29))
- The haplotype figure has its haplotypes first and its variants after, and says of a longer one which genes that is. A gene a haplotype's walk goes through is there where its annotation has missed it, so the 38 at CYP2D6 with 13.7 kb more, annotated with one CYP2D6 in the new sequence and none at its own place, have `extra CYP2D6`, and the 200 at GSTT2B with none annotated where DDT is are not said to have `no DDT`. Where the annotations do not settle how many copies there are, the row says `new sequence holds part of C4B`. Where fewer haplotypes can be followed across the region than cannot, as at SMN1, the figure says so and has no rows ([a6469e3](https://github.com/GMOD/bandage-core/commit/a6469e3b9c9d18b24fc12fba009d9b6cad07ef96))
- Turning a loop off other ink no longer takes minutes where the loop is thousands of nodes. Points nearer each other than 1.25 px are dropped before a loop is weighed, where every bend of every node was weighed at each of 23 turns: KIR's 120 kb cut spent 176 s there and spends under 1 s ([31bddbf](https://github.com/GMOD/bandage-core/commit/31bddbf938a167c3e69bd6b47c2ea92ba661ae44))
- Under FMMM a cut whose big insertions have no one line through them is no longer drawn as a tangle. Where most of the nodes FMMM is handed are shorter than its 4 px step, it puts a point every 1 px, and a drawing is chosen from up to eight up to 6,000 points where past 1,000 the first was taken. KIR and MHC class II's walk cuts crossed 8.3 and 5.9 times a seed, against 3.3 and 0.2 before ADR-012; the drawing kept now crosses once or twice, and not at all. KIV-2's 33 kb walk cut loses the tangle at its right end ([ad77779](https://github.com/GMOD/bandage-core/commit/ad77779d7000edcaacbd76c54e8e7517246d4c2c))
- Under FMMM a pane a pixel wider no longer rearranges a drawing, and a branch between a big loop and the reference is laid out as one line. C4 moved by 54 px on the median between panes 1,000 and 1,001 px wide, and now holds over about a fifth of the width. KIR's cut hands FMMM 45 nodes where it handed 513, which its 1 px point spacing had hidden the cost of. A big insertion whose variants only skip or repeat a piece is smooth too. ADR-012's crossings are measured over 12 pane widths ([fb5b5d5](https://github.com/GMOD/bandage-core/commit/fb5b5d57b5b5c26b1296c95bf71bffe7a6bb1986))
- The cache key of an anchored force layout holds the pane's height, which decides how loops are turned off other ink ([3b2ad47](https://github.com/GMOD/bandage-core/commit/3b2ad47ef823db5242d29dca1b7c96085bb1fc63))
- The haplotype figure counts near copies of a gene together, and says a number only where a haplotype's own sequence bears it out. Annotations give near copies each other's names and miss some, so rows named genes as lost that were there: 37.1 kb shorter at OPN1MW was `no OPN1MW3 in 58 of 74, OPN1MW2 in 12`, and is `one fewer OPN1LW/OPN1MW/OPN1MW2/OPN1MW3`. A gene is gone only where the walk lacks most of what it codes, so MUC19 is not where its repeat is another length, and in a repeat a number stands only where the haplotype's length fits it. `haplotypeGenes` has the groups and each haplotype's copies of each. A haplotype with sequence the graph lacks in place of the region, as an inversion it did not align has at SULT1A1, is in no count and no longer 63.8 kb shorter, and the figure says how many an inversion's end leaves out. Each variant has the names of its haplotypes. `structuresSvg` is `haplotypeStructuresSvg`, and `Variant` and `Combination` are `StructureVariant` and `VariantCombination` ([2dadb8e](https://github.com/GMOD/bandage-core/commit/2dadb8e13a0a60d389befae35b492980718662df))
- The haplotype figure counts those a deletion takes the region from, and says of how many a gene's number is unclear. A contig with 6 bp in place of the 37.2 kb at GSTT2B was left out as if it might be an inversion the graph did not align, so 210 of 463 with the deletion were in no count; now what it has instead must be a quarter as long as what it skips, as it is in the 169 left out at SULT1A1, which the figure gives as the reason. A haplotype whose annotation misses a gene others with its insertion have there was counted as having no more, so 102 kb longer at BOLA2B was `extra BOLA2B/BOLA2 in 160 of 264`, and is `extra BOLA2B/BOLA2 (104 unclear)`. Where only some of a row have more it says how many more, and where nothing is known of most it says `number of C4A/C4B unclear`. One odd name no longer puts DEFA4 with DEFA1. `notCounted` has `because` in place of `atInversion` ([2803dd4](https://github.com/GMOD/bandage-core/commit/2803dd4d7c05877d8dc33746f5571206bec893fa))
- A gene that new sequence splits is no longer counted twice in the haplotype figure. 121 haplotypes with 5.2 to 20.8 kb more at PCDHB8 were each said to have `extra PCDHB8`, and have one; their rows say that the new sequence holds part of it. A longer row that says what its new sequence holds part of also names the other genes whose number is not known. A row has the genes known of the most haplotypes first, a large group is `CT47A12/CT47A11/others`, and a note says what unclear is ([a0a6ab5](https://github.com/GMOD/bandage-core/commit/a0a6ab5dd8d135e468b9ef37cf65df18f4f50b2c))
- A stretch a haplotype's contig enters and leaves on the other strand is an inversion, as HG01123#1's 866 kb one at chr17:44-47 Mb is, which was listed as nothing where its contig is read in three pieces: @jbrowse/graph-fold 6.1.0. What graph-fold 6 joins, a change in pieces and the lengths of a junction, stays apart, as before ([23acd54](https://github.com/GMOD/bandage-core/commit/23acd54da45d50cd3d1a246ac59aa6f568ad3e77))

### Chores

- The spell check passes: a variable in walkChanges.ts it read as a misspelling is renamed ([1ac4205](https://github.com/GMOD/bandage-core/commit/1ac42055f83c84bc05b8a58c904cf3d8e8307237))

### Documentation

- The drawing reference says what haplotypeStructures and haplotypeGenes read and draw, what each mark and gene phrase means, and which haplotypes are in no count ([44d5176](https://github.com/GMOD/bandage-core/commit/44d51764ae647d733d76a464651ee59f36266429))
- The README says which browsers force-directed layouts need: Chrome 91, Firefox 89, Safari 16.4 or later ([bbea859](https://github.com/GMOD/bandage-core/commit/bbea85976f7010ebbb6d3a4ea19fd6974de72106))

### Features

- A gene read from BED, GFF3 or GTF keeps its coding sequence, `coding`, apart from its exons where the file states it ([c62ae70](https://github.com/GMOD/bandage-core/commit/c62ae70cd811affd213c0f976f81bad8cf6184e9))
- HaplotypeStructures, structuresSvg and haplotypeGenes say what the haplotypes of a region have, not how its graph is shaped. Each deletion, insertion, duplication, inversion and replacement is a row at its place on the reference with who carries it and what it does to the genes there, and each combination of them a bar: at RHD, "86 of 463, 19%, deletion, 70.3 kb, removes RHD". They are read from each haplotype's own walk against the reference's, so a row's variants add up to the length of the haplotypes on it, repeats and swaps among them. A haplotype with no step on the reference in the region has all of it deleted, as 391 of 463 have at GSTM1's own coordinates, and one whose contig leaves the region and comes back is in no count and is named in `notCounted`. What a row says of genes is from its haplotypes' own annotations: all 214 annotated haplotypes with the 54.2 kb insertion at GSTT4 have GSTT1, which GRCh38 lacks, and where most that lack SMN1 at its place have it beside the region the row says so, "45 of 46 still have SMN1, elsewhere". A gene is said to be gone only where a variant takes its coding sequence, and one that goes by a near copy's name is neither lost nor gained ([ea04bcd](https://github.com/GMOD/bandage-core/commit/ea04bcdd3983fdabd1e5161b273f3590eb779c53))
- Under FMMM a big insertion draws as a smooth loop, and the figure is the one of up to eight that crosses itself least. What is small beside a loop is hung on it, as on the reference, where FMMM laid out the hundreds of variants inside C4's two 33 kb loops and drew them ragged. Mean crossings go from 2.0 to 0.5 at KIV-2, 3.7 to 0.9 at E. coli and 0.7 to 0 at GSTM1, and C4, CYP2D6, GSTM1 and RHD lay out in about half the time. ADR-012 ([ff7214d](https://github.com/GMOD/bandage-core/commit/ff7214d623a1571df158359ce9eb87ef0ed101ae))
- Force layouts draw 2.1-2.5x faster and look the same, on @jbrowse/graph-fmmm-layout 1.3.0, which needs a browser with wasm SIMD: Chrome 91, Firefox 89 or Safari 16.4, or later ([d0beb27](https://github.com/GMOD/bandage-core/commit/d0beb2751a3ca34eba8ab1c9ab814dabfb6db3e5))

## [39.1.0](https://github.com/GMOD/bandage-core/compare/v39.0.0...v39.1.0) (2026-12-23)

### Bug Fixes

- A gene's leader ends on its own box, 4 px in from its end. It ended as if the box's ends were round, so a name that slid sideways pointed past its box: at E. coli K12's lac operon mhpR's leader ended inside mhpA ([47e9727](https://github.com/GMOD/bandage-core/commit/47e9727c8bac33c94760190c8fd8e41953336fd0))
- A gene is filled only where its fill hides nothing: outlined on an insertion while nodes are coloured by rank, and wherever node opacity carries data. A gene the scale fixes no colour for keeps its gold outline, so a range or a ramp with no domain, whose colours followed the genes loaded, colours none and is named. A ramp's key has its two ends, figureData's exons table has each gene's colour and fill, and `legend.invalid` names a colour key's row for what has no value ([1ade0be](https://github.com/GMOD/bandage-core/commit/1ade0be35bd47a8cc34d43468f0ccddd0fc58569))
- A see-through gene colour is drawn as the ink it makes on white, as the key shows it, where its dark rim showed through. A ramp whose `domain` lists its ends has them under its bar in the key, nodes' ramps too ([bd78c55](https://github.com/GMOD/bandage-core/commit/bd78c550da203661dd052ed5723d83933802f388))
- An inversion's label has a count only where as many haplotypes read the stretch backwards as take the links into it, or those out of it. Of 177 hosted windows 58 showed a count under 39.0.0 and 9 of those a wrong one, as at rice chr6:15.41 Mb, which said 4 of 40 where 25 have it, inside a larger inversion that the 4 turn back; now 37 show one, all right, and the rest say "inversion" ([3255076](https://github.com/GMOD/bandage-core/commit/3255076bc03dd3b1aa07dc48fd113c809b20dd8f))

  This replaces the check for a stretch between two copies of its neighbour (25e4cd9c), which the two counts tell apart as well
- A coloured gene's fill is as wide as each node under it, where one box as wide as the widest hid the nodes' thickness, and the shorter exon lies over the longer, where a gene's exon vanished under a shorter gene's. A `domain` with no `range` leaves the genes outside it gold, a ramp's key has the colours between a listed domain's ends, and a gene field finds the file's attribute in lower case ([620f48c](https://github.com/GMOD/bandage-core/commit/620f48c4d8322349fe9c866b5778179b2eed6861))

### Chores

- The changelog skips two inversion counts replaced before release ([5772ab8](https://github.com/GMOD/bandage-core/commit/5772ab84c0c34aefd3a5e5b5fed028d288fab8f8))

### Features

- Genes on a graph can take colours of their own, with `genes.encoding.color`: a `value`, or a `field` and a `scale`, by the gene's name or an attribute of its GFF3 or GTF row. Where the reference's nodes are one colour, as grey under `value` or `rank`, a gene's exons are filled inside a darker outline; over any other node colour or a lifted walk's lane, which a fill would hide, the outline alone takes the colour. The key names the colours. Unset, the exons are outlined in gold as before ([294792c](https://github.com/GMOD/bandage-core/commit/294792cee4d5c7ccdd96ea10391535532bb48e00))

### Tests

- A test has a minute, as one that draws C4 ran out of its 15 s on a busy machine ([a234c88](https://github.com/GMOD/bandage-core/commit/a234c88b902cd76cfd2efb1406bff957f3702ece))

## [39.0.0](https://github.com/GMOD/bandage-core/compare/v38.0.0...v39.0.0) (2026-12-23)

### Bug Fixes

- A P line over overlapping links starts where its name says. A range in its name was checked against its segments' whole lengths, which count each overlap twice, so ref#0#chr1:10000-12500 over 500 bp overlaps was drawn from 0 on a path called chr1:10000-12500; it is drawn on chr1 from 10 kb, as its W line is ([073eea9](https://github.com/GMOD/bandage-core/commit/073eea9c16f39610b8a9775615da10cacb66e843))

  The P lines todo no longer asks for ranges that count from 1 to be read: gfa-to-tabix's ADR 0014 rejects them
- Under FMMM a graph whose reference nodes all start on one line opens its loops. An inversion with no other variant beside it lay folded on itself, as at HPRC chr12:86.85, chr21:40.03 and chrX:101.61 Mb, and tandem duplications, two swapped halves and a circular genome lay flat: FMMM's forces act along the line between two nodes, so nothing left a line all of them were on. The stretch such a link closes is seeded a lane off it, in each connected part of the reference with no node off the line, and every other layout is as it was. A circular genome of one node stays flat, and so does a part no reference node is in ([500cc3f](https://github.com/GMOD/bandage-core/commit/500cc3fbb67448a563377854a76f3d513f673dce))
- In a GFA whose segments have no SN, SO and SR tags, each node is oriented as the file's first walk reads it, so the reference and the walks that match it no longer carry the heads that say a walk runs backwards, and an inverted walk carries them on its inverted nodes alone. Where the reference named is another walk, the heads follow that reference's reading of each node, on alleles off it too, as its links reach them; plain links point along it, and a walk's shading over a region follows it. Ids of such files' nodes can change between `+` and `-` ([f4d9477](https://github.com/GMOD/bandage-core/commit/f4d94771220b9dba76dfe23c7e52b1f4c5872f5a))
- An inversion's arrow lies over the reference some haplotype reads backwards, where it lay over all that one of its links turns over: dog chr11:9.80-10.86 Mb, which Boxer Tasha has turned and moved, not 8.65-9.80, which she reads forwards. The arches beside it are what those haplotypes lack, so those over sequence they have are gone, as at rice chr6:26.36 Mb and arabidopsis Chr1:2.4631 Mb. An inversion with a piece of its own at a breakpoint keeps its arrow zoomed in, and an arrowhead is sized for the widest link on its rail. With no walks loaded, an inversion with one of its two links in the file has no arrow, since such a link alone is as often false. turnedStretch takes the graph and the link, and is exported from turnedStretches, not hoverText ([95f9472](https://github.com/GMOD/bandage-core/commit/95f94729d598ce6b8c3aff47027975739f663a30))

  Where the walks are loaded, two links a fold names for different inversions
  are no longer paired, a haplotype whose contig stops partway through a block
  does not count as lacking it, and two inversions a few bases apart drawn as
  one arrow keep each skip up to the arrow's end: at fly chr3L:19.473-19.475 Mb
  one was drawn back over the stretch it lies beside. FMMM names an inversion's
  loop by the same stretches.

  Over 169 hosted views with walks, against the arrows before: none is lost,
  and every arch added passes over what some haplotype on its link lacks. Of 56
  arrows that moved, one lies over what fewer of its haplotypes read backwards,
  7 of 9 for 9 of 9, at dog chr18:11.53 Mb, where it is six times as long.
- FMMM names an inversion's loop whichever side of the reference it hangs on, level with its middle or over or under it. A name beside a loop stood 9 px up, as over an arrow, so at CTRB1/CTRB2, whose loop hangs under the band, it met the band and "inversion, 439 of 463 hap." was not drawn. A name past the end of a short arrow is tried close to it first, where it stood 21 px off at fly chr3L:19.47 Mb ([0c9fd36](https://github.com/GMOD/bandage-core/commit/0c9fd3620a04dfe2597ae3de1bf52f11fc90d522))
- Small variants open as loops under every `layout.spread` and whichever way a file's walks are stored, where `open` and `wide` drew them flat; and an unrolled tube map claims only what it copies. A tagged graph with no walk of its reference no longer places a copy on it, a box states the stretch most of it copies and not a span over sequence it lacks, an inversion of most of a window is the box captioned `reversed`, walks of a contig the reference lacks share their nodes, and a stretch read once elsewhere is `moved`, not a `copy` ([e1de835](https://github.com/GMOD/bandage-core/commit/e1de8359eab45a719d124b5d3e9249602c427a22))
- Under FMMM a small variant about as long as the reference it stands in for arches clear of it, where it lay on it: C4A and C4B's 67 bp in place of 6.4 kb was drawn on GRCh38. A piece stands at least a quarter as high as the stretch it reaches over is long. ADR-010 ([468bd40](https://github.com/GMOD/bandage-core/commit/468bd40c1b2f5952e4201153988fb2c2cc3e1e10))
- Under FMMM small variants are painted among the nodes as they were, not over the reference, which they speckled at GSTM1 ([44aca69](https://github.com/GMOD/bandage-core/commit/44aca6914418ecb18fc5100f1233c9e0e5e2f00d))

### Documentation

- Scale.scheme says what each walk colour family looks like, and the open todos state what to do first ([27c029a](https://github.com/GMOD/bandage-core/commit/27c029a771854083be180b44d9e73c8a60f33512))

  A P line whose name states its true range loses its start where its links overlap, which the overlaps todo did not say, and the P lines todo's own ranges count from 1, which pathRange refuses. describe-scale-values is done: tubes.encoding.strokeWidth already says what linear and log do to a width

### Features

- Under FMMM an inversion's loop is named `inversion`, beside it, with how many haplotypes read it backwards where a fold counts them, as the rail over one laid straight is. A loop on its own reads as inserted sequence does. A duplication's loop has no name, nor has a loop under 45 px round ([4d118e5](https://github.com/GMOD/bandage-core/commit/4d118e51932d6849a11b6cad4972fd10e6fdcf4f))
- Under the stress engine a lit haplotype's thread steps off the reference over an inversion and runs backwards there, as threads.reversed `step` draws it, with the word `inversion` over it. `step` is the default under stress, where heads on a thread lying along the others were an inversion's mark; every other layout keeps `heads`, and a spec that states `heads` draws as before ([7b20f85](https://github.com/GMOD/bandage-core/commit/7b20f8513016f86559f93d674206e2249ce3af86))
- FMMM lays out only what is large enough to shape on an anchored graph. A variant reaching under 80 px across the reference is hung on the curve FMMM drew by the stress placement, where it folded into a hook and bent the reference: CFH's curl and the humps of MHC class II, E. coli and a 200 kb fly window are gone, and their loops are open. A reference that passes a segment twice, as C4's syng graph does, is laid out whole as before. ADR-010 ([ebcaff0](https://github.com/GMOD/bandage-core/commit/ebcaff0fbfabc80e8b5c284a0e4cf30f5fb29b6c))
- A tube map can unroll its walks before it folds, with `transform: [{ type: 'unroll' }]`. Each further copy of a repeat, and each stretch a walk reads backwards, is a box of its own in its original's colour, captioned `copy` or `reversed`, so no walk turns back: C4 with five haplotypes draws 1,820 px wide with no turn, where it drew 11,950 px wide with 48. A node's `copyOf` says what it copies, and copyOfText words it for a hover. ADR-011 ([6ff9f37](https://github.com/GMOD/bandage-core/commit/6ff9f37bb710a581b4e329e9c9d07dbf6e0e3245))

## [38.0.0](https://github.com/GMOD/bandage-core/compare/v37.0.0...v38.0.0) (2026-12-23)

### Bug Fixes

- One inversion whose walks leave the reference a few bases apart is one arrow, where each pair of its links drew its own: In(3R)Payne at fly chr3R drew as two ([daf3b17](https://github.com/GMOD/bandage-core/commit/daf3b1706d47007f65c82c16690a32c1b6bc8f20))
- A piece at an inversion's breakpoint is taken out only where every way on from it comes to one place on the reference, so no other allele loses a way, and two blocks are swapped only for haplotypes seen to read each whole, once and in that order. Others that take one of the links keep their deletion, by its own count. A swap's name is placed before gene names, so a rail beside it keeps room for its own ([fba3cb9](https://github.com/GMOD/bandage-core/commit/fba3cb92359160efbaec854e3a0571e988e0b048))
- On a zoomed-out cut, a small piece is not made one end of an inversion that reads more than a tenth of its stretch both ways. Two links were one inversion's by how much of their spans they share alone, so a piece at dog chr11:8.65 Mb was taken out and 8.65-9.80 Mb, which no haplotype turns, gained an arrow of its own. The arrow over 8.65-10.86 Mb, of which Boxer Tasha turns 9.80-10.86, stays as it was ([949b7f9](https://github.com/GMOD/bandage-core/commit/949b7f90d58eb9a7bb082dbd7761a471610e9e4b))
- An inversion's arrow keeps its length and draws no skip its haplotypes do not take. Links of one inversion joined after its pair cut the arrow to what all of them span, and what was left over was drawn as skipped, as at arabidopsis Chr4:1.61-1.77 Mb, which 19 of 26 plants read backwards. A link left over joins the lane it turns most of before it pairs with a link inside it, and an arch stands only before a way in and after a way out. Each link of a swap counts its own walks, so another breakpoint's or another swap's do not hide a deletion. An inversion's name does not stand over a skip's arch beside it, as at dog chrX:42 Mb ([d48d14b](https://github.com/GMOD/bandage-core/commit/d48d14b508e8f916fc74de7b6885213f6ee2a107))
- A site a route rereads keeps its links on a zoomed-out cut though the small piece that told it is taken out, so rice chr4:14.19-14.26 Mb, read backwards by 22 of 47 haplotypes, keeps its arrow. A swap's label counts each haplotype that reads it once, at whichever of its breakpoints ([5aa2c5d](https://github.com/GMOD/bandage-core/commit/5aa2c5d7d4d12c2ca8d118cd0e12a3478af84fb0))

### Documentation

- **BREAKING** EdgeHoverText returns `swap` for a link over one of two swapped blocks, where it returned `deletion`, so a caller that reads only `deletion` and `ends` would print "Edge: undefined"; swapHoverText words it. turnPartners is no longer exported from util/edgeCurves ([746fa98](https://github.com/GMOD/bandage-core/commit/746fa98de24a261161b0dd058f405bf9dfefaecd))

### Features

- An inversion with a few bases of its own at a breakpoint reads as an inversion on a coarse cut, where it drew as a small insertion, and two neighbouring blocks some haplotypes carry in swapped order are labelled swapped, where they drew as two deletions of sequence those haplotypes have. At arabidopsis Chr1 three inversions of 41 to 117 kb and a swap of 278 and 486 kb in ten plants were drawn so ([22409ac](https://github.com/GMOD/bandage-core/commit/22409acb3a26e01264462e7aac474b2c6a4da024))

## [37.0.0](https://github.com/GMOD/bandage-core/compare/v36.0.0...v37.0.0) (2026-12-23)

### Features

- A graph whose walks cross overlapping links is drawn with a warning that lengths and positions along those walks count the shared sequence twice, as Graph.walkOverlaps and the fallback overlaps-ignored, which bandage-figure and ggbandage print whichever keys the spec states; overlaps no walk crosses, as on an assembly graph without paths, are not warned of ([b45851f](https://github.com/GMOD/bandage-core/commit/b45851f49fdb6e00b1319880ecaf5593fa6dd957))
- **BREAKING** The spec key threads.minWidth is threads.encoding.strokeWidth.scale.rangeMin, tubes.encoding.strokeWidth.scale.range is [0, px] over a domain of [0, walks], and a thread width stating field count with no scale type is linear ([2b3db48](https://github.com/GMOD/bandage-core/commit/2b3db489a5cdc2633b766a17ae261824b3aeec25))

  - The two widths of a tube map take tubemap-core's own keys: domain, range and, for a tube on a log scale, invalid, and a box a px value too. A tube's range was read by its last number alone, so [1, 5], [9, 5] and [1, 2, 3, 5] drew one map, three walks 15 px wide, and on a log scale the range was not read at all, none of it named
  - rangeMin is Vega-Lite's word for the thin end alone. minWidth floored a width stated as a value too, without a word; a spec stating it is refused with the key's new place
  - A tube colour by count runs over the domain it states, where the measured ends stood in for it
  - Named as fallbacks where they were dropped in silence: threads.mark and threads.reversed with no walk lifted, axis.ticks.interval while its show is false, genes.copies, encoding and data.names while genes.show is false, facet.columns by sample, and the keys of a tube colour's or a tube map width's scale that its type does not read. A key of another layout mode's is named once
  - scaledChannels lists every channel that maps a field through a scale, once, where the reader and two lists of the fallbacks each kept their own and the tubes had fallen out of two; neverSilent.test.ts holds tube maps to the rule that no stated key is silent
  - graph-grammar.md says when a part takes a mark, which it ruled out while threads.mark stood
- A tube that turns around in a tube map is as wide all the way round as its tube, and turns that ring each other bend about one centre, where a stack of them met in a mitre and a wide band ran through a 7 px neck: each is one path from tubemap-core 9's shapes.turns, in place of corners and verticalRectangles ([134f6f8](https://github.com/GMOD/bandage-core/commit/134f6f8cbabe31a33da405a634f9fd31d7a23274))

## [36.0.0](https://github.com/GMOD/bandage-core/compare/v35.2.1...v36.0.0) (2026-12-22)

### Bug Fixes

- A tube map box is hovered as far out as it is drawn, by each node's own `pad` from tubemap-core 7.1.1, which draws it 9 px outside its tubes where nodes are a base per character and 5 elsewhere ([6df1ad0](https://github.com/GMOD/bandage-core/commit/6df1ad0719e7f2d135a5a153028eb1656098efa6))

  Mismatch positions in the tests are compared to within rounding, which 7.1's
  spacing moved in the last digit.

### Refactoring

- Tubemap-core 7.0.0, whose tube maps draw smaller with fewer crossings; the nodes a box stands for are read from its `members`, and the box padding from `NODE_PAD`, where bandage-core worked out the merge again from the walks and had the 9 px written in ([20e5824](https://github.com/GMOD/bandage-core/commit/20e58244d6f15eea5c7f01a40867538c198f258a))

  tubemap-core orders lanes by where tubes go as well as where they come from,
  nests turns, takes skips over the reference and spaces nodes and columns
  closer. The two tests that read tubes by their place in layout.tracks look them
  up by id, as 7.0.0 orders tracks by where their tubes draw.

## [35.2.1](https://github.com/GMOD/bandage-core/compare/v35.2.0...v35.2.1) (2026-12-22)

### Bug Fixes

- A folded tube map draws an inverted stretch as one box read backwards, whatever variants it carries, and a gene on the reference's later pass over a node lies on that node's box. The fold judged each run between two SNPs alone, so a haplotype stored in reverse looped back at every SNP, 22 nodes folding to 29, and a 1.5 kb inversion with SNPs was five forward steps under a 1000 bp fold where one without them was a box read backwards. Runs that follow one another right to left are now one inversion, and a walk that reads most of the reference right to left folds as read from its other end. referenceBoxes has a box per pass the reference makes, marked again, which the ruler leaves out ([d3f9b5f](https://github.com/GMOD/bandage-core/commit/d3f9b5ff10d1cdf60573ba15a6047f166ed66d8a))

## [35.2.0](https://github.com/GMOD/bandage-core/compare/v35.1.1...v35.2.0) (2026-12-22)

### Features

- A highlighted haplotype is thinner along reference it skips than along sequence, at 0.4 of its lane, whether the deletion ends in view or past the window. At RHD the strand of a haplotype without the gene ran over its exons as thick as one that has it, and at GSTM1 an insertion's loop and a deletion's arch were the same stroke ([e87a331](https://github.com/GMOD/bandage-core/commit/e87a331db0c49ecc19c21a39c618cd6fe883870e))
- The key has the skip's row whenever a highlighted haplotype skips reference, in ink as dark as the strand's, now that a strand is thinner there. It had one only where a haplotype left out of the lift skips too, so nothing said what the thin stretch is ([a9a8d87](https://github.com/GMOD/bandage-core/commit/a9a8d872222b22cdd0c67778b14d062557c2ae1a))

### Tests

- The compact key's rows are read past a swatch drawn as a group, so the skip's words are ([9a009c0](https://github.com/GMOD/bandage-core/commit/9a009c01242f8028e79229e676b264ff9692ec90))

## [35.1.1](https://github.com/GMOD/bandage-core/compare/v35.1.0...v35.1.1) (2026-12-22)

### Bug Fixes

- The arrow of a lit haplotype that skips reference past the window is at the end of its strand. It was set on the skip's own line, which the strand runs to one side of, so at RHD it stood 10 px above the strand with half of it hidden, and where haplotypes left out of the lift skip there too it was drawn on their faded line. Any lit strand that leaves the window beside its node's line has its arrow on itself in the same way ([465475a](https://github.com/GMOD/bandage-core/commit/465475a14edf300ccda753287d64c4dcd97694db))
- Walk rows under a folded graph measure the graph before the fold. bandage-figure read rows.show's rows off the threads, so haplotypes sharing a thread had one row under the first's name, a row's length left out the sites the fold hid, 23 kb (+3.2 kb) for 24.8 kb (+4.8 kb), and the reference row lost its genes. laidOutGraph also returns the graph before its transform as whole, which figureSvg reads the rows off, and rows.kept and data.haplotypes no longer call a haplotype inside a thread unmatched ([21fd75f](https://github.com/GMOD/bandage-core/commit/21fd75f30567d87b623b490d49c224078f24d7b3))

## [35.1.0](https://github.com/GMOD/bandage-core/compare/v35.0.0...v35.1.0) (2026-12-22)

### Bug Fixes

- A walk takes the colour stated for it in any form the reader accepts. walks[].encoding.color.value as rgb(), hsl() or a hex with alpha, as R's viridis() writes, was read as unset, so the lane and its key took the family's ramp with no warning. src/cssColor.ts now reads a colour for a walk as for every other channel ([6323283](https://github.com/GMOD/bandage-core/commit/6323283bd6f7fa57b6c6647fb1668e7d22904227))
- The key has a row for a thickness by any field. Nodes by length, haplotypes, rank or load order, by depth on a log scale, or on a threshold or ordinal scale, and links by haplotypes or bp skipped, varied in thickness with nothing in the key to read it by. A range is keyed at the least and most drawn, and ends at 5 kb or more where the scale stops widening; classes have a bar each; and nodes with no value for the field have a bar of their own, where one with no frequency drew as thick as one at 100% ([a699519](https://github.com/GMOD/bandage-core/commit/a6995196e4a414c34acd5199447029ae26016a07))
- A walk of a GFA that stops short of its slice states a lower bound. A haplotype in two contigs had two rows, each reading 10 kb (−10 kb), as though both were deletions, and CFT073 in the pggb E. coli graph read 293 bp (−168 bp) where its path only stops there. The file does not say whether the contig goes on, so a row that ends on the reference and misses over 1% of the slice past its ends reads ≥ 293 bp, and its hover says where it stops ([de424a3](https://github.com/GMOD/bandage-core/commit/de424a3ad16ef2b4d7f06d7905ba9a6c74ca2564))
- WalkEncoding exports hexRgb again, which the JBrowse plugin's synteny colours read ([dd6dac5](https://github.com/GMOD/bandage-core/commit/dd6dac5775e4e3d39e2869998b30d2225f65ef54))

## [35.0.0](https://github.com/GMOD/bandage-core/compare/v34.3.1...v35.0.0) (2026-12-22)

### Breaking

- `drawnOf` takes the batch's `edgeCurves` and `edgeCurveRuns` as well as `collapsed`, and `Drawn` has a required `strokes`. Pass `drawnOf` the whole batch `buildGeometry` returned

### Bug Fixes

- A GTF gene_id at two places is a gene at each. Rows that share one and no ID or Parent were one gene over all the sequence between them, as a gene's copies are where a GTF gives them one id. A place is a run of overlapping gene rows on one strand, or of transcripts where the file has no gene rows, as BED's rows already were ([b1357d5](https://github.com/GMOD/bandage-core/commit/b1357d5bf7a55f339133f24ed50d87b973c206fd))
- A translucent node or link keeps one tone on a canvas. Its ink is mixed over the paper and drawn opaque, where overlapping strokes laid it down twice: a paint group is stroked every 1,024 subpaths, so nodes at an opacity of 0.4 drew at 0.64 along most of KIV-2's ring, with a dark spot where two pieces met, and the exported SVG did not. A node of no length is a dot on a canvas too, as it is in SVG ([e4ba0a9](https://github.com/GMOD/bandage-core/commit/e4ba0a9cb45477afc76b084649bd062ac0e65db7))
- Exon outlines and the pointer reach as far as lifted walks are drawn. batchInk measures each node's strokes, given the layout's positions and the axis, where it counted lanes only on a graph folded to threads: on the C4 figure 11 threads reach 35 px off a node whose outline cleared 11 and whose hover ended at 5. An exon that runs on over several nodes is outlined as one box at a scale, and a figure's outlines end flat over a band wider than two nodes ([1b80b04](https://github.com/GMOD/bandage-core/commit/1b80b048d93fab8682a15df6f7cb1b12e09a9799))
- A figure's pane holds its arches. It was sized by the nodes alone, so 16 deletions nested over a level reference ran 29 px past a 160 px pane, and facet panels cut theirs sooner; a drawing that fits keeps its size and place. A figure at a host's view writes what lies within half a pane of it, 8 KB of KIV-2 at 200x where it wrote 1.1 MB, and a key's Thickness heading stays on the line of its first entry ([35ac9ed](https://github.com/GMOD/bandage-core/commit/35ac9ed38d4f7f99e5f904e8f0ef8278190e746f))
- A window draws what the whole drawing has there. A lifted walk's lane along a run of folded sites was held to the window by its link's own course and left out, a node by its centreline and not its ink, and under threads.mark line the cut between short reference nodes moved with the window ([f6a74f9](https://github.com/GMOD/bandage-core/commit/f6a74f95da1c4f5f948ce3e34f40680d1ce2571d))
- An exon's outline follows its node round a bend. Every corner within half the outline's width of an exon's end was dropped, so an exon shorter than its band is wide was boxed along its chord on any bend, a box the exon ran out of either side; now only a corner whose ink would stand past the flat end is. A loop that turns tighter than half its band still boxes a short exon straight ([fc97607](https://github.com/GMOD/bandage-core/commit/fc97607ebb71eac8a1e8e441868b2483f796b731))
- A link that runs on out of a window keeps its place over or under the nodes. Whether the nodes would hide it was read off the nodes the window drew, the rest of its length counting as clear, so a pan or zoom took it from over them to under: 5 strokes over the test graphs with 12 walks lifted, none now. The nodes beside such a link are measured where the window culls them, and not drawn ([93086a3](https://github.com/GMOD/bandage-core/commit/93086a36a1bc214ebbb89f004cb3b4d56cbf57d4))
- The pointer finds a link lifted walks take on the lanes it is drawn as. It was tested along the link's own course, with 10 px of reach, so the outer lanes of a wide band found nothing. drawnOf takes the batch's edgeCurves and edgeCurveRuns, and Drawn holds them as strokes ([c3ef95c](https://github.com/GMOD/bandage-core/commit/c3ef95c53abd8bdb01c690a7b61975889739ebc1))
- A walk's key states the stretch its ramp runs over. A lane by progress ramps over the walk's stretch across data.region, and is flat past it, but the key gave the whole cut's: at KIV-2 with 30 kb either side the bar read 90.8 kb on GRCh38 where its colours cover 30.8 kb. The whole stretch is still the key's hover text ([6959b20](https://github.com/GMOD/bandage-core/commit/6959b201f8c110c8403442c9ab5d60c63d37d641))
- A deletion that runs past the window keeps its label. `skips 49.7 kb` was thinned against the lengths of nodes and closed skips and had few places to stand, so it was left out at KIR, HLA-DRB and HBA and the line read as a bare arrow. It is placed before the lengths, on its line, beside it or before its foot, and gives its length alone where the words do not fit ([328982f](https://github.com/GMOD/bandage-core/commit/328982ff81eaaf9d919c847f72e64ebc69f781f9))
- The key names a deletion that runs past the window where haplotypes are lit. Neither their strands along it nor the pale line of others that share it counted as one, so at chr6:32.63 Mb a line left the reference with nothing to say what it was. The others' line was also marked a node, which a reader of figureData that scales the nodes would draw as sequence: it is marked a skip, as it is where nothing is lit ([64ad672](https://github.com/GMOD/bandage-core/commit/64ad672e12d13f45c1e72fa15a1e718fce759ae3))
- Lit haplotypes that skip reference past the window are drawn clear of those that have it, in the ordered and anchored layouts. The line was set a row, 20 px, over the reference and each strand kept its place among the lit ones, so at RHD the strand of three haplotypes that lack 70 kb lay on the strand of five that carry it, and read as carrying it too ([7f15f34](https://github.com/GMOD/bandage-core/commit/7f15f3482bbeb130f6484bece59b1c70a545d315))
- The pointer finds a raised open skip over its lanes and no further. batchInk measured the lanes off the line the layout set, where the skip is drawn along one moved clear of what it runs over, so a lift's first lane, or its only one, was found up to 14 px into the clear above it at a node width of 40 ([0e64efb](https://github.com/GMOD/bandage-core/commit/0e64efba2b8a469c289c155aa02cdf9fa3a29557))

### Features

- A host can write how much a deletion that runs past the window skips while it writes no other length: LabelLayoutSource.labelsOpenSkips. The JBrowse plugin hides lengths while haplotypes are lit, so at RHD the strand of 86 haplotypes ran over the exons they lack with nothing on it to say it is no sequence ([dbac947](https://github.com/GMOD/bandage-core/commit/dbac947055ad8077a221a5eab97af21e5808bc4e))

## [34.3.1](https://github.com/GMOD/bandage-core/compare/v34.3.0...v34.3.1) (2026-12-22)

### Bug Fixes

- The fold no longer cuts the changes it keeps, as gfa-to-tabix 6.4.1 folds. A link that skips less than the fold's size along one sequence off the reference stays where the drawing would not join its two ends within that size without it, and the way back from a large allele goes into each segment by one end and out by the other, as a haplotype does. Before, cattle's 62 kb insertion at chr2:132,589,153 was in no view, and in HPRC 159 ends of alleles of 10 kb or more were drawn 10 kb or more from the nearest place the graph lets them land ([e18b891](https://github.com/GMOD/bandage-core/commit/e18b8915cb533c4985c932f2b4d42cde1b10c8f1))

  Of several ways back the fold takes the one that changes sequence the fewest times, then the shortest. The routes through several small alleles are searched before a cut's pick, its reread sites and its open ends are kept, so that keeping a small allele only ever adds: a 3.5 Mb jump one dog haplotype makes from chr13:37.5 Mb went where the pick kept one of the two small alleles it runs through. A segment of no length that links to itself no longer hangs the fold.

## [34.3.0](https://github.com/GMOD/bandage-core/compare/v34.2.0...v34.3.0) (2026-12-22)

### Bug Fixes

- The key's swatch for a deletion that runs past the window is a `skip` with `open`, not a kind of its own, so a host that draws skips by keyMotif draws it: the new kind broke panbandage's and the plugin's typechecks ([49e7ded](https://github.com/GMOD/bandage-core/commit/49e7ded1fb9dd3cd74fd7921e0d90dd0b5f312e1))
- An open skip's stroke has a mark of its own in figureData, 'skip', where 'node' had a reader that scales the nodes draw it as one: ggbandage drew the skip of 391 haplotypes at GSTM1 as a thick dark bar, as sequence is drawn ([5ddec9a](https://github.com/GMOD/bandage-core/commit/5ddec9a32871de9415a266b2640a0b6742e25554))

### Features

- A deletion that runs past the window is drawn as a skip that never comes down: up from where its haplotypes leave the reference, along the stretch they skip, level with the end of the drawn reference, labelled `skips 11.8 kb`, the part outside the window included. It was not drawn at all ([3ce3813](https://github.com/GMOD/bandage-core/commit/3ce3813980b2b7db921dd67c1268b82d0806d61a))

  @jbrowse/graph-fold 5 gives each such walk a node to end on, of 0 bp where its
  own sequence is under the fold's threshold. No layout places that node
  (withoutOpenSkips), so it bends nothing; levelOpenSkips and archedOpenSkips give
  it its line afterwards, nested where there are several, on whichever side of a
  force layout's reference crosses least. The key has a row for it, and its hover
  gives the stretch, its haplotypes and that it ends past the region's edge.

  A departure past the window of which the graph lacks the fold's threshold or
  more draws nothing, as a gap that large between two walk records does
  (foldedEndKind). At chr10:46.80 Mb the 0.5 to 1.1 Mb the graph lacks are GRCh38
  inverted in 28 of 29 haplotypes' own assemblies, which a node off the reference
  would deny.

  A force layout and the mean depth take a node off the reference that goes on
  past the window at no more than an eighth of the reference's bp (drawnBpOf); its
  label and hover keep its own.
- The key counts the haplotypes that break off inside the drawing with nothing drawn past it: `347 haplotypes break off near 2.65 Mb: the graph lacks 10.1–320 kb of each` at chr1:2.60-2.68 Mb, where the arrows showed 111 of the 458 that go on past the window and nothing said there were more ([06fb20b](https://github.com/GMOD/bandage-core/commit/06fb20b1324cda76a362a061796487466ab23ce8))

  A walk that departs past the window through the fold's threshold or more that
  the graph lacks draws nothing (foldedEndKind). breaksInside keeps where each
  leaves the reference drawn, from a cut and from runs, as threadFold.breaks, and
  breaksText words them. A break within the threshold of the reference's edge is
  none: at chr10:46.80 Mb 29 haplotypes break off 247 bp short of it, past the
  region asked for.
- FigureData's arrows table gives an inversion's open chevrons their arms' px, `chevronPx`, null for a solid head: a reader that draws from the table, as ggbandage does, had no way to tell them apart and drew each chevron as a small solid head ([9c48e27](https://github.com/GMOD/bandage-core/commit/9c48e27117a4f84abe9747525c2ea4db7220b109))

## [34.2.0](https://github.com/GMOD/bandage-core/compare/v34.1.0...v34.2.0) (2026-12-22)

### Features

- An inversion's rail reads on a whole chromosome: it has its heads at any zoom, where the zoom that thins links' heads left it a bare dash the key drew with one; with no walks it is in a skip's near-black ink, as the key's swatch is, where it was a link's grey; and on a cut whose fold picked its sites it stands clear of a small skip's arch, whose top its head lay on at 17q21.31. A hover on a link that turns strand on the reference says "inversion, 4,721,753 bp of GRCh38 chr8" and where, by turnedStretch and inversionHoverText, where it named two node ids ([15ef5a5](https://github.com/GMOD/bandage-core/commit/15ef5a56c980856684a995401d1f42ffcf947359))
- An inversion's rail has small open chevrons, one at the end it is read towards and one each 60 px back from it, where a solid head as long as a link's took half of an 18 px rail and looked like a fish; the key's swatch is drawn so too ([91d31f6](https://github.com/GMOD/bandage-core/commit/91d31f6b50ea821812efdb8e17ecd48b609d003b))

### Other Changes

- An inversion's rail is named wherever there is room: its name is placed before any length, the longest rail's first, where on a whole chromosome it ranked last, as 0 bp, and gave way to the lengths of reference nodes too short on screen to write one. At whole HPRC chr17 all six rails are named, where none was ([89d4bba](https://github.com/GMOD/bandage-core/commit/89d4bba5f1e532129f0c7b5a49f175c0d836dd9f))

## [34.1.0](https://github.com/GMOD/bandage-core/compare/v34.0.0...v34.1.0) (2026-12-22)

### Bug Fixes

- The position ramp runs from the start of the reference drawn to its end, where a graph with no region ran it from the first node's middle to the last one's: nine 5 Mb nodes were keyed "3-43 Mb (40 Mb)" with the outer halves of the end nodes one flat colour, and a reference of one 700 kb node "350,001-350,001 (1 bp)", half red and half magenta. A drawing cut to a region is unchanged ([224a50f](https://github.com/GMOD/bandage-core/commit/224a50f3dd9a6686aab8f3adde2b4ec26a55dd0f))

### Features

- The fold keeps a large change made of several small alleles. Each allele was sized alone, so a 500 kb deletion through two 300 bp alleles folded away at 10 kb, in a coarse tier and in every cut a viewer folds. foldVariants now also keeps, of the routes through what it drops that reach the size by their own length or the reference they replace, the largest between each two places on the backbone, as gfa-to-tabix 6.4.0 does, which foldParity.test.ts holds it to ([1868545](https://github.com/GMOD/bandage-core/commit/186854561b32212129b607699e54829124816edf))

## [34.0.0](https://github.com/GMOD/bandage-core/compare/v33.7.0...v34.0.0) (2026-12-22)

### Bug Fixes

- A kept site of many nodes is a capsule until its bp take the px a site opens at, one about an inversion or that a route rereads too: 41 nodes in 6 px at chr8:85.6 Mb and 30 in 9 px at chr17:36.4 Mb were drawn as knots ([89184b9](https://github.com/GMOD/bandage-core/commit/89184b940f596891206d8e832d3827243fb94e6e))

### Features

- **BREAKING** A small site a cut's fold kept is drawn as a level capsule hung under the reference by its own links, as other nodes off the reference are, in place of a ring: a ring reads as a repeat or circular sequence, as a loop is in every other drawing here, and its three sizes, by the larger of the site's own bp and the reference between its landings, said little of either. A capsule (KEPT_CAPSULE) is 10 px long, or to scale where that is longer, and hangs a level lower where it would run into its neighbour. Its nodes run left to right as its links do, alleles in place of one another over one stretch, and its links among its own nodes lie inside it and are left out. The key's row under "Changes drawn larger than scale" says what it is, "off GRCh38 chr15's path", where no other row does, in place of a row for each ring size ([2f93a92](https://github.com/GMOD/bandage-core/commit/2f93a9222d5c87410340929f8827fa2562cacc7f))
- A kept site's capsule says its size by its length and hangs at one depth: 9 px where the longest way through it is under 50 kb and 18 px from 50 kb, or to scale where that is longer, with a key row for each size in view, "under 50 kb not in reference", where every capsule was 10 px and rice chr1's small and large changes looked alike. One that would run into its neighbour is moved along, its links leaning, no further than it needs, where it hung a level lower, a depth that read as meaning something ([7023289](https://github.com/GMOD/bandage-core/commit/70232893ebc20f7ba1219dc7ee595bbf784c116a))

### Other Changes

- Figures no longer misstate skips, walks, counts, colours and widths: a skip or site on a node the reference walks twice is measured at the visits its links join; figure data names a lifted thread by the walk picked on it and by walks[].label; a haplotype named by a word (HG002#mat) counts once over its contigs in a fold; a reference in several walk records refuses a fold rather than losing all but its first; the hidden line's size holds the reference a hidden site spans; a lifted walk's key is read off the scale that paints its lane; a node table column of numbers is numbers, linear unset; links whose width scale differs from the nodes' have a key row of their own; and the position ramp runs over one contig, the region's or the longest ([50eafc0](https://github.com/GMOD/bandage-core/commit/50eafc08da5d88650c072b90ea270b988ead194a))
- A site with several links onto a node the reference walks twice is measured at the visits they take, and a skip keeps the order of its ends; the position ramp finds a contig by an alias; an ordinal scale's classes are a column's cells as written, and an id too long for a number stays a name; two lifted walks of one label stay apart in the figure data; a reference record far from the window refuses no fold; a lane's bar shows its walk from start to end under any domain, and every class of a threshold scale by position ([e0a6651](https://github.com/GMOD/bandage-core/commit/e0a665164db13ae6070fd321c5e7dcb4cdedbf6a))
- A ribbon between two walk rows turns over a one-node inversion: it is drawn backwards there, as over an inversion of two nodes or more, where one forward ribbon ran straight across it. A row's visits carry the strand each reads its node on (WalkVisit.reversed, WalkVisitColumns.reversed), and a ribbon joins only nodes both rows read the same way, or only nodes they read opposite ways; nodes in the other order on the same strands no longer read as an inversion. Where the source states no strand, the order alone decides, as before ([7cca2a7](https://github.com/GMOD/bandage-core/commit/7cca2a76bbe48ff2f638d5893ab4bf8c04f91c5f))
- A site over repeat copies is measured with all its links in one copy: each link alone took its nearest visit, so in odgi's LPA graph a 1 bp site had links in two KIV-2 copies and measured 44 kb. The links are placed together around the one whose node the reference walks least, and a site never measures under what two of its links skip at their nearest visits, so a walk that comes back on a copy later, on the node it left by too, keeps that copy in the site's size and is not hidden as a small one. sitesOverRepeats.test.ts holds this to the walks of LPA, C4's syng graph and 400 random repeats ([b9f5ea5](https://github.com/GMOD/bandage-core/commit/b9f5ea5f0596b9fb27be8c906c1261a70c862374))

## [33.7.0](https://github.com/GMOD/bandage-core/compare/v33.6.1...v33.7.0) (2026-12-21)

### Other Changes

- A stretch in the key is written with the fewest decimals that put each end, and the distance between them, within a twentieth of its length: "chr15:15.43-15.44 Mb (10 kb)" and "chr4:0-3 kb (3 kb)", where it wrote "15.430-15.440 Mb" and "0.0-3.0 kb", and "103.8-114.4 Mb (10.6 Mb)", where "104-114 Mb" read as 10 Mb beside it. walkKey.test.ts holds rangeText at a 10 kb, a 10 Mb, a sub-megabase and a contig-start window ([745b97a](https://github.com/GMOD/bandage-core/commit/745b97a244d046019369b7741269e3db222ecb74))
- False draws the strip's band alone under lanes too, with no row per lifted walk; a ramp's pieces of a node are square-ended, so each step of the ramp is a straight edge where a round cap drew a bead ([b43f82b](https://github.com/GMOD/bandage-core/commit/b43f82b1edfab62b92316399f94b5530283a6c1a))

## [33.6.1](https://github.com/GMOD/bandage-core/compare/v33.6.0...v33.6.1) (2026-12-21)

### Other Changes

- Fine cuts draw as 33.5.0 drew them again: a cut whose fold picked no site (isPicked, Graph.variantFold's columnBp) collapses the sites too small to see, draws no rail for an inversion under 12 px and paints skips over the nodes. 33.6.0 meant those three rules for coarse cuts, where the layout draws kept sites larger than scale, but tested only that a fold sized the cut, so at HPRC chr6:32.51-32.60 Mb the key read "70 variants < 670 bp hidden" where 33.5.0 read "84 variants < 4.9 kb hidden", with the sites between drawn as smudges a few px across ([13a7307](https://github.com/GMOD/bandage-core/commit/13a7307be6c51f08ab710a7a889c1e5cbdda36a0))

## [33.6.0](https://github.com/GMOD/bandage-core/compare/v33.5.0...v33.6.0) (2026-12-21)

### Documentation

- Docs/api.md lists SMUDGE_NODES, the tagged export the pick's reread rule added, as pnpm autogen writes it; the api doc test failed without it ([1f454ef](https://github.com/GMOD/bandage-core/commit/1f454ef0d0ea65881ab50f459c80c9c01351de0e))

### Other Changes

- A rail whose links name one event but draw one link counts that link's haplotypes alone, "inversion, 22 hap.", where 40b61a4c counted them of the event's crossing: a link's carriers need not be the event's, and at chr17:19,100,001-19,200,000 on HPRC the rail read "inversion, 22 of 336 hap." for a link 22 haplotypes take, where the event counts 1 of 336. A rail reads "N of M" only where both are one event's, its two links drawn ([28fe271](https://github.com/GMOD/bandage-core/commit/28fe2719baaa03bfd245f4e5edef004699d31ae3))
- False draws the reference strip's band alone under threads.mark line, with no line per lifted walk under it, still labelled with the reference's name; where the lifted walks visit every reference segment in the window their lines are unbroken and say only what the key says ([3e69369](https://github.com/GMOD/bandage-core/commit/3e693696f95bc6b3f2c59f4949f2b6a9cbc7438f))
- Strip.collapsed replaces strip.tiers.show: true draws every block on the reference strip in one band, as jbrowse-components' records.collapsed and pileup.collapsed pack features onto one row. Every other .show key, here and in jbrowse-components, hides a part when false, and strip.tiers.show false hid nothing. No plugin release read strip.tiers.show, so it gets no alias ([36d1caa](https://github.com/GMOD/bandage-core/commit/36d1caab717a60248d7397d0b4dd5a5eee3eaa90))
- A site a cut's fold kept is drawn at any scale, never collapsed into the reference, and under the proportional spread the layout draws its loop at least the circumference the collapse folds under at the default tube (2π × 6 px, as a share of the reference across the fitted pane): the fold had already chosen it to be drawn, and the collapse at 37.7 px hid every site between the fold's 10 px and that, 9.2 Mb on whole chr1. On HPRC chr15:20-30 Mb cut from an anchored fold10000 tier, the loops painted go from 1 of 15 to 15 of 15 and the sites of 50 kb or more marked from 1 of 5 to 4 of 5. Graphs no fold cut, thread folds and the compress spread are unchanged ([ea4d137](https://github.com/GMOD/bandage-core/commit/ea4d1373f87184d6e07183c71379d484d8b5d77a))
- A skip a cut's fold kept rises off the band as an arch however little reference it skips: its route is drawn at least half the kept loop's floor, about 19 px, over the routes' budget too, where a deletion under a px of the reference drew a route of the engine's 5-unit minimum lying on the line. On whole HPRC chr1 cut from an anchored fold10000 tier with each 12 px column's largest site kept, 27 of 29 skips paint an arch of 3 px or more where none did, and the sites of 50 kb or more marked go from 32 to 43 of 53 ([d8aa41d](https://github.com/GMOD/bandage-core/commit/d8aa41dafe7f01772bc12a10d23cba1590355037))
- A cut's fold can pick: beside every site at or over its size it keeps the largest site in each column of the reference, `columnBp` wide counted from coordinate 0, sized by the larger of its span and longest allele, or a skip by what it skips, and keeps that allele with its way back or that link. A site a route can reread is kept whole only where its landings span `rereadSpanBp`; a narrower one is picked like any other. columnPick sizes a fold to `auto`'s pick at 12 px of the view a column and 40 px for a reread, and Graph.variantFold says how wide the columns were. On anchored fold10000 tiers at whole chromosome, the sites of 50 kb or more painted go from 0 to 43 of 53 on HPRC chr1, 0 to 19 of 23 on chr8 (its 900-node smudge at 85.6 Mb is one site), and 0 to 217 of 340 on tomato chr1, every drawn node a run of the tier's segments and every link one of its links. Without a pick the fold is unchanged: bandage-fold's rows match published 33.2.1's at every size of gfa-to-tabix's parity-fold.sh ([60bff5d](https://github.com/GMOD/bandage-core/commit/60bff5d865525e9c0c605d08f65ff72f7383576c))
- On a cut of a coarse tier whose fold picked, the key says "Not every change is drawn at this zoom; crowded ones are thinned out" in place of the bare first clause, and wherever a kept site the collapse would have folded is drawn in view, "Small changes drawn larger than scale": a site the pick leaves out shares its column with one drawn, which the test checks for every site the fold hid, where the fold without a pick hides sites alone in their columns; what the tier left out when it was built has no record, so the line states no number or size. The fold records where each such enlarged site lies (Fold.enlarged) for the key to place it in view ([333ab82](https://github.com/GMOD/bandage-core/commit/333ab821730c3e5d9d4c4a375b737cd0a6218673))
- A key under a host's ruler says what the reference strip's ticks are, "ticks on the strip: the ruler's marks above", after the position ramp: a linear view's gridlines cross the strip as unlabelled ticks the drawing does not draw, which a first-time reader of a whole-chromosome view had no key for. Set by the host (GraphKeyOptions.stripTicks); figures and views of their own are unchanged ([04e5e33](https://github.com/GMOD/bandage-core/commit/04e5e3307d47978eaae7a866253c4ee76ba77062))
- An exon shorter on screen than its outline's two ends, a gap and a line at each (6 px), is not outlined, nor joined into its neighbours' outline, where it was opened to a box 3 px inside and joined: at whole chromosomes the thousands of sub-px exons drew one gold outline round the reference, read as a single exon, along 93% of HPRC chr1's line and 92 to 100% on whole chr8, mouse chr1, bovine chr1, dog chr1 and fly chr3R on 33.3.0, covering the marks on it; with the rule each is at most the 9 to 11% of its line the ramp's own gold takes. At HPRC chr7:100-102 Mb the joined runs of sub-px exons go and MUC12's exon stays outlined. An exon as long as the outline's ends is drawn as before, so the 3 px opening no longer has anything to open and goes ([e98586c](https://github.com/GMOD/bandage-core/commit/e98586c32f7defb78ef3cb5c6f6639991eefe861))
- A coarse cut whose fold picked keys what it hides as any coarse cut does, "Not every change is drawn at this zoom": "crowded ones are thinned out" stood over HPRC chr8:38.4-40.4 Mb, where the fold left out no site. The test still holds every site the pick leaves out to a column with one drawn ([78a7d9c](https://github.com/GMOD/bandage-core/commit/78a7d9c7ff74bb7d66fc7130ecfef2bc18ab82ea))
- A pick puts a site in the column where its longest allele first meets the reference, the part the fold keeps and the drawing places, or a skip in the column it leaves: by its middle, a site wider than a column took a column its drawing left empty, 41 dropped sites alone at tomato chr1:72.2-73.0 Mb under a 2 Mb site drawn at its ends, and 15 at arabidopsis Chr4:10.9-11.1 Mb under a 78 kb one whose allele lands in the next column. On the 24 coarse views cut from anchored fold10000 tiers, every site the fold leaves out now has a drawn mark in a column it spans; the test holds the same ([0d3cc46](https://github.com/GMOD/bandage-core/commit/0d3cc46e2259ed2ffd73b366a11122dd871a8094))
- A cut whose fold picked a site a column draws its reference strip as one band, never in two staggered tiers: the pick splits the reference at every site it keeps, not where the reference is missing, and at whole HPRC chr8 its 116 blocks, 7 to 12 px apiece, passed the stagger's 12 px average and drew in tiers that read as gaps in the reference ([3a838c6](https://github.com/GMOD/bandage-core/commit/3a838c6030a81383524e08b45cd99c7826ce309e))
- An exon is measured for its outline by its bp at the reference's px a bp, where exonStretches is given that, not by the length of node it is drawn along: on a site drawn larger than its scale a few bp of exon took a ring's length and stood as a lone gold box on it at whole HPRC chr1 and chr8 and bovine chr25. genePins records each exon stretch's bp for it ([9c4722d](https://github.com/GMOD/bandage-core/commit/9c4722d0441c728c8a32e5f1c1b50805d7a25cc0))
- A site a cut's fold kept is drawn at least as one of three rings by its size, the larger of its own bp and the reference between its landings: 12 px across under 50 kb, 20 px from 50 to 500 kb, 30 px from 500 kb (KEPT_RINGS), where every kept site drew as the same 12 px ring and a 556 kb site read as a 1 bp one. The key's line says "Changes drawn larger than scale, in three sizes", in place of "Small changes drawn larger than scale", and three rows under it draw the rings, half size, as "under 50 kb", "50 kb to 500 kb" and "500 kb or more" (a ring key motif) ([43e8911](https://github.com/GMOD/bandage-core/commit/43e8911bbc671d299e231e61d571225ea920bebe))
- A site a cut's fold kept whose allele is under half the reference it bypasses is drawn as what it is, a deletion: a skip of that reference, labelled by the span it skips, standing over the reference as an open arch the key's skip glyph wide (keptArches), its opening link's route the rising half and its closing link's the falling half. Its feet are routed however short they would draw, at least a kept skip's 18 px, and its loop is lifted to no ring, where such sites were 20 to 50% of the rings on whole chromosomes: chr7:111,181,124's 1 bp allele drew as a ring though it bypasses 44,482 bp, chr7:104,824,121's as "75 bp" over 11,982 bp, and chr15:22,741,560's as "1 bp" over 15,402 bp ([f605431](https://github.com/GMOD/bandage-core/commit/f605431c8cce06c821fc27f3c10a051b21c4b93a))
- A skip of the reference a cut's fold kept, spanning less than the key's skip glyph on screen (18 px), is drawn as an open arch that wide and 9 px high over the reference, where the engine stood its route on its feet as a filled teardrop 4 px wide and 9 px tall, under the line or over it: at whole HPRC chr8 the 20 kept skips read as dark drops. A wider skip keeps the course the engine bowed ([d2450d6](https://github.com/GMOD/bandage-core/commit/d2450d6d5fa257a13ed7142796c8032713479b61))
- On a cut whose fold kept sites to be drawn, an inversion whose stretch is too short on screen for a rail (under 12 px) is drawn one, at least KEPT_TURN_PX (18 px) long about its stretch, and the key names it "inversion" as any rail: at whole dog chr38 the two links turning strand at 21,780,089 and 21,800,369 drew as 5 px grey dashes the key did not name ([29537a1](https://github.com/GMOD/bandage-core/commit/29537a1041bab34b84c15dd490797ef413183323))
- The key no longer says "ticks on the strip: the ruler's marks above": at 2 to 10 Mb the drawing drifts up to 113 px off the ruler, so the line invited a reader to read the drawing's places off the ruler's marks. This reverts the key option the branch added (GraphKeyOptions.stripTicks); the strip draws what it drew before ([be6d3e7](https://github.com/GMOD/bandage-core/commit/be6d3e79c478b53ba249c3c9043abd83551877d5))
- A pick's columns are 24 px of the view the fold was sized for, where they were 12: at whole chromosomes a kept site every 12 px drew rice chr10, fly chr3R and arabidopsis Chr4 as an unbroken wall of rings and arches that a reader could not take apart ([9df8eff](https://github.com/GMOD/bandage-core/commit/9df8eff675c7cde61162670e6a79557ee32e2c20))
- A kept site under half the reference it bypasses is drawn as a deletion at any width, never as a loop: a two-link allele's feet arch over the reference from foot to foot where it spans more than the key's skip glyph (keptArches), where a wider one kept the course the engine bowed, as a U under the reference at chr8:39.8 Mb at 2 Mb (a 2 bp allele over 10.1 kb) or a ring at arabidopsis Chr1:14.12 Mb (11.9 kb over 1.16 Mb); any other such site, landing three or four times or turning strand, has its nodes set at the top of an arch over the middle of its landings (keptRings), and the drawing leaves its nodes out, so its links draw the arch. Arches are sized in px at the scale the host will draw the cut at: the windowScale of the cut and the bp its view takes in (Graph.variantFold.drawn, which foldedCut takes) at the layout's fit ([a6f162e](https://github.com/GMOD/bandage-core/commit/a6f162e9c6b7d7a4ea0f13fe393b7e830aa08666))
- After layout, every other kept site the layout drew shorter than its ring is drawn as a true circle of its size step (KEPT_RINGS: 12, 20 or 30 px across by the larger of its bp and the reference between its landings), through its nodes in the order its links take them, hung under the reference from the middle of where it lands (keptRings). The engine bent a site's few px into rods, flat ovals and V shapes at whole chromosomes that no key row matched, about 30 of them over the 25 views (HPRC chr15:17.16 Mb, arabidopsis Chr1:6.30 and 23.19 Mb, six fly insertions, three on bovine chr25), and drew chr8's 556 kb site at 85.6 Mb 21 by 11 px beside 15 px rings. With the cut laid out for the pane the track draws it in, every ring on whole HPRC chr1 and chr8, arabidopsis Chr1, dog chr1, bovine chr25 and HPRC chr15 at 10 Mb measures its step, and chr8's 556 kb site is the one 30 px ring ([3d2fdc3](https://github.com/GMOD/bandage-core/commit/3d2fdc3803cfce8fe789d0e197f9a9b025bd0c27))
- A kept skip's open arch stands clear of the reference with open feet: on a cut whose fold kept sites, skips paint under the nodes, so the stretch each side from the true foot to the arch's base lies under the band, where drawn over it it ran black along the strip each side of the arch; and an arch under the key glyph's width takes at most 0.8 of the way to the next arch's middle, so two side by side draw as two arches and not one M (rows of them at whole HPRC chr8 and tomato chr1) ([35ddd6b](https://github.com/GMOD/bandage-core/commit/35ddd6be5e47636f068e71bd6cae8228354ea218))
- The key's ring rows are only those for ring sizes drawn in view, each a site the layout drew as a ring of its size step, and the line over them says "Changes drawn larger than scale": where it said "in three sizes" and drew all three rows, a view drawing loops at their own size, as at 2 to 10 Mb, or rings of one size, listed rows that matched nothing drawn. The fold records each enlarged site's ring size (Fold.enlarged's ringPx) as keptRings lays it, and an arch only where its span is under the key glyph's width ([4c41e1f](https://github.com/GMOD/bandage-core/commit/4c41e1fe372329595d0c238179fe1a1df297a3f9))
- The key draws each ring at the size the drawing draws it: a circle of the size step across its middle, in a node's 6 px tube, its row as tall as the ring, where it drew them at half size and the smallest as a dot that matched no mark ([9cdebd8](https://github.com/GMOD/bandage-core/commit/9cdebd8934fc2b820791a7ada42346de06f4ccb9))
- Only a cut of an anchored tier picks: one whose text says it holds every bubble under its window whole (Graph.wholeBubbles, the header's wb:i:1), as gfa-to-tabix's anchored layout writes. A contig-layout tier's cut, as the hosted tomato and rice tiers are, files a component apart from where it lands, and with a pick drew a wall of rings at the line's start; it is folded as before, with no columns and no record of how it is drawn ([ab0d385](https://github.com/GMOD/bandage-core/commit/ab0d385a60909b763c291dcc38d6f5872b6a08f9))
- A kept site is ringed only where its own nodes draw shorter than the smallest ring's round (π × 12 = 37.7 px), and a deletion's nodes are left out for an arch only where they draw under a tube's width (6 px), each by the length the layout draws them at, its floor included, at the scale the host draws the cut: decided once before the layout (keptPlan) and recorded on its result (LayoutResult.kept), which the lift, keptRings and the drawing's fold and key all read. A reread site the plain fold keeps whole is left as the layout draws it, and a pick truncates one only where it smudges, more than 40 segments in under 40 px. Rings at their step sizes were drawn for loops of 20 to 60 px and narrow reread sites were picked like any other, which truncated GOLGA8S at chr15:23.29 Mb at 10 Mb and drew live's sites at chr15 and chr7 at 2 Mb smaller or not at all; the picked sites also raised the layout's units a megabase and shrank the plain sites' short nodes with Bandage's floor, which on a picked cut is scaled back for them. Whole chromosomes draw as before ([f8acad5](https://github.com/GMOD/bandage-core/commit/f8acad549bc9f41b6d764069218519216f188120))
- A kept deletion that lands more than twice, which keptArches has no allele for, draws its links as one open arch over its landings (keptSiteArches): each link leaving the reference routed along the arch's rising half and each returning along its falling half, at least the key's skip glyph wide, so it draws as the key's "skips part of" arch in its ink. keptRings set its nodes at the top of an arch the drawing leaves them out of, but its links ran as plain grey links from feet under a px apart to that one point: at whole rice chr1, a 516 bp allele at 17.30 Mb entered from 17.296 and 17.405 Mb and leaving at 17.406 Mb drew as a grey spike over the line that no key row named, and the two nodes at 35.44 Mb as another ([6df3dd4](https://github.com/GMOD/bandage-core/commit/6df3dd4c75e44216103a6b2dd8d829d0a76a51a2))
- The key's row for nodes off the reference ("off X's path") draws a piece of a node's tube, 6 px across with round ends, in the ink the drawing draws such nodes in (a 'tube' key motif), where it drew a square chip that matched nothing a force layout draws; a tube map, which draws them as boxes, keeps the chip ([086cab8](https://github.com/GMOD/bandage-core/commit/086cab86c1794457fd3edc3c96c60bca09c38d28))
- A kept site the drawing without a pick draws is drawn as the layout draws it, with no ring, no arch and none of its nodes left out (liveDrawn): one the plain fold keeps, at or over its size by the larger of its own bp and the reference between its landings or one a route can reread (plainlyKept), and that the render-time collapse would not fold away (collapsedNodesAt: the collapse's own units under smallSitePx of the default tube; a site tied to another or landing more than twice is no unit and is never folded). The collapse reads sites at the reference's px a bp as drawn, 0.6 to 0.75 of the view's on the coarse views, so the plan made at the view's scale before the layout is made again at the drawn reference's after it (drawnPxPerBp), and a site the collapse would hide there is a ring or an arch too; on 23 of the 24 coarse anchored views of the live plugin, these are exactly the sites its collapse folds (on fly chr4 it would fold 30 nodes the live drawing draws, none of which this cut rings or arches). Every other kept site, one the pick added or one the plain fold keeps but the collapse would hide, is drawn larger than its scale, and a reread site that smudges is still ringed; the plain fold's floor is given to the same sites, by the same test. At GOLGA8S at chr15:23.30 Mb, item 1's rule hid as arches s368411 and s368415, 4.7 kb landing three times over 134 kb, which the live site draws at 2 Mb ([38ef93b](https://github.com/GMOD/bandage-core/commit/38ef93b6fbb9613c47e067cc1951921826d0ea0c))
- Exons are outlined again wherever the drawing before this branch outlined them: an exon shorter on screen than its box is opened to a box 3 px inside and joined into its neighbours', as on 33.3.0, so at HPRC chr7:100-102 Mb, chr8:38.4-40.4 Mb, mouse chr1:60.0-60.6 Mb and whole fly chr4 the gene boxes the rule dropped (60 to 5 on the mouse view, all but MUC12's at chr7) are drawn, while the key went on listing "exon". Where the genes outlined lie closer on average than the smallest box (9 px, over the px the drawing spans, exonStretches' new spanPx), none is outlined and the key names no exon: on whole HPRC chr1, chr7, chr8 and chr15, mouse, dog, bovine and fly chr3R the boxes ran into one gold outline along 74 to 93% of the line, which read as one exon. This reverts the 6 px rule and the measure by bp at the reference's scale (exonStretches' pxPerBp, GenePin's bps); a host leaves out the exons of nodes it draws as rings or arches by `folded` ([f0c93da](https://github.com/GMOD/bandage-core/commit/f0c93daff5dc669da6c58355f1708192242e25af))
- A node drawn as a kept site's ring writes no length (labelledNodeLengths' `ringed`, LayoutResult.kept's rings): written along its node, the length lay over the ring's lower half, so the ring read as broken, and only rings with room for one had it (68.3 kb, 58 kb and 111 kb at whole HPRC chr8, 146 kb at fly chr3R). The ring's size step and its key row already say how large the site is ([ad4cf08](https://github.com/GMOD/bandage-core/commit/ad4cf083f4e342cb9241a561a4eb470474870abe))
- Where a kept skip in view is drawn as an arch wider than it spans, the key's "skips part of" row stands under "Changes drawn larger than scale" with the ring rows, where it stood above the line, which read as saying only the rings are not to scale: at whole chromosomes every such arch is the key glyph's 18 px, about 4 Mb at chr1's scale (DrawnMarks.enlargedArch) ([6b14e77](https://github.com/GMOD/bandage-core/commit/6b14e777e9926a29803fcad96d90ca8a1a3244ff))
- A ring's links run round the ring (keptRingRoutes): from its top, where it hangs off the reference, or from another of its nodes, along the circle the shorter way to the node's end. A link entering a node partway round ran as a chord across the ring from its top: at whole HPRC chr15 near THSD4, a site of two alleles in one ring drew two such links as a grey wedge inside it ([8759817](https://github.com/GMOD/bandage-core/commit/875981742bd0ef03317222ae3d6ef5527c93d624))
- No exon is outlined only where the genes lie closer on average than half the smallest box (4.5 px), where each box would lie more than half over its neighbours': at the whole smallest box (9 px) the cut's genes at HPRC chr7, chr8 and chr15 at 10 Mb, 6.6 to 8.1 px apart over the 3,300 to 3,600 px the cut spans, lost the 131 to 286 boxes the drawing before this branch drew there. Whole chromosomes with genes lie 0.4 to 3 genes a px and stay without outlines ([479aac7](https://github.com/GMOD/bandage-core/commit/479aac7c8f86605fee82b2ab77f07525c3a15017))
- A kept site with a link that turns strand, an inversion's, is never ringed or arched (turningSites): keptPlan gives it no rule and keptAlleles no arch, so the layout draws it as it does any inversion. At whole HPRC chr1 (145.58 Mb), chr8 (7.02 Mb) and chr21 (10.61 Mb) and fly chr3R (2.50, 22.31 and 23.68 Mb), six such sites the anchored tier holds drew as rings or arches, no longer read as inversions ([5ddb269](https://github.com/GMOD/bandage-core/commit/5ddb2698f5446ddd2b10aa348340c9f6d2f6b372))

## [33.5.0](https://github.com/GMOD/bandage-core/compare/v33.4.1...v33.5.0) (2026-12-21)

### Other Changes

- Format src/grammar/descriptions.ts, which 88985940 left unformatted ([c590eb6](https://github.com/GMOD/bandage-core/commit/c590eb67e552be2650240344a30976ac776e0f3f))
- A cut of a coarse tier draws the walk file's own large changes from its events file (withWalkEvents), where the tier draws none: each + + row of 60 px of the view or more (WALK_EVENT_PX), with no sequence the graph lacks and under half its span unaligned, is a link where its own sequence is under that size and a node of it where it is not, rows with the same ends sharing one mark, each haplotype counted once. No mark is drawn over a change the drawing already shows (drawnChanges: a site it never folds, as the loop site at chr15:23.29 Mb, or a skip or allele of near the marks' size), a haplotype that steps the reference in a tile inside its own change does not count, and where more than four marks overlap none is drawn. The marks take the key's rows the tier's own shapes print, off the reference's path for a node and a skip for a link, and walkEventLines gives a hover the haplotypes, their own sequence, the reference it stands in place of, where, and that it is read from the walk files. The tier's reference is cut where a mark ends inside a segment, an end within a px of a segment's end or of another end being drawn there, links drawn between one pair of ends are one stroke, and a force layout lays the pieces end to end at the scale of the cut without the marks, so no stretch of the reference the marks leave alone moves: at chr1:116-126 Mb every gene name stays put, where the cut had drawn a 4.6 kb piece 25 px long and moved them 8 to 18 px. Which rows a track reads is its events file's to say: gfa-to-tabix's checks/events-marks writes one holding only the marks HPRC's raw VCF confirms by size, from which chr15:25-35 Mb draws 32 haplotypes' 476 kb skip at 30.07 Mb ([4835e76](https://github.com/GMOD/bandage-core/commit/4835e762f07a22f4dfb9fbe8ac592ab94ab5e634))
- A long skip's arch no longer leaves its node backwards before it climbs, whether it follows a route or a lone arch. routedEdgeCurves holds each piece's control points in the box of its two points: under stress a flat route's arch stands its shoulders almost straight over its feet, and the Catmull-Rom tangent at a shoulder, half the way to the far shoulder, drew the first piece back behind the foot, by 5.8 and 6.4 layout units for the tier's own skips at chr7:61.24-61.50 Mb at a 5 Mb view on 13.14.2, and by 2.9 for the walk file's 474 kb skip at chr1:120.46 Mb. archOf spreads its control points along the chord only by what its bow outruns a short chord, where it opens a loop; spread by the whole bow over a long chord, the walk file's 476 kb skip at chr15:30.07 Mb left its node backwards by 20 units. The six committed figures render byte-identical; at the hosted HPRC tier's 10 Mb views ACTB and chr13 move 1 px and IGH's FAM30A skips lose their bumps ([b5982f1](https://github.com/GMOD/bandage-core/commit/b5982f1199e2c8b25ed6aac148e2af65fa04f885))

## [33.4.1](https://github.com/GMOD/bandage-core/compare/v33.4.0...v33.4.1) (2026-12-21)

### Other Changes

- A rail with no event to count by, as one whose links name two events or none, no longer counts its carriers of every haplotype in the window, which took in those whose records break on the stretch: it reads "inversion, 3 hap.", and where its links name one event with one link not drawn, of that event's haplotypes with a walk across the stretch ([40b61a4](https://github.com/GMOD/bandage-core/commit/40b61a4c1beb37e403c7a598c4c2e76b4aba69d2))
- False draws the reference strip's blocks in one band, where touching ones alternate between two tiers by default; a figure whose reference is one band of colour can keep the strip one band too ([8898594](https://github.com/GMOD/bandage-core/commit/88985940b344032d38fcd4695e102280603a226b))

## [33.4.0](https://github.com/GMOD/bandage-core/compare/v33.3.1...v33.4.0) (2026-12-21)

### Other Changes

- A label's "N of M" counts M as a VCF's AN does, the haplotypes aside from the reference's with a walk across the site: @jbrowse/graph-fold ^4.6.0's crossingHaplotypes leaves the reference out, and an inversion's rail counts of the same, where it counted every haplotype shown but the reference. At GSTT1 (chr22:23,945,001-23,995,000 on the hosted HPRC graph) the rail read "inversion, 89 of 463 hap." and the card "inversion 2.2 kb, 89 of 462 haplotypes"; both read 89 of 461, the raw VCF's AN at chr22:23,969,581: HG02583#1 and NA18508#1, whose records break on the stretch, have no call there, and GRCh38 is what the inversion is read against. ACTB's "deletion 3.7 kb, 6 of 463 haplotypes" reads 6 of 462, its AN. Of two inversion events over one stretch, as where a record stops on it, a link takes the one with a count across it, so both of GSTT1's rail links name one event ([482caac](https://github.com/GMOD/bandage-core/commit/482caace39324d984e7f1ce18d0e2e0f02be4956))

## [33.3.1](https://github.com/GMOD/bandage-core/compare/v33.3.0...v33.3.1) (2026-12-21)

### Other Changes

- A folded node's hover counts the haplotypes that run through it opposite to the reference once, by name: an inversion whose every carrier that line names has no line of its own, and an inversion whose stretch stops inside the window no longer says it continues past it. At GSTT1's 2,159 bp node (GRCh38 chr22:23,969,582-23,971,740) the card said "inversion 2.2 kb, continues past the window, 1 haplotype", "inversion 2.2 kb, 89 of 462 haplotypes" and "91 haplotypes run through this opposite to GRCh38", and now says the 91 alone ([4b05c1e](https://github.com/GMOD/bandage-core/commit/4b05c1e2ea717051d8c2616c6a671838d43c70f4))

  graph-fold marks an inversion open where a walk record stops on its stretch and the contig goes on, and words every open branch as continuing past the window. HG02583#1's second record starts on the reversed stretch, its contig going on into 15,804 bp the graph lacks and back to 23,969,110, inside the window. An inversion's label now says it continues past the window only where its stretch reaches the window's edge.

  The two inversion rows counted the node's carriers again: 1, and 89 of the 462 haplotypes whose walk crosses the site, 464 less HG02583#1 and NA18508#1, each in two records either side of it. The opposite line names them among the 464 that walk the node, with NA20129#1, whose contig reads the whole stretch from 23,996,004 down to 23,969,118 backwards. A reference node's hover gives no line to an inversion whose every carrier its opposite line names.

## [33.3.0](https://github.com/GMOD/bandage-core/compare/v33.2.1...v33.3.0) (2026-12-21)

### Other Changes

- A walk lifted alone, or by progress, ramps over its own stretch across `data.region`, not across the whole cut. A host cuts a region wider than its window, for panning; where its drawing follows the window over the window alone (the JBrowse plugin's `extent: view`), it states the window as `data.region`. Measured over the cut, a family ramp spread over the margins as well, and across a 46 kb window of Myo5a (the BXD demo) the purple and orange lanes were each nearly one colour. Progress now runs from where the walk enters the region on a reference node to where it leaves it: a node across the region's edge counts for the part inside, at the end the walk enters it by, and where the reference spans several contigs only the region's own count. Sequence the walk has inside the region and the reference lacks, an insertion's loop, still counts along it, so past the loop the walk is further along than the reference. A walk cut to the region keeps its progress as before. The figure data's progress column stays the walk's own: the re-based value is the ramp's, not a position. ([acd18b6](https://github.com/GMOD/bandage-core/commit/acd18b64b18b812d9d55fa2e4691e1893602e15d))

  A walk layer keeps the rest of its colour channel as stated: the scale's domain, range, reverse, unknown and invalid, and the key's title, in a facet panel's layer too. walkLayerOf kept the field, scheme and value alone, so a host that rebuilds walks from layers (walkSpecOf), as the JBrowse plugin does, dropped a stated domainMin and domainMax without a word.

  Under lifted walks the reference strip staggers each walk's row as the strip staggers with none: touching blocks alternate between two tiers. A row per walk drew every block flat, so where segments meet nothing showed it. The strip grows 8 px a row past the first walk (referenceStripPx, referenceStripZonePx), since 12 px shared would leave two walks' tiers 3 px each.
- Line draws each lifted walk as a 2 px line over the nodes it visits, where lane, the default, draws it in place of them. The nodes and links keep the colours and widths they have with no walk lifted, so a ramp by reference position still shows under the lines, and what no lifted walk takes fades in its own colour rather than grey. The lines lie where the lanes would: side by side across a node the walks share, eased by the lane plan, and off with a walk where it leaves the reference into an insertion's loop. A node under lines is drawn at least as wide as those lanes, so its colour shows between and beside them. Threads of passes are lines either way; a counted thread's count then places its line and no longer sets its width. The key names the ramp and the node colours as it does unlifted, and each walk by a line of its width. ([f8e65ec](https://github.com/GMOD/bandage-core/commit/f8e65ecca30f3eb9f372b05ea92e63a2e9fc4c08))

  The reference strip under line keeps the band it draws with no walk lifted, staggered in its two tiers, and draws each lifted walk as a 3 px line 5 px apart under it, in the walk's colour where it visits a segment and broken where it does not: 22 px for two walks, 37 px for five. referenceStripPx and referenceStripZonePx take the lines as { lines }, and stripLines counts them.
- Under threads.mark: line each lifted walk's line is 3 px over a casing 1.5 px each side in the paper's colour, the clear colour where the renderer is given an opaque one and white otherwise, so a purple or orange line reads over any hue of the position ramp, its own included. The renderer paints every casing, the links' and the nodes', over the nodes and then every line, so where a line runs on from a link into a node no casing breaks it (RenderBatch.casedLines). A flat lane under a line is at least 9 px on a reference node, so the node's colour shows between the casings. ([167a268](https://github.com/GMOD/bandage-core/commit/167a268838b9b61ea95af08bfcf36805fe4160fd))

  A node off the reference that a lifted walk takes, as DBA/2J takes the 8.7 kb insertion's loop in Myo5a, is drawn at most 8 px wide in light grey (#c8c8c8), so the walk's line shows inside it; one no lifted walk takes is at most 4 px and fades to #e6e6e6, so other haplotypes' variants recede, and the key's chip for them is that grey. Reference nodes keep their stated width and colour. A graph with no reference node draws every node as before.

  walks[].label names a walk where a reader sees it: its key entry, the reference strip, a loop's names under labels.loops, and its copy of a gene, carried through walkLayerOf and walkSpecOf and onto the lifted walk. liftedLabelsOf and liftedLabelOf read them by the sequence a walk is of, and a label layout source states them as liftedLabels. A labelled walk's copy of a gene the reference names, its case aside, is named by the label alone, so the loop in Myo5a reads DBA/2J and not MYO5A · DBA_2J#1 beside Myo5a.

  The reference strip under line gives each walk's line an 11 px row, and drawReferenceStrip writes each walk's label, stripLabels' (its label, else its sample), at the left end of its line in the line's colour over a halo, leaving out one the strip has no room for: 34 px for two walks.
- Axis.ticks marks reference coordinates along the reference's own nodes, so a force or stress drawing that winds the reference about says where along it a stretch is, and colour is left to the walks. At each multiple of `axis.ticks.interval` a short grey tick (#555) stands across the reference at the point that bp lies, interpolated along the line of the node that holds it from the end the reference reads it from, and the coordinate is written past it at 10 px over a white halo, as JBrowse's ruler writes it: in full with commas under 1000 bp a px, `75.08M` from there, at the start of the 1-based base it names. The bp a px is the host's ruler where it gives one (`rulerBpPerPx`), else the region over the pane. Unstated, the interval is a ruler's: the least of 1, 2 or 5 times a power of ten that puts no more than 8 ticks over the region, `data.region` or the reference's drawn extent. Stating an interval shows the ticks unless `show` is false. ([f8c066a](https://github.com/GMOD/bandage-core/commit/f8c066a159c8366e0eacc24d1854c64c9a8618ca))

  layoutLabels places them first, so every other label keeps off them, and returns them as `referenceTicks`; figureSvg draws them and figureData writes them as labels of kind `tick` with the tick as the leader, so the canvas host, the figure and ggbandage share one placement. Each label takes the side of the reference whose box covers the least drawn ink, by eighths of its width, upward where both are clear, stands 12 px further out where both sides are crowded, and is dropped where neither side is free of the labels placed before it. Where ticks crowd, those at ten, five and two times the interval stand first.
- Regenerate the API reference after rebasing ticks onto line threads ([94b8c53](https://github.com/GMOD/bandage-core/commit/94b8c53e6af471248ee763be515adc6d289c8e1e))
- A labelled lifted walk's copy of a gene the reference names, its case aside, has no name on the drawing: the reference's name and the walk's own label on the reference strip already say what it is, and its hover still names it by the label. Such a copy is mostly walked over the reference's nodes, as DBA/2J's Myo5a is beside its one insertion, so it need not be held on its own nodes, and then namedGenePins named it as a copy no walk is lifted for, MYO5A · DBA/2J, the reference's Myo5a differing in case, which the label-alone rule for a held copy never reached; it now names neither that copy nor any other haplotype's in its place. ([f952890](https://github.com/GMOD/bandage-core/commit/f952890584f8c145d05101a7d535bb66ff42357b))

  genes.encoding.strokeWidth is the px width of each exon outline's line (2 by default) and genes.encoding.opacity the outlines' opacity (1), for ggbandage parity, each a `{ value }` channel; the box an outline draws stays clear of its node's ink, so its height follows the node and has no key of its own. genes.copies outlines every copy's exons under `all`, the default, or the reference's alone under `reference` (outlinedCopies), so an insertion's loop is not outlined in gold; a copy left unoutlined keeps its name and hover. figureSvg, figureData and exonOutlineTree take them, and exonOutlineStyle reads them for a host.

  The reference strip writes each lifted walk's label at 11 px over a box of the paper's colour 2 px past it all round, where a halo let a host's gridlines through the strip strike it through, and a walk's row is 15 px, the box's height: two walks' strip is 42 px.
- Under threads.mark: line each reference node is cut from the next by a gap of the paper's colour 1.5 px wide across the nodes' ink, so the grey under the walks' lines reads as nodes, which the reference strip steps at, where it ran on as one casing. buildGeometry gives the batch `joints` (nodeJoints): where a reference node abuts the next on its contig, both drawn with a body of their own and their ends within their ink of each other on screen, the middle of the gap between them, the unit normal across the reference there and the wider body's half-width. The renderer cuts each over the nodes and links and under the lines' casings and the lines, so the walks' lines run on unbroken. Lanes cut none. ([990d7b1](https://github.com/GMOD/bandage-core/commit/990d7b17febd0a73578c73bedb304b49af322eb0))
- Under threads.mark: line a skip of reference no lifted walk takes arches clear of the walks' lanes, as one they take does, where it lay under the nodes' ink as low as it rose: at Myo5a an 86 bp deletion seven haplotypes take, none of them lifted, showed only as a link's round ends past a node. It rises the lanes' clearance (clearancePx) over its chord in the link's light grey, on the side away from the insertions hung off its feet where they lie to one side, else the side archSide gives, and draws as an arch however short its span (EdgeCurves.clearOfLanes), which archless left as a plain link under 18 px. A skip of less reference than the spec's fold threshold stays as it was, as the fold leaves out an insertion under it: laneBandOf takes the spec and sets the lane band's `untakenSkipBp` under line alone, which the curves and the hit index are cached by. Under lanes such a skip keeps the course its layout gave it. ([2f54571](https://github.com/GMOD/bandage-core/commit/2f545714da658443fd98a697e6b3e0f11ee0c6bd))
- Under threads.mark: line, reference joints within 6 px of each other on screen are cut once, at the middle joint of the run (JOINT_MERGE_PX), so a stretch of short reference nodes no longer reads as a broken backbone. At Myo5a, several 1.5 px notches fell a few px apart beside the small sites and made the grey casing stutter under the walks' lines. Joints spread further apart at a closer zoom are each cut, as before. ([7edff55](https://github.com/GMOD/bandage-core/commit/7edff5579cdaba8767252b1812c1205265dccca7))
- Under threads.mark: line, the reference strip labels the reference's band at its left end, as it labels each lifted walk's line: 11 px in #555 over a box of the paper's colour, centred on the band and painted before the first line's label so that box overlaps the foot of the band's box. The text comes from labels.reference (stripReferenceLabel): its value, else the walk its field names, else the backbone's sample, as a walk's line falls back to its sample. Where the backbone's walk names no sample, the band is left unlabelled. drawReferenceStrip takes it as `referenceLabel`. At Myo5a the grey band over C57BL/6J and DBA/2J now reads GRCm39. The descriptions of labels.reference say so, and the spec reference is regenerated. ([2b49b62](https://github.com/GMOD/bandage-core/commit/2b49b62578f884529338446bcd911a0e4dec377f))
- Under threads.mark: line, the walks' lines run unbroken over the exon outlines, as if the outlines lay under the lines and their casings. At Myo5a about 25 gold boxes crossed both strain lines and read as ticks or notches on them. exonCuts takes the batch's cased lines, each lane stroke and the curve of each link a lifted walk takes, near an outlined stretch, with the width of their casing. exonOutlineTree's `cuts` strokes them black in the outlines' mask, so the boxes stay on the backbone and the lines lie over them; figureSvg cuts its own. genes.encoding.strokeWidth and opacity draw as before. Every box is also hollow now: a run of exons shorter than 3 px on screen is opened about its middle to a hollow box 3 px inside, where it was a solid tick, so a short exon reads as the same kind of mark as a long one. ([e8812b0](https://github.com/GMOD/bandage-core/commit/e8812b00c3d6ce9b35f73ecf8c2b07778f5d51a2))
- Under threads.mark: line, the lifted walks' lines on a reference node pack as one bundle down its middle, a casing's width apart (LINE_PITCH_PX, 6 px centre to centre), so their casings touch and the node's colour shows only as a rim either side of the bundle, never between two lines. At Myo5a, with the nodes coloured by position, the 9 px least lane left the ramp's colour as three slivers, over the purple line, between it and the orange and under the orange, and the backbone read as five lines; two readers took the slivers for more strains. Narrowing the node did not help, as the lanes kept their spacing and at 12 px spilled past its edge. A reference node is now drawn at least as wide as its lanes and 3 px of rim each side (LINE_BUNDLE_RIM_PX), 18 px for two walks, whatever its stated width; one stated wider keeps its width, with the bundle in the middle. The lines ease into and out of a loop as before, from nearer the middle. Under lanes nothing changes. exonCuts reaches half a px past each line's casing, so no hairline of an exon outline shows where two casings meet. ([5970203](https://github.com/GMOD/bandage-core/commit/59702036d32f90a17ef4d4055bfecb70ab69cac3))
- Under threads.mark: line, the cut where one reference node meets the next is 1 px wide (JOINT_GAP_PX), where it was 1.5 px, so the notches read as boundaries in the rim beside the walks' lines and not as breaks in the backbone. ([ca5fd7f](https://github.com/GMOD/bandage-core/commit/ca5fd7f0337f08d8344001c167362397a8e932cd))
- A coordinate tick stands out from the edge of the reference's ink, where it rose from the node's middle: under threads.mark line at Myo5a it crossed the C57BL/6J line at the top of the bundle, and read as a break in that strain's path. The tick still marks its bp at the point along the node, and its label stands as before. ([032a9b4](https://github.com/GMOD/bandage-core/commit/032a9b4711d48c0b324ea998f0fbd55fb6e991fd))
- The key's position ramp draws the nodes' own colours where nodes.encoding.color.scale states a range or scheme, sampled at the hue ramp's stops over the ramp's span, where it drew the hue ramp whatever was stated: at Myo5a it showed a rainbow over a backbone painted from #c4d98a to #5aa6d6. An unstated scale keeps the hue ramp. The key names the reference by labels.reference's value before the backbone's contig where one is stated (keyReferenceName), so at Myo5a it reads "position on GRCm39 chr9", where it read the backbone's sample, mm39. Under threads.mark line, on a graph with a reference, the grey a lift leaves to other haplotypes is keyed "other haplotypes' insertions" (OTHER_INSERTIONS_KEY), as it is only ever a pale stub off the reference there, and a skip "deletion from GRCm39 chr9" (lineDeletionKey), since the sequence a haplotype taking it carries is drawn apart as such a stub. Elsewhere a skip stays "skips part of", as drawing.md gives the reason for, and says when it reads otherwise. ([bdd0533](https://github.com/GMOD/bandage-core/commit/bdd0533af131090b58acb52bab961b4569d27fcf))
- Legend.placement takes `corner`: the key over the drawing in the first corner of KEY_CORNERS, bottom right, bottom left, top right, top left, an inset in from the edges and below the reference strip, where no ink of the drawing comes within an inset of it and it covers none of the host's controls (keyCornerBox, given an ink test such as inkUnderBox's). The fit is the one with no key. A label layout given keyBoxes keeps out of those boxes in place of the key's column, so the labels give way to the key and its controls only. A figure lays the key in the same corner over its drawing, else at its top right, and a faceted one at its top right. The descriptions say so, and the spec reference and schema are regenerated. ([779ba6e](https://github.com/GMOD/bandage-core/commit/779ba6ea483da5889887dca8bbfc6b978b95fb90))
- Format referenceTicks.test.ts after the rebase onto 33.2.1 ([ffd416f](https://github.com/GMOD/bandage-core/commit/ffd416fb7eed8ce14ad26391c02051522f84a960))

## [33.2.1](https://github.com/GMOD/bandage-core/compare/v33.2.0...v33.2.1) (2026-12-21)

### Other Changes

- An ordinary link along a stretch read backwards keeps its head where no rail is drawn over it: the stretches a link's head gave way to were recorded as liftTurns laid their rails, before the drawing left out links hidden, collapsed with a site, drawn as an allele's skip or drawn plain, so with every link turning a stretch left out the band showed neither the rail's heads nor its own. At chr12:86.85 Mb with the inversion's two links hidden, the link between the stretch's two nodes drew no head; it draws the one it draws with the turns out of the graph. With a rail drawn, nothing changes ([2a45587](https://github.com/GMOD/bandage-core/commit/2a455879c4156986eca279b55f5058424123c56a))
- The hit index is cached by the number its node widths paint, as the curves are, where it was cached by the widths object, made anew with each spec: a host that resolves a new spec painting the same widths rebuilt the index, 14 ms on a 12k-edge cut, on its next hover ([d827443](https://github.com/GMOD/bandage-core/commit/d82744376012f6569886ef2b755ce6c95dbf11c1))

## [33.2.0](https://github.com/GMOD/bandage-core/compare/v33.1.0...v33.2.0) (2026-12-21)

### Other Changes

- A site of a graph without walks that a route can read part of twice is drawn, never folded or collapsed under the key's size: a route entering it from the reference read forward and leaving onto it, around a cycle or reading a segment one way and later the other, can run longer than its own bp and span, as many times as it goes round, so "Variants < 440 kb hidden" cannot hold it. At chr15:23,291,221-23,428,296 on the hosted HPRC fold10000 tier, cut as the 10 Mb view cuts it, HG04199#1's 124,856 bp s370742 reads forward, back across 46 bp of reference (s361340) and through s370763, and forward again through s370741, which reads either way; the 85,470 bp fold dropped s370741's 12,580 bp inversion as a small skip, merged the rest into one 254,625 bp segment, and the collapse hid the 390,375 bp site that HG03453#1, HG03130#1 and HG03521#2 cross with about 640 kb of their own sequence, net +501 kb, in the walk file. rereadSites finds such sites, each with the reference lying wholly in its span; a cut's fold keeps one whole with every link among it and that reference, and the collapse and its skip alleles leave one drawn. The tiers' own fold, held to gfa-to-tabix's, and graphs with walks are unchanged ([7c615c7](https://github.com/GMOD/bandage-core/commit/7c615c7141706e8cc001d106204f160220115e96))
- A haplotype picked alone shades light to dark along its own contig whether its walk is one piece or several: the pieces a thread fold leaves apart take one scale, the contig's, from the first piece's start to the last piece's end, so the contig between two pieces moves the colour as far as it runs ([d07710d](https://github.com/GMOD/bandage-core/commit/d07710d28a08266bb29d7e218ba172f8be30ee0c))

  A fold leaves a walk's records apart across 1 kb or more of contig the graph
  lacks, each a thread lifted as a lane of its own, and since 32.3.1 (chr7) and
  33.0.1 (GSTT1) the lanes counted as walks lifted together, each one flat
  colour. HG03017#2 at chr7:13,506,579 drew two pieces in one solid blue, where
  32.2.0 had shaded it along its contig and the 62,760 bp its walk skips there
  showed as a step in the ramp. Now the lanes of one walk shade on progress
  over that walk's contig, each lane's own progress moved onto the scale its
  memberSpans place it on. A lane stands for the one walk a host picked on it,
  else for the one haplotype whose records it holds: at GSTT1 HG02583#1's first
  piece shares its thread with another haplotype. resolveGraphSpec takes the
  picks walkLift takes (threadPicks), and both read "alone" the same way
  (walkPieces.ts liftedAlone), so the pieces take one family, none split
  between them. A walk in one piece, two or more walks picked, the reference
  lifted beside a pick, and two contigs of one haplotype picked (two walks) are
  as before.

  The key gives the pieces one row, as a walk in one piece has: the haplotype,
  a bar of the shared scale, what they leave out together, and the contig's
  stretch under it ("CM088929.1:13,556,523-13,818,148 (262 kb)"), which the
  plugin shows as "HG03017#2 · 262 kb", where it gave a row per piece. "2
  pieces here" is in the row's hover on screen, since on the name's line it
  wrapped, and on a figure's line under the name. A fold now carries, by walk
  as memberSpans does, the bp the graph lacks past each walk's ends on a thread
  (memberMissing, from the departure there, cut or runs), and pieceGapLines
  words them for a node hover at a piece's end: "62,760 bp of HG03017#2's
  contig is not in the graph here".

  walkPieces.test.ts models chr7 (two forward records, 300 bp apart), GSTT1
  (forward, then 15,804 bp, then reversed) and GSTT1 with the first piece on a
  thread of 2 haplotypes: its colour and key tests fail on 33.0.1, where the
  pieces are field 'walk' and keyed once each, and it holds the fold of the cut
  and of the runs to the same missing bp at the pieces' ends. The toy tables
  move from threadFoldGaps.test.ts to threadFoldGaps.fixture.ts.
- On a cut of a coarse tier the key's hidden line says "Not every change is drawn at this zoom", wherever the view is, in place of "Variants under 440 kb hidden": gfa-to-tabix folded the tier when it built it and keeps no record of what it folded, so no size of what is hidden there holds. At chr15:23.29 Mb on the hosted HPRC fold10000 tier the line stood over haplotypes running 501 to 556 kb longer than GRCh38, and of 479 places genome-wide where the walk file's changes passed a 10 Mb view's stated bound, 476 were drawn nowhere on 13.12.2, most absent from the tier. Cuts with walks and whole graphs keep their counted line ([d432fa7](https://github.com/GMOD/bandage-core/commit/d432fa73a825bc8ee9ecee2d0301d4a4124ece11))

## [33.1.0](https://github.com/GMOD/bandage-core/compare/v33.0.1...v33.1.0) (2026-12-21)

### Other Changes

- Under a layout that holds the reference straight, an inversion draws as one flat lane 17 px over the stretch read backwards, with a head on it pointing against the reference, keyed "inversion": the shape a lit thread's step takes (ADR-009), in link ink. The link into the stretch and the link out of it share the lane, which ends where the stretch does though one of them also skips reference at its edge, as at 17q21.31, and a lane over another stretch sharing reference stands 5 px higher. It replaces the two round arches, one over the band and one under, a third of the span and up to 80 px high, keyed "turns to read GRCh38 chrX backwards": a round arch is how a skip draws, so the pair read as two deletions of one stretch or as a bubble round it, and at RHD nothing but a head told it from the deletion beside it. The links' own heads, which pointed into the band at the stretch's end, are dropped for the lane's. A drawing under threads.reversed: step is unchanged, and so is FMMM ([8e16bd6](https://github.com/GMOD/bandage-core/commit/8e16bd63418013817081720d3734910c95a4c810))
- An inversion's two links share its lane's flat top and each keeps its own feet, so where the link out also skips reference at the stretch's edge, as at 17q21.31, its leg leans from the lane's end over what it skips to the node it joins: given the other link's curve, it ended at the skipped node, and a lit thread following it stopped a node short. Links pair by the inversion event a fold names for them, and others with the link whose span is closest to their own (turnPartners), where the first that overlapped by half was taken: of two inversions at 100-200 and 120-220 bp whose links came in the order into, into, out, out, each lane had lain over 120-200, and a link out that skipped more reference than its stretch is long had found no partner. The lane's heads are drawn once by whichever of its links is drawn, where a hidden link into the stretch left the lane with none, fade only where every link drawn on it does, and are not drawn for a link drawn plain. A lane over another stretch sharing reference stands 12 px higher, where at 5 px a first-time reader could not count the two at chr21:40.03 Mb ([5e7c962](https://github.com/GMOD/bandage-core/commit/5e7c962759df4510cbe2a67ff88a4ffacb3e3080))
- An inversion's lane over a stretch that shares reference with another lane's is not named with its count, since the count could be read of either lane or of both: at GSTT1 (chr22:23,937,500-24,087,500 on the hosted HPRC graph) several inversions with breakpoints of their own overlap at DDTL, about 91 haplotypes carrying one, and "inversion, 1 of 461 hap.", true of one lane's links, stood over the cluster. A lane alone, as at 17q21.31 and FLNA-EMD, is named as before ([adc7fc6](https://github.com/GMOD/bandage-core/commit/adc7fc6b6814bb08660db5f19003f7ecfd70b018))
- A lit thread does not ride an inversion's lane: it reads the stretch along the band, or takes its step, and the lane is drawn behind it as its links' own mark, unless a step stands for it. Drawn along the lane and along the band, a thread showed its stretch twice, and three readers took it for a duplication. A step stands a level further out, on straight sides, where one is in the way above, and goes below the band only where no level over it is clear, as nested in a longer step. The lane has a step's shape, sides that lean 10 px and stand straight up over a short stretch, and is drawn from 12 px, where under 33 px an inversion drew nothing: GSTT1's 2.2 kb at 150 kb a window now shows. Every link over one stretch shares its lane (turnLanes): chr21:40.03 Mb, one inversion whose link out goes on to two nodes a bp apart, drew as two lanes. The key's "inversion" row shows wherever a lane or a step is drawn ([e2ea071](https://github.com/GMOD/bandage-core/commit/e2ea07140013a29a9847292c3598b86535f47217))
- Inversions that share reference nest as brackets do, lanes and steps alike: the shorter stretch's is the lower and the longer's stands 12 px over it on straight sides, so neither's sides cross the other and a step nested in a longer one no longer hangs under the band, where an insertion's loop does (chr12:86.85 Mb). A link that also skips more than 12 px of reference at its stretch's edge keeps the lane's side at the stretch's end and goes on to its node by a low arch, a skip's mark, where its leg leaned all the way and drew the lane as long as the stretch and the skip together, 60 px a side at DDTL. A lane's heads are read off its flat top. The key's heads beside "walk runs backwards along the node" point back along the line, as the heads they key do ([01f1cb4](https://github.com/GMOD/bandage-core/commit/01f1cb4013430a40644dfa025ac57a3fbf0d0acd))
- A lane has one side at each end of its stretch however many links share it, where each link's side ran from its own foot and two links a node's gap apart drew a line and a thin wedge beside it. A link goes on from the side's foot to its own along the band, or, where it also skips reference, by a skip's arch, and the key's "skips part of" row shows wherever such an arch is drawn: chr21:40.03 Mb and DDTL drew the arch with no row for it ([7d36340](https://github.com/GMOD/bandage-core/commit/7d3634096a6ae2d1c0fe6daca4e3bc8b32e23498))
- Threads through one inversion step together: each stands beside the last with 1.5 px of white between, as they lie side by side along the band, where each took a level of its own, 12 px apart. Levels nest inversions that share reference, the longer over the shorter, so two threads of one row at chr21:40.03 Mb, whose runs end within a bp of each other, read as two inversions or as the stretch twice to three reviewers ([1e76682](https://github.com/GMOD/bandage-core/commit/1e766822d700dc62bd430546591b5a926e3db723))
- Threads through one inversion keep in their step the order they lie in along the band, the lower on the screen the nearer the band, where the thicker stepped first and a thin thread under it on the band stood over it on the step (chr21:40.03 Mb). A step over a run its walk starts or ends in has no side there and stops at its top, as the walk does: at chr12:86.85 Mb a thread that reads the inversion's last 1.7 kb backwards and ends there came back down to the band, and read as a second inversion rejoining the reference ([d93d413](https://github.com/GMOD/bandage-core/commit/d93d413ffac5b06da632fae562d26ad7942cc999))
- An inversion draws as a rail: a level line along the band, 4 px clear of it and as long as the stretch read backwards, with a head each 120 px pointing against the reference, and the word "inversion" over it, with the count where a fold gives one. It touches the band nowhere. The lane it replaces came down to the band at both ends and closed a shape with it, which a graph reader takes for a cycle or a second route, as a skip's link is; an inversion is neither, but the band's own nodes read the other way. A link that also skips reference at the stretch's edge goes on by its arch, a stroke of its own. Rails that share reference nest 9 px apart, each named by the word alone. A hit test is told how wide the nodes are drawn (Drawn.widths, which drawnOf fills), so it tests the rail where it lies, and the curves are cached by those widths' values. The step a lit thread may take is unchanged ([1bfbc5d](https://github.com/GMOD/bandage-core/commit/1bfbc5d8cdcb6064c5c19383efa8f6d46049600f))
- A rail says who carries its inversion: "inversion, 190 of 346 hap.", the haplotypes that take a link into the stretch of those shown aside from the reference, where a fold counts them, and "inversion, 3 hap." where the walks give the first number alone. At chr21:40.03 Mb and chr12:86.85 Mb it reads 462 of 462: GRCh38 is the one that differs. Its heads are no smaller than 9 by 8 px and stand each 80 px, an ordinary link between two nodes of its stretch draws no head under it, where the two heads met point to point, and the arch a link goes on by is flatter, where a short one closed into a ring at RHD. The rail keeps the width its walks give it ([59d0936](https://github.com/GMOD/bandage-core/commit/59d09364fe83022b524085b2abc48dca118fd9f6))
- A short rail's name stands past its end, at the height one over it stands, where beside the rail it lay across the band and found no room: GSTT1's 15 px rail reads "inversion, 89 of 462 hap." to its right ([fd729d9](https://github.com/GMOD/bandage-core/commit/fd729d9cfcbda6c26d8e167e8d4028efe5703044))
- A rail gives its count only where the drawing writes numbers: under labels.lengths.show false it is named by the word alone, as jb2hubs' page draws it, whose every printed number its claims gate holds to the walk file. The count a fold's inversion event gave stood on that page whatever the setting ([03f6ffd](https://github.com/GMOD/bandage-core/commit/03f6ffd1b243d3cf5aba90b2256357f41ed5b658))
- FigureData gives a host bubbles.show's halos and paths.show's key: a halos table with a row per point of each node inside a bubble, haloTicks for the tick over a bubble under 50 bp, the ink and widths as meta.halo, each bubble's name among the labels in the halos' colour and the key's bubble entry; a pathKey table of each striped path, and a path column on the stripe rows of nodes and edges naming it as the key does ([0d59018](https://github.com/GMOD/bandage-core/commit/0d59018eac79378de60b15b3e6f3319fbd60c2cc))

  figureData passed layoutLabels and graphKey an empty list of halos, so ggbandage drew bubbles = list(show = TRUE) as the plain figure. A stripe's stroke carries its path's index, which the builder knew and dropped.

  figureScene now makes what figureSvg and figureData both need of these: the halos, the striped paths with their inks, the lanes' reach and fittedHeight, the px a pane is tall to hold the drawing at its fit and no more, which figureSvg sized its own pane by and ggbandage copied for row layouts alone.

## [33.0.1](https://github.com/GMOD/bandage-core/compare/v33.0.0...v33.0.1) (2026-12-21)

### Other Changes

- Before a release, the claims gate also runs jb2hubs' check-pangenome-changes on the packed core: HPRC's 333 windows, drawn by jb2hubs' main with the tarball in place of the published package, held to the walk file's departures and to scripts/pangenomeUndrawnChanges.json, with its 29 planted faults. The sweep reads rows, counts, hovers and headlines, not what a drawing leaves out or invents, so 32.1.0 to 33.0.0 shipped with HG02583#1 at gstt1 drawn as a thread reading 2,159 bp backwards along GRCh38, which jb2hubs' staging gate caught on its move to 33. On ada, 32.0.0's tarball passes, every window held and every fault caught, and 33.0.0's fails at gstt1 ([ffffaed](https://github.com/GMOD/bandage-core/commit/ffffaed9616994e3d99e7f91b9e2f8c96b9c1f7e))
- A thread fold no longer joins two walk records of a haplotype across the fold threshold (1 kb) or more of contig the graph lacks, on either strand ([f35f548](https://github.com/GMOD/bandage-core/commit/f35f54879371bf4253b40af22361559848327372))

  recordJoin returns only 'hop', across less than the fold threshold, or
  nothing. Records a larger gap parts stay apart, whichever way the walk turns
  across it: the graph holds no node for that sequence, so the one link the fold
  drew across it read as the two ends touching in the haplotype. At GSTT1,
  HG02583#1 holds 15,804 bp of its own between a record read forward ending at
  chr22:23,969,110 and one read reversed from 23,971,740; 13.12.0 drew one
  unbroken thread with a lifted turn across the gap. It is now "HG02583#1, 2
  pieces here", as core 32.0.0 drew it, and the 2,159 bp read backwards inside
  the second record is still drawn. 32.3.1 already left the same-strand case
  apart (HG03017#2's 62.8 kb at chr7:13,506,579).

  Removed with it, since nothing else produced or read them: the 'gap' join,
  departsAcross, ReferenceStep, ContigGap and gapNodeName; the length-only nodes
  threadFoldInput added and the runs fold's lengthOnlyBefore; foldedGraph's
  ownNotInGraph collection and respelledEdge; deletionEdges' check for it.
  notInGraphText, GraphEdge.ownNotInGraph and the hover's notInGraph stay for
  hosts, with no producer in core.

  Tests expect the records apart, including where the walk turns strand. A new
  test modelled on GSTT1 (two records, + then -, 15,804 bp apart, under a 1 kb
  fold) holds that they stay two pieces, cut and runs, with no length-only node
  and no link across the gap; it fails on ffffaed9. At 17q21.31 the inversion's
  turns and eye are now tested at a 200 kb fold, where the 167 and 176 kb gaps
  are under the threshold.

## [33.0.0](https://github.com/GMOD/bandage-core/compare/v32.3.1...v33.0.0) (2026-12-20)

### Breaking Changes

- `findHoveredEdge` and `findHoveredNode` take one `Drawn` object in place of
  their positional arguments, then the point: `findHoveredEdge(drawn, x, y)`
  and `findHoveredNode(drawn, x, y, ink)`. `drawnOf(options, batch)` reads a
  `Drawn` off the options `buildGeometry` drew from and the batch it gave, so a
  host that calls it passes nothing more on when a drawing takes a new rule,
  where `findHoveredEdge` had grown to thirteen arguments one release at a
  time. Its keys carry the names the arguments had, and none is optional. A
  host that tests other positions than it drew gives those as the options'
  `nodePositions`. With `drawnOf`, links a spec's `links: { show: false }`
  hides are not found, as they are not drawn

### Other Changes

- FindHoveredEdge and findHoveredNode take one Drawn object and the point, and drawnOf(options, batch) reads a Drawn off the options buildGeometry drew from and the batch it gave, so a host that calls it passes nothing more on when a drawing takes a new rule ([8debbe3](https://github.com/GMOD/bandage-core/commit/8debbe330ba7369976d731888e5c83f07cca80df))

  findHoveredEdge had grown to thirteen positional arguments, the last a major release of its own (32.0.0), and each host threaded every one by hand from its own getters. Drawn's keys carry the names the arguments had and none is optional, which typecheck/hitTest.ts holds in place of the argument counts it held. drawnOf takes drawPaths from the spec's paths.show, straight from straightLayout(spec, graph), collapsed from the batch, and the hidden links as buildGeometry does, so links a spec's links.show false hides are not found. CHANGELOG.md carries the unreleased breaking note.

## [32.3.1](https://github.com/GMOD/bandage-core/compare/v32.3.0...v32.3.1) (2026-12-20)

### Other Changes

- Names beside the drawing side by side in a row, a gene's, a loop's or a node's, stand two characters (2 × LABEL_CHAR_PX, 12.4 px) apart chip to chip, where they stood only their chips' pads apart, which the bold italic capitals of a gene's name fill: HPRC's chr7 at 10 Mb printed "ACTB RNF216" 5 px apart and a first-time reader took it for one name, and chr15 at 10 Mb printed GOLGA6L2 touching PWRN4. A name with no such spot moves within its stack as a crowded name does; other labels keep their spots ([7189430](https://github.com/GMOD/bandage-core/commit/71894302a01c33effbf57d2ff91b945b9ae7ad14))
- A thread fold joins two walk records across a gap the graph leaves out only where the departure turns strand, as across an inversion: a departure the same way that rejoins where it left now leaves the records apart, as on 32.0.0, since with no node for the gap its one link lay along the reference. At chr7:13,506,579 on the hosted HPRC demo, HG03017#2 holds 62,760 bp of contig 13,662,089-13,724,849 that the graph leaves out between two records leaving and rejoining GRCh38 there; lifted, it drew as one thread unbroken along GRCh38, "HG03017#2 · 262 kb", where 32.0.0 drew "HG03017#2, 2 pieces here" with the break at the spot, and the link's hover said "all of the haplotypes drawn". The walk file holds about 2,600 such joins at about 1,200 places, most near centromeres. The 17q21.31 join across the inversion, which turns, is kept ([d4ee951](https://github.com/GMOD/bandage-core/commit/d4ee95127fd9e3facac80c477807eef8114e12b0))

## [32.3.0](https://github.com/GMOD/bandage-core/compare/v32.2.0...v32.3.0) (2026-12-20)

### Other Changes

- A graph folded to threads carries the fold's events as `threadEvents`, so a host that draws a spec's `transform` finds them on the graph transformedGraph gives, as BandageJS does, where foldedCut's own `threadEvents` went unread; a merge of chains moves each event to the node that holds its nodes and its breakpoints, as it moves the links between them ([c7f062c](https://github.com/GMOD/bandage-core/commit/c7f062c4984b66569419b3ccf0039ad766f3d53b))

## [32.2.0](https://github.com/GMOD/bandage-core/compare/v32.1.0...v32.2.0) (2026-12-20)

### Other Changes

- NodeEventLines and linkEventLines give a hover the labels of a fold's events in the words the tube maps print: on a node, those it is drawn for; on a link, a deletion's whose threads take it from one breakpoint to the other, whichever way it is written; and an event the graph draws no node or link for on the nodes at its breakpoints, `breakpoint of deletion 86 kb, continues past the window, 2 haplotypes` ([5142997](https://github.com/GMOD/bandage-core/commit/5142997d97a403c702d06096bc6e02eb7b7b57f6))

  At chr14:34,543,000-34,562,000 three haplotypes read 408, then 376 back to 108, then 183, and the fold keeps a deletion either side of the stretch they turn, whose threads take no link between its breakpoints; at HLA-II and the SV window a deletion runs on past the window. Over the hosted HLA-II, SV, chr16 segdup cuts and graph-fold's NEGR1, chr16, chr14, C4 and AMY1 windows at 50, 1000 and 5000 bp, every event but a walk's end is in some hover. A walk's end has no breakpoint in the graph and is in none; the walk rows show where a walk stops. docs/drawing.md says where the plugin prints them

## [32.1.0](https://github.com/GMOD/bandage-core/compare/v32.0.0...v32.1.0) (2026-12-20)

### Documentation

- Docs/drawing.md is rewrapped as oxfmt writes it, so format:check passes ([25b8fe9](https://github.com/GMOD/bandage-core/commit/25b8fe96edca15092990db886c36f152d764f094))

### Other Changes

- Each fold event carries the label the tube maps print, graph-fold 4.5.0's branchLabels, `deletion 24 kb, 2 of 7 haplotypes` where fewer haplotypes than the fold took have a walk across the site, and that count as `crossing` ([ecc9429](https://github.com/GMOD/bandage-core/commit/ecc942993b4a70e57c5c497c7c878eabfbbeac60))

  threadEvents takes crossingHaplotypes once per fold and hands it to branchLabels, so the Bandage apps and haplotubemap and ggtubemap say an event in the same words. Its tracks are one per walk of the fold on both paths: under foldThreads the records foldGraph took, under foldThreadRuns the reference's track and then the tracks foldRuns took, which threadRunsInput now builds once for both the fold's input and the walks it returns. Tests fold each path directly and assert a walk per track, and at HLA class II 236 bp a 24 kb deletion reads `2 of 7 haplotypes` from runs as from the cut; a walk reading a alone in the toy graph takes the deletion and the inversion to `of 5`. @jbrowse/graph-fold moves to ^4.5.0, its 4.3.0 to 4.5.0 let past the release-age gate, and every fixture folds as before.
- The key says how many haplotypes a cut was chosen for, of the file's own list where the host passes its length: "8 chosen haplotypes of 463 in the file" under the walks, or "8 chosen haplotypes" alone, and nothing where every haplotype was read. At chr17:44-47 Mb on the HPRC demo the track's 8 default haplotypes drew "1 to 9 haplotypes" with nothing saying they were all that was read ([e1258ba](https://github.com/GMOD/bandage-core/commit/e1258ba8abe84fd472d54427c3a5c688c56f3030))
- The key's chosen-haplotypes line names the reference where its walk is drawn among the chosen and not asked for itself, "GRCh38 and 8 chosen haplotypes of 463 in the file", so the line above "1 to 9 haplotypes" accounts for the ninth ([309c81e](https://github.com/GMOD/bandage-core/commit/309c81e45d0765902c75aae901a51aa4e3651586))
- A thread fold joins two walk records of a contig across a gap the graph leaves out, as Minigraph-Cactus's clip does, where both records' ends state the one departure across exactly that gap: from one record's last step on the reference to the next's first, place and strand, its missing bp the gap to the base, the gap at least the fold's threshold and nothing off the reference at the facing ends. graph-fold folds the gap as a length-only node, so it claims no deletion beside it; the drawing holds no node for it but one link across it, spelled as the walk steps it, which is no deletion and whose hover says "HG01123#1: 167 kb of its sequence here is not in the graph". Where the departure turns strand the link is a turn, lifted and keyed as any other. At chr17:44-47 Mb on the HPRC demo HG01123#1, three records across the 17q21.31 inversion, drew as three straight forward threads; it is now one thread that turns at 45.45 Mb into the run read backwards from 46.44 Mb and back at 45.58 Mb, with the inversion at 45,578,419-46,444,470, as the same walk draws at a 200 kb fold. HG00099#1 and HG00133#1 cross about 233 kb at 46.29-46.71 Mb and HG01123#1 81,712 bp at chr8:7.55-8.09 Mb on plain links. The cut and the runs fold share the join (recordJoin) and draw the same threads. Needs the graph-fold release whose reportUnwalked claims no deletion beside a length-only junction and whose foldRuns takes lengthOnlyBefore ([6c16df9](https://github.com/GMOD/bandage-core/commit/6c16df9cc0d4cff773ba84c72ddb7a9bf45ca169))
- A lifted turn bows out by its chord, a third of it up to 80 px and never lower than the 12 to 17 px it rose before (turnRise), so an inversion's pair under a straight layout draws as an eye round the stretch that reads at a glance, as the ruler overview's skips bow: at chr17:44-47 Mb HG01123#1's two turns across the 17q21.31 inversion hugged the band at 17 px. Core's figures and snapshots are unchanged; of the plugin's 28 figures force_kiv2_bubbles changes ([6ef4b6d](https://github.com/GMOD/bandage-core/commit/6ef4b6d93318f3cf0910386a9a53a9ddf5a3a283))
- An inversion a thread fold reports, whose links into and out of its stretch both draw as lifted turns, is named on the eye's arch over the band, "inversion, 1 of 8 hap.": the haplotypes shown that carry it of those shown, the reference's aside, carried on the links as `inversion`. A turn the fold reports no inversion for is not named. The key's turn swatch is the eye the picture draws, an arch over the band and one under with the band through it, where it was a small ellipse ([e003a69](https://github.com/GMOD/bandage-core/commit/e003a696a1ccded45b72e86d1883fd4d3c7bea7a))
- A link is an inversion's turn only where it meets the stretch's own edge, the far end of its last node or the near end of its first, and the count on the eye is of the haplotypes that walk the link drawn; a turn landing inside another inversion's stretch, as an overlapping inversion's does, took that inversion's name and count ([8f2e92b](https://github.com/GMOD/bandage-core/commit/8f2e92b532cf2c0306570ebaa92a4bb9188d68f3))
- A test holds two overlapping inversions to their own turns: h1 reading b to d backwards and h2 c to e each get one turn in and one out, counted for the one haplotype walking them; it fails on the tagging before b8c0448a ([a7fe1fe](https://github.com/GMOD/bandage-core/commit/a7fe1fe1ac97fc4268001d7f72e9a3f5da924472))
- FoldedCut takes `cut` from its caller, true by default as before: a caller whose cut holds every bubble under its window whole, as an anchored tier's does, passes false, and an allele with a link-less end folds by its length instead of being kept however short. Refolding the hosted HPRC fold10000 tier over chr1 at 1.35 Mb kept 463 such alleles ([e2bd7f4](https://github.com/GMOD/bandage-core/commit/e2bd7f401daf22d423f141bf782edc2f3f717af9))
- A key colouring nodes by rank leaves out its colour row where every node drawn is the reference's, whose ramp ran "1 to 0"; the coarse tier's fixes now draw whole chromosomes that way ([9e0ed05](https://github.com/GMOD/bandage-core/commit/9e0ed0593db822a1a36929bc3ca12e301f236723))
- A key colouring nodes by a domain that runs backwards keeps its colour row, a ramp read the other way: only rank's own default, 1 to 0 where every node drawn is the reference's, leaves it out. `{ field: 'length', scale: { domainMin: 8, domainMax: 0 } }` lost its row while its nodes were coloured ([7d45492](https://github.com/GMOD/bandage-core/commit/7d45492328da0de26c0da90d59908bb943fbe3f3))
- A cut whose GFA header carries `wb:i:1`, as @gmod/gfa-tabix's anchored cut does, loads with `Graph.wholeBubbles`, and foldedCut folds an allele there with a link-less end by its length, while a small skip that is a kept allele's only way to the reference stays. foldedCut's unreleased `cut` option is removed: the cut now says itself whether its bubbles are whole. Under `cut: false` the hosted HPRC fold10000 tier at chr1:1-30 Mb, folded under 156,757 bp, left seven alleles beside s679044 apart from the reference, where it now folds to one piece ([bdaa12c](https://github.com/GMOD/bandage-core/commit/bdaa12c38f43853ae51a0e58f60830b1137ce5eb))
- FoldVariants joins to the reference a kept piece the ways back from its alleles' ends left apart: a way back stops at what is kept, which can be the allele it started from, so a piece holding no reference also keeps the way back from the segment beside it nearest the backbone (strandedExits), for every fold. At chr4:45,465,309-50,465,309 on the hosted HPRC fold10000 tier, folded under 27,027 bp, both ends of HG03453's 32,562 bp allele s202316 led only into HG01975's 161 bp run s195842-s195844, whose way back ran through the allele, and the two drew apart from the reference; s208850, linked into the allele's last segment, now joins them to it. Of the review's 2,260 windows of that tier this changes chr4:45,465,309-50,465,309 and chr4:48,563,156-51,863,156, each from two pieces to one, and no other. The parity golden "ends that loop back into the allele" holds gfa-to-tabix's fold to the same, and docs/cli.md says what bandage-fold keeps ([637cba4](https://github.com/GMOD/bandage-core/commit/637cba43c449c200d5c4ed35813d677e17350db2))
- ClipToWindow leaves out a reference segment lying wholly outside the window that no link from another segment reaches: a cut holds such a segment for an allele landing on it, and once the fold folds the allele away it drew beside the window, apart from its reference. At chr19:51,466,188-54,766,188 on the hosted HPRC fold10000 tier, folded under 17,838 bp, alleles of 5 and 9 bp leaving s555562 landed on s555594, 17 bp at 54,771,570; folded as a 14,743 bp deletion, they left s555594 as a second piece. Of the review's 2,260 windows of that tier, the nine still drawn in pieces after the fold's stranded exits each drew such segments, at chr10, chr11, chr14, chr15, chr16, chr19, chr20, chr7 and chrX; each now draws one piece, no other window changes, and none is left in pieces. A segment wholly outside that a kept link reaches is still drawn `reachBp` long ([4245359](https://github.com/GMOD/bandage-core/commit/4245359dfbacfd26d21b2ec374b487b6b6be178b))
- An allele holding a segment of a moved component, tagged `mv:i:1` (`GraphNode.moved`), is kept by its link-less end however short where the cut says its bubbles are whole, as in any cut: gfa-to-tabix moved that component to its own coordinates, and the cut holds none of the links joining the stub to the rest of it, so its bubbles are not whole. On the demo's fine tier at chr1:2.7-3.0 Mb, cut as the plugin cuts it at 216 bp/px (chr1:2,409,729-3,521,912) and folded under 2,671 bp, the branch drew 104 off-reference nodes, 11 of the cut's 243 moved stubs, where 32.0.0 with @gmod/gfa-tabix 14.3.0 drew 335 and 242; it draws 335 and 242 again. All 242 link-less sides of those stubs have links in the whole tier. None of the review's 2,260 windows of the fold10000 tier changes ([97a4d49](https://github.com/GMOD/bandage-core/commit/97a4d49e862d8842b1bf49c520207f67e80f3d31))
- A graph without walks counts the sites foldVariants folded in the cut's region in the key's "N variants under X hidden", with those the drawing collapses: foldedCut sets `Graph.variantFold` to the fold's threshold and that count, and X is the larger of the threshold and the collapse's bp. A site is what the render-time collapse counts as one (levelOfDetail.ts unitsOf): a set of off-reference segments that links among them join, counted where the fold folded every one of them, or a link between two reference segments skipping reference, counted where the fold dropped it; it counts where every reference position its links land on lies in the region. A set the fold kept part of is no site of the fold's, since the drawing holds that part and its collapse counts it at most once, and what the fold counts is not drawn, so no site is counted twice. At chr1:1-30 Mb on the hosted HPRC fold10000 tier, cut as the track cuts it (chr1:0-50,331,648) and folded under 241,747 bp, the drawing kept the reference alone and the key had no such line; it now reads "103 variants under 250 kb hidden", the 79 sets and 24 skips a recount from the cut's text and the drawn nodes finds ([1112154](https://github.com/GMOD/bandage-core/commit/11121545b5042a9659e3026c34b8e4398c0938aa))
- A key colouring nodes by rank keys its colour row only where a node off the reference is drawn on screen, whatever the graph holds: where the drawing collapses every one as too small to draw, each node drawn takes the reference's own colour and the row named none. At chr13:107.9-112.9 Mb on the hosted HPRC fold10000 tier the row stayed while every off-reference node was collapsed. The rule no longer turns on rank's domain running from 1 to 0, which covered only a graph holding the reference alone ([ed31664](https://github.com/GMOD/bandage-core/commit/ed3166473ae960889ea1351e80a638cc76f652cc))
- A folded node's hover and depth count each haplotype that reads 1 bp of it or more, also one that reads it only in a run the fold drops and has no stop there, as HG02583#1 at chr22:23.97 Mb, where a node said "463 haplotypes" and 464 walk it; one that steps a reference node only past its own end, or at a zero-length piece inside it, is no longer counted ([8f87fe5](https://github.com/GMOD/bandage-core/commit/8f87fe55432f0c19574c63c6df3b3968c73bd2c5))

  foldedGraph counts a node's walkers by graph-fold's rule: on a reference node
  or its inverted copy, a walk is on its step where `length - skippedBp -
  clippedBp + passedBp` is above 0, or where the node has length 0, and each
  walk that lists a node in `passedNodes` is among its walkers, against the
  reference where it reads more of it reverse complemented. On a node of a
  walk's own sequence the rule stays `skippedBp - passedBp` under its length,
  since there `clippedBp` is sequence the walk has. The runs route
  (foldThreadRuns) counts through the same foldedGraph. Here a zero-length
  reference node counts the walks whose threads step it; the next commit counts
  the walks whose records step it instead.

  A walk known only from `passedNodes` draws no stop on the node, so its
  haplotype is in the hover's count and names, as "runs through this opposite
  to" the reference where it reads the node backwards, with no thread drawn
  through the node for it.

  This commit reads `passedNodes` entries as `{ node, passedBp, reversedBp }`,
  the shape of an earlier graph-fold walker-credit-2 (163f0f5), so it
  typechecks against neither 4.3.0 nor 4.4.0; the next commit takes up 4.4.0's
  `{ node, reversed }`. Four new tests, each red on 9108c3e0 with 4.3.0:
  h1 reading c only in a dropped backwards run is among b~c's 3 haplotypes,
  where it said 2; a zero-length node counts h1, whose step there carries
  folded inserted bp, where it said only the reference; a haplotype stepping
  only the zero-length z of z~c is left out, where it was counted; and, on
  toyTables, h1's records `a` and `-c d` joined across a reversed departure
  from 1,000 to 2,100 leave h1 among b~c's walkers under 200 bp. The same toy
  under 50 bp, where the backwards run is kept, passes on 9108c3e0 too. The
  figures render byte for byte as before.
- A zero-length reference node's hover, depth and links count the haplotypes whose records step it, in a run the fold kept or dropped, and not one whose thread the fold draws across it, as h1 deleting 80 bp around z under 200 bp, where z said "3 haplotypes" and its links carried 2; a haplotype graph-fold lists in `passedNodes` runs through a node opposite to the reference exactly where graph-fold says it reads it reversed ([c60914f](https://github.com/GMOD/bandage-core/commit/c60914f37f4f885d26a1fa001653a810a2ccdf01))

  foldedGraph took a zero-length reference node's walkers from the threads that
  step it. A thread steps one where its walk's records jump over it, or where the
  fold draws a short deletion or replacement across it, and steps none where the
  records step it only in a run the fold drops. graph-fold's walker-credit-2 now
  lists each zero-length node a walk's records step in `passedNodes`, whatever
  its track steps, and says which way the walk reads it. So a thread's step on a
  zero-length reference node counts the reference alone on the node, the walks
  that list it count there from `passedNodes`, and a link into or out of the node
  counts only the reference and the walks that list it. `off.links`, the test
  that a walk walks none of a node and so takes no link there, is not applied at
  length 0, where it held for every step graph-fold lists in `steps`: h1 of `a z
  x b`, whose step on z carries x's 50 folded bp, now takes the links into and
  out of z.

  A haplotype known only from `passedNodes` runs through the node opposite to
  the reference where the entry's `reversed` says so. The rule it replaces,
  `reversedBp > passedBp - reversedBp` on graph-fold's earlier fields, counted bp
  read both ways as read backwards, and a zero-length entry carried no direction
  at all.

  One test is extended and three are new, each red on 7cc2ae60 with graph-fold
  163f0f5: z of `a z x b` carries 2 haplotypes on the links into and out of it,
  where it carried 1; z across h1's deletion says "2 haplotypes" with depth 2, as
  its links, where it said 3; z stepped by h1 only reversed, in a run the fold
  drops, lists h1#1 as running through it opposite to ref, where it left h1 out;
  and a~b, read only in dropped runs, forward by h1 and as much each way by h2,
  lists both as running through it as ref does, where h2 ran opposite. The
  prototype that listed zero-length nodes with 0 bp passes the first two and
  fails the last two. Making every haplotype known only from `passedNodes` run
  opposite to the reference now fails four tests, where it passed all 3,424.

  `passedNodes`' new shape comes with graph-fold's walker-credit-2 branch, to be
  released as 4.4.0; until package.json takes that up this commit does not
  typecheck against 4.3.0. Against walker-credit-2 packed, lint, format check and
  typecheck are clean and the 3,427 tests pass.
- The key's "N variants under X hidden" counts the sites a fold hid before the drawing only where the reference they lie on is drawn in view, as it counts the sites the drawing collapses: at chr1:1-30 Mb on the hosted HPRC fold10000 tier, cut over chr1:0-50,331,648 and folded under 241,747 bp, it said 103, every site in the cut, and says 89, then 14 panned to 30-50 Mb and 57 zoomed to 10-30 Mb; at chr22:23.9-24.05 Mb on the HPRC walk file, folded to threads under 1,081 bp, it said 3,426 whatever the view, and says 1,753 over the first half ([ece50fb](https://github.com/GMOD/bandage-core/commit/ece50fb36e8a9007deb43ff5096b978db797df97))

  `Graph.hiddenSites` holds each site a fold hid over the whole cut, as `{ refName, start, end, common }` on the reference: for a graph without walks the sites foldedCut's foldVariants hid, now with their sequence and with no filter to the region, and for a thread fold each of graph-fold's mergedSites from `leaves` to `rejoins` (foldedSitesOf), `common` where most haplotypes carry it. `Graph.variantFold` keeps only `belowBp`, and `threadFold.foldedSites` is gone.

  levelOfDetail.ts placedHiddenSites places each site on the drawn reference nodes it overlaps, along each node's own line, which a stranded layout draws against the reference where the node reads against it, as the ramp's pieces are cut; a site where no reference is drawn is left out. buildGeometry sets `RenderBatch.hiddenSites` whether or not small sites fold, and drawnMarks counts a site by its index where any of its lines meets the view, so one straddling the view's edge counts and facet panels count each once. X is the fold's threshold only where a site it hid is in view.

  At chr1:1-30 Mb a recount from the cut's text and the drawn nodes and links finds 69 sets of off-reference segments and 20 skips meeting the view, all wholly inside it. At chr22 all 3,426 of mergedSites are placed, and the 1,753 meeting the first half by leaves and rejoins, 73 of them in most haplotypes, are the ones the key counts.
- On a cut of a coarse tier the key's hidden line states no number, "Variants under 250 kb hidden", where graphKey is given the new `coarseTier`: gfa-to-tabix folded the tier under a threshold of its own when it built it and keeps no record of what it folded, so at chr1:1-30 Mb on the hosted HPRC fold10000 tier "89 variants under 250 kb hidden" read as every variant hidden there, and no count can be whole. Other callers keep the count ([4702d22](https://github.com/GMOD/bandage-core/commit/4702d2296e35663a80a0972486c1ca0251f6bed1))

  foldedSitesText writes the line with no number where it is given none, and with no share in most haplotypes, which a coarse tier, having no walks, has none of. The line shows where it did, wherever a site the cut's fold hid or the drawing collapses is in view. Core cannot tell a coarse tier's cut from its text, so the host says it.
- The two links of one inversion a fold of a graph without walks hid count as one site in the key's hidden line, where they counted as two: at chr1:1-30 Mb on the hosted HPRC fold10000 tier, cut over chr1:0-50,331,648 and folded under 241,747 bp, the line said 89 and says 87, a recount counting each of the inversions of 13,104,252-13,122,521 and 25,329,028-25,362,422 once, and the cut hides 101 sites, not 103 ([f629065](https://github.com/GMOD/bandage-core/commit/f6290652920bbcb14796a27a1c3f4f6be600ca75))

  foldVariants' hidden sites keep one of the dropped links between reference segments that turn strand between the same two places, as `L a + c -` and `L b - d +` do around an inverted stretch; a deletion of the same stretch is a site of its own. What the drawing collapses is unchanged: a link that turns strand skips no reference (deletionEdges), so the collapse never counts it and draws it.
- A thread fold joins two walk records across a gap the graph leaves out only where the departure turns strand, as across an inversion, or rejoins the reference within the fold's threshold of where it left: a departure the same way across more reference leaves the records apart, as on 32.0.0, since the drawing holds no node for the gap and the one link across it read as a deletion of that reference. In the hosted demo at chr10:133.27-133.45 Mb HG03139#2's link ran inside the band from 133,303,117 to 133,419,105, keyed only by "skips part of GRCh38 chr10", where the haplotype swaps those 116 kb for 116 kb the graph leaves out; so did HG01123#1's 82 kb at chr8:7.55-8.09 Mb and HG00099#1's and HG00133#1's 233 kb at chr17:46.29-46.71 Mb, each with a hover that is off by default. The 17q21.31 join across the inversion, which turns, and a gap where the walk rejoins where it left, as HG03017#2's 62.8 kb at chr7:13.5 Mb, are joined as before. Cut and runs share recordJoin, so both change ([6da1885](https://github.com/GMOD/bandage-core/commit/6da1885cfb5e705fddad3abddbb5caf203c154ae))
- A gene's label is its name alone: "(partly in view)" and "(intron in view)" go, since how much of a gene the cut holds is a fact of the drawing, not of the gene, and readers took it for one; the hover still says how much is drawn ("35 of 132.8 kb"). On the E. coli pggb graph at lacZ a Sakai gene on Sakai's own loop read "ECs_0399 (partly in view)"; it reads "ECs_0399". The KIV-2 genes figure is redrawn ([288dcb8](https://github.com/GMOD/bandage-core/commit/288dcb84dd41af36c42fd2a0d7087bbac919b48e))
- FoldParity runs against gfa-to-tabix 6.3.1, which ports foldVariants' joining of a kept piece to the reference ([62df5f3](https://github.com/GMOD/bandage-core/commit/62df5f3f98e51275f9b1414ee2557c1e5ac8b58d))
- @gmod/gfa-tabix ^14.4.0, whose anchored cut drops alleles hanging outside the window and keeps moved stubs; 14.4.0 joins minimumReleaseAgeExclude since it is under a day old ([b51952c](https://github.com/GMOD/bandage-core/commit/b51952caf0d66140f16ce7a0b74eddc0bcb2b767))

## [32.0.0](https://github.com/GMOD/bandage-core/compare/v31.10.0...v32.0.0) (2026-12-18)

### Breaking Changes

- `findHoveredEdge` takes a thirteenth argument, after `collapsed`: whether the
  layout holds the reference straight, `straightLayout(spec, graph)`, now
  exported, so a hover finds a link that turns strand where it is drawn lifted
- `GraphKeySwatch` has a `{ kind: 'turn'; ink }`, the pair of arches keyed
  `turns to read <reference> backwards`, and `GraphKeySectionId` a `'turns'`
  section in the Marks group that holds it, shown only where a turn is drawn
  lifted; a host that switches over swatch kinds or section ids handles both

### Other Changes

- Under a layout that holds the reference straight, a link that turns strand lies along the stretch it turns over no longer: where the stretch lies along its chord it is lifted into a low arch in link ink, a third of its span high, 12 to 17 px, the link into the stretch over the band and the link out under, so an inversion draws as a loop round its stretch, keyed "turns to read GRCh38 chrX backwards" only where one is drawn. At FLNA-EMD under stress its two links ran 476 px along the band, 0 px off it, and drew nothing a reader could see; FMMM, which bends the stretch away, draws as before ([665ef8f](https://github.com/GMOD/bandage-core/commit/665ef8f662004af31ac78bdf36ac31a1018b271c))
- Under stress a skip's route, or a padded allele with its feet, that lies on the band is bent into an arch over the reference, a quarter of the chord between the reference nodes it leaves and rejoins high and at most 150 px at the fit, so a long skip on an unfolded cut no longer draws as a line along the band ([3d6f59c](https://github.com/GMOD/bandage-core/commit/3d6f59ce2e72276c800d5c670fbd5d879454fc45))

  The stress engine lays a skip from 18% of the reference as long as what it skips and a short allele padded to as long, so with the reference held straight the route has no room to bow, and the engine caps its seed's rise at 150 layout units, which an unfolded cut makes about a px. At RHD unfolded the 70.3 kb skip's route ran 857 px along the band 1.7 px off it, AMY1's 94.2 kb skip 749 px at 2.2 px, and at GSTT1 a 6 bp allele in place of 37 kb lay on the band with its feet, under a key row showing an arch. archFlatRoutes runs after the engine under stress only: an arm within 12 px of its chord at the fit is lifted by its rise times 4t(1-t), and an arm off the band keeps its course, so FMMM and every folded window drawn before are unchanged. The fit frames the arch, as it frames a route. A synthetic cut of 200 SNP-broken nodes shows the cap: its 40% skip rose 6 px on main and rises a quarter of its span now.
- Under stress only a route lying flat is arched: one off the chord between its anchors' facing ends by more than a fifth of the arch it would get, as the engine bows every short skip, keeps the course 31.10.0 drew, as does one whose arch would rise under 4 px, and the chord no longer hangs on how the anchors are sampled ([9d0b7e8](https://github.com/GMOD/bandage-core/commit/9d0b7e847731b83b91804de09166c00661fe2687))

  The 12 px test arched nearly every short skip, since the engine stands a short route about 10 px off the band: a 1 bp deletion between 1000 bp flanks rose from 10.6 to 36.9 px, and skips the engine bowed under the band were pulled back up to 17-38 px. Now a route arches only where it strays under a fifth of its rise: of the stress windows drawn for the owner, RHD's 70.3 kb skip (1.7 px off in 857), GSTT1's 37 kb padded allele (0.5 in 326) and its 23.6 px neighbour, and FLNA unfolded's 34.6 px skip (1.5 off). The chord runs from the right end of the anchor further left to the left end of the one further right, and a point past either end stays put. Tests pin the 1 bp and 300 bp deletions to the share of their chord the engine bows them (0.3246, 0.2819), hold a flat route as laid under a layout said to be FMMM, and fail when the 12 px test or the old chord is put back.
- Only a layout that holds the reference straight (straightLayout: stress, the anchored and ordered modes) lifts a link that turns strand, so FMMM draws every inversion as 31.10.0 did at any zoom with no key row, and a hit test is told straightLayout as a thirteenth argument after collapsed ([faa9517](https://github.com/GMOD/bandage-core/commit/faa9517a6fd866a9d4a3d424dff0dae39f0ba4c6))

  liftTurns tested geometry alone, so under FMMM a turning link lying along its stretch once zoomed was lifted and keyed: four synthetic inversions laid by FMMM lifted at 1 to 16 times the fit, and none does now. baseEdgeCurves and EdgeSpatialIndex take the flag last, and findHoveredEdge requires it, so hover tests the curve drawn; straightLayout is exported for that. turnArcs.test.ts asserts each FLNA link's side, the link into the stretch over the band and the one out under, which fails when the two are swapped, and the FMMM inversions fail when the guard is removed.
- Under stress a route arches only where it lies on the band, no more than 8 px off its chord at the fit, and an allele arches only where every link from it stays within it or reaches the reference either side, so at chr15:23.21-23.31 Mb the allele other walks leave midway keeps the lane 31.10.0 gave it below the band ([5729058](https://github.com/GMOD/bandage-core/commit/57290583eb826659db1d529f7bbc969c7881c274))

  There the 135-node allele lay 1.2 px off its chord when archFlatRoutes ran, before clearOfReference set it 20 px below the band, so it passed both the flatness test and an 8 px ceiling; it was bent over the band with its feet while the links from it to the nodes the other walks take stayed put and drew a comb down to the band, and the plugin's pane fit fell from 2.769 to 2.260. An allele with such a link is now left as the engine laid it, and the 8 px ceiling, under the 10.6 px the engine stands a short skip's route off, keeps a long route the engine bows from counting as flat. The owner's FLNA, RHD and GSTT1 stress windows draw byte for byte as before, and chr15 as on main. CHANGELOG.md carries the unreleased breaking notes: findHoveredEdge's thirteenth argument, and the key's 'turn' swatch and 'turns' section.
- Under stress a route is flat only where it strays under a tenth of the arch it would get, and an allele arches only where it draws as a dot between its feet, so the plugin's track at chr15:23.21-23.31 Mb fits at 2.769 as on 31.10.0, where four skips and a folded insertion were arched and it fit at 2.260 ([f0e8538](https://github.com/GMOD/bandage-core/commit/f0e8538fcdec8c47ac4776bbf5d823037e0f80dd))

  In the plugin's cut there the engine bows four skips of 55-93 px 2.5-4 px, a sixth of the arch each would get and under the 8 px ceiling, and the folded 4,737 bp insertion at chr15:64,272,784 lay on its chord running over a fifth of it; arched, the insertion rose above the band and clearOfReference set it clear above, under the 2.492 floor of the pane-fit gate. RHD's 70.3 kb skip strays a hundredth of its arch and GSTT1's 6 bp allele runs over none of its 37 kb chord, so the owner's FLNA, RHD and GSTT1 stress windows draw byte for byte as before, chr15 unfolded and folded as on main, and FMMM as on main. The 34 px skip of FLNA unfolded, which strays a sixth of its arch, is no longer arched. Tests fail with a fifth for the tenth, without the ceiling, or with an allele drawn as a bar arched.

## [31.10.0](https://github.com/GMOD/bandage-core/compare/v31.9.1...v31.10.0) (2026-12-18)

### Other Changes

- A window folded from runs counts the contig between two joined records of one contig as no folded site, as a cut does, so the key no longer calls the break in an alignment a hidden variant ([fcca635](https://github.com/GMOD/bandage-core/commit/fcca635f2dcbfb49aa69c5a6f5b16d4b6dc34dea))
- Under threads.reversed step a lit lane read backwards keeps its heads, and the key its row, wherever no step is drawn for the run: under FMMM, on a contig lying the other way and over a run with no clear side ([0b0d1bd](https://github.com/GMOD/bandage-core/commit/0b0d1bde43d6f5969dbcab21233b537e070c9e32))
- YToXOf is 1 where either scale is 0 or not finite, so computeEdgeCurves no longer recurs forever at scale 0 ([dd9abb3](https://github.com/GMOD/bandage-core/commit/dd9abb33ed6ca76ccd13cafb7c0aa70262829a82))
- The tube map's auto fold is described as it works: it gives 16 px of the spec's width to each node, not each column ([85325b9](https://github.com/GMOD/bandage-core/commit/85325b916d3397ca545d5133aa33d01d09134748))
- No text says a fold to auto under a tube map folds nothing or is named mode-inapplicable ([d190279](https://github.com/GMOD/bandage-core/commit/d1902799d7265046f65a41ada326320559c3e1ad))
- A step-undrawn fallback names threads.reversed step wherever a run read backwards gets no step and keeps its heads: under FMMM, which now includes a mode that cannot lay the graph out and falls back to force, and over a run with no clear side, drawn too short or on a contig lying the other way; neverSilent lights h4#1, which reads b backwards, in every figure mode ([dfb9e15](https://github.com/GMOD/bandage-core/commit/dfb9e15495b75a8264c2d35de43751d8a081c226))
- Bandage-core needs @jbrowse/graph-fold 4.2.1 or later, which the release-age exclusions let in ([3c50365](https://github.com/GMOD/bandage-core/commit/3c50365847aad4eb8cb0a87a52b0593db298cb75))

## [31.9.1](https://github.com/GMOD/bandage-core/compare/v31.9.0...v31.9.1) (2026-12-17)

### Other Changes

- A lifted skip rises only by what the stretch it skips does not already bow clear of it, so an FMMM loop keeps its skip straight beneath ([c6cc6a3](https://github.com/GMOD/bandage-core/commit/c6cc6a3a552bdf44e656876f0442590b4af542a4))

## [31.9.0](https://github.com/GMOD/bandage-core/compare/v31.8.0...v31.9.0) (2026-12-17)

### Other Changes

- A skip a lifted walk takes arches clear of the lanes it skips past and is painted under them, where it covered the walks that have the stretch ([abccff2](https://github.com/GMOD/bandage-core/commit/abccff25477a006040d404fbfee5b36e49bb51e9))

  A force layout routes a skip for a reference one node thick, 32 px over it at
  fly's CHKov1, and nine lifted lanes lie 50 px wide, so the seven strains
  without the Doc hid dm6 and Canton-S_A1 through it. The hit index and a host's
  fit take the same curves.

## [31.8.0](https://github.com/GMOD/bandage-core/compare/v31.7.0...v31.8.0) (2026-12-17)

### Other Changes

- While a walk is lifted no link draws an arrowhead of its own, and elsewhere the heads are keyed "link direction" ([207b68d](https://github.com/GMOD/bandage-core/commit/207b68d079161f0c9564043ef7d9014ed72fd261))

  A lifted walk's lanes take the link's stroke, so the link's grey head was left
  on the coloured lanes pointing along a line that was not drawn, at places no
  reader could infer, and no key row named it. The walks' own heads, where one
  runs a node backwards, stay with their row. With no walk lifted a link's head
  gets a row in the key's line-ends section, which hosts already show.

## [31.7.0](https://github.com/GMOD/bandage-core/compare/v31.6.0...v31.7.0) (2026-12-17)

### Other Changes

- At a scale an exon's outline ends where the exon does, flat across the node, and one too short to show the node inside is a solid tick ([7b9ac5e](https://github.com/GMOD/bandage-core/commit/7b9ac5ebfa404ed5c3935eb1f8b1dbc716753aa4))

  The outline was a stroke with round caps, which ran past its exons by half
  its own width: some 50 px a side over five lifted lanes, so at 1.4 Mb on BXD
  some twenty genes' outlines ran together into one loop the key called exon,
  and 3eb68cc3's lengthening of short ones made that certain. The outline now
  runs one line's width past its exons, whatever the node's width. Exons join
  only where their outlines would touch, and none is lengthened or dropped. With
  no scale, as in a figure, outlines keep their round ends.
- An exon outline's ends stay parallel where a thick band bends ([4dad997](https://github.com/GMOD/bandage-core/commit/4dad99744eca72fc5a179e86a2cb13fc7a34e5b2))

  A corner within half the outline's width of an end fanned the stroke out
  across it: on BXD under FMMM, where five lifted lanes are 100 px thick, short
  exons on a bend drew as gold wedges or boxes open at one side. Such corners are
  left out, so an exon shorter than the outline is wide is drawn along its chord.
  So are an exon's own ends inside the ends run past them, which a path's two
  decimals could set at any angle to each other.
- A haplotype's walk records of one contig fold as one thread where the walk hops from one to the next across less than the fold threshold of its own sequence, in the cut and the runs routes alike, the contig between counted as a smaller difference not drawn ([c11a8d9](https://github.com/GMOD/bandage-core/commit/c11a8d9e127686a5bb4253c07e49b0195ecaa50d))

  gfa-to-tabix from-gaf splits an assembly's walk wherever its alignment drifts 1 kb from the graph, so on the mouse minigraph graph 15 of 18 strains were in pieces over 3 Mb of chr9, each piece a thread of its own colour, lane and key row, and a haplotype looked to end where another began. Records join where both step the reference, no departure is stated between them or the one stated crosses a break between walk records, and the bp between (the contig gap and the nodes off the reference at their facing ends) is under the threshold, as graph-fold leaves out any difference under it
- On a force drawing a bubble's chip stands clear of the drawing where a spot near its own is ([41ebe9f](https://github.com/GMOD/bandage-core/commit/41ebe9fef739303764f4262f049f02186d23a287))

  Chips kept off each other but never off the ink, and the second of two close
  together stacked down: under stress, which holds the reference straight, the
  KIV-2 array's chips stood on the reference line and its 22.2 kb skip's arch. A
  chip now pays to cover ink, and may slide 60 px or stack up as well as down to
  avoid it. On a row layout it keeps its spot in the band above the top row.
- The changelog leaves out the break mark that no release carried, its commits and their reverts ([0602d19](https://github.com/GMOD/bandage-core/commit/0602d19a9c6e1e3f5e13d56fcfa333026116fae1))

## [31.6.0](https://github.com/GMOD/bandage-core/compare/v31.5.0...v31.6.0) (2026-12-17)

### Documentation

- Docs/drawing.md quotes the key's fold line as 91befd32 words it ([2428f6b](https://github.com/GMOD/bandage-core/commit/2428f6b00a08349919bc19640d2fd232caddb20f))

### Other Changes

- The key's fold line says what a reader can act on: "275 variants under 2.4 kb hidden, 32 in most haplotypes" rather than "sites ... folded, ... carried by most haplotypes" ([91befd3](https://github.com/GMOD/bandage-core/commit/91befd3224a2393db56f920d4c169dd108068abe))
- An exon too short on screen for its outline is outlined as a capsule as long as the outline is wide, not dropped, so a gene's label keeps a mark under it and the key its exon row at every zoom ([3eb68cc](https://github.com/GMOD/bandage-core/commit/3eb68cc3d24799a8b10bac34051a4f4725dfd233))

  436a15c8 dropped a node's exon stretch shorter on screen than its outline is
  wide, so its round caps would not ring the node. In a walk view with lanes
  lifted, the outline clears the lane bundle, some 30 px, and at 1.4 Mb in 1600
  px every gene's stretch on a node fell under that: no exon was outlined, the
  key lost its exon row, and the gene labels pinned to the walks had nothing
  under them. stretchesAtScale now lengthens such a stretch, half each end along
  its chord (along x where it has none), to the outline's width: a capsule twice
  as long as it is wide, which reads as one mark rather than a ring, and
  neighbours' capsules join in the mask.
- Format graphKey.ts as oxfmt wants it, which 91befd32 left one line off ([db3f7a1](https://github.com/GMOD/bandage-core/commit/db3f7a17d751974bd2b4d2d786725e47c196a164))
- The fold-links sweep gets 120 s a threshold, as skipSeenOrCounted's does: it folds every fixture, cut and runs, and under load it passed 15 s, failing 31.6.0's preversion on time alone ([dc3b04d](https://github.com/GMOD/bandage-core/commit/dc3b04df25d164ec77a636fbd0f3c188bf40dc09))

## [31.5.0](https://github.com/GMOD/bandage-core/compare/v31.4.0...v31.5.0) (2026-12-17)

### Other Changes

- The key gives a row only to a lifted walk drawn in the view, and at a scale exons closer on screen than their outline is wide are outlined as one, and one still shorter is not outlined ([436a15c](https://github.com/GMOD/bandage-core/commit/436a15c80722ec727702f082b53443940e35553a))

  A walk lifted in the cut but drawn wholly off the pane kept its key row: walk
  rows were made per lifted walk, with no view test. drawnMarks now states
  `lanes`, the lanes a node or link stroke draws in the view, and the key skips a
  lifted walk whose lane is not among them. With no view, `lanes` is undefined
  and every lifted walk is keyed as before.

  An exon a few px long drew as a disc, its outline's round caps meeting, so a
  short exon ringed its node and a row of them a chain that read as loops.
  exonStretches takes an optional `scale`, layout units to px: a node's exons
  closer on screen than the outline's outer width (inner + 2 * EXON_LINE_PX) are
  joined into one stretch, and one still shorter than that width is dropped.
  With no scale, each exon is outlined as the pins lay it out. An ExonStretch now
  carries its gene, node and stretches, and the key's `exons` option reads its
  exon row off the outlines drawn in place of every exon the pins lay out, so the
  key never names an outline the drawing dropped. exonOutlineTree takes only the
  key, path and width it draws.
- A tube map folds under `auto`: none where each column the walks need has 16 px of the figure's width, else under the smallest of 3, 10, 50 and 1000 bp whose columns fit, or 1000, where `auto` folded nothing there and was named as a fallback ([95e31a1](https://github.com/GMOD/bandage-core/commit/95e31a17fe9af936d4e1105318734c715875b61f))

  The columns are counted on the cut folded under 1 bp, which merges the reference between the walks' own variants, since a cohort's cut is chopped at every site of every haplotype in its file: MICB's 6 kb walk-file cut has 287 reference nodes and 182 columns for nine haplotypes. autoTubeMapFold, TUBE_MAP_COLUMN_PX and TUBE_MAP_FOLD_BP are exported, and a TubeMapFold carries the threshold it folded under, so a host's key can name the bp `auto` took.

## [31.4.0](https://github.com/GMOD/bandage-core/compare/v31.3.0...v31.4.0) (2026-12-17)

### Other Changes

- A skip in a graph without walks is drawn solid, never dashed: one stroke in the near-black deletion ink, and the key's skip arch is solid too ([0fd377a](https://github.com/GMOD/bandage-core/commit/0fd377ad114d08cb7f8e3c02007408af2cbc4d96))

  Dashed lines are out (jbrowse-components ADR-268). A long skip without walks
  was chopped into 11 px dashes, one stroke a dash, and keyed by a dashed arch.
  It is now one solid stroke in EDGE_DELETION_COLOR at the deletion width; the
  ink keeps it apart from the grey links, its thinness from a chain of short
  off-reference nodes. API changes for a host: EdgeCurveBatch loses `dashed`
  (a long skip is one with `skip`, no `arch` and `span` >= 33 px), drawnMarks'
  `dashedSkip` is `longSkip`, the skip KeyMotifSwatch loses `dashed`, a
  KeyMotifStroke loses `dash`, motifSvg writes no stroke-dasharray, and
  figureData's graphKeyMarks table loses its `dash` column. dashCurves,
  dashSpans, DELETION_DASH_PX and dashedDeletions are gone.

## [31.3.0](https://github.com/GMOD/bandage-core/compare/v31.2.1...v31.3.0) (2026-12-17)

### Other Changes

- A folded node counts the haplotypes whose short inversion it holds, and says they read it opposite to the reference ([aa2d567](https://github.com/GMOD/bandage-core/commit/aa2d5677497b32b4471e0aa64ead3cfc71405fed))

  An inversion under the fold's threshold was read as a stretch its haplotype
  skips, so a node it spans left the haplotype out of its depth, its walkedBy and
  its hover: over 300 kb at GSTT1, 375 haplotypes and 2 running opposite to
  GRCh38, where the walk file has 464 and 91. graph-fold 4.2.0 says how much of a
  skipped stretch a walk does pass and how much of that it turns, and the fold
  now states `walkedAgainstBy` on a node, those that read most of what they read
  of it the other way, whichever way their thread is drawn. Link counts stay: a
  haplotype that enters a node backwards takes no link drawn into it forwards.
  Over the HPRC and dog examples folded at 1 kb and 2.5 kb, only GSTT1 at 2.5 kb
  draws differently, its node as thick as its haplotypes now say.

## [31.2.1](https://github.com/GMOD/bandage-core/compare/v31.2.0...v31.2.1) (2026-12-16)

### Other Changes

- A step's straightness is measured on its nodes, not its lane ([8a8c9bf](https://github.com/GMOD/bandage-core/commit/8a8c9bf2decf2bfeccf65b7bbf781e73ec5f43dd))

  threads.reversed: step leaves a run whose line is not straight on the band, and
  measured the lit thread's lane for it. A lane that changes places with its
  neighbour's along the run moves a few px across, which over a short run is a
  large share of its length: at GSTT1 a 3 px move over 10.5 px refused the step
  to the row "GSTT1 gene, 2.2 kb inversion", which then drew with no mark at all.
  The nodes' own lines are measured now, and the step lies along them where the
  lane ends on the other side of the band. Over 43 inversion rows in 19 HPRC
  windows, three rows gain their step, all at GSTT1, one step at chr9:42.64 Mb
  that sloped 1.5 px lies flat, and the other 39 drawings are byte for byte the
  same.

## [31.2.0](https://github.com/GMOD/bandage-core/compare/v31.1.0...v31.2.0) (2026-12-16)

### Other Changes

- `threads.minWidth` floors a lit thread of counted haplotypes ([9e359e9](https://github.com/GMOD/bandage-core/commit/9e359e98d52875153c90f935b263a1f4129411f9))

  A counted lane is never drawn or laid out thinner than threads.minWidth px, so
  a row of few haplotypes (RHD's 33 kb inversion, 9 of 463) shows beside the
  reference's lane. Lanes are laid side by side at the floored widths, so one
  never covers its neighbour. Unset, a lane is as wide as its count says; a
  thread of passes keeps its own widths, and with no walk lit nothing changes.
- `threads.reversed: step` lifts a lit thread off the band over a run it reads the other way, where the layout holds the reference straight ([5453a94](https://github.com/GMOD/bandage-core/commit/5453a94f3e9931f4aa8f80a5789caf8fb7126bea))

  An inversion adds no node, so under a lift its thread lay along the band beside
  the others with heads as its only mark. With step the thread leaves the band at
  the run's first base, runs above it at the run's own length and rejoins it at
  the last, with a few heads for the way every lit thread runs. A run drawn under
  8 px long waits for a zoom. Under FMMM, which bends an inverted run into a loop
  or squashes it, step marks nothing. heads stays the default, so a spec that
  states no threads.reversed draws as before.

## [31.1.0](https://github.com/GMOD/bandage-core/compare/v31.0.1...v31.1.0) (2026-12-15)

### Other Changes

- A renamed record follows the walk its `walk` names, so a lit row's lane reads its strands ([23055d5](https://github.com/GMOD/bandage-core/commit/23055d587b79cc91cf359c1d1e2745a8181daffc))

  A host that renames a record, such as jb2hubs' lanes "<thread> · <row>" for a lit row, left it with no walk in pathVisits: every step read its node's own strand, and a lit inversion row lit none of its inversion links (RHD 33 kb, GSTT1 2.2 kb). GraphPath.walk names the walk such a record follows; pathWalk reads a record's walk from it, else from the record's own name, either way as recordWalk does, so a range-suffixed name still resolves. The highlight's strands, stepVisits, trimToWindow, genePins and bundleRoutes find a record's walk through it.
- With legend.counts off, a lit thread of one colour is keyed by its colour's legend title, one entry per colour and title where a lane of that colour is drawn, so a host that names its own rows can name them in the key; the faded-haplotypes chip is ringed where its fade is paler than the default and the fill alone would not show ([3f73c0c](https://github.com/GMOD/bandage-core/commit/3f73c0c4347147bccbc428c9da526d0e6e3354fd))

  A host passing no title gets the key it got before. drawnMarks gains laneInks, the colours of the lanes drawn.
- With legend.counts off the key writes no folded-sites line: "N sites under 1 kb folded, M carried by most haplotypes" counts sites and says what most haplotypes carry, and a host that sets counts off states no count; with counts on the line is as before ([0809cdb](https://github.com/GMOD/bandage-core/commit/0809cdb765d11c98bf98f8583dd102b8526416e5))
- Graph-fold 4.1.1: a short first run is kept where the walk's own sequence follows it, so the join it was dropped from is drawn (HG03942#1 at AMY1 under a 2,500 bp fold, where a hover counted 12 haplotypes for 13) ([3116a30](https://github.com/GMOD/bandage-core/commit/3116a301c9f903b3eb7a9bc5384837bb1b2edd84))

## [31.0.1](https://github.com/GMOD/bandage-core/compare/v31.0.0...v31.0.1) (2026-12-13)

### Other Changes

- EdgeHoverText's deletion states where as a field that may be undefined, so a host reading text.deletion.bp and text.deletion.where typechecks as before 31.0.0, where leaving where out on a start the file does not state made the deletion's type a union its two members share no field of ([b0d4001](https://github.com/GMOD/bandage-core/commit/b0d4001ce920fb230e52a875d1f1fa7a04ad3775))

## [31.0.0](https://github.com/GMOD/bandage-core/compare/v30.3.0...v31.0.0) (2026-12-13)

### Other Changes

- A node a W line with `*` for its start places keeps its place along that walk's steps for the layouts, and states no contig location: its stable coordinate carries startUnstated, statedLocus gives none, a deletion's hover says how much it skips and not where, a fold's hover gives its length alone, and no gene binds to or pins onto it. Before, such a walk read as starting at 0, so hovers, gene pins and deletion text named contig positions the file never stated ([d9c6d6d](https://github.com/GMOD/bandage-core/commit/d9c6d6d14462bdfb647d7dda4035d83dca2df108))
- A node's hover states its share of the haplotypes drawn under how many walk it, "60% of the 5 haplotypes drawn", or "all of the haplotypes drawn", and linkShareText gives a link's hover the same share of those that take it, where before a hover gave the count alone and a link's none. The haplotypes drawn are counted as the hover counts a node's walkers, each walk a bundled route stands for and each walk reaching a node through a departure, and no share is stated where a walk has steps the cut did not load ([d8c5e07](https://github.com/GMOD/bandage-core/commit/d8c5e07f4ee7f7f2888a499f7125fe0d10c9d18e))
- The claims gate stages jb2hubs' hubtools beside the website folder, as jb2hubs' own claimsGate.sh hands it to gfa-to-tabix's gate-ada.sh, which reads it there since 5617bd6: staged inside website/, it went unread, and the page's run could not resolve hubtools/guards and hubtools/lanePitch, so the hubs sweep wrote nothing and every plant failed ([4f88b10](https://github.com/GMOD/bandage-core/commit/4f88b10cb9c2d676c380569adf02a04bfe3d125c))
- The key gives a thickness scale as one wedge, thin end to thick, beside its range, "1 to 4 walks", "depth 1 to 2", "skips 2 bp to 5 bp", where it listed the thickest, the half and the thinnest as three bars, or a skip's two ends as two. A wedge swatch carries the px of both ends, a descending legend draws it thick end first, a legend's title leads its range, and a scale of one width keeps its plain bar. Link thickness is keyed only where the drawn links vary in width, as node thickness is ([093baf1](https://github.com/GMOD/bandage-core/commit/093baf1406f34fbbf8c4dc9791305cd744907d57))
- Under a lift a thickness is keyed in the backdrop's ink at full strength, where it took the backdrop's fade and a wedge 1.5 px at its thin end read as a sliver ([b4ca824](https://github.com/GMOD/bandage-core/commit/b4ca82498c7f8fd9be0ec10e6a9aa52a29336a53))

## [30.3.0](https://github.com/GMOD/bandage-core/compare/v30.2.0...v30.3.0) (2026-12-13)

### Other Changes

- A graph folded to threads says in one key line what its fold merged into the reference, "351 sites under 1 kb folded, 10 carried by most haplotypes", the walkless fold's line and place, where it hid every site under a threshold that grows with the span drawn and said nothing: foldThreads and foldThreadRuns count the sites whose every walk's own sequence and skip of the reference is under the threshold into graph.threadFold.foldedSites, both reads of a window alike ([b7f1a58](https://github.com/GMOD/bandage-core/commit/b7f1a58468e6155751a03f2d235ada1543a62660))
- A graph whose reference lies on more than one contig is laid out by force, where the layouts along reference bp drew chr1 over chr2, each contig counting from 0: anchored, sample rows, walk rows, ordered and the tube map on reference are unavailable to it and their run declines it, and the figure's fallback says "cannot lay out this graph, whose reference lies on 2 contigs: laid out by force". agent-docs/multi-contig.md is now the parked design of the unported multi-contig branch ([27efd73](https://github.com/GMOD/bandage-core/commit/27efd73ae87a522313f7a411ed02900332365f15))
- A node's hover states its depth only where the file states one, "depth 2.5" rounded as the key rounds it, where a segment with no depth tag read "depth 1.0", the default a graph without walks gives every node: nodeDepthText reads graph.depthStated and gives none otherwise, for a host's hover to print beside the segment's name and length, and with no rank ([af01558](https://github.com/GMOD/bandage-core/commit/af015580e09b6f8daa2e4ad3e4d8bf3e38610bfb))
- In the sample-rows and anchored layouts a walk-file departure's own steps draw over the reference between its breakpoints: CFT073's 93 bp in place of 7.1 kb of K12 at E. coli chr:1,004,651-1,004,740 is a line on CFT073's row from past the window's left edge to its rejoin at 1,004,686, where it was a sliver behind the rejoin and the row read as empty ([2a4d8b6](https://github.com/GMOD/bandage-core/commit/2a4d8b6c2848ed8c0d231a4c32e84d19863075ba))

  The cut holds that node and its link to the rejoin but nothing of the reference it leaves from, so projectAlleles found one anchor and placeOffReference hung the node off the rejoin's far end at the floor width. departureAlleles reads graph.departures for runs whose steps the cut holds whole and gives them the span the departure's leave and rejoin state, as two anchors would. test_data/walks8/shortcut.GRCh38 is the fixture, built with gfa-to-tabix 5.3.
- A walk's step-read departure inside a branch the thread fold drew for that walk is no folded site, where the key line counted it: a 4.95 kb reversed run graph-fold draws as one inversion at 1000-5950 counted its last 50 bp as a site folded under 1 kb, and a 10 bp reversed run graph-fold drops inside a 1.6 kb detour counted the detour as two folded sites, cut or runs. countFoldedSites takes the fold, its branches, walks and haplotypes, and the tables of the indel runs tests build any route, a step "-b" reading b reversed ([c378843](https://github.com/GMOD/bandage-core/commit/c3788431a0c37272b6c96220692c0ba36a2b8a63))
- The merge transform keeps a walk-file cut's departures on the nodes they step, where their steps still indexed the nodes as loaded: at GRCh38 chr1:2600-3400 with 1 kb of context, merged to three nodes, HG002's 100 bp departure stepped a node that was no longer there and the sample-rows layout drew 20+ at 4500-4512 over nothing it replaces, where it spans 1500-4000. mergedChains steps each departure through the merged chains' heads as it steps paths and gaps, one step a pass, and counts its break in the steps it keeps ([285810e](https://github.com/GMOD/bandage-core/commit/285810e1007966fbf3bb3b44b5c0bc39ce74e3ae))
- A walk-file departure whose own sequence partly lies between its contig's W lines projects no allele from the steps a cut holds of it, which lack that sequence and would overstate what it deletes by it. graph-walks breaks the steps of every such departure, its leave and rejoin on two W lines, so none reaches departureAlleles from a cut, and missingBp === 0 now says so where the check read only breakAt ([50023be](https://github.com/GMOD/bandage-core/commit/50023be03347282a614cae7d84c4809b3eb3c02b))
- The thread fold's key line counts the sites graph-fold's mergedSites lists, those it merged into the backbone, and how many most haplotypes carry, where core read the walks' steps again for departures under the threshold and kept those outside the walk's own drawn branches: the count is what the fold did, a run it drops or trims part of the site around it. @jbrowse/graph-fold 4.1.0 lists them in Folded.mergedSites, and drawing.md says a site counts as folded only where no walk draws a branch at it ([427d6ff](https://github.com/GMOD/bandage-core/commit/427d6ff0f6fdeeb023946486b61e36e7bd6a0fef))
- The merge transform keeps a walk-file departure's steps apart where they break, where a link joining its two pieces into one chain merged them: passStarts kept one step for both, its break recounted to the steps kept fell past the last, and the loose ends either side of it never drew. chainBreaks breaks a chain at the link between the steps either side of each departure's break ([9733e6d](https://github.com/GMOD/bandage-core/commit/9733e6d4ef009c584cf44406c60246860a4b4f64))
- The two brute-force checks, every link's hit against a scan of every link and every lane's ink against its row, have 60 s each, where under a load of 30 the 15 s default timed them out before a release ([8d104b9](https://github.com/GMOD/bandage-core/commit/8d104b925b1b72fd8dc7bbde172a9d3e51701366))

## [30.2.0](https://github.com/GMOD/bandage-core/compare/v30.1.0...v30.2.0) (2026-12-12)

### Other Changes

- In a force layout an allele too small to draw in place of reference that is not draws as one skip of that reference: MHC class II's 1 bp node in place of 24 kb and CFH's 2.5 kb in place of 31.1 kb were a dark dot between two dashed links, and are one dashed arch, CFH's labelled 31.1 kb ([8e711b5](https://github.com/GMOD/bandage-core/commit/8e711b5fdae6fab4f9c7d90c1fdf23578c4751a8))

  A skip allele (collapsed.skipAlleles, by each of its links) is a chain of nodes off the reference whose two links to it the layout routed, as it routes a forward replacement's (ADR-008's paddedFeet), whose own bp comes to under the fold's line at the reference's px a bp while the reference between its attachments does not. Its nodes are left out, its first link along the reference draws both links as one line from the reference to the reference, straight across where the allele was, marked a skip, and its second link draws nothing. The layout and its routes are as before.

  It is not taken on a thread fold, with small sites shown, with a walk lifted, with a ribbon a walk, with links not shown or one of its links hidden, or where the deepest zoom would not draw the allele again. A duplication's links are not routed, so it is never one, and a layout other than force routes nothing.

  - The pointer finds each half as its own link, whose hover text is the replaced reference, and neither the links between the allele's nodes nor the nodes.
  - figureData lists the one line under the first link, from the reference node it leaves to the one it rejoins, with the reference bp it skips, and neither the second link nor the nodes.
  - layoutLabels labels it where its source passes skipAlleles, as it passes folded; bandage-figure does.

  Of 15 loci at 1000 px and the six figures in figures/, MHC class II and CFH change. CFH draws no node off the reference at overview: its 8 kb allele in place of 19.3 kb is under its 16 kb limit as well.

  The tests of padded feet in replacementFeet.test.ts keep each link's own checks with small sites shown and add the one line's beside them.

  A subagent review of the first cut found it took a duplication's links as a skip (RHD drew 15), left an allele out with nothing in its place where its links were hidden, and found the links between the allele's nodes under the pointer; routing-only alleles and the checks above answer each.

## [30.1.0](https://github.com/GMOD/bandage-core/compare/v30.0.0...v30.1.0) (2026-12-12)

### Other Changes

- A skip's arch in a graph without walks rises no higher for the skips inside it under 3 px, which since 1028b3c8 fold: it rose a level for each, as it did when such a graph folded nothing, and bowed over links no longer drawn ([6990404](https://github.com/GMOD/bandage-core/commit/699040481f0d7be89efc9d2db7e5806bfc48e97d))

  The arch levels leave out a skip under SMALL_SITE_PX at the reference's px a bp on every graph, as they did only on one with walks. With sites.small.show a graph without walks now levels its arches as one with walks does, so a skip under 3 px lifts no arch over it. The gallery's default drawings are unchanged, their arches following the force layout's routes; a skip between 3 px and a force layout's 2π limit still folds and still lifts the arch over it, with walks or without, as before.
- A skip's arch in a force layout rises no higher for the skips inside it that fold under 2π node thicknesses, so CFH's 84.7 kb arch draws a level lower, and hover reaches as far as the widest node drawn ([8cd2973](https://github.com/GMOD/bandage-core/commit/8cd29732fb2c0aeef2868d40905b5a46ee80c07d))

  69904048 left the arch levels counting every skip of 3 px or more, while a force layout folds skips up to 2π times the widest node (37.7 px at the default 6 px). An arch therefore still rose a level for each folded skip between the two. baseEdgeCurves now takes the fold's limit as smallPx, GeometryBuilder passes the limit it folds by, and findHoveredEdge reads it from the collapsed it is given, so the hit index tests the arch drawn. With sites.small.show the limit stays 3 px and such skips lift the arch as before. A caller that passes no smallPx, as the JBrowse plugin's fitViews does, gets 3 px.

  Of the gallery's five graphs without walks in force and ordered layouts and the figures in figures/, only CFH's force drawing changes.

  graphPaint's widest is now the widest node drawn, which 1028b3c8 added beside it as widestDrawn. nodeInk's maxHalfWidthPx read the last px of the width scale's range, which is wider than any node where none reaches it and thinner than the widest where the range's last px is not its largest.
- A force layout lays a skip of 18% of the reference or more out as long as the reference it skips, and an allele shorter than the reference it replaces as long as that reference, with walks or, without them, read off the links (ADR-008), so C4's reference no longer arches over its 32.7 kb deletion, CFH's no longer curls round the 2.5 kb and 8 kb alleles at its right end, and MHC class II's runs level past a short allele: of 64 drawings a locus (32 FMMM seeds, in the pipeline's order and shuffled) all 64 change at C4, CFH, chr1 paths, KIR, MHC class II, GAP571, KIV-2, yeast chr1 and E. coli rGFA, seed 1 included, and none at AMY1, HBB, the chrY palindrome, RHD, E. coli pggb or the assembly graph. A skip under 9% of the reference keeps a route half as long, so C4's 6.4 kb skip stays a ring, a padded route is at least twice the engine's shortest node, and the figures in img/ draw as before ([897583e](https://github.com/GMOD/bandage-core/commit/897583ed60ae3d980422189621174afca262bbb4))
- A skip's arch follows the spec's small-sites switch on one graph and layout: since 8cd29732 it kept the height of whichever setting drew first, until the next zoom ([1635954](https://github.com/GMOD/bandage-core/commit/1635954b347bf481f39d286662bc8b50b6dad46b))

  baseEdgeCurves held its curves against the positions, axis and deletions but not the smallPx that levels them, so showing small sites, hiding them or changing the widest node's width on a layout already drawn reused the other setting's arches, and a caller passing no smallPx before a force build left the build with arches levelled at 3 px. smallPx is now in the key. Found by subagent review.

  A skip the fold draws because no zoom lifts it to 2π node thicknesses now lifts the arch over it: the arch levels took every skip under smallPx as folded, where the fold holds such a skip to SMALL_SITE_PX. Both read the line from foldLinePx.

  The test that the drawing and the hit index share curve objects passes the hit index the drawing's collapsed.smallPx, as findHoveredEdge does.
- StandClear reads its ink from cells it finds by number and keeps each group's cells, and gives up on a turn once it costs as much as the best so far: a reference with a touching loop at each of 800 junctions is placed in about 1 s where it took 6 ([8f13c3c](https://github.com/GMOD/bandage-core/commit/8f13c3c9bc8d580ad35daf1870eb1aa05075cef5))

  Each sample asked the ink twice, building a string key for every cell it looked in, and taking a group's ink away read every cell of the drawing. A sample now asks once, looking first in the cells within the touching width for ink that touches and further only where it found none near.

  Of 400 random drawings with loops at random turns, half of them at negative coordinates, 6,396 loops moved and each drawing comes out as it did. One case differs: a sample within a rounding error below a cell's edge skipped the next cell, since the cell was found by dividing the shifted coordinate, and so missed ink there. It is now seen, so a loop that lay over such ink unturned is turned; no random drawing held one.
- StandClear's tests record which turn a loop takes, so a change to its ink index or its cost shows: a tail's first turn clear of ink within three touching widths, the same at negative coordinates, a tail ringed by ink taking the turn that crosses least, three loops on one foot placed in turn, 40 loops at random turns, and ink a rounding error past a cell's edge ([6bda7ba](https://github.com/GMOD/bandage-core/commit/6bda7ba72671ecbc0e433705ca8b8f15ce19c4fb))

  The five tests before these asked only that a turned loop end off the ink. A copy of standClear that never looked past the cells beside a sample, one that emptied every group's ink from a cell a moved group shared, one that looked a cell to the side, and one that gave up on a turn at half the best cost each passed them; each now fails. The version before 8f13c3c9 passes all but the cell's-edge test, which is the one drawing that commit changed.
- The arch tests measure an arch's peak and say it rises, the shared-curves test fails without smallPx in the key, and the reference's px a bp at the deepest zoom has a memo of its own ([b724b29](https://github.com/GMOD/bandage-core/commit/b724b29f2dbac150bda0109aa27ac0e3e2d898c2))

  From a subagent review of 1635954b, which found its code right and these around it wrong:

  - The tests of an arch over nested skips took the least control-point y, which falls as the arch rises, and asserted only that it differed. They take the farthest control point and assert the arch is higher.
  - The test that the drawing and the hit index share curve objects passed with smallPx out of the key. It now also asserts that a call with another smallPx derives its own curves.
  - baseEdgeCurves asked referencePxPerBpAt for a second axis, and that memo holds one entry a layout, so labelLayout's call after it missed on every zoom step and drag frame. deepestReferencePxPerBpAt holds the deepest zoom's value apart, and deepestAxis is private again.
  - docs/drawing.md and the smallPx parameter said a skip under smallPx lifts no arch. A skip no zoom draws that long is held to SMALL_SITE_PX, by foldLinePx.

  The arch levels and the fold still differ, as before 1635954b, for a skip under 3 px at every zoom (drawn, lifts nothing), a skip between copies of a repeat (deletionEdges measures the nearest pair of visits, the fold stable.start), a thread fold (folded by bp, levelled by px) and a skip the fold never weighs.

## [30.0.0](https://github.com/GMOD/bandage-core/compare/v29.1.3...v30.0.0) (2026-12-12)

### Other Changes

- Bump @gmod/gfa-tabix to 14.1.0, which adds an onProgress option to getFormsForRange and a performance fix. ([acd568f](https://github.com/GMOD/bandage-core/commit/acd568fa773cbbed75a566c64a23d749804c8a77))
- In a force layout a site folds where it would draw shorter than 2π node thicknesses, about 38 px at the default 6 px, where it folded under 3 px whatever the thickness: a loop shorter than that is under two thicknesses across and cannot clear the reference, so FMMM drew it as a hook or a U on it, as the 4 to 9 kb transposon insertions of a 200 kb fly window were. The fold states its limit as smallPx, which the key's "under N bp", figureData's smallSites.px and the deepest-zoom guard read, so a folded site still comes back at some zoom; other layouts and thread folds keep 3 px. A deletion's width key leaves out the skips the fold leaves undrawn ([43f7a81](https://github.com/GMOD/bandage-core/commit/43f7a818bde4871030845c0b6c7f84abb18737d3))
- The key says in one line what a drawing folds where the view lies, "23 sites under 11 kb folded, 4 carried by most haplotypes" (foldedSitesText), its bound rounded up to two figures so it stays true of each site, where no line said it and no host showed tooSmallText: a force figure at 200 kb folds sites under about 10 kb, some carried by most of its haplotypes, and now says so without a mark on the reference ([9d23c59](https://github.com/GMOD/bandage-core/commit/9d23c590acbeb1f2f2b738eeeee34108b8393e00))
- A gene the drawing holds only part of is pinned on its drawn exon nearest its middle, so its leader ends on a gold outline, and one with no exon drawn is labelled "tai (intron in view)" (geneLabelText): a 50 kb force figure of fly chr2L:9,180,000-9,230,000 inside tai's 83 kb read "tai (partly in view)" with a leader to bare reference at the gene's midpoint, 700 px from the one exon outlined, and a window between two of its exons said nothing of lying in an intron. The pin moves in genePins, so every host's leader follows; GENE_WHOLE moves to genePins beside partlyHeld, and a whole gene keeps its midpoint pin ([ba12451](https://github.com/GMOD/bandage-core/commit/ba12451a37c3ab57dbde7b36bc56add0f026cdcf))
- A gene's name moves within its stack rather than stand where it or its leader would leave a length no spot, so KIV-2's "11.1 kb" on the loop beside LPA's first exon is written again below "LPA (partly in view)", where the name, pinned on that exon, took the loop's only spots and the key counted the length: lengths are ranked before genes are placed, and a spot of a gene's name that covers every free spot of a length about to be written costs 200 px of leader (LENGTH_DISPLACED_COST), more than any spot of its stack, less than a thread parting from its reference, so with no other spot the name still keeps its place. A label's cost now sees its leader. Fly chr2L:9,230,000-9,270,000 writes "5.8 kb" beside tai the same way ([5d8f40c](https://github.com/GMOD/bandage-core/commit/5d8f40c6bd2565288163cf9c5e9a4de7a003d0c8))
- A gene's name asks whether it would leave a length no spot only where nothing else rules the spot out, and only once a gene is named, and a length spot's freedom is read again only after a label is taken (TakeBox.taken), with each length's spots bounded before any is tested: a 1200x700 pane with 168 lengths lays out 50 genes in about 8 ms, as main does in 7 and the branch did in 18. A gene held in part is pinned at the middle of its exon's whole drawn extent, where an exon over two nodes was pinned at the middle of whichever piece lay nearest the gene's midpoint, a sliver of it on one node. Tests cover the name keeping its place where no other spot is free, the key counting the length it covers, and an exon over two nodes read against its strand ([f8bb3da](https://github.com/GMOD/bandage-core/commit/f8bb3dad2733d2b7bd40de15864a3fc1af1e01e2))
- A site no zoom lifts to 2π node thicknesses folds under the 3 px line, and comes back as it did, where it was drawn at every zoom ([f75487d](https://github.com/GMOD/bandage-core/commit/f75487db93418e8055f7af38747025d2411712a1))

  Under 43f7a818 a force layout folded only sites the deepest zoom draws over 2π tubes, so a 1 bp SNP or a 1 bp skip, which never gets there, was drawn as a hook on the reference at the fit of any window while a 50 bp site beside it folded, and the key's "under N bp" had drawn exceptions. Each site now folds under smallPx where the deepest zoom reaches it and under SMALL_SITE_PX where it does not, records that line as Site.px (left off thread folds, which fold by belowBp) so a host can zoom far enough to draw it, and foldedUnderBp bounds the sites in view by the highest of their lines
- The claims gate hands the hubs page pangenome-lanes/src and hubtools/src beside its src, which the page imports since jb2hubs 1d0b89 ([4ec1872](https://github.com/GMOD/bandage-core/commit/4ec18726d5a1cb9cb38142e9363ac9a69f98366b))
- An FMMM layout of an anchored graph turns each loop or tail on a single foot that lies over other ink about that foot, its shape kept, to where it touches least (standClear, ADR-006), so MHC class II's 15.9 kb loop leaves the reference's first 3 kb and the foot of the 86 kb deletion arc, and E. coli's 47 kb and 65.4 kb loops part to either side of the reference with both labelled: of 64 drawings a locus (32 FMMM seeds, in the pipeline's order and shuffled) 31 of MHC class II change, 21 of E. coli rGFA, 12 of yeast chr1, 8 of KIR and 6 of KIV-2, and none of AMY1, CFH, C4, chr1 paths, HBB, GAP571, the chrY palindrome, RHD, E. coli pggb or the assembly graph. A loop that stands clear, a bubble's arm and a ring that crosses the reference at its own foot are not moved, and seed 1 draws all 15 loci and the figures in img/ as before ([7b5087c](https://github.com/GMOD/bandage-core/commit/7b5087c8b865c8e010c5b1f6e03ad530a0585cf8))
- A graph without walks folds its small sites too, so MHC class II's rGFA no longer draws a dark mark on the reference for each of its 82 alleles and skips under 4.8 kb, and the key says "82 sites under 4.8 kb folded" ([1028b3c](https://github.com/GMOD/bandage-core/commit/1028b3c834f5deef6f78ed74443634158c320c7f))

  A site folded only where a shown walk stepped it, which a graph with no walks never has, so every small bubble of an rGFA drew as a blob over the position ramp. Such a graph now folds an allele or a skip by its bp alone, with no count of haplotypes, and sites.small.show draws them as before.

  A force layout's limit is 2π times the widest node drawn (graphPaint's widestDrawn), where it read the top of the width scale's range: 18 px on a graph whose nodes all draw at 7.2 px put the limit at 113 px, which would fold KIV-2's 22.2 kb loop and skips. The gallery's graphs with walks draw as before. KIV-2 folds 14 sites under 8.7 kb, CFH 15 under 14 kb, AMY1 9 under 6.8 kb and E. coli rGFA 34 under 15 kb.

## [29.1.3](https://github.com/GMOD/bandage-core/compare/v29.1.2...v29.1.3) (2026-12-11)

### Other Changes

- @gmod/gfa-tabix ^14.0.0, whose forms key every site, so an edge site's no calls read as no call and no longer as the reference ([1d460c8](https://github.com/GMOD/bandage-core/commit/1d460c89dae7aa09bf5a5035600081a63c10b630))

## [29.1.2](https://github.com/GMOD/bandage-core/compare/v29.1.1...v29.1.2) (2026-12-11)

### Other Changes

- No call in bandage-core spreads an array into its arguments, so a graph of more than about 130,000 loaded nodes or reference segments no longer throws "Maximum call stack size exceeded" when a spec is resolved (a field scale's extent), when a fold is set to 'auto' (which now measures the reference only when the spec gives no region) or anywhere else a min, max or push took the whole array: min and max fold through minOf and maxOf in src/util/minMax.ts, pushes go through pushAll in src/util/groups.ts, and the local/no-spread-arguments lint rule, the one graph-walks runs, keeps them out of src and tests alike ([681f91e](https://github.com/GMOD/bandage-core/commit/681f91ebd8d498ca970d2ecce38f0b82536aec1b))
- A thread's label names each picked haplotype once: two picked walks of one haplotype, such as two contigs of HG00128#1, both read as its name, so a lane said "HG00128#1, HG00128#1" where it now says "HG00128#1" ([1712b5e](https://github.com/GMOD/bandage-core/commit/1712b5ed6e5533bb089c2e1ce42749c17ccf8996))
- FigureSvg paints a tube map's tubes, in the colours tubes.encoding.color states, where it drew only grey node bars and thin links ([8a5e0c1](https://github.com/GMOD/bandage-core/commit/8a5e0c1e1113f9cd3a7e28100baa99cb6eee1af2))

## [29.1.1](https://github.com/GMOD/bandage-core/compare/v29.1.0...v29.1.1) (2026-12-10)

### Other Changes

- Reference held apart from the window is found at its segments' full extent, so a clipped cut's reference beside the window is no longer taken for a piece; the window is the run of reference with the most segments, not the widest; and only a piece's links to reference across its gap stay out of the layout, its own and its alleles' links staying in, with a tie across every gap, where a piece whose neighbour it was linked to was left with no link in the layout at all. An arch clears every line it crosses, not only the points inside it, so MHC class II's 86 kb arch now leaves the red end of the reference clear of the grey loop ([c60e7f5](https://github.com/GMOD/bandage-core/commit/c60e7f586b8b51aaf0e27bd97ce055681f24c2aa))

## [29.1.0](https://github.com/GMOD/bandage-core/compare/v29.0.0...v29.1.0) (2026-12-10)

### Other Changes

- A graph with no reference, such as an assembly graph, asks FMMM for iterations scaled to its size (graph-fmmm-layout 1.2.1), so its long contigs unfold instead of curling or crossing the hub; anchored cuts, held by their seeds, draw as before ([f1a5981](https://github.com/GMOD/bandage-core/commit/f1a5981c7854bc376fafde6d1f16646067ef4925))
- A force layout of an rGFA cut keeps reference the cut reached past a gap at its end of the reference, held by links only the engine sees, keeps that piece's links out of the engine and arches its skips over what they skip, so MHC class II's 86 kb skip from 24 kb before the window spans the reference instead of dangling to a lone red dot, and AMY1's upstream segment leaves the copy hub; a reference read off paths, which leaves a gap wherever it passes a segment twice, is left as it was ([661717c](https://github.com/GMOD/bandage-core/commit/661717c9884767b820bcfa4342fe095ff179aae0))
- A skip in a graph without walks is dashed at its link's width, where it was 2.2 links wide, so a chain of short nodes off the reference, thick blocks joined by thin links, no longer reads as one, as KIV-2's four-node chain beside its 22.2 kb skip did; a skip is as wide as its link dashed or arched, as a graph with walks already drew it, the key's dashed swatch is a link wide to match, and deletions.encoding.strokeWidth still sets it ([b465e1a](https://github.com/GMOD/bandage-core/commit/b465e1ae408d6d037bd487151120fc2f4864233d))

## [29.0.0](https://github.com/GMOD/bandage-core/compare/v28.4.0...v29.0.0) (2026-12-10)

### Other Changes

- Figure words say what the window and the links do: a gene the drawing holds under 98% of is labelled "LPA (partly in view)", where "(part shown)" read as a gene truncated in the genome, and a walk row's box of such a gene leaves open each side where the gene runs past the bar. A skip's key reads "skips part of GRCh38 chr6" and its hover "skips 32.7 kb of GRCh38 chr6", where "deletion from" named an event the haplotypes taking the link may not make, and its swatch is the arch alone, dropping three unexplained rainbow squares and the "(short ones solid)" that had no solid swatch. The walk rows' key names the reference as the graph's key does, "sequence not on GRCh38 chr6's path", where it said "GRCh38#0's path", and by the reference row's sample where a host gives no name. Gene labels lose their gold frame, so gold means exons alone. img/figure_kiv2_genes.svg is drawn again from its spec ([628f658](https://github.com/GMOD/bandage-core/commit/628f658c0d2ed47871116c9bd5c497cdbefed802))
- WalkRowsKey takes the reference's name as a required referenceName, keyReferenceName's, which the graph key and figureSvg's rows key now share, so a host that passes none fails to compile where it showed the row's sample. A deletion's width by depth keys "skip, 2 to 12 walks" in the thickness rows' unit, where it said "skip depth 2 to 12", and its ends are found without spreading the values. A gene the drawing holds none of the reference span of, pinned where its walks run, is named alone, not "partly in view". A walk row's gene box is one path, closed or open on the side where the gene runs past the bar or into a break. GENE_LABEL_STYLE gives a gene label's frameless backing for hosts to draw it as the figure does. docs/genes.md states the 98% rule and that a row's box can be open where the graph's label is bare ([6cbf519](https://github.com/GMOD/bandage-core/commit/6cbf5195b4e7f18092909226a3899b507660765c))
- Sequence off the reference's path is keyed "off GRCh38 chr6's path" in the graph's key, its lifted key and the walk rows' key alike, beside "on GRCh38 chr6's path". The graph key's "not on GRCh38 chr6", from 0f88c2ff, is false at a repeat, where a copy the reference holds elsewhere runs on nodes of its own, as HG00133's extra KIV-2 copies do; the rows' "sequence not on GRCh38 chr6's path" was graph-walks' words, and both now come from core's offPathText, so no graph-walks release is needed. img/figure_kiv2_genes.svg is drawn again from its spec ([5db5e67](https://github.com/GMOD/bandage-core/commit/5db5e671968311b8b3e27eb70721ce82fdd681d1))

## [28.4.0](https://github.com/GMOD/bandage-core/compare/v28.3.0...v28.4.0) (2026-12-10)

### Other Changes

- A gene the drawing holds under 98% of is labelled "TNXB (part shown)", where it gave two lengths with nothing saying what they measured, "TNXB · 13.5 of 68.2 kb", and gave none where the two rounded alike though part was missing; the label is never cut to "TNXB …", which hid that only part is shown, and stands where a leader reaches. geneCoverageNote gives the amounts, "13.5 of 68.2 kb", for a host's hover, for every gene under GENE_WHOLE, with more digits where one decimal reads the two alike, "1.35 of 1.38 Mb". The deletion key reads "(short ones solid)" for "; solid if short", and img/figure_kiv2_genes.svg is drawn again from its spec ([f55d3e4](https://github.com/GMOD/bandage-core/commit/f55d3e4518158786270ac20fa5942a94bdc2582c))

## [28.3.0](https://github.com/GMOD/bandage-core/compare/v28.2.0...v28.3.0) (2026-12-10)

### Other Changes

- FigureData's exon rows give their panel and inner, the px each outline clears on its node: the node's ink or the lifted lanes on it where wider, and a gap, the width of the figure's inner mask strokes, so a host outlines exons as the SVG figure does. figure.ts and figureData share batchInk for a batch's node ink and exonInnerPx for the width, and EXON_LINE_PX and exonInnerPx are exported ([32ff3c0](https://github.com/GMOD/bandage-core/commit/32ff3c0120420444f7caa7d7bb953dba0ef35654))
- ExonInnerPx stays internal: figureData's exon rows give hosts the width ([1e89272](https://github.com/GMOD/bandage-core/commit/1e8927229a6acdf3f390514586d88f9a3ba14612))

## [28.2.0](https://github.com/GMOD/bandage-core/compare/v28.1.0...v28.2.0) (2026-12-10)

### Other Changes

- @gmod/gfa-tabix ^13.4.1, whose forms decide a chain's orientation from its stretches along the reference that have length, so a point on the reference no longer turns a walk's covered stretches round, with its release-age exclusion ([1687575](https://github.com/GMOD/bandage-core/commit/16875757a7125cc5d43caa1f43c015cea0b8b572))
- Node fields walk, sample and haplotype hold the one value every walk stepping on a node has, none where walks of several values, none or a walk that states none step on it, or where the cut did not load every step of every walk (a walks-unloaded fallback says so), so nodes.encoding.color.field = "sample" colours each insertion one sample alone takes in its colour; their ordinal domain is measured, as a node table column's is, and the key names them as the sole walk, sample or haplotype. labels.loops.encoding.color states a loop's names' colour by a value, or by a field whose one value among the loop's walks the nodes are coloured by, read off those nodes' fills, inside the scale's domain; it defaults to labels.loops.field where nodes are coloured by that field, and the resolved spec states it. This replaces 28.1.0's colour from any one stroke colour, a data column's or a lane's, and LabelLayoutSource.nodeColorColumn becomes nodeColor, the node colour channel. labels.loops' keys are named not-shown under labels.loops.show false, needs-walks on a graph with none and needs-field without labels.loops.field, a node table column a node field stands in for is named column-shadowed, and a numeric node field's ordinal domain runs in numeric order ([7434c24](https://github.com/GMOD/bandage-core/commit/7434c240b8d46e4b70064bc28d66769429802da8))

## [28.1.0](https://github.com/GMOD/bandage-core/compare/v28.0.2...v28.1.0) (2026-12-10)

### Other Changes

- Labels.loops.field names each loop by the walks stepping on exactly its nodes, either way along them, by walk, sample or haplotype, before its length: up to labels.loops.max names (3 by default), then +N, then a count. A folded thread, or a walk whose run of nodes is drawn merged into the loop, is counted as similar in the same units and never named, and a value already named is not counted again. Where no spot along the loop is free, the names stand beside its middle on a leader, near it or nowhere, as a node's name does. A loop naming its walks writes in the one colour it is drawn in where the walks colour it, or the node table column colouring the nodes gives every node of it a value; LabelLayoutSource.nodeColorColumn, from colorColumn(spec), says which column that is. figureData's nodeInfo carries the node table's columns, so ggbandage maps a node colour by one, where autoplot stopped with "object not found" ([d89c1d4](https://github.com/GMOD/bandage-core/commit/d89c1d4e575b6ec0de4b3d34f055eabdd72ae0eb))

## [28.0.2](https://github.com/GMOD/bandage-core/compare/v28.0.1...v28.0.2) (2026-12-10)

### Other Changes

- Dependencies move to their latest: gfa-tabix 13.4.0 and tubemap-core 6.3.0, ranges and lockfile both, with gfa-tabix 13.4.0 let past the release-age wait like the earlier ones ([c2dabac](https://github.com/GMOD/bandage-core/commit/c2dabacb9d572120d7166f4e50ae0ff1bb3e3d86))
- Dependencies move to their latest: graph-fmmm-layout 1.1.1, whose linear layout sorts names in natural order and reads a link joining two ends or two starts as upstream for the node placed second, so RHD under layout.linear runs left to right again where 1.1.0 folded it into a hairpin; @jbrowse/autogen 2.0.1, oxfmt 0.82.0, oxlint 1.97.0 and tsrs 7.1.0-rc.2 ([56b1205](https://github.com/GMOD/bandage-core/commit/56b12051e949d6313eb6987f31024969df992d20))

## [28.0.1](https://github.com/GMOD/bandage-core/compare/v28.0.0...v28.0.1) (2026-12-09)

### Documentation

- Docs/spec.md says what the values it listed bare do: data.snarls' none, contained and overlapping, as gbz-base's cut fills them; data.resolution's fine and coarse; layout.spread's wide beside open; and scale.type's ordinal, linear, log, sqrt and threshold, with identity on a width. scripts/layout-lab/cut-gbz.mjs's usage states the KIV-2 window from 160614797, the 0-based start the script passes on, where it gave the browser's 160614798 ([c5af8f2](https://github.com/GMOD/bandage-core/commit/c5af8f2d8834056f0d9a95b04308ff40c35b875b))

### Other Changes

- Pnpm smoke runs the built bandage-figure on figures/kiv2_walks.json and bandage-fold on its GFA (scripts/smoke-cli.mjs), and fails on a nonzero exit, an SVG that does not open and close as one with a path drawn, or a folded GFA with no header or segment. CI's build job runs it after pnpm build, and preversion before the claims gate, so a bundle that builds but throws as it loads, as an import cycle's uninitialized binding does, stops a push and a release where only running dist/cli/figure.js by hand caught one. A ReferenceError planted at the top of the chunk holding the layout modes turns it red ([1040eeb](https://github.com/GMOD/bandage-core/commit/1040eebec6987d44a5e57ced2ef35fbb7e3dd652))
- A pass stated by a span that covers no step of the walk takes no colour of the pass palette and counts toward no bundle (walkPasses liftedPasses and assemble), and the pass bar and figureData's passes table leave it out, numbering a bundle's passes by those drawn, with no bar for a walk none of whose stated passes is drawn (passBar passBars). Listing an empty span first gave the passes drawn the colours a palette one longer hands out, seven spans of which one is empty bundled the six drawn into one colour, and the table kept a row 'far · 0 bp'. The pass-unmatched fallback still names it. everyKeyDrawn's walks[].passes[].start held only through that row, its filler end of 0 making every span empty, so the fixture's first end is 5000, which covers the toy walk ([892c41d](https://github.com/GMOD/bandage-core/commit/892c41d8d1160a847ccbcdbd42b267850b5e42d7))

## [28.0.0](https://github.com/GMOD/bandage-core/compare/v27.2.2...v28.0.0) (2026-12-09)

### Documentation

- Docs/spec.md gains a Fallbacks section, the record's six members and a table of every code with its level and what it names, generated from FALLBACK_KINDS beside the codes so a code cannot go undescribed, and graph-grammar.md states the rule as one ruling, A stated key is never silent, with the one rule that names a walk and why the resolver names neither walks nor facet under a tube map, in place of the statements scattered under walks, facet, the tube map and the host-drawn keys; ADR-001 is amended where it said only that core refuses an unknown key. A pass number past a walk's passes reads 'is past the 3 passes the walk makes, numbered from 0' ([93c12c3](https://github.com/GMOD/bandage-core/commit/93c12c3686f340bc85699705a969c602638e091d))
- Docs/spec.md marks a key required only where the reader requires it, and drawing names four stated keys it dropped without a word. A key one shape of its part takes is marked with that shape (specPaths inEveryShape, requirementOf, descriptions REQUIRED_WHERE): transform[].threshold is required in a fold step, where it read as required on every step, and a pass's pass and name in a pass by number, its start and end in a pass by span, where name read as optional; scale.scheme.name is marked required, and the outline writes data.unabridged's object and transform[].sites' list once. The reader refuses a data.region that ends at or before its start, which parseRegion threw on while drawing, and amounts under a linear, log or sqrt scale that are not its two ends, whose middle went unread, but for a tube's width. A fallback names a channel's scale beside its value (needs-field), a fold step's sites on a graph without walks (site-unmatched) and a pass by span that takes no step of the walk (pass-unmatched), which starts and ends at 0 where it held Infinity. threads.encoding.strokeWidth stating a scale alone is by count on that scale, where it drew every thread 9 px. The page lists the node colour fields, says data.nodes columns go to nodes.encoding.color and labels.nodes.field alone, that data.frequencies are passes per haplotype, that labels.reference holds a field or a value, that a string is never empty, and states a browser's locus beside data.region's 0-based one; Checks beyond each key gains the data.nodes, labels.reference, region and range checks ([d85c54b](https://github.com/GMOD/bandage-core/commit/d85c54bbfbc90b15a41cf0aaf7338f3bdd34b200))
- Docs/spec.md gains a generated table of fields: each field a channel, labels.nodes or facet may name, the keys that take it, as the reader answers for each (grammarDoc fieldRows, which agent-docs/graph-grammar.md's table is also drawn from), and what it is (descriptions FIELD_KINDS, held to the fields by specDoc.test.ts). threads stated on a spec that folds and lifts no walk is named as a fallback (needs-walks), where it changed nothing without a word: a thread's width is a lifted walk's ([db32f71](https://github.com/GMOD/bandage-core/commit/db32f71199bd95f53286ab7b25536c38eb38ca6d))

### Other Changes

- README.md names gfa-to-tabix walk files as the source of the graphs it reads, with gfa-to-tabix and @gmod/gfa-tabix first in See also and @gmod/gbz-base last as an older source it still reads ([9a5c9f3](https://github.com/GMOD/bandage-core/commit/9a5c9f395df416bec57b3f9935ddbf89722a5d13))
- A P line whose name ends in a range its steps do not span, such as the 1-based chr6:1001-2000 samtools faidx writes, or in vg's start alone, chr6[1000], keeps each step's strand: every reader looks a record's walk up under the name graphFromTables filed it by (pathAnchoring recordWalk), where they looked under the name less any range and found none, so a tube map and a walk row read an inverted step forward, a lifted walk took the reference's links and was not the reference, a fold to threads found no reference walk and a trimmed window lost its visits. pathOrigin reads a name as pathRecord does with every range taken for one, so it also reads a start alone and a range under a range ([83c18a6](https://github.com/GMOD/bandage-core/commit/83c18a6ac7082dbdbd8baf45eb0827f259ebe70c))
- A link naming a segment no S line declares is left out of the Graph, as the segment is, where graphFromTables kept it as an edge to a node that does not exist and the force and sample-row layouts and the merge step threw 'Cannot read properties of undefined' in mergeRuns; a segment's drawn orientation no longer takes such a link's vote ([5c11b4f](https://github.com/GMOD/bandage-core/commit/5c11b4f294691005df013e1970de2cba5a877c5b))
- GraphTablesGFA writes a walk a P line stated as a P line under the name it has, so a GFA's tables written back read as the same graph: it wrote chr1:100-106 as chr1:100-106:100-106, the range its name already carries appended again, and a PanSN-named P line as a W line whose contig kept the range ([a8e3f77](https://github.com/GMOD/bandage-core/commit/a8e3f77f0dc295eec698ab62683299b3519c0b55))
- A drawing with no extent to fit, as a reference of one node of no length has, is drawn at the middle of the figure by figureSvg and figureData alike (figureScene figureFit), where figureData threw 'the layout drew nothing to fit' on a layout figureSvg wrote a key and no drawing for ([9e68ddd](https://github.com/GMOD/bandage-core/commit/9e68ddd32fee4f49c1dc47f958c7a2fffb4175e1))
- The README's example reads chr6 from 160_614_797, the 0-based half-open start of the chr6:160,614,798-160,647,758 that docs/cli.md names and that @gmod/gfa-tabix's own README reads so, where it passed 160_614_798 and left out the locus's first base ([60bcd3a](https://github.com/GMOD/bandage-core/commit/60bcd3abd538986a8a88b5ed373c032e782c7a10))
- A fold step whose threshold is a number from 1 to 49 on a graph with walks is named as a fallback at its transform[i], 'walks fold to threads from 50 bp, and its threshold is 20 bp', and draws its nodes at the widths a refused fold keeps, where it folded nothing and said nothing; auto under 50 bp still draws the walks whole with no word, as a host zoomed in past its fold does. transform[].threshold's line in docs/spec.md states the 50 bp walks fold from, which no doc named ([e9da1a3](https://github.com/GMOD/bandage-core/commit/e9da1a31441ceddde796b619016b0c252c223db8))
- A data.reference or a layout.along the graph is not drawn along is named among the resolver's fallbacks with the walk it is drawn along, as a walks[].name no walk has is: a name no walk has, which fell back to the graph's first walk, and any other walk on a graph whose segments carry SN tags, as an rGFA and a walk-file cut do, which the tags place whatever the spec asks; neither said a word, so layout.along on figures/kiv2_walks.gfa.gz laid out the default. A reference no walk has on a tagged graph stays unnamed, since a host may hand over an assembly's name ([72847ef](https://github.com/GMOD/bandage-core/commit/72847efa94bb4cf45137b21acc8c1e50a90fd1e9))
- A merge step stops a chain where a walk starts or ends and where the reference does, so every walk keeps its length: a link joins a chain only where every visit to either of its nodes crosses it and both lie on the reference or both off it (graphTransform chainBreaks), where chains were found from links alone, so a 50 bp walk that began partway along one was drawn over all 200 bp of it and a node off the reference ahead of the reference's first took that node's place on it. The force layout's own merge of runs, which splits its positions back per node, is as it was ([1ce36c1](https://github.com/GMOD/bandage-core/commit/1ce36c10cece86e0e026c60797e3ff550b59462c))
- A log scale's domain starts above zero and a width range stated wide to thin is the scale reversed: the resolver measures a log domain's bottom as its field's least value above zero, a value of 0 or less draws at the bottom of the range, and the reader refuses a stated domain end of 0 or less under log and a name in the domain of a linear, log, sqrt or threshold scale, naming the path, where a log width by depth or length drew every node and link at stroke-width="NaN", range [6, 1] drew every node 6 px, and links.encoding.color by skipped under log or a linear colour scale over ["a", "b"] threw 'Cannot read properties of undefined' in the gradient ([f0f4b8e](https://github.com/GMOD/bandage-core/commit/f0f4b8eda7e5ba78f69280ed229d65b007bd5cf9))
- A transform step of a type the grammar does not have is told all three, 'takes one of "fold", "merge", "unstrand", not "folds"', and nothing of its other keys, a fold's threshold that it 'takes "auto" or a number of 0 or more' and its sites that they take "open" or a list, a node colour field is no longer offered lifted, which a colour refuses, and bandage-figure warns of a walk name no walk has in one line with the graph's walks (graphData fallbackWarnings): the step was offered merge and unstrand alone and its threshold called no key, 'Auto' was offered "auto" alone, and the walk was warned of twice ([edff284](https://github.com/GMOD/bandage-core/commit/edff2847cbae2a7a13e6a3155b43ef9266f0d979))
- FigureSvg draws the walk rows a spec's rows.show asks for under a layout that draws nodes, reading them off the graph as rows.kept and rows.sort say (walkStrip specWalkStrip, which specFigureInputs now shares), so laidOutGraph then figureSvg(graph, layout, { spec }) draws the strip bandage-figure does, where it drew none and said nothing unless handed specFigureInputs' options; a strip a host hands as walkStrip is drawn as handed, and a figure drawn at a host's view draws only that, since it draws the host's pane ([fbb6d29](https://github.com/GMOD/bandage-core/commit/fbb6d29e08aa6f746f36509e4fb0946dc023a3c1))
- A node or link colour on a threshold or ordinal scale is keyed as a chip for each class the drawing holds, up to eight, under the channel's name or legend.title as heading (graphKey classedEntries): a threshold class by its bounds, 'under 2', '2 to under 5', '5 or more', an ordinal class by its value, either by scale.names, then 'other' for what an ordinal domain leaves to unknown and 'no depth' in the invalid colour where a mark has no value, where one gradient bar ran between two of a threshold's three colours with no cut named, an ordinal scale's names read 'flanking to KIV-2 repeat', and the invalid colour most nodes took had no entry ([b7ccb62](https://github.com/GMOD/bandage-core/commit/b7ccb6265406b536f23a3ed61ff19ea3c73e5001))
- README.md stops calling gbz-base an older source of these graphs, wording added on 2026-12-09 that the format, a 2026 publication, does not bear; gfa-to-tabix and @gmod/gfa-tabix keep their place first ([13fa125](https://github.com/GMOD/bandage-core/commit/13fa125bdda82b1b24efe4cb3c8f6f6f0f56deeb))
- The build's declaration step reads a relative specifier written ./file.ts as it reads an extensionless one, naming the .js beside its declaration (build.mjs withExtension), where it threw 'cannot resolve ./index.ts' once a module whose declaration tsc writes an import into, as figureScene's is, imported by ./file.ts ([89fba12](https://github.com/GMOD/bandage-core/commit/89fba12295115ccb23aa1c829401fa8795afb34f))
- The reader runs its checks between keys on whatever parts of a spec did read, so a problem at one key hides none at another (read readableParts): a misspelt key, a wrong value or a missing one is cut out with as little of the spec as holds it, and a field the grammar does not have, a domain a scale cannot take and a transform out of order are named beside it, where any problem at a key left all of those unread until it was fixed ([8406319](https://github.com/GMOD/bandage-core/commit/840631908dbcc4af6cedb02956c086e29491b628))
- A fallback is one record on one channel, { path, code, level, stated, drew, reason } (grammar/fallbacks.ts): code a stable kebab-case word for its kind, level default for what the graph decided on a key left unset and unhonoured for a stated key the graph could not draw as stated, stated the value the spec gave and drew what was drawn in its place. A walk name no walk has is a walk-unmatched fallback like any other, so figureScene and figureData return no unmatchedWalks beside fallbacks, and bandage-figure warns of every fallback but a default by its level, where a fallback was { path, reason }, unmatched walks came back twice, as a fallback and a list of names, and the CLI looked each path up in the spec to tell a default from a stated key ([69d72c7](https://github.com/GMOD/bandage-core/commit/69d72c7ef4243aceaca0ea10a8a1f662bea0c521))
- A stated key the drawing has no use for is left out and named as a fallback of level inapplicable, never refused and never silent (grammar/inapplicable.ts): another layout mode's key (tubes and nodes.encoding.width outside a tube map, nodes.encoding.strokeWidth, a fold to auto, paths.show and deletions under one, the force engine's keys under a mode that lays the graph out itself), a key whose own part is off (sites and threads without a fold step, facet.columns and sort without a field, a facet by walk or sample with fewer than two lifted walks, rows.kept, sort, ribbons and blocks without rows.show, a hidden part's encoding), a walk named twice, a walk's colour under a shared scale, pass names where the lane is not by pass, scale.unknown off an ordinal scale, a scale bar where x is not reference bp, frame 'view' with no view and a sample table column as a figure's facet. resolveGraphSpec returns { spec, fallbacks } and no problems: the three keys it refused under the wrong mode and the two figureScene refused draw without them, where every other of these drew the same without a word ([1817854](https://github.com/GMOD/bandage-core/commit/18178549f792226c6e3d60348eb5cf1d28d6713c))
- A name that matches nothing is named as a fallback of level unhonoured wherever a key takes one, and one rule names a walk under every such key (pathAnchoring walkNamed, grammar/unmatched.ts): rows.kept and data.haplotypes that no walk bears, a facet.sort entry no panel has, data.frequencies for segments the graph does not hold, a fold step's sites span the fold made no site at, a pass number past the passes a walk makes and a gene name no gene read has, beside the walks, layout.along and data.reference named already, and a fold to 0 says it folds nothing as one under 50 bp does. EUR1#1, the start of one walk's name, means EUR1#1#ctg1 under walks[].name, layout.along, data.reference, facet.sort, rows.kept and data.haplotypes, where layout.along and facet.sort took a walk's full name alone and rows.kept none; a reference and a row still take a bare sample. Each of these drew as if unstated and said nothing ([74e7c3c](https://github.com/GMOD/bandage-core/commit/74e7c3cf4444fe8a2b9606d87c0854d9a9b8d339))
- @jbrowse/tubemap-core moves to 6.0.0 and @jbrowse/graph-fold to 4.0.0, which name the haplotypes a track stands for count where they named them freq and refuse the old word: a bundled route's track states its count and a tube's width reads field count, where tubeMapLayout handed over freq and frequency, and a linear box states only its scale's type, since core now reads that as the 100 bp a character whose domain and range were spelt out for it ([b72ffd2](https://github.com/GMOD/bandage-core/commit/b72ffd2f32f0515af03b073bc2f30cb6d8d4eaf3))
- A walk the unstrand step turns round keeps its coordinates readable: its GraphPath is marked readsFromEnd, its start, end and trimmed bp stay as stored, and every reader that places a walk's steps on its contig counts them from its end (pathAnchoring stepStarts and stepsAlongContig), where they counted from its start in step order and so mirrored it. A lifted walk's progress and colours, its passes and their bars, its walk row, a gene's bp under a turned reference, a trimmed stretch's span and a strip's hit test lie where they do without unstrand; a walk in pieces joins the ends that abut on its contig, a stretch between them marked as the walk is; and a node the walk visits twice keeps each step the visit that starts where it lies ([2c49454](https://github.com/GMOD/bandage-core/commit/2c49454e70dd663472f28a7a6de8bddb7d25a9e7))
- Agent-docs/graph-grammar.md is regrouped for someone changing the grammar, with its field and table lists generated (scripts/autogen/grammarDoc.ts, held current by grammarDoc.test.ts): each field with the keys the reader accepts it under, probed field by field through readGraphSpec, and each table figureData returns with its columns, read off a drawn graph. It gains a glossary, the order core draws a spec in with a Graphviz diagram (img/grammar_pipeline.dot), and what to touch to add a key, a host-drawn key, a field, a scheme or a fallback; its rulings sit under headings by part, one ruling a bullet, and tubemap-core's, pantubemap's and ggbandage's are headed by their repos. Corrected where the code had moved on: a site's band is siteEncoding's STEPPED_SITE and PLAIN_SITE, where sitesDrawn.ts and its Band type were named; the per-node fields are nodeInfo's columns, not the nodes table's; clearOfReference reads no spec; facet panels share one layout; a log width of 0 or less draws at the hairline; a lane's pass is -1 on no pass; transform steps run in one fixed order; an empty genes.data.names draws no genes; node, link and opacity key entries are drawn only where no walk is lifted. The hand-copied lists of data keys, host-drawn keys and fallback codes go for links to docs/spec.md and docs/cli.md, which generate them, and docs/drawing.md's classed key names legend.title as its heading ([fa4bdf6](https://github.com/GMOD/bandage-core/commit/fa4bdf69a0425517b2a8582f1ffe793453f42db1))
- Agent-docs/graph-grammar.md's marks are a generated table, each mark with the tables that hold it and what it painted (renderer/types NODE_MARKS, LINK_MARKS, ARROW_MARKS and TIP_MARKS, which the mark types are now read off, and descriptions MARK_KINDS), and grammarDoc.test.ts holds the page to name every module under src/grammar. Its glossary defines a thread as threadFold does; a shared lane colour is the one the first lifted walk off the reference states, else the reference's (resolve walkColors), where the page said the first walk's; and the ggbandage section says a spec's lists are forced with as.list(), where it named I(), and drops guides_bandage(compact, counts), which ggbandage does not have. The pipeline diagram's cluster labels no longer sit under an edge, DEVELOPING.md names the page among those pnpm autogen writes, and scale.ts's comment says a log width of 0 or less draws at the hairline ([0fc3d53](https://github.com/GMOD/bandage-core/commit/0fc3d536f359e9f0a1446fa19ef657ed06603930))
- README.md's See also groups its links: the apps that draw with bandage-core (panbandage, jbrowse-plugin-graphgenomeviewer, ggbandage), then where the graphs come from (gfa-to-tabix, @gmod/gfa-tabix, @gmod/gbz-base), then tubemap-core. The jbrowse.org pangenome tutorials link moves into the JBrowse plugin's bullet, where it had its own ([a584dde](https://github.com/GMOD/bandage-core/commit/a584dde920788540a56da24a0250a257c46e2ae1))
- README.md's See also drops @gmod/gbz-base ([4aaecb2](https://github.com/GMOD/bandage-core/commit/4aaecb2605394531d4519b47100270962fff503c))
- A node a merge step made of several lists in members the nodes it holds, as a node a fold made does, so a host finds the chain a node read went into from the graph the step returns, where it had to work the chains out again with mergeRuns and got the chains of before a merge stopped at a walk's end ([b467743](https://github.com/GMOD/bandage-core/commit/b4677431417cb1af89372ea958cc2f75c9049c77))
- A colour a spec writes as rgb() or hsl() is read token by token and held in range (grammar/scale cssAbgr): rgb(100%, 0%, 0%) is red where its percentages were read as bytes, a channel past 255 or an alpha past 1 stops at its end where it spilled into the next byte, a hue wraps, and a token that is not a number, a percentage or a hue in deg is no colour, as rgb(12abc, 3, 4), hsl(0.5turn 50% 50%) and an hsl() without its percent signs were. #rgba is read as #rgb and #rrggbbaa are ([1aaf0ee](https://github.com/GMOD/bandage-core/commit/1aaf0ee3786f33f96c3a8a5840a8ab32f0e54cfc))
- A spec may name its JSON Schema as a top-level $schema, GRAPH_SPEC_SCHEMA, for an editor to check and complete it against as it is written: docs/graph-spec.schema.json, which pnpm autogen writes from the reader's own guards through specJsonSchema (keys, types, enumerated values, number bounds, required keys and a channel's field or value, each with its description and default); the reader carries the string and reads nothing from it, and statedSpec writes none, where $schema was refused as an unknown key and no schema of the spec existed ([6e1feec](https://github.com/GMOD/bandage-core/commit/6e1feec0eee9dde4f853c4613805271fbf4c0986))
- The anchored layout is layout.mode 'anchored', the label its menu entry already had, in the reader, the types, LAYOUT_MODES, the descriptions, the docs and every test, so auto means automatic wherever the grammar says it (a fold's threshold, layout.spread, data.unabridged), and auto as a mode is refused as any value outside the list is, with 'the anchored layout, which "auto" named, is "anchored"' added, where the mode named auto was a fixed layout and force was the default ([ae0d48b](https://github.com/GMOD/bandage-core/commit/ae0d48b4cb6eccf7f0f95d35faf3fe311399d2c7))
- Bandage-figure draws a spec a host's pane wrote: a key only a host draws or reads (hover, extent, heightMode, strip.show, repeats, genes.data.hubs, data.hops, data.resolution, data.samples) is left out and named as an inapplicable fallback of code host-drawn, and a data key that picks what another kind of source reads (data.context, index or limits beside a GFA file, data.links or unabridged off a walk file, data.snarls off a gbz-base database) as source-inapplicable, each a warning that says why (cli/graphData cliFallbacks), where checkHonoured threw 'is a host's to draw (...), and bandage-figure draws no pane' and stopped the figure on every one; it stops now only where no figure can be made as asked, with no data.url, no data.region for a cut, a region past data.limits.bp or a tabix index ([032def2](https://github.com/GMOD/bandage-core/commit/032def2d2ad9b6fe11757a93b241c532793204a8))
- A channel stating neither field nor value keeps its default's field, with the scale keys it states laid over the default's, on every channel (defaults merged): nodes.encoding.strokeWidth { scale: { range: [1, 10] } } is by depth over 1 to 10 px, where it dropped depth and drew every node 10 px wide and only a node colour on an anchored graph kept its scale; a scale on a channel that maps no field is named needs-field; null turns off the two channels that can be off, a node opacity, which then fades nothing, and a site lightness, and each site channel takes its own default (siteEncodingOf), where a width stated by a field dropped the lightness with it so stating the default width changed the band, and a lightness beside a band by reaching is named needs-plain-band ([27509a7](https://github.com/GMOD/bandage-core/commit/27509a702e0725567648cb8f3f518fbe2ecbcc7f))
- GraphSpec types what the reader reads and typecheck/graphSpec.ts holds the two identical key by key, against the type the reader's guards narrow to (ReadGraphSpec): a channel is FieldOrValue, so one stating both a field and a value is a type error as it is a reader's refusal, a node width takes NODE_WIDTH_FIELDS and a link's channels LINK_COLOR_FIELDS and LINK_NUMBER_FIELDS, none of which holds lifted, which stays a column of the node and link tables and the node opacity's field alone, where the types took a field beside a value, lifted on a node width and on every link channel, and nothing held spec.ts to the reader; the rulings state each part's own keys, that no link channel takes lifted, and that a node table's column is named by a node colour or a node label, and ADR-001 is amended where it stood, each amendment saying what the text said and the ruling that superseded it: data.unabridged where it listed expand, band as tubemap-core's stat alone, what resolve.scale.color and opacity mean, and that a refusal hinting at a renamed word lifts nothing ([8b65377](https://github.com/GMOD/bandage-core/commit/8b65377bfa5c7a6628f22f1cfe007208f645d4e1))
- A node and a link take a number field haplotypes, the haplotypes whose walks pass, each counted once however often it passes (nodeWidths nodeHaplotypes and linkHaplotypes, a column of the node and edge tables too), and frequency is that count over all the graph's haplotypes, never above 1, where it was depth over them: a node of C4's repeat that 89 haplotypes pass 170 times had no field for 89 and read 191%, and drew a width by frequency nearly twice full; an AF tag or a data.frequencies entry still stands as stated; docs/spec.md's Fields table gains haplotypes, and says of depth that it counts passes, of node that it is the id, of rank that a reference walk gives one too, and of frequency what it now is ([751d828](https://github.com/GMOD/bandage-core/commit/751d828777f6056144cd1397249c1b071ea0513b))
- An exhaustiveness test holds the never-silent rule to every key the reader takes (grammar/neverSilent.test.ts): under each layout mode a figure draws, with and without a fold, lifted walks, rows and genes, and beside each scale type, a key stated off its default changes the drawing or its tables, is named by a fallback or stands in the test's table of keys quiet on purpose with its reason, and none named inapplicable changes the drawing. What it found is named, honoured or refused: a walk's scale and legend under a fold, a stated domain the resolver's own ends overrode and a walk named by a prefix on a folded graph are honoured; a node colour's scale under a lift, opacity by another field than lifted, a deletion width on lifted threads, a shared colour scale or a thread width with no lifted walk, a scale key its type does not read, a threshold scale with no cuts, a log scale over progress, a link width's legend keyed with the nodes', genes picked with none handed, a mode that cannot lay the graph out and a figure's fold to auto under 50 bp are named; labels.nodes.field by lifted is refused. Two named untruly are put right: rows.kept, sort, ribbons and blocks are no longer called not shown under walkrows, where the rows are the drawing, and a scale over a channel that draws one value says the channel has no field to map and names the value drawn, where it said the spec stated it. The list in inapplicable.ts had no such test, and each of these drew the same with no word ([5928ece](https://github.com/GMOD/bandage-core/commit/5928ece61b85b01c4e759f2a749c82ca9d5e99d2))
- Under tubes.stat 'route' every route states its count, a route of one walk 1 (tubeMapLayout tubeMapTracks), so on a log tube width a tube is never thinner than one of fewer walks: a lone walk's route stated no count, which tubemap-core draws at its invalid width, 15 px beside the 7 px of a route two walks take. The linear width, the default, draws as it did, as the layouts of five graphs under six specs that state no log width dump the same ([12a3795](https://github.com/GMOD/bandage-core/commit/12a3795bdfbbe4bf66b5a06db16d69487bbab31a))
- A test states what two P lines that differ only in a range their steps do not span should be, two walks each with its row and its lift, and that they are not yet (pathAnchoring.test.ts, test.fails): pathVisits files hg#1#ctg:1001-2000 and hg#1#ctg:5001-6000 apart, as recordWalk reads them, while walk rows and the lift group records by pathOrigin(...).name, the name less any range, so they draw one row and lifting the second is named walk-repeated. The readers that group so are some sixty calls in twenty files, a third of them in table readers handed no graph to ask, so the fix is not one helper and is left for a change of its own ([76ad279](https://github.com/GMOD/bandage-core/commit/76ad2799c57ecc6dacbf2f28f5f1d7f75ad93975))
- Graph-grammar.md and docs/spec.md say of the never-silent rule what neverSilent.test.ts holds: which keys it states, under which modes and with which of a fold, lifted walks, rows and genes, that it draws one graph, the three kinds of key quiet on purpose with each key named, and the two refusals that remain past the reader, a figure asked for a tube map or walk rows and bandage-figure with no graph to read, each kept because no other drawing would be the one asked for. They said a stated key is never silent and that past the reader nothing is refused, which no test held and several keys broke. A fold to auto is said to be named in a figure with no host, and null to turn a channel off only where a host's config can state it, which a JBrowse track's cannot ([2ab2c2c](https://github.com/GMOD/bandage-core/commit/2ab2c2c0cb9d717d539b68d3472f062be55823bf))

## [27.2.2](https://github.com/GMOD/bandage-core/compare/v27.2.1...v27.2.2) (2026-12-09)

### Documentation

- Docs/api.md is generated: each main export carries a one-line TSDoc with a @category naming its heading, and scripts/autogen/apiDoc.ts writes the tables from those and the parameter names, through TypeScript 7.1's API, so typescript moves to 7.1.0-beta. A comment an export already had stays as its TSDoc's second paragraph, which the page leaves out. The staleness test replaces the one that checked the hand-written names against the index ([434f16b](https://github.com/GMOD/bandage-core/commit/434f16b801a6f043a851d01caae59bf74b40033d))
- Docs/api.md's tables come from @jbrowse/autogen 1.2.3's api-tables, the generator this repo carried, so scripts/autogen/apiDoc.ts only names the headings and the files. An export the index does not reach is listed by file, so HOST_DRAWN follows specPaths ([7fab0db](https://github.com/GMOD/bandage-core/commit/7fab0db9f94ea68fb260741feccc74348ed37f29))

### Other Changes

- The drawing reference loses its four ASCII sketches, whose prose and Graphviz diagram already say what they drew, and takes in the walk rows and departures page, so docs/ holds five pages. Parts loaded as a length only join Placeholders, where the key and nl:i:1 notes they repeated already were ([7823d2a](https://github.com/GMOD/bandage-core/commit/7823d2a7b9a4b14693cbdc367caa47e9e097064b))
- The README's Genes section points to docs/genes.md for its worked example in place of restating its spec and reading, and cli.md drops what genes.md and DEVELOPING.md already say about genes in walk rows, gene contigs and redrawing the figures. genes.md splits its layoutLabels bullet into what it takes and what it returns ([bf1d03e](https://github.com/GMOD/bandage-core/commit/bf1d03e576f3b5747abe63d3f5e112270aaaca8a))
- Dependencies move to their latest: graph-fmmm-layout 1.1.0, graph-fold 2.2.0, tubemap-core 5.0.0, generic-filehandle2 2.7.1, oxlint 1.96.0 and tsrs 7.1.0-rc.1 ([291d1b3](https://github.com/GMOD/bandage-core/commit/291d1b324fa8c9a50487d37b581990229c49d120))
- The README's See also describes tubemap-core as the tube map layout this package draws and extends, since bandage-core imports it ([c75289b](https://github.com/GMOD/bandage-core/commit/c75289bf371bfd8baca8757a5b7fbd5930467867))
- TypeScript moves to the 7.1 release candidate, 7.1.1-rc, whose API docs/api.md is generated through, exempt from the release-age quarantine with its native binaries, whose name pattern cannot pin a version ([ee2d95f](https://github.com/GMOD/bandage-core/commit/ee2d95f19e94a5e48093d4a7abc72f05c44b523a))
- @jbrowse/autogen moves to 2.0.0, whose generators read TypeScript 7.1 ([40c0145](https://github.com/GMOD/bandage-core/commit/40c01450b5ee29d72d3334e2a1ed0bcfa7c0b053))
- The README says bandage-core reads a region of a gbz-base database as well as GFA and walk files, and docs/api.md lists openGbz and cutGbzRegion under Loading a graph, where neither mentioned the gbz-base reader the package exports ([0b637c7](https://github.com/GMOD/bandage-core/commit/0b637c78e39757a1f8e81a16ceb15972df93b52a))
- Before a version bump, scripts/claims-gate.sh packs the package and runs gfa-to-tabix's claims gate on ada with the tarball in place of the published one, on the plugin's and panbandage's routes and on jb2hubs main's page, and a red gate stops the release ([f66aaed](https://github.com/GMOD/bandage-core/commit/f66aaed61336226e64b5b27c75fdf0f000cc73ca))
- @jbrowse/graph-fold moves to 3.0.0, and each ThreadEvent carries the branch's form, so a consumer tells a walk end, a repeat, an overhang or a junction of kind other apart where kind alone said other ([ea9e451](https://github.com/GMOD/bandage-core/commit/ea9e451d0cad5beaeb596d1eb371b226ce6b2a5b))
- Four key rows say less: a short deletion's row, the off-reference chip, a haplotype in pieces and compressed lengths ([0f88c2f](https://github.com/GMOD/bandage-core/commit/0f88c2ff8a8689f02d214ee66cf4c8b8fd02ae21))
- The key drops its zoom instruction, names an off-reference chip the same with or without a fold, and says lengths are not to scale ([f8438c2](https://github.com/GMOD/bandage-core/commit/f8438c2cbffffa44f270ac0a130a35bb7dbdfb9b))
- Format the key files ([6764756](https://github.com/GMOD/bandage-core/commit/676475677c2fb8eb2c3c54b7c710020dfbc32623))
- A haplotype in pieces keeps 'here' in its key row, since the count is the window's ([c32b931](https://github.com/GMOD/bandage-core/commit/c32b931394f540d131627d2814396fcd8508a352))

## [27.2.1](https://github.com/GMOD/bandage-core/compare/v27.2.0...v27.2.1) (2026-12-07)

### Other Changes

- A walk facet's panels follow the spec's walks: facetLifts orders its lifts as walks[] names them, where it took the lift's order, which puts the reference first, so a spec that wants the reference's panel first lists it first, as tubemap-core 5.0 orders its walk panels. The lift itself still lays the reference's lane first ([d3c8e19](https://github.com/GMOD/bandage-core/commit/d3c8e194eed9bb68559e6f4f0a4fe50233f18f35))
- The thickness key writes no "0 walks" row: the thinnest row is the floor's, 1 walk or 1 to n, and the short key's range starts at 1. A circle's P line stops short of the link that closes it, which counted no pass and keyed "0 walk passes" under every lifted toxoplasma mitochondrial circle, as a node no walk steps and another haplotype's link did; they still draw as hairlines ([18f2987](https://github.com/GMOD/bandage-core/commit/18f2987a9395377c85aa7029a9fd977c651f655f))
- A node's name from labels.nodes.field goes through the room test the lengths do: ranked by node length on one lane, a name that would sit on a longer node's is not written, and one whose chip meets a placed label tries its node's middle, then a quarter of the way from either end, or is not written. layoutLabels places the names after bubble names and before genes and lengths, which keep off their chips, so in the toxoplasma figure O no longer draws over Kp ([fc024c9](https://github.com/GMOD/bandage-core/commit/fc024c938230bb23a51342413adc3f8968d39cd9))
- A gene's leader stops at the exon outline that rings its pin, at the point of the ring nearest its name, where it ran to the edge of the pin's node and through the ring: HLA-DRB5's short leader at the MHC aimed past its exons at the DRB4 node below, which read as DRB5's. exonOutlinePieces gives a host a gene's outlines as reached as exonStretches draws them, from the same halfWidthPx, lift and folded nodes, for geneLeader's new outline argument; a gene with no outline round its pin keeps its leader to the node's edge. The figure, figureData and the label layout's own leaders end there ([3df98d6](https://github.com/GMOD/bandage-core/commit/3df98d6cdcae8e208f030a1088df0883f19a492f))
- A test that a gene on data.reference is named and outlined on its own reference whichever walk layout.along lays the nodes out along. No label path keys genes off along: circle9's coxIII goes unnamed in pantubemap's 400 by 280 px along panels because every spot within its stack's reach lies over another node or over coxIII's own whole outline, as the near-only rule for gene names leaves it, and its 900 by 720 px panel names it ([040b0eb](https://github.com/GMOD/bandage-core/commit/040b0ebc30b3e1f2b1e17669a61583105ed721c8))
- A node's name from labels.nodes.field is not dropped for room: one with no free spot along its node stands beside the node's middle as a gene's name does, near it or nowhere, off other nodes, on a short leader that pays for each leader it crosses, so J's name no longer hides under Kp's in pantubemap's toxoplasma gene map. Names are placed before genes and every length, so no length covers one. labels.lengths.show false writes no loop's length, as it writes no node's, and leaves a loop its share alone, as it leaves a skip; labels.loops.show still turns a loop's label off whole ([d9139ab](https://github.com/GMOD/bandage-core/commit/d9139ab6ab4c0b67398d63247a59155bd6d4a077))
- A gene's leader ends on its exon outlines wherever they reach within a name's drop of its pin, not only on a ring round the pin itself: HLA-DRB5's pin lies in an intron beside its exon rings, so its leader now leans to the nearer ring and stops there, where it ran straight down past them at the DRB4 node below. Outlines further off leave the leader at the pin's node ([ab0aa8d](https://github.com/GMOD/bandage-core/commit/ab0aa8d815a1aac5a501fcfbe1b637e95a0b68ca))

## [27.2.0](https://github.com/GMOD/bandage-core/compare/v27.1.0...v27.2.0) (2026-12-07)

### Other Changes

- A lifted walk that is a circle, one whole record whose last step a link joins back to its first, draws that closing step: its lane runs from its last node round to its first, on the threads of those passes where it passes a node twice, so a circular molecule such as a mitochondrial genome is drawn closed. A walk cut from its contig, or starting partway along it, is drawn open as before. ([75696de](https://github.com/GMOD/bandage-core/commit/75696de1d88be911cf5e84696bfe2fb0db69803f))
- A gene on the reference lands on every pass the reference makes through a node, each read the way that pass reads the node, where it landed on the first pass alone: on a walk that passes a node twice, the gene's exons outline the node at each pass they lie on, and its coverage counts them all, so coxIII on the Toxoplasma circle Circ2_Circ3 is drawn whole. ([bccc9e5](https://github.com/GMOD/bandage-core/commit/bccc9e563d129a0279d5910c0ee8424de8e836fc))
- Layout.along moves nodes only: a spec's layout follows the walk it names, and its reference, genes, colours and key stay data.reference's, where along also made its walk the reference. Specs that differ only in their reference or genes but state one along share one layout, so a panel per circle, each pinning its genes on its own walk, draws one map. ([a9ba2ca](https://github.com/GMOD/bandage-core/commit/a9ba2ca37606ce56da1d0f8e8b176023e4120423))
- Nodes can be named from a table: data.nodes.url names a TSV whose header starts node, a row per node by its segment name, and each other column becomes a node field. labels.nodes.field writes each node that field on it, as a column of names such as a node-labels.tsv's label, or a field of the grammar's such as node or length, on a white chip at the middle of the node; a node with no value goes unnamed. A column is a field any node channel may name, so nodes.encoding.color.field takes one too, as an ordinal scale. The reader takes a column only where data.nodes is stated, and a column no node has falls back to unset with a note saying so. bandage-figure reads the table, ggbandage hands it to laidOutGraph, and figure tables carry the names as labels of kind name. ([c73eff6](https://github.com/GMOD/bandage-core/commit/c73eff6632547ad5a885a249d86ce2f57b1c3894))

## [27.1.0](https://github.com/GMOD/bandage-core/compare/v27.0.0...v27.1.0) (2026-12-07)

### Other Changes

- A crowded drawing writes a length only on the node, loop or skip it names, biggest event first and the same at every zoom, where it stood lengths off their marks on leaders, a dozen or more around one loop as at GSTM1, C4 and a 54 kb insertion: a skip drawn as an arch writes the reference bp it leaves out, `18.1 kb`, with its share where shares show; on a row layout an insertion drawn as a stub writes its length just past its tip; lengths rank by the bp of their event, a node or loop ahead of a skip of the same bp, then nearness to the drawing's middle; a length is dropped where one ranked above it lies within half its width, on rows where their boxes overlap, so zooming in only adds lengths; a loop's length stands for the nodes it runs along; gene names take their room before any length, a placeholder's too; and no length is rationed by the pane's area ([875af4f](https://github.com/GMOD/bandage-core/commit/875af4f1e576d35134bd5bb3c42eeeab48cb7d58))
- A gene's leader no longer runs along or within 2 px of another name's chip unless both leaders run to one point, where HPRC's HLA-DRB4 led down past HLA-DRB5's corner to a node beside DRB5's allele, so the node read as DRB5's; a name with no clear spot moves along its row or stacks instead. ([ff06790](https://github.com/GMOD/bandage-core/commit/ff06790d977392b51ab5a0ad01429d2a0d4d1378))

  - 26.0.3 let any leader run along a chip's edge, meant for names stacked on one point; the rule now holds only where the two leaders end within 4 px of each other, whichever of the two is placed first
  - A chip without a leader, a bubble's name or a length, keeps the same 2 px from every leader
- The key's line under the gene outline shows only where a deeper zoom names genes the pane leaves unnamed, so a key with every gene named keeps no blank line, as worm's glc-1 and fly's Chkov1 did, and genes are counted only where the pane draws their pins, so fly's Strn-Mlck threads no longer say "2 of 3 genes named; zoom in for the rest" for a gene whose pin lies off the layout's end. ([09a7576](https://github.com/GMOD/bandage-core/commit/09a7576d1b512ac78b8a8a86f852611f5159881f))

  - `genesNamed` gains `deeper`, the genes the room test leaves for a deeper zoom, which it knows before any name is placed; `genesForDeeperZoom(source)` gives that count without placing a label, so a host that sizes its pane by the key reserves the line only where it will be filled, and the key's height never waits on placement
  - In the app the line reads `8 of 9 genes named; zoom in for the rest` only where `deeper` is above 0; a gene no spot by its pin takes is counted but draws no advice to zoom. In print the line counts every gene left unnamed, as before
  - A gene the pane shows only past its pin, at the nearest drawn point of it, is counted where it is named and not otherwise
- A skip writes no bp where lengths are turned off, and its share alone where shares show, where panbandage's KIV-2 kept a skip's "22.2 kb" with View → Node lengths off. ([3f3c3f5](https://github.com/GMOD/bandage-core/commit/3f3c3f5d98c4a41a4ce6a2963952d48f17b86842))

  - layoutLabels reads `labels.lengths.show` from its source's spec labels, as it reads `labels.loops.show`, defaulting to LABEL_DEFAULTS.nodeLengths; a host that turns lengths off passes it there as well as to labelledNodeLengths
  - skipLabelCandidates takes `lengths`

## [27.0.0](https://github.com/GMOD/bandage-core/compare/v26.1.2...v27.0.0) (2026-12-07)

### Other Changes

- Every GFA loads through one route, its tables read by @gmod/gfa 1.1: S, L, P and W lines, GFA2's S and E lines, and the S tags a drawing reads (SN/SO/SR, a stated depth from dp/DP/RC/FC/KC, AF, SM, mv and nl), where P lines, those tags, GFA2 records and a segment declared twice used to fall back to parseGFA and convertGFAToGraph, which are gone. A P line's range is read as gfa-to-tabix reads it, with @gmod/gfa's pathRange. All 31 GFA fixtures of bandage-core, BandageJS and the JBrowse plugin built the same Graph by both routes before the old one was removed, and a load of kiv2_all.gfa written as P lines takes 1.35 s where it took 9.1 s. loadGraph takes a GFA as bytes as well as text, so a file larger than a string can hold reads; gfaGraph(source, name) is the Graph a GFA stands for, and gfaTables always returns tables, a GfaTables that adds the stated columns to GraphTables, which stays the same as @gmod/gfa-tabix's. A P line whose body is * and a W body that starts with no step now state no path, and graphTablesGFA writes an unstated walk end as * rather than -1, which read back as stated ([3c59518](https://github.com/GMOD/bandage-core/commit/3c595180bf97799e837f850c2601be03219d95e9))
- Ask for @gmod/gfa-tabix 13.2.4, the reader the JBrowse plugin already takes, so a consumer gets one copy of its wording ([99ccab1](https://github.com/GMOD/bandage-core/commit/99ccab187fc3285b09788d2a0a7bb7a7e15872d2))
- Wrap a layout-lab README line as the formatter asks ([d3a6336](https://github.com/GMOD/bandage-core/commit/d3a6336bcfbf7a8fed2a3843288b238199c4aa83))

## [26.1.2](https://github.com/GMOD/bandage-core/compare/v26.1.1...v26.1.2) (2026-12-07)

### Other Changes

- A folded tube map draws one box for the walks that take the same detour between the same two points of the reference, even where their copies differ by variants under the fold threshold, so C4's six carriers of the 32.7 kb copy run through one box instead of six. ([04e338e](https://github.com/GMOD/bandage-core/commit/04e338ecec4a6bfb13cead5f5d73f46dc0ec0687))

  Two detours share a box when the steps both take, in order and on the same strand, leave every stretch between them, and between them and either end, under the threshold on both sides, as the fold already judges a walk against the reference. The box lists every carrier's nodes, and where the carriers' lengths differ it carries their least and most, which its caption gives as a range, or as one length where they round alike.
- A test proves a box whose carriers' small differences add up to the threshold or more is captioned with their range of lengths. ([cbc7cb5](https://github.com/GMOD/bandage-core/commit/cbc7cb5e44224bfeec1b45ae878bebb50698c51b))

## [26.1.1](https://github.com/GMOD/bandage-core/compare/v26.1.0...v26.1.1) (2026-12-07)

### Other Changes

- A tube map on its own axis fits its width to the pane and keeps its tubes at their pixel width, as the tube map on the reference does, where it fitted both axes at one scale and a wide map such as C4 with 8 samples drew as a hairline; a stack of tubes taller than the pane squeezes to fit its height on either axis. ([4e069cb](https://github.com/GMOD/bandage-core/commit/4e069cba4c7662eb9a0c63a60eb9a225852d25cf))

## [26.1.0](https://github.com/GMOD/bandage-core/compare/v26.0.3...v26.1.0) (2026-12-07)

### Other Changes

- Checking whether nodes hide a link stops at a sample once it lies on a node under another lane, and compares squared distances, so the check costs a drawing with many long links a fraction of what it did. ([64c82ca](https://github.com/GMOD/bandage-core/commit/64c82ca5ad367c4f4165777dbf58819ee1b62444))
- A lifted walk that leaves the reference for a twentieth of the region or more gives its flat lane up there, so the lanes left close up in their order and its arm carries its lane along its own middle, where every walk kept its lane across the whole band and the walks that left opened a blank space between the band and their arms; a walk away for less keeps its place, so a site's alleles move no lane. An exon's outline reaches as far as the lanes on its node, where it reached as far as every lifted walk's. ([6437d06](https://github.com/GMOD/bandage-core/commit/6437d06354dffb831dc81aad99343d92782c369c))
- Where lifted walks' flat lanes close up, a lane leaves a fork where it was and glides over a fixed screen length of the narrower stretch, where it eased across whole segments centred on the joint and wobbled where departures overlapped; no lane changes place and back for a stretch shorter than the ease; a gap between a walk's records, or its start or end inside the region, keeps its lane as a short departure does, where the other lanes pinched; an arm node one walk reaches by a short arm and another by a long one lays its lanes side by side, where they overlapped; and an exon's outline clears the lanes a wider neighbour eases onto its node. ([36d7c5a](https://github.com/GMOD/bandage-core/commit/36d7c5aa1caf930a0a29ba45edddcdf8ad57cf88))
- A crowded drawing names genes beside their pins only, thinned evenly and the same at every zoom, where it named every gene somewhere, many far off on long leaders: names rank by a host's highlight, then exon bp drawn, gene length, nearness to the cut's middle and name; a name is kept where at most one name ranked above lies within half its width, genes no zoom would part are named once with a count (`CFH +4`), and the key says `8 of 20 genes named; zoom in for the rest`, in print `8 of 20 genes named` ([9d9433e](https://github.com/GMOD/bandage-core/commit/9d9433e7f1c5d20a7991813e72e62def3cd6c954))

  - layoutLabels takes `highlighted: { genes, regions }`, whose genes skip the room test, and returns `genesNamed`; graphKey takes `genesNamed` (or 'reserved') and writes genesNamedText under the gene outline, by its medium
  - LabelCandidate.near keeps a label within its stack's reach of its pin or drops it
  - A gene whose one exon is its whole span counts no exon bp in the ranking

## [26.0.3](https://github.com/GMOD/bandage-core/compare/v26.0.2...v26.0.3) (2026-12-07)

### Other Changes

- A gene's name keeps off a skip's arch as it keeps off a node, and a short way off a plain link, where it covered them, as insH21 hid the dashed arch skipping it in pggb's E. coli tier; no name stands where its leader would pass under another name or its chip over another's leader, where HLA-DRB5 stacked on HLA-DRB4's name with its leader behind DRB4's chip; and each leader a name's own would cross costs it 80 px, so a dense track's leaders fan across each other far less ([604cb11](https://github.com/GMOD/bandage-core/commit/604cb11b2d116cca77620150a9f96bc7f151cfd6))

  - inkCoverUnderBox(batch, graph, transform), which replaces threadsUnderBox, says the worst a box covers of the links and lifted threads: none, link, along, parting or skip, a skip counting as an arch only where it is drawn long enough for dashes; links are indexed by their bounds once a batch and zoom octave and flattened only where a box meets them
  - LabelCandidate.leader gives the line a label's leader runs; TakeBox takes and checks it, refusing a leader across another label and a label across another leader, and counts the leaders a line would cross. Gene, pass and stacked length labels register their leaders
  - A name standing within its own stack's reach of its pin, though off its rows, no longer spends the pane's ration of names standing apart, so the C. elegans loop names Y48A6C.7 again
- Revert the gene-label leader and link-cost change (604cb11): with it the plugin's CFH cut named 8 of its 11 genes and panbandage's rGFA locate test lost its gene name, so main goes back to 26.0.2's labels until the fix keeps them ([e4fa3e8](https://github.com/GMOD/bandage-core/commit/e4fa3e8d0620d27de05ed41fffeee6e0ea2dd15b))
- A gene's name keeps off a skip's arch as it keeps off a node, and a short way off a plain link, where it covered them, as insH21 hid the dashed arch skipping it in pggb's E. coli tier; no name stands where its leader would pass under another name or its chip over another's leader, where HLA-DRB5 stacked on HLA-DRB4's name with its leader behind DRB4's chip; and each leader a name's own would cross costs it 80 px, so a dense track's leaders fan across each other far less ([4915528](https://github.com/GMOD/bandage-core/commit/4915528c12f95ae0bb14daa2d1c263ced95124c0))

  - inkCoverUnderBox(batch, graph, transform), which replaces threadsUnderBox, says the worst a box covers of the links and lifted threads: none, link, along, parting or skip, a skip counting as an arch only where it is drawn long enough for dashes; links are indexed by their bounds once a batch and zoom octave and flattened only where a box meets them
  - LabelCandidate.leader gives the line a label's leader runs; TakeBox takes and checks it and counts the leaders a line would cross. A leader may still run along a chip's edge, under a label standing over the point it runs to, or under a name whose leader runs to the same point, so the plugin's CFH cut names all its genes and panbandage keeps LPA's name, which 604cb11 dropped. Gene, pass and stacked length labels register their leaders
  - A name standing within its own stack's reach of its pin, though off its rows, no longer spends the pane's ration of names standing apart, so the C. elegans loop names Y48A6C.7 again

## [26.0.2](https://github.com/GMOD/bandage-core/compare/v26.0.1...v26.0.2) (2026-12-07)

### Other Changes

- Lifted walks' lanes on a node pack side by side, so where a walk leaves the reference for an arm of its own the walks that stay close up and its arm runs a lane's gap beside their band, where each walk kept a fixed lane across every node and the empty lanes of the walks that left opened a blank space between the band and the arm; an exon's outline hugs the lanes on its node, and a force layout told which walks are shown pushes an arm that would touch the band out to a lane's gap clear of it, on the side its walks' lanes run, without running the engine again. ([2fb8e45](https://github.com/GMOD/bandage-core/commit/2fb8e45ccc62608dafd18dea5c701617519d9dd2))
- Every caller asking a force layout of the same settings and walks shown holds the same promise again, so the JBrowse plugin tells a run it already holds and aborts only the ones no live layout waits on, where each call handed back a promise of its own since the layout learned which walks are shown. ([a93209d](https://github.com/GMOD/bandage-core/commit/a93209dd612d876ee183e2574c04c4fd6f524747))
- Checking whether nodes hide a link stops at a sample once it lies on a node under another lane, and compares squared distances, so a drawing whose arms now lie a lane's gap off the band, with more links long enough to check, draws KIV-2 with every haplotype about as fast as before, where the check took most of a second more. ([4a4e757](https://github.com/GMOD/bandage-core/commit/4a4e75772049c7ab199e48689e6d1255f89d0175))
- Lifted walks' lanes keep one slot each across the band again, and the force layout no longer pushes arms clear of it, as in 26.0.1: the packing and the push are taken back for a redesign, since the push crossed a middle walk's arm over the outer lanes and boxed short alleles, and packing alone shifted every lane at each dense SNP ([b5c7ba3](https://github.com/GMOD/bandage-core/commit/b5c7ba3b1f1d36db8250dce6d3c2e2c429a849c5))

  This reverts 2fb8e45, a93209d and 4a4e757.
- Read walk files with @gmod/gfa-tabix 13.2.2, whose cut calls a hollow walk too large only on evidence from the read itself, so a walk its shared estimate called too large is offered a Load, and whose details sentences read Only the length of this stretch has been read so far. and Read alone, this haplotype may fit here. ([ecba73f](https://github.com/GMOD/bandage-core/commit/ecba73fd056ecaa7b00e459a1fd48dc34cc1c899))

  - No export of `@jbrowse/bandage-core` or `@jbrowse/bandage-core/abridgedKey`
    is added, removed or changed in signature
  - `hollowDetailsBodyText('loadable')` and `hollowDetailsBodyText('crowded')`,
    re-exported from the reader, return its new sentences
  - A walk displaced by a named Load is `'crowded'`, where it was `'loadable'`,
    and under `'none'` or `{ only }` a walk too large for a node limit is
    `'loadable'` until a Load of it comes back `'tooLarge'`
  - The reader takes generic-filehandle2 2.7.1 or later

## [26.0.1](https://github.com/GMOD/bandage-core/compare/v26.0.0...v26.0.1) (2026-12-06)

### Other Changes

- The key's hollow row says only length only: sequence not read where the cut's hollow walks differ in why they are hollow, the sentence that is true of every mark and the one a figure already takes, where one walk too large beside ninety a load can read keyed length only: too large to read here; and walk files are read with @gmod/gfa-tabix 13.1.0, whose loadable, crowded and per-walk advice keep to the node limits ([a0f4bca](https://github.com/GMOD/bandage-core/commit/a0f4bcac4284ccbdbfddbb06affff7aaa3601e07))

  - Changed: `abridgedKeyText(abridged?, medium = 'app')` words a status only
    where every hollow walk of the cut has it: `sequence not read yet` where
    all are loadable, `not read, to make room for the others` where all are
    crowded, `too large to read here` where all are too large, and `sequence
    could not be read` where all failed. Any mix, in the app medium as in
    print, is `length only: sequence not read`. A cut with no hollow walk
    still keys `sequence not read yet`
  - Unchanged: `hollowStatusOf(abridged)` merges a list of walks to one status
    as the reader's `hollowByHaplotype` merges a haplotype's, for a list's
    entry such as a name asked for. The key no longer uses it
  - No export is added or removed, and 13.1.0 changes no exported name or type

## [26.0.0](https://github.com/GMOD/bandage-core/compare/v25.0.0...v26.0.0) (2026-12-06)

### Documentation

- Docs/genes.md's limit on genes staying on the reference says a host that draws each haplotype's own gene track, as the JBrowse plugin does in its walk rows and lanes, can get such tracks by lifting the reference's genes onto each assembly with Liftoff, that JBrowse's C. elegans pangenome tutorial colours each of its 39 strains' lifted genes by identity to the reference gene, and that a lifted gene is the reference's model placed on the strain, so a gene the strain has and the reference lacks is not among them ([9ca83e4](https://github.com/GMOD/bandage-core/commit/9ca83e4a892f1e08208244629b297df981f1dc24))

### Other Changes

- Read walk files with @gmod/gfa-tabix 13.0.0, whose cut says a walk left length only to make room for the walks read in full is crowded, where it said too large: the key's hollow row words one status for the cut's hollow walks, merged as the reader merges a haplotype's, so a cut whose hollow walks are crowded reads length only: not read, to make room for the others; a hollow node's hover says so of a crowded walk; and bandage-figure names the haplotypes missed for room in a sentence of their own, G stays length only to make room for the haplotypes read in full. Read fewer haplotypes in full. ([8dbcb1a](https://github.com/GMOD/bandage-core/commit/8dbcb1a92203dac9588ad9b78a21b9a092641e98))

  Every name below is exported from `@jbrowse/bandage-core` and from
  `@jbrowse/bandage-core/abridgedKey`.

  Removed:

  - `HOLLOW_DETAILS_BODY_TEXT`: use `hollowDetailsBodyText(status)`, whose
    `'loadable'` text is the constant's, with a sentence of its own for
    `'crowded'`, `'tooLarge'` and `'failed'`

  Changed:

  - `WalkStatus` and `HollowStatus` have `'crowded'`: the read left the walk
    hollow to make room for the walks it read in full, and read alone it
    likely fits. A crowded walk has no `advice`, naming it is likely to read
    it, and code that handles each status needs the case
  - `hollowByHaplotype(abridged)` gives a haplotype `'crowded'` where one of
    its walks is and none is `'tooLarge'`
  - `abridgedKeyText(abridged?, medium = 'app')` words
    `hollowStatusOf(abridged)`, the reader's merge over every hollow walk of
    the cut: `'failed'` where every one is, `'loadable'` where every one is,
    `'crowded'` where one is and none is `'tooLarge'`, and `'tooLarge'`
    otherwise. A cut with a walk too large beside ones a load can read now
    keys `length only: too large to read here`, where any loadable walk made
    it `length only: sequence not read yet`. A cut with no hollow walk, and no
    `abridged`, still keys `sequence not read yet`
  - `placeholderHoverText(node, abridged?, medium = 'app')` says
    `not read, to make room for the others` of a crowded walk
  - `hollowKeyText`, `hollowHoverText`, `hollowDetailsTitleText` and
    `askedForText(label, 'crowded')` word `'crowded'`; `askedForText` gives
    `IAI39#1 (no room beside the others)`
  - `missedText`, `missedErrorText` and `missedAdviceText` name the walks
    missed for their size and those missed for room in sentences of their own,
    each with its advice, and `abridged.advice` counts the `'tooLarge'` walks
    alone
  - `unmatchedText` takes its example names from the first walk by name, so a
    host need not sort the walks or pin one

  Added:

  - `hollowDetailsBodyText(status)`
  - `hollowTotalText(bp, status, medium = 'app')`: a haplotype's hollow bp
    summed over its stretches, `106 kb not read yet across the region`
  - `crowdedHereText(label)`: `IAI39#1 was not read here, to make room for
    the others`
  - `CROWDED_ADVICE_TEXT`: `Read fewer haplotypes in full to read it.`
  - `hollowStatusOf(abridged)`: the one status of a cut's hollow walks, or of
    any list of walks given as `{ walks }`, undefined where none is hollow

  Unchanged in name and signature: `abridgedCountText`, `hollowWalkOf`,
  `unabridgedOf`, `hollowWalks`, `missedWalks`, `displacedSince`,
  `readUnabridged`, every other text function and constant, and the types
  but `WalkStatus` and `HollowStatus`. bandage-figure and `unabridgedRefusal`
  of `cli/graphData` take the reader's sentences as they did.

  img/figure_kiv2_genes.svg is drawn again from its spec, so its key has no
  `link` row, which 25.0.0 took out of the key. The other three figures under
  img/ draw as they did.

## [25.0.0](https://github.com/GMOD/bandage-core/compare/v24.0.2...v25.0.0) (2026-12-06)

### Documentation

- Docs/genes.md's limit on genes staying on the reference says how to give a haplotype genes: lift the reference's onto its assembly with Liftoff, as JBrowse's C. elegans pangenome tutorial does for 39 strains, and pass them from code with each refName set to that haplotype's walk ([02ddef1](https://github.com/GMOD/bandage-core/commit/02ddef1790a77e68d39d745c6d5010a7a3bf5a55))

### Other Changes

- A gene's name keeps off every walk's thread, standing beside the threads with a leader to its pin, where it sat on them, as pha-1 sat on QX1211's thread where it leaves the other C. elegans strains; where no spot on the pane is clear of threads it covers those running together along its own reference rather than one parting from them ([a15d85b](https://github.com/GMOD/bandage-core/commit/a15d85bca00bdaf9a2288c7bdcbafcfa5d34c5f5))
- The graph key's marks read apart at a glance: a skip is keyed as its own stroke drawn from the end of a grey reference node over a second to a third, arched, dashed or plain as the drawing draws it, with the words deletion from GRCh38 chr6 and short deletion from GRCh38 chr6 where it said skips GRCh38 chr6 sequence and short skip; a line end is keyed as the drawing's line and tip leaving a grey node, continues outside the region, where a bare arrow said leads to sequence outside the loaded region; and a plain link has no key line, where a short dash said link ([26bc5de](https://github.com/GMOD/bandage-core/commit/26bc5deeebb67b975dd4f101050885c94bceab80))

  - Breaking: GraphKeySwatch's 'line' is a plain stroke alone, `{ kind:
    'line'; ink }`; a skip's swatch is `{ kind: 'skip'; ink; stroke: 'arch' |
    'dashed' | 'plain' }`; the 'links' section is gone; SHORT_SKIP_KEY is
    shortDeletionKey(reference); lineEndSwatch and LINE_END_SWATCH_HALF_WIDTH
    are gone
  - keyMotif(swatch) gives a skip's or line end's grey node blocks and strokes
    in css px about the line's middle, and motifPath a stroke as SVG path data,
    so every key paints one definition; figureSvg draws from them
  - figureData's graph key loses `dashed` and `arch` and gains `stroke` and
    `motifWidth`; meta.graphKeyMarks lists each motif's blocks and strokes a
    row a point for a reader such as ggbandage
- A skip's key row draws the arch the drawing paints, solid or dashed, over three reference nodes coloured at successive places on the position ramp where the key has one, so the nodes read as places on the reference with the middle one skipped, where the short skip's row drew a straight line through three grey blocks; with dashed and short skips drawn the one row says deletion from GRCh38 chr1, solid where too short to dash, where a second row said short deletion; under a lift the nodes fade with the arch, which they outshone; and the deletion thickness rows say deletion of 12 kb and deletion depth 3, where they said skips 12 kb and skip depth 3 ([e1b69bc](https://github.com/GMOD/bandage-core/commit/e1b69bcbd0f6aceda237ae561f2033b4acdc448e))

  - deletionHoverText(bp, reference) writes a skip's hover in the key's
    words, deletion of 1,839 bp from GRCh38 chr5, for every host
  - The skip swatch is `{ kind: 'skip'; ink; dashed; nodes }` and the line
    end's `{ kind: 'lineEnd'; ink; node }`; isMotifSwatch tells them from the
    rest, and motifSvg writes a motif as the SVG every key draws; figureData's
    graph key loses `stroke`
  - The arch is lower and wider and dashes at 3 px as the drawing does
  - ends.show is described as a tip where a line's sequence continues outside
    the region, in the key's words
- A gene's name over lifted walks' threads stands at its cheapest free spot, a short way off to clear threads running along its reference and any way off one parting from them, where it stood off every thread at any distance; a dense gene track over a wide band is thinned to the pane's ration of names standing apart again, where every name stood apart on a leader; and a pan reads the threads from one index a batch in layout units, where it rebuilt it each frame ([19b55ac](https://github.com/GMOD/bandage-core/commit/19b55ac024c02f5fbdf3482393f4e7f36749df17))

  - placeLabels ranks each spot by its distance plus the candidate's cost (LabelCandidate.cost, UNFIT for a spot taken only for want of another), in one nearest-first pass in the stack and one across the pane; `fits` and `nearly` are gone, and TakeBox has a non-taking `free`
  - threadsUnderBox(batch, graph, transform) says what a box covers of the lifted walks' threads, none, along or parting: along on a reference node of the gene's refName or a link between two that neither skips nor turns
  - Measured, 2,000 nodes by 39 threads and 40 genes, median layoutLabels per pan frame: 0.9 ms before a15d85b, 31 ms at it, 4.5 ms now; a plain graph of 40 genes over 50 parallel nodes places as before a15d85b

## [24.0.2](https://github.com/GMOD/bandage-core/compare/v24.0.1...v24.0.2) (2026-12-06)

### Other Changes

- Read walk files with @gmod/gfa-tabix 12.2.0, whose cut says of each abridged walk how much of its hollow bp lies on its fragments: an AbridgedWalk and a HollowStretch have fragmentBp, which the walks built by hand in the tests now state ([68aa70e](https://github.com/GMOD/bandage-core/commit/68aa70e24bc51811f67bc7aaa84134f7135e5698))

  - 12.2.0 exports no new function, constant or type, so the index and
    `@jbrowse/bandage-core/abridgedKey` export what they did; `AbridgedWalk`
    and `HollowStretch`, re-exported from the reader, gain `fragmentBp`
  - bandage-figure passes `data.limits.nodes` as the reader's `nodeLimit`
    alone, as before, and not as `unabridgedNodeLimit`. The key is the most
    nodes a cut reads before it stops, and a figure over it is refused. Under
    `nodeLimit` a cut already reads fewer walks in full to stay within it and
    is refused only where it is too large with none. `unabridgedNodeLimit`
    never refuses and counts placeholders too, so it would turn the same
    number into a quiet change of which haplotypes a figure draws as length
    only

## [24.0.1](https://github.com/GMOD/bandage-core/compare/v24.0.0...v24.0.1) (2026-12-06)

### Other Changes

- Read walk files with @gmod/gfa-tabix 12.1.0 and re-export its unmatchedText: bandage-figure stops on a name under data.unabridged that matches no haplotype with the reader's sentence, No haplotype over chr6:160614797-160647758 matches "NOSUCH" in unabridged: name each by sample ("HG002"), haplotype ("HG002#1") or sequence ("HG002#1#chr6"), where it wrote its own ([c6765a0](https://github.com/GMOD/bandage-core/commit/c6765a0db65a281f230e7d79ba5b855c452b070a))

  - Added to `@jbrowse/bandage-core` and `@jbrowse/bandage-core/abridgedKey`:
    `unmatchedText(abridged, medium?, region?)`, which is undefined where every
    name matched. 12.1.0 exports no new type
  - `unabridgedRefusal(abridged, region)` of `cli/graphData` takes the region
    as the spec writes it, where it took the graph's name
  - The reader's new cut option `unabridgedNodeLimit` comes with the dependency
    and is a host's to pass; bandage-figure passes `data.limits.nodes` as
    `nodeLimit`, as before

## [24.0.0](https://github.com/GMOD/bandage-core/compare/v23.0.0...v24.0.0) (2026-12-06)

### Other Changes

- The docs have a Genes page, docs/genes.md, that says how a GFF3, GTF or BED file named under genes.data adds gold exon outlines and named pins to a graph, a box per gene to the walk rows' reference row and gene rows to a host's tube map, how the file's contig names are matched and when genes.data.contigs is needed, how a gene's name is chosen and what genes.data.names keeps, which keys bandage-figure reads and which only a host does, and what is not offered; figures/kiv2_genes.json draws LPA's exons on the KIV-2 graph from the RefSeq GFF3 on jbrowse.org as img/figure_kiv2_genes.svg, which the README shows under a new Genes section. The API table lists backboneGenes, genesFromText, namedGenePins, exonStretches and the tube map's gene exports, and the spec and CLI pages name GTF and gzipped files and link to the page. genes.data.names now also narrows the genes bandage-figure boxes on the reference walk row, where it narrowed the graph's pins alone ([c6051f1](https://github.com/GMOD/bandage-core/commit/c6051f1335e7e5f3caf9f5acb96715d8358448fc))
- Read walk files with @gmod/gfa-tabix 12.0.0 and take its names: a cut's abridged is one entry a walk with a status, data.unabridged takes "auto", "all", "none", a list of names or { "only": [names] } where it took true and false, the reader's text comes from @gmod/gfa-tabix/text and is re-exported with hollowWalks, missedWalks, hollowByHaplotype and the new types, bandage-figure takes --unabridged and stops itself on a walk asked for that stayed length only or a name that matches no haplotype, and genes.data.format.type takes "gtf" ([71c4798](https://github.com/GMOD/bandage-core/commit/71c4798259aabf1d19b2b410f149ea561e354547))

  Every name below is exported from `@jbrowse/bandage-core` and from
  `@jbrowse/bandage-core/abridgedKey` unless it says otherwise.

  Removed, with what takes its place:

  - `hollowHaplotypes(abridged)`: `hollowByHaplotype(abridged)`, whose rows are
    `{ haplotype, bp, status, walks }`
  - types `HollowWalk` and `HollowReason`: `AbridgedWalk` and `HollowStatus`. A
    hollow walk's `loadable` and `reason` are its `status`: `'loadable'`,
    `'tooLarge'` (was `reason: 'size'`) or `'failed'` (was `reason: 'unread'`)
  - types `MissedWalks` and `MissedName`: `missedWalks(abridged)` lists the walks
    asked for that stayed hollow, each with `requestedAs`
  - `abridged.hollow`, `abridged.inFull`, `abridged.unread`,
    `abridged.hollowHaplotypes` and `abridged.missed`: `hollowWalks(abridged)`,
    `abridged.replay.read`, the walks of `status: 'failed'`,
    `hollowByHaplotype(abridged).length`, and `missedWalks(abridged)` with
    `abridged.advice` (`fitsBp`, `zoomHelps`) and `abridged.requested`
  - `true` and `false` under `data.unabridged`, in the `GraphData` type and in
    the spec reader, which refuses them: `"all"` and `"none"`

  Changed:

  - `abridgedKeyText(abridged?, medium = 'app')` and
    `abridgedCountText(abridged)` read `abridged.walks`; `KeyedAbridged` is
    `Pick<AbridgedCut, 'walks' | 'haplotypes'>`, the type `graphKey`,
    `figureSvg` and `figureData` take as `abridged`, and `walkRowsKey` takes
    `Pick<AbridgedCut, 'walks'>`
  - `hollowWalkOf(abridged, name)` takes the cut's `abridged`, where it took
    `abridged.hollow`, and returns the hollow `AbridgedWalk` of that name or
    haplotype
  - `placeholderHoverText(node, abridged?, medium = 'app')` takes the cut's
    `abridged`, where it took `abridged.hollow`, and a medium: `'print'` says
    `not read`, with no "yet", for a GFA file's length-only node and for a figure
  - `unabridgedOf(data)` returns `'auto' | 'all' | 'none' | string[] |
    { only: string[] }`, and `GraphData['unabridged']` is the reader's
    `Unabridged`
  - `hollowKeyText(medium, status)`, `hollowHoverText(label, bp, status,
    medium?)` and `hollowDetailsTitleText(label, bp, status)` take a
    `HollowStatus`, where they took `loadable` and `reason`;
    `askedForText(label, missed?)` takes `'tooLarge'` or `'failed'`
  - `readUnabridged(value)` returns `'all'` for `true` or `all` and `'none'` for
    `false` or `none`
  - `displacedSince(previous, next)`, `hollowCountText`, `hollowMessageText`,
    `hollowNoteText`, `missedText`, `missedErrorText` and `missedAdviceText` take
    the 12.0.0 `abridged`
  - `GENE_FORMATS` is `['gff3', 'gtf', 'bed']` and `genesFromText(text, format)`
    takes `'gtf'`, read as `'gff3'` is

  Added:

  - `hollowWalks(abridged)`, `missedWalks(abridged)` and
    `hollowByHaplotype(abridged)`
  - `tooLargeAdviceText(advice, app)`, `regionTooLargeText(advice, app)`,
    `ALL_ASKED_TEXT` and `REMOVE_ALL_ASKED_TEXT`
  - types `AbridgedWalk`, `WalkStatus`, `HollowStatus`, `FitAdvice`,
    `AbridgedRegion`, `AbridgedReplay`, `HollowStretch`, `UnabridgedOnly` and
    `UnabridgedSameAs`
  - `UNABRIDGED_WORDS`, `['auto', 'all', 'none']`, on the index and
    `grammar/spec`
  - the spec key `data.unabridged.only`: `{ "unabridged": { "only": ["HG002"] } }`
    reads the walks named and no others
  - `bandage-figure --unabridged auto|all|none|HG002,HG003#1`, which states
    `data.unabridged` in place of the spec's

  Unchanged: `ALWAYS_IN_FULL_TEXT`, `HOLLOW_DETAILS_BODY_TEXT`,
  `LENGTH_ONLY_HEADER_TEXT`, `LENGTH_ONLY_TEXT`, `MIN_REGION_BP`,
  `ONE_WIDTH_NOTE_TEXT`, `bpReadout`, `docsFirstMentionText`,
  `hollowHoverActionText`, `hollowMarkText`, `loadAllInFullText`,
  `loadInFullText`, `loadedInFullText`, `loadingText`, `notReadYetText`,
  `offReferenceKeyText`, `removeAskedText`, `sequenceUnreadText`,
  `tooLargeHereText`, `unreadErrorText`, and the types `AbridgedCut` (new
  fields), `Unabridged` (new values), `WalkApp`, `KeyMedium`.

  bandage-figure no longer reads with a preset that throws, since the reader has
  none: after the cut it stops with the reader's `missedErrorText` where
  `missedWalks(abridged)` is not empty, and with `no haplotype in <graph> is named
  <names>, which data.unabridged asks to read in full` where `abridged.unmatched`
  is not. It prints the reader's note where a haplotype is drawn as length only.
  The scripts that read runs of a cut's region replay it with
  `unabridged: { sameAs: cut.abridged }`, where they passed `inFull`. The
  changelog writes a commit's body under its subject.

## [23.0.0](https://github.com/GMOD/bandage-core/compare/v22.1.0...v23.0.0) (2026-12-06)

### Other Changes

- Read walk files with @gmod/gfa-tabix 11.0.0 and say what it says of a hollow walk: every string comes from the reader and is re-exported (hollowKeyText, hollowHoverText, loadInFullText, missedText and the rest, with AbridgedCut and displacedSince), where core kept NOT_READ_KEY_TEXT, NOT_READ_TEXT and its own LENGTH_ONLY_TEXT. graphKey, walkRowsKey, figureSvg and figureData take the cut's abridged: the hollow row reads "not read yet" only while a walk here can be loaded, "too large to read here" or "sequence could not be read" otherwise, with "3 of 90 haplotypes" under it, and a figure's key and a lifted walk's entry say "sequence not read" and "length only", with no "yet". placeholderHoverText takes the cut's hollow walks. The tube map draws a length-only box pale grey with a solid grey rim, where it was dashed; a walk row's key says "sequence not on chr1's path" as the graph's key does, where it said "off chr1's path"; a thickness that falls back says "one width: some haplotypes are length only here", and the presets and the too-large error no longer say "not loaded". data.unabridged reads as the reader does, a list being those walks first and then as many others as fit, bandage-figure prints the reader's note for what stayed hollow and fails on a named walk that does not fit, and the 22.0.0 changelog entry names the constants that release exported ([4002b8f](https://github.com/GMOD/bandage-core/commit/4002b8fc5daebd273793f17da1ed704cf3cccfbe))

## [22.1.0](https://github.com/GMOD/bandage-core/compare/v22.0.0...v22.1.0) (2026-12-05)

### Other Changes

- The key names a node colour by any field, not only the reference-position ramp: nodes by depth, length, rank, load order or frequency key a bar of the scale graphPaint compiled for them over the values drawn, under Color, with the domain's ends under it ("nodes by depth", "1 to 5"), and nodes by node, or any field under the random scheme, key "a random hue per node" over a few of the drawn nodes' hues as hard-edged bands. The entry is section `node-color`, which a compact key keeps on its first line beside the ramp; a lift, a stated colour or position keys none. A frequency's range reads as percent. graphPaint hands out the node colour scale as colorAt, and hashesValues says when a colour scale hashes its values ([e9709bd](https://github.com/GMOD/bandage-core/commit/e9709bdeb801caaa2f1810eb64aa06a17ec1ac50))

## [22.0.0](https://github.com/GMOD/bandage-core/compare/v21.1.0...v22.0.0) (2026-12-05)

### Other Changes

- BandageJS is panbandage, and haplotubemap pantubemap, in the docs, the grammar note, the comments and the CI job that tests each core push against GMOD/panbandage. The changelog keeps the names its entries were written under ([31f6fbc](https://github.com/GMOD/bandage-core/commit/31f6fbcce1cbe3ae7325816b5a731c34b0087098))
- A key says why a hollow mark is hollow and what a charcoal one is: a placeholder is "a haplotype's sequence, skipped so the region opens quickly" in a graph's key, its hover and a walk row's key, "skipped for speed" where a tube map box or a bubble label has little room, and a node the reference does not walk is "sequence not on GRCh38 chr6's path". ([3dba73d](https://github.com/GMOD/bandage-core/commit/3dba73dcc7dbacfc3c5e6fd475e97d0a81c32be3))
- A hollow mark is "length only: sequence not read yet" in a key and a walk row's key, "IAI39#1: 11 bp here, not read yet" on hover and "length only" where room is short, since skipped is a deletion's word here. data.unabridged takes the place of data.expand: "auto", the default, has a walk-file cut read every abridged walk in full where it fits and none where it does not, true and false say every one and none, and a list names them by sample, haplotype or full name; unabridgedOf gives a reader the value, and the figure CLI passes it. NOT_READ_KEY_TEXT, NOT_READ_TEXT and LENGTH_ONLY_TEXT give a host the words, in place of NOT_LOADED_REASON_TEXT and NOT_LOADED_KEY_TEXT, and placeholderWalk names the walk a placeholder is part of ([2ba59eb](https://github.com/GMOD/bandage-core/commit/2ba59ebe1374ab7be17b72b613ff0cef380aaf6a))
- Data.unabridged says in one line what it takes of a value it refuses ([4c7d811](https://github.com/GMOD/bandage-core/commit/4c7d81133b700f20653f53e3d3c0f2a7ed0b0ecf))
- Read walk files with @gmod/gfa-tabix 10.3.0, whose cuts take unabridged ([eee6a16](https://github.com/GMOD/bandage-core/commit/eee6a16d05146f79ce4d73ecc8d9cca991ae35f4))

## [21.1.0](https://github.com/GMOD/bandage-core/compare/v21.0.1...v21.1.0) (2026-12-05)

### Other Changes

- Link BandageJS at GMOD/BandageJS, where the repository moved ([b1c71bf](https://github.com/GMOD/bandage-core/commit/b1c71bffed2f4b46e077aa7cceadead5efa69fcc))
- Link the Pangenomes section of jbrowse.org's tutorials in place of a hand-picked few HPRC tutorials ([a98c3f5](https://github.com/GMOD/bandage-core/commit/a98c3f517d5dfba52f2171f2c461c9b0dab08a70))
- Simplify the README: a prose intro, a few words per Docs and See also link, and format detail moved into docs ([ab8fcd1](https://github.com/GMOD/bandage-core/commit/ab8fcd18dc75ef965c75115f1e4ee21a501badab))
- Format the README ([d2c4659](https://github.com/GMOD/bandage-core/commit/d2c4659609ec88b41436cea846e7c2835e2df1d5))
- Format with the oxfmt config the GMOD graph repos share: oxfmt 0.81.0, prose wrapped at 80, imports sorted with scripts left as written ([3d4bb3b](https://github.com/GMOD/bandage-core/commit/3d4bb3b6af90bcc8a76b19a12c65416e9209999b))
- Leave commits that touch only agent-docs out of the changelog, as the other graph repos' git-cliff configs do ([293d82d](https://github.com/GMOD/bandage-core/commit/293d82dd561918e1efc39c8010e2ee981659a292))
- A host's pick that shares its walk with other haplotypes is keyed by its own name, and spans its own contig stretch ([1b7245d](https://github.com/GMOD/bandage-core/commit/1b7245dc82ab47266530dbad846d60856bc807c8))

## [21.0.1](https://github.com/GMOD/bandage-core/compare/v21.0.0...v21.0.1) (2026-12-04)

### Other Changes

- Data.context takes a whole number of bp, as data.hops and the limits take whole numbers, where it took any number of 0 or more and a fraction reached gbz-base's cut, which throws on one ([1c89597](https://github.com/GMOD/bandage-core/commit/1c895974f477bc828db71432e12c19e7fcf91769))

## [21.0.0](https://github.com/GMOD/bandage-core/compare/v20.1.0...v21.0.0) (2026-12-04)

### Documentation

- Docs/spec.md lists every key a graph spec takes, generated from the reader: an outline, then a table per part with what each key takes, its default and what it does, and the channels with the scale and legend keys each takes. The reader's leaves say what they take in the words its problems use, specPaths carries them, and src/grammar/descriptions.ts holds one line per key; `pnpm autogen` writes the tables through scripts/autogen/specDoc.ts, `pnpm autogen --check` names a stale page, and tests fail when a key goes undescribed or the page and the reader disagree. ([e778a19](https://github.com/GMOD/bandage-core/commit/e778a19f783b4f181b12a7c95a11cd20616bfe8f))
- Docs/cli.md's example spec, its table of what bandage-figure does with each data key for a GFA file, a gbz-base database and a walk file, and its list of the host's keys a figure refuses are generated from figures/kiv2_walks.json and the CLI's own checks, in place of a hand-kept table of 45 keys that restated docs/spec.md; a test fails when docs/api.md names an export the index or its row's module does not have, which found the tube map layouts' module unnamed; and the four thread ADRs move from docs/adr beside ADR-001 as ADR-002 to ADR-005, so docs/ holds five pages ([de95313](https://github.com/GMOD/bandage-core/commit/de953131a4ab077e14f2aa858b9d32b883a646e6))

### Other Changes

- Pnpm autogen's runner and markdown helpers come from the published @jbrowse/autogen package, imported by the generator and the staleness test and run under `node --import @jbrowse/autogen/register`, where scripts/autogen/lib.ts kept a copy of them ([d385f6c](https://github.com/GMOD/bandage-core/commit/d385f6c01bb15857f7da98524ac3e6d0afa3cc65))
- Scripts/render-diagrams.mjs redraws docs/drawing.md's two diagrams from the Graphviz sources in img/, which had no script, and DEVELOPING.md names it beside render-figures ([6f0c9a9](https://github.com/GMOD/bandage-core/commit/6f0c9a9aa65865d5caa91236cebdc378cfa8aa6b))
- Agent-docs/graph-grammar.md states the grammar as it is spelled and drawn today: its table of old spellings, its migration plan and its example spec go, the last for the generated docs/spec.md, and its rulings, field columns and module list stay ([c066028](https://github.com/GMOD/bandage-core/commit/c0660285f092cf27e0d7d96d893451fb2751094a))
- Tests fail when the README's example imports a name the index does not export, and when a spec in figures/, which the docs link to and draw, is one the reader refuses or bandage-figure cannot honour ([c3336d1](https://github.com/GMOD/bandage-core/commit/c3336d19f437bbffcea44daca2cc03440ada2f87))
- The CLI doc generator and its test import @jbrowse/autogen where they imported the copied lib.ts origin had removed, and autogen moves to 1.2.1 ([36bc436](https://github.com/GMOD/bandage-core/commit/36bc436fad4bb83f11eb34d6c746490b8a030fb9))
- Data.hops is a key of its own, a whole number of link hops a host's cut of a tabix segment index follows past the region, read and kept by the reader, typed, described, listed as host-read in HOST_DRAWN and refused by bandage-figure for every source it reads, so data.context means bp in every host where GGV stored its hop count under it ([5978281](https://github.com/GMOD/bandage-core/commit/59782815b803b471a72df784652ce14b6f06e834))
- Repeats takes data.track and key alone, and a spec stating repeats.show or repeats.names, which no host read, is refused as an unknown key, where the reader kept both and the defaults set repeats.show; HOST_DRAWN names each host-read key by its whole path, repeats.data.track and repeats.key in place of the repeats part and data.limits.nodes and data.limits.bp in place of data.limits, and the every-key-drawn test, docs/spec.md and the CLI match its keys exactly, so an unread key under a host's part can no longer pass as drawn ([a9995d2](https://github.com/GMOD/bandage-core/commit/a9995d23100450728f4dedd8e36d42e956e93580))
- Data.region's description states the region 0-based and half-open, as BED, for every host, where it said bandage-figure read it so and BandageJS read it 1-based as JBrowse writes a locus ([5fd5168](https://github.com/GMOD/bandage-core/commit/5fd516885cfe3c14b7b64ea4f81c19593767f745))
- Bandage-figure's refusal of data.hops on a GFA file says the file is read whole, where it pointed at data.context, which a GFA source refuses too ([83c4032](https://github.com/GMOD/bandage-core/commit/83c4032c1fe1da37a0de9923af27559518033fec))

## [20.1.0](https://github.com/GMOD/bandage-core/compare/v20.0.0...v20.1.0) (2026-12-03)

### Documentation

- The grammar note states the thread width's condition as the resolver applies it, a fold step stated whether or not the cut folds, walks and no depth tags, and records haplotubemap's own words, its top-level encoding.x.rules and the boolean reference field keying a file's palettes ([865ab24](https://github.com/GMOD/bandage-core/commit/865ab24e49c2d472b3dfeaaa681904b05becb99f))

### Features

- A tube map marks a walk that runs a node backwards with heads pointing back along it ([375577e](https://github.com/GMOD/bandage-core/commit/375577ecb8b69469e06879032bca5e278ab42adf))

### Other Changes

- The tube map's heads are the spec's `tubes.heads.show`, on by default: tubeMapLayout carries it into the drawing, and with it off tubeMapPicture finds no backwards stretch, so the map draws no heads and drawsBackwardsHeads keys none ([a07000f](https://github.com/GMOD/bandage-core/commit/a07000f20754877432b227dc162a1734b754bda1))
- A graph folded to threads draws its nodes up to 14 px where its spec states no node width and it has walks to count: the resolver widens the default by-walks scale's range to THREAD_CONTIG_THICKNESS, as GGV stated for itself, so every host draws threads alike, and a graph without walks keeps 6 px by depth. The grammar note records it and `tubes.heads` ([c741848](https://github.com/GMOD/bandage-core/commit/c741848fdcd49a4f5b6ccfdc6c7a779cc2ba36c3))
- A fold the graph refused draws its walks at 6 px, as unfolded, where the 14 px thread width keyed on the fold step alone; a spec folding to threads keeps 14 px in a cut that folds nothing, so zooming in past the fold keeps the threads' thickness as GGV draws it. The heads' ink reads a tube's colour through the grammar's cssAbgr, which takes percent alpha, 4- and 8-digit hex and every form a spec states, in place of a second parser in colorBits ([1b022c9](https://github.com/GMOD/bandage-core/commit/1b022c9101bde6d50cb73ee54e49124dc39aa266))
- The tube map's switch is `tubes.arrows.show`, the grammar's word for arrows, which its marks table already uses and ggplot2 spells `arrow`, where `tubes.heads` named the renderer's heads and sat beside the top-level `ends` ([e5a7f26](https://github.com/GMOD/bandage-core/commit/e5a7f2680f97ac06bc79b6004034f0a5222c6adf))
- A graph whose tags state its depth keeps its widths by depth under a fold, where a fold that folded nothing widened its sqrt scale to 42 px, and the CLI docs say a fold of walks draws nodes up to 14 px and links up to 6 px over the nodes' domain ([e6226d8](https://github.com/GMOD/bandage-core/commit/e6226d81f256d261dd2397c884b4c312cb5d5dfe))

## [20.0.0](https://github.com/GMOD/bandage-core/compare/v19.2.0...v20.0.0) (2026-12-03)

### Chores

- BuildGeometry reads the resolved spec's paths.show in place of a drawPaths option, and the resolver turns paths.show off where a graph has no paths or more than MAX_PATH_COLORS, naming why, so the limit is core's in one place for the stripes, the ribbons and the key; a host that forces or holds back the stripes states paths.show on the spec it hands over ([b66c4b2](https://github.com/GMOD/bandage-core/commit/b66c4b2c27bd6a46a3a0987628f69ba28889f1d6))

### Documentation

- Docs/cli.md names the walk file as the third graph bandage-figure reads, in place of the recipe that wrote a window of one as GFA first, says what data.index, data.reference, data.links, data.expand and data.limits each read, and tables which data keys each graph uses and which bandage-figure refuses ([9b57e0d](https://github.com/GMOD/bandage-core/commit/9b57e0d9e9630bef1e9aba1c289b8418014d3d70))
- Docs/api.md names specPaths and HOST_DRAWN, the tube maps that take the resolved spec, and specFigureInputs ([d6b233f](https://github.com/GMOD/bandage-core/commit/d6b233fd76875faa34189c3371a13982fbb06c5c))

### Other Changes

- The graph grammar: one spec, in jbrowse's display vocabulary, for every host that draws through core ([a7d21ac](https://github.com/GMOD/bandage-core/commit/a7d21ace4e841a10dbb51efe3f7793067f10e391))
- Format the graph grammar note ([6c4e1eb](https://github.com/GMOD/bandage-core/commit/6c4e1ebd085f996b139dd4b52f0435f053471504))
- The graph grammar note takes ADR-299's ruling on folds and stats: a graph `transform` list of fold, merge and unstrand steps runs before layout, the threads drawing and tubeMapFold both a fold step and open sites its option, `data.resolution` only the adapter's tiers, a part's `stat` one of identity, band and route with route order as `sort`, and a tube-map node's length ggplot2's `width` aesthetic where every line's width stays `strokeWidth` ([40136df](https://github.com/GMOD/bandage-core/commit/40136df1472e83426cb9f01a8a63a038498a7eae))
- The graph grammar's core modules: GraphSpec and the tables of fields, scale types, schemes and enum values a host builds its schemas from; readGraphSpec, which refuses an unknown key, a value outside its table and every retired spelling with its new path; the defaults core draws today and statedSpec, which writes only what differs from them; compileColorScale and compileWidthScale, whose rainbow, wheel, random, rank, depth, length and walk-family schemes paint every node and lane as getNodeColor and encodedColor do; one field accessor per row type; resolveGraphSpec, which fills each domain from the graph, assigns walk families across walks[], names each fallback and refuses the node channel a layout mode does not draw; and the menu presets with their reverse lookup ([8bcedf6](https://github.com/GMOD/bandage-core/commit/8bcedf669c35f73d7537cf4397d005c250c7945f))
- The graph grammar note takes what the core modules found: Bandage's by-order rainbow is its own scheme, `wheel`, beside the reference ramp `rainbow`; depth and length are two schemes; a missing value is `invalid` as ADR-240 rules, `unknown` a value outside the domain; a scheme may be Vega-Lite's `{ name, extent }`; sites carry a `haplotypes` field; and ADR-299, now landed, records the rulings ([3b4eacf](https://github.com/GMOD/bandage-core/commit/3b4eacf65f3d814b7b3172e6b63715de7f5b056c))
- The grammar's frame takes GGV's view beside cut and core's drawing, and links lose mark: every plain link is a cubic and every deletion an arch, so a key with one value that changes nothing is refused as any unknown key is ([b4bc3e9](https://github.com/GMOD/bandage-core/commit/b4bc3e981fbf9334060f4489d688cfb11e30fb72))
- WalkLayerOf and walkSpecOf turn a walks[] entry into the walk layer walkLift draws and back, reference and position, a scheme and its scale, and named passes mapped in one place; and genes.data.hub is hubs, a list, since a link can name several hubs, the lone hub refused with the plural named ([10e17bf](https://github.com/GMOD/bandage-core/commit/10e17bff77a286db372bc8b4b541600ec3a9a013))
- The renderer, the key, the reference strip, the hit test, the walk lift and the figure draw from the resolved graph spec: buildGeometry takes `spec` in place of colorScheme, the two thicknesses, nodeWidth, edgeWidth, encoding, smallSites, lineEnds, linearLayout and referenceRamp, and graphPaint compiles it once per spec and graph into each node's colour and width, each link's width, a thread's width by its count and the fade, through the grammar's scales, so GeometryBuilder's own gradients and scheme switch, colorSchemes.ts, edgeWidths.ts and the width functions of nodeWidths.ts go, kept only as the oracle the scale tests prove the compiled scales against; walkLift(graph, spec, picks) paints each lane through its walks[] channel, facetLifts reads the walks as stated, graphKey, referenceStripBlocks, tubeMapNodeColors, nodeInk and referenceClearance read the resolved spec or its shared sqrt scale; FigureSettings, FIGURE_DEFAULTS and figureSpecSettings are deleted and figureSvg, figureData, figureScene, laidOutGraph, gfaFigureData and bandage-figure take a GraphSpec, refusing a key the grammar does not have with every problem named, the host's pane transform beside it as `view`; EngineSettings is the spec's layout and deletions; figureData's tables speak the grammar's columns, `lane`, `pass`, `slot`, `lifted`, a walk's name, links' `from` and `to`, nodeInfo's fields with `position` empty off the reference, and meta.spec; the site encoding is the grammar's sites.encoding, strokeWidth for thickness, with ticks read from sites.ticks.show; and coarsenTubeMap is foldTubeMap, which a tube-map mode reaches through the spec's fold step. Every figure golden and every bandage-figure spec draws as before apart from the spec in its metadata ([d00d820](https://github.com/GMOD/bandage-core/commit/d00d8200b972ce537fbbfa1ca584df6ca4df85f5))
- The docs, the README's example and the figure specs speak the graph spec: bandage-figure's table lists the grammar's keys in place of the flat fields, the drawing notes name sites.encoding's strokeWidth, sites.small.show and ends.show, the API lists the spec's reader, resolver and paint, and the grammar note names foldTubeMap as the tube map's fold ([1ba5441](https://github.com/GMOD/bandage-core/commit/1ba544158b999af3a002e5a5a5b71bd32725cc75))
- Walk rows' ribbons and lettered blocks are drawn by core, computed once as shapes from walkRowLinks' and walkRowBlocks' geometry and a placement, then painted on a canvas or written as an El tree for SVG, so GGV, its SVG export and BandageJS's figure draw them alike: ggbandage's colours, the 1 px #555 edge, letters hidden under 12 px wide or on bars under 9 px, and a ribbon lavender where the lower row walks the stretch backwards. The rows part of the spec says which to draw, and blockFill, blockLetter and COLORED_BLOCKS move from GGV for its key ([b1a2380](https://github.com/GMOD/bandage-core/commit/b1a23806c070f4e877f3f2ba5021c6d2702eee4c))
- Links draw the colour and opacity their spec encodes, by depth or skipped bp or as a value, and a node's opacity by any number field fades each node by it, each compiled once in graphPaint over a domain the resolver measures; a deletion's width is deletions.encoding.strokeWidth, by depth or skipped or a value, its default the dashed 2.2 links and the arch a link of its walks as before; `lifted` is refused everywhere but nodes.encoding.opacity, since under a lift the lifted ink draws as lanes and the rest fades; a tube map's fold refuses threshold 'auto', set by a zoom it has none of; and a tube map's boxes take one colour where the spec states none, so an anchored graph no longer keys a position ramp nothing under a tube map is painted by, while walk rows keep theirs ([fa81af4](https://github.com/GMOD/bandage-core/commit/fa81af4a881c7c0dacc44dce6a701dd8bc204b11))
- The figure draws every part its spec shows and leaves out each it hides: genes.show, bubbles.show as halos with their names and ticks and a key entry, paths.show as a colour per path along nodes and links up to the legible sixteen with a key entry each, rows.ribbons and rows.blocks through walkRowPaint's El trees wherever it draws walk rows, the strip included, with the CLI reading the rows' visits only when they are asked for, legend.show and legend.placement, `overlay` laying the key over the drawing's top left on a pale backing, and labels.reference.field naming the reference by its walk or its assembly; frame 'view' is drawn only at the host's view transform and refused without one, hover, extent, heightMode, growMaxHeight and strip are named host-drawn, and the grammar note gives view state as the transform core's layouts draw at, `{ scaleX, scaleY, translateX, translateY }`, with the host's node and picks. Every figure spec draws byte-identical ([1369771](https://github.com/GMOD/bandage-core/commit/13697717c716dcf99531b0c5e22a9543fe82080e))
- A figure runs its spec's transform before layout, as GraphGenomeViewer folds its cuts: laidOutGraph, and so figureSvg, figureData and bandage-figure, hands the loaded graph to transformedGraph, whose fold step is foldedCut, moved from GGV, folding the walks to threads through foldThreads with `auto` at FOLD_PX of the figure's px over data.region or else the reference, the step's sites open or listed, and the spec's site encoding, or foldTubeMap through specTubeMapFold under the tube-map modes; whose merge step draws each of mergeRuns' chains as one node, the walks, their visits, links and gaps stepping it once a pass; and whose unstrand step reads every walk forward on each node, turning round one that reads most of its bp reversed, and joins every link end to start in the order the first walk takes it, so links that differed by strand alone are one band with their walks and passes together. A figure of a folded graph lifts the thread each named walk rides, as a host lifts its picks. A spec with no transform draws the graph it was given, and every figure spec and golden draws byte-identical ([b877013](https://github.com/GMOD/bandage-core/commit/b877013ff923adedb9e65a81a9140cf7c0cbd100))
- The key has an entry for every channel the drawing encodes, each read off the scale graphPaint compiled for the drawing, which now hands its link colour, link opacity, node opacity and deletion width scales out beside its painters: links coloured by a field key a bar of that scale over the values drawn under Color, in place of the grey plain link, and a link colour or opacity stated as a value keys the plain link in the ink it is stroked in; node and link opacity by a field key a bar of their ink faded as the drawing fades it, on the paper, under Opacity; and a deletion's width by depth or skipped bp keys the widest and narrowest skip drawn, as wide as they are stroked, under link thickness, in one entry in a compact key. The figure, figureData's key table and every host that stacks core's sections read them as they are; GGV's legend has two section ids to add, `link-color` and `opacity` ([98977b8](https://github.com/GMOD/bandage-core/commit/98977b87cee51813149b520d3d1117ae106ed754))
- Every row figureData draws names what painted it in a `mark`, each stroke carrying its painter from buildGeometry: nodes `node`, `run` through folded sites, `placeholder`, `lane`, `site`, `tick` and `stripe`, edges `link`, `run`, `deletion`, `lane` and `stripe`, arrows `link` and `lane`, tips `tip`; edge rows carry their link's `depth` and `skipped` from core's link accessors; node rows carry `position` as the interval it is, `start` and `end` with `position` their middle, a reference node a position ramp paints in pieces giving each piece its own; and lane rows carry the `progress` and `position` their colour reads at that visit, where the walk's row places it on the reference, an edge row's at the node the link leaves ([e2a2ade](https://github.com/GMOD/bandage-core/commit/e2a2ade1c767944ca4309c11ca40f7f5133312bf))
- The resolver owns walk matching: walks[].name names a walk in full or by a prefix of one walk's PanSN name at a `#`, as `HG00097#1` for `HG00097#1#CM094067.1`, which walkNamesMatched expands to that walk's first piece's name, so the key labels it as it labels the walk; a prefix several walks begin, or one that begins none, stays as stated, lifts nothing and is named as a fallback at walks[i].name, and figureData returns the names that lifted no walk as unmatchedWalks for a host to warn of; figureScene matches the stated walks before a facet reads their own colours, so a walk named by its prefix keeps them ([9493b49](https://github.com/GMOD/bandage-core/commit/9493b497aa19a3f5bb3a145020f41da0ed467518))
- A figure pins only the genes genes.data.names lists, and none under genes.show false, figureData as figureSvg, through figureScene's shownGenes, so a host hands every gene it read and the spec says which are drawn ([e6eac5d](https://github.com/GMOD/bandage-core/commit/e6eac5d93385aaa61985dde3b18df712199aed00))
- Walks[].passes[] also names a pass by number, { pass, name }, the trip core finds counted from 0 as the lane rows' pass column counts it, beside the span { start, end, name } for a walk whose copies are nodes of their own: the reader takes a list of one or the other and refuses one that mixes them or names a number twice, walkLayerOf turns the numbers into passNames and walkSpecOf turns names without spans back into them, and a pass left unnamed among named ones keeps its own `pass n` rather than drawing a blank ([da3f9c8](https://github.com/GMOD/bandage-core/commit/da3f9c88d50f34a03b09b2a9637b0c8c0eb9914c))
- Data.format.type takes `tabix` for gfa-to-tabix's node and link index, the <prefix>.graph.bed.gz Tabix file (or format 1's .segs.bed.gz) that @gmod/gfa-tabix's GfaTabixFile and GGV's GfaTabixAdapter read, beside `walks` for its walk file, so a host reading one states it rather than leaving the format unset ([c3d7ea6](https://github.com/GMOD/bandage-core/commit/c3d7ea65bff2326326d2ffe9c1e10fa6c02604a8))
- FoldedCut's tests come with it from GGV, where it was written: a graph with walks folds to threads at the view's fold, unclipped, and comes back whole under the size walks fold from or a layout that draws each walk; a cut graph-fold refuses is drawn whole with its reason; walks with no steps are left out and counted; a graph without walks folds its small alleles and is clipped; picking a haplotype lights the thread that holds it, once, each piece's thread lit; and a site is one band by default ([28c4a1d](https://github.com/GMOD/bandage-core/commit/28c4a1ddaf6868f50f8da556088245628ea4e076))
- A node colour that states only a scale, with no field or value, is unset and takes the unset colour with its scale kept: on an anchored graph the position ramp over the domain it states, as GGV sets the ramp's domain, where it painted grey, and one colour on a graph with no anchor ([90f8aa7](https://github.com/GMOD/bandage-core/commit/90f8aa79843c0074c618c994b38cbd3deb5010d3))
- { show } turns GGV's names over repeats on and off beside labels.lengths, in the type, the reader and the defaults, shown unless stated; core draws no repeat names, so it is host-drawn, as hover and strip are, and repeats.names stays the list of names ([630da5c](https://github.com/GMOD/bandage-core/commit/630da5cdf00905b4f373d26523cdbac209b02920))
- WidthAt(channel, px) states a width channel at a thickness, a constant without a field and else its field over the range the resolver gives it there, read through widthRange, which the resolver now takes its frequency and plain ranges from, the frequency's least share and by-depth sqrt spread included, so GGV stops copying them; nodeThickness reads the thickness back ([f1f981a](https://github.com/GMOD/bandage-core/commit/f1f981acf053ca6ead0186585faa237b89a7cfd3))
- The grammar note mirrors ADR-299 as amended: parts take no mark, each host keeps its own view state, core's figure a transform and BandageJS's link the pane-centre point and zoom, and old spellings follow one policy, refused in a spec, a link or a figure spec, lifted in a shared session or config and free to start over in a reader's own preferences, core's reader the refusing kind whose retired table names only core's own ([949a949](https://github.com/GMOD/bandage-core/commit/949a949230055f0422ee6699b887f82e18a5ddda))
- Labels.repeats.show defaults to false, as GGV's names over repeats are off until asked for (paneBase's repeatNames) ([fa6595b](https://github.com/GMOD/bandage-core/commit/fa6595b41a9a2f17f2d251471028715ab113dd2d))
- The retired painters scale.test.ts proves the compiled scales against move to retiredPainters.fixture.ts, a suffix build.mjs and tsconfig.build.json leave out as they leave out tests and benches, so the oracle no longer ships in dist ([e785563](https://github.com/GMOD/bandage-core/commit/e7855638fb1a325a7ddbd4094bdf1ca49bacb31c))
- The reader names the new path only for core's own old spellings, those of a bandage-core figure spec or the core API (gfa, gbz, region, referencePath, colorScheme, nodeWidth, liftFade, lineEnds, walkLayers, a string layout or facet, a walk's walk, color and passNames, the old scheme names, …), and a transform passed as frame is named view state; other hosts' histories go, tubemap-core's mergeNodes and freqWidth, BandageJS's haps and loc, GGV's showPerf, layers and tube-map slots, R's gene_names, the grey and uniform colour values, each nested old key the new parts never had, so each reads as the generic unknown key and its host refuses or lifts its own ([a98a955](https://github.com/GMOD/bandage-core/commit/a98a955bf9be9148535795f4af7b85e90b358d89))
- A node opacity stated as a value fades every node to it, as a link opacity does, where it was read as the fade of what a lift leaves out and drew nothing with no walk lifted; the lift fade is opacity by lifted alone, its range's bottom, and the reader takes an opacity, its value and its scale's range, unknown and invalid, from 0 to 1 only ([38d9ce7](https://github.com/GMOD/bandage-core/commit/38d9ce79d496929af3c4eca12d504f98c476ced9))
- The renderer speaks the grammar's words for widths and ends: the key reads a node or link width off its channel, depth on a linear or sqrt scale or frequency, where graphPaint named it a WidthKind of walks, depth, frequency, uniform or field, and buildGeometry draws loose ends while ends.show holds, where it turned the key back into lineEnds tip or stop and carried that on RenderBatch; WidthKind, widthKindOf, LineEnds and LINE_ENDS leave the API ([d5d2e01](https://github.com/GMOD/bandage-core/commit/d5d2e01404dc7b91e18b47619e365aa71b1a7c6c))
- WalkStripApplies and cutsWholeWalks take the spec's rows, the strip shown where rows.show says so, in place of a flat walkStrip flag ([ba1ceb7](https://github.com/GMOD/bandage-core/commit/ba1ceb7313ecafdd82170c272dbc8baabee4a36a))
- What bandage-figure hands figureSvg once its graph is read, the graph laid out as the spec asks and the strip's walk rows with the reference row's genes, is specFigureInputs, so a test draws a spec as the CLI does; the CLI reads its genes through a callback on the laid-out graph ([3c548ca](https://github.com/GMOD/bandage-core/commit/3c548ca3e943780adba194ecbe09f82c43722fd5))
- The reader's guards describe what they accept, and specPaths lists every path a spec may state, a list item's keys under [], each with the kind of value it takes, the values its table allows and the keys that must stand beside it, so a test can walk the grammar from the reader itself ([f3e93d3](https://github.com/GMOD/bandage-core/commit/f3e93d39ace3ba8a6ef9ace01b2f43720bdc149a))
- The reader names no old spelling: the RETIRED table, every retired key and value a part, a channel, a scheme, a walk or a facet named, and the shape option that carried them go, so an old key is refused as any unknown key is, with the keys its part takes, and an old value as outside its table; the note says no host lifts or translates old spellings and keeps the table of where each key came from as a design record ([a522ffb](https://github.com/GMOD/bandage-core/commit/a522ffbb59ab0e8416738b91bc1b44b0f37c39d6))
- The key honours a channel's legend and its scale's names: legend.title names a channel's one entry or heads its several, legend.descending lists them highest first and turns a bar's stops and range round, and scale.names names the domain's values in order, for the node colour ramp, link colour, node, link and deletion widths, node and link opacity, the sites' channels, thread widths and each lifted walk's colour ([9c81503](https://github.com/GMOD/bandage-core/commit/9c81503d6440123fbd0f43963ceb9abf4043fb25))
- Bandage-figure reads a gfa-to-tabix walk file where data.format.type is walks or the url ends .walks.gz, cut to data.region through @gmod/gfa-tabix's WalkFile at its figure preset, with data.index as the directory, data.reference's sample as the reference sample, data.haplotypes as the walks kept, data.expand, data.links and data.context as the cut's and data.limits.nodes as its node limit, where it read any url not a gbz database as GFA text; readWalkFile and dataFormat sit in src/cli/graphData so a test reads a fixture as the CLI does, and @gmod/gfa-tabix moves to the dependencies the published CLI imports ([8aec3ba](https://github.com/GMOD/bandage-core/commit/8aec3ba1957c1307a8f4a9abe72f88654f8149b2))
- CutGbzRegion takes a nodeLimit, the nodes gbz-base walks before it refuses the window, in place of always GBZ_CUT_DEFAULTS' 100,000, and bandage-figure passes data.limits.nodes as it ([ec3d323](https://github.com/GMOD/bandage-core/commit/ec3d323b14a2da63ff7125630c086b3314f7177c))
- Bandage-figure refuses, before it reads anything, every data key it cannot honour for the format it reads, each named with why, where it read a spec's data.links, data.expand, data.context, data.snarls, data.index and data.limits on GFA text, data.resolution and data.samples anywhere, and data.format.type tabix as if they were not there: GFA text is read whole, so the cut's keys and data.haplotypes without walk rows are refused on it; a gbz-base cut takes no links or expand; a walk-file cut has no snarls; a region longer than data.limits.bp is refused with both lengths; no format reads walk-file tiers or a sample table; and gfa-to-tabix's node and link index is GGV's GfaTabixAdapter's to read. The refusals are cliRefusals in src/cli/graphData, which checkHonoured throws ([9e0e0e4](https://github.com/GMOD/bandage-core/commit/9e0e0e4b5b613ed7e1f032bd3d2c13ba66b80821))
- Core's tube maps draw the resolved spec: tubeMapLayout and tubeMapReferenceLayout, and the tube-map layout modes' run, take it and bundle the walks a tube per route under tubes.stat route or order them route by route under tubes.sort route, each route split by the tubes' colour, colour the tubes by a value or by walk, sample, haplotype, a sample table column a host hands over or count over its scale, widen them to a value or by count on a linear or log scale, and size a box by nodes.encoding.width's scale type, log, linear or identity, in place of the compressed boxes they always drew; the grammar narrows to what they draw: tubes.stat takes identity and route, a tube channel takes no legend, the tube width only count, a value and a linear or log scale's type and range, and nodes.encoding.width only its scale type, over a node's length ([43317a5](https://github.com/GMOD/bandage-core/commit/43317a5c86c1252d358dd15832b5b311e2432511))
- Links.show false draws no link but the deletions the drawing draws, where nothing read it: buildGeometry and geometryFold hide every other link, as the drawing's hidden links are hidden ([eef96ad](https://github.com/GMOD/bandage-core/commit/eef96ad207aa00d8e2b1f8f55ea1050a7870801f))
- Layout.along lays a figure out along the path it names, as BandageJS draws x along it, in place of data.reference's, where no figure read it ([3b47892](https://github.com/GMOD/bandage-core/commit/3b47892172edeadcfe3e3a0f428442e133084e26))
- Facet.field takes walk or sample, or a sample table column with data.samples, and a figure that draws nodes refuses a column, which sections a host's walk rows, where facetSettingOf read it as no facet and drew one panel; haplotype, which no figure facets by, is refused by the reader ([354676f](https://github.com/GMOD/bandage-core/commit/354676f121ba79041d4bb25b09f579a2c8f52a23))
- Resolve.scale.color shared puts every lifted lane on one scale, the first walk's field over one domain and one scheme, a hue each on one ordinal scale by walk, where each walk took a family of its own whatever resolve said; a lifted walk carries the shared scale's stops, which the key, the figure's key table and the strip's row inks read through liftedStops ([2cada33](https://github.com/GMOD/bandage-core/commit/2cada3314fc72cb429faf1bb2dbc89c02ae9aea0))
- A random colour scale paints a value outside the domain it states in its unknown colour, as an ordinal scale does, where it hashed every value whatever the scale said ([2bbe1d8](https://github.com/GMOD/bandage-core/commit/2bbe1d83de0bdbb1fa1e53e30a9a50fdb76d81d1))
- The strip of walk rows keeps the rows rows.kept names, the lifted walks' haplotypes where it lists lifted and data.haplotypes' where it names none, and stacks each under the one it shares the most sequence with under rows.sort shared, as GGV's rows do, where a figure read neither ([b9a78bc](https://github.com/GMOD/bandage-core/commit/b9a78bc849f45bc07aaae8e23d9c145653ca2ca6))
- A lifted walk's stated scale type and scheme extent, and its legend, outlast the lane colour the resolver fills, where it set the type and the family's extent over them and dropped the legend, so a walk's key titled nothing ([0b2b5d7](https://github.com/GMOD/bandage-core/commit/0b2b5d7827ef59f336e63f55c70d2461291ee908))
- SpecPaths lists the keys that must stand beside a path once for each shape that takes it, where it merged them, so a pass named by number no longer seems to need a span's start and end ([4401e48](https://github.com/GMOD/bandage-core/commit/4401e48645eaeebda359aab31cc896f5d3f42694))
- A channel takes only the keys something draws: a site's band width only its field, set when the graph folds, and its lightness its field and the pale stretch's legend title; a thread's width a field, a value and its scale's type and range; a link or deletion scale no invalid, since every link has a value for every link field; and a tube colour no scale names, since core keys no tube map, each of which the reader took and nothing read ([294a7cd](https://github.com/GMOD/bandage-core/commit/294a7cd8679e4bd7ff050711cc5c522ebbfc631c))
- An exhaustive guard holds the rule that no key the reader accepts goes undrawn: everyKeyDrawn.test.ts walks every path specPaths derives from the reader's guards and tries each value the reader's tables allow, beside the keys it needs and a field and scale type of its channel, in scenes that draw each part, lifted walks, folds to threads and site bands, the strip of rows, panels, the force engines and the tube maps, and asks that it change what core's figure, its tables or its tube map draw, or stand on HOST_DRAWN, which spec.ts now exports with why each key is a host's and the note mirrors ([dc7f23f](https://github.com/GMOD/bandage-core/commit/dc7f23fe30971a47295b204e06295bf200c5e88d))
- The reader's channel reasons and the hidden links' set read as lint asks: the reasons a field is refused no longer shadow refused, and the set of links links.show leaves out is built in place ([832a20c](https://github.com/GMOD/bandage-core/commit/832a20cc13438dd619c0816bcb6f94e5a0c0e81d))
- The layout mode values live in layoutModeValues.ts, which the grammar's tables read, so loading the grammar no longer loads every layout: the tube maps' reading the spec had closed a cycle through layoutModes that left the reader's mode table unset when a module reached the renderer first ([4039c6d](https://github.com/GMOD/bandage-core/commit/4039c6dac85960e9bfebd7f04b64798880c761d0))
- The tube map reads each of tubemap-core's options off the one spec key that tubemap-core 3.0 takes in its place: nodeWidthOption off nodes.encoding.width, trackWidth and freqWidth off tubes.encoding.strokeWidth, its default included, so the calls map one to one once it is out; mergeNodes stays as it was, since merging only under a stated merge step changes the default tube map ([273c707](https://github.com/GMOD/bandage-core/commit/273c70764721e702ac5daf82ef0bc88738d39f2b))
- A tube map merges chains only where the spec states the merge step, as every other layout does since the grammar's transform defaults to none: tubemap-core's own merge runs at layout under the tube-map modes, where it keeps an edge only a read takes, so the step leaves the graph alone before it there, and the tube-map tests that drew merged boxes state the step ([788a92c](https://github.com/GMOD/bandage-core/commit/788a92c792383cadd69db822a42b50b0efd16426))
- A genome graph speaks the display grammar, moved here from jbrowse-components' ADR-299 since it decides for bandage-core and its hosts ([41c852c](https://github.com/GMOD/bandage-core/commit/41c852c9ec3317a1fc9caa802b8e6fe21af783fd))
- The graph grammar note cites ADR-001, the decision record that moved here from jbrowse-components' ADR-299 ([ea16dbc](https://github.com/GMOD/bandage-core/commit/ea16dbc758fb8c84b3bcdd042178858fcbc87dec))
- A layout mode's run takes the host's inputs in one object beside the graph and its region, `{ keepRows, spec, samples }` in place of the positional keepRows and spec, and the tube-map modes hand the sample table on to tubeMapLayout and tubeMapReferenceLayout, so a host colours or groups tubes by a data.samples column through the mode rather than calling the layouts itself ([a57b668](https://github.com/GMOD/bandage-core/commit/a57b6686fe00341616e182b450f2b936a579cc62))
- FoldThreads, foldThreadRuns and foldedCut take the fold step's own `sites`, unset to band every site, `'open'` to open them all or a list of `{ leaves, rejoins }` to open those, in place of core's old `'open' | 'collapsed'` and its separate `openSites` list, so graphTransform hands the step's value straight through; the Sites type is gone, and a fold records the step's `sites` in graph.threadFold, unset where every site is banded rather than `'collapsed'` ([e14b3db](https://github.com/GMOD/bandage-core/commit/e14b3db348e6061928f2eecc1d173016249b372b))
- The spec fixtures the tests and benches draw from are specFixtures.fixture.ts, which the build leaves out of dist as it does every fixture, so the published package no longer ships them ([812d5bc](https://github.com/GMOD/bandage-core/commit/812d5bc8ec433212a72db49fef37ee8a1bcdb65a))
- A thread's width scale takes `log`, the default, or `linear`, a share of the haplotypes, as a tube's does: sqrt, ordinal, threshold and identity drew as log, so the reader refuses them ([f3a82a4](https://github.com/GMOD/bandage-core/commit/f3a82a47653f3978c7004996c0c8420d0328194f))
- A walk's colour is by `walk`, `pass`, `progress` or `position`, WALK_COLOR_FIELDS and its WalkColorField type: `lane` and `slot` drew as `walk`, so the reader refuses them there, and they stay columns of the lane rows ([5fb9520](https://github.com/GMOD/bandage-core/commit/5fb9520c0cd8b5063c82a9b6e679c27aeb106c81))
- A walk's colour scheme is a walk family, or `rainbow` beside field `position` alone, WALK_COLOR_SCHEMES: a lane drew its assigned family in place of depth, length, rank, wheel or random, and of the rainbow by another field, so the reader refuses them, by name or as `{ name, extent }`. GraphSpec types a walk's scheme so, and the resolver's spec is ResolvedGraphSpec, GraphSpec<Scheme>, since walks sharing one colour scale take `wheel` by walk; graphPaint, buildGeometry, walkLift, facetLifts, graphKey, drawnSiteEncoding, referenceStripBlocks, tubeMapNodeColors, tubeMapLayout, tubeMapReferenceLayout, statesStep and a layout mode's `spec` take it ([8a44dfe](https://github.com/GMOD/bandage-core/commit/8a44dfef23e37be6e1b99b8cb45f27ec4f8a19e6))
- Rows.kept keeps the names stated beside `lifted`, in the order it lists them, `lifted` standing in its place for the lifted walks' haplotypes: the figure kept only the lifted walks' rows wherever the list held `lifted` ([a1c7d4f](https://github.com/GMOD/bandage-core/commit/a1c7d4fd24e48b314acd5a33a5bcc4ad1dd87e62))
- Tube maps lay out through @jbrowse/tubemap-core 4.0, which takes the graph grammar's TubeMapSpec: tubeMapLayout hands it the spec's merge and unstrand steps, `nodes.encoding.width` with a linear scale's domain and range stated at 100 bp a character as core's `small` was, and `tubes.encoding.strokeWidth` by `count` as its `frequency`, in place of mapping back to mergeNodes, nodeWidthOption, trackWidth and freqWidth. Every tube map draws as before but one under `tubes.stat: 'route'` with a stated width `value`, whose bundles now take that width as every other tube does ([1878bde](https://github.com/GMOD/bandage-core/commit/1878bdec87af0cf3b8e692ba086b891e7a16618e))
- A link's and a deletion's scales take no `invalid`, as every link has a value for every link field: LinkColorChannel and LinkNumberChannel type links.encoding and deletions.encoding.strokeWidth without it, and the reader refuses links.encoding.color.scale.invalid as it already refused the width and opacity scales' ([b67bb06](https://github.com/GMOD/bandage-core/commit/b67bb06155dc5e275580479527d2945474d156c5))
- A stated colour `range` wins over `scheme` on every scale type, as it already did on ordinal and threshold scales: a linear, log or sqrt ramp runs through the range where it took the scheme, a random scheme deals no hashed hue beside a range, and rank's blue at 0 is the scheme's alone ([27821e5](https://github.com/GMOD/bandage-core/commit/27821e597628fa21156e866ba5512faf5b26ac5e))
- Genes.data.format is `{ type }`, as data.format is, and the gene file's names for the graph's contigs are genes.data.contigs, the map a hub's assembly already took there, in place of `refnames`: one key for one map, whichever source the genes come from, and no lowercased camelCase word ([decc1de](https://github.com/GMOD/bandage-core/commit/decc1de8d15d44fae48b3b4eb5d1605d20888890))
- Fallbacks reach the reader: figureScene keeps the resolver's fallbacks and figureData returns them as `fallbacks` beside unmatchedWalks, bandage-figure prints each one on a key the spec states as a warning, and a fold step that folds nothing records foldedCut's refusal on the graph as `foldRefusal`, which the resolver names at the step ([cb511ec](https://github.com/GMOD/bandage-core/commit/cb511ec37664775b8724bd41bc504fb7e3dc0080))
- Bandage-figure refuses every host-drawn key a spec states that it neither reads nor draws, hostRefusals beside the data keys' cliRefusals: hover, extent, heightMode, growMaxHeight, strip.show, labels.repeats.show and repeats, which a host's pane draws, and genes.data's hubs, assembly and track, saying it reads genes from genes.data.url alone and, where the spec names none, that no genes draw ([ff661ec](https://github.com/GMOD/bandage-core/commit/ff661ec8d607574939e1eae28780851ed4a82b3c))
- The graph grammar note names scale.ts's compileColorScale, compileWidthScale and compileUnitScale where it named one compileScale, says the sites table's count and total are columns no channel takes beside the reaching and haplotypes the site channels do, and records tubemap-core 4.0.0 and ggtubemap as having taken the shared words ([6a0cfe3](https://github.com/GMOD/bandage-core/commit/6a0cfe3160cc9f3454efc593fad85fa2cbfb78eb))
- GRAPH_DEFAULTS states the tube map's own defaults, a box's width by a `log` scale and a tube's by `count`, which the resolver and tubeMapLayout took unstated: a tube's width stating only a scale is by count, as the default field, and an unbundled tube by count is one walk wide, as it was by its fallback value, so every tube map draws as before ([f8e0163](https://github.com/GMOD/bandage-core/commit/f8e0163a71ffb004a62cb65f97fc251655e03f8b))
- A channel's field table leaves out the fields the reader refuses there with a reason, `lifted` outside nodes.encoding.opacity, so specPaths lists only fields a channel draws; the reason still names why `lifted` is refused ([a1a473c](https://github.com/GMOD/bandage-core/commit/a1a473cb356b23af9318e67915cfabca55c9fbfc))
- The exhaustive guard proves every value of every table draws: each value of a key's table draws apart from each other value read beside it, and from the key left unset unless it is GRAPH_DEFAULTS' value, in some scene, so no value the reader accepts draws as another or as nothing. Drawings are kept as digests; an unanchored scene shows the anchored colour by position apart from the unset one, a domain from 1 to 4 shows a tube's colour by count on linear, log and sqrt scales apart, walkrows is drawn as core's row layout, a tube map's drawing holds its node positions and columns, and frame 'view' is drawn at a view transform ([908c5ed](https://github.com/GMOD/bandage-core/commit/908c5edd101610e4c319c3f31f10bced77435616))
- The grammar modules and the files this branch adds keep only the comments a reader cannot get from the code and names: rationale, restated signatures and the host-drawn notes HOST_DRAWN already holds go ([1ba05fb](https://github.com/GMOD/bandage-core/commit/1ba05fb8d4365ce76e1fe1fa02e708f7fbabd338))
- The README and CLI figures are redrawn by the branch's bandage-figure, so each SVG's metadata states its spec in the graph grammar's spelling and the version that drew it. The drawings are what 19.2.0 on main and this branch both draw from figures/, byte for byte outside the metadata; the ones they replace were drawn by 13.3.0 ([5d7abb9](https://github.com/GMOD/bandage-core/commit/5d7abb935104bff1fbc980b398da2c14429ba857))

## [19.2.0](https://github.com/GMOD/bandage-core/compare/v19.1.0...v19.2.0) (2026-12-03)

### Other Changes

- Haplotype threads drawn thick, a lone haplotype 9 px wide, and smoothPositions, which draws a force layout's node lines as centripetal Catmull-Rom curves through every point it placed ([eef7fe1](https://github.com/GMOD/bandage-core/commit/eef7fe1a727f661e5659657a9260b59f28f49d16))
- Haplotype threads are curved in forceLayout itself, so every reader draws the same curves, and a node of a graph drawn unfolded hovers as a folded node does ([dcbcc0a](https://github.com/GMOD/bandage-core/commit/dcbcc0a49216abaa8cdce7fb780b9d8f83f4476b))
- A hover counts every haplotype that passes a node drawn unfolded, the curves join a reversed node at the end the layout drew, and THREAD_CONTIG_THICKNESS is exported from the index ([f88056e](https://github.com/GMOD/bandage-core/commit/f88056e69fe1566c849fdd489233e355c045c9fd))

## [19.1.0](https://github.com/GMOD/bandage-core/compare/v19.0.1...v19.1.0) (2026-12-02)

### Documentation

- The ADRs keep to what was decided: decision 2's plan to revisit slot order as crossing minimisation and the superseded decision 1's condition for revisiting it are gone, decision 3 is marked amended by 4, and the open thread-drawing problems (walks crossing where a band splits, threads bunched round loops under about 10 px, rings of a few long nodes drawn as polygons) are listed in agent-docs/thread-drawing-open.md ([392fcf8](https://github.com/GMOD/bandage-core/commit/392fcf80058125f6724b0d7ab2967db7785e84fa))
- The open thread-drawing problems cite ggbandage's syng_copies figure on 19.0.0, whose bands cross where the C4 ring meets its tails, and whose innermost thread round the 22 px HERV-K loop closes to a point ([ac49ebb](https://github.com/GMOD/bandage-core/commit/ac49ebb336ae82fb138b9373b92207da7f89db0e))

### Other Changes

- A line whose sequence leads outside the loaded region ends in a small open arrow tip in its own colour, keyed 'leads to sequence outside the loaded region', drawn only where the loaded data proves the sequence goes on, the reference's own ends included; lineEnds 'stop' turns it off ([5cc9af2](https://github.com/GMOD/bandage-core/commit/5cc9af23dba243f89eda3c2164f1cfb518dcb180))

## [19.0.1](https://github.com/GMOD/bandage-core/compare/v19.0.0...v19.0.1) (2026-12-02)

### Other Changes

- On a repeat pick a walk row's line beside its bar again gives its bp in repeat units and the allele a TRGT call gives it, as "3.5 kb ≈ 70 units (+500 bp) · called 2.0 kb", and a row with no step in the repeat reads its call alone, every line without a repeat pick unchanged and the bars fitted to leave room for the longer line ([1996ef8](https://github.com/GMOD/bandage-core/commit/1996ef824cdf610d55b2174c3cd3841a36ca92bc))

## [19.0.0](https://github.com/GMOD/bandage-core/compare/v18.2.0...v19.0.0) (2026-12-02)

### Other Changes

- The runs-on tab past a departure tail's free end is gone, with its key line and figureData's arrows.runsOn: it said only that the graph goes on past what is drawn ([344f2e2](https://github.com/GMOD/bandage-core/commit/344f2e2938e110f3ce4cb9e42a62d87b8d88dfac))
- The walk rows key's grey note row "each row is that haplotype's own sequence, not on the ruler's scale" is gone with its space, and walkRowsKey's ruler option that asked for it: the note explained the scale in words rather than marks ([f1b2aff](https://github.com/GMOD/bandage-core/commit/f1b2aff2d94cc7feb140c4b12e98dc772beff58a))

## [18.2.0](https://github.com/GMOD/bandage-core/compare/v18.1.1...v18.2.0) (2026-12-02)

### Bug Fixes

- A lifted lane across a run of folded sites keeps the side and distance its thread has at the nodes either side: its offset is laid across the run's path as that path turns over the reach the lanes' own normals are smoothed over, and keeps what lies ahead along it, where it was laid across the path's own segment, so a thread 22 px off a run 1 px long laid at 45 degrees to the lanes swung 17 px sideways and back, a stub at every junction of the C4 and RHD syng graphs drawn with small sites hidden ([5fba691](https://github.com/GMOD/bandage-core/commit/5fba691472c1cc72d5ae113664d3e843eceaa90f))
- A lifted lane crosses a run of folded sites on the straight line between the run's ends where the run is laid within half a band of that line, a quarter of the reach the lanes' normals are smoothed over, and as the run is laid where it bends further; it followed any run laid over SMALL_SITE_PX off the line, so every thread jogged 3.6 px sideways at a hidden 1 bp bubble whose reference allele the layout had pushed that far, and both threads of HG01106#1 spiked on the RHD loop of the syng graph ([de74be8](https://github.com/GMOD/bandage-core/commit/de74be83522c32ce08b344a441099b71acb6e7a0))

### Documentation

- Two figure specs lift walks that repeat on impg's syng graph of C4, the graph threadsFollowInk tests: c4_copies draws five haplotypes of one, two and three copies as eleven threads round the ring, and c4_passes colours HG01978#2's three trips by pass. Their images wait for the release that draws them, since a figure is stamped with the version that drew it ([0ce286e](https://github.com/GMOD/bandage-core/commit/0ce286e4cb42ed1961683b574bfbdafbb02e8f4e))

### Features

- A band of threads moves off its node where its walk doubles back beside itself nearer than its bands are wide, each stretch keeping half the room between them, so the threads go round a loop narrower than the band and none runs along its middle: on the C4 syng graph with five walks lifted the seven threads round the 22 px HERV-K loop are drawn apart under a 47 px band, where HG00438#2's crossed itself inside the loop and HG01978#2's three drew as one stroke. A stretch the walk steps again, as a palindrome's arm, makes no room for itself, and a loop under about 10 px across is drawn as it was (docs/adr/0004) ([a90d0eb](https://github.com/GMOD/bandage-core/commit/a90d0ebf70a0edc877b7d4b18b464bbc2d2e7a7b))

## [18.1.1](https://github.com/GMOD/bandage-core/compare/v18.1.0...v18.1.1) (2026-12-02)

### Other Changes

- A lifted walk's lane under the reference ramp takes a node's tag where the reference's records do not step it, and every node's where records and tags disagree: 18.1.0 read the records alone, so on the hosted chr16 segdup cut 281 reference nodes left of the record were inked as off the reference, and a graph tagged with no walk of that name was inked by another walk's own coordinates ([2842ea6](https://github.com/GMOD/bandage-core/commit/2842ea631c0889a3d82d794ff8d9010c3e046a6d))

## [18.1.0](https://github.com/GMOD/bandage-core/compare/v18.0.0...v18.1.0) (2026-12-01)

### Bug Fixes

- The links drawn plain for want of an arch are found again when the hidden links change, where hiding one after a build with every site drawn still counted it a short skip ([f053bd5](https://github.com/GMOD/bandage-core/commit/f053bd536e004a11e8546bb6c8a2725af2502254))
- GFA text keeps a W line's haplotype as written, so walks named HG002 mat and HG002 pat are two paths as they are from tables, where both read HG002#NaN; a P line steps across a semicolon's jump and steps nothing where its body is *; and an S line with no name and a walk body's text before its first step state nothing ([29d6b6f](https://github.com/GMOD/bandage-core/commit/29d6b6f66ef1b9c874484d19a4be2f7d209a83c4))
- A bp count in words takes its unit from its rounded value, so 9,999 bp reads 10 kb, not 10.0 kb, and 9,999,500 bp 10.0 Mb, not 10000 kb ([3eacabd](https://github.com/GMOD/bandage-core/commit/3eacabd32790afb9491d80b6505e878eae8e92c0))
- A walk named by two of its pieces is lifted once, where each piece's name drew the whole walk's lane and key row again, and a walk lifted by a piece's name finds its departures ([093b65a](https://github.com/GMOD/bandage-core/commit/093b65a369e2326bcf08c173ea423f9ce6ae24bf))
- The walk rows key draws a gap's swatch at the height of a cause that is drawn, where a cut whose only gaps were unread keyed a 4 px band for their 1 px hairline, the two causes sharing their words ([617f715](https://github.com/GMOD/bandage-core/commit/617f715d0d36fcf25bf636f298ab4ce852b184eb))
- A force layout is turned to read each reference sequence left to right by that sequence's own points, where two sequences were fitted as one and the side the engine set one on turned the drawing a quarter or half turn ([7820d96](https://github.com/GMOD/bandage-core/commit/7820d96aff673f3e2248d2b49bdc46d856a41670))
- The walk rows key names the grey on-path strip only where the rows are tall enough to draw it, given the frame's pitch through a new pitch option, where a strip of rows under about 14 px keyed a strip it never drew ([d55a20e](https://github.com/GMOD/bandage-core/commit/d55a20eef10421ce5ac5403d804e2279a57f8b92))
- The SVG canvas ignores a move, line, curve or rect given a coordinate that is not finite, as Canvas2D does, where it wrote NaN or Infinity into path data and a renderer dropped the rest of that batched path from the token on ([c611e8c](https://github.com/GMOD/bandage-core/commit/c611e8c6745ee3d440dd73bc94749835f9dfaf7c))
- A self link or edge leaves a node along the first point inside its end that is not on it, and along +x where none is, where a node whose end point was repeated, as a zero-weight run's slice is, drew its hairpin as a point and its loop along +x ([9d7ca24](https://github.com/GMOD/bandage-core/commit/9d7ca242ff6828b2e554db8514b0b7bc7857411b))
- A gbz-base cut's GFA states in its header that it counts no node the reference passes more than once (rv:Z:*), and graphTablesGFA writes its tables' count there (rv:i:N), which gfaTables and convertGFAToGraph take over a count of the text's own walks, so one GBZ window reads "off GRCh38's path" as text in BandageJS and bandage-figure as it does as tables in the plugin, where the text counted its cut's reference walk, found 0 and read "of its own" ([1ea2715](https://github.com/GMOD/bandage-core/commit/1ea2715603b6ca477d4c676ee96398fcd52da4fc))
- A graph anchored on a path other than the one its count of nodes passed more than once was made for counts that path's own from its visits, where loadGraph with referencePath B kept the first walk's count and a B that passes a node twice read as passing none; a source that states no count still has none ([26e7943](https://github.com/GMOD/bandage-core/commit/26e79431eba33926ddcb24509a5997d3485466a3))
- A force layout of a backbone on several sequences reflects its alleles below by counting each against the sequence drawn nearest it, where one level for all counted the lower sequence's alleles as below wherever they lay ([d89da11](https://github.com/GMOD/bandage-core/commit/d89da119efadae228621e9efa1d21724633e4025))
- A lifted walk's lane under the reference ramp takes, at a node the reference passes more than once, the pass its walk row places the step on, both reading placeOnReference in pathAnchoring: the pass a walk file's tables state, else outward from the walk's first step on a node passed once, across its pieces, the pass that abuts taken of two as near; the lane placed its steps itself, starting over at every piece, taking the first pass where a piece began on such a node, breaking no tie and reading no stated pass, so >r>u2 under a reference walking u1, r, m, r, u2 was inked for r's first pass over a row drawn at its second, and a step the tables state off the reference or at a pass the cut lacks was inked as on it ([642fe7c](https://github.com/GMOD/bandage-core/commit/642fe7c0318e0c8f677637f6f9be04ee6dc4eda8))

### Other Changes

- Tube map: a small variant over a reference allele whose two ends are another walk's cuts is drawn as its own node, where it was folded into a merged node its walk never steps and so read as a deletion that lost the walk bp; a walk with no step on the reference has its node at a finite position ([402d7ae](https://github.com/GMOD/bandage-core/commit/402d7ae10cc1e404f0eaadcd36395fd20c67a52e))
- Tube map: bundling keeps the reference a tube of its own on a graph anchored by tags, which names no referencePath, where the reference was bundled under a haplotype taking its route ([f0b41ef](https://github.com/GMOD/bandage-core/commit/f0b41ef91ee32293f6371a51fbc2b5c30dd9e0df))
- Tube map: the reference-axis ruler ticks no position in a hole between boxes, where each stacked on the next box's left edge and the first was written there as that edge's bp, and it steps no finer than a bp ([cab44aa](https://github.com/GMOD/bandage-core/commit/cab44aa4f6142015d59c51d0ffcf6e83c929d60d))
- Copies on one stretch of nodes are named in compareIds' order, which reads TSPY2 before TSPY10 in a V8 built without ICU, as R's is, where localeCompare's numeric option did nothing; a family numbered after a hyphen or a dot is counted by its stem alone, "3 SNORD116 genes" ([9ab0151](https://github.com/GMOD/bandage-core/commit/9ab0151d029484f7a0e675aea3deed0d27b9bf4d))
- A link's end on a fold names a reference whose name states no sample by its contig alone, chr1:101 where it read "chr1 chr1:101", and leaves a generic sample out as the key does ([8186be4](https://github.com/GMOD/bandage-core/commit/8186be4a236ebd457ff98b4cefa29832fa00d529))
- The line counting haplotypes with no step or no walk here groups the digits of each count, as it does the total's ([3ec049e](https://github.com/GMOD/bandage-core/commit/3ec049e1db10e6b3b0e075c36c760ce6c699cdd9))
- EdgeWidth's default is walks, as the figure's settings have had it ([3341e98](https://github.com/GMOD/bandage-core/commit/3341e98fb182a65bfd23ad12882610c5a5f6d0cb))

### Performance Improvements

- The lengths the size labels are placed from are one map while the lengths, shares and nodes they are made from are, so the label order cached on that map holds across pans, where a new map each frame re-sorted every node ([521f9bf](https://github.com/GMOD/bandage-core/commit/521f9bfe5369a9a470ce84613db4cea24707928b))
- The renderer keeps its paint groups when a host sets the node or edge highlights to what they already are, as both hosts do before every paint, where each pan frame regrouped every stroke ([434bc44](https://github.com/GMOD/bandage-core/commit/434bc441a5d0b42e065fc319db8beb9787538a55))
- Tables find a link stated twice by the pair of node ends it joins, a number, where each link built four strings; a million links took 0.7 s of this and take 0.2 ([de5e30e](https://github.com/GMOD/bandage-core/commit/de5e30ede5e86d403bc3ecbc6ef2cde76687a59f))
- The sample filter ranks each row once from a map of the names, where every comparison of the sort searched the list twice: 5,008 rows of 2,504 samples took 0.7 s ([56c27c5](https://github.com/GMOD/bandage-core/commit/56c27c5bb2ce6b7adc34ecdec92b92cd9aa40ee7))
- A thread fold reads a step's visit only at a collapsed site and names each walk's haplotype and thread once, where it built a visit for every step of every walk and copied a site's list at each: 277 ms to 7 on 800 nodes by 400 walks with no site collapsed ([6e6b808](https://github.com/GMOD/bandage-core/commit/6e6b808b723252be391390d8f9ffeea1123ebc1a))
- The tube map, the window trim, walk rows from a graph, padded feet and a thread fold read each step's visit through one stepVisits, which takes a segment's visits in the order they are filed and replays only a segment that has them in another order, where four of the five searched each walk's visits at every segment through a Map entry per segment and walk: 802,000 steps took 257 ms to find by replay and take 15, pathSteps 202 ms to 46, trimToWindow 256 to 99, walk rows 330 to 97 ([d3f8f1e](https://github.com/GMOD/bandage-core/commit/d3f8f1e028155bb900e86fb7032e496f0dada5e8))
- PaddedFeet looks a link up only for the steps of a run off the reference and reads a step's strand only there, where it built a link key, two strings, for every step of every walk: 3,000 nodes by 401 walks took 317 ms and take 222 (596 before stepVisits), 168 ms and 23 where no walk leaves the reference, and a force layout of the first with a stub engine 374 ms and 260 (637) ([c6426d8](https://github.com/GMOD/bandage-core/commit/c6426d85642881f22b271fc1df3562c99e0bc4e0))
- Ribbons pair each lower visit with an open run by searching the node's ascending offsets for the visits each run can reach, where every lower visit tested every open run in turn: walkRowLinks over 40 copies of a collapsed 200-node repeat in 11 rows takes 133 ms in place of 613, the same ribbons ([9afe2ea](https://github.com/GMOD/bandage-core/commit/9afe2eabc5c2151a21d6695a887c16821bc50fb6))
- The links a layout can leave out are found with a union-find that halves each path and hangs the smaller set under the larger, where it compressed only the node queried and hung sets in the order given, so a chain whose backbone links came first was walked in full on each later query: a chain of 20,000 nodes with a bubble at each takes 16 ms in place of 35 s, the same links ([378d050](https://github.com/GMOD/bandage-core/commit/378d050896820f38d6727223a83a5c8250c9c7d2))
- Segment orientation sorts by name only the segments with a link that the backbone's spread left unoriented, where it sorted every segment on every load: a chain of a million segments the backbone reaches takes 186 ms in place of 392, each segment oriented the same ([5cb316c](https://github.com/GMOD/bandage-core/commit/5cb316cfed0e506b10983c41a6f5a5e357610bcd))

### Tests

- The suite runs in node with no setup files, and the five files that draw on a canvas or parse SVG ask for jsdom themselves; the setup files, copied from jbrowse-components, replaced structuredClone with a JSON round trip for every test and built a jsdom for every file, 42% of the suite's time ([6e0f1ac](https://github.com/GMOD/bandage-core/commit/6e0f1ac023c5dffdcb750f0065f78034c1f9d6a3))
- A graph anchored by tags on a walk that is not its first counts the first walk's own nodes passed more than once when anchored on it ([1b6d2d6](https://github.com/GMOD/bandage-core/commit/1b6d2d6e08f96c1c93933825393569f679fa60aa))
- Walk rows hold where they place a step on a node the reference passes more than once: outward from the walk's first step on a node passed once, across the gap between two pieces, past a node not loaded, and by the pass the walk runs on into where two abut, none of which a test stated ([4db8f6d](https://github.com/GMOD/bandage-core/commit/4db8f6ddcbfab37e0e4a316f069a9164c283b800))

## [18.0.0](https://github.com/GMOD/bandage-core/compare/v17.1.0...v18.0.0) (2026-12-01)

### Other Changes

- No line explains a label or a picture that reads on its own, and every line left is keyed from a drawn mark. Gone: the length line, the range line, the lane line, "band: one site, several lengths", "thickness: haplotypes this long or longer", "thickness not drawn: …", and what a drawing folds as too small or a thread fold does not draw, which the owner keys at no overview (drawnMarks still counts it, tooSmallText says it, and figureData gives it as meta.notDrawn for a host to say outside the key). A band's pale stretch is keyed by a pale swatch, "not every haplotype this long", in the Marks group; a fold's off-reference chip says "off <reference>: sequence not compared", with the note only where no chip is drawn. The shares line is keyed where a placed label writes a share, the walks thickness scale where the drawn nodes, or the links drawn with them, vary in thickness, a halo where a node it rings is drawn in the view, and a tube map's off-reference chip where a box it draws is off the ramp ([b7c7b7d](https://github.com/GMOD/bandage-core/commit/b7c7b7d5459d26e09e9a1f2fc6f6d29763bd5575))
- A walk's lane head points along the walk's drawn line over the head's own length ([cee2190](https://github.com/GMOD/bandage-core/commit/cee2190fdf4e2f14a7ced24d291ca8147edbcf54))
- What a drawing leaves out as too small is in meta.notDrawn and no key line ([9658070](https://github.com/GMOD/bandage-core/commit/9658070b1fa3782417541a585c7e627b304d9347))
- A lane head on a node at least as long as its lane is wide points along that node where the line past it would turn the head back ([94cd31e](https://github.com/GMOD/bandage-core/commit/94cd31e5f631dd3567c469ea9f9f551481ad5258))
- The pale swatch is the thickest pale stretch in view, as drawn, and no swatchless note says a fold does not compare sequence ([97c6ccd](https://github.com/GMOD/bandage-core/commit/97c6ccd4434db8296df88d0f4d435ee4c4338766))

## [17.1.0](https://github.com/GMOD/bandage-core/compare/v17.0.0...v17.1.0) (2026-11-30)

### Other Changes

- RepeatName names the RepeatMasker family whose aligned bases cover more than half of a contig stretch, read from each bigBed feature's description lines and never from the feature's extent, with its class and the bases it covers; it names nothing where no family or two do, or where a description does not read as RepeatMasker lines ([a8e9c0a](https://github.com/GMOD/bandage-core/commit/a8e9c0ad23add84d6dbd432fb9b2ea7ba76e1cfc))
- A fold handed its walks' own runs gives each site's node its carriers, the rows leaving and rejoining the reference there with all their own bp read, of a length the node draws, and none at a site touching an edge of the drawn reference (foldThreads hands it the cut's departures, foldThreadRuns takes @gmod/gfa-tabix's ownRuns as ownRuns); chipCarrier picks a carrier with an annotation at most a given length, of the most carried length and first by path name; siteChip reads "2.9 kb · SVA_F · HG00642#2" and siteNameLines the hover's family, class, bp, contig interval and assembly, with "Other haplotypes here are not named"; size labels take nodeNames and try a node's name before its length ([0957f31](https://github.com/GMOD/bandage-core/commit/0957f318aaebe0f990e0c324099a13631a4fa7fa))
- RepeatName takes RepeatMasker alignments, each a family, its class and the 0-based half-open stretch it aligns over, and names the family covering more than half of a contig stretch; outLineAlignments makes them from the .out lines of bigBed descriptions, or none where a line does not read as one, so a host whose bigBed adapter keeps only each feature's first line can hand its own; the hover says the family covers more than half of the carrier's bp rather than how many, which a reader of first lines alone does not know ([ea39d0e](https://github.com/GMOD/bandage-core/commit/ea39d0ea28b55f543800098722b54b0409c5f777))
- A loop's length label tries the chip its nodes are named by in nodeNames before its length, as a node's does, where every node of the loop has that one name, so a collapsed insertion drawn as a loop off the reference can carry its name ([e2d1d66](https://github.com/GMOD/bandage-core/commit/e2d1d665ec10a069d3f5cd73a996a8951e29bb50))
- The hover states how many of the carrier's bp the family covers, since a reader that hands repeatName every alignment of the stretch gives the exact count ([91ad3eb](https://github.com/GMOD/bandage-core/commit/91ad3ebb9fc05caef2d44f8afe17ec5963720601))
- A chip is the family and the haplotype it was read in, written after the length the site's label states, so a site whose carriers differ in length keeps its range (chr2:25,999,420 read 2.9 kb, one carrier's, for 2,634-2,921 bp over seven) ([16efd2d](https://github.com/GMOD/bandage-core/commit/16efd2d46f755a186cf4c629f1701b8defae4a17))
- Format the named loop test ([79ba9fc](https://github.com/GMOD/bandage-core/commit/79ba9fc5aabec906a468979e214ed77e3cbecdd9))
- The hover's covered bp say whose length they are of, the carrier's, since the site's label may state a range ([9af6e4a](https://github.com/GMOD/bandage-core/commit/9af6e4ad9c68dc7bef441844550d2347201f4631))
- The core takes the published @gmod/gfa-tabix 10.2.0, whose ownRuns the site carriers are read from ([0d24ff9](https://github.com/GMOD/bandage-core/commit/0d24ff9e0024aa8b01f4afbfd3098a18e5d59e3c))

## [17.0.0](https://github.com/GMOD/bandage-core/compare/v16.0.0...v17.0.0) (2026-11-30)

### Other Changes

- Take the latest published dependencies: tubemap-core 2.2.0, gbz-base 7.4.1 and bgzf-filehandle 6.8.5, and among dev tools TypeScript 7.0.2, oxlint 1.95.0, oxfmt 0.80.0, tsrs 7.1.0-beta.tsrs5, vitest 5.1.2, jsdom 31.0.1 and @types/node 26.6.11 ([9407cbf](https://github.com/GMOD/bandage-core/commit/9407cbf9f22591cdb751734efe807ed9084085cf))
- Graph-fmmm-layout is pinned at exactly 1.0.2, so every reader resolves the same engine: 1.1.0, which ^1.0.2 admitted, folds RHD's reference into a hairpin under linearLayout ([daca617](https://github.com/GMOD/bandage-core/commit/daca617613ec28b79caab0e2f749c97db76daaac))
- No line for the drawing going on past the pane's edges, "graph's reference continues past the pane edge" and "drawing continues above or below the pane" gone with their options (stripOverhangs, runsPastEdge), their section and the overrun swatch; a test holds every marked scene's key, full and compact, to none, and the tab's swatch to the runs-on line alone ([5eb8c36](https://github.com/GMOD/bandage-core/commit/5eb8c36193ebfbbbe3a3225b30f9bcac1eb71560))
- Track fit: edgeOverruns and drawEdgeMarks, which placed the triangles on the pane's top and bottom edges, are gone, and drawnSegments takes no node subset, which only the counted nodes' overrun marks used ([7f8e108](https://github.com/GMOD/bandage-core/commit/7f8e1087e8ad8581185160de249673322aeabc93))
- Reference strip: no triangle or cleared cap at an end the graph's reference runs on past (stripOverhang and drawOverhang are gone); a lit span runs to the pane's edge and is open there, and one wholly past an edge is not outlined; a test holds a strip whose backbone runs past both edges to its blocks alone ([938916a](https://github.com/GMOD/bandage-core/commit/938916a1884c8a104657f9ed87e5fac72237467f))
- Format the key and strip changes, and the key test's lines no longer shadow its entries helper ([9918f82](https://github.com/GMOD/bandage-core/commit/9918f8283f0c24e89ea75fc13fb75300bf4976fd))

## [16.0.0](https://github.com/GMOD/bandage-core/compare/v15.1.0...v16.0.0) (2026-11-29)

### Other Changes

- A folded graph's node depth counts the haplotypes that walk 1 bp of the node or more and its link passes and thickness keys the haplotypes that take them, each once; foldedNodeTitle and foldedNodeLines give a folded node's hover as its length or its alleles' range and span, how many haplotypes walk it, those opposite to the reference and who by sample#haplotype, a reference node at the read's first or last base stating only the end the read did not stop at; a link's ends on a fold are places on the reference, never a node's name; a thread's key names it by sample#haplotype and says what its haplotypes differ by in smaller differences not drawn; and a thread event is data with no text ([72f47c2](https://github.com/GMOD/bandage-core/commit/72f47c224022a311baabc4066f37415285fccd5d))
- A folded node's hover lists opposite to the reference only haplotypes that walk it, drops the per-thread smaller-differences lines, and states the reference its carriers replace from graph-fold's replaces; links and shares count the haplotypes that walk both ends; a thread fold folds small sites at its own threshold and keys one ([4b0557d](https://github.com/GMOD/bandage-core/commit/4b0557d1a50d124ba31ef4c25b4cf1a68f02fb1f))
- False keys no count of haplotypes, neither a lifted thread's count line nor a node or link thickness, in the full key or the compact one, for a host whose own rows give each count ([f9ad03e](https://github.com/GMOD/bandage-core/commit/f9ad03e10f76a04316decedd44bb4ea1672fbbdb))
- A folded thread's path goes past a reference node beside a branch that none of its walks walks 1 bp of, so the branch links to where its carriers rejoin the reference and no link is walked at both ends by no haplotype ([dfb8e51](https://github.com/GMOD/bandage-core/commit/dfb8e51dbf9daa77394316884d9b68ae2f339456))
- False writes no loop off the reference its length, in the figure and its data, while a placeholder still writes its own, for a host whose own rows give each size ([270d19c](https://github.com/GMOD/bandage-core/commit/270d19ca5f592f75a3fe7852f8b0e0fb6d44ac57))
- A fold's links are walked: with graph-fold's exact breakpoints a branch links to where its carriers rejoin, so passedBy is gone and no link of a fold of any fixture, cut or runs, is walked at both ends by no haplotype; a cut record that steps a node placed on the reference the reference's own record does not step is cut there into pieces with unstated ends, and a piece with no step on the reference's record is left out, so the chr16 segdup cut folds as its runs do and no reference bp count as a haplotype's own; the key says a node off the reference groups haplotypes by where they leave and rejoin it and by length, not by sequence ([d9600b5](https://github.com/GMOD/bandage-core/commit/d9600b5ae23c08ddbf7d411cc95b2ae5b6b6b5ba))
- 'collapsed', the default, folds every allele of a site that carries sequence into one node at its longest carrier, drawn as a band as thick at each point as the haplotypes at least that long, with a tick at each length a haplotype has and a lit thread's lane stepping over its own haplotypes' lengths alone; sites: 'open' draws a node per run of lengths within the threshold, and openSites opens one site; a branch node names its site ([8e5d8e2](https://github.com/GMOD/bandage-core/commit/8e5d8e241b91cd732202bb925b968a03afe529dc))
- The key line for a node off the reference follows sites: collapsed, it holds every length at its place, as thick as the haplotypes at least so long, a tick at each; open, it groups near lengths ([4c70e93](https://github.com/GMOD/bandage-core/commit/4c70e935c9e196c4b1aadc9b50d149e972077e91))
- Track sizing: grow is the default and scales the whole cut into the most the track grows to; trackScale gives every reader the scale, clipsToReference is true for fixed only, and no label claims the view's zoom ([bae6357](https://github.com/GMOD/bandage-core/commit/bae6357d3721b7c16c8336826c4e1f5a5f17d3a2))
- Track sizing: fit is the default; a node off the reference hanging by one end, a loose chain whole, leaves the scale (oneEnded, countedNodes), and a length on a node running off the pane stands on the stretch the pane shows ([6d69d18](https://github.com/GMOD/bandage-core/commit/6d69d181388e16f9453c5f2565358f808407b076))
- A band option, 'stepped' by default or 'plain', and no ticks: a stepped band steps only where node width counts haplotypes, else it and a plain band draw at full thickness, solid to the shortest of graph-fold's groups and pale past it; a lit thread crosses a band as a lane of one width in its own slot over the band in grey, and a band off it keeps its shape faded; a thread's not-drawn amount is what each haplotype differs from the band as drawn; the key gives short entries for the marks drawn, the hover each length with its haplotypes, a band of several groups keeps its range label, and threadsThrough, eventsAtNode and openBranchSpan leave the index ([fded165](https://github.com/GMOD/bandage-core/commit/fded1654fe135ca1f1a482b8b8196ddc10d3fc7e))
- What sites, band and openSites draw for a folded graph ([1c288dc](https://github.com/GMOD/bandage-core/commit/1c288dcc206e17762ba3f13e67eea53a522042b8))
- Length ticks come back as a ticks option, off by default, on foldThreads, foldedGraph and foldThreadRuns and recorded in graph.threadFold, which buildGeometry's own ticks overrides: on, a stepped band ticks each length, a plain band each group short of its end, a lit lane the lengths its thread's haplotypes have there (threadLengths) with the band's end a little inside it, a faded band keeps its ticks, and the key says what a tick is only where one is drawn ([340ff2d](https://github.com/GMOD/bandage-core/commit/340ff2d674a321ab6158dadf1fcdecef312ddf9c))
- One encoding statement in place of band and ticks: encoding.site states thickness by reaching or haplotypes, lightness by reaching and ticks by lengths (siteEncoding.ts, STEPPED_SITE and PLAIN_SITE), unknown values read as unset; the fold reads thickness and lightness and records its statement in graph.threadFold.encoding, buildGeometry's own encoding.site sets ticks without folding again, thickness by reaching draws plain where node width does not count haplotypes, and the key keys each stated channel a drawn band varies in from one table, which a test holds both ways ([53cdd5d](https://github.com/GMOD/bandage-core/commit/53cdd5d027aba886ad4952c7c598b79ef12b7f78))
- The plain band is what a drawing gets where no site thickness is stated: siteEncodingOf reads no thickness, or one it does not know, as PLAIN_SITE's thickness by haplotypes and lightness by reaching, ticks kept, and a stated thickness by reaching stays the stepped band; the fold records the plain statement, and the docs and tests that took stepped for the default say so ([7c67532](https://github.com/GMOD/bandage-core/commit/7c67532175aed52fca58c629ae429b262b2c982c))
- A graph with walks that writes lengths beside its lines says "length: sequence off <reference>" again, folded or not, where it shows a node off the reference; the pale stretch of a band reads "pale: not every haplotype this long" ([2b4892b](https://github.com/GMOD/bandage-core/commit/2b4892b81426ace2f9cdb01e67eb1f3b0006b9c6))
- A span of lengths rounds both its ends as its decimals are chosen, so it never writes one length twice ("42.95–42.95 kb" is "42.95–42.96 kb"), and writes one value where its ends would read the same ([861dd1e](https://github.com/GMOD/bandage-core/commit/861dd1e69c23bc728353b779ae65e3dcef775cb0))
- What a fold does not draw includes an inversion shorter than its size: "sequence shorter than N bp that a haplotype adds to <reference>, or skips or inverts of it, before rejoining it" ([17ca7db](https://github.com/GMOD/bandage-core/commit/17ca7db255fa2339e5f13ed9f9fa6baf6582ce20))
- Sequence off the reference that replaces none of it says the two reference bases it lies between, "between <reference>:N and N+1", as "in place of" says the stretch it replaces, not "inserted after" ([bf15144](https://github.com/GMOD/bandage-core/commit/bf15144aed25b7b8a82e1e87ae494b64eea49476))
- The not-drawn line reads "not drawn: sequence under N bp that a haplotype adds, skips or inverts before rejoining <reference>" ([70f55c6](https://github.com/GMOD/bandage-core/commit/70f55c6280401ee8ad4fc659b01e8be3dc82ca38))
- Take the published graph-fold 2.0.0 ([74e3181](https://github.com/GMOD/bandage-core/commit/74e3181ca5c974f697a6533a6e92a97509450a99))

## [15.1.0](https://github.com/GMOD/bandage-core/compare/v15.0.0...v15.1.0) (2026-11-27)

### Other Changes

- A walk row's bar has a contig axis only where each of its records states a span its own steps fill (spanStated), so a W line with `*` for its start, or a stated span its steps do not fill, gives no row position, no genes on the row and no location to open; a hover position and stretchSpan read the same spanStated, a hover checking each piece rather than the walk's whole range against its extent ([642767b](https://github.com/GMOD/bandage-core/commit/642767b144886e07658641b82e4e0dab77e533d0))
- Two tests' records state the spans their own steps fill, as a loader states them: the pass figure's reference W line ends at 52, its steps' bp, not 42, and the strip test's tag-anchored records carry the ends their P lines would give ([7470595](https://github.com/GMOD/bandage-core/commit/7470595dfe69ff277c8f6d3dd8ed0eda8c3f8466))
- A window's trim and a popped bubble are tested to give a walk whose stated span its own steps do not fill no range or position, which a planted stretchSpan reading only a stated end passed every test ([0b73e09](https://github.com/GMOD/bandage-core/commit/0b73e090a4a5346fd365f5b9f778375846d75a3d))
- A walk row carries where its bar lies along its walk's own steps (`along`, WalkAlong) apart from its contig axis, so a row whose records state no span its steps fill still marks where its walk passes a hovered node, finds the node under a point and draws its inks across its breaks; only contig positions (the row's position, its genes, a location to open, the ramp and pass placement) read the axis ([dc529d8](https://github.com/GMOD/bandage-core/commit/dc529d8dc9c23e679c42bc47a9cc6af057d4050f))
- A row with no contig axis is tested to colour its bar past a break by the bp the break holds, which a planted ink reading the break off the contig axis passed every test ([71b041f](https://github.com/GMOD/bandage-core/commit/71b041f6889d80005df6a1dbb038cbf5c9270073))
- A walk row folded to threads has a contig axis only where its thread states a span the fold's lengths of its steps fill, as any other row does, not wherever its first record states a start; every row keeps its place along its own steps ([7195515](https://github.com/GMOD/bandage-core/commit/7195515070f5e02af7762e0295353d606c3d2a5b))
- No walk row folded to threads has a contig axis, as the fold draws its steps at lengths not its own and a matching total proves no position inside it; every row keeps its place along its own steps, so strip ticks and the node under the pointer stay ([ec5a820](https://github.com/GMOD/bandage-core/commit/ec5a8200912f69f69ef2c3c887ea57a7ae8c527b))

## [15.0.0](https://github.com/GMOD/bandage-core/compare/v14.10.0...v15.0.0) (2026-11-27)

### Other Changes

- A folded graph states a walk's range only where its data does: GraphPath carries a W record's end from the tables and from GFA text, a thread takes its record's end and contig only when it is that one record, foldedGraph no longer sums its drawn node lengths into an end, and WalkHighlight's range is that stated span, undefined on a thread of several records or one whose record states no end, while its new extent, the old range, keeps measuring progress, the key's gaps, pass bars and row inks; walkPosition returns { onWalk, at } and gives no position on a thread, so a host can no longer say a node on a folded walk is not on it; a thread named "piece 2" no longer carries that into its range's contig ([de30801](https://github.com/GMOD/bandage-core/commit/de30801fcda1ff5b9ffe575b2ea2bc7fbd1bbb51))
- A walk's range is the span its records state on every graph, not only a fold: GraphPath.end is set only where the start is stated, from a W record's end, a P name's `:start-end` or vg range, or the start plus the record's own steps where only the start is stated, a P name with no coordinates being its own from 0; a W record with `*` for its start gets no range and no hover position, through the text and the tables routes alike; a folded P thread keeps its name's span, named once and read as the reference where it is; walkPosition counts from the drawn extent only where the walk states its start and its nodes are drawn at its own lengths (WalkHighlight.ownLengths); on a fold, pass titles drop their bp and a pass bar runs along the walk's drawn route with no bp ticks; row inks take the stated range, as figure data's key columns do ([8f65ab9](https://github.com/GMOD/bandage-core/commit/8f65ab9a260537e421cf45b274a47b6ee87205e3))
- Pass spans a host states in a walk's own bp colour no pass on a fold, where its drawn steps do not lie at those bp and a node near a span's edge took the neighbouring pass's colour; a walk's pass runs, which on a fold are bp along the drawn route, colour no walk row, in core's row inks and in figure data, whose key rows now say ownLengths so walkRowInks skips them alike ([f3afee7](https://github.com/GMOD/bandage-core/commit/f3afee7d9bf9a42987ecb42e2bd0faa77ba44a11))
- A popped bubble's and a trimmed window's walks range from their first kept step's start to their last's end (pathAnchoring stretchSpan), and carry an end only where the record states a span its own steps agree with, so neither prints the whole record's end; a hover gives a position only where the walk's stated span and its own steps agree end to end, so none falls past a stated end; a P line's name is read as gfa-to-tabix reads it (pathRecord), its `:start-end` a range only where its steps span it, on every route; figure data exports passBars, each pass bar's bp and whether it runs along the walk or its drawn route, and walkRowInks takes keys without an ownLengths column ([ce7d669](https://github.com/GMOD/bandage-core/commit/ce7d669ee57d0569657027b8d72282f7749d667f))
- A walk's range runs from its least start, a stated stretch before its first record included, to its furthest end, not its last-starting record's; both are tested, as a review's planted mutants of each passed every test ([813060f](https://github.com/GMOD/bandage-core/commit/813060ff7a37321cedc6bac4afdad84d7638a52b))

## [14.10.0](https://github.com/GMOD/bandage-core/compare/v14.9.0...v14.10.0) (2026-11-26)

### Other Changes

- @gmod/gfa-tabix 10.1.0 installs without waiting out the minimum release age, as graph-walks' releases do ([82bb29c](https://github.com/GMOD/bandage-core/commit/82bb29c61d3c7494a371c095bdf4a61dac1e3a20))
- Graph-fold 1.3.0 and graph-walks 9.3.0 are pinned, their lockfile entries marked placeholders until they are published, and a thread's variation no longer counts distinct walks, which graph-fold 1.3.0 dropped ([034852e](https://github.com/GMOD/bandage-core/commit/034852e044b831ad60d76f0f3dc895a0543a14ff))
- A walk-file cut's walks carry what lies past their ends, read as graph-walks' fragmentRuns reads them, and foldThreads hands them to graph-fold, so a walk that leaves the window draws a branch of its true size that continues past it where it was said to start or end inside the window ([b4896e1](https://github.com/GMOD/bandage-core/commit/b4896e14206a5105ea2fb5c151b184d17bd3c1e3))
- FoldThreadRuns folds a window's walks read as runs, graph-walks' WalkReader.runs mirrored as WalkRunsTables, to the graph foldThreads draws of the same window's cut, with each walk's ends, and refuses runs of a file that does not state its reference passes no node twice ([b4e7c60](https://github.com/GMOD/bandage-core/commit/b4e7c60144190e94167c5cbd11a90e9a858b83e1))
- The hosted cuts fold the same from their runs as from their steps, by what is drawn and by the ordered figure, and scripts/fold-runs holds that over a walk file with mutants broken at the seam ([0ff56f3](https://github.com/GMOD/bandage-core/commit/0ff56f3ac28dbffe199aecb3fe3298122cd08fb2))
- Scripts/fold-runs swaps the haplotypes of the first two walks whose swap changes a thread's count, and shifts end kinds both ways, so no mutant it runs is one the fold cannot tell apart ([cf70971](https://github.com/GMOD/bandage-core/commit/cf70971e53c37610fe1945d4ed90285232bb306f))
- FoldThreadRunsInput tells runs it can fold by their input, the new tests throw on a fold refused rather than expect inside a branch, and test_data is typechecked so the hosted fixture loader has its node types ([49ae797](https://github.com/GMOD/bandage-core/commit/49ae797a2385fb553bdb14aa4f0ade275599d149))
- FoldThreadRuns reads the walks that depart across the whole window from the runs' departing, graph-walks 9.3.0's WalkRuns mirrored, so the key says such a walk has no step here without a departing option ([98ec6fa](https://github.com/GMOD/bandage-core/commit/98ec6faf028b9fd84136b868d68fc71b4c96f51e))
- PathLegend reads only each path's name, so a host can list walks it holds as names without their steps, as a fold read from runs does ([73b32d1](https://github.com/GMOD/bandage-core/commit/73b32d1d3805d1f77f2341b73988904b75c5ad3d))
- Walk files are read with @gmod/gfa-tabix 10.1.0, graph-walks renamed, and an end with no step past it on the reference is `nowhere` as gfa-tabix and graph-fold name it; the typecheck file holds the mirrored tables to gfa-tabix's ([46145e9](https://github.com/GMOD/bandage-core/commit/46145e9df0f4cd0e5d3f4f414db77058baad62cf))
- FoldThreadRuns refuses runs whose haplotypes are in more than 1.5 pieces each, as across the pericentromeric tiles, so a host cuts the window under the cut's own budgets; fragmentRuns is given the file's holes ([b5cf1dd](https://github.com/GMOD/bandage-core/commit/b5cf1ddce0f2410b7c0a877d3afdcfa438ac875c))
- The strip outlines a lit span only as far as it shows it, open where the pane cuts it and the edge's cap where it lies wholly past, with no leader; renderHighlights takes a casing ink that outlines each lit node; an event of a branch that continues past the window carries its far breakpoint, and openBranchSpan spans its node out to it; nodeHoverName leaves a fold's own sequence unnamed ([a71ed61](https://github.com/GMOD/bandage-core/commit/a71ed6166158942ec02ae0a24cb6d2d34970d550))
- StatedReferenceSpan gives a node only the span the data states, none for an allele with one flank in reach; replacedStretchText says the stretch an allele stands in place of or the point it is inserted after; nodeEndLabel and edgeHoverText's endOf name a fold's own sequence by its length; the casing is a hairline of ink a gap of paper off the node, so it reads as an outline at any width; drawReferenceStrip's caps are tested through to the stroke ([bfb93a6](https://github.com/GMOD/bandage-core/commit/bfb93a612d50d6c30fa14fc7c62914c96a08a3d0))
- The lockfile takes graph-fold 1.3.0 as published, in place of its placeholder ([7accd20](https://github.com/GMOD/bandage-core/commit/7accd20bd4222e45067e5cdf26f31b5ba54650bd))

## [14.9.0](https://github.com/GMOD/bandage-core/compare/v14.8.0...v14.9.0) (2026-11-26)

### Other Changes

- SkipMidpoints reads where each drawn skip's middle lies from the drawn ink, by link index in layout units: halfway along its arch on screen, gaps between dashes counted, or the middle of the band where only lifted walks' lanes draw it, so a label can sit on a deletion's arc ([dec858f](https://github.com/GMOD/bandage-core/commit/dec858fc9b90f8508dace72600e5280c21c905ed))
- Graph-walks 9.2.0 installs without waiting out the minimum release age, as its earlier releases do ([ac21327](https://github.com/GMOD/bandage-core/commit/ac21327678c03e1db342c84aba03f370f6c101fc))
- A span of lengths in one unit is written to as many decimals as it takes to be as far apart as the lengths are, down to 1 bp: alleles of 3,650 and 3,655 bp read 3.650–3.655 kb, where 3.6–3.7 kb stated a 100 bp spread ([4f4d2d0](https://github.com/GMOD/bandage-core/commit/4f4d2d02b145232bc961fe1c4f5f35b5ee08d28b))
- ThreadsThrough gives each thread the line a hover writes for it, opening on its count, so a lone haplotype reads "1 haplotype: HG00097#1" rather than a bare name under a wider thread's "4 haplotypes on 4 distinct walks" ([56d4f9b](https://github.com/GMOD/bandage-core/commit/56d4f9be06bc0e9289d651e7aa3879f3346a1dcd))
- NodeShares writes on a skip's arc the share of haplotypes that take it, at the middle of its arch as drawn (skipMidpoints), so CFH's 85 kb deletion reads 30% over the 70% on the stretch it skips; a skip's share is placed last on a ration of its own and never crowds out a length or a stretch's share, as C4's three arcs took its 67% and 93% when they shared the ration ([db2b38f](https://github.com/GMOD/bandage-core/commit/db2b38f4ce4367ce51aa8aad8960b2c89412dd83))
- Under a lift the key's node and link thickness swatches are drawn in the ink and fade the unlit marks are drawn in, LIFT_BACKDROP_COLOR at the lift's liftFade, where they were the off-reference charcoal and the plain link grey that no mark of a lifted drawing uses; a drawing with no lift keys its thicknesses as before ([3ba54dd](https://github.com/GMOD/bandage-core/commit/3ba54ddaea1e54148d703ba92f05a93047863a60))
- CompactKey lays a figure's key in two lines where it can: the lit threads by their counts alone, "314 haplotypes", with the other haplotypes, then on a line of its own "%: of the 464 haplotypes drawn", the skip and "differences under 1 kb not drawn"; the lane note goes, as a lane's count states it, and a thickness is keyed in one entry, "depth 2 to 464" or "links 1 to 325 walks", only where the unlit nodes or links vary in width, every other entry kept where its mark is drawn; off by default, so every figure is as it was ([8e9c942](https://github.com/GMOD/bandage-core/commit/8e9c9424d7a084cbf70582fabc40c55b59f4391f))
- Under compactKey a one-haplotype thread that is a piece of its haplotype keeps its piece count, "1 haplotype, one of its 3 pieces here", so a haplotype in three pieces no longer reads as three haplotypes ([dafea72](https://github.com/GMOD/bandage-core/commit/dafea72996dbc0e96a98c41e893dbe81ea02480c))

## [14.8.0](https://github.com/GMOD/bandage-core/compare/v14.7.0...v14.8.0) (2026-11-25)

### Other Changes

- A figure's liftFade sets the opacity of everything off the lifted walks, 0.3 where absent: the lift carries it to the batch, so the renderer's faded layer, the key's faded inks and the figure data's alphas follow it, and a host drawing thin nodes can keep a branch no lifted walk takes in sight ([e0b5139](https://github.com/GMOD/bandage-core/commit/e0b513966234e73a0c7750979d9d38b58151bb8d))

## [14.7.0](https://github.com/GMOD/bandage-core/compare/v14.6.0...v14.7.0) (2026-11-25)

### Other Changes

- The graph key counts the haplotypes asked for that the cut holds no step of, as those with no step on the reference here and those with no walk here, so a window where none of the chosen haplotypes is drawn no longer reads as all of them matching the reference ([46f97cc](https://github.com/GMOD/bandage-core/commit/46f97cca6c20929ba350150425bc3e9b78b35eb9))
- Thickness by walks is the passes the walks make, on one linear scale for nodes and links, so the widths at a fork add up and a skip one walk of nine takes draws at one walk where it drew 4.4 px; a skip under uniform links is as thick as a link, its dashes alone saying it skips; the key keys nodes and links by walks as one thickness of every walk, half and one, and says when walks with nodes not loaded leave the thickness undrawn ([d3adc52](https://github.com/GMOD/bandage-core/commit/d3adc52cca7e2bb54a6aa0ce857cba39b8a8ee0f))
- A node no walk steps, in a graph with walks, has no pass: its depth is 0 where it was floored at 1, so thickness by walks draws it as a hairline keyed "0 walks" and not as one walk, and by depth it draws at the scale's floor ([de105e4](https://github.com/GMOD/bandage-core/commit/de105e495e30bf8e6335bb0949d0db550d8d8e45))
- An allele far shorter than the reference it replaces is padded to half that reference by route nodes on its links, drawn dashed along them, so a 13 bp or 2 bp allele in place of kilobases no longer lets the force layout close the reference on it as a loop, the drawing of an insertion ([5d82415](https://github.com/GMOD/bandage-core/commit/5d82415081eee9221ce5fd860080497e371394e8))
- A skip too short on screen for full dashes is a low arch a level above its chord, dashed shorter, where it followed a route node never shorter than the layout's least node into a curl larger than the reference it skips, drawn as a plain stroke keyed "short skip"; every skip is one dashed mark under one key entry, and the reference's nodes carry no length label, whose "539 bp" beside such a curl at SV-del-100k+ read as the size of a 3 kb skip ([3857ee0](https://github.com/GMOD/bandage-core/commit/3857ee08b27dcb552647e853282a74334a13d530))
- A site folds where its bp at the reference's px a bp is under 3 px and comes back at the deepest zoom, whatever length the force layout drew it, so a 312 bp insertion the layout drew a few px long at a 100 kb window is drawn and a few-bp site it drew as a large curl folds; the key's "under N bp not drawn" is that threshold, so every site at or over N is drawn ([01dc30b](https://github.com/GMOD/bandage-core/commit/01dc30b29d31c82fcf70a23991c72be42fda7aaa))
- The renderer's paint-order tests tell two skips apart by their walks, now that every skip under uniform links is as thick as a link and a short one is dashed like the rest ([e5426ce](https://github.com/GMOD/bandage-core/commit/e5426cec87133bf18c44dfbdbc36a930343e468b))
- A reference node some shown walk reads against the reference carries heads pointing against the reference's direction, keyed "walked against GRCh38's direction", so an inversion no longer draws like a bypassed loop; which walks do is exact from each visit's strand against the reference's there, and a hover names them ([76ed94b](https://github.com/GMOD/bandage-core/commit/76ed94b38387730fec8873a81adc853ec1c16f43))
- The thickness, padded-allele, fold and inversion changes pass lint and the formatter: no type assertions in the padded feet, and the visit loop reads its slot once ([c3f7030](https://github.com/GMOD/bandage-core/commit/c3f70304efc52a632319608e1291d158c31aaff3))
- An allele is padded only where its walk skips forward on one pass of the reference, reads both reference nodes as the reference does or both against it, and the route the layout can draw is at least its shortest node; a tandem duplication, an inversion or a revisited node with a junction base is not, nor is anything in a graph without walks, so the rGFA segments track draws as before ([223c2b4](https://github.com/GMOD/bandage-core/commit/223c2b4d2cbbd74252c44445580acf26dcd0b13f))
- The curve-length and stroke-cover helpers the fold no longer reads are gone ([26c980b](https://github.com/GMOD/bandage-core/commit/26c980bb02d48dddab45441465cb89c0a537e3c3))
- Thickness by walks counts passes on nodes and links alike, a walk taking a link twice counted twice, so the widths at a fork add up on a repeat; the most passes in the graph draw contigThickness thick, so a window of GRCh38 alone draws no hairline; figures default to walks as the view does; depth draws uniform too while walks hold placeholders, with the note saying whose, and the link key reads link passes only; heads for walks against the reference draw at every zoom, on no node the reference reads both ways, and figure data exports them ([a95bdd1](https://github.com/GMOD/bandage-core/commit/a95bdd1083f9e09aa093d00ef3ca432694004b8c))
- A graph whose reference passes a node twice, a collapsed repeat such as impg's syng graph of C4, pads no allele, since a run's ends there lie on more than one pass; the lifted threads on that graph follow their links' ink again ([be0d745](https://github.com/GMOD/bandage-core/commit/be0d745323975af3f89b6ff71ad06fb03a0a8200))
- A padded allele's routes are sized on the engine's own scale, after the runs are merged, so whether a site is padded and how long its arm draws against the reference no longer hang on how many nodes its flanks are split into; at SV-del-100k+ and SV-rep-10k-100k the arm drew many times longer than the reference it replaces ([57a66fa](https://github.com/GMOD/bandage-core/commit/57a66fae44ee88c9ee28b9e9410ee45a4249ccb2))
- A graph without walks, as the rGFA segments track is, draws its skips and labels exactly as before, the plain short skip, the 2.2x dashed one and the reference's lengths, and only a graph with walks takes the low arches, link-width skips and unlabelled reference; a walk stepping a node twice keys "walk passes", depth always keys "depth N", by frequency draws uniform beside placeholders with no AF tag, heads against the reference draw in the one haloed ink their swatch shows, a skip whose ends lie under a pixel apart has a key entry, and the absent-haplotypes note says "samples" for sample prefixes ([8113f3e](https://github.com/GMOD/bandage-core/commit/8113f3ed03aad43988cccce940a0a123b2733dd8))
- A padded arm is sized by the loaded reference between its run's ends, as a deletion's route is by its bypassed nodes, so reference the cut did not load no longer lengthens it; each padded foot carries the span it skips and its allele's bp, and footRoutes returns the feet it keeps ([8a646bb](https://github.com/GMOD/bandage-core/commit/8a646bb1e2f3c3034e361d3fea710d5b0aba09bd))
- With walks, a skip or padded arm too short on screen for full dashes draws as a low arch over its feet, never higher than its chord is long and never past its feet along it, rising a third of its span or a level, whichever is more; nested skips rise by the skips inside them that the fold draws, not those it hides, so the 3,146 bp skip at SV-del-100k+ no longer stands four levels high as a teardrop wider than the reference it skips ([e8bcdae](https://github.com/GMOD/bandage-core/commit/e8bcdaede673e234835df00c6d14d7287ec2f0d1))
- With walks, a skip whose span on screen is under a level or three times its stroke, the sub-pixel one included, is left out rather than drawn as a dot or a black blob, and the key's one "not drawn" line counts it as "N skips too short on screen to draw"; the "skip, its ends under 1 px apart" entry and SUB_PIXEL_SKIP_KEY are gone ([e000f31](https://github.com/GMOD/bandage-core/commit/e000f31c963c390657ab8283d53c382b781829d8))
- A stretch read against the reference takes no head where its abutting nodes together fall under the fold's threshold, so a 1 bp node read backwards vanishes at overview as its site does, while a long inversion split into small nodes keeps its heads ([92852d1](https://github.com/GMOD/bandage-core/commit/92852d17de107cf169170b8dced0631bc0770162))
- One flag says thickness by walks fell back to uniform for nodes or links, and the "thickness not drawn" note sits under a "Thickness" heading, or under "Link thickness" when the nodes keep their own scale, never under "Node thickness" when links are undrawn too ([9decfd9](https://github.com/GMOD/bandage-core/commit/9decfd9455100aae42261bea06aa6997c5bd26b3))
- A padded foot a force layout routed is a skip everywhere it is drawn as one: skipAt finds it for a hover, which says "skips 1,839 bp of the reference, replaced by 2 bp" and where, and figure data marks it deletion: true, so ggbandage paints it over the nodes; a test at the fit measures in px that padded arms under 33 px across and a skip over folded skips stay within the reference between their feet ([f6ee806](https://github.com/GMOD/bandage-core/commit/f6ee806909451dac5cbf26c79ba09f2da91df878))
- A test holds the "thickness not drawn" note to its heading: under "Thickness" when nodes and links both fall back to uniform, under "Link thickness" when the nodes keep an AF scale ([e7fd7f7](https://github.com/GMOD/bandage-core/commit/e7fd7f7012c66d4fa5c76a3957e50ebc3a6c1137))
- The paint-order tests follow skips with walks: the short skip crossing a long one is long enough on screen to hold its arch, and the plain-link skip painted over a dashed one is a graph without walks', the one that still draws it; the new tests typecheck ([6b8acaf](https://github.com/GMOD/bandage-core/commit/6b8acaf06ad2df6451fb84102d53b5f40ff8aac9))
- The skips too short on screen to draw are part of the fold, worked out before the build as the folded sites are, so a key sized before the fit counts them as the drawing after it does; RenderBatch.skipsTooShort is gone, and heads on small stretches vanish whenever sites fold ([c3fd718](https://github.com/GMOD/bandage-core/commit/c3fd71885200c02f014e8445750d704d49ec6a07))
- The skips too short on screen are worked out again only when the lifted walks' links change, not when a highlight fades others, so such a build keeps its heads' spread; the key test's hand-built fold has the field ([f3fa5ac](https://github.com/GMOD/bandage-core/commit/f3fa5ac3b193960954a4e28edf5e2e6ea1a074b5))
- The too-short skip test asks first whether the skip is drawn, so on a build without the rule it fails by assertion ([bb8a9f9](https://github.com/GMOD/bandage-core/commit/bb8a9f9cbbb81bbd96b2b2a1bb34507bfd019551))
- The drawing and CLI docs say a skip too short on screen to arch is left out at any smallSites, kept in collapsed.tooShort and counted on the key's last line, and that with walks a short skip arches low within its chord ([6a60073](https://github.com/GMOD/bandage-core/commit/6a60073b07bd59e7b1dd14004386a5db29587cc8))
- With walks, a padded foot too short on screen to arch draws as the plain link it is, in link ink at its walks' width, so an allele most haplotypes carry is never drawn joined to nothing; only a deletion that short is left out, so the key counts skipped stretches, not feet, and the hit test passes left-out skips by as it does folded links. sitesFold, archless and leftOut each do one job, and the edge loop takes no new continue. The levelOfDetail tests that passed either way now assert one outcome each ([25968cd](https://github.com/GMOD/bandage-core/commit/25968cd132e541e14100bb00dcbdc2410482fc05))
- A padded foot's hover says what its run skips and where, and no longer what replaces it, which differs between walks sharing the link, as >r1>x>r3 and >r1>x>y>r3 do ([e5185ca](https://github.com/GMOD/bandage-core/commit/e5185ca7a1c155122bc02e280cb044482475e255))
- Heads against the reference are kept or dropped by the whole run a walk reads against it, across gaps the fold would not show, so the SNPs an inverted walk carries no longer split a long inversion into pieces too small for heads at an overview; the run is worked out once per graph and scale ([83b4332](https://github.com/GMOD/bandage-core/commit/83b4332b86731c50a0e71d0580a128eb2bafd021))
- A plain-drawn foot's curve takes the layout's stranded flag as false where unset, so the build typechecks ([7ef0ed0](https://github.com/GMOD/bandage-core/commit/7ef0ed0c2f1a7ba285c1f6bc5e51850f48b6d569))
- With walks, any skip too short on screen to arch draws as the plain link it is, in link ink at its walks' width, as a short padded foot does, so the path most walks take past a short deletion is never drawn broken; nothing is left out as too short, so the key's count of it, Fold.tooShort, leftOut and the hit-test exclusion are gone, and a graph without walks draws as before ([de0f553](https://github.com/GMOD/bandage-core/commit/de0f5536ed47f5839a9e03cd0b7a50ce03a0ee40))
- A padded foot's hover gives the bp skipped and where only when every walk through the link skips the same stretch; where they differ, as >r1>x>r3 and >r1>x>y>r4 do on r1→x, it says only that the link skips reference sequence, and never the shortest ([c142317](https://github.com/GMOD/bandage-core/commit/c1423170b013ec730cf9ff6f0ac629288fb2b7b5))
- A run read against the reference takes heads by the bp it reads so, not by the span it reaches over, so four 1 bp nodes read backwards 300 bp apart draw no inversion heads at overview, while a long inversion split by SNPs keeps its heads ([9ee2231](https://github.com/GMOD/bandage-core/commit/9ee223123ae70b7617e06c1a71e1dcf22541a7ce))
- TooSmallText with nothing to count says nothing, and two comments that repeat their code are gone ([5951b21](https://github.com/GMOD/bandage-core/commit/5951b2180664cf7a533db7d3bed6242505441b46))
- A folded graph's link counts the walks of the threads through it, as its nodes do, so by walks a thread's links draw on the one scale its nodes take and the widths at a node add up; on main a link counted threads while its nodes counted walks ([1b02bfa](https://github.com/GMOD/bandage-core/commit/1b02bfaa09c9698293b31c409dfb8f1d7fa9736a))
- The absent-haplotypes note counts a haplotype riding a folded thread as walked, and in a thread fold, which keeps no departures, says each haplotype no thread holds has no step on the reference here, so a folded window no longer reads "5 of 8 haplotypes have no walk here" where all eight walk it ([e0703c3](https://github.com/GMOD/bandage-core/commit/e0703c3e54c39d1d21ec32d6eaef32175cb0f748))
- A folded graph counts each pass of each walk on its nodes and links, from the fold's own steps, so a link only walks whose names loadGraph respells no longer counts 0, and on a node a walk takes twice the links in and out add up to its depth, as on an unfolded graph ([d7a5664](https://github.com/GMOD/bandage-core/commit/d7a5664261b79d3285862f8017980b2901b31b09))
- A folded graph keys its links as loadGraph does, either way round, so a walk that reads folded nodes reversed adds its passes to the link it shares with forward readers and every later link keeps its own count; df7f715 kept both spellings, loadGraph merged them, and the counts slid onto their neighbours ([500c7fd](https://github.com/GMOD/bandage-core/commit/500c7fd05586072ad681f5cf222d8b2ef4480b76))
- The "walked against" hover counts and names the haplotypes of every walk a thread holds, a haplotype in two walks once, so on a thread fold it no longer counts threads: at SV-inv-10k-100k it read "by 2 haplotypes" for the 13.2 kb node all eight read reversed, beside the fold's own "8 of 9" ([b3a0387](https://github.com/GMOD/bandage-core/commit/b3a03878e5b8c2c630d7233de51ece065f317a30))
- On a thread fold a node's frequency is its walks over the fold's haplotypes, not over its threads, so by frequency a node every haplotype walks draws full width and no wider, as it does unfolded ([d9036c3](https://github.com/GMOD/bandage-core/commit/d9036c38a2893476b4c095697d35abfb012a4ed7))
- A thread fold keeps the names its graph's departures carry, and the absent-haplotypes note splits the haplotypes no thread holds by them as the unfolded graph does, so a window reads the same at either zoom: R100k-02 folded read "8 of 8 have no step on GRCh38 chr1 here" where unfolded it reads "5 have no step on GRCh38 chr1 here and 3 have no walk here", and H-Y2466 and R10k-08 read "no step" folded where all eight have no walk ([21495fc](https://github.com/GMOD/bandage-core/commit/21495fc0ed57329ff789089586a93bbbb182c67e))
- A node read against the reference long enough for a head of its own keeps one where every spot on it falls within another reversed node's heads, as the 1,885 bp node six haplotypes read reversed at SV-inv-1k-10k did where its loop laid it alongside the 2,799 bp node, and drew as if walked forward ([d8058f1](https://github.com/GMOD/bandage-core/commit/d8058f123a8806668417a1e0ebb17a0b94fa7257))
- With walks, every skip is drawn dashed over the nodes or counted on the key's not-drawn line, never neither: a skip too short on screen to arch keeps its plain link and joins the count as Fold.shortSkips in either smallSites mode, and the line's bp bound is over every skip it counts, so H-SMN's 3,559 bp deletion under a 6 px node no longer goes unseen while the key reads "436 skips under 3,083 bp not drawn" ([1e0047c](https://github.com/GMOD/bandage-core/commit/1e0047c46677f28d58f6a16d4f0af96c59122aeb))
- A short skip the key counts as not drawn keeps its plain link under the nodes rather than raised over a node as a grey stripe, as the path most walks take is drawn; at SV-mul-1k-10k's fit six such links were raised ([0314a7c](https://github.com/GMOD/bandage-core/commit/0314a7c3d3aca49fb1c18d43fb992be9b91bc24d))
- Tests expect the skip rule in small sites' nodes mode too: a figure drawing every node still counts its 1 bp skip, too short to arch, on the key's "1 skip under 2 bp not drawn" line and counts no node; the test folds carry shortSkips, the skip test asks graphKey with the layout fields it reads, and the hosted fixture is checked before it is read, so the project typechecks and lints ([a25156f](https://github.com/GMOD/bandage-core/commit/a25156f866a6089a48c058266199702eba60cc33))
- A stretch a cut did not load folds to a placeholder of its own walk: threadFoldInput hands graph-fold the placeholder flag, and foldedGraph places the node on its walk's contig with the placeholders table set, so it is one walk deep, hovers as "97.0 kb of HG00128#1's route, nodes not shown" and turns the thickness to uniform with the key's "thickness not drawn", where at H-AMY1 HG00128#1's 97,028 bp shared HG01960#1's loaded 94,133 bp node, labelled 94.1 kb and two walks wide ([8243162](https://github.com/GMOD/bandage-core/commit/8243162d91f0a76fdcf5342b27dca6d2830e4538))
- The key says what a thread fold does not draw, sequence shorter than N bp that a haplotype adds to the reference or skips of it before rejoining it, whenever the graph is folded, and a lifted lane is the haplotypes that take one drawn route; "a thread is the haplotypes alike in every difference of N or more" was false at SV-mul-10k-100k, where HG00097#1's 527 bp allele is runs of 453, 1, 1, 1, 2, 27 and 1 bp between short reference steps, each under 472 bp, and rides the reference ([eb27dfc](https://github.com/GMOD/bandage-core/commit/eb27dfcf9cd2d1e5dba3a458cd3930659dbc4fc2))
- A node a thread fold drew for alleles of near lengths is labelled with their range, as its node's length and as a walk loop's, so the cluster at H-AMY1 no longer reads as one length ([f42ddb2](https://github.com/GMOD/bandage-core/commit/f42ddb29a0f3b11631037a15cd62071170aebccf))
- The test that pins a cut's placeholders off the reference sorts its import and compares the flag as lint asks ([7ab084d](https://github.com/GMOD/bandage-core/commit/7ab084d35af8b99fef2b546917a8192602d94ad9))
- Under the reference-position ramp a reference node is painted in flat pieces of at most 6 degrees of hue, each the hue of its own middle, in the graph, in a lane coloured by reference position and in the reference strip, so every drawn point is within 3 degrees of its position's hue folded or not; R100k-01's folded 198,671 bp node was one green across the window, and the key's ramp is stopped at the same step ([53fb526](https://github.com/GMOD/bandage-core/commit/53fb5269f28d8b95d63c4aeab01ef7a85c3b5484))
- A ramped node's pieces run the way the layout draws the node along the reference, as a gene pin's slice does: reversed only where a force layout draws it against the reference, so an anchored layout's node stepped reversed by the reference keeps its hues in reference order ([4b51980](https://github.com/GMOD/bandage-core/commit/4b519802a8eaff7be15ea8ae16f5f73dccb7ddec))
- The exon test reads node 5+'s ends from its laid-out line, since the node now draws as several hue pieces, and checks its pieces span exactly that line; the bare figure's snapshot carries the reference nodes' hue pieces and the key's 51-stop ramp ([82026e2](https://github.com/GMOD/bandage-core/commit/82026e2462c6f95b095bf1549130312bcd2561ce))
- In a graph with walks every skip is one solid arch in link ink at its walks' width, at every span on screen, keyed by a small arch beside "skips GRCh38 sequence", where it was dashed in near-black; a graph without walks keeps its dashes ([2f50ef6](https://github.com/GMOD/bandage-core/commit/2f50ef6c3eb02d7136f925883f23f2f0619810d2))
- A reference node some walks read against the reference carries no mark of its own, no heads and no lane, and draws at its full depth; the turn links into and out of the stretch, painted over the nodes with their heads, show the reversal, the hover still names the haplotypes, and the key no longer keys a head against the reference ([38be5f0](https://github.com/GMOD/bandage-core/commit/38be5f0244d58ad8e3cfa77e8ad6efe64dab739b))
- A stretch a cut did not load folds as the loaded allele of its length at its site, as graph-fold 1.2.0 names a branch by site and bp, so HLA-II's default cut folds to the 54 nodes, 76 links and 7 threads of its fully loaded cut with walk widths, where seven sites drew twice as hollow loops; reverts 8243162, keeping f42ddb2's range label ([7a3ebb0](https://github.com/GMOD/bandage-core/commit/7a3ebb07b09b187a2de0bf05a92556c3acdfd418))
- A node a thread fold draws for a clustered replacement spans its alleles' own lengths, as graph-fold 1.2.0 states them, so HLA-II's 927 and 935 bp in place of 3,852 bp of GRCh38 read as 927 to 935 bp, not 3.9 kb ([3b6afe7](https://github.com/GMOD/bandage-core/commit/3b6afe7f3d90fbd2dd95f375e1060f03ec1679ed))
- A figure's countLaneScale sets how wide a thread of a folded graph draws against its count's own width, 1 by default: the lifted walk carries it, so its lane, its key swatch and its hit reach thin alike with no renderer option ([fe53144](https://github.com/GMOD/bandage-core/commit/fe5314437aa4c21337a7dc656b491d1fc236e42a))
- A figure's nodeShares writes after a node's or a loop's length the share of the drawn haplotypes that walk it, such as 81.4–82 kb · 9%, off by default: each haplotype counts once whatever thread a fold put it on, the key says what the share is of, and none is written where a walk has steps the cut did not load ([072697d](https://github.com/GMOD/bandage-core/commit/072697d2857797f24eafb58f7146a986c236132f))
- A figure's countLaneWidth 'share' draws a thread of a folded graph as wide as its share of the fold's haplotypes, 12 px for all of them, so the reference's thread and an allele's compare by width where the log widths of 314 and 137 haplotypes are 14.5 and 12.8 px; 'log' stays the default ([7cd94ee](https://github.com/GMOD/bandage-core/commit/7cd94ee0be91734fa0754f00056e4128e961e616))
- NodeShares also writes a share alone on a node whose length is not written, so the stretch of the reference a deletion skips says how many haplotypes still walk it: once for a run of the reference's nodes with one share, on its longest, where CFH's six read 70% six times; the key says the share is of the haplotypes that walk a node or loop ([44f10ca](https://github.com/GMOD/bandage-core/commit/44f10cad9d4eea932d635b0997b7080079c26959))
- Graph-fold 1.2.0, whose fold treats a not-loaded stretch as the loaded allele of its length ([77b79fd](https://github.com/GMOD/bandage-core/commit/77b79fd38e6f0f4c2880fcb9a1385b854e9694dd))

## [14.6.0](https://github.com/GMOD/bandage-core/compare/v14.5.0...v14.6.0) (2026-11-25)

### Other Changes

- A walk row says where its contig starts, how much before it the graph has no row of, and that the graph holds no more of it on the reference, where it said the contig ends ([ca145d0](https://github.com/GMOD/bandage-core/commit/ca145d02c430897211e6a35afe79de17e9dad248))
- A departure's own bp say how much of them the graph lacks wherever a row states them, one text for a stepless row and for a row that goes on by the departure ([4338013](https://github.com/GMOD/bandage-core/commit/4338013114897ae4d5bb271243a7cd02d8b84cf2))
- A walk row draws its contig from its first step in the window to its last, each stretch the way it crosses GRCh38, read in the orientation graph-walks reads the walk ([f45d341](https://github.com/GMOD/bandage-core/commit/f45d34117140116648cba575f6151a44098801f2))
- A stretch a row walks against GRCh38 draws chevrons, the readout states its bp reversed and the key names the mark ([0a5e9b1](https://github.com/GMOD/bandage-core/commit/0a5e9b197ffd76fbad6063ab2ee5f9239d940853))
- A row whose walk starts inside the window starts under the reference row's base it starts at, the key can say rows are not on the ruler's scale, and a scale bar states the rows' bp ([072ce94](https://github.com/GMOD/bandage-core/commit/072ce943fff052579ca64b422133a87cd4ee5536))
- A gap longer than the window draws a quarter of it long at a break, so a row crossing the window twice leaves the other bars their width ([c7870f4](https://github.com/GMOD/bandage-core/commit/c7870f41c729def13801ec227b80e78ebe34c0fb))
- Comments on walk rows say what the rows now do, in fewer words ([ef64e3e](https://github.com/GMOD/bandage-core/commit/ef64e3ed7accb23f4993ec3414e7e6f548e191a8))
- WalkRowInks counts a tile's offset from where its bar starts, where a host passes the bar's offset ([a5698f2](https://github.com/GMOD/bandage-core/commit/a5698f28a0ed4724b85fbbd0f024dde48091d5a3))
- A row whose bar reaches over contig outside the window states its bp as "N of its contig", not "≥ N", which read as a length over the window ([2137bad](https://github.com/GMOD/bandage-core/commit/2137bad1ec2090ee10dff63ba457d5633bc5f05f))
- Rows read every contig by graph-walks' per-path rule, draw a stretch away from the window as one fixed-width break on a piecewise axis, state no position for it but a rejoin a record states, chevron joined reversed stretches, and say a flipped row is drawn right to left ([0f88498](https://github.com/GMOD/bandage-core/commit/0f884984f04e0aee803d08a81797ea0361165521))
- Rows mirror graph-walks' rule: a departure end decides only where one stands on the reference the other way at each end of the path, and a path of departures alone reads as most of their ends stand ([1ff13f3](https://github.com/GMOD/bandage-core/commit/1ff13f3ca5b5b6477fdb99c99ec1631afe0b1584))
- Only bp left out of graph read as a lower bound beside a piece the cut did not read ([fc7e5b6](https://github.com/GMOD/bandage-core/commit/fc7e5b63e1336ca3186a900d7b276e245aca56e4))
- Chevrons stop at a stretch off the reference's path at least one chevron wide, so own sequence between two reversed stretches carries none ([27e45a1](https://github.com/GMOD/bandage-core/commit/27e45a1ca27a9170143ca73145efc44cd88dda89))
- SegmentPart's comment says pieces the cut did not read are not drawn, with no place they were last seen ([5251487](https://github.com/GMOD/bandage-core/commit/5251487018d1549d8f94ead629deb50c2bd442da))
- WalkRowsTree's chevron call is laid out as oxfmt formats it ([0b86647](https://github.com/GMOD/bandage-core/commit/0b8664754e52e99dfb379586dc1010e2bca7e07e))
- The both-ways node test also inverts a node passed once, so it fails where b's second pass is marked reversed and where nothing is ([1333ce7](https://github.com/GMOD/bandage-core/commit/1333ce795e0584b974d49dc8de42d6ec56712b27))
- Rows read each contig by core's own rule, tested on its own against graph-walks 9.1.0, with no parity test or claim; the departures doc says graph-walks' structural forms read per chain and can differ inside an inversion ([4fc75d3](https://github.com/GMOD/bandage-core/commit/4fc75d325fdc97e4e54526c08decba5caf9e3da1))
- Rows never flip: every row reads its contig in stored order, each run reversed where its steps' strands are against the reference's, and a stretch away from the window draws no wider than one width ([21ff65f](https://github.com/GMOD/bandage-core/commit/21ff65f2cc7290f1476b5815a8c0e322a077c00a))
- WalkedBp reads a row's bp less those it holds away from the window, so a stepless row's departure hairlines count nothing and hosts can pass rows that carry runs or not ([5d1b0a9](https://github.com/GMOD/bandage-core/commit/5d1b0a9ade3af7c887c723d01418c586ca5759cd))
- A host that passes walkRowsExtent its width gets bars short enough that every readout is drawn whole beside its bar, on two lines where the rows wrap them, the bars keeping at least a quarter of the width; figureSvg passes its own ([09283b0](https://github.com/GMOD/bandage-core/commit/09283b0b3a320208b119ef73fbfba36fd670c78b))
- Chevrons are drawn over a stretch walked against the reference where the host paints the bars itself, as the plugin does, which since dd9eed7 drew none while its key and readouts said "reversed" ([3e30b25](https://github.com/GMOD/bandage-core/commit/3e30b25320ca3730b95c0e4456b1ef1ca64c0282))
- The readout's part breaks are matched by a regex written in ASCII, so ggbandage's bundle, which now takes it through walkRowsExtent, stays printable ASCII ([979226a](https://github.com/GMOD/bandage-core/commit/979226a873fcd223ce1ca4727ac97dc2cf855641))
- The chevron test's runs are typed as WalkRun, so the test project typechecks ([60a431f](https://github.com/GMOD/bandage-core/commit/60a431fee33c70208f87f2ddff9eb1f397495ee1))
- Every row starts at the left, its colours alone saying where on the reference it lies: axis.offset, barStart and the second pass shifting visits are gone, a visit's start counting the breaks before it as the row is read ([fb1e539](https://github.com/GMOD/bandage-core/commit/fb1e53938833c40aa8e6676dddf66954d364c228))
- A gap between two pieces holding bp away from the window and none of the walk's own sequence is one trip out of it, drawn as one break: the bp the graph lacks in it no longer draw as a hairline on a side they need not lie on, and the text still sums them apart from the bp away ([193b71e](https://github.com/GMOD/bandage-core/commit/193b71e1f4c19619bf4029c4f4bd23aa95acbacf))
- The walk rows key names a stretch away from the window that and no more, since it can hold the walk's own sequence on nodes GRCh38 does not walk, as H-SMN HG00097#1's 167 kb do ([a3d2bd7](https://github.com/GMOD/bandage-core/commit/a3d2bd717208a654d0d5de527fbba063d41e030f))
- A stretch coalesced at the drawing's scale is reversed only where every bp of it on the reference is walked against the reference, so chevrons never sit on sequence walked along it ([bcf23f0](https://github.com/GMOD/bandage-core/commit/bcf23f026ca1e36964c0a82afd6bb7d7182207de))
- A walk row's readout is one line: the bp its bar shows, with its change against the reference where it crosses the window, `//` and the bp its breaks stand for, and where the walk goes on past an end that is not its contig's; the full text is its hover. Every bp a row states rounds by one rule, so 109,415 bp read 109 kb everywhere. The two-line wrap, the breakdown and clause cutting go, and gapStyle takes no reference it never used ([1c535f9](https://github.com/GMOD/bandage-core/commit/1c535f985a2fd2a7ece485a650170520bf97e4c3))
- A walk row's line is its bar's length, "≥" where its contig runs on, its change where it crosses the whole window, and "// N kb" for what its breaks hide, nothing else; its hover gives no place a walk comes from, and calls bp a trip holds "not drawn or left out of graph" where no departure was read across them, as at R1M-06 HG01123#1 whose 716 kb lie between W lines; the key is swatches by name with no break or placement sentence ([556a333](https://github.com/GMOD/bandage-core/commit/556a333c4147396b0ac4cc606af08593b6c69770))
- A walk row's line reads the same at every zoom: `//` sums every bp the row spends away, drawn to scale or shortened, and the change against the reference is given only where the row crosses the whole window with none away and no replacing pass, so pggb chrY's NA20806#1 reads "675 kb · // 3.4 kb" beside its hover's "of which 3.4 kb away". Tests fail if the ≥ rule, the // sum or any delta condition is dropped. bpText is called by its name, and comments that restated the code are gone ([a3fcfb7](https://github.com/GMOD/bandage-core/commit/a3fcfb7afdf5461d4b491d6222b890655313ce5f))
- The R1M-06 HG01123#1 test comment states the fact: of its 716 kb between two pieces, 537,765 bp lie on two W lines away from the window and 178,161 bp between W lines, as its departures state; the cut reads no departure across the first, so the hover keeps "not drawn or left out of graph" for them, the words true with what the reader can know ([5eca3a6](https://github.com/GMOD/bandage-core/commit/5eca3a6213f3979f48119d12c5a80f825257f11f))
- The departures doc describes what walk rows draw: a one-line text of length, ≥, the change across the whole window and // N kb, and everything else in the hover, with no place for where a walk comes from; the GSTM1 figures are rendered from this code ([e438e78](https://github.com/GMOD/bandage-core/commit/e438e7840735e64a0c1991445fae61943f103280))
- BREAK_TEXT is gone: no host keys the break any more, the row's line saying "// N kb" beside it ([6ed19ec](https://github.com/GMOD/bandage-core/commit/6ed19ecc2c1c51e52330dbb00cc51d3395f90727))
- WalkRowReadout's "of its contig" text is built at module scope, as oxlint asks, and the turning-back test's stop is typed as a WalkStop, so the project lints and typechecks ([904d8dc](https://github.com/GMOD/bandage-core/commit/904d8dc4f0f18be77e340cb3ab5eed3fe56a083f))

## [14.5.0](https://github.com/GMOD/bandage-core/compare/v14.4.1...v14.5.0) (2026-11-23)

### Other Changes

- A fold of a cut keeps a short allele that leaves the window without rejoining, since the reference it replaces cannot be measured there, where it folded away a 93 bp allele standing for a 7 kb deletion ([812717e](https://github.com/GMOD/bandage-core/commit/812717e6f4c98533fe72322944cfb46355b87cc4))
- A tube map box off the reference says its length where the box is wide and tall enough to hold it, since the log width scale draws a 9 kb box and a 46 kb box alike ([520c9e6](https://github.com/GMOD/bandage-core/commit/520c9e6ac048e5e9dfdb3fa4324cb99ef4f4390f))
- A graph with walks folds to threads: foldThreads merges every difference under a size into the reference through @jbrowse/graph-fold and draws one lane per route, as wide as the haplotypes that take it ([43e2f73](https://github.com/GMOD/bandage-core/commit/43e2f734bba8a65a325fe74d9faed9f28b2e9e67))

## [14.4.1](https://github.com/GMOD/bandage-core/compare/v14.4.0...v14.4.1) (2026-11-23)

### Other Changes

- Tubemap-core 2.1.1: a tube map of a few hundred thousand nodes is laid out where its ordering pass ran the tab out of memory, each layout the same as before ([55409b5](https://github.com/GMOD/bandage-core/commit/55409b5d3929f1107e66fe7dad25998a9dcca699))

## [14.4.0](https://github.com/GMOD/bandage-core/compare/v14.3.5...v14.4.0) (2026-11-22)

### Other Changes

- GeometryFold gives the fold a build with the same options makes, without building it and cached for that build, so a reader can size the key that names the fold before it fits and builds the drawing once ([12403af](https://github.com/GMOD/bandage-core/commit/12403af0ce0936ee04d1b7f86ba135c6bca1729b))
- The long-link hover test checks 300 points against a scan of every link, where 1,500 ran past vitest's 15 s timeout on GitHub's runners ([3a3820c](https://github.com/GMOD/bandage-core/commit/3a3820c8a5d43c6d3f51adbda26add7f062bb0a9))

## [14.3.5](https://github.com/GMOD/bandage-core/compare/v14.3.4...v14.3.5) (2026-11-22)

### Other Changes

- RunsAlong tests each segment of a skip's stretch against only the samples of its route that lie in the segment's box, grown by the reach, in a tree of boxes over the samples in order, and stops once more than half are found, so it returns what testing every sample against every segment returned while building the curves of the 14,142-node window of HPRC release 2's pggb chrY graph at 256 times its fit zoom takes about 0.7 s in Node where it took about 65 s (4.9 billion distance tests over 522 skips whose stretches sum to 10.3 million segments), with the window's curves and render batch byte-identical at six zooms, and the graph plugin draws the eight dense 10 kb windows of that graph in headless Chrome in 8.5 to 10.5 s where they took 78 to 123 s, with screenshots byte-identical; a check against the old predicate on random stretches and skips near the reach, a check of the counted points against every segment, and a test of 202 skips over a 10,000-segment stretch, which the old predicate took about 40 s on, keep it so ([99d1737](https://github.com/GMOD/bandage-core/commit/99d1737f141d35e669c20156f1a8b682985ad53f))
- Bandage-core depends on @jbrowse/graph-stress-layout ^1.1.0, whose bar hung under a gap clears its own links, so a deletion nested in a deletion draws as two detours, and the suite passes unchanged on it (1846 tests, figure snapshots byte-identical, no expectation moved) ([a382bbb](https://github.com/GMOD/bandage-core/commit/a382bbb69166658abce8e85272c76e20a4161568))

## [14.3.4](https://github.com/GMOD/bandage-core/compare/v14.3.3...v14.3.4) (2026-11-22)

### Other Changes

- ClosedStretches tests a join's span against a running count of unlinked reference neighbours, so FMMM's arch seeds read each like-end join once where they walked its whole span, and the 14,142-node window of HPRC release 2's pggb chrY graph seeds its layout in about 0.5 s in Node where it took about 5 s, with byte-identical engine input. The span walk came in with archSeeds (45da3af, 14.0.0); a test of 15,000 joins over a 40,000-node reference, which the walk took about 50 s on, and a check against a rank-by-rank walk on random cuts keep it out ([84a78ee](https://github.com/GMOD/bandage-core/commit/84a78eec35afbd4d76fa8d876a7775c1d4ecbb7e))

## [14.3.3](https://github.com/GMOD/bandage-core/compare/v14.3.2...v14.3.3) (2026-11-22)

### Other Changes

- The hit-test grids keep a box that would cover more than 1,024 cells in a short list tested whole on each query, sorted into the order stamping it would have given, so the two links across the force layout of HPRC GRCh38's MHC no longer stamp 22 million cells each and the first pointer move over that drawing leaves the heap near 250 MB where it ran Chrome's tab out of its 4 GB, with every query returning the same entries in the same order ([166e352](https://github.com/GMOD/bandage-core/commit/166e352e43193a7312e6bdadd904b326bd687507))

## [14.3.2](https://github.com/GMOD/bandage-core/compare/v14.3.1...v14.3.2) (2026-11-22)

### Other Changes

- Exon outlines and drawn ink are tested against a grid that holds each piece with its reach-grown bounds, so a label refuses a spot on four comparisons before the exact test; exon cells are 8 px, so a gene name a row off a zoomed-out reference line meets none of them, and the pane's offsets for a leader are kept between frames. Panning the HPRC GRCh38 session over 414 RefSeq genes lays out its labels in a few ms a frame where it took ~700 ([239f2d6](https://github.com/GMOD/bandage-core/commit/239f2d643be3abe22da4e557be3190893f793eee))

## [14.3.1](https://github.com/GMOD/bandage-core/compare/v14.3.0...v14.3.1) (2026-11-22)

### Other Changes

- Graph-walks 9.1.0 in development: the tests and scripts read walk files with it, where an over-budget window is refused before its rows are decoded and departure-dense windows cut faster ([129f55b](https://github.com/GMOD/bandage-core/commit/129f55b6dcf4b006c2fd55feeb78db7ede7ab5c7))
- Gene names and node lengths test their spots against an index of the exon outlines, and a segment whose box misses a label's is refused before the exact test, so a 25 Mb window of RefSeq genes lays out its labels in milliseconds where each layout took seconds ([37f48d4](https://github.com/GMOD/bandage-core/commit/37f48d4acde5cba27a943918f3e95b482e3278af))
- LabelLayout.ts formatted with oxfmt ([06a101d](https://github.com/GMOD/bandage-core/commit/06a101d8bdd2cd457e2c9ea3038ec7691c33734f))

## [14.3.0](https://github.com/GMOD/bandage-core/compare/v14.2.0...v14.3.0) (2026-11-21)

### Other Changes

- Graph-walks 8.0.2 in development: a unit table whose entries leave a gap, overlap or are out of file order is refused, and a cut of every haplotype takes under half the time ([77d571f](https://github.com/GMOD/bandage-core/commit/77d571f586db671a1a3560d3286426d9fd935fba))
- Reads are painted forward red and reverse blue, as JBrowse's alignments track colours strands, from tubemap-core 2.1.0's read ramps, which every tube map reader now shares; the tests and scripts read walk files with graph-walks 9.0.0 ([cfaac76](https://github.com/GMOD/bandage-core/commit/cfaac762c4f70e8ab70fc5f9e363654fe13f69e4))

## [14.2.0](https://github.com/GMOD/bandage-core/compare/v14.1.0...v14.2.0) (2026-11-21)

### Other Changes

- A raster paint group is stroked every 1,024 subpaths, where it was one path of tens of thousands: Chrome's GPU canvas drew a 50,000-node FMMM layout in 201 ms a frame, from 274, and its CPU canvas in 218, from 336 ([86276e2](https://github.com/GMOD/bandage-core/commit/86276e24e930024669562447892baf81faa8c479))
- A raster paint group draws one of the subpaths under a quarter pixel that land in the same eighth-pixel cell and leaves out the rest, which all drew there: 41 ms a frame on Chrome's CPU canvas for the 14,645-node KIV-2 graph, from 56 ([b7ffbc7](https://github.com/GMOD/bandage-core/commit/b7ffbc75d663184893827ddac07c7799361d1e15))
- Agent-docs/multi-contig.md records why the multi-contig branch is parked, the refuse guard to add instead, and what to settle if the branch comes back ([93ff32c](https://github.com/GMOD/bandage-core/commit/93ff32c1097bb6466f8c122496412357e8b659b0))
- Scripts/render-lab times Canvas2DRenderer against an instanced WebGL2 prototype on screen: the prototype holds vsync on whole-graph views of 15k to 50k nodes, where Canvas2D draws 3 to 18 frames a second ([ec1dbad](https://github.com/GMOD/bandage-core/commit/ec1dbaddf4c0e7edb7174e06857bf935261bc2ce))
- Canvas2DRenderer's header names ADR-047's WebGL2 backend for drawing on screen, where it quoted 11 ms a frame for 15k nodes that held only with most of the graph off the pane ([0a0964b](https://github.com/GMOD/bandage-core/commit/0a0964bdb6fb41a30976ed6e4d77e9ee6669d4df))
- A reference copy the reference walks over an earlier copy's nodes records those nodes, and each one's hover names it ([99d4ca1](https://github.com/GMOD/bandage-core/commit/99d4ca1d29c93909277a68c06e87b883a590797e))
- A reference copy the reference walks over a named copy's nodes is named in that copy's name: two in full, three or more numbered copies as how many they are ([bcfbcc4](https://github.com/GMOD/bandage-core/commit/bcfbcc438c521fd2f03f359ef6805de9896a598c))
- A haplotype's copy of a gene the reference names in an earlier copy's name is not named again ([a4f0100](https://github.com/GMOD/bandage-core/commit/a4f0100fadc17f0a66f901849d9b8c9ef9dd42cb))
- The graph key says the strip's tab marks the graph's reference continuing past the pane edge, and keys a drawing's top and bottom edge marks with an entry of their own ([13c27ff](https://github.com/GMOD/bandage-core/commit/13c27ffba647b99726f23390911d35c1a491bafc))
- The key's entry for the drawing running past the pane's top or bottom has a swatch of its own, an up and a down triangle, as the edge marks point ([6549517](https://github.com/GMOD/bandage-core/commit/6549517448e588ce0e1477608d602478a54e26a3))

## [14.1.0](https://github.com/GMOD/bandage-core/compare/v14.0.2...v14.1.0) (2026-11-20)

### Documentation

- Docs/cli.md names gbz as a graph source and the spec fields its table lacked, and docs/api.md shows genePins' stranded parameter ([8bcf5e3](https://github.com/GMOD/bandage-core/commit/8bcf5e3d5a2d7c984a1565048f462cd3e0b296d8))

### Other Changes

- The tests and scripts read walk files with graph-walks 8.0.1, the version the plugin and ggbandage bundle: 7.0.0 returned no departure a piece makes across a hole for a window inside it ([957a674](https://github.com/GMOD/bandage-core/commit/957a6746c5a1f89970b671f52bf3d1ef3b458cfd))
- Path ribbons fan across the curve a link is drawn on, where they fanned across the chord from one node's end to the other's start and a link joining other ends drew them as one line ([15dd80b](https://github.com/GMOD/bandage-core/commit/15dd80be27c36fd755af2329314d8c0bb84574f7))
- The tube map's pointer names the tube painted on top where tubes cross, which was the one underneath: a layer's paint order is now its layout's alone, so neither a restyle nor a pan changes which tube covers which ([173ea42](https://github.com/GMOD/bandage-core/commit/173ea42af51f2373d35c7d1e40411dd2d25dbf75))
- A link's pass threads are keyed by the link with its strands, so two links between the same two nodes no longer draw each other's passes ([f4f407b](https://github.com/GMOD/bandage-core/commit/f4f407b01857427840f04802ec81cffd06873192))
- RecordingCanvas ships its declarations: the build published its JS and left its types out, so the plugin's tests kept a hand-written shim ([5513f8d](https://github.com/GMOD/bandage-core/commit/5513f8d8c947badf14b1fb7fae51191fc74b0324))
- The reference bar ends where its bp do, where its gaps were counted twice, and a row turned back at its leading end starts its axis where its bar starts ([657bf3b](https://github.com/GMOD/bandage-core/commit/657bf3b3b5bc8f7fe198bd5b5dee4c267e96bf5f))
- SharedRowOrder compares only the nodes that can change the order, about five times faster on 90 rows of 3000 nodes with the same order, and orders no rows as none ([f09b3b8](https://github.com/GMOD/bandage-core/commit/f09b3b813e603310f1d793f0ad6fe726c3207f09))
- PolylineMidpoint, which nothing called, is gone, and polylinePointAt is nowhere on a polyline with no points ([7aa6420](https://github.com/GMOD/bandage-core/commit/7aa642072abe179be4f437f359d7b5487fff7855))
- A BED3 file with CRLF line endings reads as BED, a gene grouped by gene_id alone spans all its rows where it took its first exon's span, and GTF attributes are read ([e4d9bc6](https://github.com/GMOD/bandage-core/commit/e4d9bc69b772c673231238e0361c0119953a4819))
- The node thickness key counts walks, not their records, link thickness is not keyed where a ribbon per walk draws the links, and the key and hover group digits the same in every locale ([d84147d](https://github.com/GMOD/bandage-core/commit/d84147d2a47c2afa2841347bcdc340bcb9660282))
- RoughBp reads 1 Mb where a stretch rounded up to 1000 kb, and departureTails builds no set of every walk step before it has a tail to check ([dc87586](https://github.com/GMOD/bandage-core/commit/dc87586b8cdbef276c5c4b915e63c24b71be46ee))
- A name whose second part is no haplotype number, such as HG002#mat#chr1, is no PanSN name to panSNFields, where two such walks became one named sample#NaN#contig ([8f5f933](https://github.com/GMOD/bandage-core/commit/8f5f93307ddee8291a1f5a1281c47bb8484b5f73))
- WriteRgfa writes no link to a segment the graph does not hold, where it wrote the name undefined, and mergeAlleleRuns drops the sides it carried as constants ([b1999b3](https://github.com/GMOD/bandage-core/commit/b1999b36518d344d77ebd8d1ec451f66783320c4))
- GfaConverter builds a walk's PanSN name once, and gbzCut reads comma-grouped numbers with locus's commaNumber ([4619ac5](https://github.com/GMOD/bandage-core/commit/4619ac55f2196cb7fe920b8338061e15331a9a62))
- NodeAnchor is the middle of a two-point node, where it was its far end ([941d8fa](https://github.com/GMOD/bandage-core/commit/941d8faf4ad4c77b72208358dcea04435a76171a))
- The force layout cache drops the layout asked for longest ago, where it dropped the one made first even while it was on screen ([f1aa402](https://github.com/GMOD/bandage-core/commit/f1aa402d72acd71aa12cf482a38ae572ac23caf5))
- A bubble's route count reads in millions from a million up, where 510 million routes read 510000k ([e214c00](https://github.com/GMOD/bandage-core/commit/e214c0090b564c8e88033c4440286dc39e12f269))
- PathVisits.pathIndex reads a map built once, and the layouts share buildNeighbors, compareValues, pushTo, addTo and MIN_DELETION_BP where each kept a copy ([5edf389](https://github.com/GMOD/bandage-core/commit/5edf389d7eeb415068a45b213b41a28e998932aa))
- FacetSettingOf keeps a column count only where it is a finite number of at least one, so a session's null is unset ([0f6ec48](https://github.com/GMOD/bandage-core/commit/0f6ec48fb20eab81b2f854f46434b892b216700a))
- A figure's key gradients take positional ids, where a walk named with a quote, an ampersand or an angle bracket wrote an SVG that did not parse ([63d7413](https://github.com/GMOD/bandage-core/commit/63d7413d0af65853a55d9e2d4dc71f27e6902771))
- Render-figures refuses a dist built from another version than package.json's, which drew the 14.0.0 figures with 13.3.0, and a name no spec has ([8aab642](https://github.com/GMOD/bandage-core/commit/8aab64233e637256274ca9101bbdaef49a7913ac))
- Pointers to the plugin's agent-docs name the repo and the path they live at, and tubemap-render imports from TUBEMAP, not a home directory ([114ebfd](https://github.com/GMOD/bandage-core/commit/114ebfdddeb5223e43653871214fb31ef3036803))
- Depths a file states, by a DP tag or a count over a length, are keyed as depths, where a graph with walks keyed them as walk passes ([528facb](https://github.com/GMOD/bandage-core/commit/528facb523e28a816202d83e905e88325d300f29))
- JoinCuts looks for a missing link only where two pieces of a walk were joined, about twelve times faster on three cuts of 301 walks by 20,000 steps ([40f2c07](https://github.com/GMOD/bandage-core/commit/40f2c07067924d93c982b723370f13003a3d6561))
- Bubbles, the reference order and the force seeds take a backbone on several contigs one contig at a time, where bubbles paired a boundary on one contig with one on another and the order interleaved them by coordinate ([e483d70](https://github.com/GMOD/bandage-core/commit/e483d705923878521ba0a70e6aae109a6a74c71c))
- A rebuild that only moved the viewport reuses the link heads it spread, and a link that draws nothing leaves the edge loop before its setup: about four times faster per pan on a 30,000-node chain ([b05ac70](https://github.com/GMOD/bandage-core/commit/b05ac708e8aa0c4930381129eeb05c369b36dbc2))
- WalkHighlight states no unreadBp, which nothing read, and a facet no longer tests a haplotype panSNFields already parsed as a number ([9e5370d](https://github.com/GMOD/bandage-core/commit/9e5370d9c55957e3d4c9b23113fa89cc6f50e0a8))
- The spell check runs a pinned typos release, as every other action is pinned ([54a7677](https://github.com/GMOD/bandage-core/commit/54a76776f8c4603e7f2a73ca94476556530fd403))
- A link carries the walks that take it, read either way along it, where every link between the same two nodes carried the walks of any of them ([a664c19](https://github.com/GMOD/bandage-core/commit/a664c19ec4d5ce39a6562c192cbdf01edc40c66c))
- A superbubble that runs round from the later of its two reference ends to the earlier, as one across the origin of a circular contig does, is off the reference, where it was placed across everything between them ([8415ed7](https://github.com/GMOD/bandage-core/commit/8415ed7a7588bf496e0d804fa43f3fbb0eb37288))
- Both superbubbles round a ring of two nodes are listed, keyed one each way and each reading the walks through its own interior, where one was dropped as a copy of the other and the one kept took routes from walks through both ([2a05e70](https://github.com/GMOD/bandage-core/commit/2a05e7061b647877d6755842549955da5cefabad))
- The refused-layout test names a layout that is no near miss of a word, which the spell check failed ([994b4c7](https://github.com/GMOD/bandage-core/commit/994b4c74563b53e32e6adb577062443034b1c559))
- A facet's order is its `sort` alone: FacetInput's `domain`, deprecated through 11.x, is gone ([2d1fe7b](https://github.com/GMOD/bandage-core/commit/2d1fe7b4cf9691197e67baeb5d3309a91784cdde))
- A bubble reads a walk where it crosses the bubble itself, so a walk written round a circular contig's origin, which visits a bubble's ends the other way round or by the link that closes the contig, leaves it, where it was given a route through the rest of the contig or one of 0 bp ([9d31ddf](https://github.com/GMOD/bandage-core/commit/9d31ddfb9f92aa0c8308c73fd839ba718ea7a013))
- An allele that leaves a later reference segment downstream and rejoins an earlier one upstream, round a circular contig's origin, is placed as a run with no reference span, where it was drawn over everything between its anchors and said to skip their difference in bp ([97c4dc3](https://github.com/GMOD/bandage-core/commit/97c4dc30d1885bdc645e8dd1e88cd3f1f52621ef))
- Nodes widened by depth on a raster canvas draw at the nearest eighth px of half-width and share a few dozen strokes, where a graph of distinct depths took a stroke per node: 590 ms a frame on Chrome's GPU canvas for 50,000 nodes, from 1,060 ([3f1dc79](https://github.com/GMOD/bandage-core/commit/3f1dc795e82d1044bdc1900816d98347bf7baa76))
- Fold parity runs only against the gfa-to-tabix release CI pins, where it ran whatever gfa-to-tabix PATH held and failed against 4.0.0, whose fold writes a link stated twice as two rows ([7921732](https://github.com/GMOD/bandage-core/commit/792173295fe8abd5bc4a8bc7ed5af30c84ab7c77))
- A drawing writes every node's length on it by default: LABEL_DEFAULTS.nodeLengths is true, so the plugin, BandageJS and ggbandage, which all read it, write node lengths unless a host or a figure turns them off, and a placeholder's length is written either way ([f55d2f4](https://github.com/GMOD/bandage-core/commit/f55d2f40bc216f0292a0b265f68c065c4b7fc81d))
- A node's length covers no exon outline and no node it does not name, and does not hide the node it names: it stands on its node at the first of fifteen spots where the node runs on a line's height past the box at both ends, else off the node's middle on a leader within three rows whose path no other ink or label crosses, else it is not written. HPRC's C4, CFH and KIV-2 cuts wrote lengths over exon outlines and over nodes drawn shorter than the words, and CFH under FMMM wrote none on its three longest nodes, whose middles gene names took, as a node's length tried its middle alone ([14face0](https://github.com/GMOD/bandage-core/commit/14face03cf6b4bafe84a1e2a1ccde92e79106c03))
- A walk's threads lie over every node they are drawn for, at any pane size: a lane's line is smoothed once, over half a band either side, so it never runs more than half a band off its nodes, and where it still turns tighter than half the band every thread's offset shrinks by the turning radius over half the band, so the inner thread rounds the turn rather than folding back. cutCurls took the chord of any curl under π bands that closed within half a band, and loosened smoothed tight turns up to eight more times; both weighed the band in screen px against the loop in layout units, so on the C4 syng graph a thread ran 41 to 51 px off its node against a 28 px band, the HERV-K loop's grey and blue threads curled at its base at 750 by 550 and left it at 560 by 390, and at every size all three walks skipped the small loop at the lower right that each of them walks. Now no thread there runs more than 17 px off its node. Tests draw two loops at four scales and check every thread lies within the band of its node and, on a loop as wide as the band, runs the way its node does. ADR 3 records this and supersedes ADR 1, since hairpin tips now reach their nodes with the band narrowed there; the zigzag test allows its normals 0.2 off vertical, where the walk turns back on itself within a band ([9069538](https://github.com/GMOD/bandage-core/commit/9069538ab7827f26318497feceac35deddc8173b))
- Threads on C4's syng graph stay on the nodes and links they walk at seven pane sizes and three zoomed-out views ([1fa684e](https://github.com/GMOD/bandage-core/commit/1fa684e501e9633231030ab7f9a5fad16e022e5f))

## [14.0.2](https://github.com/GMOD/bandage-core/compare/v14.0.1...v14.0.2) (2026-11-20)

### Other Changes

- A haplotype's copy of a gene it walks mostly over other contigs' nodes is not named as its own: nowhere where the reference carries the gene, and once among the haplotypes where it does not ([c09a92c](https://github.com/GMOD/bandage-core/commit/c09a92c1b64f51e75e259640dd92477352d1ccfd))

## [14.0.1](https://github.com/GMOD/bandage-core/compare/v14.0.0...v14.0.1) (2026-11-20)

### Documentation

- Docs/drawing.md in plain language ([31cb961](https://github.com/GMOD/bandage-core/commit/31cb961ea6ddfb81a51dfdfc86dae920b5e09afa))

### Other Changes

- README facet and thread figures drawn from the same KIV-2 graph ([9227e97](https://github.com/GMOD/bandage-core/commit/9227e974e2624bf5a7a9ff873011b4d26b041f00))
- Reflow the haplotype threads paragraph, which failed format:check ([f34214b](https://github.com/GMOD/bandage-core/commit/f34214b7b6d3bffdbf34ef211d88496dbd1689a9))
- Link thickness by walks keys a "0 walks" row where the cut has a link no drawn walk takes, at the floor the scale draws it with: graph-walks 8's links 'between' brings in other haplotypes' links between the drawn walks' nodes, which drew thinner than the "1 walk" row and matched no row ([2bb18de](https://github.com/GMOD/bandage-core/commit/2bb18debb9b07284a8f4f5f012ed5d2da3228a41))

## [14.0.0](https://github.com/GMOD/bandage-core/compare/v13.3.1...v14.0.0) (2026-11-14)

Reads walk format 8 through @jbrowse/graph-walks 7 and refuses format 7 files:
graph-walks 7 reads format 8 only, and bandage-core keeps no format 7 path or
shim. Rebuild a format 7 walk file with gfa-to-tabix 5.

### Breaking Changes

- `GraphTables` is graph-walks 7's: `walks.abridgedBp` and the gap table's
  `abridged` are gone, and `nodes.placeholders` marks each stretch whose nodes
  the cut didn't load
- A path's `abridged: { steps, bp }` is now `abridgedSteps`, and a node standing
  for a stretch the cut didn't load has `placeholder: true`
- `walkRowReadoutAt` replaces `readoutPlacement`

### Other Changes

- Lint with oxlint, format with oxfmt and typecheck with tsrs ([c7047f3](https://github.com/GMOD/bandage-core/commit/c7047f3a9516f6f3841f6ee9620ef66efce88c38))
- Format with oxfmt ([9250f2b](https://github.com/GMOD/bandage-core/commit/9250f2bc68df15c3a16361745b400b7f3786bea2))
- Turn off consistent-return, as graph-walks and the layout packages do ([c216a72](https://github.com/GMOD/bandage-core/commit/c216a72354cc3d10707085b61be2ce27d7c06c45))
- Orient segments and spell links by the reference, not by the file ([a19a53b](https://github.com/GMOD/bandage-core/commit/a19a53b6bf3d7cb9df5d0bfb42437a2ff57ca8a2))
- Follow graph-walks 7's placeholders: runs not loaded in loaded geometry ([d734ba8](https://github.com/GMOD/bandage-core/commit/d734ba8aad36093d4b722efd8c807e20eb531115))
- Unit tests for runs not loaded, on format 8 fixtures ([b1084cd](https://github.com/GMOD/bandage-core/commit/b1084cdb0a6e2d20df89ca0d47744be2ca2e92eb))
- Hollow bars and nodes for runs not loaded, the equality and render scripts ([367e13c](https://github.com/GMOD/bandage-core/commit/367e13cfbb21179177a2b51c6aa0248d1c8df24a))
- Render a named set of haplotypes; lint ([4bddcb9](https://github.com/GMOD/bandage-core/commit/4bddcb9326625cc5835bac6da8061981c18fe8b1))
- A bubble holding a run not loaded reads as not loaded, no insertion or deletion ([996e222](https://github.com/GMOD/bandage-core/commit/996e2227e41689770fd64ee90a0ac2f642f47d39))
- Runs not loaded stay out of the shared blocks' off-path bp ([dca7600](https://github.com/GMOD/bandage-core/commit/dca7600396613c5eb5e870f7332cc82952fa39b7))
- RunPaint as one expression ([475b8f9](https://github.com/GMOD/bandage-core/commit/475b8f9f7ad17e783ea810bd6df26529435d735e))
- A readout too long for either side of its bar stays beside it, clear of the row's name ([3d48954](https://github.com/GMOD/bandage-core/commit/3d48954568ca3c263e66bb46982b3de5b20403d5))
- Equality check: hold each run not loaded to where it lies, its placeholders, its readout and its rim ([0e9ddea](https://github.com/GMOD/bandage-core/commit/0e9ddeac41ada85c31b4852f56ddb230511f5b36))
- Sample rows: a placeholder is no sequence the reference lacks ([5d06d5f](https://github.com/GMOD/bandage-core/commit/5d06d5f94e1bd86e5e2ab46c164ab0a4f053a814))
- Count a row's unloaded pieces that reach it only through a departure or a gap ([a6e6f92](https://github.com/GMOD/bandage-core/commit/a6e6f92bd7f957036a971ef5b54675a5ead217fb))
- A placeholder's GFA tag protects only bandage-core's own round trip ([dab1285](https://github.com/GMOD/bandage-core/commit/dab12854f8696b63d3d8ff394536ca36e2c67773))
- Derive the unloaded run flag, keep the key from flattening every run, drop new comments ([37f7afb](https://github.com/GMOD/bandage-core/commit/37f7afbed9f40924063eca9d0a039af86d00bb58))
- A readout beside a bar that ends under the row's name starts past the name ([dbb690f](https://github.com/GMOD/bandage-core/commit/dbb690fb8f3f7417002bb1a715a7db4bb959977b))
- Hold Departure equal to graph-walks' less its abridged pieces; format the README ([8039b38](https://github.com/GMOD/bandage-core/commit/8039b383058128d0b36a73dacc7f32c23ea3cb76))
- Type the PanSN helpers' adapter by the slots they read, so a JBrowse adapter fits ([c2fb3ec](https://github.com/GMOD/bandage-core/commit/c2fb3ec723260de1310ca2242e1e67ed70e34b88))
- WriteRgfa tags a placeholder's S line nl:i:1, as graphTablesGFA does ([1bf98ff](https://github.com/GMOD/bandage-core/commit/1bf98ff398cfb93f4e7f9caae8d812824cf38567))
- Tube map: a placeholder merges with no loaded node and stays not loaded ([10fa8ed](https://github.com/GMOD/bandage-core/commit/10fa8ed300739746c3c3ef5a3b5b8f88be104bed))
- Lift the tube map's neighbour helper out of mergesPlaceholder, as lint asks ([454c414](https://github.com/GMOD/bandage-core/commit/454c4144a57d6b3710693eef64bf76d2ca168982))
- Walk rows draw a run not loaded exactly as a loaded run off the path ([f02489b](https://github.com/GMOD/bandage-core/commit/f02489ba4aa9f0a3d586737f4c0b518994238a45))
- Ribbons, shared blocks and the shared order leave out rows with runs not loaded, and count them ([25bd49a](https://github.com/GMOD/bandage-core/commit/25bd49afadcfe4152cd2f789293f026a5266b1f7))
- Tube map: a box of steps not loaded is dashed and untinted, captioned in words ([e68e409](https://github.com/GMOD/bandage-core/commit/e68e4096ebc02dfa9a6ad5586229b727905b8543))
- Type the tube map test fixture's placeholder flags as their default ([c30fce5](https://github.com/GMOD/bandage-core/commit/c30fce5feacb4115cf3a6a9ea30841c00e524c09))
- Tube map: fit a box's caption by the canvas's own measure of its text ([3826cc8](https://github.com/GMOD/bandage-core/commit/3826cc8f29d60437426c009e0501e5633c613c23))
- Node layouts say "nodes not shown", as the tube map does; a placeholder's hover text ([223d808](https://github.com/GMOD/bandage-core/commit/223d8080c9ea9a883a1ee524959002f7c8965e4b))
- Walk rows: a key line for rows a comparison leaves out, readouts over solid bar, a marked strip under node layouts ([ac3fd43](https://github.com/GMOD/bandage-core/commit/ac3fd435f81dfbb3a3412377b4f8d2234c61795f))
- Figure export: row names get a gutter of their own ([3a27007](https://github.com/GMOD/bandage-core/commit/3a27007d801eb6af1cfdd205e94c865a483b0c33))
- Give each row its own index again; copy the dash a test records ([53c3470](https://github.com/GMOD/bandage-core/commit/53c3470220f50dbcc9a2d07572c10c338db07b41))
- Readout wording: a row's left-out bp as parts of its total, in plain words ([b7b93eb](https://github.com/GMOD/bandage-core/commit/b7b93eb2692d38af1014baa34b0c6b6b1f57c664))
- A readout with no room beside its bar drops whole parts from the end, closed with an ellipsis ([f44019d](https://github.com/GMOD/bandage-core/commit/f44019d2587c872255a92bd4646dc726e89292ec))
- Hold the readout-over-gap test to its placement, now that the readout is also shortened ([e51b535](https://github.com/GMOD/bandage-core/commit/e51b5358c64d4b1fea51b908c6550f23fd029df1))
- One readout placement for every host; say when a readout was cut; mark rows a comparison leaves out ([67f05e7](https://github.com/GMOD/bandage-core/commit/67f05e77c1b0a1aeb53efd0b23e19d1b5aa0e667))
- Say what the user is looking at, not what the reader did: "not drawn" for "not read" ([aa93440](https://github.com/GMOD/bandage-core/commit/aa934406a0833a80ffa71a7e73ba44ab9041254d))
- Figure export: clip a row layout's drawing to the right of the row names ([0fccc91](https://github.com/GMOD/bandage-core/commit/0fccc9129efb54f46a16e40de704a1de1dee3d10))
- Compare the readout's x within rounding ([6b5aec3](https://github.com/GMOD/bandage-core/commit/6b5aec38f202d1449b575e8a3c23024522d62e4b))
- Measure a readout at its font, or by the host's canvas, before cutting it ([6e05250](https://github.com/GMOD/bandage-core/commit/6e052509fafaf389f97f38134c094aa7bedb092e))
- "near a position: in the graph, drawn on another stretch of the reference" ([93da081](https://github.com/GMOD/bandage-core/commit/93da0810dae90b0f415cb3c8a61c6a15746d6bda))
- Figure export: back each row name with a pale box instead of clipping the drawing ([0688434](https://github.com/GMOD/bandage-core/commit/0688434da5445913c833f9ecc96aac3fe56e0de9))
- Build the glyph width table without spreading strings or shadowing a name ([4d47fe9](https://github.com/GMOD/bandage-core/commit/4d47fe960ad329957ce8520c48de9e17d85d4318))
- Rebuild the walk fixtures with gfa-to-tabix 5.0.0, and test attached own steps where the walk rejoins on the window's context ([8d58730](https://github.com/GMOD/bandage-core/commit/8d58730494fc7932d2a701f4f8c7d11ca1b5bd15))
- Read a link a GFA states twice, either way round, as one ([4669940](https://github.com/GMOD/bandage-core/commit/4669940fec62077729735fb652bf745875d4622c))
- Hold foldVariants to gfa-to-tabix 5.0.0's fold ([2ac9261](https://github.com/GMOD/bandage-core/commit/2ac9261da16ad83a72a5af91562320726ea3f3b0))
- Draw a stretch whose nodes a cut didn't load in an untinted grey ([956f2b2](https://github.com/GMOD/bandage-core/commit/956f2b27140778fd18b27be4162b4de46d510214))
- Depend on graph-walks 7.0.0, from its release tarball ([333dc59](https://github.com/GMOD/bandage-core/commit/333dc5952a52550a0797d9f70f80cdb3c8204778))
- Graph-walks 7 and walk format 8, and a link read once ([2a00b6a](https://github.com/GMOD/bandage-core/commit/2a00b6aa1bedafaacdc9313d09929b7d244f0159))
- Let the spell check read "2048ths of an em" ([cc314ad](https://github.com/GMOD/bandage-core/commit/cc314adfcaf96da99ba59a1f61f4dfab4ad9e95f))
- Read where a departure's held steps break ([c2076f4](https://github.com/GMOD/bandage-core/commit/c2076f4c0b5c6d83bd33083290c639430ecbc76d))

## [13.3.1](https://github.com/GMOD/bandage-core/compare/v13.3.0...v13.3.1) (2026-11-08)

### Other Changes

- Keep a lifted walk's range to what it draws ([442b498](https://github.com/GMOD/bandage-core/commit/442b4980fbd16e14468dc999eed95d5a604cb8b7))

## [13.3.0](https://github.com/GMOD/bandage-core/compare/v13.2.0...v13.3.0) (2026-11-08)

### Other Changes

- Draw a 0 bp step between abutting pieces, and light the link from a piece into its attached steps ([03ef9a9](https://github.com/GMOD/bandage-core/commit/03ef9a992716078795675f5829d2fe1eef2b0c24))
- Draw a partial row's stated ends, state its departures outside the row, and lift every stretch a walk-file cut states ([72315a4](https://github.com/GMOD/bandage-core/commit/72315a410d0e5c831354b6b73c59e7f474cdbc83))
- Develop against graph-walks 6.2.0 ([882800c](https://github.com/GMOD/bandage-core/commit/882800c498124801b3374f21d19d610981f744f4))

## [13.2.0](https://github.com/GMOD/bandage-core/compare/v13.1.1...v13.2.0) (2026-11-08)

### Other Changes

- Draw a walk-file cut's stated gaps: attached steps as steps, the rest as what the cut says ([29043e8](https://github.com/GMOD/bandage-core/commit/29043e8728bc6be54eb2ec1f5ba1d3e6a0ce63c3))

## [13.1.1](https://github.com/GMOD/bandage-core/compare/v13.1.0...v13.1.1) (2026-11-08)

### Other Changes

- Key dashed links as the reference sequence they skip, without calling them deletions ([4261645](https://github.com/GMOD/bandage-core/commit/4261645522ac5acadfe731a1dbf1d8e0cc07fe5e))

## [13.1.0](https://github.com/GMOD/bandage-core/compare/v13.0.1...v13.1.0) (2026-11-08)

### Other Changes

- Read walk format 7 with @jbrowse/graph-walks 6, pinned to its unreleased tarball for now ([01f41b1](https://github.com/GMOD/bandage-core/commit/01f41b109d4dd8d5c9928597f34d14a83174b47b))
- Read a walk whose steps in the cut are the window's flanks alone as a row of its departure ([818a1c6](https://github.com/GMOD/bandage-core/commit/818a1c6559dffd416f7457675ab5a22d722a05c8))
- Pin the graph-walks 6.0.0 tarball at a durable path, packed from e7259ee ([aa479d0](https://github.com/GMOD/bandage-core/commit/aa479d06847b125087b42df03fc9dc39c141b3f2))
- Lockfile takes the graph-walks 6.0.0 tarball repacked from e6e5a74 ([e9455e8](https://github.com/GMOD/bandage-core/commit/e9455e8652eef33178ebf2272d6b46392b0929d2))
- Depend on the published @jbrowse/graph-walks 6.0.0 ([1da2078](https://github.com/GMOD/bandage-core/commit/1da2078d7e03ac10ef5d23d85b2264d0d2fc18a9))

## [13.0.1](https://github.com/GMOD/bandage-core/compare/v13.0.0...v13.0.1) (2026-11-05)

### Other Changes

- Test against graph-walks 5.0.2 ([86b65d4](https://github.com/GMOD/bandage-core/commit/86b65d4054da2202c84804481daa2316a9274c7f))
- Read a walk that departs or was trimmed past its last step as going on ([23169a2](https://github.com/GMOD/bandage-core/commit/23169a29a989d2679218c4e9f8942ed21d574c57))
- Read a walk that stops inside a window with no flanks, or on a flank alone ([899ee29](https://github.com/GMOD/bandage-core/commit/899ee29b3aa9f032424ef767ce23c4ee81da5751))
- Let the source decide whether a walk with no flank can end inside the window ([e4e5c10](https://github.com/GMOD/bandage-core/commit/e4e5c101233c245f37c6472dcc2ce8619540db02))

## [13.0.0](https://github.com/GMOD/bandage-core/compare/v12.7.1...v13.0.0) (2026-11-05)

### Other Changes

- Read graph-walks 5's departures in place of format 5's skips and stops ([240b9e8](https://github.com/GMOD/bandage-core/commit/240b9e8971f3821d4957641ce7e8fc506829f9d3))
- Departures, stepless rows and the required GraphTables hand-off ([caebf1a](https://github.com/GMOD/bandage-core/commit/caebf1a63bf5904bfcaaf83f9faa7b471926322c))

## [12.7.1](https://github.com/GMOD/bandage-core/compare/v12.7.0...v12.7.1) (2026-11-03)

### Other Changes

- Count a line within half a halo of the key as under it ([c811d1d](https://github.com/GMOD/bandage-core/commit/c811d1d0f911adba6bfaf4cac1aa8bf66609f8ee))

## [12.7.0](https://github.com/GMOD/bandage-core/compare/v12.6.2...v12.7.0) (2026-11-03)

### Other Changes

- Move the key to the bottom left where the drawing runs under the top right ([963cf52](https://github.com/GMOD/bandage-core/commit/963cf520dff2a750dac138ab2f652b19d8994b8f))

## [12.6.2](https://github.com/GMOD/bandage-core/compare/v12.6.1...v12.6.2) (2026-11-02)

### Other Changes

- Lay deletions out as bubbles again, keeping only the route budget ([fffaf40](https://github.com/GMOD/bandage-core/commit/fffaf40360b83360c2a06475c126e2fb68a3fb54))

## [12.6.1](https://github.com/GMOD/bandage-core/compare/v12.6.0...v12.6.1) (2026-11-02)

### Other Changes

- Arch a deletion the layout left out, rather than bowing it off the drawing ([0c34456](https://github.com/GMOD/bandage-core/commit/0c3445613efe7cf0561288bd413ff606d9e9b65b))

## [12.6.0](https://github.com/GMOD/bandage-core/compare/v12.5.1...v12.6.0) (2026-11-02)

### Other Changes

- Judge each reference visit by its own strand, and lay out without off-reference links ([a69b585](https://github.com/GMOD/bandage-core/commit/a69b585727385a8379d7fbdf8757086e4fc07443))
- Say a skip row has no step on the reference, not that it is deleted ([1f53c24](https://github.com/GMOD/bandage-core/commit/1f53c24c3df2138d3b86a174bb4f4c57df586fbf))
- Route a deletion the layout has to keep, within a budget ([57d99c4](https://github.com/GMOD/bandage-core/commit/57d99c4f85a973e23db67b9554fde1328e4db740))

## [12.5.1](https://github.com/GMOD/bandage-core/compare/v12.5.0...v12.5.1) (2026-10-30)

### Other Changes

- A deletion row takes the strip's pointer along its hairline ([e382262](https://github.com/GMOD/bandage-core/commit/e3822625899ea3fda798bd854fd4861f3d89d812))

## [12.5.0](https://github.com/GMOD/bandage-core/compare/v12.4.0...v12.5.0) (2026-10-30)

### Other Changes

- A deletion row's readout names the deletion it lies inside ([4d9cb6e](https://github.com/GMOD/bandage-core/commit/4d9cb6e632f93840fc01e2bf1c4b24bea8abebb2))

## [12.4.0](https://github.com/GMOD/bandage-core/compare/v12.3.0...v12.4.0) (2026-10-30)

### Other Changes

- Bump @gmod/tabix to 3.13.1 ([99e995e](https://github.com/GMOD/bandage-core/commit/99e995edf96ec8ecb191aeba1a8fbccab43973b0))
- Exempt @gmod/tabix 3.13.1 from the minimum release age ([730e500](https://github.com/GMOD/bandage-core/commit/730e500a8611f6a6175da36c7633d32a488f7793))
- LoadGraph keeps a walk cut's skip rows on the Graph ([27ae20f](https://github.com/GMOD/bandage-core/commit/27ae20fca12342236055da4a8bf6f5da476ecb92))
- A skip row's deletion lines up under the reference's bar ([96a7547](https://github.com/GMOD/bandage-core/commit/96a7547e0b36f837df0bb8fd4ccc862f8221f17f))
- A deletion row's readout goes past its deletion ([9fa4b5f](https://github.com/GMOD/bandage-core/commit/9fa4b5f638b9dadb4d6efebee839f2b775f89e00))

## [12.3.0](https://github.com/GMOD/bandage-core/compare/v12.2.1...v12.3.0) (2026-10-30)

### Other Changes

- A gene's name goes above its pin where nothing under the pin may hold it ([2c5752b](https://github.com/GMOD/bandage-core/commit/2c5752b7126b9e90ca8bbeb7fbfd982b099955fb))

## [12.2.1](https://github.com/GMOD/bandage-core/compare/v12.2.0...v12.2.1) (2026-10-29)

### Other Changes

- Regenerate the KIV-2 figure with 12.2.0 ([f00e920](https://github.com/GMOD/bandage-core/commit/f00e9206df30e5103aac7a5c9b04021c82f39443))
- Key the dashed deletion links above a figure split into panels ([c0fa51d](https://github.com/GMOD/bandage-core/commit/c0fa51d430ffc28ea3e642319ba6e3226b84c867))
- Hand hosts the deletion key only when a deletion stays dashed ([bfbcebe](https://github.com/GMOD/bandage-core/commit/bfbcebe5e86f089b2ac357af3cb81105575dd142))
- Leave an abridged walk's stray handle out of the node layouts ([26e3b35](https://github.com/GMOD/bandage-core/commit/26e3b35b0a0806f247f13c78bf679c91faedc2f7))
- The sample-row layout mode's keepRows stays optional ([953d6ec](https://github.com/GMOD/bandage-core/commit/953d6ecd917ef8e22977c2ba808cf8d4bb560158))

## [12.2.0](https://github.com/GMOD/bandage-core/compare/v12.1.2...v12.2.0) (2026-10-29)

### Other Changes

- Draw a lifted walk's deletion as a solid lane, and key the dash only where one is drawn ([ce635b1](https://github.com/GMOD/bandage-core/commit/ce635b1ab3d0646bed7b254521e9a16d93fe2252))
- Pin a lifted walk's lane over a deletion as one solid stroke ([7f675a4](https://github.com/GMOD/bandage-core/commit/7f675a4b01b23e09733cb7568cb8ecb3539763ac))

## [12.1.2](https://github.com/GMOD/bandage-core/compare/v12.1.1...v12.1.2) (2026-10-29)

### Other Changes

- Flank an abridged walk by a handle past the cut's reference ([c870715](https://github.com/GMOD/bandage-core/commit/c870715ce82260c7c5d5e1cddeb6f9ee7906c6b6))

## [12.1.1](https://github.com/GMOD/bandage-core/compare/v12.1.0...v12.1.1) (2026-10-29)

### Other Changes

- Estimate a walk row whose abridged block runs past the window ([3b538ff](https://github.com/GMOD/bandage-core/commit/3b538ff7b2ff27fb6b283fd153c7e84b7dc9a3b3))

## [12.1.0](https://github.com/GMOD/bandage-core/compare/v12.0.2...v12.1.0) (2026-10-28)

### Other Changes

- Place an allele on the path first in name order, as gfa-to-tabix does ([dca83e3](https://github.com/GMOD/bandage-core/commit/dca83e3b39dc4aa8e1b8078b8124c877712fafd3))
- Draw a haplotype that jumps over the window as a deletion row ([9439170](https://github.com/GMOD/bandage-core/commit/943917009b19fd828f038fcb9192bfba0d8307dd))
- Draw the stub of a moved component paler, from graph-walks' mv:i:1 tag ([4450b39](https://github.com/GMOD/bandage-core/commit/4450b397dacbf271bbe5ab0cca4ee3414882706f))

## [12.0.2](https://github.com/GMOD/bandage-core/compare/v12.0.1...v12.0.2) (2026-10-28)

### Other Changes

- Count an abridged walk's bp once in its walk row ([063ed78](https://github.com/GMOD/bandage-core/commit/063ed789fcc3558bd5f8ad2d644033c2f80216b7))

## [12.0.1](https://github.com/GMOD/bandage-core/compare/v12.0.0...v12.0.1) (2026-10-28)

### Other Changes

- Draw a deletion by its walks when links are ([99ffbf0](https://github.com/GMOD/bandage-core/commit/99ffbf0e185e1cab7568d3ec21415dd4ad9b94d4))

## [12.0.0](https://github.com/GMOD/bandage-core/compare/v11.19.0...v12.0.0) (2026-10-27)

### Other Changes

- Spell a facet's panel order sort, as a JBrowse display's facet does ([51a413a](https://github.com/GMOD/bandage-core/commit/51a413a6e989c2400debf3d922974d011af4274b))

## [11.19.0](https://github.com/GMOD/bandage-core/compare/v11.18.0...v11.19.0) (2026-10-26)

### Other Changes

- Key an exported figure's walk-row boxes by the host's annotation noun too ([f8cfc47](https://github.com/GMOD/bandage-core/commit/f8cfc471048779f10639377bfc84cfc0a227197d))

## [11.18.0](https://github.com/GMOD/bandage-core/compare/v11.17.0...v11.18.0) (2026-10-26)

### Other Changes

- Name walk-row annotation boxes by the host's noun, 'gene' unless it names another ([759706f](https://github.com/GMOD/bandage-core/commit/759706f0a5fefd0efcbbc944a81fe0558667f234))

## [11.17.0](https://github.com/GMOD/bandage-core/compare/v11.16.0...v11.17.0) (2026-10-23)

### Other Changes

- Draw a node as wide as its frequency, from walks, AF tags or a table ([66d745b](https://github.com/GMOD/bandage-core/commit/66d745b838893e218979608e9b66f86f92136e93))

## [11.16.0](https://github.com/GMOD/bandage-core/compare/v11.15.0...v11.16.0) (2026-10-23)

### Other Changes

- Key the dashed deletion links in a figure, with deletionKey's words ([107d31c](https://github.com/GMOD/bandage-core/commit/107d31c4334108325ea8e9c920067a35a28be8d6))

## [11.15.0](https://github.com/GMOD/bandage-core/compare/v11.14.0...v11.15.0) (2026-10-23)

### Other Changes

- Export fadedKey, so a viewer's legend can say what its lift fades ([cd39404](https://github.com/GMOD/bandage-core/commit/cd394045bcad6a40b398273c7de3c80b0c61bc9e))

## [11.14.0](https://github.com/GMOD/bandage-core/compare/v11.13.0...v11.14.0) (2026-10-23)

### Other Changes

- Record why hairpin tips keep their pull-back, in the first ADR ([065dbb2](https://github.com/GMOD/bandage-core/commit/065dbb24d6d5e0220eb08861da2ca131a9c3aa78))
- Record why slot order stays walk order, in ADR 0002 ([fa15919](https://github.com/GMOD/bandage-core/commit/fa15919b119d26cc4c2095a3b96fd5b5646292c9))
- Name what the faded key stands for in a figure's legend ([8d61292](https://github.com/GMOD/bandage-core/commit/8d612929e73eb8f4f9ba62168f6242448cb0fb2e))
- Call a lift's faded drawing other haplotypes' when paths visit every faded node ([f06f4e8](https://github.com/GMOD/bandage-core/commit/f06f4e8444ffe1f90b0c2d7dddc2a27a38b85b51))

## [11.13.0](https://github.com/GMOD/bandage-core/compare/v11.12.0...v11.13.0) (2026-10-23)

### Other Changes

- Give each walk's visit to a node its own lane frame ([ab1cffa](https://github.com/GMOD/bandage-core/commit/ab1cffa36204cfefa3e92a53821b52fd8c597cbc))
- Ease each visit's whole thread offset along its walk ([597bc24](https://github.com/GMOD/bandage-core/commit/597bc24d1afa09ee19d9255e7a0c2a6eca1edd02))
- Ease a thread's offset point by point along its walk ([9d23337](https://github.com/GMOD/bandage-core/commit/9d233378fea70f32aa93671b485eda4cfd162206))
- Smooth a lane's line again where it turns tighter than the band ([1035eee](https://github.com/GMOD/bandage-core/commit/1035eee540097630dbe0c782974fd45ada2baffd))
- Test that lanes slide gently across links and never fold at a hairpin ([133672c](https://github.com/GMOD/bandage-core/commit/133672c1bf227ac17a23868401a10ebe98414d90))
- Draw the duplicated box at a scale where its band outgrows its nodes ([f32f799](https://github.com/GMOD/bandage-core/commit/f32f7998fbc43c6e429f6e4ec346f7f83d4cc337))
- Share the first visit's frame wherever a walk runs its way ([d3e1158](https://github.com/GMOD/bandage-core/commit/d3e1158cf590032c59b6a09842b42e81854778a5))
- Lay lane runs out by step in flat arrays, and cache steps across zooms ([11454e0](https://github.com/GMOD/bandage-core/commit/11454e00c44d3951fd8e39e91a1a2c1b63e9ee13))
- Keep one offset for a visit whose thread runs level along its node ([11cb0ca](https://github.com/GMOD/bandage-core/commit/11cb0caa57620cb7f98b61c08c88aff130534d17))
- Share a frame only where every step in reach runs the first visit's way ([c73d774](https://github.com/GMOD/bandage-core/commit/c73d774c165948f805d6ffe0947f0bbb8d8b2e84))

## [11.12.0](https://github.com/GMOD/bandage-core/compare/v11.11.1...v11.12.0) (2026-10-23)

### Other Changes

- Give the node table each node's reference position ([9b86a0b](https://github.com/GMOD/bandage-core/commit/9b86a0bb27fba410fb427f6315fa0eda006b9c66))

## [11.11.1](https://github.com/GMOD/bandage-core/compare/v11.11.0...v11.11.1) (2026-10-23)

### Other Changes

- Colour each pass of a lane by its own reference copy ([bc26053](https://github.com/GMOD/bandage-core/commit/bc260530fbc54d4e6ba8d3164ccbc18ed810d985))

## [11.11.0](https://github.com/GMOD/bandage-core/compare/v11.10.0...v11.11.0) (2026-10-22)

### Other Changes

- Draw a link by how many walks take it, as an edgeWidth option ([912c9ed](https://github.com/GMOD/bandage-core/commit/912c9ed202cf4dab8dee15491adb74de95644e3a))

## [11.10.0](https://github.com/GMOD/bandage-core/compare/v11.9.0...v11.10.0) (2026-10-22)

### Other Changes

- Shade each thread by its own pass, and add an orange ramp ([f133671](https://github.com/GMOD/bandage-core/commit/f1336713b8dfbdb409208e27f5d8ebdc040be5f6))
- Format the walkThreads test ([277056b](https://github.com/GMOD/bandage-core/commit/277056bb142c88a8a0a9523c78924f94af9119ac))

## [11.9.0](https://github.com/GMOD/bandage-core/compare/v11.8.0...v11.9.0) (2026-10-21)

### Other Changes

- Cull a lifted link before building its lanes, by the furthest a lane can slide ([1aa75b9](https://github.com/GMOD/bandage-core/commit/1aa75b9755f0b86a91164be5ac2eccc8d68b7c20))
- Smooth lane lines over typed prefix sums, and write each node's field once ([5f0d540](https://github.com/GMOD/bandage-core/commit/5f0d5403cad9fb994d1fe8a3c383bf6af833a26b))
- Assign threads over node indices, and key link threads by from and to ids ([dff2834](https://github.com/GMOD/bandage-core/commit/dff28342e367c11ad3ff3029edd268664aa55a71))
- Skip a node's position lookup once an earlier walk has claimed it ([88056b8](https://github.com/GMOD/bandage-core/commit/88056b87f7923359d3810592a8467690808a06ab))
- Cache a lift's lanes on the lift, by positions, version and zoom ([e9edcf2](https://github.com/GMOD/bandage-core/commit/e9edcf2bd036ad8fa1ac0c4bb30f62fcd90759c3))
- Split a family between the ramps lifted together that share it ([fc5b7d7](https://github.com/GMOD/bandage-core/commit/fc5b7d7b8604fcec87aa5838afa538f9484fca28))

## [11.8.0](https://github.com/GMOD/bandage-core/compare/v11.7.3...v11.8.0) (2026-10-21)

### Other Changes

- Neither viewer copies a figure spec now ([bb65214](https://github.com/GMOD/bandage-core/commit/bb652143eccd1dc149f08bb18947c03593bac072))
- Move bandage-fold's docs into the README and delete docs/coarse-tier.md ([370c9dd](https://github.com/GMOD/bandage-core/commit/370c9ddb438e64f99fbc634687bc0d566eabf69f))
- Rewrap docs prettier wraps differently ([b691378](https://github.com/GMOD/bandage-core/commit/b69137846b726f6a4c01c028ee5c1dc1316f7316))
- Draw a thread per pass where lifted walks repeat, and lighten their ramps ([ff8651f](https://github.com/GMOD/bandage-core/commit/ff8651f36c3eae0ad976e2d99a1ee56af76c172c))
- Widen the gap between walks' thread slots to 4 px ([4929789](https://github.com/GMOD/bandage-core/commit/4929789a3084a4a4a9ae7574078b9c55abf4ef6d))
- Keep each copy on its own thread, and narrow the band where walks thin out ([accfa33](https://github.com/GMOD/bandage-core/commit/accfa33fa3d25835176d90fe346401490b8c9995))
- Test that figureData states where a lane's link ends ([80c7929](https://github.com/GMOD/bandage-core/commit/80c79294678160b7f1236e89974f8c8701860420))
- Skip lane lines unless a walk repeats, cap the thread band, and centre easing threads ([ee30c8b](https://github.com/GMOD/bandage-core/commit/ee30c8b52bd1f9549698938d2d7abc5a1e4f82cc))
- Draw lifted walks' threads in time proportional to what they draw ([65218ad](https://github.com/GMOD/bandage-core/commit/65218ad857dba4c2a66c17515f8421f7217edbfb))
- Bound the lift bench to five runs, which a 20-walk build takes a second each ([a28924f](https://github.com/GMOD/bandage-core/commit/a28924ffaaa9e5c9f42471e07007986f68ec1ad1))
- Key each lifted walk with the field its colours run over ([1aacd82](https://github.com/GMOD/bandage-core/commit/1aacd82834eb29f33598481757515a73c9080354))
- Cut only the curls a band's inner thread cannot follow ([4f69312](https://github.com/GMOD/bandage-core/commit/4f6931220bc883de78cfee8a6df139e9bc83d8f5))
- Lane walks that never repeat along the walk's smoothed normals ([966c5cc](https://github.com/GMOD/bandage-core/commit/966c5cc2279b8c00bfa7024a0d9b564200ead007))
- Shade flat lanes past the fourth walk deeper, then paler ([12d957a](https://github.com/GMOD/bandage-core/commit/12d957a68e4f05ac52de2291408c71fe921b53ee))
- Place threads from each node's slot centres, and cache lane normals and widths ([dcc3df7](https://github.com/GMOD/bandage-core/commit/dcc3df71e39af8c961015027902c3875681d0e6b))
- Wrap a figure's key onto more lines where it would run past the edge ([d2f2310](https://github.com/GMOD/bandage-core/commit/d2f2310b6b48d5365c165ef75d4c44e3fa5d8c29))
- Turn a lane run no earlier run overlaps by its nodes' own direction ([a2b03e3](https://github.com/GMOD/bandage-core/commit/a2b03e33fd5b6c23eb82161bd959dfffa87b718b))
- Wrap a walk-rows figure's key entry by entry ([1166fa8](https://github.com/GMOD/bandage-core/commit/1166fa869e73cf5a02af825646a7613ce073d5ed))
- Label walks by sample#haplotype before reaching for an offset ([326986c](https://github.com/GMOD/bandage-core/commit/326986c70faa207ea116911b2d9a9c91d45ce4f2))
- Widen walk-row labels to sample#haplotype where two would match ([0ba03af](https://github.com/GMOD/bandage-core/commit/0ba03afd9bd6b505288e12b0d230a165bbe50fff))

## [11.7.3](https://github.com/GMOD/bandage-core/compare/v11.7.2...v11.7.3) (2026-10-21)

### Other Changes

- Group the API by task and name each input format ([76854b7](https://github.com/GMOD/bandage-core/commit/76854b73688c38dcf930884d62d18c38f6f789f8))
- Retitle for bandage-fold, fix the gfa-to-tabix fold link and parity script path ([55bb916](https://github.com/GMOD/bandage-core/commit/55bb91684627eda4ebc29b0273fe30c19ccf1244))
- Copy figure spec is the plugin's; say how to draw a walk-file cut ([b26210b](https://github.com/GMOD/bandage-core/commit/b26210bea6917c672f61e1ab4ecf5ff814180b4e))
- Layout-lab README: count haplotypes instead of carriage ([00b08f9](https://github.com/GMOD/bandage-core/commit/00b08f9151a2956c4b9450a59f14d38c3e07575d))
- Bridge a folded cut only when the caller says it is a cut ([8fa52c8](https://github.com/GMOD/bandage-core/commit/8fa52c8f246b0faea86e6daf6916df71173e40de))

## [11.7.2](https://github.com/GMOD/bandage-core/compare/v11.7.1...v11.7.2) (2026-10-21)

### Other Changes

- Orient a force layout to every drawn point of the reference ([9c46a40](https://github.com/GMOD/bandage-core/commit/9c46a402fedceaccddbd9edd7e07b7f114537e4e))
- Keep the one small skip that holds a folded cut together ([aaead1a](https://github.com/GMOD/bandage-core/commit/aaead1a9292cff15c4f7e36a1be04494ab3b6abd))

## [11.7.1](https://github.com/GMOD/bandage-core/compare/v11.7.0...v11.7.1) (2026-10-21)

### Other Changes

- Measure a deletion across a window edge on the uncut segments ([786a6b0](https://github.com/GMOD/bandage-core/commit/786a6b03105a515e65e719534fab9c89ce56ccd1))

## [11.7.0](https://github.com/GMOD/bandage-core/compare/v11.6.1...v11.7.0) (2026-10-20)

### Other Changes

- Draw an abridged walk's left-out steps as their own gap cause ([ec1f487](https://github.com/GMOD/bandage-core/commit/ec1f487fb7c79eea75aa0a304cf110e6d7539cc2))

## [11.6.1](https://github.com/GMOD/bandage-core/compare/v11.6.0...v11.6.1) (2026-10-20)

### Other Changes

- Publish recordingCanvas again, which the plugin's tests import ([b1d4580](https://github.com/GMOD/bandage-core/commit/b1d458082f6e16628acd957135178e452ab1975c))

## [11.6.0](https://github.com/GMOD/bandage-core/compare/v11.5.0...v11.6.0) (2026-10-20)

### Other Changes

- Fix dash length in row layouts, colon contigs, CRLF GAF, 1000 kb, BED headers ([5c6073d](https://github.com/GMOD/bandage-core/commit/5c6073d576cdd642398aeef66487ac62f5ca984e))
- Check Range responses, skip unneeded work, and tidy build and engine code ([55e1e90](https://github.com/GMOD/bandage-core/commit/55e1e904fd46a62115473f6301342e4fb6066b65))
- Group strokes once per highlight change, not per frame, and drop the transparent background fill ([cf3322d](https://github.com/GMOD/bandage-core/commit/cf3322db979c3aee9b7d5e6cfa50534ad21efe9d))
- Lift every piece of a cut walk, and trim hot loops in layout ([bd3bf7b](https://github.com/GMOD/bandage-core/commit/bd3bf7b731122c8141997c5b13cb291a02fdb9c9))
- Convert a walk scheme's ends to OKLab once ([15dcc0c](https://github.com/GMOD/bandage-core/commit/15dcc0c1cbbd44169d73b77066b4df1ecd7222a7))
- Write a walk's range 1-based and closed, as formatLocus does ([2266607](https://github.com/GMOD/bandage-core/commit/226660774f8dc79a1b4d01aabe3c1dac6645f076))
- Let nodeInk reach as far as a node's lifted-walk lanes ([abbd9fc](https://github.com/GMOD/bandage-core/commit/abbd9fc1ffbd30a2600dd855f29be59f7e0e0d82))
- Leave out deletion dashes that lie clear of the view ([1235dd2](https://github.com/GMOD/bandage-core/commit/1235dd23874a68fb4994374e6213f91ec33697f1))
- Follow each copy of a collapsed repeat to the reference copy it continues ([69967bf](https://github.com/GMOD/bandage-core/commit/69967bfe7bf18883e2e429d34524e555f28860b9))
- State the position ramp's domain and the deletions drawn in figureData's meta ([e2bd03f](https://github.com/GMOD/bandage-core/commit/e2bd03fc0f9d180810add2f7fc39d39cbd23b00b))
- Read a link between copies of a collapsed repeat as a copy switch ([262bdce](https://github.com/GMOD/bandage-core/commit/262bdce67881cb593b1309674648c35476023b56))

## [11.5.0](https://github.com/GMOD/bandage-core/compare/v11.4.0...v11.5.0) (2026-10-18)

### Other Changes

- Share the ramp's backbone-only rule between nodes and lanes as rampFraction ([6581e61](https://github.com/GMOD/bandage-core/commit/6581e61203155fe3bdb01349052e7bfe884ad3b7))
- Win back the walk-row time 11.3.0 lost, and bench it ([61217b9](https://github.com/GMOD/bandage-core/commit/61217b9dd4b878bff6ce1721ab877c1cc15e39f1))
- Read a typed locus with parseLocus, and say that a spec's region is 0-based ([548d788](https://github.com/GMOD/bandage-core/commit/548d78865f91eec8a49c4fa9f994ff3ed67f1317))

## [11.4.0](https://github.com/GMOD/bandage-core/compare/v11.3.0...v11.4.0) (2026-10-18)

### Other Changes

- Paint every node off the backbone charcoal under the reference ramp ([617220b](https://github.com/GMOD/bandage-core/commit/617220bdd6c6a7590c71c96b777ea0f46c9bf1ab))

## [11.3.0](https://github.com/GMOD/bandage-core/compare/v11.2.0...v11.3.0) (2026-10-18)

### Other Changes

- Publish to npm only once CI, consumers included, passes on the tag ([ce41c40](https://github.com/GMOD/bandage-core/commit/ce41c4011ec79762774288305f00440948584665))
- Build walk rows from a cut's tables in core, as columns, with walkRowRuns ([57e222b](https://github.com/GMOD/bandage-core/commit/57e222b3ccf3eba6e066bdade3a1ae415be3f17c))
- Join walk rows with ribbons and letter shared blocks, from ggbandage ([4f65603](https://github.com/GMOD/bandage-core/commit/4f65603d01ee2c096a775acb77f331718b1e0c9d))

## [11.2.0](https://github.com/GMOD/bandage-core/compare/v11.1.0...v11.2.0) (2026-10-17)

### Other Changes

- Build walk-row visits only when a host asks for them ([dd96a11](https://github.com/GMOD/bandage-core/commit/dd96a11e3c41008b8e03b85c4487abb953e1cd02))

## [11.1.0](https://github.com/GMOD/bandage-core/compare/v11.0.0...v11.1.0) (2026-10-17)

### Other Changes

- Give each walk row its visits: every node its bar steps through, at its bp offset ([2b6c74a](https://github.com/GMOD/bandage-core/commit/2b6c74a582e73402c0bfc9e7557c1a4528ec1cd1))
- Return walk keys, gene pins and exon polylines from figureData ([1a51cf8](https://github.com/GMOD/bandage-core/commit/1a51cf872be234cd2c86aa6276c6ddc1fb0718ba))
- Read a gene file onto a graph's backbone with backboneGenes, for any host ([cedf2f5](https://github.com/GMOD/bandage-core/commit/cedf2f5e409af749a2ef50a5c2fe3be4205e4338))

## [11.0.0](https://github.com/GMOD/bandage-core/compare/v10.3.1...v11.0.0) (2026-10-16)

### Other Changes

- Keep walk-file stops through GFA, and say why each walk-row gap is empty ([4b2f65c](https://github.com/GMOD/bandage-core/commit/4b2f65c6964c04a6aee36f9a40904b898bbfc5f7))
- Name a chunk under 1 Mb in kb ([4b50bff](https://github.com/GMOD/bandage-core/commit/4b50bffb8052dd00b4655ac24198fc84d95a6cbe))
- Split each walk-row gap into parts by the stops either side ([827c8ab](https://github.com/GMOD/bandage-core/commit/827c8abca0dfa1cc271cabfc05f62933c1fdda48))
- Draw a gap the graph lacks as a hairline ([ede0dfe](https://github.com/GMOD/bandage-core/commit/ede0dfe62e6b637cdaaf4632248f533403d17d6a))
- Let a tree drawn over canvas bars keep its rows' runs ([6ffcc42](https://github.com/GMOD/bandage-core/commit/6ffcc4239f2e83b9b430503e1243152e936a9a2c))

## [10.3.1](https://github.com/GMOD/bandage-core/compare/v10.3.0...v10.3.1) (2026-10-15)

### Other Changes

- Name a tagged graph's reference path where its SN tags name one of its walks ([b220432](https://github.com/GMOD/bandage-core/commit/b22043220e1678fd461ad78a5070fb2fbd708520))

## [10.3.0](https://github.com/GMOD/bandage-core/compare/v10.2.7...v10.3.0) (2026-10-15)

### Other Changes

- Move to @jbrowse/tubemap-core 2.0.0 ([2972f1a](https://github.com/GMOD/bandage-core/commit/2972f1a6077a8f196cb485da81d663803378abb5))
- Find the reference walk one way in walk rows, the strip and the tube map ([49f3fcc](https://github.com/GMOD/bandage-core/commit/49f3fccdb6ef1f964e8be8bad8ddbe8075a67e03))
- Gather a walk's range-suffixed pieces into one row ([d0f5bb8](https://github.com/GMOD/bandage-core/commit/d0f5bb8fe6f49b178e575d7772b635be4504d37b))
- Leave a drawing alone when every backbone node is 0 bp ([933aade](https://github.com/GMOD/bandage-core/commit/933aade0284895d2324872fb1f8e936c73c38688))
- Build engineKey and engineRequest from engineSettingsOf ([ab28e4d](https://github.com/GMOD/bandage-core/commit/ab28e4d1fb4730d9ac282360cc4f9bb1d4d4a897))
- Unexport helpers only their own module uses ([5af4e1b](https://github.com/GMOD/bandage-core/commit/5af4e1b537ee11b456c561a1edeb58e9fd0a2bc7))
- Rename the tube map's MergedRuns to BoxRuns ([2443ea3](https://github.com/GMOD/bandage-core/commit/2443ea3b764a255dcad666f839d3e73d8661ebfd))
- Share rowSpan and longestBar between the strip and walk rows ([f17bc1c](https://github.com/GMOD/bandage-core/commit/f17bc1c50a7438a4cca79a4ab6a35b68866e61a9))
- Take orderKeys' adjacency from buildNeighbors ([9798e38](https://github.com/GMOD/bandage-core/commit/9798e38acdea67418bb22a0607e628a78d99e62e))
- Write SVG opacity to three decimals ([092f972](https://github.com/GMOD/bandage-core/commit/092f972b355aa065e5715d8db93b1c30ac37de65))
- Give a one-point polyline a zero normal rather than throwing ([99660c4](https://github.com/GMOD/bandage-core/commit/99660c44dce3a59ac2c6a76f7c50105ac9728659))
- Apply the canvas fit at render time rather than in updateTransform ([7690844](https://github.com/GMOD/bandage-core/commit/76908447243f942c788550c1f5619ecd56865089))
- Share one weakMemo for the five caches keyed on node positions ([6ebbc9b](https://github.com/GMOD/bandage-core/commit/6ebbc9bd512812a3f1d02a2d2fe55d2c2c3bdfe6))
- Measure a node's on-screen length with one polylinePx ([57ab26e](https://github.com/GMOD/bandage-core/commit/57ab26ebec741140fe833f2ed7ccc52a8d14834d))
- Keep the reference ramp's colour in referenceRampCss ([ae32712](https://github.com/GMOD/bandage-core/commit/ae32712f1b60fafac630f07e23786f5d879e26ee))
- Place layoutLabels' size labels through graphLabels ([d487234](https://github.com/GMOD/bandage-core/commit/d4872349b2016ffded675c07279f0e1462074233))
- Drop EdgeSpatialIndex's cellSize parameter, which no caller set ([539712b](https://github.com/GMOD/bandage-core/commit/539712b6aad20e14a59d5cbd231d389ea7e1af75))
- Size rowLabelBox with labelWidth ([dab9b21](https://github.com/GMOD/bandage-core/commit/dab9b2146908e1be21db1188897e361ba953b08c))
- Compute buildGeometry's worldPerScreenPx once ([be6d0c6](https://github.com/GMOD/bandage-core/commit/be6d0c60637f70e736660e75f34f02ec96f146c1))
- Pass distanceToCubicBezier the curve rather than ten numbers ([eadce13](https://github.com/GMOD/bandage-core/commit/eadce132d7ccfe4e85fad9e8e79bc99d2a985e6d))
- Orient a merged allele run by the side its link leaves from ([0d80d86](https://github.com/GMOD/bandage-core/commit/0d80d86f44fec35958e057d00b59c94b9938e4de))
- Mirror a mismatch on a mixed-strand read's reverse visit ([dd1af56](https://github.com/GMOD/bandage-core/commit/dd1af56a35b03d359873933cf7a259a33335ee01))
- Drop soft clips where reads.ts knows the alignment's ends ([bdea32a](https://github.com/GMOD/bandage-core/commit/bdea32ab6c8d498313cb04d11cee6e386d92cfa7))
- Mark the variants of every walk a bundled tube stands for ([75f1d42](https://github.com/GMOD/bandage-core/commit/75f1d42fedf76063ff30ee3eec371d1bad10fedf))
- Share boxX and lastAtMost within tubeMap ([e8bda02](https://github.com/GMOD/bandage-core/commit/e8bda022c16e5826667bdd0d6a46b9bb8670e7fc))
- Share route choice and the bubble record between the two bubble finders ([0b98b8a](https://github.com/GMOD/bandage-core/commit/0b98b8affef604c3b436a69653b5afa09afaadbb))
- Group a graph's paths by walk once in bundleRoutes ([86e5482](https://github.com/GMOD/bandage-core/commit/86e5482c685dfa867bc57b104060636ae8d86a9a))
- Inline deletionArcCurves at its one caller ([610dcf9](https://github.com/GMOD/bandage-core/commit/610dcf9ed3e41a81f152229adfc32325f51cb04e))
- Drop exports nothing outside their own file uses ([d83e075](https://github.com/GMOD/bandage-core/commit/d83e075e5e6806da2859067a07d6cf29e9e8afc7))
- Pool a bundled tube's variants per walk rather than per piece ([05fa30a](https://github.com/GMOD/bandage-core/commit/05fa30af3469ad2175912158127830e89291bc9f))
- Cut a gbz against the reference sample the caller names ([69fb9e3](https://github.com/GMOD/bandage-core/commit/69fb9e3e518b97c0e450ebb7e7b7b4ae999a8682))
- Measure a twice-declared segment along paths by its first S line ([0cd7aef](https://github.com/GMOD/bandage-core/commit/0cd7aef3fb4915032c53a2ac336da6a54371040c))
- Split each P body once in convertGFAToGraph; type a walk step's strand ([7751034](https://github.com/GMOD/bandage-core/commit/775103413329a210244b92f9ffc978957394f196))
- Name a two-part tables walk as its P line does ([8413a8e](https://github.com/GMOD/bandage-core/commit/8413a8e9cb152763b803bd71d30a2735c0733212))
- Keep a figure spec's gbz index when its db is hprc ([6ecc5bd](https://github.com/GMOD/bandage-core/commit/6ecc5bdc1746dd1d6a2b74284e37d3012889e315))
- Count a `*` segment with no LN as 0 bp when joining gbz cuts ([c8364e2](https://github.com/GMOD/bandage-core/commit/c8364e203ab163244d823a5284f045c03681d89f))
- Build a lift's node and edge maps once ([12516d3](https://github.com/GMOD/bandage-core/commit/12516d374dc08224eec973178e2ed2e3ecccb017))
- Place facet panels and write walk key notes in figureScene ([3748828](https://github.com/GMOD/bandage-core/commit/3748828a714023c69c5fa64aa9261480fce3c820))
- Grow gfaTables' step columns with pathVisits' Column ([027f91d](https://github.com/GMOD/bandage-core/commit/027f91da9a82d865c5c56972fe0a7613d6510483))
- Split PanSN names in pansn.ts alone ([9545c09](https://github.com/GMOD/bandage-core/commit/9545c09088758fca1efee8403ccd779dd2c6d7ca))
- Share pushTo and groupBy for the hand-rolled Map-of-arrays groupings ([21bf2fb](https://github.com/GMOD/bandage-core/commit/21bf2fbdd0a50f90ef59468ce73b7a9c57083a94))
- Share one partitionPoint for the hand-rolled binary searches ([2e3af5e](https://github.com/GMOD/bandage-core/commit/2e3af5e0234855a2928ff58699236a0732c3b920))
- Push one value at a time in pushTo ([01374eb](https://github.com/GMOD/bandage-core/commit/01374ebeccbe56d402610bd7bf240c44d91ceba9))

## [10.2.7](https://github.com/GMOD/bandage-core/compare/v10.2.6...v10.2.7) (2026-10-14)

### Other Changes

- Keep a two-part walk name in graphFromTables and write it as a P line ([2fe678b](https://github.com/GMOD/bandage-core/commit/2fe678b750213cf11f9d0df9261a9fe10aa9f1df))

## [10.2.6](https://github.com/GMOD/bandage-core/compare/v10.2.5...v10.2.6) (2026-10-14)

### Other Changes

- Find a graph's reference walk in walkRows from its tags, and in every piece ([727d544](https://github.com/GMOD/bandage-core/commit/727d54438e3f388751325edf2b793c45f9a77a4e))

## [10.2.5](https://github.com/GMOD/bandage-core/compare/v10.2.4...v10.2.5) (2026-10-14)

### Other Changes

- Force mode description names both engines ([6f01301](https://github.com/GMOD/bandage-core/commit/6f01301f8748fe18685094fa57979e628971d5ba))
- Walk rows and ordered descriptions match what the code checks ([bbfbe98](https://github.com/GMOD/bandage-core/commit/bbfbe98296a3230f59e2438b8046eed68c181ec1))

## [10.2.4](https://github.com/GMOD/bandage-core/compare/v10.2.3...v10.2.4) (2026-10-12)

### Other Changes

- Link graph-fmmm-layout; drop the .gitattributes entry for the moved artifact ([2371ddb](https://github.com/GMOD/bandage-core/commit/2371ddb2b2e0be4cd0a6017f4711c7a557927a38))
- Drop route chips from bubble halos ([ecf3df4](https://github.com/GMOD/bandage-core/commit/ecf3df4d947fc1b21a73249a65474fbb2c252459))

## [10.2.3](https://github.com/GMOD/bandage-core/compare/v10.2.2...v10.2.3) (2026-10-12)

### Other Changes

- Keep a replacing force layout when the run it evicted fails late ([284c64d](https://github.com/GMOD/bandage-core/commit/284c64dbce66f57469780f53e6268bd9be66a2ad))
- Fit the transform to a backing store capped at MAX_CANVAS_DIM_PX ([c40ad2e](https://github.com/GMOD/bandage-core/commit/c40ad2e72fcbc530988d08e0f015b5f63b45fb11))
- Label no deletion arc whose apex is off screen ([154cd8d](https://github.com/GMOD/bandage-core/commit/154cd8d5504820f18c949a32ef39cacc99b41683))
- One formatBp for bubble chips and graph labels ([36c55f5](https://github.com/GMOD/bandage-core/commit/36c55f5ac4fe5ddcd683d492a961cb32cf0d0f5f))
- Measure a cut reference over its gaps, as a walk is ([74b707b](https://github.com/GMOD/bandage-core/commit/74b707b55f4d59fa5f0ec7ea4cd0ae25588ecb07))
- Fan path ribbons in screen px rather than world units ([2c22c11](https://github.com/GMOD/bandage-core/commit/2c22c119369a31b84c7001aea6db791e900265e0))
- Dash a lifted walk's deletions and give its links their heads ([27d53c4](https://github.com/GMOD/bandage-core/commit/27d53c4e18b8ce31b314d25070b548a6c953a04c))
- Drop code nothing reads ([785a528](https://github.com/GMOD/bandage-core/commit/785a528a7f0d1173e4afc0b8b88bfd42f16e8096))
- Remove dead code from the native layout engine ([568be90](https://github.com/GMOD/bandage-core/commit/568be90a8eb2e1be1d8738edd2fe75eefd8e042f))
- Smoke-test the engine with one node per segment ([d26d3cb](https://github.com/GMOD/bandage-core/commit/d26d3cb199b48e9a43d2ade0145a4e758277bbb1))
- Find a strip point past the first fragment of an odgi reference ([e719249](https://github.com/GMOD/bandage-core/commit/e719249fed5e42d8fd8d362fd43f087ee450df2d))
- Pin a gene on a 0 bp node at its start rather than NaN ([ef32785](https://github.com/GMOD/bandage-core/commit/ef3278560d0a2101b81381f5627a4572d2178514))
- Read a GFA record's type from its first field, and a segment once ([49390a6](https://github.com/GMOD/bandage-core/commit/49390a670ceb5eb62457d9ed2dcbd9388c83c2e7))
- Refuse a region that ends at or before its start ([48b3f2d](https://github.com/GMOD/bandage-core/commit/48b3f2d3c07f7c3124a3b2ffe6da539f91a1eb91))
- Drop computeEdgeCurves' offset, which every caller passed as 0 ([095f837](https://github.com/GMOD/bandage-core/commit/095f8372c4b275137bfd54a44aa0367ca1266d49))
- One derivation of an edge's drawn curve for the cache and the arcs ([e8cf60d](https://github.com/GMOD/bandage-core/commit/e8cf60db37e4827c8d7b6a24218f8f3c30f5d625))
- Share the route relaxation between the two bubble finders ([f37d9ea](https://github.com/GMOD/bandage-core/commit/f37d9ea53422b6c2c7338521326c3b423452cca2))
- Have forceLayout take its deletions from deletionDrawing ([0d3a51b](https://github.com/GMOD/bandage-core/commit/0d3a51be562d60b6a2a9199c44833f89ffab25af))
- Build walk row labels and readout room in one place each ([f46443d](https://github.com/GMOD/bandage-core/commit/f46443dfb964c451d2b9601489fe57ef6dc611b9))
- Lay out and report nodes in input order; sort numeric names first ([dfdfbbe](https://github.com/GMOD/bandage-core/commit/dfdfbbe496c35bfdeefb4c794d0c91fd80a6c954))
- Read an unindexed genes file in the spec's format ([63d9113](https://github.com/GMOD/bandage-core/commit/63d911324bdd5ddcb3de39e20a1e2fe1350bd55d))
- List --reference in bandage-fold's usage ([cf9cb89](https://github.com/GMOD/bandage-core/commit/cf9cb8911617a44eae356a9a074e4a88b6e44420))
- Share figure scene setup between figureSvg and figureData ([b2c6629](https://github.com/GMOD/bandage-core/commit/b2c6629958b87aa3aa60234cf61290b62666ca3e))
- Escape figure markup with el's escapeAttr ([7eed548](https://github.com/GMOD/bandage-core/commit/7eed548ca178b6d7d56c5e5cc3f057ed1d2fd53e))
- Share the CLIs' gzip-sniffing text decoder ([5a82ea8](https://github.com/GMOD/bandage-core/commit/5a82ea87e90a4f2a2d65964fb742fe15eac81569))
- Share spec loading and layout between bandage-figure and gfaFigureData ([1b45918](https://github.com/GMOD/bandage-core/commit/1b459182c2b705c103fba2dbb6aed62ba73e7907))
- Hit-test tube map shapes on flattenPath outlines built once per picture ([d0f8032](https://github.com/GMOD/bandage-core/commit/d0f80326fd59f8c44cb84eead4e51fa63273e078))
- Take the FMMM engine from @jbrowse/graph-fmmm-layout ([3623e42](https://github.com/GMOD/bandage-core/commit/3623e42cdd5bc9d3c0bbbb993956b45cf64fd683))
- Depend on published @jbrowse/graph-fmmm-layout 1.0.2 ([84ead73](https://github.com/GMOD/bandage-core/commit/84ead73c68bf8d3bcd4e744503d5926ceb029875))
- Drop the wasm smoke job; graph-fmmm-layout runs it ([769ac62](https://github.com/GMOD/bandage-core/commit/769ac628058a0f2ec516059b147342692093481f))
- Restore StripBlock.faded and Canvas2DRenderer.setErrorHandler ([1ddc749](https://github.com/GMOD/bandage-core/commit/1ddc7494fdb57642c7a9516169c4cb0dc5c0e534))

## [10.2.2](https://github.com/GMOD/bandage-core/compare/v10.2.1...v10.2.2) (2026-10-12)

### Other Changes

- Walk rows key: 'gene', like the graph's 'exon' ([ee3ccda](https://github.com/GMOD/bandage-core/commit/ee3ccda807f8d587bc011c785fdc8812f3e33222))
- Require @jbrowse/tubemap-core 1.1.0 ([6c13827](https://github.com/GMOD/bandage-core/commit/6c13827a7d0a842613f3870b9bbf27bf6ffa4929))

## [10.2.1](https://github.com/GMOD/bandage-core/compare/v10.2.0...v10.2.1) (2026-10-11)

### Other Changes

- Test the seed on a graph with no reference ([fd03564](https://github.com/GMOD/bandage-core/commit/fd0356459779109a770e79671442e441d2c96abd))
- CI pins the gfa-to-tabix 0.12.0 release ([7c50a7e](https://github.com/GMOD/bandage-core/commit/7c50a7e053bbe94cde9dbccacf4d8108a407bd13))
- 1.0.0 releases ([ab0d041](https://github.com/GMOD/bandage-core/commit/ab0d041cd89647291dabc3056282eb9b8cf026bc))

## [10.2.0](https://github.com/GMOD/bandage-core/compare/v10.1.0...v10.2.0) (2026-10-11)

### Other Changes

- Describe the stress engine as placement first; single-level FMMM is tested ([1627d90](https://github.com/GMOD/bandage-core/commit/1627d90ce8287f84322ad108972a1e7029898d77))
- FoldVariants sizes a link by the reference positions it touches ([29f6893](https://github.com/GMOD/bandage-core/commit/29f6893f61a86e94b144b0fa6344312f262b390f))
- FoldVariants reads continuations one way, sizes alleles by the sides they land on, and flips reversed segments ([895450a](https://github.com/GMOD/bandage-core/commit/895450aac4e3bcc89a3ab6f51d96ab78cf166b3d))
- Fold tests: random inversions, back links, self-links and far-side alleles, fold-of-fold, path GFA goldens ([17add97](https://github.com/GMOD/bandage-core/commit/17add970fa8a71823f34804fac3ace0eefb5a1a0))
- Fold docs say fold-of-fold matches closely; publish runs the fold and parity tests ([a7d06ee](https://github.com/GMOD/bandage-core/commit/a7d06ee08d9a15d99beca8d77521dd86665e3944))
- Drop a debugging log from the fold-of-fold test ([d5ccc0c](https://github.com/GMOD/bandage-core/commit/d5ccc0c82c2d0a39d49b73ec48b4d108249714e6))
- CI builds gfa-to-tabix from the commit with the matching fold until it is released ([39464c7](https://github.com/GMOD/bandage-core/commit/39464c7a9288b886da1e8ab195f394ddbfc5ddde))
- Format the gfa-to-tabix action ([b38e430](https://github.com/GMOD/bandage-core/commit/b38e430bc82372f1dbf4378697af75344ecd2514))

## [10.1.0](https://github.com/GMOD/bandage-core/compare/v10.0.1...v10.1.0) (2026-10-11)

### Documentation

- The coarse tier, from jbrowse-components' build_fold_tier.sh ([8674d41](https://github.com/GMOD/bandage-core/commit/8674d4122301748ac96fb924a4d2b1ab96d1d197))
- Format the coarse tier page ([c0aa3da](https://github.com/GMOD/bandage-core/commit/c0aa3da2ec13a69b1432fcbbeb9cb29beeb2a4a6))
- Coarse tier via gfa-to-tabix fold ([76ab5e6](https://github.com/GMOD/bandage-core/commit/76ab5e6dd66b08e7b29380c82346fad4491148ca))

### Other Changes

- Walk row readouts state a sub-kilobase change in bp ([43a5d80](https://github.com/GMOD/bandage-core/commit/43a5d804267b0de881807a8b95525bdb59415adb))
- Read vg's fragment[subrange] path names as positions ([5a97d73](https://github.com/GMOD/bandage-core/commit/5a97d734d37a36ed14e82906cd6e45b8f631c351))
- Hold foldVariants to a pinned gfa-to-tabix fold in CI ([baec56a](https://github.com/GMOD/bandage-core/commit/baec56abee22c6e22602b80f8d6b5dad2b79a635))
- FoldVariants breaks ties on the segment name, not its drawn id ([9bf0eae](https://github.com/GMOD/bandage-core/commit/9bf0eae5ce92f84796a130da7420a9216634ec8f))

## [10.0.1](https://github.com/GMOD/bandage-core/compare/v10.0.0...v10.0.1) (2026-10-10)

### Other Changes

- The stress engine comes from @jbrowse/graph-stress-layout ([0157cd9](https://github.com/GMOD/bandage-core/commit/0157cd9ce81a584409a6167a0969bcee66a561be))
- README's see-also lists the graph repos and pangenome tutorials ([0a7e4b3](https://github.com/GMOD/bandage-core/commit/0a7e4b35cc277a13157d17791c3763fd3c60c5a7))
- See also links only where the other repo links back ([edeea45](https://github.com/GMOD/bandage-core/commit/edeea45f73d3d0fb7dbf81e8e0f0629413260c16))
- WalkRows reads nodes by index, not by id ([fccc151](https://github.com/GMOD/bandage-core/commit/fccc151924a85558e4c79da9a64c19d02cba3f7d))

## [10.0.0](https://github.com/GMOD/bandage-core/compare/v9.10.0...v10.0.0) (2026-10-10)

### Other Changes

- Path visits as columns, not an object per step ([d46fa14](https://github.com/GMOD/bandage-core/commit/d46fa147d7a08949f4ae217a5f744d20d74b71be))
- A gbz-base cut as tables, with no GFA written or read ([8c5b271](https://github.com/GMOD/bandage-core/commit/8c5b271fd54d12a08028f33f320b6d3a4c34b1be))
- CompactTables indexes a cut's dense node ids by table, not a map ([64e43fc](https://github.com/GMOD/bandage-core/commit/64e43fcfc8bf353b64652ca7e33bcf6d333deaf6))
- GbzWindow imports the graph tables extensionless, as build.mjs resolves ([2b91fd9](https://github.com/GMOD/bandage-core/commit/2b91fd9d56662734daff84940fb8c2bd900a082c))

## [9.10.0](https://github.com/GMOD/bandage-core/compare/v9.9.2...v9.10.0) (2026-10-10)

### Other Changes

- A force-laid node bends as a curve through the points its engine placed ([11d9ba6](https://github.com/GMOD/bandage-core/commit/11d9ba64e642fc38ca96c27765a13cefbe3bb174))
- A figure as tables, for another graphics system to draw ([d42495d](https://github.com/GMOD/bandage-core/commit/d42495d2ce44e7835ac85100a0d9d45f9fedc7a5))

## [9.9.2](https://github.com/GMOD/bandage-core/compare/v9.9.1...v9.9.2) (2026-10-10)

### Other Changes

- A lane change names its tube on hover, and steep curves keep their width on the reference axis ([eddbc06](https://github.com/GMOD/bandage-core/commit/eddbc06b0cd6f388d3f56cf1ba9c35688a164aa8))

## [9.9.1](https://github.com/GMOD/bandage-core/compare/v9.9.0...v9.9.1) (2026-10-10)

### Other Changes

- Take @jbrowse/tubemap-core 0.2.3, for steep curves that keep their width ([6e5f8e7](https://github.com/GMOD/bandage-core/commit/6e5f8e7eab04b8077c27af853dde198d53706e06))

## [9.9.0](https://github.com/GMOD/bandage-core/compare/v9.8.1...v9.9.0) (2026-10-10)

### Other Changes

- Anchoring sorts the graph's samples once, not each node's ([cd860dd](https://github.com/GMOD/bandage-core/commit/cd860dd674951b42d793e27b17ef5e73886085ed))
- GFA text of S, L and W lines loads through the graph tables ([6954a70](https://github.com/GMOD/bandage-core/commit/6954a70acb270b50ea5c11b3b3d8966b3d13a513))

## [9.8.1](https://github.com/GMOD/bandage-core/compare/v9.8.0...v9.8.1) (2026-10-10)

### Other Changes

- Reference axis: a run of thin columns slides apart, so its lane changes keep their width ([9bfc4d3](https://github.com/GMOD/bandage-core/commit/9bfc4d3ff4790a9a1cfc55f97acdafade978812e))
- The reference fills over every tube that crosses it ([15bf3ec](https://github.com/GMOD/bandage-core/commit/15bf3ec6326f887a8a0fcc6c45447449b9a7089d))

## [9.8.0](https://github.com/GMOD/bandage-core/compare/v9.7.0...v9.8.0) (2026-10-10)

### Other Changes

- A highlight with no walks is a focus: its nodes and links keep their own colours ([0e5258e](https://github.com/GMOD/bandage-core/commit/0e5258e9daf9a83534ece95fb120807258eeb32f))

## [9.7.0](https://github.com/GMOD/bandage-core/compare/v9.6.0...v9.7.0) (2026-10-10)

### Other Changes

- Walks taking one route draw as one tube, as wide as their count ([3e9714f](https://github.com/GMOD/bandage-core/commit/3e9714fd1aa598800ecdacf6524ef6bb9f62bee8))
- BundleRoutes splits a route by a group of its walks, strands side by side ([cb0fcfd](https://github.com/GMOD/bandage-core/commit/cb0fcfd3d79695a2b2a27aafebb2b5e88241d0b0))
- BundleRoutes with merge false orders the walks route by route, a tube each ([656b8a6](https://github.com/GMOD/bandage-core/commit/656b8a6e0cc468fb75deb22ae373d30c772bfc5c))
- Take @jbrowse/tubemap-core 0.2.2, for freqWidth ([12b7f9c](https://github.com/GMOD/bandage-core/commit/12b7f9c98d909798809a61f3eeb0668170b3a4f7))

## [9.6.0](https://github.com/GMOD/bandage-core/compare/v9.5.0...v9.6.0) (2026-10-10)

### Other Changes

- Bubbles read each walk once, and a drag reuses each route's chip stretch ([9244664](https://github.com/GMOD/bandage-core/commit/9244664ab8e088a3751e9186ffa3ce35b1950e64))

## [9.5.0](https://github.com/GMOD/bandage-core/compare/v9.4.0...v9.5.0) (2026-10-10)

### Other Changes

- Stress walks on a referenced component stop at 20 links, and the engine drops its experimental label ([dd0b740](https://github.com/GMOD/bandage-core/commit/dd0b7404c4cf4e0463d58f0d2c539ac97bc5dbf3))
- Layout lab measures how far each engine's drawing moves between zoom steps ([06aa179](https://github.com/GMOD/bandage-core/commit/06aa179ef2fd8e569f9c798df58e4105623ee5af))

## [9.4.0](https://github.com/GMOD/bandage-core/compare/v9.3.0...v9.4.0) (2026-10-10)

### Other Changes

- Bubble names stack and shorten, and the bubble the drawing is keeps its name ([f62f8c7](https://github.com/GMOD/bandage-core/commit/f62f8c7fd4f5b944740e72fc0068a6bf49f078c2))

## [9.3.0](https://github.com/GMOD/bandage-core/compare/v9.2.0...v9.3.0) (2026-10-10)

### Other Changes

- Small variants stand as ticks, and every outermost superbubble is kept ([3baa06e](https://github.com/GMOD/bandage-core/commit/3baa06e7c08b75850095ebcbeabc46449ca26138))
- A partial bubble stays a halo, its lengths only a floor ([3014e63](https://github.com/GMOD/bandage-core/commit/3014e63203f51d4097bdb91bfcec4e56db39bf2a))

## [9.2.0](https://github.com/GMOD/bandage-core/compare/v9.1.0...v9.2.0) (2026-10-10)

### Other Changes

- Fold variants under a size into the reference, as a zoom's level of detail ([7321ed1](https://github.com/GMOD/bandage-core/commit/7321ed1e4b05d77c8d5d8b1812b9b2bd7e90206a))

## [9.1.0](https://github.com/GMOD/bandage-core/compare/v9.0.0...v9.1.0) (2026-10-10)

### Other Changes

- A bubble that is the whole drawing opens into the superbubbles inside it ([405af96](https://github.com/GMOD/bandage-core/commit/405af9607a61bba4284073fbca084219002f41bd))
- Say what the superbubble cap drops ([8d27716](https://github.com/GMOD/bandage-core/commit/8d27716f37fb33bd1a827fa33ef8c999b0ec502b))
- Highlights paint alone, for a hover layer over the drawing ([38d8c88](https://github.com/GMOD/bandage-core/commit/38d8c88a9167b9a1cafc1320c003c63169a01bdb))

## [9.0.0](https://github.com/GMOD/bandage-core/compare/v8.2.0...v9.0.0) (2026-10-10)

### Other Changes

- A read's mismatches sit on the pass that carries them when it loops ([e3d79fd](https://github.com/GMOD/bandage-core/commit/e3d79fdb857a9fea19c3fcb4cdbdebfbd914568b))
- One pathSteps reads each step's strand, shared across a walk's pieces ([fe5a794](https://github.com/GMOD/bandage-core/commit/fe5a79404f7c267e435e8b9df501bbed691bd14d))
- Place a read's cs edits in one pass, and keep a deletion's in-cut part ([c3d21c6](https://github.com/GMOD/bandage-core/commit/c3d21c6930b9ce3700ef24a02af0a53f2c4f8d1c))
- One referenceBoxes serves the ruler, the connectors and the deviation ticks ([42f1489](https://github.com/GMOD/bandage-core/commit/42f148934e3c06d20bee65216a3433375456200c))
- A tube map hands back the graph its boxes address ([a11fc7c](https://github.com/GMOD/bandage-core/commit/a11fc7c39a4e6dddc0547973f621a0146aaba722))
- Hit tests for a tube map's tubes and mismatch marks ([baf19f5](https://github.com/GMOD/bandage-core/commit/baf19f56ebe05ae755f48101a84d973e327f2de1))

## [8.2.0](https://github.com/GMOD/bandage-core/compare/v8.1.0...v8.2.0) (2026-10-09)

### Other Changes

- A walk reaching one flank is measured from it, and its readout says why it stops ([5fb753b](https://github.com/GMOD/bandage-core/commit/5fb753b6587a73a0bca8f572b3137b6a0673e76b))

## [8.1.0](https://github.com/GMOD/bandage-core/compare/v8.0.2...v8.1.0) (2026-10-09)

### Other Changes

- Build a graph from typed arrays as from its GFA text ([e9b979c](https://github.com/GMOD/bandage-core/commit/e9b979cfdfd9081baee4dfb5a8ed5bfd86f81d14))
- GraphFromTables sizes each segment's visits by its traversals ([cd65c39](https://github.com/GMOD/bandage-core/commit/cd65c3972caa34fbab789c5a868b62b7910971fd))

## [8.0.2](https://github.com/GMOD/bandage-core/compare/v8.0.1...v8.0.2) (2026-10-08)

### Other Changes

- Converting a GFA with walks builds no string per step ([0ffbfda](https://github.com/GMOD/bandage-core/commit/0ffbfda958daaf87bb46da3bdca46f6cbc41632d))

## [8.0.1](https://github.com/GMOD/bandage-core/compare/v8.0.0...v8.0.1) (2026-10-05)

### Other Changes

- LICENSE section ([3beee20](https://github.com/GMOD/bandage-core/commit/3beee203a42278143545f3cc139575a545ae4e0a))
- Highlights lighten toward white instead of scaling channels ([dae8d1f](https://github.com/GMOD/bandage-core/commit/dae8d1fb1fb0cc9b566091fdcb57bd413bc6ee37))

## [8.0.0](https://github.com/GMOD/bandage-core/compare/v7.5.1...v8.0.0) (2026-10-05)

### Other Changes

- Point the tube map lab at ~/src/sequenceTubeMapModern ([7213212](https://github.com/GMOD/bandage-core/commit/721321292cebc97d791cfd079a33f4c4a78d93b2))
- Depend on @jbrowse/tubemap-core 0.2.1 and color tube map shapes at draw time ([18741fb](https://github.com/GMOD/bandage-core/commit/18741fbdebadbc5aeb754583102099c196f93733))
- Test that tube map shapes take their track's colour by id ([8ca5280](https://github.com/GMOD/bandage-core/commit/8ca52808051262da136bf00d4e3070ced3231c45))

## [7.5.1](https://github.com/GMOD/bandage-core/compare/v7.5.0...v7.5.1) (2026-10-05)

### Other Changes

- One list of the fields a facet splits on, led by None ([448d4a7](https://github.com/GMOD/bandage-core/commit/448d4a742a21f52a04aefc9fa6200f62ed2c3c9e))

## [7.5.0](https://github.com/GMOD/bandage-core/compare/v7.4.0...v7.5.0) (2026-10-05)

### Other Changes

- One rule for when the walk-row strip shows, and one for the cut it needs ([c684278](https://github.com/GMOD/bandage-core/commit/c684278fad583deeb7959a19924bece0da16dddd))

## [7.4.0](https://github.com/GMOD/bandage-core/compare/v7.3.0...v7.4.0) (2026-10-05)

### Other Changes

- The facts both apps read off a layout, read in one place ([fa93941](https://github.com/GMOD/bandage-core/commit/fa939419435142397f0ead6bd42f14e881ec6342))

## [7.3.0](https://github.com/GMOD/bandage-core/compare/v7.2.1...v7.3.0) (2026-10-05)

### Other Changes

- One reading of the settings a figure is drawn from ([382133e](https://github.com/GMOD/bandage-core/commit/382133eafd47122c3a5585bdd901e404334f5968))
- The ordinal labelling keeps the tests it had in BandageJS ([adaab97](https://github.com/GMOD/bandage-core/commit/adaab970452263b44fef161af81016230f9b8844))

## [7.2.1](https://github.com/GMOD/bandage-core/compare/v7.2.0...v7.2.1) (2026-10-04)

### Other Changes

- A walk row tall enough for its label carries its readout too ([9a11da9](https://github.com/GMOD/bandage-core/commit/9a11da91af067fe8bba1526399cf3d7e226010ef))

## [7.2.0](https://github.com/GMOD/bandage-core/compare/v7.1.0...v7.2.0) (2026-10-04)

### Other Changes

- The stress engine measures truncated walks, orders the reference along x, and keeps chain lengths ([6395997](https://github.com/GMOD/bandage-core/commit/6395997357677c605f53e4738b6860d0e63bb413))
- The stress engine starts an anchored graph from a structural placement and enters its schedule half way ([fec71a8](https://github.com/GMOD/bandage-core/commit/fec71a85544fba0edb6fde459c1967b7578987e3))

## [7.1.0](https://github.com/GMOD/bandage-core/compare/v7.0.0...v7.1.0) (2026-10-04)

### Other Changes

- Walk rows pack to fit their room, down past a pixel ([3095599](https://github.com/GMOD/bandage-core/commit/309559953f18d448489eac980e462afb43c81582))

## [7.0.0](https://github.com/GMOD/bandage-core/compare/v6.2.0...v7.0.0) (2026-10-04)

### Other Changes

- One rule for which deletion edges a drawing hides ([366c58b](https://github.com/GMOD/bandage-core/commit/366c58ba161ebab4385929b7187936f892463bcc))

## [6.2.0](https://github.com/GMOD/bandage-core/compare/v6.1.1...v6.2.0) (2026-10-04)

### Other Changes

- A stress layout by walk-guided SGD, in JS, as a second force engine ([029d723](https://github.com/GMOD/bandage-core/commit/029d72313d619ff7f169fd5437133bd5d7d6a9bb))

## [6.1.1](https://github.com/GMOD/bandage-core/compare/v6.1.0...v6.1.1) (2026-10-04)

### Other Changes

- A deletion whose ends nothing else joins keeps its link ([af321e1](https://github.com/GMOD/bandage-core/commit/af321e15c3f370f6c645fefeea1f7ecbffd12472))

## [6.1.0](https://github.com/GMOD/bandage-core/compare/v6.0.4...v6.1.0) (2026-10-04)

### Other Changes

- A force layout without deletion edges closes their bubbles ([a70fc23](https://github.com/GMOD/bandage-core/commit/a70fc2319c8ad7b5fcc24963d0b9c61ecac38685))

## [6.0.4](https://github.com/GMOD/bandage-core/compare/v6.0.3...v6.0.4) (2026-10-04)

### Other Changes

- Import nothing from @jbrowse/core or @jbrowse/render-core ([86a2934](https://github.com/GMOD/bandage-core/commit/86a2934c2a2645d7cf720420ea6649038d0de47d))

## [6.0.3](https://github.com/GMOD/bandage-core/compare/v6.0.2...v6.0.3) (2026-10-04)

### Other Changes

- A dragged node keeps the link ends it was laid with ([5368ec4](https://github.com/GMOD/bandage-core/commit/5368ec4f9498565154ddaaf739c2cf2e60c514c8))

## [6.0.2](https://github.com/GMOD/bandage-core/compare/v6.0.1...v6.0.2) (2026-10-04)

### Other Changes

- Stand alone as GMOD/bandage-core ([fc279b0](https://github.com/GMOD/bandage-core/commit/fc279b02abde146fb2754fa780354c1f628e7c5d))
- Publish every module as a subpath export ([77fe1fe](https://github.com/GMOD/bandage-core/commit/77fe1fe34eade4953b77456e7bce15f0180f7bd4))

# Changelog

Releases before 6.0.2 lived in [jbrowse-plugin-graphgenomeviewer](https://github.com/GMOD/jbrowse-plugin-graphgenomeviewer/blob/main/CHANGELOG.md).

