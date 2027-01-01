import { isBackbone, isWindowExit } from './anchoredNodes'
import { rowValue, walkNamesOf } from './grammar/fields'
import { polylinePointAt } from './layout/mergeRuns'
import { SMALL_SITE_PX } from './levelOfDetail'
import { grown, insideFrame, labelWidth } from './overlayLabels'
import { panSNHaplotype } from './pansn'
import { pathOrigin } from './pathAnchoring'
import { joinReplaced, replacedReference, runKey } from './replacedReference'
import { compareIds } from './util/canonicalOrder'
import { polylinePx } from './util/geometry'
import { pushTo } from './util/groups'
import { segmentInBox } from './util/hitDetection'
import { maxOf, minOf } from './util/minMax'
import { weakMemo } from './util/weakMemo'
import { liftedLabelOf } from './walkLabels'

import type { InkOwner } from './drawnInk'
import type { GraphSpec, RowField } from './grammar/spec'
import type { OpenSkip } from './layout/openSkips'
import type { Box, TakeBox } from './overlayLabels'
import type { ReplacedBp } from './replacedReference'
import type {
  AlleleDeletion,
  Graph,
  GraphEdge,
  GraphNode,
  GraphPath,
  NodeSegment,
} from './types'
import type { AxisScale } from './util/geometry'

interface Point {
  x: number
  y: number
}

// What to write on the drawing, and where. Bandage labels a node with its name,
// its length or its depth; a segment id means nothing to a reader of a pangenome
// ("s462766"), so the label here is a node's length, a loop's, or the
// reference bp a skip drawn as an arch leaves out.
//
// **What a length guarantees.** Its box covers no exon outline and no ink but
// the strokes of the nodes it names, its own and any whose middle lies on its
// node's, or its loop's, so it hides nothing it does not name; and where it
// stands on its node, the node runs on past the box at both ends
// by RUNS_ON_PX, so it does not hide the node it names either. It stands at
// the first spot along its node, nearest the middle first, where that holds;
// on a row layout, a node drawn too short for that writes it just past its
// tip on its row; else it is not written, as a length off its mark on a
// leader reads as another's, and the key counts the placeholders left
// without one.
//
// A length is also dropped where its box would overlap a label already
// placed, and lengths go biggest event first, so what survives a crowd is
// the allele that matters; this is what fixes labels printing on top of each
// other ("−10 kb3.2 kb" in the amylase figure). Loops on one spot share one
// length, two lengths of one text stand a line apart, and a loop of loaded
// nodes, the nodes a drawn walk steps on between two steps on the reference,
// writes one length for the whole loop (loopLabelCandidates).
//
// Between them they hold at both ends of the scale a pangenome graph spans: 63
// kb-scale nodes at the amylase locus nearly all carry a length, and a 154-node
// base-level pggb graph of 1-100 bp segments carries almost none — where every
// label would have said "1 bp" and covered the segment it named.
//
// Collision is measured in SCREEN pixels, because that is where the text has its
// size: the same two labels clear each other zoomed in and collide zoomed out,
// so a wide view sheds labels on its own. A node's length is written unless
// the spec's labels.lengths.show turns lengths off or, with walks, it is the
// reference's, which read as the variants'; a placeholder's always is:
// nothing else says how much sequence the steps it stands in for hold.

export const LABEL_DEFAULTS = { nodeLengths: true }

type Labels = GraphSpec['labels']

export function labelledNodeLengths(
  graph: Pick<Graph, 'nodes' | 'paths'> | undefined,
  labels?: Labels,
) {
  const nodeLengths = labels?.lengths?.show ?? LABEL_DEFAULTS.nodeLengths
  const lengths = new Map<string, number>()
  const walked = !!graph?.paths?.length
  for (const node of graph?.nodes ?? []) {
    if (
      !isWindowExit(node) &&
      ((nodeLengths && !(walked && isBackbone(node))) || node.placeholder)
    ) {
      lengths.set(node.id, node.length)
    }
  }
  return lengths
}

// One gene leader per this much pane, and never fewer than a handful: at a
// 1400 by 600 pane that is about twenty.
const PX_PER_GENE_LEADER = 40_000
const MIN_GENE_LEADERS = 8

// The label's own box, for collision. Mirrors GraphCanvas's nodeLabelStyle:
// 10px text in 3px of horizontal padding, on a 13px line. Character width is an
// average rather than a measurement — placement runs on every pan and zoom, and
// a canvas text metric per candidate costs more than the occasional
// half-character of slack is worth.
const LABEL_CHAR_PX = 5.7
const LABEL_PAD_PX = 6
const LABEL_HEIGHT_PX = 13
// Breathing room, so two labels that merely touch still read as two.
const LABEL_GAP_PX = 3
// How far a node runs on past its length's box at each end, so the node shows
// rather than the label
const RUNS_ON_PX = LABEL_HEIGHT_PX
// How much wider than its loop a loop's length may be before it is the label
// that is being drawn rather than the loop
const MAX_LOOP_OVERHANG = 2

// Half the box a piece of label text occupies, wanted before there is anywhere
// to put the box: the node pass rejects on size before it has a position.
export function labelHalfWidth(text: string) {
  return (text.length * LABEL_CHAR_PX + LABEL_PAD_PX + LABEL_GAP_PX) / 2
}

export const PAST_PANE_LABEL_PX = 12
// how much wider a letter is at that size and weight than in a length
const PAST_PANE_WIDER = 1.3

export const pastPaneHalfWidth = (text: string) =>
  labelHalfWidth(text) * PAST_PANE_WIDER

// Constant whatever the label says, so a candidate's vertical cull costs
// nothing and can be taken before its text exists.
const LABEL_HALF_HEIGHT = (LABEL_HEIGHT_PX + LABEL_GAP_PX) / 2

// The shortest a node can be drawn and still run on past a length's box at
// both ends: the box is at least as tall as a line across the node. A node
// drawn shorter builds no spot along it: on a 7,499-node cut nearly every
// node is one, and building a box per node only to discard it was most of
// this pass (measured 37 ms per frame, and this pass runs on every pan).
const MIN_ALONG_PX = 2 * LABEL_HALF_HEIGHT + 2 * RUNS_ON_PX

const onPane = (
  { x, y }: Point,
  { width, height }: { width: number; height: number },
) =>
  x >= 0 &&
  x <= width &&
  y + LABEL_HALF_HEIGHT > 0 &&
  y - LABEL_HALF_HEIGHT < height

// translate(-50%, -50%) in the style, so the anchor is the box's centre.
export function labelBox(halfW: number, x: number, y: number): Box {
  return {
    x0: x - halfW,
    x1: x + halfW,
    y0: y - LABEL_HALF_HEIGHT,
    y1: y + LABEL_HALF_HEIGHT,
  }
}

// The box a row label occupies, from the metrics RowLabels renders with: 11px
// text, 4px of horizontal padding and a 16px line centred on its row
export function rowLabelBox(text: string, screenY: number): Box {
  return {
    x0: 6,
    x1: 6 + labelWidth(text) + LABEL_GAP_PX,
    y0: screenY - 8 - LABEL_GAP_PX / 2,
    y1: screenY + 8 + LABEL_GAP_PX / 2,
  }
}

export interface GraphLabel {
  key: string
  // the node whose length it writes
  node: string
  text: string
  // how many haplotypes have what it is on, where it or the line with it says so. The
  // text is worded and measured here, and a host that words its own, or gives a
  // share of labelledHaplotypes' `of`, reads the number
  haplotypes?: number
  // the one colour its loop is drawn in, where it names the loop's walks
  color?: number
  // whether it names a skip whose line runs out of the pane, written
  // PAST_PANE_LABEL_PX tall in bold: where the line crosses the whole pane, its
  // words are all that says what the view misses
  pastPane?: true
  // screen pixels, already through the transform the canvas draws with: the
  // collision test needs them anyway, and returning layout units would have the
  // caller redo the arithmetic that decided which labels there are
  x: number
  y: number
}

// whether a placed label says how many haplotypes, which the key's line explains
// what it counts
export const writesHaplotypes = (
  labels: readonly Pick<GraphLabel, 'haplotypes'>[],
) => labels.some(label => label.haplotypes !== undefined)

// Locale-independent, unlike toLocaleString: a figure regenerated on a machine
// with a different locale would otherwise differ from the committed one.
export function groupDigits(n: number) {
  return String(n).replace(/\B(?=(\d{3})+$)/g, ',')
}

export const roundDepth = (depth: number) =>
  depth >= 10 ? Math.round(depth) : Math.round(depth * 10) / 10

// What a deletion that runs past the window says of itself, on the drawing and
// in its hover
export const openSkipText = (bp: number) => `skips ${formatBp(bp)}`

// A skip's words, then its length alone for where the words fit nowhere: a
// skip is a row of dots, which nothing else is
const skipTexts = (bp: number) => [openSkipText(bp), formatBp(bp)]

// Whether all of some haplotypes' sequence off the reference stands in place of
// reference of 1 bp or more, and of `belowBp`, the size the drawing hides
// changes of the reference under, as its key says
const standsInPlace = (replaced: ReplacedBp | undefined, belowBp: number) =>
  !!replaced && !replaced.part && replaced.least >= Math.max(1, belowBp)

// What sequence off the reference says of itself on the drawing: what it adds
// where its haplotypes leave no reference out for it, or less than is drawn,
// else the reference it stands in place of and then its own. The length alone
// where that is not known, where some of them leave reference out and some leave
// none, and where "adds" fits nowhere. One in place of reference has no shorter
// form: its own length over the reference it spans reads as the length of that
export const ownSequenceTexts = (
  length: string,
  replaced: ReplacedBp | undefined,
  belowBp: number,
) =>
  replaced && standsInPlace(replaced, belowBp)
    ? [`${formatBpSpan(replaced.least, replaced.most)} replaced by ${length}`]
    : replaced && replaced.most < Math.max(1, belowBp)
      ? [`adds ${length}`, length]
      : [length]

// bp in the unit that reads. Deliberately coarse: a label is a glance, and
// "12,345 bp" costs twice the width of "12 kb" to say the same thing at the
// scale a pangenome allele lives at.
export function formatBp(bp: number) {
  const [value, unit] =
    bp >= 999_500 ? [bp / 1_000_000, 'Mb'] : bp >= 1000 ? [bp / 1000, 'kb'] : []
  if (value === undefined) {
    return `${bp} bp`
  }
  return `${+value.toFixed(value >= 100 ? 0 : 1)} ${unit}`
}

// The label pass reruns on every pan, because the labels are placed in screen
// space, while the order nodes are considered in depends only on the layout:
// the cache keys weakly on the positions.

const nodeOrderCache = weakMemo<
  Record<string, NodeSegment[]>,
  { id: string; segments: NodeSegment[]; kept: boolean }[]
>()

function labelledNodes(
  nodePositions: Record<string, NodeSegment[]>,
  nodeLengths: Map<string, number>,
  nodeById: NodeKinds | undefined,
) {
  return nodeOrderCache(nodePositions, [nodeLengths, nodeById], () =>
    Object.entries(nodePositions)
      .filter(([id, segments]) => segments.length > 0 && nodeLengths.has(id))
      .map(([id, segments]) => ({
        id,
        segments,
        kept:
          nodeById?.get(id)?.placeholder === true ||
          (nodeById?.get(id)?.siteGroups?.length ?? 0) > 1,
      })),
  )
}

const nodeTextCache = weakMemo<
  Map<string, number>,
  Map<string, { says: Wording[]; room: number }>
>()

function nodeTexts({
  nodeLengths,
  nodeHaplotypes,
  nodeNames,
  nodeById,
  replaced,
  hiddenBelowBp = 0,
}: Pick<
  SizeLabelArgs,
  | 'nodeLengths'
  | 'nodeHaplotypes'
  | 'nodeNames'
  | 'nodeById'
  | 'replaced'
  | 'hiddenBelowBp'
>) {
  return nodeTextCache(
    nodeLengths,
    [nodeHaplotypes, nodeNames, nodeById, replaced, hiddenBelowBp],
    () =>
      new Map(
        [...nodeLengths].map(([id, bp]) => {
          const span = nodeById?.get(id)?.lengthSpan
          const lengths = ownSequenceTexts(
            span ? formatBpSpan(span.least, span.most) : formatBp(bp),
            replaced?.get(id),
            hiddenBelowBp,
          )
          const plain = wordings(lengths, nodeHaplotypes?.get(id)?.size)
          const named = nodeNames?.get(id)
          return [
            id,
            {
              says:
                named === undefined
                  ? plain
                  : [
                      { ...plain[0]!, text: `${plain[0]!.text} · ${named}` },
                      ...plain,
                    ],
              room: minOf(plain.map(wordingHalfWidth)),
            },
          ]
        }),
      ),
  )
}

// A share as a hover gives it: a whole percent, and never the 0% or 100% a node
// some haplotypes walk and some leave out is not at
export function formatShare(haplotypes: number, of: number) {
  const percent = Math.round((100 * haplotypes) / of)
  return percent < 1 ? '<1%' : percent > 99 ? '>99%' : `${percent}%`
}

// How many haplotypes have what a label is on, as the label says it
const carriedText = (haplotypes: number) => `${groupDigits(haplotypes)} hap.`

// `text` and how many haplotypes have it, where that is known
export const countedText = (text: string, haplotypes: number | undefined) =>
  haplotypes === undefined ? text : `${text}, ${carriedText(haplotypes)}`

// What a size label says: `second` on a line of its own, and `haplotypes` as the
// number either line gives
interface Wording {
  text: string
  second?: string
  haplotypes?: number
}

// Each of `lengths` with how many haplotypes have it, on one line and then on two,
// before any of them without: a label short of room wraps before it drops its verb,
// and drops that before the count
const wordings = (
  lengths: readonly string[],
  haplotypes: number | undefined,
): Wording[] => [
  ...(haplotypes === undefined
    ? []
    : lengths.flatMap(length => [
        { text: countedText(length, haplotypes), haplotypes },
        { text: length, second: carriedText(haplotypes), haplotypes },
      ])),
  ...lengths.map(text => ({ text })),
]

// what is written where labels.lengths.show writes no length
const countAlone = (haplotypes: number | undefined): Wording[] =>
  haplotypes === undefined
    ? []
    : [{ text: carriedText(haplotypes), haplotypes }]

const wordingHalfWidth = ({ text, second = '' }: Wording) =>
  Math.max(labelHalfWidth(text), labelHalfWidth(second))

// A label of `wording` centred at a point, its second line under its first
const saysHaplotypes = ({ label }: LengthSpot) => label.haplotypes !== undefined

type LabelBase = Omit<GraphLabel, 'text' | 'x' | 'y'>

function spotOf(
  { text, haplotypes, second }: Wording,
  label: LabelBase,
  { x, y }: Point,
): LengthSpot {
  const half = wordingHalfWidth({ text, ...(second ? { second } : {}) })
  const rise = second === undefined ? 0 : LABEL_HEIGHT_PX / 2
  const base = { ...label, ...(haplotypes === undefined ? {} : { haplotypes }) }
  const box = labelBox(half, x, y)
  return {
    label: { ...base, text, x, y: y - rise },
    ...(second === undefined
      ? {}
      : {
          second: {
            ...base,
            key: `${label.key} second`,
            text: second,
            x,
            y: y + rise,
          },
        }),
    box: { ...box, y0: box.y0 - rise, y1: box.y1 + rise },
  }
}

const haplotypesOf = (path: GraphPath) =>
  (path.members ?? [path.name]).map(
    name => panSNHaplotype(pathOrigin(name).name) ?? name,
  )

export interface LabelledHaplotypes {
  nodes: ReadonlyMap<string, ReadonlySet<string>>
  links: ReadonlyMap<number, number>
  of: number
}

export const NO_HAPLOTYPES: LabelledHaplotypes = {
  nodes: new Map(),
  links: new Map(),
  of: 0,
}

/**
 * Whether size labels give how many haplotypes have what they are on: as the
 * spec says, and where it does not, on a graph folded to threads, whose loops
 * and skips each stand for some of many haplotypes
 */
export const haplotypesShown = (
  labels: Labels | undefined,
  graph: Pick<Graph, 'threadFold'> | undefined,
) => labels?.haplotypes?.show ?? !!graph?.threadFold

/**
 * The haplotypes that walk each node that some of a graph's leave out, by node id,
 * how many take each such link, by its index, and how many there are, as
 * the size labels say where haplotypesShown
 *
 * `of` is those with a step in the graph, each once whatever its walks, its
 * passes or the thread a fold put it on, and those a skip over all of it is
 * drawn for. On a fold, a node's are the haplotypes
 * whose threads step it and that walk 1 bp of it or more, and a link's those the
 * skip it is counts, as its event does, or else those that walk both its ends
 * the way it runs. None is given where a walk has steps the cut
 * did not load or a node stands for nodes not loaded, since a haplotype may then
 * walk a node or take a link no loaded step of its says it does.
 */
export function labelledHaplotypes(
  graph:
    | Pick<Graph, 'nodes' | 'paths' | 'edges' | 'threadFold' | 'threadEvents'>
    | undefined,
  labels?: Labels,
) {
  const paths = graph?.paths ?? []
  const stated =
    haplotypesShown(labels, graph) &&
    !paths.some(path => path.abridgedSteps) &&
    !graph?.nodes.some(node => node.placeholder)
  const all = new Set<string>()
  const through = new Map<string, Set<string>>()
  const byName = new Map<string, string[]>()
  for (const path of stated ? paths : []) {
    const haplotypes = path.nodeIds.length > 0 ? haplotypesOf(path) : []
    byName.set(path.name, haplotypes)
    for (const haplotype of haplotypes) {
      all.add(haplotype)
    }
    for (const id of new Set(path.nodeIds)) {
      const walkers = through.get(id) ?? new Set<string>()
      for (const haplotype of haplotypes) {
        walkers.add(haplotype)
      }
      through.set(id, walkers)
    }
  }
  // a skip over all that is drawn is on no walk, and its haplotypes have no other step
  for (const { id, walkedBy, continuesPastRead } of stated
    ? (graph?.nodes ?? [])
    : []) {
    if (continuesPastRead === 'both' && walkedBy && !through.has(id)) {
      through.set(id, new Set(walkedBy))
      for (const haplotype of walkedBy) {
        all.add(haplotype)
      }
    }
  }
  const folded = !!graph?.threadFold
  const some = (walkers: number) => walkers > 0 && walkers < all.size
  const walkedBy = new Map(
    (graph?.nodes ?? []).map(node => [node.id, node.walkedBy]),
  )
  const nodes = new Map<string, ReadonlySet<string>>()
  for (const [id, walkers] of through) {
    const held = folded ? new Set(walkedBy.get(id)) : walkers
    if (some(held.size)) {
      nodes.set(id, held)
    }
  }
  // who takes a skip, by the event it is: a haplotype that inverts what follows
  // leaves by a link of its own, and a fold of an events file's lines counts on a
  // link the haplotypes drawn through it
  const skipped = new Map(
    (graph?.threadEvents ?? []).flatMap(event =>
      event.form === 'detour' && event.anchored && event.nodeIds.length === 0
        ? [[`${event.from}>${event.to}`, event.haplotypes] as const]
        : [],
    ),
  )
  const links = new Map<number, number>()
  for (const [i, edge] of (stated ? (graph?.edges ?? []) : []).entries()) {
    const n = folded
      ? ((edge.fromStrand === edge.toStrand
          ? skipped.get(`${edge.from}>${edge.to}`)
          : undefined) ?? (edge.countsDrawn ? 0 : (edge.passes ?? 0)))
      : new Set(edge.pathIds?.flatMap(name => byName.get(name) ?? [])).size
    // a walk that swaps two blocks takes the arch over one and lacks neither
    if (some(n) && !edge.swapped) {
      links.set(i, n)
    }
  }
  return nodes.size + links.size > 0
    ? { nodes, links, of: all.size }
    : NO_HAPLOTYPES
}

// What the key says of the count in a size label
export const haplotypesKey = (of: number) =>
  `hap.: how many of the ${groupDigits(of)} haplotypes drawn have it`

// where the key counts nothing
export const HAPLOTYPES_KEY = 'hap.: haplotypes drawn that have it'

export const haplotypesShortKey = (of: number) =>
  `hap.: of the ${groupDigits(of)} haplotypes drawn`

// Where along its line a length may stand, each `n`th of it, nearest the middle
// first
const spotsAlong = (n: number) =>
  Array.from({ length: n - 1 }, (_, k) => k + 1)
    .sort((a, b) => Math.abs(2 * a - n) - Math.abs(2 * b - n) || a - b)
    .map(k => k / n)
const LENGTH_SPOTS = spotsAlong(16)
// closer along a loop, which has the exons on it and the loops about it to miss
const LOOP_SPOTS = spotsAlong(48)

export type NodeKinds = ReadonlyMap<
  string,
  Pick<GraphNode, 'placeholder' | 'lengthSpan' | 'siteGroups'>
>

interface SizeLabelArgs {
  nodePositions: Record<string, NodeSegment[]>
  // bp per node id
  nodeLengths: Map<string, number>
  // which nodes are placeholders or bands of several groups, whose lengths
  // are kept
  nodeById?: NodeKinds
  // the haplotypes a node's label counts after its length: labelledHaplotypes'
  nodeHaplotypes?: LabelledHaplotypes['nodes']
  // a named site's chip by node id, tried after its length before the
  // length alone
  nodeNames?: ReadonlyMap<string, string>
  // the reference each node off it stands in place of: replacedReference's
  replaced?: ReadonlyMap<string, ReplacedBp | undefined>
  // the size the drawing hides changes of the reference under, none where unset
  hiddenBelowBp?: number
  // Alleles the layout drew over the reference they replace: their nodes
  // keep their lengths off the drawing, since a length written across a bar
  // drawn wider than it reads as the bar's size. See AlleleDeletion.
  alleleDeletions?: AlleleDeletion[]
  // Screen px per layout unit, both axes. They are equal on an isotropic layout
  // and differ on a row layout, whose y is already px (scaleY === 1). One value
  // so a caller cannot pass one and default the other — see AxisScale.
  axis: AxisScale
  translateX: number
  translateY: number
  width: number
  height: number
}

interface LengthSpot {
  label: GraphLabel
  // the second line, inside `box` with the first
  second?: GraphLabel
  box: Box
}

export interface SizeLabelCandidate {
  id: string
  kept: boolean
  bp: number
  // how long a rail an inversion's name stands over is on screen
  spanPx?: number
  room: number
  covers?: ReadonlySet<string>
  // the point its length names: the middle of the node on the pane, or the
  // first of its spots the pane shows
  middle: Point
  // spots along the node whose box lies whole on the pane with the node
  // running on past it at both ends, tried in order
  along: LengthSpot[]
  // the ink a length along the node may cover: the strokes of the nodes it
  // names, its own and those whose middles lie on its node's
  own: (piece: InkOwner) => boolean
  // a loop naming its walks: what may stand beside it where nothing along it
  // is free
  beside?: LoopBeside
}

export interface LoopBeside {
  node: string
  texts: string[]
  color?: number
  drawn: ReadonlySet<string>
  at: Point
}

// The zoom past which a length at `p` no longer crowds one ranked above it at
// `q`: on a row layout, where zoom stretches x alone, past which their boxes
// part; else past which `q` lies beyond half its width
export const lengthsParted =
  (axis: AxisScale) => (p: Point, half: number, q: Point, otherHalf: number) =>
    axis.pixelRows
      ? Math.abs(p.y - q.y) < 2 * LABEL_HALF_HEIGHT
        ? (half + otherHalf) / Math.abs(p.x - q.x)
        : 0
      : half / Math.hypot(p.x - q.x, p.y - q.y)

const ownsNothing = () => false

// Two points nearer than a label is tall read as one spot
const ONE_SPOT_PX = 2 * LABEL_HALF_HEIGHT
const oneSpot = (a: Point, b: Point) =>
  Math.hypot(a.x - b.x, a.y - b.y) < ONE_SPOT_PX

// Whether a line runs under a box in one stretch and on past it at both
// ends by RUNS_ON_PX, so a label in the box leaves the line showing
function runsOnPast(line: readonly Point[], box: Box) {
  let walked = 0
  let first = Infinity
  let last = -Infinity
  let stretches = 0
  let inside = false
  line.forEach((b, k) => {
    const a = line[k - 1]
    const within = a ? segmentInBox(a, b, box) : undefined
    const length = a ? Math.hypot(b.x - a.x, b.y - a.y) : 0
    if (within) {
      first = Math.min(first, walked + within[0] * length)
      last = walked + within[1] * length
    }
    stretches += within && !inside ? 1 : 0
    inside = !!within
    walked += length
  })
  return stretches === 1 && first >= RUNS_ON_PX && walked - last >= RUNS_ON_PX
}

// The longest stretch of a screen line inside the pane
function shownStretch(
  line: readonly Point[],
  { width, height }: { width: number; height: number },
) {
  const pane = { x0: 0, x1: width, y0: 0, y1: height }
  const runs: Point[][] = []
  let open = false
  line.forEach((b, k) => {
    const a = line[k - 1]
    const within = a ? segmentInBox(a, b, pane) : undefined
    if (a && within) {
      const [t0, t1] = within
      const at = (t: number) => ({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      })
      if (open && t0 === 0) {
        runs.at(-1)!.push(at(t1))
      } else {
        runs.push([at(t0), at(t1)])
      }
    }
    open = !!within && within[1] === 1
  })
  return runs.reduce<Point[] | undefined>(
    (best, run) =>
      best && polylinePx(best, 1, 1) >= polylinePx(run, 1, 1) ? best : run,
    undefined,
  )
}

// how far off its line the middle of a label beside a bend stands
const OFF_BEND_PX = LABEL_HALF_HEIGHT + 4

// Where a label too long to stand on its line may stand off it: outside the
// bend of it, over the top of what bends up from its ends and under the foot of
// what hangs from them
function offBend(
  says: readonly Wording[],
  label: LabelBase,
  line: readonly Point[],
  pane: { width: number; height: number },
) {
  const first = line[0]!
  const last = line.at(-1)!
  const ends = (first.y + last.y) / 2
  const far = line.reduce((a, b) =>
    Math.abs(b.y - ends) > Math.abs(a.y - ends) ? b : a,
  )
  const at = { x: far.x, y: far.y + (far.y < ends ? -1 : 1) * OFF_BEND_PX }
  return says
    .map(wording => spotOf(wording, label, at))
    .filter(({ box }) => insideFrame(box, pane))
}

// Where on the pane a node's length may stand: LENGTH_SPOTS along the whole
// node, or where the pane shows none of those, as on a long node running off
// it, LENGTH_SPOTS along the longest stretch of it the pane shows
function spotsOnPane(
  segments: NodeSegment[],
  screen: (p: Point) => Point,
  pane: { width: number; height: number },
) {
  const whole = LENGTH_SPOTS.map(fraction =>
    screen(polylinePointAt(segments, fraction)),
  ).filter(p => onPane(p, pane))
  const shown =
    whole.length > 0 ? undefined : shownStretch(segments.map(screen), pane)
  return shown
    ? LENGTH_SPOTS.map(fraction => polylinePointAt(shown, fraction)).filter(p =>
        onPane(p, pane),
      )
    : whole
}

function wholeOffPane(
  segments: readonly NodeSegment[],
  screen: (p: Point) => Point,
  { width, height }: { width: number; height: number },
) {
  const points = segments.map(screen)
  return (
    points.every(p => p.x < 0) ||
    points.every(p => p.x > width) ||
    points.every(p => p.y + LABEL_HALF_HEIGHT < 0) ||
    points.every(p => p.y - LABEL_HALF_HEIGHT > height)
  )
}

export function sizeLabelCandidates({
  nodePositions,
  nodeLengths,
  nodeHaplotypes,
  nodeNames,
  nodeById,
  replaced,
  hiddenBelowBp = 0,
  alleleDeletions,
  axis,
  translateX,
  translateY,
  width,
  height,
}: SizeLabelArgs) {
  const { scaleX, scaleY } = axis
  const barred = new Set(alleleDeletions?.flatMap(run => run.nodeIds))
  const texts = nodeTexts({
    nodeLengths,
    nodeHaplotypes,
    nodeNames,
    nodeById,
    replaced,
    hiddenBelowBp,
  })
  const candidates: SizeLabelCandidate[] = []
  const screen = ({ x, y }: Point) => ({
    x: x * scaleX + translateX,
    y: y * scaleY + translateY,
  })
  const pane = { width, height }
  const middleOf = (id: string) =>
    screen(polylinePointAt(nodePositions[id] ?? [], 0.5))
  for (const { id, segments, kept } of labelledNodes(
    nodePositions,
    nodeLengths,
    nodeById,
  )) {
    const centre = screen(polylinePointAt(segments, 0.5))
    const centred = onPane(centre, pane)
    const offCentre =
      barred.has(id) || centred || wholeOffPane(segments, screen, pane)
        ? []
        : spotsOnPane(segments, screen, pane)
    const text = texts.get(id)
    if (text && !barred.has(id) && (centred || offCentre.length > 0)) {
      const drawn = polylinePx(segments, scaleX, scaleY)
      const line = drawn >= MIN_ALONG_PX ? segments.map(screen) : undefined
      const spots =
        centred && (line || axis.pixelRows)
          ? spotsOnPane(segments, screen, pane)
          : centred
            ? [centre]
            : offCentre
      const middle = spots[0] ?? centre
      const label = { key: `node:${id}`, node: id }
      const says = line || axis.pixelRows ? text.says : []
      const onLine = line
        ? says.flatMap(wording =>
            spots
              .map(at => spotOf(wording, label, at))
              .filter(
                ({ box }) => insideFrame(box, pane) && runsOnPast(line, box),
              ),
          )
        : []
      const along =
        onLine.length === 0 && axis.pixelRows
          ? pastTip(says, label, segments.map(screen), pane)
          : line && standsInPlace(replaced?.get(id), hiddenBelowBp)
            ? [...onLine, ...offBend(says, label, line, pane)]
            : onLine
      candidates.push({
        id,
        kept,
        bp: nodeLengths.get(id)!,
        room: text.room,
        middle,
        along,
        own:
          along.length > 0
            ? ({ node }) =>
                node === id ||
                (node !== undefined &&
                  (nodePositions[node]?.length ?? 0) > 0 &&
                  oneSpot(middleOf(node), middleOf(id)))
            : ownsNothing,
      })
    }
  }
  return candidates
}

// The one spot a length of a node drawn too short to hold it takes on a row
// layout: on its row, just past the end it runs to
function pastTip(
  says: readonly Wording[],
  label: LabelBase,
  line: readonly Point[],
  pane: { width: number; height: number },
) {
  const [start] = line
  const tip = line.at(-1)
  return start && tip
    ? says
        .map(wording => {
          const halfW = wordingHalfWidth(wording)
          const x = tip.x + (tip.x < start.x ? -halfW : halfW)
          return spotOf(wording, label, { x, y: tip.y })
        })
        .filter(({ box }) => insideFrame(box, pane))
    : []
}

export interface WalkLoop {
  nodes: string[]
  bp: number
  // the shortest of the walks' loops drawn over it, and the longest, where a
  // node drawn for alleles of near lengths stands for longer ones
  least: number
  most: number
  // the nodes of every walk's loop drawn over it, its own included
  drawn: Set<string>
  // the walks stepping on exactly its nodes, and those whose own loop it
  // draws over, each once
  walks: GraphPath[]
  similar: GraphPath[]
  // the shorter runs it draws over
  under: { nodes: readonly string[]; bp: number }[]
  // the reference its walks leave out for it, where that is known
  replaced?: ReplacedBp | undefined
}

const loopsCache = weakMemo<GraphNode[], WalkLoop[]>()

// The nodes each drawn walk steps on between two steps on the reference,
// where every one is loaded, each run of nodes once however many walks take
// it. A run sharing half the bp of a longer one is that loop as drawn, which
// writes the least of their lengths with its own. The longest first.
export function walkLoops(
  graph: Pick<Graph, 'nodes' | 'paths' | 'pathVisits' | 'threadFold'>,
) {
  return loopsCache(graph.nodes, [graph.paths], () => {
    const replaced = replacedReference(graph).runs
    const byId = new Map(graph.nodes.map(node => [node.id, node]))
    const runs = new Map<
      string,
      {
        nodes: string[]
        bp: number
        least: number
        most: number
        walks: Set<GraphPath>
      }
    >()
    for (const path of graph.paths ?? []) {
      let nodes: string[] = []
      let bp = 0
      let least = 0
      let most = 0
      let loaded = true
      let met = false
      for (const id of path.nodeIds) {
        const node = byId.get(id)
        if (node && isBackbone(node)) {
          const key = runKey(nodes)
          if (met && loaded && nodes.length > 0) {
            const run = runs.get(key)
            if (run) {
              run.walks.add(path)
            } else {
              runs.set(key, { nodes, bp, least, most, walks: new Set([path]) })
            }
          }
          met = true
          nodes = []
          bp = 0
          least = 0
          most = 0
          loaded = true
        } else {
          const length = node?.length ?? 0
          nodes.push(id)
          bp += length
          least += node?.lengthSpan?.least ?? length
          most += node?.lengthSpan?.most ?? length
          loaded &&= !!node && !node.placeholder
        }
      }
    }
    const sorted = [...runs.values()].sort(
      (a, b) =>
        b.bp - a.bp ||
        compareIds(a.nodes[0] ?? '', b.nodes[0] ?? '') ||
        b.nodes.length - a.nodes.length,
    )
    const loops: WalkLoop[] = []
    const loopsHolding = new Map<string, number[]>()
    for (const run of sorted) {
      const shared = new Map<number, number>()
      for (const id of new Set(run.nodes)) {
        for (const at of loopsHolding.get(id) ?? []) {
          shared.set(at, (shared.get(at) ?? 0) + (byId.get(id)?.length ?? 0))
        }
      }
      let joined: number | undefined
      for (const [at, bp] of shared) {
        joined ??= 2 * bp >= loops[at]!.bp ? at : undefined
      }
      const loop = joined === undefined ? undefined : loops[joined]
      if (loop) {
        loop.least = Math.min(loop.least, run.least)
        loop.most = Math.max(loop.most, run.most)
        loop.under.push(run)
        for (const id of run.nodes) {
          loop.drawn.add(id)
        }
        for (const walk of run.walks) {
          if (!loop.walks.includes(walk) && !loop.similar.includes(walk)) {
            loop.similar.push(walk)
          }
        }
      } else {
        for (const id of new Set(run.nodes)) {
          pushTo(loopsHolding, id, loops.length)
        }
        const { walks, ...drawnRun } = run
        loops.push({
          ...drawnRun,
          drawn: new Set(run.nodes),
          walks: [...walks],
          similar: [],
          under: [],
        })
      }
    }
    return loops.map(loop => {
      const bp = joinReplaced(
        [loop, ...loop.under].map(run => replaced.get(runKey(run.nodes))),
      )
      return bp ? { ...loop, replaced: bp } : loop
    })
  })
}

const apartCache = weakMemo<readonly WalkLoop[], Map<WalkLoop, WalkLoop[]>>()

// Each loop a shorter run goes only part of the way round, as the longest
// stretch that run leaves out and, unless it is a loop of its own, the rest.
// Where the stretch is drawn as a loop by itself each is as long as its own
// bases: at CYP2D6 some walks take a second 13.7 kb and then the loop others
// take alone, and the two, drawn alike, were written 27.3-27.4 and 13.7 kb
export function loopsApart(
  loops: readonly WalkLoop[],
  graph: Pick<Graph, 'nodes'>,
) {
  return apartCache(loops, [graph.nodes], () => {
    const byId = new Map(graph.nodes.map(node => [node.id, node]))
    const bpOf = (id: string) => byId.get(id)?.length ?? 0
    const total = (nodes: Iterable<string>, bound: 'least' | 'most') => {
      let sum = 0
      for (const id of nodes) {
        sum += byId.get(id)?.lengthSpan?.[bound] ?? bpOf(id)
      }
      return sum
    }
    // the longest stretch of a loop's nodes that `run` does not step on
    const stretchOff = (nodes: readonly string[], run: readonly string[]) => {
      const taken = new Set(run)
      let best = { from: 0, to: 0, bp: 0 }
      let off = { from: 0, bp: 0 }
      nodes.forEach((id, i) => {
        off = taken.has(id)
          ? { from: i + 1, bp: 0 }
          : { from: off.from, bp: off.bp + bpOf(id) }
        if (off.bp > best.bp) {
          best = { ...off, to: i + 1 }
        }
      })
      return best
    }
    const holding = new Map<string, WalkLoop[]>()
    const apart = new Map<WalkLoop, WalkLoop[]>()
    // the shorter come last, so are known by the time a longer one asks
    for (const loop of loops.toReversed()) {
      const shared = new Map<WalkLoop, number>()
      for (const id of new Set(loop.nodes)) {
        for (const other of holding.get(id) ?? []) {
          shared.set(other, (shared.get(other) ?? 0) + bpOf(id))
        }
        pushTo(holding, id, loop)
      }
      const shortest = loop.under.at(-1)
      const [longest] = [
        ...[...shared.keys()]
          .filter(other => 2 * shared.get(other)! >= other.bp)
          .map(({ nodes }) => ({ nodes, own: true })),
        ...(shortest ? [{ nodes: shortest.nodes, own: false }] : []),
      ]
        .map(({ nodes, own }) => ({ own, ...stretchOff(loop.nodes, nodes) }))
        .sort((p, q) => q.bp - p.bp)
      if (longest && longest.bp > 0) {
        const { from, to, own } = longest
        const nodes = loop.nodes.slice(from, to)
        const within = new Set(nodes)
        const replaced = loop.replaced && {
          ...loop.replaced,
          part: true as const,
        }
        const rest = loop.nodes.filter(id => !within.has(id))
        const lengths = [loop, ...loop.under].map(run => {
          const others = run.nodes.filter(id => !within.has(id))
          return {
            least: total(others, 'least'),
            most: total(others, 'most'),
          }
        })
        apart.set(loop, [
          {
            ...loop,
            nodes,
            bp: longest.bp,
            least: total(nodes, 'least'),
            most: total(nodes, 'most'),
            drawn: within,
            replaced,
          },
          ...(own || rest.length === 0
            ? []
            : [
                {
                  ...loop,
                  nodes: rest,
                  bp: loop.bp - longest.bp,
                  least: minOf(lengths.map(l => l.least)),
                  most: maxOf(lengths.map(l => l.most)),
                  drawn: new Set([...loop.drawn].filter(id => !within.has(id))),
                  replaced,
                },
              ]),
        ])
      }
    }
    return apart
  })
}

// Two lengths as one span, their unit said once where they share it
const BP_PER_UNIT: Record<string, number> = { bp: 1, kb: 1000, Mb: 1_000_000 }

// A length in a unit, rounded to d decimals, as a whole count of the last
const scaledTo = (bp: number, per: number, d: number) =>
  Math.round((bp * 10 ** d) / per)

// The fewest decimals, at most down to 1 bp, at which two lengths in one unit
// are written apart by within half of how far apart they are
function spanDecimals(least: number, most: number, per: number) {
  const spread = most - least
  const finest = Math.round(Math.log10(per))
  const shownAt = (d: number) =>
    ((scaledTo(most, per, d) - scaledTo(least, per, d)) / 10 ** d) * per
  return (
    Array.from({ length: finest + 1 }, (_, d) => d).find(
      d => Math.abs(shownAt(d) - spread) <= spread / 2,
    ) ?? finest
  )
}

// What a host says of a graph with Graph.walkOverlaps
export function walkOverlapsText({
  walks,
  largestBp,
}: NonNullable<Graph['walkOverlaps']>) {
  const [cross, them] =
    walks === 1 ? ['walk crosses', 'it'] : ['walks cross', 'them']
  return `${groupDigits(walks)} ${cross} links whose segments overlap by up to ${formatBp(largestBp)}, so lengths and positions along ${them} count the shared sequence twice`
}

export function formatBpSpan(least: number, most: number) {
  const low = formatBp(least)
  const high = formatBp(most)
  const [lowValue = '', lowUnit = ''] = low.split(' ')
  const [highValue = '', highUnit = ''] = high.split(' ')
  const per = BP_PER_UNIT[highUnit] ?? 1
  const spread = most - least
  const shown = (Number(highValue) - Number(lowValue)) * per
  const decimals = spanDecimals(least, most, per)
  const fixed = (bp: number) =>
    (scaledTo(bp, per, decimals) / 10 ** decimals).toFixed(decimals)
  return low === high
    ? high
    : lowUnit !== highUnit
      ? `${low}\u2013${high}`
      : Math.abs(shown - spread) <= spread / 2
        ? `${lowValue}\u2013${high}`
        : fixed(least) === fixed(most)
          ? `${fixed(most)} ${highUnit}`
          : `${fixed(least)}\u2013${fixed(most)} ${highUnit}`
}

export interface LoopNames {
  field: RowField
  max: number
  // liftedLabelsOf's: a lifted walk with a label is named by it
  labels?: ReadonlyMap<string, string>
}

const foldsSeveral = (walk: GraphPath) => (walk.count ?? 1) > 1

const FIELD_PLURALS: Record<RowField, string> = {
  walk: 'walks',
  sample: 'samples',
  haplotype: 'haplotypes',
}

// What a loop's names may write, longest first: the names of the walks
// stepping on exactly its nodes, then the first `max` of them and how many
// more, then how many there are. A thread folding several walks, and a walk
// whose own loop the loop draws over, take no name: they are counted as
// similar, as each steps on nodes of its own
const valuesOf = (
  walks: readonly GraphPath[],
  field: RowField,
  labels?: ReadonlyMap<string, string>,
) =>
  walks.flatMap(walk =>
    walkNamesOf(walk)
      .map(
        name =>
          liftedLabelOf(labels, name) ??
          String(
            rowValue(
              name === walk.name ? walk : { name, nodeIds: [] },
              field,
            ) ?? '',
          ),
      )
      .filter(value => value !== ''),
  )

// The values of a row field of the walks stepping on exactly a loop's nodes,
// each once, a thread folding several walks left out
export const loopNamesOf = (
  loop: WalkLoop,
  field: RowField,
  labels?: ReadonlyMap<string, string>,
) => [
  ...new Set(
    valuesOf(
      loop.walks.filter(w => !foldsSeveral(w)),
      field,
      labels,
    ),
  ),
]

export function loopNameTexts(
  loop: WalkLoop,
  { field, max, labels }: LoopNames,
) {
  const names = loopNamesOf(loop, field, labels)
  const nearWalks = [...loop.walks.filter(foldsSeveral), ...loop.similar]
  const unlisted = nearWalks.reduce(
    (sum, walk) =>
      sum + Math.max(0, (walk.count ?? 1) - walkNamesOf(walk).length),
    0,
  )
  const near =
    new Set(
      valuesOf(nearWalks, field, labels).filter(
        value => !names.includes(value),
      ),
    ).size + unlisted
  const similar = near > 0 ? ` +${near} similar` : ''
  const first = (k: number) =>
    `${names.slice(0, k).join(', ')}${names.length > k ? ` +${names.length - k}` : ''}${similar}`
  return names.length === 0
    ? []
    : [
        ...(names.length <= max ? [first(names.length)] : [first(max)]),
        ...(names.length > 1
          ? [`${names.length} ${FIELD_PLURALS[field]}${similar}`]
          : []),
      ]
}

const distance = (a: NodeSegment, b: NodeSegment) =>
  Math.hypot(a.x - b.x, a.y - b.y)

// how near a point comes to either end of a line
const gapToEnds = (p: NodeSegment, line: readonly NodeSegment[]) =>
  Math.min(distance(p, line[0] ?? p), distance(p, line.at(-1) ?? p))

// A loop's nodes as one line, each read from its end nearer the line so far,
// the first from its end farther from the second, and where along the line
// each node ends; none where a node has no position
function loopLine(
  nodes: readonly string[],
  positions: Record<string, NodeSegment[]>,
) {
  const lines = nodes.map(id => positions[id] ?? [])
  const line: NodeSegment[] = []
  const ends: number[] = []
  let walked = 0
  lines.forEach((own, k) => {
    const first = own[0]
    const last = own.at(-1)
    const next = lines[k + 1] ?? []
    const before = line.at(-1)
    const reversed =
      first && last
        ? before
          ? distance(before, last) < distance(before, first)
          : next.length > 0 && gapToEnds(first, next) < gapToEnds(last, next)
        : false
    for (let i = 0; i < own.length; i++) {
      const point = own[reversed ? own.length - 1 - i : i]!
      const prior = line.at(-1)
      walked += prior ? distance(prior, point) : 0
      line.push(point)
    }
    ends.push(walked)
  })
  return lines.every(own => own.length > 0) ? { line, ends } : undefined
}

interface LoopLine {
  loop: WalkLoop
  line: NodeSegment[]
  ends: number[]
}

const loopLinesCache = weakMemo<
  Record<string, NodeSegment[]>,
  { whole: LoopLine; parts: LoopLine[] }[]
>()

// What a length must know of the drawing: whether a box covers ink other
// than what `own` claims, exon outlines among it, and how wide a set of nodes
// is drawn
export interface LengthInk {
  under: (box: Box, own: (piece: InkOwner) => boolean) => boolean
  widest: (nodes: readonly string[]) => number
}

const noInk = () => false

// Whether a line runs under a box once: one unbroken stretch of it meets the
// box, no longer inside it than a straight line across it, so it does not
// turn back under it
function runsUnderOnce(line: readonly Point[], box: Box) {
  let stretches = 0
  let inside = false
  let length = 0
  line.forEach((b, k) => {
    const a = line[k - 1]
    const within = a ? segmentInBox(a, b, box) : undefined
    stretches += within && !inside ? 1 : 0
    inside = !!within
    length +=
      within && a
        ? (within[1] - within[0]) * Math.hypot(b.x - a.x, b.y - a.y)
        : 0
  })
  return (
    stretches === 1 && length <= Math.hypot(box.x1 - box.x0, box.y1 - box.y0)
  )
}

// Each loop's length. Where some node of it is drawn, its bp at the
// reference's px a bp comes to SMALL_SITE_PX, as a site's bp must to be
// drawn, and the loop is drawn long enough to hold it, it may stand at its
// spots along the loop whose box covers no ink but the loop's own, its stroke
// running under the box once and on past it at both ends (placeSizeLabels).
// The loop's own ink is that of the walks' loops it writes the length of and
// of their links
export function loopLabelCandidates({
  loops,
  apart,
  edges,
  nodePositions,
  nodeHaplotypes,
  nodeNames,
  folded,
  pxPerBp,
  ink,
  lengths,
  names: walkNames,
  colorOf,
  hiddenBelowBp = 0,
  axis,
  translateX,
  translateY,
  width,
  height,
}: Pick<
  SizeLabelArgs,
  | 'nodePositions'
  | 'nodeHaplotypes'
  | 'nodeNames'
  | 'hiddenBelowBp'
  | 'axis'
  | 'translateX'
  | 'translateY'
  | 'width'
  | 'height'
> & {
  loops: readonly WalkLoop[]
  // what loopsApart cuts some of them down to
  apart?: ReadonlyMap<WalkLoop, readonly WalkLoop[]>
  edges: readonly Pick<GraphEdge, 'from' | 'to'>[]
  folded: ReadonlySet<string> | undefined
  pxPerBp: number
  ink: LengthInk
  // whether lengths are written; where not, a loop writes its haplotypes alone
  lengths: boolean
  // where stated, a loop writes the names of its walks before its length
  names?: LoopNames
  // the colour labels.loops.encoding.color gives a loop naming its walks
  colorOf?: (loop: WalkLoop) => number | undefined
}) {
  const { scaleX, scaleY } = axis
  const lineOf = (loop: WalkLoop) => {
    const drawn = loopLine(loop.nodes, nodePositions)
    return drawn ? { loop, ...drawn } : undefined
  }
  const drawnLines = loopLinesCache(nodePositions, [loops, apart], () =>
    loops.flatMap(loop => {
      const whole = lineOf(loop)
      const parts = (apart?.get(loop) ?? []).map(lineOf)
      return whole
        ? [{ whole, parts: parts.flatMap(part => (part ? [part] : [])) }]
        : []
    }),
  )
  const screen = ({ x, y }: Point) => ({
    x: x * scaleX + translateX,
    y: y * scaleY + translateY,
  })
  const pane = { width, height }
  const seen = new Map<string, number>()
  const candidates: SizeLabelCandidate[] = []
  const asDrawn = drawnLines.flatMap(({ whole, parts }) => {
    const [stretch] = parts
    return stretch &&
      stretch.loop.bp * pxPerBp >= SMALL_SITE_PX &&
      oneSpot(screen(stretch.line[0]!), screen(stretch.line.at(-1)!))
      ? parts
      : [whole]
  })
  for (const { loop, line, ends } of asDrawn) {
    // a loop's haplotypes are its nodes' where they all have the same ones, as the
    // nodes of one insertion do; a loop through nodes of several has none
    const [held, ...others] = loop.nodes.map(id => nodeHaplotypes?.get(id))
    const haplotypes =
      held &&
      others.every(
        other =>
          other?.size === held.size && [...other].every(name => held.has(name)),
      )
        ? held.size
        : undefined
    const names = new Set(loop.nodes.map(id => nodeNames?.get(id)))
    const [named] = names.size === 1 ? names : []
    const says = lengths
      ? ownSequenceTexts(
          formatBpSpan(loop.least, loop.most),
          loop.replaced,
          hiddenBelowBp,
        )
      : []
    const sized = lengths ? wordings(says, haplotypes) : countAlone(haplotypes)
    const [fullest] = sized
    const nameTexts = walkNames ? loopNameTexts(loop, walkNames) : []
    const written: Wording[] =
      nameTexts.length > 0
        ? nameTexts.map(said =>
            fullest
              ? { ...fullest, text: `${said} · ${fullest.text}` }
              : { text: said },
          )
        : fullest === undefined || named === undefined
          ? sized
          : [{ ...fullest, text: `${fullest.text} · ${named}` }, ...sized]
    const halfW = minOf(written.map(wordingHalfWidth))
    const spots = LOOP_SPOTS.map(fraction =>
      screen(polylinePointAt(line, fraction)),
    ).filter(p => onPane(p, pane))
    const [middle] = spots
    const color = nameTexts.length > 0 ? colorOf?.(loop) : undefined
    if (middle && written.length > 0) {
      const total = ends.at(-1) ?? 0
      const middleNode =
        loop.nodes[ends.findIndex(end => end >= total / 2)] ?? loop.nodes[0]!
      const pair = `${loop.nodes[0]}>${loop.nodes.at(-1)}`
      const copy = seen.get(pair) ?? 0
      seen.set(pair, copy + 1)
      const key = `loop:${pair}${copy ? `#${copy}` : ''}`
      const label = {
        key,
        node: middleNode,
        ...(color === undefined ? {} : { color }),
      }
      const { drawn } = loop
      const own = ({ node, edge }: InkOwner) =>
        node !== undefined
          ? drawn.has(node)
          : edge !== undefined &&
            (drawn.has(edges[edge]?.from ?? '') ||
              drawn.has(edges[edge]?.to ?? ''))
      const onScreen = line.map(screen)
      const ownHalf = ink.widest(loop.nodes)
      const shows =
        loop.bp * pxPerBp >= SMALL_SITE_PX &&
        !loop.nodes.every(id => folded?.has(id))
      const along =
        shows &&
        polylinePx(line, scaleX, scaleY) >= (halfW * 2) / MAX_LOOP_OVERHANG
          ? written.flatMap(wording =>
              spots
                .map(at => spotOf(wording, label, at))
                .filter(
                  ({ box }) =>
                    insideFrame(box, pane) &&
                    runsOnPast(onScreen, box) &&
                    runsUnderOnce(onScreen, grown(box, ownHalf)),
                ),
            )
          : []
      candidates.push({
        id: key,
        kept: false,
        bp: loop.most,
        room: halfW,
        covers: new Set(loop.nodes),
        middle,
        along:
          along.length === 0 && shows && axis.pixelRows
            ? pastTip(written, label, onScreen, pane)
            : shows && standsInPlace(loop.replaced, hiddenBelowBp)
              ? [...along, ...offBend(written, label, onScreen, pane)]
              : shows && haplotypes !== undefined
                ? [
                    ...along.filter(saysHaplotypes),
                    ...offBend(written, label, onScreen, pane).filter(
                      saysHaplotypes,
                    ),
                    ...along.filter(spot => !saysHaplotypes(spot)),
                  ]
                : along,
        own,
        ...(shows && nameTexts.length > 0
          ? {
              beside: {
                node: middleNode,
                texts: written.map(({ text }) => text),
                ...(color === undefined ? {} : { color }),
                drawn,
                at: middle,
              },
            }
          : {}),
      })
    }
  }
  return candidates
}

// The reference bp each skip drawn as an arch leaves out, with how many haplotypes
// take it where haplotypesShown; a skip drawn as a plain link, too short to arch, has no
// midpoint and so no length
export function skipLabelCandidates({
  linkHaplotypes,
  lengths,
  skippedBp,
  midpoints,
  edges,
  axis,
  translateX,
  translateY,
  width,
  height,
}: Pick<
  SizeLabelArgs,
  'axis' | 'translateX' | 'translateY' | 'width' | 'height'
> & {
  linkHaplotypes: ReadonlyMap<number, number> | undefined
  // whether lengths are written; where not, a skip writes its haplotypes alone
  lengths: boolean
  skippedBp: ReadonlyMap<number, number>
  midpoints: ReadonlyMap<number, Point>
  edges: readonly Pick<GraphEdge, 'from'>[]
}) {
  const pane = { width, height }
  const candidates: SizeLabelCandidate[] = []
  for (const [edge, bp] of skippedBp) {
    const at = midpoints.get(edge)
    const from = edges[edge]?.from
    const middle = at && {
      x: at.x * axis.scaleX + translateX,
      y: at.y * axis.scaleY + translateY,
    }
    const haplotypes = linkHaplotypes?.get(edge)
    const says: Wording[] = lengths
      ? wordings(skipTexts(bp), haplotypes)
      : countAlone(haplotypes)
    if (
      middle &&
      from !== undefined &&
      bp > 0 &&
      says.length > 0 &&
      onPane(middle, pane)
    ) {
      const label = {
        key: `skip:${edge}`,
        node: from,
      }
      candidates.push({
        id: label.key,
        kept: false,
        bp,
        room: minOf(says.map(wordingHalfWidth)),
        middle,
        along: says
          .map(wording => spotOf(wording, label, middle))
          .filter(({ box }) => insideFrame(box, pane)),
        own: piece => piece.edge === edge,
      })
    }
  }
  return candidates
}

// What two blocks drawn in swapped order say, with the haplotypes that read
// them so where the graph's walks tell
export const SWAP_LABEL = 'swapped'
export const swapCarriedText = (haplotypes: number) =>
  `${SWAP_LABEL}, ${carriedText(haplotypes)}`
// how far over the higher of the two arches the label's middle stands
const SWAP_LABEL_RISE_PX = 9

// how far over its rail a label's middle stands
const RAIL_LABEL_RISE_PX = 9
// how far past a loop's side the box of a label beside it starts
const LOOP_LABEL_BESIDE_PX = 6
// how far off a loop's highest or lowest point the middle of one over or under it
// stands, clear of the band drawn there
const LOOP_LABEL_OFF_PX = 16

// A loop on screen: its sides, and its highest and lowest y
interface ScreenLoop {
  lo: Point
  hi: Point
  tops: readonly [number, number]
}

// Where a label `half` as wide as its box may stand round a loop: past its right
// or left side, level with its middle or a little off that, then over or under it
const spotsRound = ({ lo, hi, tops }: ScreenLoop, half: number) => [
  ...[0, RAIL_LABEL_RISE_PX, -RAIL_LABEL_RISE_PX].flatMap(rise => [
    { x: hi.x + half + LOOP_LABEL_BESIDE_PX, y: hi.y - rise },
    { x: lo.x - half - LOOP_LABEL_BESIDE_PX, y: lo.y - rise },
  ]),
  ...tops.map((y, k) => ({
    x: (lo.x + hi.x) / 2,
    y: y + (k ? 1 : -1) * LOOP_LABEL_OFF_PX,
  })),
]

// One label for each pair of skips over two swapped blocks (GraphEdge.swapped):
// between the two arches and clear of the higher, else on one of them, as a
// skip's length is, else beside the loop a bent layout draws the blocks as,
// whose nodes lie between the arches
export function swapLabelCandidates({
  midpoints,
  loops,
  edges,
  counts = true,
  axis,
  translateX,
  translateY,
  width,
  height,
}: Pick<
  SizeLabelArgs,
  'axis' | 'translateX' | 'translateY' | 'width' | 'height'
> & {
  midpoints: ReadonlyMap<number, Point>
  // the loop the two blocks are drawn as (`swapLoops`), by link over either
  loops?: ReadonlyMap<
    number,
    { loop: readonly [number, number]; ends: readonly [Point, Point] }
  >
  edges: readonly Pick<GraphEdge, 'from' | 'swapped'>[]
  counts?: boolean
}) {
  const pane = { width, height }
  const pairs = new Map<string, number[]>()
  for (const edge of midpoints.keys()) {
    const blocks = edges[edge]?.swapped
    if (blocks) {
      const key = `${blocks.refName}:${blocks.start}-${blocks.middle}-${blocks.end}`
      pairs.set(key, [...(pairs.get(key) ?? []), edge])
    }
  }
  const screen = ({ x, y }: Point) => ({
    x: x * axis.scaleX + translateX,
    y: y * axis.scaleY + translateY,
  })
  return [...pairs].flatMap(([key, links]): SizeLabelCandidate[] => {
    const tops = links.map(edge => screen(midpoints.get(edge)!))
    const middle = {
      x: tops.reduce((sum, p) => sum + p.x, 0) / tops.length,
      y: tops.reduce((least, p) => Math.min(least, p.y), Infinity),
    }
    if (!onPane(middle, pane)) {
      return []
    }
    const { start, end, swapping } = edges[links[0]!]!.swapped!
    const text =
      counts && swapping !== undefined ? swapCarriedText(swapping) : SWAP_LABEL
    const label = { key: `swap:${key}`, node: edges[links[0]!]!.from }
    const xs = tops.map(p => p.x)
    // an arch others take to lack its block is a deletion's too, so the name
    // does not stand on it
    const onArch = links
      .flatMap((edge, k) => (edges[edge]!.swapped!.shared ? [] : [tops[k]!]))
      .sort((a, b) => a.x - b.x)
    const drawn = loops?.get(links[0]!)
    const round = drawn && {
      lo: screen(drawn.ends[0]),
      hi: screen(drawn.ends[1]),
      tops: [
        drawn.loop[0] * axis.scaleY + translateY,
        drawn.loop[1] * axis.scaleY + translateY,
      ] as const,
    }
    const spotsFor = (half: number) => [
      { x: middle.x, y: middle.y - SWAP_LABEL_RISE_PX },
      ...onArch,
      ...(round ? spotsRound(round, half) : []),
    ]
    return [
      {
        id: label.key,
        kept: false,
        bp: end - start,
        spanPx:
          xs.reduce((a, b) => Math.max(a, b), -Infinity) -
          xs.reduce((a, b) => Math.min(a, b), Infinity),
        room: labelHalfWidth(text),
        middle,
        // the count where it has room, else the word alone
        along: [...new Set([text, SWAP_LABEL])]
          .flatMap(words => {
            const half = labelHalfWidth(words)
            return spotsFor(half).map(at => ({
              label: { ...label, text: words, ...at },
              box: labelBox(half, at.x, at.y),
            }))
          })
          .filter(({ box }) => insideFrame(box, pane)),
        own: piece => piece.edge !== undefined && links.includes(piece.edge),
      },
    ]
  })
}

// Where along its line, from its foot, an open skip's label may stand, as
// shares of what the line has over
const OPEN_SKIP_SPOTS = [0, 0.25, 0.5, 0.75, 1]
// the line shows this far before its label
const OPEN_SKIP_LEAD_PX = 16
// how far off its line a label beside it stands: clear of the tip's arms, and
// no further, as past a line beside it it would name that one
const OPEN_SKIP_OFF_PX = 6
// a line shorter than this on screen takes no label
const OPEN_SKIP_MIN_PX = 24

// Where `text` may stand for an open skip that leaves the reference at `foot` and
// is drawn along `line`, the first choice first: on the line where the line shows either side of it,
// beside it, or before its foot, level with it
function openSkipSpots(line: Point[], foot: Point, long: number, text: string) {
  const halfW = labelHalfWidth(text)
  const lead = OPEN_SKIP_LEAD_PX + halfW
  const free = long - 2 * lead
  const on =
    free < 0
      ? []
      : OPEN_SKIP_SPOTS.map(share =>
          polylinePointAt(line, (lead + share * free) / long),
        )
  // from the middle of a box to its edge the way (x, y) points
  const reach = (x: number, y: number) =>
    Math.abs(x) * halfW + Math.abs(y) * LABEL_HALF_HEIGHT
  const beside = OPEN_SKIP_SPOTS.flatMap(share => {
    const a = polylinePointAt(line, Math.max(0, share - 0.1))
    const b = polylinePointAt(line, Math.min(1, share + 0.1))
    const run = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const [x, y] = [(b.y - a.y) / run, (a.x - b.x) / run]
    const at = polylinePointAt(line, share)
    const off = reach(x, y) + OPEN_SKIP_OFF_PX
    return [off, -off].map(by => ({ x: at.x + x * by, y: at.y + y * by }))
  })
  // level with the line, clear of the rise to it from its foot
  const from = line[0]!
  const past = polylinePointAt(line, 0.2)
  const run = Math.hypot(past.x - from.x, past.y - from.y) || 1
  const [x, y] = [(past.x - from.x) / run, (past.y - from.y) / run]
  const rise = Math.max(0, (from.x - foot.x) * x + (from.y - foot.y) * y)
  const back = rise + reach(x, y) + LABEL_GAP_PX
  const before = { x: from.x - x * back, y: from.y - y * back }
  return [...on, ...beside, before].map(at => ({
    text,
    x: at.x,
    y: at.y,
    box: labelBox(halfW, at.x, at.y),
  }))
}

// What each deletion that runs past the window skips, all of it, written on its
// line just past its foot: in the middle it would read as the length of the
// line. Where the words fit nowhere, the length alone, as a closed skip writes
// it. The longest first
export function openSkipLabelCandidates({
  skips,
  nodeHaplotypes,
  nodePositions,
  axis,
  translateX,
  translateY,
  width,
  height,
}: Pick<
  SizeLabelArgs,
  | 'nodePositions'
  | 'nodeHaplotypes'
  | 'axis'
  | 'translateX'
  | 'translateY'
  | 'width'
  | 'height'
> & { skips: readonly Pick<OpenSkip, 'node' | 'foot' | 'towards' | 'bp'>[] }) {
  const pane = { width, height }
  const screen = (p: Point) => ({
    x: p.x * axis.scaleX + translateX,
    y: p.y * axis.scaleY + translateY,
  })
  return skips
    .toSorted((a, b) => b.bp - a.bp || compareIds(a.node, b.node))
    .flatMap(({ node, foot, towards, bp }) => {
      const onScreen = (nodePositions[node] ?? []).map(screen)
      const met = foot && nodePositions[foot.node]
      const leaves = foot?.side === 'end' ? met?.at(-1) : met?.[0]
      const line = towards === 'start' ? onScreen.toReversed() : onScreen
      const long = polylinePx(line, 1, 1)
      return line.length < 2 || long < OPEN_SKIP_MIN_PX
        ? []
        : [
            {
              node,
              along: wordings(skipTexts(bp), nodeHaplotypes?.get(node)?.size)
                .filter(({ second }) => second === undefined)
                .flatMap(({ text, haplotypes }) =>
                  openSkipSpots(
                    line,
                    leaves ? screen(leaves) : line[0]!,
                    long,
                    text,
                  ).map(spot => ({
                    ...spot,
                    ...(haplotypes === undefined ? {} : { haplotypes }),
                  })),
                )
                .filter(({ box }) => insideFrame(box, pane))
                .map(({ box, ...at }) => ({
                  label: { key: `open-skip:${node}`, node, ...at },
                  box,
                })),
            },
          ]
    })
}

// Each open skip's label at the first of its spots that is free and covers no
// ink but its own line's
export const placeOpenSkipLabels = (
  candidates: ReturnType<typeof openSkipLabelCandidates>,
  take: TakeBox,
  under: LengthInk['under'] = noInk,
) =>
  candidates.flatMap(({ node, along }) => {
    const spot = along.find(
      ({ box }) => !under(box, piece => piece.node === node) && take(box),
    )
    return spot ? [spot.label] : []
  })

// What a drawn inversion says: `inversion, 1 of 8 hap.`, the haplotypes shown
// that carry it of those shown, the reference's aside
export const inversionLabelText = (haplotypes: number, of: number) =>
  `inversion, ${groupDigits(haplotypes)} of ${groupDigits(of)} hap.`

// What a rail with no count to give says
export const INVERSION_LABEL = 'inversion'
// and one whose links' haplotypes are known but not how many are shown
export const inversionCarriedText = (haplotypes: number) =>
  `inversion, ${carriedText(haplotypes)}`
// and how far past the rail's end the box of one beside it starts: before the
// end where that is free, since a box holds some 15 px more than its text at each
// side and the name stood 21 px off its arrow at fly chr3L:19.47 Mb
const RAIL_LABEL_BESIDE_PX = [-6, 6]
// how far under a word an arch's top, or a rail, is read as what the word names,
// and how far past a rail's end a word's middle is still read of it
const ARCH_NAMED_PX = 20
// how far a rail's name stands from a line that comes down over it
const RAIL_LINE_CLEAR_PX = 4
const RAIL_NAMED_PX = 70

// The stretches of a rail from `lo` to `hi` over which none of the lines stands
// where a name of so many `rows` would, in px across, the longest first
function clearGaps(
  lo: Point,
  hi: Point,
  lines: readonly (readonly Point[])[],
  rows: number,
) {
  const top =
    Math.min(lo.y, hi.y) - 2 * RAIL_LABEL_RISE_PX - (rows - 1) * LABEL_HEIGHT_PX
  const foot = Math.max(lo.y, hi.y)
  const taken: { from: number; to: number }[] = []
  for (const line of lines) {
    line.forEach((b, i) => {
      const a = line[i - 1]
      if (a && Math.max(a.y, b.y) > top && Math.min(a.y, b.y) < foot) {
        // the part of the segment between the two heights
        const at = (y: number) =>
          a.y === b.y
            ? undefined
            : a.x +
              ((b.x - a.x) *
                (Math.min(Math.max(y, Math.min(a.y, b.y)), Math.max(a.y, b.y)) -
                  a.y)) /
                (b.y - a.y)
        const xs = [at(top) ?? a.x, at(foot) ?? b.x]
        taken.push({
          from: Math.min(xs[0]!, xs[1]!) - RAIL_LINE_CLEAR_PX,
          to: Math.max(xs[0]!, xs[1]!) + RAIL_LINE_CLEAR_PX,
        })
      }
    })
  }
  const gaps: { from: number; to: number }[] = []
  let from = lo.x
  for (const { from: start, to } of [
    ...taken.toSorted((a, b) => a.from - b.from),
    { from: hi.x, to: hi.x },
  ]) {
    const end = Math.min(start, hi.x)
    if (end > from) {
      gaps.push({ from, to: end })
    }
    from = Math.max(from, to)
  }
  return gaps.toSorted((a, b) => b.to - b.from - (a.to - a.from))
}

// A label over the middle of each turn's rail (`turnMidpoints`), which the
// links over one stretch share. It gives the count, `inversion, 1 of 8 hap.`,
// where a fold reports one inversion over the stretch with both its links
// drawn and the rail shares reference with no other; else the word alone,
// since a count beside one of two rails that overlap could be read of either.
// A rail that runs off the pane is named over the part in view. It says the length
// of its whole stretch, `inversion, 10.9 Mb`, as a skip's label does, also where
// only part of it is drawn. Ranked by that length, as a skip's is, where known
export function inversionLabelCandidates({
  turns,
  edges,
  axis,
  translateX,
  translateY,
  width,
  height,
  carried,
  readers,
  stretchBp,
  of: shown,
  counts = true,
  arches,
  lines: overRails = [],
}: Pick<
  SizeLabelArgs,
  'axis' | 'translateX' | 'translateY' | 'width' | 'height'
> & {
  turns: ReadonlyMap<
    number,
    // `loop`, the highest and lowest y of it, where the links close a loop in
    // place of lying under a rail
    Point & {
      shared?: boolean
      loop?: readonly [number, number]
      ends?: readonly [Point, Point]
    }
  >
  edges: readonly Pick<GraphEdge, 'from' | 'inversion'>[]
  // each turning link's haplotypes, and whether it is the link into its
  // stretch, where the graph's walks say
  carried?: (edge: number) => { into: boolean; haplotypes?: number } | undefined
  // by turning link, how many haplotypes read the stretch it turns backwards
  // (`backwardsReaders`), which a count is held to
  readers?: ReadonlyMap<number, number>
  // by turning link, the bp of the stretch it turns
  stretchBp?: ReadonlyMap<number, number>
  // how many haplotypes, the reference's aside, have a walk across the
  // stretch, where the host knows and the rail draws no event's two links
  of?: number
  // labels.lengths.show: false writes no number on the drawing, and a rail
  // is named by the word alone
  counts?: boolean
  // the tops of the skips' arches, which a label beside its rail stands over
  // none of: over one, as at dog chrX:42 Mb, it named the arch an inversion
  arches?: Iterable<Point>
  // the lines that come down over a rail, in px, which a name over it stands
  // clear of
  lines?: readonly (readonly Point[])[]
}) {
  const pane = { width, height }
  const tops = [...(arches ?? [])].map(p => ({
    x: p.x * axis.scaleX + translateX,
    y: p.y * axis.scaleY + translateY,
  }))
  const overArch = ({ x0, x1, y1 }: Box) =>
    tops.some(p => p.x > x0 && p.x < x1 && p.y > y1 && p.y < y1 + ARCH_NAMED_PX)
  // the links of each rail, which lie on one line and so share a middle
  const rails = new Map<string, number[]>()
  for (const [edge, at] of turns) {
    const key = `${Math.round(at.x * axis.scaleX)},${Math.round(at.y * axis.scaleY)}`
    const links = rails.get(key)
    if (links) {
      links.push(edge)
    } else {
      rails.set(key, [edge])
    }
  }
  const lines = [...rails.values()].flatMap(links => {
    const { ends } = turns.get(links[0]!)!
    return ends
      ? [
          {
            links,
            from: Math.min(ends[0].x, ends[1].x) * axis.scaleX + translateX,
            to: Math.max(ends[0].x, ends[1].x) * axis.scaleX + translateX,
            y: ends[0].y * axis.scaleY + translateY,
          },
        ]
      : []
  })
  // whether the rail a label is read of, the nearest under it, is that of `links`:
  // at chr16:70-74 Mb a length of 16.6 kb stood over an arrow of 4.3 Mb
  const readOf = (links: readonly number[], { x0, x1, y1 }: Box) => {
    const under = lines.filter(
      line =>
        line.from - RAIL_NAMED_PX < (x0 + x1) / 2 &&
        line.to + RAIL_NAMED_PX > (x0 + x1) / 2 &&
        line.y > y1 - 2 &&
        line.y < y1 + ARCH_NAMED_PX,
    )
    const own = under.find(line => line.links === links)
    return under.every(line => line === own || (own && line.y > own.y + 1))
  }
  const candidates: SizeLabelCandidate[] = []
  for (const links of rails.values()) {
    const first = links[0]!
    const at = turns.get(first)!
    const [a, b] = (at.ends ?? [at, at]).map(p => ({
      x: p.x * axis.scaleX + translateX,
      y: p.y * axis.scaleY + translateY,
    }))
    const [from, to] = a!.x <= b!.x ? [a!, b!] : [b!, a!]
    const offPane = !at.loop && (from.x < 0 || to.x > width)
    const alongRail = (x: number) => ({
      x,
      y: from.y + ((to.y - from.y) * (x - from.x)) / (to.x - from.x || 1),
    })
    // the rail's ends, or where it leaves the pane
    const lo = offPane && from.x < 0 ? alongRail(0) : from
    const hi = offPane && to.x > width ? alongRail(width) : to
    const rail = offPane
      ? { x: (lo.x + hi.x) / 2, y: (lo.y + hi.y) / 2 }
      : {
          x: at.x * axis.scaleX + translateX,
          y: at.y * axis.scaleY + translateY,
        }
    if (lo.x > hi.x || !onPane(rail, pane)) {
      continue
    }
    const events = new Set(
      links.flatMap(edge => edges[edge]?.inversion?.event ?? []),
    )
    const of = (into: boolean) =>
      links.find(edge => edges[edge]?.inversion?.into === into)
    const into = of(true)
    const out = of(false)
    const named =
      counts &&
      !at.shared &&
      events.size === 1 &&
      into !== undefined &&
      out !== undefined
        ? edges[into]!.inversion
        : undefined
    // the haplotypes that take a link into the stretch, a link to a piece at its
    // breakpoint too, or out of it where none into it is drawn
    const takes = links.flatMap(
      edge => carried?.(edge) ?? edges[edge]?.inversion ?? [],
    )
    const sum = (side: boolean) =>
      takes
        .filter(t => t.into === side)
        .reduce((n, t) => n + (t.haplotypes ?? 0), 0)
    // a count only where as many read the stretch backwards as take the links
    // into it, or those out of it, since a contig may break inside. More read it
    // so where their inversion has other ends, 33 of rice's 47 at chr6:15.00 Mb
    // where 4 take the links, and fewer where the link is taken from its other
    // end too, 204 at chr5:70.64 Mb of the hosted HPRC graph where 348 take it, or
    // a contig is stored against the reference
    const taking = [sum(true), sum(false)]
    const read = links.flatMap(edge => readers?.get(edge) ?? [])[0]
    const agreed = taking.find(n => n === read) ?? 0
    const carrying =
      at.shared || !counts ? 0 : readers ? agreed : taking[0]! || taking[1]!
    // of how many only where one event is drawn whole, or the host counts the
    // haplotypes across the stretch: a link's carriers are not an event's, so a
    // rail whose links name one event but draw one link does not count them of
    // that event's crossing, which at chr17:19.1 Mb read "22 of 336" by a link
    // taken by 22 where the event counts 1 of 336
    const across = named ? named.of : shown
    const counted =
      carrying === 0
        ? INVERSION_LABEL
        : across !== undefined && across >= carrying
          ? inversionLabelText(carrying, across)
          : inversionCarriedText(carrying)
    const stretches = new Set(links.flatMap(edge => stretchBp?.get(edge) ?? []))
    const [stretch] = stretches
    // two inversions drawn on one spot have no one length, and a turn with no link
    // back, as one of 57 kb in human chr7:69 Mb, says only where one end of it is
    const bp =
      counts && links.length > 1 && stretches.size === 1 ? stretch : undefined
    const sized =
      bp === undefined ? INVERSION_LABEL : `${INVERSION_LABEL}, ${formatBp(bp)}`
    const text = counted.replace(INVERSION_LABEL, sized)
    const halfW = labelHalfWidth(text)
    const middle = { x: rail.x, y: rail.y - RAIL_LABEL_RISE_PX }
    const alongRailAbove = (x: number) => ({
      x,
      y: alongRail(x).y - RAIL_LABEL_RISE_PX,
    })
    // over the rail's middle, else over a quarter of it, else past an end of
    // it, where a short rail leaves no room over it
    const over = (t: number) => ({
      x: lo.x + (hi.x - lo.x) * t,
      y: lo.y + (hi.y - lo.y) * t - RAIL_LABEL_RISE_PX,
    })
    const above = [middle, over(1 / 4), over(3 / 4)]
    // where a name wide as `half` on each side, of so many rows, stands over a
    // stretch of it that no other line comes down over: the middle of each with
    // room for one, the longest first, then either end of each
    const gaps = [1, 2].map(rows => clearGaps(lo, hi, overRails, rows))
    const inGap = (half: number, rows = 1) => {
      const wide = gaps[rows - 1]!.filter(gap => gap.to - gap.from >= 2 * half)
      return [
        ...wide.map(gap => (gap.from + gap.to) / 2),
        ...wide.flatMap(gap => [gap.from + half, gap.to - half]),
      ].map(alongRailAbove)
    }
    // the count on a line of its own, over the arrow, where the two lines fit
    // and the one does not
    const count = text.slice(sized.length + 2)
    const inTwo = (name: string, rest: string) => {
      const half = Math.max(labelHalfWidth(name), labelHalfWidth(rest))
      return rest === ''
        ? []
        : inGap(half, 2).map(spot => ({
            label: {
              ...label,
              text: name,
              x: spot.x,
              y: spot.y - LABEL_HEIGHT_PX,
            },
            second: {
              ...label,
              key: `${label.key} second`,
              text: rest,
              ...spot,
            },
            box: {
              ...labelBox(half, spot.x, spot.y),
              y0: labelBox(0, 0, spot.y - LABEL_HEIGHT_PX).y0,
            },
            beside: false,
          }))
    }
    // a length has more places to stand before the word goes without it
    const between = [3, 5, 1, 7].map(eighth => over(eighth / 8))
    // past an end of it: at the height the others stand, clear of the band, or
    // level with a loop's middle, which can hang on either side of the band
    const round = at.loop && {
      lo,
      hi,
      tops: [
        at.loop[0] * axis.scaleY + translateY,
        at.loop[1] * axis.scaleY + translateY,
      ] as const,
    }
    const spotsFor = (half: number, overRail: readonly Point[]) => [
      ...overRail,
      ...(round
        ? spotsRound(round, half)
        : RAIL_LABEL_BESIDE_PX.flatMap(gap => [
            { x: hi.x + half + gap, y: hi.y - RAIL_LABEL_RISE_PX },
            { x: lo.x - half - gap, y: lo.y - RAIL_LABEL_RISE_PX },
          ])),
    ]
    // the word alone may stand over the tip of another rail on this one's line,
    // which it names as truly: at whole dog chrX four lie in 30 px, and none had
    // a name
    const onLine = new Set(
      [...rails.values()].flatMap(others => {
        const other = turns.get(others[0]!)!
        return Math.abs((other.y - at.y) * axis.scaleY) < 1 ? others : []
      }),
    )
    const label = {
      key: `inversion:${named ? named.event : `rail:${first}`}`,
      node: edges[into ?? first]!.from,
      text,
    }
    candidates.push({
      id: label.key,
      kept: false,
      bp: named?.bp ?? stretch ?? 0,
      // of the whole rail, past the pane too: the longer of two that both cross it
      // lies over the other, and only its name has room
      spanPx: Math.hypot(to.x - from.x, to.y - from.y),
      room: halfW,
      middle,
      // the length and the count where they have room, on one line or two, else
      // the length, so too, else the word alone, as between the arches at
      // arabidopsis Chr1:19.4-19.8 Mb. One that runs off the pane is named over the part in view or nowhere: beside
      // it, at RHD, the name stood over sequence that is not turned
      along: [...new Set([text, sized, INVERSION_LABEL])]
        .flatMap((words, i) => {
          // the count on a line of its own before the name goes without it, and
          // so the length: at chr16:32.29 Mb one of 609 kb was named with none
          const twoLines =
            words === INVERSION_LABEL && bp !== undefined
              ? inTwo(INVERSION_LABEL, formatBp(bp))
              : i === 1
                ? inTwo(sized, count)
                : []
          const half = labelHalfWidth(words)
          const overIt = offPane
            ? inGap(half)
            : words === INVERSION_LABEL
              ? above
              : [...inGap(half), ...above, ...between]
          const spots = offPane ? overIt : spotsFor(half, overIt)
          return [
            ...twoLines,
            ...spots.map((spot, k) => ({
              label: { ...label, text: words, ...spot },
              box: labelBox(half, spot.x, spot.y),
              beside: k >= overIt.length,
            })),
          ]
        })
        .filter(
          ({ label: { text: words }, box, beside, ...spot }) =>
            insideFrame(box, pane) &&
            !(beside && overArch(box)) &&
            // the word alone is true of any arrow it could be read of, and its
            // length, on the line under it too, of its own
            ((words === INVERSION_LABEL && !('second' in spot)) ||
              readOf(links, box)),
        )
        .map(({ beside: _, ...spot }) => spot),
      own: piece =>
        piece.edge !== undefined &&
        (links.includes(piece.edge) ||
          (text === INVERSION_LABEL && onLine.has(piece.edge))),
    })
  }
  return candidates
}

// How many gene names may stand apart from their pins on leaders, by the
// pane's area
export function geneLeaderBudget(width: number, height: number) {
  return Math.max(
    MIN_GENE_LEADERS,
    Math.floor((width * height) / PX_PER_GENE_LEADER),
  )
}

// A length placed, and the point it names, its node's middle
export interface PlacedLength {
  label: GraphLabel
  second?: GraphLabel
  middle: Point
}

const gapBetween = (a: Box, b: Box) =>
  Math.hypot(
    Math.max(0, a.x0 - b.x1, b.x0 - a.x1),
    Math.max(0, a.y0 - b.y1, b.y0 - a.y1),
  )

// Each candidate, in the order given, at the first of its spots along its
// node or loop that is free, covers no ink `under` finds but that of the
// nodes it names, and stands no nearer than a line to the same text, as
// nearer the two read as one length written twice; where no spot along its
// mark is free, it is not written. Nodes whose middles lie on one spot, or on
// a spot a length already names, take one length between them, and a node a
// written loop length runs along writes none
export function placeSizeLabels(
  candidates: readonly SizeLabelCandidate[],
  take: TakeBox,
  under: LengthInk['under'] = noInk,
) {
  const lengths: PlacedLength[] = []
  const covered = new Set<string>()
  const named = (spot: Point) =>
    lengths.some(({ middle }) => oneSpot(middle, spot))
  const apart = ({ label, box }: { label: GraphLabel; box: Box }) =>
    lengths.every(
      other =>
        other.label.text !== label.text ||
        gapBetween(
          box,
          labelBox(labelHalfWidth(label.text), other.label.x, other.label.y),
        ) >= LABEL_HEIGHT_PX,
    )
  for (const candidate of candidates) {
    const spot =
      covered.has(candidate.id) || named(candidate.middle)
        ? undefined
        : candidate.along.find(
            s => apart(s) && !under(s.box, candidate.own) && take(s.box),
          )
    if (spot) {
      lengths.push({
        label: spot.label,
        ...(spot.second ? { second: spot.second } : {}),
        middle: candidate.middle,
      })
      for (const node of candidate.covers ?? []) {
        covered.add(node)
      }
    }
  }
  return lengths
}

export function unlabelledPlaceholders(
  candidates: SizeLabelCandidate[],
  labels: GraphLabel[],
  nodeLengths: Map<string, number>,
) {
  const labelled = new Set(labels.map(l => l.node))
  let count = 0
  let smallest = Infinity
  let largest = 0
  for (const { id, kept } of candidates) {
    if (kept && !labelled.has(id)) {
      const bp = nodeLengths.get(id)!
      count++
      smallest = Math.min(smallest, bp)
      largest = Math.max(largest, bp)
    }
  }
  return count > 0 ? { count, smallest, largest } : undefined
}

export type UnlabelledPlaceholders = NonNullable<
  ReturnType<typeof unlabelledPlaceholders>
>
