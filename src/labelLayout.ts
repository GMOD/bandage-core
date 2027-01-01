import { isBackbone, readsAsReference } from './anchoredNodes'
import { deletionEdges } from './deletionEdges'
import {
  inkUnderBox,
  piecesUnderBox,
  skipMidpoints,
  turnMidpoints,
  inkCoverUnderBox,
  widestStroke,
} from './drawnInk'
import { EXON_RIM_PX, exonInkPx } from './genes/exonOutline'
import { namedGenePins } from './genes/geneNames'
import { GENE_WHOLE, namedExon } from './genes/genePins'
import { soleRowValues } from './grammar/fields'
import { cssAbgr } from './grammar/scale'
import {
  LABEL_DEFAULTS,
  inversionLabelCandidates,
  loopLabelCandidates,
  loopNamesOf,
  geneLeaderBudget,
  placeSizeLabels,
  rowLabelBox,
  lengthsParted,
  sizeLabelCandidates,
  skipLabelCandidates,
  swapLabelCandidates,
  unlabelledPlaceholders,
  loopsApart,
  walkLoops,
  openSkipLabelCandidates,
  placeOpenSkipLabels,
} from './graphLabels'
import { HALO_FACTOR } from './halo'
import { inversionLoops, steppedInversions, swapLoops } from './inversionLoops'
import { keyColumnBox } from './keyColumn'
import { polylineSlice } from './layout/mergeRuns'
import { openSkips } from './layout/openSkips'
import { referencePxPerBpAt } from './levelOfDetail'
import { nameChipBox, nameChipHalfWidth } from './nodeNames'
import { linkHaplotypes } from './nodeWidths'
import {
  LABEL_CHAR_PX,
  LABEL_PAD,
  LABEL_PX,
  ROW_PX,
  UNFIT,
  crosses,
  grown,
  labelWidth,
  occupancy,
  overlaps,
  placeLabels,
} from './overlayLabels'
import {
  drawnReferenceSpan,
  placeReferenceTicks,
  referenceTickPoints,
  tickInterval,
} from './referenceTicks'
import { replacedReference } from './replacedReference'
import { backwardsReaders, stretchLengths } from './turnedStretches'
import { compareIds } from './util/canonicalOrder'
import { distanceToSegment } from './util/geometry'
import { pushTo } from './util/groups'
import { otherNodeUnderBox, segmentInBox } from './util/hitDetection'
import { weakMemo } from './util/weakMemo'
import { skipCourses, skipsPastPane } from './viewEdges'
import { MAX_ZOOM } from './zoomLimits'

import type { BubbleHalo } from './bubbles/bubbleHalos'
import type { SkipGraph } from './deletionEdges'
import type { Frame, InkBatch, InkCover, Piece } from './drawnInk'
import type { NamedGenePin } from './genes/geneNames'
import type { GeneModel, GenePin } from './genes/genePins'
import type { GraphSpec, NodeEncoding } from './grammar/spec'
import type {
  GraphLabel,
  LengthInk,
  LoopBeside,
  SizeLabelCandidate,
  WalkLoop,
  NodeKinds,
  UnlabelledPlaceholders,
  LabelledHaplotypes,
} from './graphLabels'
import type { Fold } from './levelOfDetail'
import type { NodeName } from './nodeNames'
import type {
  Box,
  LabelCandidate,
  Leader,
  PlacedLabel,
  TakeBox,
} from './overlayLabels'
import type { PassLabelItem } from './passLabels'
import type { ReferenceTick } from './referenceTicks'
import type {
  AlleleDeletion,
  Graph,
  GraphEdge,
  GraphNode,
  NodeSegment,
} from './types'
import type { AxisScale } from './util/geometry'
import type { EdgeTip } from './viewEdges'

export { HALO_FACTOR } from './halo'
export { LEGEND_INSET_PX } from './keyColumn'
// Each turning link's haplotypes and whether it is the link into its stretch,
// the one that arrives at a node read against the reference
function turnCarried(
  graph: Pick<Graph, 'edges' | 'nodes' | 'paths' | 'threadFold'>,
) {
  let nodeById: Map<string, GraphNode> | undefined
  return (index: number) => {
    const edge = graph.edges[index]
    const haplotypes = edge && linkHaplotypes(edge, graph)
    nodeById ??= new Map(graph.nodes.map(n => [n.id, n]))
    const to = edge && nodeById.get(edge.to)
    return edge && haplotypes && to && isBackbone(to)
      ? { into: !readsAsReference(to, edge.toStrand), haplotypes }
      : undefined
  }
}

const GENE_PIN_DROP_PX = 18
// a pin's name may share its reach with one other's, one above the line and
// one below; a length, which stands on its mark, with none
const NAME_LANES = 2
const LENGTH_LANES = 1
// how far apart two names side by side in a row stand, chip to chip: two
// characters, as the bold italic capitals of a gene's name draw wider than
// LABEL_CHAR_PX and fill most of their chips' pads, and names a space apart
// read as one
const NAME_GAP_PX = 2 * LABEL_CHAR_PX
const ROOM_CELL_PX = 64
const cellOf = (v: number) => Math.floor(v / ROOM_CELL_PX)
// what a gene's name pays, in px of leader, to keep off the ink it would
// cover: a skip's arch as a node, an inversion's arrow as far as it can, a thread parting from its reference any
// way, threads along it and a plain link a short way
const INK_COST: Record<InkCover, number> = {
  none: 0,
  link: 20,
  along: 40,
  parting: 1e6,
  rail: 1e6,
  skip: UNFIT,
}
const LENGTH_DISPLACED_COST = 200
// what the name of a gene on a loop pays for a leader over the reference, past
// which it would stand among the reference's own names: any move it may make
const OVER_REFERENCE_COST = 1e6
// what the name of a gene on a loop pays to lie across the loop's own line,
// which runs through its words
const ON_LOOP_COST = 400
const LEADER_GRAZE_PX = 2
// how far apart the places are at which a leader is looked under
const LEADER_STEP_PX = 6
// how far inside the end of a gene's box its name's leader stops
const LEADER_INSET_PX = 4
// a gene's name drops a row or two rather than vanish under a bubble's
const GENE_STACK = 2
// how many rows off a name on a loop, which has other loops about it, may stand
// where it finds no place nearer
const LOOP_GENE_REACH = 7
// structural variants inside one array sit side by side at a zoom that shows
// the array, and each name is worth a row of its own
const BUBBLE_STACK = 3
// what a bubble's chip pays to stand on the drawing, over any move it may make,
// so it does only where every spot near its own is taken or on it
const BUBBLE_INK_COST = 400
// how far sideways a bubble's chip may move off its middle for a clear spot
const BUBBLE_SLIDE_PX = 60
// a chip's baseline this far down is the highest it sits whole in the pane
const TOPMOST_BASELINE = LABEL_PX + LABEL_PAD

export interface LabelLayoutSource {
  paneWidth: number
  canvasHeight: number
  axisScale: AxisScale
  translateX: number
  translateY: number
  contigThickness: number
  // the key's, whose column down the right edge no label enters
  legendSize: { width: number; height: number }
  // where stated, the boxes the key and its controls lie in over the drawing,
  // keyCornerBox's under legend.placement 'corner', which no label enters in
  // place of the key's column
  keyBoxes?: readonly Box[]
  // the band along the top a reference strip draws in
  referenceStripZonePx?: number
  drawnRowLabels: { label: string; y: number }[]
  bubbleHalos: BubbleHalo[]
  genePins: GenePin[]
  // the lifted walks' names, whose own copies of genes are named
  liftedWalks?: readonly string[]
  // their walks[].labels, liftedLabelsOf's, which those copies and a loop's
  // walks are named by
  liftedLabels?: ReadonlyMap<string, string>
  highlighted?: Highlighted
  poppedFrom?: { label: string }
  nodePositions?: Record<string, NodeSegment[]>
  // false where the drawing is not the canvas's nodes (the tube map), so a
  // length label would sit on a box's tubes rather than beside a node
  labelsNodeSizes: boolean
  // whether each skip writes how much it skips, and has a tip where it runs out
  // of the pane, for a host that writes no other length while walks are lifted:
  // the lifted strands run along it as wide as sequence, and the label says it
  // is none. Unset is labelsNodeSizes
  labelsSkips?: boolean
  // the lengths written on the drawing: labelledNodeLengths
  nodeLengths: Map<string, number>
  // the haplotypes each says walk it: labelledHaplotypes' nodes
  nodeHaplotypes?: LabelledHaplotypes['nodes']
  // named sites' chips by node id, siteChip's, each tried after the length
  // before the length alone
  nodeNames?: ReadonlyMap<string, string>
  // labelledHaplotypes' links
  linkHaplotypes?: ReadonlyMap<number, number>
  // labels.nodes.field's names, nodeNames', each on its node or not written
  named?: readonly NodeName[]
  // the drawn nodes by id, which says which are placeholders
  nodeById: NodeKinds | undefined
  // the graph whose walks' loops write their lengths
  graph:
    | Pick<Graph, 'nodes' | 'paths' | 'edges' | 'threadFold' | 'pathVisits'>
    | undefined
  // the spec's labels: labels.loops.show false writes no loop's length, and
  // labels.lengths.show false no skip's or loop's but its share
  labels?: GraphSpec['labels']
  // what the pane paints, which a length keeps off, read only where a length
  // asks; none writes no loop's length, and keeps other lengths off the
  // nodes at the contig thickness
  drawnInk: InkBatch | undefined
  alleleDeletions: AlleleDeletion[]
  positionsVersion: number
  // the names of lifted walks' passes: passLabelCandidates
  passLabels?: LabelCandidate<PassLabelItem>[]
  // RenderBatch.collapsed's nodes, which carry no label
  folded: ReadonlySet<string> | undefined
  // the bp RenderBatch.collapsed's sites are under (levelOfDetail's
  // foldedUnderBp), as the key says: a length off the reference counts less
  // reference than that in its place as none
  foldedUnderBp?: number
  // RenderBatch.collapsed's skipAlleles, each labelled as a skip is
  skipAlleles?: Fold['skipAlleles']
  // the spec's node colour, as resolved, whose field a loop naming its walks
  // by the same field is named in the colour of, where its value is in the
  // scale's domain
  nodeColor?: NodeEncoding['color']
  // the spec's axis, whose `ticks` mark reference coordinates along the
  // reference's own nodes: unset where `nodePositions` is not what the pane
  // draws, as under a tube map
  axis?: GraphSpec['axis']
  // the stretch of the reference the drawing is of, which an unstated tick
  // interval is chosen for: the reference's drawn extent where unset
  tickRegion?: { start: number; end: number }
  // bp a px of the genome browser's ruler the drawing sits under, whose
  // labels the ticks' follow: the region over the pane's width where unset
  rulerBpPerPx?: number
}

// where a small variant's tick stands, its foot just above its nodes
export interface BubbleTick {
  item: BubbleHalo
  x: number
  y: number
}

export interface Highlighted {
  genes?: readonly string[]
  regions?: readonly Pick<GeneModel, 'refName' | 'start' | 'end'>[]
}

export interface LabelLayout {
  bubbles: PlacedLabel<BubbleHalo>[]
  ticks: BubbleTick[]
  genes: PlacedLabel<NamedGenePin>[]
  passes: PlacedLabel<PassLabelItem>[]
  names: PlacedNodeName[]
  sizes: GraphLabel[]
  // the tips of the skips whose lines run out of the pane
  edgeTips?: EdgeTip[]
  // loops naming their walks beside them, where nothing along them was free
  loopNames: PlacedLabel<LoopBeside>[]
  // axis.ticks: coordinates along the reference, none unless it shows them
  referenceTicks?: ReferenceTick[]
  // the placeholders on the pane left without a length, which the key counts
  unlabelled?: UnlabelledPlaceholders
  genesNamed?: GenesNamed
}

export interface GenesNamed {
  named: number
  of: number
  // of those left unnamed, how many a deeper zoom names: the room test's,
  // known before any name is placed
  deeper: number
}

function amountOf(bp: number, digits = 1) {
  const [per, unit] =
    bp >= 999_500 ? [1_000_000, 'Mb'] : bp >= 999.5 ? [1000, 'kb'] : [1, 'bp']
  return { value: +(bp / per).toFixed(per === 1 ? 0 : digits), unit }
}

// A gene's name on the drawing stands on a pale backing with no frame,
// so gold stays the exons' alone
export const GENE_LABEL_STYLE = { backing: '#fff', backingOpacity: 0.85 }

// How much of a gene the drawing holds, when that is under GENE_WHOLE of it,
// each amount in its own unit and a unit they share said once: `35 of 132.8
// kb`, `8.2 kb of 1.4 Mb`, for a host's hover; the label says only the name. Where one decimal reads the two alike it gives more,
// `1.35 of 1.38 Mb`, and a held bp count rounding up to the whole is given one
// less. On the reference that is the drawn backbone's share, on a haplotype's
// own contig its walk records' share
export function geneCoverageNote(pin: GenePin) {
  const length = pin.gene.end - pin.gene.start
  const heldBp = pin.covered * length
  const apart = [1, 2, 3]
    .map(digits => ({
      held: amountOf(heldBp, digits),
      whole: amountOf(length, digits),
    }))
    .find(
      ({ held, whole }) =>
        held.value !== whole.value || held.unit !== whole.unit,
    ) ?? {
    held: { value: Math.ceil(length) - 1, unit: 'bp' },
    whole: amountOf(length),
  }
  const { held, whole } = apart
  return pin.covered >= GENE_WHOLE
    ? undefined
    : held.unit === whole.unit
      ? `${held.value} of ${whole.value} ${whole.unit}`
      : `${held.value} ${held.unit} of ${whole.value} ${whole.unit}`
}

type Screen = (p: { x: number; y: number }) => { x: number; y: number }

// The point of a gene's drawn stretch inside `shown`, a box in pane px,
// nearest `at` in pane px, in layout units
function nearestShownPoint(
  pin: GenePin,
  positions: Record<string, NodeSegment[]>,
  screen: Screen,
  shown: Box,
  at: { x: number; y: number },
) {
  let best: { point: NodeSegment; distance: number } | undefined
  for (const { nodeId, from, to } of pin.body) {
    const line = polylineSlice(positions[nodeId] ?? [], from, to)
    const points = line.length === 1 ? [line[0]!, line[0]!] : line
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i]!
      const b = points[i + 1]!
      const sa = screen(a)
      const sb = screen(b)
      const inside = segmentInBox(sa, sb, shown)
      if (inside) {
        const dx = sb.x - sa.x
        const dy = sb.y - sa.y
        const length2 = dx * dx + dy * dy
        const toward =
          length2 > 0
            ? ((at.x - sa.x) * dx + (at.y - sa.y) * dy) / length2
            : inside[0]
        const t = Math.min(inside[1], Math.max(inside[0], toward))
        const distance = Math.hypot(sa.x + t * dx - at.x, sa.y + t * dy - at.y)
        if (!best || distance < best.distance) {
          best = {
            point: { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) },
            distance,
          }
        }
      }
    }
  }
  return best?.point
}

// The middle of what `shown`, a box in pane px, holds of an exon, where it holds
// any: `whole`, the exon's own, where it holds all of it
function middleInView(
  stretches: readonly (readonly NodeSegment[])[],
  screen: Screen,
  shown: Box,
  whole?: NodeSegment,
) {
  const parts = stretches.flatMap(line =>
    line.slice(1).flatMap((b, i) => {
      const a = line[i]!
      const [sa, sb] = [screen(a), screen(b)]
      const inside = segmentInBox(sa, sb, shown)
      return inside
        ? [
            {
              a,
              b,
              inside,
              px:
                (inside[1] - inside[0]) * Math.hypot(sb.x - sa.x, sb.y - sa.y),
            },
          ]
        : []
    }),
  )
  const segments = stretches.reduce((sum, line) => sum + line.length - 1, 0)
  if (
    whole &&
    parts.length === segments &&
    parts.every(({ inside: [from, to] }) => from === 0 && to === 1)
  ) {
    return whole
  }
  let left = parts.reduce((sum, { px }) => sum + px, 0) / 2
  const part = parts.find(({ px }, i) => {
    const here = left <= px || i === parts.length - 1
    left -= here ? 0 : px
    return here
  })
  if (!part) {
    return undefined
  }
  const { a, b, inside, px } = part
  const t = inside[0] + (px > 0 ? left / px : 0) * (inside[1] - inside[0])
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
}

// Where a gene's name is pinned on a pane that shows `shown`, a box in pane px:
// on the exon namedExon picks of those the pane shows any of, at the middle of
// what it shows, so a gene running off the pane is named amid what is in view and
// not at the edge. Where the pane shows no exon, at the pin, or the point of the
// gene's drawn stretch nearest it; nowhere where the pane shows nothing of the
// gene, as where the cut runs past the view or under the key
function shownPin(
  pin: GenePin,
  positions: Record<string, NodeSegment[]>,
  screen: Screen,
  shown: Box,
) {
  const at = screen(pin.at)
  const pinned =
    at.x >= shown.x0 && at.x <= shown.x1 && at.y >= shown.y0 && at.y <= shown.y1
  const exon = pin.drawnExons
    ? namedExon(
        pin.drawnExons.flatMap(e => {
          const point = middleInView(e.stretches, screen, shown, e.at)
          return point ? [{ ...e, point }] : []
        }),
      )?.point
    : pinned
      ? undefined
      : nearestTo(
          at,
          pin.exonsByNode.flatMap(e =>
            e.stretches.flatMap(
              stretch => middleInView([stretch], screen, shown) ?? [],
            ),
          ),
          screen,
        )
  const point =
    exon ??
    (pinned ? pin.at : nearestShownPoint(pin, positions, screen, shown, at))
  return (
    point && {
      at: point,
      pinned,
      onExon: !!exon || (pinned && pin.exonsByNode.length > 0),
    }
  )
}

function nearestTo(at: Point, points: readonly NodeSegment[], screen: Screen) {
  const off = (p: NodeSegment) => {
    const { x, y } = screen(p)
    return Math.hypot(x - at.x, y - at.y)
  }
  return points.reduce<NodeSegment | undefined>(
    (best, p) => (best && off(best) <= off(p) ? best : p),
    undefined,
  )
}

// how far in from the pane's side a gene's name stands at the least
const NAME_INSET_PX = 6

// Exon outlines crowd a zoomed-out reference line, so they are held in cells
// fine enough that a name a row off the line meets none of them
const EXON_CELL_PX = 8

// Each exon outline's stretches as pieces on screen, reaching `reach` past
// their centreline
function exonPieces(
  pins: GenePin[],
  screen: Screen,
  reach: (nodeId: string) => number,
  shows: (nodeId: string) => boolean = () => true,
): Piece[] {
  return pins.flatMap(pin =>
    pin.exonsByNode
      .filter(({ nodeId }) => shows(nodeId))
      .flatMap(({ nodeId, stretches }) => {
        const halfWidth = reach(nodeId)
        return stretches.flatMap(stretch => {
          const points = stretch.map(screen)
          return points.slice(1).map((b, k) => ({
            a: points[k]!,
            b,
            halfWidth,
            exon: nodeId,
          }))
        })
      }),
  )
}

// A gene's exon outlines as pieces on screen, each reaching as far past its
// centreline as exonStretches draws it, for geneLeader to end on: the node's
// halfWidthPx, or the lift's lanes where wider, and the outline's rim
export function exonOutlinePieces(
  pin: GenePin,
  screen: Screen,
  halfWidthPx: (nodeId: string) => number,
  lift?: Parameters<typeof exonInkPx>[1],
  folded: ReadonlySet<string> = new Set(),
) {
  const inkPx = exonInkPx(halfWidthPx, lift)
  return exonPieces(
    [pin],
    screen,
    nodeId => inkPx(nodeId) / 2 + EXON_RIM_PX,
    nodeId => !folded.has(nodeId),
  )
}

// A gene's label is its name, and on a site how many haplotypes have it there:
// how much of it the drawing holds is a fact of the cut, not of the gene, and
// goes in the hover (geneCoverageNote)
export function geneLabelText({ name, note = '' }: NamedGenePin) {
  return `${name}${note}`
}

// The name of each gene namedGenePins names, worded by geneLabelText, under its
// pin, or above it where the gene's node runs on under the pin or the spots
// under it are taken, in byRank's order; on the reference, where besideExon says. A name over another node reads as that
// node's, and over an exon outline hides it, so it moves: down or up a row, or
// sideways, never further than its stack reaches, and is not drawn where it
// finds no spot there or labelsWithRoom leaves it no room. It may cover the
// gene's own stretch of reference only where no exon is outlined. It pays
// INK_COST to cover links and threads, or ON_LOOP_COST the loop it is on, and its leader passes under no other
// name and crosses as few leaders as it can. A gene whose pin the pane does not
// show is pinned where shownPin finds it, not `pinned` at its own, and one the
// pane shows nothing of is not named.
export function geneLabelCandidates(
  pins: GenePin[],
  screen: Screen,
  contigThickness: number,
  otherNodeUnder: (box: Box, own: (nodeId: string) => boolean) => boolean,
  inkUnder: (box: Box, refName: string) => InkCover,
  shown: { box: Box; positions: Record<string, NodeSegment[]> },
  liftedWalks: readonly string[] = [],
  rank: GeneRank = {},
  labels?: ReadonlyMap<string, string>,
  referenceUnder: (box: Box) => boolean = () => false,
) {
  const ink = contigThickness / 2
  const rim = ink + EXON_RIM_PX
  const exonUnder = piecesUnderBox(
    exonPieces(pins, screen, () => rim),
    shown.box,
    EXON_CELL_PX,
  )
  const placed = byRank(namedGenePins(pins, liftedWalks, labels), rank).flatMap(
    gene => {
      const at = shownPin(gene.pin, shown.positions, screen, shown.box)
      return at ? [{ gene, ...at }] : []
    },
  )
  // where the pane shows some gene's exon, one with exons and none in view is not
  // named: its name on the plain reference reads as that of the exons near by
  const exonShown = placed.some(({ onExon }) => onExon)
  return placed
    .filter(
      ({ gene: { pin }, onExon }) =>
        onExon || !exonShown || !!pin.onSite || pin.gene.exons.length === 0,
    )
    .map(({ gene, at, pinned }) => ({
      named: { ...gene, pin: { ...gene.pin, at } },
      pinned,
    }))
    .map(({ named, pinned }) => {
      const { pin } = named
      const { x, y } = screen(pin.at)
      const outline = exonPieces([pin], screen, () => rim)
      const text = geneLabelText(named)
      const half = labelWidth(text) / 2
      const byEdge =
        x - half < shown.box.x0 + NAME_INSET_PX ||
        x + half > shown.box.x1 - NAME_INSET_PX
      const below = y + contigThickness + GENE_PIN_DROP_PX
      const above = y - contigThickness - GENE_PIN_DROP_PX + LABEL_PX
      return {
        item: named,
        pinned,
        x,
        y: below,
        flipY: above,
        text,
        ...(pin.onReference
          ? {
              first: (w: number) =>
                besideExon(x, { below, above }, w, shown.box),
            }
          : {}),
        stack: GENE_STACK,
        ...(pin.onSite ? { reach: LOOP_GENE_REACH } : {}),
        slide: half + (byEdge ? NAME_INSET_PX : 0),
        gap: NAME_GAP_PX,
        nearest: { x, y },
        near: true,
        leader: (lx: number, ly: number) =>
          geneLeader({ x: lx, y: ly }, { x, y }, contigThickness, outline),
        // flush with the pane's edge a name reads as cut off there, and a loop's
        // name across the reference from it as one on the reference
        cost: (box: Box, leader?: Leader) =>
          box.x0 < shown.box.x0 + NAME_INSET_PX ||
          box.x1 > shown.box.x1 - NAME_INSET_PX
            ? Infinity
            : otherNodeUnder(grown(box, ink), id => pin.nodeIds.has(id)) ||
                exonUnder(box, () => false)
              ? UNFIT
              : inkCost(inkUnder(box, pin.gene.refName), pin.onReference) +
                (pin.onSite && otherNodeUnder(box, () => false)
                  ? ON_LOOP_COST
                  : 0) +
                (pin.onSite &&
                leader &&
                crossesLine(leader, contigThickness, referenceUnder)
                  ? OVER_REFERENCE_COST
                  : 0),
      }
    })
}

// Where the name of a gene on the reference stands, first to last: straight under
// its exon, straight over it, then the same a row further out. Near the pane's
// side it stands in by as much as holds it whole, so for an edge it moves with
// the pan and not to another row
function besideExon(
  x: number,
  { below, above }: { below: number; above: number },
  w: number,
  shown: Box,
) {
  const inset = NAME_INSET_PX + w / 2
  const at = Math.max(shown.x0 + inset, Math.min(shown.x1 - inset, x))
  return Array.from({ length: GENE_STACK + 1 }, (_, row) => [
    { x: at, y: below + row * ROW_PX },
    { x: at, y: above - row * ROW_PX },
  ]).flat()
}

// Whether a leader runs over what `under` finds, short of `clear` px from where
// it ends
function crossesLine(
  { x1, y1, x2, y2 }: Leader,
  clear: number,
  under: (box: Box) => boolean,
) {
  const long = Math.hypot(x2 - x1, y2 - y1)
  const steps = Math.floor(Math.max(0, long - clear) / LEADER_STEP_PX)
  return Array.from({ length: steps }, (_, k) => k).some(k => {
    const t = (k * LEADER_STEP_PX) / long
    const [x, y] = [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]
    return under({ x0: x, x1: x, y0: y, y1: y + LEADER_STEP_PX })
  })
}

// A plain link under it is not in the way of a name on the reference: loops hang
// from it all along, and the name went from one side to the other as they moved
const inkCost = (cover: InkCover, onReference: boolean) =>
  onReference && cover === 'link' ? 0 : INK_COST[cover]

// A gene whose one exon is its whole span, as one annotated with no exons,
// outlines no exon structure and counts none
const drawnExonBp = ({ gene, covered }: GenePin) => {
  const [only, ...more] = gene.exons
  return only &&
    more.length === 0 &&
    only.start <= gene.start &&
    only.end >= gene.end
    ? 0
    : gene.exons.reduce((sum, { start, end }) => sum + end - start, 0) * covered
}

// Each label that stands for itself, from the deepest zoom at which `lanes`
// labels ranked above crowd it, so zooming in only adds labels; one no zoom
// parts from a label above joins its pile. Those with `from` past 1 show only
// deeper in
function labelsWithRoom<C>(
  ranked: readonly C[],
  { at, room, kept, lanes, parted }: RoomOf<C>,
  deepest: number,
) {
  const cells = new Map<string, Shown<C>[]>()
  let widest = 0
  const near = (p: Point, half: number) => {
    const reach = (half + widest) / Math.min(1, deepest)
    const found: { o: Shown<C>; needs: number }[] = []
    for (let cx = cellOf(p.x - reach); cx <= cellOf(p.x + reach); cx++) {
      for (let cy = cellOf(p.y - reach); cy <= cellOf(p.y + reach); cy++) {
        for (const o of cells.get(`${cx} ${cy}`) ?? []) {
          const needs = parted(p, half, o.at, o.room)
          if (needs > Math.min(1, deepest)) {
            found.push({ o, needs })
          }
        }
      }
    }
    return found
  }
  const leaders: Shown<C>[] = []
  for (const c of ranked) {
    const p = at(c)
    const half = room(c)
    const above = near(p, half)
    const always = kept(c)
    const pile = always ? undefined : above.find(({ needs }) => needs > deepest)
    if (pile) {
      pile.o.pile.push(c)
    } else {
      const shown = {
        c,
        at: p,
        room: half,
        from: always ? 0 : crowdedUpTo(above, lanes),
        pile: [],
      }
      leaders.push(shown)
      widest = Math.max(widest, half)
      pushTo(cells, `${cellOf(p.x)} ${cellOf(p.y)}`, shown)
    }
  }
  return leaders
}

// The genes on one point as one name, each in full: `C4A, C4B`, with the note
// they share after it
function pileOf(members: readonly NamedGenePin[]): NamedGenePin {
  const [first] = members
  const shared = members.every(({ note }) => note === first!.note)
  return {
    pin: first!.pin,
    name: members
      .map(m => (shared ? m.name : geneLabelText(m)))
      .toSorted(compareIds)
      .join(', '),
    ...(shared && first!.note !== undefined ? { note: first!.note } : {}),
  }
}

const roomNow = <C>(l: Shown<C>) => l.from <= 1

function crowdedUpTo(
  above: readonly { o: { from: number }; needs: number }[],
  lanes: number,
) {
  const spans = above
    .map(({ o, needs }) => ({ from: o.from, needs }))
    .filter(({ from, needs }) => needs > Math.max(1, from))
    .sort((a, b) => b.needs - a.needs)
  const crowded = spans.find(
    ({ needs }) =>
      spans.filter(s => s.from < needs && s.needs >= needs).length >= lanes,
  )
  return crowded?.needs ?? 0
}

interface RoomOf<C> {
  at: (c: C) => Point
  // half the label's width
  room: (c: C) => number
  kept: (c: C) => boolean
  lanes: number
  // the zoom past which a label at `p`, `half` wide each side, no longer
  // crowds one ranked above it at `q`
  parted: (p: Point, half: number, q: Point, otherHalf: number) => number
}

const partedByReach = (p: Point, half: number, q: Point) =>
  half / Math.hypot(p.x - q.x, p.y - q.y)

interface Shown<C> {
  c: C
  at: Point
  room: number
  from: number
  pile: C[]
}

export interface GeneRank {
  highlighted?: (gene: GeneModel) => boolean
  centre?: (refName: string) => number | undefined
}

// The same at every zoom and pan, so zooming in only adds names
function byRank(named: NamedGenePin[], rank: GeneRank) {
  const ranked = named.map(n => {
    const { gene } = n.pin
    const centre = rank.centre?.(gene.refName)
    return {
      n,
      highlighted: !!rank.highlighted?.(gene),
      off:
        centre === undefined
          ? Infinity
          : Math.abs((gene.start + gene.end) / 2 - centre),
      exon: drawnExonBp(n.pin),
      length: gene.end - gene.start,
    }
  })
  return ranked
    .sort(
      (a, b) =>
        Number(b.highlighted) - Number(a.highlighted) ||
        b.exon - a.exon ||
        b.length - a.length ||
        (a.off === b.off ? 0 : a.off < b.off ? -1 : 1) ||
        (a.n.name < b.n.name ? -1 : a.n.name > b.n.name ? 1 : 0),
    )
    .map(({ n }) => n)
}

interface Point {
  x: number
  y: number
}

const skippedCache = weakMemo<readonly GraphEdge[], Map<number, number>>()

// The bp each skip passes over by edge index, as deletionEdges measures it: at
// the visits the link joins, where the reference walks a node more than once
const skippedBpOf = (graph: SkipGraph) =>
  skippedCache(
    graph.edges,
    [graph.nodes],
    () => new Map(deletionEdges(graph).map(d => [d.edgeIndex, d.bp])),
  )

const centreCache = weakMemo<Record<string, NodeSegment[]>, Point>()

function layoutCentre(
  positions: Record<string, NodeSegment[]>,
  version: number,
) {
  return centreCache(positions, [version], () => {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const line of Object.values(positions)) {
      for (const { x, y } of line) {
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
    }
    return Number.isFinite(minX)
      ? { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
      : { x: 0, y: 0 }
  })
}

const backbones = weakMemo<readonly GraphNode[], ReadonlySet<string>>()
const backboneIds = (nodes: readonly GraphNode[]) =>
  backbones(
    nodes,
    [],
    () => new Set(nodes.filter(isBackbone).map(({ id }) => id)),
  )

const cutCentres = weakMemo<readonly GraphNode[], Map<string, number>>()

function cutCentresOf(nodes: readonly GraphNode[]) {
  return cutCentres(nodes, [], () => {
    const spans = new Map<string, { start: number; end: number }>()
    for (const node of nodes) {
      if (node.stable) {
        const { refName, start } = node.stable
        const span = spans.get(refName)
        spans.set(refName, {
          start: Math.min(span?.start ?? start, start),
          end: Math.max(span?.end ?? start, start + node.length),
        })
      }
    }
    return new Map(
      [...spans].map(([refName, { start, end }]) => [
        refName,
        (start + end) / 2,
      ]),
    )
  })
}

// The line from a gene's name to its pin, in screen px: where the gene's exon
// outlines reach within a name's drop of the pin, to the point of them
// nearest the name, so it stops at a ring and does not aim past it at a node
// beyond, else to the edge of the pin's node nearer the name; it leans where
// the name slid sideways
export function geneLeader(
  label: Point,
  pin: Point,
  contigThickness: number,
  outline: readonly Piece[] = [],
) {
  const below = label.y > pin.y
  const from = {
    x: label.x,
    y: below ? label.y - LABEL_PX - 2 : label.y + LABEL_PAD,
  }
  const end = nearestOnOutline(
    from,
    outline,
    ({ a, b, halfWidth }) =>
      distanceToSegment(pin.x, pin.y, a.x, a.y, b.x, b.y) <=
      halfWidth + GENE_PIN_DROP_PX,
  ) ?? {
    x: pin.x,
    y: pin.y + ((below ? 1 : -1) * contigThickness) / 2,
  }
  return { x1: from.x, y1: from.y, x2: end.x, y2: end.y }
}

// The point nearest `from` of an outline's `near` pieces, or their centreline's
// where `from` lies within one. A box ends flat, and the next gene's can start
// where it ends, so the point is straight out from the centreline, and
// LEADER_INSET_PX in from an end no other piece of the outline carries on from
function nearestOnOutline(
  from: Point,
  outline: readonly Piece[],
  near: (piece: Piece) => boolean,
) {
  const carriesOn = (k: number, p: Point) =>
    [outline[k - 1], outline[k + 1]].some(
      next =>
        next &&
        Math.min(
          Math.hypot(next.a.x - p.x, next.a.y - p.y),
          Math.hypot(next.b.x - p.x, next.b.y - p.y),
        ) <
          2 * LEADER_INSET_PX,
    )
  let best: { end: Point; past: number } | undefined
  for (const [k, piece] of outline.entries()) {
    if (!near(piece)) {
      continue
    }
    const { a, b, halfWidth } = piece
    const long = Math.hypot(b.x - a.x, b.y - a.y)
    const along =
      long === 0
        ? { x: 1, y: 0 }
        : { x: (b.x - a.x) / long, y: (b.y - a.y) / long }
    const inset = Math.min(LEADER_INSET_PX, long / 2)
    const at = Math.max(
      carriesOn(k, a) ? 0 : inset,
      Math.min(
        carriesOn(k, b) ? long : long - inset,
        (from.x - a.x) * along.x + (from.y - a.y) * along.y,
      ),
    )
    const on = { x: a.x + along.x * at, y: a.y + along.y * at }
    const off = (from.y - on.y) * along.x - (from.x - on.x) * along.y
    const out = Math.abs(off) > halfWidth ? Math.sign(off) * halfWidth : 0
    const end = { x: on.x - along.y * out, y: on.y + along.x * out }
    const past = Math.hypot(from.x - end.x, from.y - end.y)
    if (!best || past < best.past) {
      best = { end, past }
    }
  }
  return best?.end
}

function once<T>(make: () => T) {
  let made: { value: T } | undefined
  return () => (made ??= { value: make() }).value
}

// The ink a length reads: the strokes the batch paints, else the nodes at
// half the contig thickness, and the exon outlines round them, each reaching
// EXON_RIM_PX past its node's ink; the index built the first time a length
// asks
function lengthInk(
  batch: () => InkBatch | undefined,
  frame: Frame,
  screen: Screen,
  m: Pick<LabelLayoutSource, 'genePins' | 'folded' | 'contigThickness'>,
  otherNodeUnder: (box: Box, own: (nodeId: string) => boolean) => boolean,
): LengthInk {
  const ink = m.contigThickness / 2
  const strokes = once(() => {
    const drawn = batch()
    return drawn ? inkUnderBox(drawn, frame) : undefined
  })
  const widest = (nodes: readonly string[]) => {
    const drawn = batch()
    return drawn ? widestStroke(drawn, nodes) : ink
  }
  const exonUnder = once(() =>
    piecesUnderBox(
      exonPieces(
        m.genePins,
        screen,
        nodeId => widest([nodeId]) + EXON_RIM_PX,
        nodeId => !m.folded?.has(nodeId),
      ),
      { x0: 0, x1: frame.width, y0: 0, y1: frame.height },
      EXON_CELL_PX,
    ),
  )
  return {
    under: (box, own) => {
      const under = strokes()
      return (
        (under
          ? under(box, own)
          : otherNodeUnder(grown(box, ink), node => own({ node }))) ||
        exonUnder()(box, own)
      )
    },
    widest,
  }
}

function highlightedBy({ genes = [], regions = [] }: Highlighted = {}) {
  const named = new Set(genes)
  return (gene: GeneModel) =>
    named.has(gene.name) ||
    regions.some(
      r =>
        r.refName === gene.refName &&
        Math.min(r.end, gene.end) - Math.max(r.start, gene.start) >=
          (gene.end - gene.start) / 2,
    )
}

function byExtent<T>(items: T[], extent: (item: T) => number) {
  return [...items].sort((a, b) => extent(b) - extent(a))
}

// The order is what survives a crowd: the bubbles' names, the genes', a
// lifted walk's passes', then the lengths of nodes, loops and skips, the
// biggest event first, each on its mark or not at all
const LOOP_NAMES_MAX = 3

// The colour labels.loops.encoding.color gives a loop naming its walks: its
// value; or, by a field, unstated where the nodes are coloured by the field
// the loop names its walks by, the colour the nodes take whose only walkers
// share the one value of that field the loop's walks have, read off their
// drawn fills, a lifted walk's lane left out. None where the loop's walks
// have several values, the value is outside the scale's domain, or no node of
// the loop is coloured by that value alone
function loopColorOf(m: LabelLayoutSource) {
  const loops = m.labels?.loops
  const channel = loops?.encoding?.color
  const constant =
    channel?.value === undefined ? undefined : cssAbgr(channel.value)
  const nodesBy = m.nodeColor?.field
  const domain = m.nodeColor?.scale?.domain?.map(String)
  const field =
    channel?.field ??
    (channel === undefined && loops?.field === nodesBy
      ? loops?.field
      : undefined)
  const graph = m.graph
  return (loop: WalkLoop) => {
    const ink = field === undefined ? undefined : m.drawnInk
    const [value, ...others] =
      field === undefined ? [] : loopNamesOf(loop, field)
    const colors = new Set<number>()
    if (
      graph &&
      ink &&
      field !== undefined &&
      field === nodesBy &&
      value !== undefined &&
      others.length === 0 &&
      (domain === undefined || domain.includes(value))
    ) {
      const sole = soleRowValues(graph, field)
      for (const id of loop.drawn) {
        const { start, count } =
          sole.get(id) === value
            ? (ink.nodeStrokeRuns.get(id) ?? { start: 0, count: 0 })
            : { start: 0, count: 0 }
        for (const stroke of ink.nodeStrokes.slice(start, start + count)) {
          if (
            stroke.walk === undefined &&
            !stroke.faded &&
            !stroke.pale &&
            !stroke.placeholder &&
            !stroke.band &&
            stroke.tick === undefined
          ) {
            colors.add(stroke.color)
          }
        }
      }
    }
    const [color] = colors
    return constant ?? (colors.size === 1 ? color : undefined)
  }
}

export function layoutLabels(m: LabelLayoutSource): LabelLayout {
  const { paneWidth: width, canvasHeight: height, translateX, translateY } = m
  const { scaleX, scaleY } = m.axisScale
  const frame = { width, height }
  const screen = screenOf(m)
  const reserved: Box[] = m.drawnRowLabels.map(({ label, y }) =>
    rowLabelBox(label, y * scaleY + translateY),
  )
  const stripPx = m.referenceStripZonePx ?? 0
  if (stripPx > 0) {
    reserved.push({ x0: 0, x1: width, y0: 0, y1: stripPx })
  }
  for (const box of m.keyBoxes ?? [keyColumnBox(m)]) {
    reserved.push(box)
  }
  if (m.poppedFrom) {
    reserved.push({
      x0: 0,
      x1: 60 + m.poppedFrom.label.length * LABEL_CHAR_PX * 1.2,
      y0: 0,
      y1: 44,
    })
  }
  const take = occupancy(frame, reserved)
  const anyNodeUnder = otherNodeUnderBox(
    m.nodePositions ?? {},
    { scaleX, scaleY, translateX, translateY },
    m.positionsVersion,
  )
  const otherNodeUnder = (box: Box, own: (nodeId: string) => boolean) =>
    anyNodeUnder(box, under => own(under) || !!m.folded?.has(under))
  const pxPerBp =
    m.nodePositions && m.graph
      ? referencePxPerBpAt(
          m.graph.nodes,
          m.nodePositions,
          m.axisScale,
          m.positionsVersion,
        )
      : 0
  const hiddenBelowBp = m.graph?.threadFold?.belowBp ?? m.foldedUnderBp
  const sizeCandidates =
    m.nodePositions && m.labelsNodeSizes
      ? sizeLabelCandidates({
          nodePositions: m.nodePositions,
          nodeLengths: m.nodeLengths,
          nodeHaplotypes: m.nodeHaplotypes,
          nodeNames: m.nodeNames,
          nodeById: m.nodeById,
          replaced: m.graph && replacedReference(m.graph).nodes,
          hiddenBelowBp,
          alleleDeletions: m.alleleDeletions,
          axis: m.axisScale,
          translateX,
          translateY,
          width,
          height,
        }).filter(c => !m.folded?.has(c.id))
      : []
  const budget = geneLeaderBudget(width, height)
  const batch = once(() => m.drawnInk)
  const lengths = lengthInk(
    batch,
    { ...frame, translateX, translateY, scaleX, scaleY },
    screen,
    m,
    otherNodeUnder,
  )
  // asked for, the ticks stand before any other label, which keeps off them
  const referenceTicks = referenceTicksOf(m, take, lengths)
  const inkCover = once(() => {
    const drawn = batch()
    return (
      drawn &&
      inkCoverUnderBox(drawn, m.graph, {
        scaleX,
        scaleY,
        translateX,
        translateY,
      })
    )
  })
  const inkUnder = (box: Box, refName: string) =>
    inkCover()?.(box, refName) ?? 'none'
  const loops =
    m.nodePositions &&
    m.labelsNodeSizes &&
    m.graph &&
    m.labels?.loops?.show !== false
      ? walkLoops(m.graph)
      : []
  const loopField = m.labels?.loops?.field
  const loopCandidates =
    m.nodePositions && m.graph && loops.length > 0 && batch()
      ? loopLabelCandidates({
          loops,
          // one that names its walks says what they take in all
          apart: loopField ? undefined : loopsApart(loops, m.graph),
          edges: m.graph.edges,
          nodePositions: m.nodePositions,
          nodeHaplotypes: m.nodeHaplotypes,
          nodeNames: m.nodeNames,
          folded: m.folded,
          pxPerBp,
          ink: lengths,
          lengths: m.labels?.lengths?.show ?? LABEL_DEFAULTS.nodeLengths,
          names: loopField && {
            field: loopField,
            max: m.labels?.loops?.max ?? LOOP_NAMES_MAX,
            ...(m.liftedLabels ? { labels: m.liftedLabels } : {}),
          },
          colorOf: loopColorOf(m),
          hiddenBelowBp,
          axis: m.axisScale,
          translateX,
          translateY,
          width,
          height,
        })
      : []

  // On a row layout a bubble's name goes in the band above the top row, which
  // is the reference it varies, and stays at the pane's top edge once that row
  // scrolls out. Above its own nodes, a lower row's allele would put it on the
  // reference line.
  const onRows = m.drawnRowLabels.length > 0
  const rowsTop = onRows
    ? m.drawnRowLabels.reduce((least, r) => Math.min(least, r.y), Infinity)
    : Infinity
  const halo = m.contigThickness * HALO_FACTOR
  const above = (h: BubbleHalo, gap: number) => {
    const { x, y } = screen({
      x: h.labelAt.x,
      y: Math.min(h.labelAt.y, rowsTop),
    })
    const baseline = y - halo / 2 - gap
    return { x, y: onRows ? Math.max(baseline, TOPMOST_BASELINE) : baseline }
  }
  // the drawing's own name last: it says where the reader is, the others
  // what to open next
  const byBubble = byExtent(
    m.bubbleHalos.filter(h => !h.tick),
    h => (h.whole ? -1 : h.members),
  )
  const bubbles = placeLabels(
    byBubble.map(h => {
      const at = above(h, 6)
      return {
        item: h,
        ...at,
        text: h.label,
        // `0 bp–11 kb superbubble` where `…, 1198 segments, 5 routes` does not
        // fit
        fallback: h.label.includes(',') ? h.label.split(',')[0] : undefined,
        stack: BUBBLE_STACK,
        // clear of the drawing where a spot near its own is, but on a row
        // layout, whose band above the top row holds none of it
        ...(onRows
          ? {}
          : {
              nearest: at,
              near: true,
              slide: BUBBLE_SLIDE_PX,
              cost: (box: Box) =>
                lengths.under(box, () => false) ? BUBBLE_INK_COST : 0,
            }),
      }
    }),
    frame,
    take,
    reserved,
  )
  const ticks = m.bubbleHalos
    .filter(h => h.tick)
    .map(h => ({ item: h, ...above(h, 2) }))
    .filter(t => t.x >= 0 && t.x <= width && t.y >= 0 && t.y <= height)

  const deepest = MAX_ZOOM / Math.abs(scaleX)
  const names = placeNodeNames(m, frame, take, reserved, otherNodeUnder)
  const skipped = new Map(m.graph ? skippedBpOf(m.graph) : [])
  for (const [edge, skip] of m.skipAlleles ?? []) {
    if (skip.edges[0] === edge) {
      skipped.set(edge, skip.bp)
    }
  }
  // two blocks read in swapped order are named so, and by the bp of each only
  // where other haplotypes lack it
  const swappedSkips = [...skipped.keys()].filter(
    edge => m.graph?.edges[edge]?.swapped,
  )
  for (const edge of swappedSkips) {
    if (!m.graph?.edges[edge]?.swapped?.shared) {
      skipped.delete(edge)
    }
  }
  // a skip that runs out of the pane says so there, and its length stands over
  // the part in view before any other label, so none moves it as the view pans
  const labelsSkips = m.labelsSkips ?? m.labelsNodeSizes
  const pastInk =
    labelsSkips &&
    m.graph &&
    (skipped.size > 0 || openSkips(m.graph).length > 0)
      ? batch()
      : undefined
  const past =
    pastInk && m.graph
      ? skipsPastPane(
          m.graph,
          pastInk,
          m.nodePositions ?? {},
          skipped,
          { width, height, scaleX, scaleY, translateX, translateY },
          {
            bandPx: m.contigThickness,
            lengths: m.labels?.lengths?.show ?? LABEL_DEFAULTS.nodeLengths,
            taken: { nodes: m.nodeHaplotypes, links: m.linkHaplotypes },
          },
        )
      : undefined
  for (const edge of skipped.keys()) {
    if (past?.leaving.has(`skip:${edge}`)) {
      skipped.delete(edge)
    }
  }
  const pastLabels = (past?.labels ?? [])
    .filter(({ box }) => take(box))
    .map(({ label }) => label)
  const swapInk =
    m.labelsNodeSizes && swappedSkips.length > 0 ? batch() : undefined
  const swapCandidates =
    swapInk && m.graph
      ? swapLabelCandidates({
          midpoints: new Map(
            [...skipMidpoints(swapInk, m.axisScale)].filter(([edge]) =>
              swappedSkips.includes(edge),
            ),
          ),
          loops: swapLoops(m.graph, m.nodePositions ?? {}, m.axisScale),
          edges: m.graph.edges,
          counts: m.labels?.lengths?.show ?? LABEL_DEFAULTS.nodeLengths,
          axis: m.axisScale,
          translateX,
          translateY,
          width,
          height,
        })
      : []
  const skipInk = labelsSkips && skipped.size > 0 ? batch() : undefined
  const skipCandidates =
    skipInk && m.graph
      ? skipLabelCandidates({
          linkHaplotypes: m.linkHaplotypes,
          lengths: m.labels?.lengths?.show ?? LABEL_DEFAULTS.nodeLengths,
          skippedBp: skipped,
          midpoints: skipMidpoints(skipInk, m.axisScale),
          edges: m.graph.edges,
          axis: m.axisScale,
          translateX,
          translateY,
          width,
          height,
        })
      : []
  // each turn's rail, named over its middle: the ink is read only where a
  // link's two ends name opposite strands, as a link that turns does
  const turning = m.graph?.edges.some(
    edge =>
      edge.inversion !== undefined ||
      (edge.fromStrand ?? '+') !== (edge.toStrand ?? '+'),
  )
  const inversionInk = m.labelsNodeSizes && turning ? batch() : undefined
  const inversionCandidates =
    inversionInk && m.graph
      ? inversionLabelCandidates({
          turns: new Map([
            ...inversionLoops(m.graph, m.nodePositions ?? {}, m.axisScale),
            ...turnMidpoints(inversionInk, m.axisScale),
            ...steppedInversions(m.graph, inversionInk, m.axisScale),
          ]),
          edges: m.graph.edges,
          carried: turnCarried(m.graph),
          readers: backwardsReaders(m.graph),
          stretchBp: stretchLengths(m.graph),
          arches: skipMidpoints(inversionInk, m.axisScale).values(),
          lines: skipCourses(inversionInk).map(({ points }) =>
            points.map(screen),
          ),
          counts: m.labels?.lengths?.show ?? LABEL_DEFAULTS.nodeLengths,
          axis: m.axisScale,
          translateX,
          translateY,
          width,
          height,
        })
      : []
  const deletedPast = m.graph ? openSkips(m.graph) : []
  const openSkipCandidates =
    deletedPast.length > 0 &&
    m.nodePositions &&
    labelsSkips &&
    (m.labels?.lengths?.show ?? LABEL_DEFAULTS.nodeLengths)
      ? openSkipLabelCandidates({
          skips: deletedPast.filter(
            ({ node }) => !past?.leaving.has(`open-skip:${node}`),
          ),
          nodePositions: { ...m.nodePositions, ...batch()?.raised },
          nodeHaplotypes: m.nodeHaplotypes,
          axis: m.axisScale,
          translateX,
          translateY,
          width,
          height,
        })
      : []
  const skips = new Set(skipCandidates)
  const centre = layoutCentre(m.nodePositions ?? {}, m.positionsVersion)
  const keyed = [...sizeCandidates, ...loopCandidates, ...skipCandidates].map(
    c => ({
      c,
      skip: skips.has(c),
      off: Math.hypot(
        (c.middle.x - translateX) / scaleX - centre.x,
        (c.middle.y - translateY) / scaleY - centre.y,
      ),
    }),
  )
  const lengthRank = (a: (typeof keyed)[number], b: (typeof keyed)[number]) =>
    b.c.bp - a.c.bp ||
    Number(a.skip) - Number(b.skip) ||
    a.off - b.off ||
    compareIds(a.c.id, b.c.id)
  const lowest = keyed
    .filter(k => k.c.along.length > 0)
    .reduce<(typeof keyed)[number] | undefined>(
      (last, k) => (last && lengthRank(last, k) > 0 ? last : k),
      undefined,
    )
  const ranked = lowest
    ? keyed
        .filter(k => lengthRank(k, lowest) <= 0)
        .sort(lengthRank)
        .map(({ c }) => c)
    : []
  const loopLengths = new Set(loopCandidates)
  const withRoom = (candidates: SizeLabelCandidate[]) =>
    labelsWithRoom(
      candidates,
      {
        at: c => c.middle,
        room: c => c.room,
        // two loops, one round the other, have their middles together and room
        // for their lengths apart
        kept: c => loopLengths.has(c),
        lanes: LENGTH_LANES,
        parted: lengthsParted(m.axisScale),
      },
      deepest,
    )
      .filter(roomNow)
      .map(({ c }) => c)
  // a rail's name says what the mark is, so it is thinned among the rails' names
  // alone and stands before any length: ranked with the lengths, it gave way on
  // a whole chromosome to those of reference nodes too short there to write one
  const lengthsShown = [
    ...withRoom(
      inversionCandidates.toSorted(
        (a, b) =>
          // two that both run off a drawing at each side are as long on it
          Math.round(b.spanPx ?? 0) - Math.round(a.spanPx ?? 0) ||
          b.bp - a.bp ||
          compareIds(a.id, b.id),
      ),
    ),
    ...withRoom(ranked),
  ]
  // a swap's name has few places, so it is placed before any other: a gene's
  // name then sees which places are left for a rail's beside it, as at
  // arabidopsis Chr1:19.6 Mb, where TOR took the only one. It leaves a deletion
  // the place its length is written at, on the swap's own arches or beside them
  const hidesDeletion = displacedLengths(
    lengthsShown.filter(c => skips.has(c)),
    take,
    lengths.under,
  )
  const swapLabels = placeSizeLabels(
    withRoom(swapCandidates).map(c => ({
      ...c,
      along: c.along.filter(({ box }) => !hidesDeletion(box)),
    })),
    take,
    lengths.under,
  ).map(({ label }) => label)
  const { candidates: geneCandidates, roomed } = genesWithRoom(
    m,
    otherNodeUnder,
    inkUnder,
  )
  // the reference's own names first, so none is put off its exon by a loop's,
  // which has more places to stand
  const [onLoops, onReference] = [true, false].map(site =>
    roomed.filter(l => roomNow(l) && !!l.c.item.pin.onSite === site),
  )
  const shown = [...onReference!, ...onLoops!]
  const piles = new Map(shown.map(({ c, pile }) => [c.item, pile]))
  const named = new Map(
    shown
      .filter(({ pile }) => pile.length > 0)
      .map(({ c, pile }) => [
        c.item,
        pileOf([c.item, ...pile.map(({ item }) => item)]),
      ]),
  )
  const displaces = once(() =>
    displacedLengths(lengthsShown, take, lengths.under),
  )
  const genes = placeLabels(
    shown.map(({ c, pile }) => ({
      ...c,
      ...(pile.length > 0
        ? {
            text: geneLabelText(named.get(c.item)!),
            fallback: `${c.item.name} +${pile.length}`,
            fallbackLast: true,
          }
        : {}),
      cost: (box: Box, leader?: Leader) => {
        const cost = c.cost(box, leader)
        return cost < UNFIT && displaces()(box, leader)
          ? cost + LENGTH_DISPLACED_COST
          : cost
      },
    })),
    frame,
    take,
    reserved,
    budget,
  )
  const passes = placeLabels(m.passLabels ?? [], frame, take, reserved)
  // an open skip's label says what its line is, so it is thinned against no
  // length and placed before them: among them it gave way at HLA-DRB and KIR,
  // and the line read as a bare arrow
  const openSkipLabels = placeOpenSkipLabels(
    openSkipCandidates,
    take,
    lengths.under,
  )
  const sizes = [
    ...pastLabels,
    ...swapLabels,
    ...openSkipLabels,
    ...placeSizeLabels(lengthsShown, take, lengths.under).flatMap(
      ({ label, second }) => (second ? [label, second] : [label]),
    ),
  ]
  const written = new Set(sizes.map(label => label.key))
  const loopNames = placeLabels(
    loopCandidates.flatMap(({ id, beside }) =>
      beside && !written.has(id)
        ? [besideLoop(beside, m.contigThickness, otherNodeUnder)]
        : [],
    ),
    frame,
    take,
    reserved,
  )
  return {
    bubbles,
    ticks,
    genes: genes.map(g =>
      g.fallbackLast && g.text !== g.fallback
        ? { ...g, item: named.get(g.item)! }
        : g,
    ),
    passes,
    names,
    sizes,
    edgeTips: past?.tips ?? [],
    loopNames,
    referenceTicks,
    unlabelled: unlabelledPlaceholders(sizeCandidates, sizes, m.nodeLengths),
    genesNamed: genesNamedOf(geneCandidates, genes, piles, roomed),
  }
}

// axis.ticks's ticks, placed on the pane
function referenceTicksOf(m: LabelLayoutSource, take: TakeBox, ink: LengthInk) {
  const ticks = m.axis?.ticks
  if (
    !(ticks?.show ?? ticks?.interval !== undefined) ||
    !m.nodePositions ||
    !m.graph
  ) {
    return []
  }
  const span =
    m.tickRegion && m.tickRegion.end > m.tickRegion.start
      ? m.tickRegion.end - m.tickRegion.start
      : drawnReferenceSpan(m.graph.nodes, m.nodePositions)
  const interval = ticks.interval ?? tickInterval(span)
  if (interval === undefined) {
    return []
  }
  const { scaleX, scaleY } = m.axisScale
  return placeReferenceTicks(
    referenceTickPoints(
      m.graph.nodes,
      m.nodePositions,
      interval,
      { scaleX, scaleY, translateX: m.translateX, translateY: m.translateY },
      id => !!m.folded?.has(id),
    ),
    {
      interval,
      bpPerPx: m.rulerBpPerPx ?? span / Math.max(1, m.paneWidth),
      halfWidth: node => ink.widest([node]),
      frame: { width: m.paneWidth, height: m.canvasHeight },
      take,
      crowded: box => ink.under(box, () => false),
    },
  )
}

function displacedLengths(
  candidates: readonly SizeLabelCandidate[],
  take: TakeBox,
  under: LengthInk['under'],
) {
  const cells = new Map<string, Spots[]>()
  for (const c of candidates) {
    const spots = c.along.map(({ box }) => box)
    const bounds = spots.reduce(spanningBoxes, spots[0] ?? emptyBox)
    const entry = { c, spots, bounds }
    for (let cx = cellOf(bounds.x0); cx <= cellOf(bounds.x1); cx++) {
      for (let cy = cellOf(bounds.y0); cy <= cellOf(bounds.y1); cy++) {
        pushTo(cells, `${cx} ${cy}`, entry)
      }
    }
  }
  const inkFree = new Map<Box, boolean>()
  const freeAt = new Map<Box, { taken: number; free: boolean }>()
  const isOpen = (c: SizeLabelCandidate, spot: Box) => {
    let clear = inkFree.get(spot)
    if (clear === undefined) {
      clear = !under(spot, c.own)
      inkFree.set(spot, clear)
    }
    const taken = take.taken()
    const known = freeAt.get(spot)
    const free = known?.taken === taken ? known.free : take.free(spot)
    freeAt.set(spot, { taken, free })
    return clear && free
  }
  const covers = (
    box: Box,
    leader: { line: Leader; bounds: Box } | undefined,
    { c, spots, bounds }: Spots,
  ) => {
    const near = (b: Box) =>
      overlaps(b, box) || (!!leader && overlaps(b, leader.bounds))
    const hits = near(bounds)
      ? spots.map(
          spot =>
            overlaps(spot, box) ||
            (!!leader &&
              overlaps(spot, leader.bounds) &&
              crosses(leader.line, spot)),
        )
      : []
    return (
      hits.includes(true) &&
      spots.every((spot, i) => hits[i] === true || !isOpen(c, spot)) &&
      spots.some((spot, i) => hits[i] === true && isOpen(c, spot))
    )
  }
  return (box: Box, line?: Leader) => {
    const leader = line && {
      line,
      bounds: grown(
        spanningBoxes(
          { x0: line.x1, x1: line.x1, y0: line.y1, y1: line.y1 },
          { x0: line.x2, x1: line.x2, y0: line.y2, y1: line.y2 },
        ),
        LEADER_GRAZE_PX,
      ),
    }
    const reach = leader ? spanningBoxes(box, leader.bounds) : box
    let displaced = false
    for (
      let cx = cellOf(reach.x0);
      cx <= cellOf(reach.x1) && !displaced;
      cx++
    ) {
      for (
        let cy = cellOf(reach.y0);
        cy <= cellOf(reach.y1) && !displaced;
        cy++
      ) {
        displaced = !!cells
          .get(`${cx} ${cy}`)
          ?.some(entry => covers(box, leader, entry))
      }
    }
    return displaced
  }
}

interface Spots {
  c: SizeLabelCandidate
  spots: Box[]
  bounds: Box
}

const emptyBox = { x0: 0, x1: 0, y0: 0, y1: 0 }

const spanningBoxes = (a: Box, b: Box) => ({
  x0: Math.min(a.x0, b.x0),
  x1: Math.max(a.x1, b.x1),
  y0: Math.min(a.y0, b.y0),
  y1: Math.max(a.y1, b.y1),
})

export interface PlacedNodeName {
  node: string
  text: string
  // the chip's middle
  x: number
  y: number
  leader?: Leader
}

// labels.nodes.field's names, longest node first, each on the first of its
// spots along its node whose chip is free; a name with none stands beside its
// node's middle as a gene's does, near it or nowhere, off other nodes, on a
// leader that pays for each leader it crosses
function placeNodeNames(
  m: LabelLayoutSource,
  frame: { width: number; height: number },
  take: TakeBox,
  reserved: Box[],
  otherNodeUnder: (box: Box, own: (nodeId: string) => boolean) => boolean,
): PlacedNodeName[] {
  const screen = screenOf(m)
  const thick = m.contigThickness
  const tried = (m.named ?? [])
    .map(name => ({ ...name, spots: name.spots.map(screen) }))
    .toSorted((a, b) => b.bp - a.bp || compareIds(a.node, b.node))
    .map(name => ({
      name,
      spot: name.spots.find(s => take(nameChipBox(name.text, s))),
    }))
  const onNodes = tried.flatMap(({ name, spot }) =>
    spot ? [{ node: name.node, text: name.text, x: spot.x, y: spot.y }] : [],
  )
  const beside = placeLabels(
    tried.flatMap(({ name, spot }) => {
      const middle = name.spots[0]!
      return spot
        ? []
        : [
            {
              item: name,
              x: middle.x,
              y: middle.y + thick + GENE_PIN_DROP_PX,
              flipY: middle.y - thick - GENE_PIN_DROP_PX + LABEL_PX,
              text: name.text,
              stack: GENE_STACK,
              slide: nameChipHalfWidth(name.text),
              gap: NAME_GAP_PX,
              nearest: middle,
              near: true,
              width: (text: string) => 2 * nameChipHalfWidth(text),
              leader: (lx: number, ly: number) =>
                geneLeader({ x: lx, y: ly }, middle, thick),
              cost: (box: Box) =>
                otherNodeUnder(grown(box, thick / 2), id => id === name.node)
                  ? UNFIT
                  : 0,
            },
          ]
    }),
    frame,
    take,
    reserved,
  )
  return [
    ...onNodes,
    ...beside.map(({ item, x, y, leader }) => ({
      node: item.node,
      text: item.text,
      x,
      y: y - LABEL_PX / 2,
      ...(leader ? { leader: leader(x, y) } : {}),
    })),
  ]
}

// A loop's names beside its middle as a node's name stands beside its node,
// near it or nowhere, off other nodes, the count of its walks where their
// names do not fit
function besideLoop(
  beside: LoopBeside,
  thick: number,
  otherNodeUnder: (box: Box, own: (nodeId: string) => boolean) => boolean,
): LabelCandidate<LoopBeside> {
  const { at, texts, drawn } = beside
  const [text = '', fallback] = texts
  return {
    item: beside,
    x: at.x,
    y: at.y + thick + GENE_PIN_DROP_PX,
    flipY: at.y - thick - GENE_PIN_DROP_PX + LABEL_PX,
    text,
    ...(fallback === undefined ? {} : { fallback }),
    stack: GENE_STACK,
    slide: labelWidth(text) / 2,
    gap: NAME_GAP_PX,
    nearest: at,
    near: true,
    leader: (x: number, y: number) => geneLeader({ x, y }, at, thick),
    cost: (box: Box) =>
      otherNodeUnder(grown(box, thick / 2), id => drawn.has(id)) ? UNFIT : 0,
  }
}

const screenOf =
  ({ axisScale, translateX, translateY }: LabelLayoutSource) =>
  (p: { x: number; y: number }) => ({
    x: p.x * axisScale.scaleX + translateX,
    y: p.y * axisScale.scaleY + translateY,
  })

// The genes the pane shows, each ranked name standing for itself or piled on
// one above, from the zoom the room test finds; no name is placed yet
function genesWithRoom(
  m: LabelLayoutSource,
  otherNodeUnder: (box: Box, own: (nodeId: string) => boolean) => boolean,
  inkUnder: (box: Box, refName: string) => InkCover,
) {
  const highlighted = highlightedBy(m.highlighted)
  const backbone = backboneIds(m.graph?.nodes ?? [])
  const candidates = geneLabelCandidates(
    m.genePins,
    screenOf(m),
    m.contigThickness,
    otherNodeUnder,
    inkUnder,
    {
      box: {
        x0: 0,
        x1: m.keyBoxes ? m.paneWidth : keyColumnBox(m).x0,
        y0: m.referenceStripZonePx ?? 0,
        y1: m.canvasHeight,
      },
      positions: m.nodePositions ?? {},
    },
    m.liftedWalks,
    {
      highlighted,
      centre: refName =>
        m.graph ? cutCentresOf(m.graph.nodes).get(refName) : undefined,
    },
    m.liftedLabels,
    box => otherNodeUnder(box, id => !backbone.has(id)),
  )
  const roomed = labelsWithRoom(
    candidates,
    {
      at: c => c.nearest,
      room: c => labelWidth(c.text) / 2,
      kept: c => highlighted(c.item.pin.gene),
      lanes: NAME_LANES,
      parted: partedByReach,
    },
    MAX_ZOOM / Math.abs(m.axisScale.scaleX),
  )
  return { candidates, roomed }
}

const deeperOf = <C extends { pinned: boolean }>(roomed: readonly Shown<C>[]) =>
  roomed
    .filter(l => !roomNow(l))
    .flatMap(l => [l.c, ...l.pile])
    .filter(c => c.pinned).length

// How many genes the pane draws the pins of that only a deeper zoom names:
// layoutLabels' `genesNamed.deeper`, without placing a name, so a host can
// size its key for the line that counts them before the labels are placed
export function genesForDeeperZoom(m: LabelLayoutSource) {
  return deeperOf(
    genesWithRoom(
      m,
      () => false,
      () => 'none',
    ).roomed,
  )
}

// Genes pinned where the pane draws their pin count, and others only where
// they are named: a gene the pane shows only past its pin, as one running off
// the layout's end, is no gene left unnamed
function genesNamedOf<C extends { item: NamedGenePin; pinned: boolean }>(
  candidates: readonly C[],
  genes: readonly { item: NamedGenePin }[],
  piles: ReadonlyMap<NamedGenePin, readonly C[]>,
  roomed: readonly Shown<C>[],
): GenesNamed {
  const named = new Set(
    genes.flatMap(g => [g.item, ...(piles.get(g.item) ?? []).map(c => c.item)]),
  )
  return {
    named: named.size,
    of:
      named.size +
      candidates.filter(c => c.pinned && !named.has(c.item)).length,
    deeper: deeperOf(roomed),
  }
}
