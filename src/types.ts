import type { GafRecord } from './gaf/parseGaf'
import type { GraphGap } from './gfa/departures'
import type { DepartureTable } from './gfa/graphTables'
import type { PathEnds } from './gfa/walkRuns'
import type { FoldStep } from './grammar/spec'
import type { TubeMapDrawing } from './layout/tubeMapLayout'
import type { PathVisits } from './pathVisits'
import type { SiteEncoding } from './siteEncoding'
import type { ThreadEvent } from './threadFold'
import type { WalkEventMark } from './walkEvents'

// Where an rGFA segment sits on the reference: SN the stable sequence name, SO
// the offset on it, SR the stable rank, 0 for the reference backbone and higher
// for sequence that diverges from it. Plain GFA (pggb, odgi, Minigraph-Cactus)
// states none, so its coordinates come from its P/W lines.
export interface StableCoordinate {
  refName: string
  start: number
  rank: number
  strand?: '+' | '-'
  startUnstated?: true
}

// A site a fold hid before the drawing, where it lies on the reference:
// `start` to `end` on `refName`, one place where the two are equal, and
// `common` where most haplotypes carry it
export interface HiddenSite {
  refName: string
  start: number
  end: number
  common?: boolean
}

export interface GraphNode {
  id: string
  name: string
  length: number
  depth: number
  // passes per haplotype, from an AF tag or a figure spec's `frequencies`; a
  // graph with walks derives it from depth where this is absent
  frequency?: number
  // where this segment sits on a stable sequence: stated per-segment by rGFA's
  // SN/SO/SR, derived from the P/W lines otherwise (pathAnchoring.ts)
  stable?: StableCoordinate
  // every assembly whose P/W record visits this segment, sorted. This is
  // carriage, and only a path GFA can state it: rGFA's SR is build order, so
  // there the most a segment says is which assembly first contributed it.
  samples?: string[]
  // where a backbone segment cutAtRegion cut back lies in full, so a link
  // from its cut end is measured from where the segment really ends
  unclipped?: { start: number; length: number }
  // set on one it kept only as the stub a link past the drawing's edge leads
  // to, which says nothing of what lies there
  pastEdge?: true
  // a segment of a component too large for the index to file under the
  // reference (gfa-to-tabix --max-component), which an indexed cut reaches
  // only through the links into it: graph-walks tags it `mv:i:1`
  moved?: true
  placeholder?: true
  // set on a node foldThreads drew of the reference, and on an inverted copy of one,
  // where the walks don't say which small changes they have: which haplotypes skip
  // the whole of it can't be known, so it has no `walkedBy`, and its depth is how
  // many haplotypes are drawn through it
  countsDrawn?: true
  // the visits shown walks make to this segment through their departures'
  // own steps that no fragment of theirs holds there, which `depth` counts
  // beside the fragments' steps (gfa/departures.ts ownStepRuns)
  departureVisits?: PathVisit[]
  // set on a node a fold or a merge step made of several: the names of the
  // nodes it holds
  members?: string[]
  // set on a node foldThreads drew for alleles of near lengths at one site,
  // or a tube-map fold box whose carriers' copies differ in length: the least
  // and most of them, which its label gives in place of its length
  lengthSpan?: { least: number; most: number }
  // set on a node foldThreads drew: the haplotypes, as sample#haplotype, whose
  // threads step it and that walk 1 bp of it or more, which its depth counts
  walkedBy?: readonly string[]
  // set on such a node of the reference: the haplotypes whose threads are drawn
  // through it and that skip it, as the skip runs into a run of N in the reference and
  // nothing says how long it is
  drawnAcrossBy?: readonly string[]
  // set on such a node: those of them, as sample#hap, that read most of what
  // they read of it on the strand the reference does not, whichever way their
  // thread is drawn through it. An inversion too short for the fold to draw is
  // read so on a thread drawn straight
  walkedAgainstBy?: readonly string[]
  // set on a node foldThreads drew off the reference whose every carrier
  // leaves it at the same base and rejoins it at the same base: the
  // reference between, as start and end on its contig, empty where they
  // rejoin where they left
  replaces?: { start: number; end: number }
  // set on a node foldThreads drew, with its site not open, for alleles of
  // several lengths at one site: each length its carrying haplotypes have
  // there, in order, with how many have it and of those how many have no
  // longer one there, so the haplotypes at least `t` bp long are the sum of
  // `longest` over the lengths of `t` bp or more
  alleleLengths?: readonly SiteLength[]
  // set on such a node: the nodes the site draws open, each at its most
  // carried length, with the least and most of the lengths it holds, all
  // within the fold's threshold of it, shortest first
  siteGroups?: readonly SiteGroup[]
  // set on such a node: each length the haplotypes of each thread through it
  // have there, by the thread's path name, shortest first
  threadLengths?: Readonly<Record<string, readonly number[]>>
  // set on a node foldThreads drew off the reference that names its site:
  // where on the reference its carriers leave it and rejoin it, which a host
  // hands back in the fold step's `sites` to draw that site open
  site?: { leaves: number; rejoins: number }
  // set on a site's node where the fold was handed its walks' own runs: each
  // walk whose own sequence at the site lies wholly in the read, of a length
  // the node draws, where that sequence starts on its contig and how long it
  // is
  carriers?: readonly SiteCarrier[]
  continuesPastRead?: 'start' | 'end' | 'both'
  // set on an allele cutAtRegion cut from the reference past the drawing's
  // edge: where on it those links land
  landsPast?: readonly number[]
  // the node table's row for the node, by its segment name: each column's
  // value, read as a node field (nodeTable.ts)
  fields?: Readonly<Record<string, string>>
  // set on a node withWalkEvents drew on a coarse cut for events rows of a
  // walk file: the haplotypes' own sequence there, which the tier lacks
  walkEvent?: WalkEventMark
  // set on each piece of a reference node withWalkEvents cut where a mark
  // ends: the node's id and where it starts, so a layout lays the pieces end
  // to end as it laid the node
  cutFrom?: { id: string; start: number }
  // set on a node the unroll step drew for a visit out of the order the walks
  // keep: what it is a further copy of
  copyOf?: CopyOf
}

// The nodes a copy is of, by name, where on the reference they lie, if they do,
// and whether the copy is read the other way from them. A box of copies from
// several places states the longest stretch, `partly`. `moved` is set where no
// walk through it reads the sequence anywhere else, so it is no further copy
export interface CopyOf {
  names: readonly string[]
  refName?: string
  start?: number
  end?: number
  partly?: true
  reversed?: true
  moved?: true
}

export interface SiteCarrier {
  path: string
  start: number
  bp: number
  // set where the walk runs against the reference there, so its contig reads
  // the site from its far end
  reversed?: true
}

export interface SiteLength {
  length: number
  haplotypes: number
  longest: number
}

export interface SiteGroup {
  length: number
  minLength: number
  maxLength: number
}

// Two neighbouring blocks of the reference, `start` to `middle` and `middle` to
// `end`, that some walks read in swapped order. On a link over one of them, how
// many haplotypes that take it read them so, where the graph has walks to count,
// whether the link is `shared` with others, which lack the block it is over, and
// how many haplotypes swap the two by any of their links (`swapping`)
export interface SwappedBlocks {
  refName: string
  start: number
  middle: number
  end: number
  haplotypes?: number
  shared?: true
  swapping?: number
}

export interface GraphEdge {
  from: string
  to: string
  // How the link reads each segment, as the file states it: it leaves the END
  // of `from` read this way and arrives at the START of `to`. `from` and `to`
  // alone cannot say which side of a node a link is on, and that is the whole
  // difference between a deletion, a duplication and an inversion. Absent on a
  // graph built without them.
  fromStrand?: '+' | '-'
  toStrand?: '+' | '-'
  pathIds?: string[]
  // the steps crossing the link, a walk crossing it twice counted twice
  passes?: number
  // set on a link of a node with `countsDrawn`: `passes` is how many haplotypes are
  // drawn along it, some of which may skip the node
  countsDrawn?: true
  // a skip under the fold that foldVariants kept only because nothing else
  // joins its ends, so it is drawn as a link and not as a deletion
  foldBridge?: boolean
  // each haplotype, by sample#haplotype, whose own sequence the graph leaves
  // out where it crosses this link, and that sequence's bp, which a hover
  // states (notInGraphText). No fold in this package sets it: a thread fold
  // leaves two walk records apart across such a gap, since one link would
  // read as the two ends touching. A host may set it
  ownNotInGraph?: readonly { haplotype: string; bp: number }[]
  // set on a link a thread fold drew into or out of a stretch of the
  // reference it reports an inversion event over, straight from the reference
  // or through a piece off it at the breakpoint: which event, by its index
  // among the fold's events, whether the link leads into the stretch or out,
  // where the stretch lies and its bp, how many haplotypes walk this link, unless
  // it has `countsDrawn`, and of how many, the reference's aside, with a walk across the stretch, as a VCF's AN
  // counts them; none where the stretch goes on past the window
  inversion?: {
    event: number
    into: boolean
    start: number
    end: number
    bp: number
    haplotypes?: number
    of?: number
  }
  // set on a link that turns a stretch of the reference, on a graph without
  // walks, before a fold of it (turnedStretches.ts withTurns): the stretch,
  // which the inversion's two links tell between them and a fold may keep one
  // of, and any reference the link also skips beside it
  turned?: {
    start: number
    end: number
    skips?: { start: number; end: number }
    // where the drawing ends inside the stretch (regionEdge.ts): how many
    // haplotypes read it backwards, and whether none does from end to end
    haplotypes?: number
    unmeasured?: true
  }
  // set on a link over one of two neighbouring blocks of the reference that
  // some walk taking it reads in swapped order, the second before the first
  // (rearrangements.ts): that walk passes over the block here and reads it on
  // the other side of its neighbour
  swapped?: SwappedBlocks
  // set on a link withWalkEvents drew on a coarse cut for events rows of a
  // walk file: a skip of the reference, or a way into or out of the node of
  // the haplotypes' own sequence
  walkEvent?: WalkEventMark
}

/**
 * The bp the graph lacks of a walk's contig before a piece's first step and
 * after its last, and how many of them are N, a gap in its assembly
 */
export interface MemberMissing {
  before?: number
  after?: number
  nBefore?: number
  nAfter?: number
}

export interface GraphPath {
  name: string
  nodeIds: string[]
  // where this record starts on its contig: a W record's start, or the range
  // suffix on a P record's name
  start?: number
  // where it ends there, where the record states it: a W record's end
  end?: number
  // set for W records, which state the assembly they walk; P records do not
  sample?: string
  haplotype?: number
  contig?: string
  // set on a record bundleRoutes kept for a route several walks take: the
  // walks it stands for, its own first
  members?: string[]
  // set on a record a host renamed, such as a lit row's lane of a thread: the
  // walk in pathVisits it follows
  walk?: string
  // set on a thread of foldThreads: the haplotypes that take it, each once
  // however many of its records the thread holds, which its lane is as wide
  // as, and in words the least and most bp of differences under the fold's
  // threshold each of them has along its route, where the walks say
  count?: number
  variation?: string
  // set on a thread of foldThreads: where each walk it holds lies on its
  // contig, by the walk's name without a range suffix, where its records
  // state their ends
  memberSpans?: Record<string, { start: number; end: number }>
  // set on a thread of one walk whose haplotype has more walks in the graph:
  // how many it has
  pieces?: number
  // set on a thread: by each walk it holds, as memberSpans, the bp of its
  // contig the graph lacks before its first record's first step here and
  // after its last record's last, where the departure there states them
  memberMissing?: Record<string, MemberMissing>
  // set on a walk-file cut's walk from its tables: the bp of the walk the cut
  // read but kept out, before its start on its contig and after its end, 0
  // where it kept all; absent where the source states none, as GFA text does
  trimmedBefore?: number
  trimmedAfter?: number
  readsFromEnd?: true
  // the steps of the walk's pieces a walk-file cut did not load
  abridgedSteps?: number
  // set on a walk-file cut's walk from its tables: where each step lies on
  // the reference at the pass its row names, NaN off it
  refStarts?: Float64Array
  // set on a walk-file cut's walk with a step on the reference: what lies
  // past its first step on the reference and its last, which a thread fold
  // hands graph-fold as the walk's ends
  ends?: PathEnds
}

// One P or W record, named the way a coordinate is named: the range suffix
// `odgi extract` appends (`K12#1#chr:1004500-1004961`) split off into `start`,
// so `name` is a stable sequence and `start` is where this path begins on it.
export interface PathOrigin {
  name: string
  sample: string
  start: number
  // bp the path covers, summed over its steps
  length: number
  startUnstated?: true
}

// One visit a path makes to one segment. A path may visit the same segment more
// than once (a collapsed repeat), so this is a list per segment, not a value.
export interface PathVisit {
  path: string
  sample: string
  // offset on `path`'s own sequence, from walking the path's steps
  start: number
  // how this path reads the segment, which is not how another path may read it
  strand: '+' | '-'
}

export interface Graph {
  name: string
  nodes: GraphNode[]
  edges: GraphEdge[]
  paths?: GraphPath[]
  // The paths that could put this graph on a reference axis, in file order, and
  // every segment visit they make. Absent for a GFA with no P/W records — an
  // rGFA, where the segments carry their own coordinates instead.
  anchorPaths?: PathOrigin[]
  pathVisits?: PathVisits
  // Where the nodes' `stable` came from. 'tags' is rGFA's SN/SO/SR; 'paths' is
  // derived, and the only one that can be re-derived against a different
  // reference path. Absent when nothing anchors the graph at all.
  anchoredBy?: 'tags' | 'paths'
  // the path `anchoredBy: 'paths'` put on x
  referencePath?: string
  // how many nodes the reference's paths pass more than once, from the
  // tables the graph was built of (GraphTables.revisited)
  revisited?: number
  // set where the cut says it holds every bubble under its window whole, the
  // header's WHOLE_BUBBLES_TAG: an allele end no link meets is a dead end of
  // the graph, not one running out of the cut (foldVariants' `wholeBubbles`),
  // save on a segment of a moved component (`GraphNode.moved`)
  wholeBubbles?: boolean
  // set by cutAtRegion, the span it cut the reference back to: what is drawn
  // outside it is a stub of each segment a turn or a jump back reaches
  clippedTo?: { start: number; end: number }
  // set where walks cross links whose segments share sequence, an L line's
  // overlap: how many walks do, and the most bp two segments share. Walks are
  // placed by their segments' whole lengths, so each such walk's length and
  // the positions along it count the shared bp twice
  walkOverlaps?: { walks: number; largestBp: number }
  // set where a node's depth is one its file states, a dp/DP tag or an
  // RC/FC/KC count over its length, and not a count of the walks through it
  depthStated?: boolean
  // set by foldedCut on a graph without walks that foldVariants folded: the
  // size it folded under, and the width of the columns whose largest site it
  // also kept, where it picked them (FoldPick), and how a host draws the cut
  // (foldedCut's `drawn`), which the layout draws kept sites' capsules
  // and arches to scale for (keptCapsules, keptArches)
  variantFold?: {
    belowBp: number
    columnBp?: number
    drawn?: { start: number; end: number; viewBp: number }
  }
  // the sites a fold hid before the drawing, over the whole cut: those
  // foldedCut folded in a graph without walks, as the render-time collapse
  // counts sites (foldedVariants), or those a thread fold merged into the
  // reference (graph-fold's mergedSites). The drawing places each on the
  // reference it draws (levelOfDetail.ts placedHiddenSites), and the key
  // counts those it places in view
  hiddenSites?: HiddenSite[]
  // set by foldThreads: the size under which differences between walks were
  // merged into the reference, the haplotypes and the walk records its
  // threads stand for, a haplotype in pieces being one haplotype and several
  // records, the records left out for stepping nothing here, and the walks
  // the unfolded graph's departures name, which the fold keeps no table of
  // why a fold step left the walks unfolded (foldedCut's foldRefusal)
  foldRefusal?: string
  // why a fold to `auto` folded no walk, which only a figure with no zoom names
  autoFoldShortfall?: string
  threadFold?: {
    belowBp: number
    haplotypes: number
    walks: number
    stepless: number
    departing: string[]
    // set where the fold hid small changes and the walks don't say how many, as
    // those of an events file's lines don't: the graph has no `hiddenSites` then
    uncounted?: true
    // each end of a haplotype's walk that breaks off inside the window and is
    // drawn no further (threadFold.ts breaksInside), which the key counts
    breaks?: { haplotype: string; at: number; missingBp: number }[]
    // those that break off at a gap in the haplotype's assembly, which the key
    // counts where the drawing places them in view, as it does hiddenSites
    gaps?: (HiddenSite & { haplotype: string })[]
    sites?: FoldStep['sites']
    // the site encoding the fold drew its bands for (siteEncoding.ts)
    encoding?: SiteEncoding
  }
  // set on a graph folded to threads: the fold's events, by this graph's node
  // ids, which a merge of chains moves to the node that holds each
  threadEvents?: ThreadEvent[]
  // reads aligned to the graph, which the tube map draws under its paths
  reads?: GafRecord[]
  // set by withWalkEvents: the cut it drew walk-event marks on, whose scale
  // a force layout keeps
  walkEventsOn?: Graph
  // every departure from the reference over a walk-file cut, which
  // loadGraph keeps from its tables
  departures?: DepartureTable
  // what a walk-file cut states lies between each walk's fragments, past its
  // ends and in its departures outside them, which loadGraph keeps from its
  // tables
  gaps?: GraphGap[]
}

export interface NodeSegment {
  x: number
  y: number
}

// A row a layout drew, named, in the same graph y coordinates as
// `nodePositions`. Emitted by the layout that positioned the rows rather than
// recomputed by the renderer, so a label cannot end up naming a row the layout
// put somewhere else. Absent for layouts with no row structure (FMMM).
export interface RowLabel {
  label: string
  y: number
}

// An allele that stands in for MORE reference than it carries sequence, as the
// row-structured layouts drew it. Those layouts give an off-reference node the
// slice of reference its allele replaces rather than its own length
// (placeOffReference), so on this axis a 93 bp segment bridging two backbone
// anchors 7.1 kb apart is drawn 7.1 kb wide — and labelling it `93 bp`, which is
// what a node label says everywhere else, describes the sequence while the
// reader is looking at the reference. It is a deletion, and the drawing already
// names deletions when they are bare edges; this is the same event with a
// segment in the middle of it, which `deletionEdges` cannot see.
//
// Emitted by the layout, because only the layout knows whether x is reference bp
// — under FMMM a node IS drawn at its own scale and `93 bp` is the true label.
export interface AlleleDeletion {
  // the run's nodes, so a label can be placed over the extent they were drawn at
  nodeIds: string[]
  // reference bp the allele does not carry: the span between its anchors less
  // the longest path through the run. Not `-delta`, which sums a bubble's
  // parallel branches and so understates what any one haplotype skips.
  bp: number
}

export interface LayoutResult {
  nodePositions: Record<string, NodeSegment[]>
  rowLabels?: RowLabel[]
  // The sample on each row under the backbone, top to bottom, from the layout
  // that rows by sample. The model passes it to a follow's next layout, so the
  // rows stay put.
  sampleRows?: string[]
  // Deletions carried by a SEGMENT rather than by a bare edge, which only a
  // reference-bp layout can state — see AlleleDeletion.
  alleleDeletions?: AlleleDeletion[]
  // Set by the layouts whose x is reference bp, so the fit can be taken from
  // the region the cut was made for rather than from how far the drawing
  // happens to reach. An allele anchored far outside the window is a fact
  // about the graph, not a reason to redraw the window at 6% of the frame —
  // see drawingBounds.
  referenceAxis?: boolean
  // Set by the layouts that state y in SCREEN PIXELS rather than in the same
  // units as x. A row layout's y is a row pitch, which is a property of what a
  // row has to hold (a tube, a label) and not of the window's span, so the two
  // axes are no longer one number — see rowSpacing.ts and the model's
  // scaleX/scaleY. A layout that leaves this unset (FMMM) is isotropic, and
  // every unit of it is drawn at one scale, exactly as before.
  //
  // Separate from `referenceAxis` on purpose: that one says what x MEANS, this
  // one says what y is MEASURED IN, and a future layout could set either
  // without the other.
  pixelRows?: boolean
  // How far a drawing reaches past its nodes, when an overlay draws ink the
  // renderer has no node for (the tube map). The fit and the pane
  // height take the wider of this and the nodes.
  extent?: { minX?: number; minY?: number; maxX?: number; maxY?: number }
  // What the fit frames in place of every node, where some reach off toward a
  // place the cut does not hold (gfa/departures.ts departureTails)
  frame?: { minX: number; minY: number; maxX: number; maxY: number }
  // The tube map's shapes, which TubeMapOverlay draws in place of the canvas's
  // nodes and edges.
  tubeMap?: TubeMapDrawing
  // How a level layout asked for on a host's ruler reads x: `unit` layout units a
  // bp, from bp `origin` at 0
  ruled?: { origin: number; unit: number }
  // Where a force layout ran each deletion edge, by edge index, and each of
  // `courses`
  deletionRoutes?: Record<number, NodeSegment[]>
  // The links of `deletionRoutes` that skip none of the reference: plain links,
  // drawn along their route
  courses?: number[]
  // On a cut whose fold kept sites (Graph.variantFold), what the layout drew
  // each kept site as where it drew it larger than its scale (keptPlan): the
  // nodes of each capsule by its px along, and the nodes of each deletion it
  // drew as an arch, which the drawing leaves out
  kept?: { capsules: Record<string, number>; arches: string[] }
  // The small variants of insertions a layout on a host's ruler was made without
  // (insertionSites), which the drawing leaves out: the nodes and links of each,
  // the end of a drawn node it stands at, where on the reference it or its
  // insertion is, and the bases it holds and passes over
  leftOut?: {
    nodes: string[]
    edges: number[]
    stands: { node: string; side: 'start' | 'end' }
    refName: string
    start: number
    end: number
    bp: number
  }[]
  // Set by the layouts that draw every node from its start to its end (the
  // force layout), so a link joins the ends its strands name
  stranded?: boolean
  // Set by a force layout whose drawn lengths a spread compresses towards the
  // mean, so a node's drawn length is not to scale (bubbleSpreads.ts)
  compressed?: boolean
}
