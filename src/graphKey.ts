import { abridgedCountText, abridgedKeyText } from './abridgedKey'
import { isBackbone } from './anchoredNodes'
import { COMPRESSED_KEY } from './bubbleSpreads'
import { BUBBLE_HALO_COLOR } from './bubbles/bubbleLabel'
import {
  SWAP_KEY,
  TURN_KEY,
  deletionEdges,
  deletionKey,
  openSkipKey,
} from './deletionEdges'
import { EXON_INK, geneRim } from './genes/exonOutline'
import { geneValue } from './genes/geneColor'
import { offPathText } from './gfa/departures'
import { isDepthLinear } from './grammar/channels'
import { LINK_ACCESSORS, NODE_ACCESSORS, nodeValue } from './grammar/fields'
import {
  binOf,
  compileWidthScale,
  cssAbgr,
  hashesValues,
  lacksColorValue,
  thresholdCuts,
} from './grammar/scale'
import {
  formatBp,
  formatBpSpan,
  groupDigits,
  roundDepth,
  sharesKey,
  sharesShortKey,
} from './graphLabels'
import { KEPT_CAPSULE } from './layout/keptArches'
import { SMALL_SITE_PX, foldedUnderBp, nodesNotDrawn } from './levelOfDetail'
import { laneWidthPx, walksRevisit } from './nodeWidths'
import { panSNMatchesPrefix, panSNSample } from './pansn'
import { pathOrigin } from './pathAnchoring'
import { keyReferenceName } from './reference'
import {
  RAMP_PIECE_DEG,
  REFERENCE_RAMP_LIGHTNESS,
  REFERENCE_RAMP_MAX_HUE,
  REFERENCE_RAMP_SATURATION,
  rampHueAt,
} from './referenceRampCss'
import {
  EDGE_DEFAULT_COLOR,
  EDGE_DELETION_COLOR,
  FADED_ALPHA,
  LIFT_BACKDROP_COLOR,
  LINE_TAKEN_COLOR,
  LINE_UNTAKEN_COLOR,
  changeInk,
} from './renderer/GeometryBuilder'
import {
  NOT_LOADED_COLOR,
  NOT_LOADED_FILL_COLOR,
  NOT_LOADED_RIM_PX,
  REFERENCE_RAMP_ALT_COLOR,
  fadeAbgr,
  hexAbgr,
  onPaper,
  packAbgr,
  packHsl,
} from './renderer/colorBits'
import { graphPaint, rampFraction } from './renderer/graphPaint'
import { STEP_HEADS_KEY } from './renderer/inversionSteps'
import { KEY_NODE_INK } from './renderer/keyMotifs'
import {
  LANE_HEADS_AGAINST_KEY,
  LANE_HEADS_KEY,
  LINK_HEADS_AGAINST_KEY,
  LINK_HEADS_KEY,
} from './renderer/laneHeads'
import { LANE_LINE_PX, passesKey } from './renderer/walkLanes'
import { drawnSiteEncoding } from './siteEncoding'
import { haplotypeName } from './threadFold'
import {
  SITE_PALE_KEY,
  SITE_TICK_KEY,
  siteGroupTickKey,
  threadCount,
  threadLabel,
} from './threadKey'
import { longSkip } from './util/edgeCurves'
import { curvePointAt } from './util/geometry'
import { addTo, pushTo } from './util/groups'
import { segmentMeetsBox } from './util/hitDetection'
import { maxOf, minOf } from './util/minMax'
import { liftedStops } from './walkEncoding'
import { fadedKey } from './walkHighlight'
import { piecesKey, rangeText, walkKey } from './walkKey'

import type { KeyMedium, KeyedAbridged } from './abridgedKey'
import type { ExonStretch } from './genes/exonOutline'
import type { GeneColors } from './genes/geneColor'
import type { GeneModel, GenePin } from './genes/genePins'
import type { FieldValue } from './grammar/scale'
import type {
  ChannelLegend,
  ColorScale,
  GeneField,
  ResolvedGraphSpec,
  LinkField,
  MarkColorChannel,
  NodeField,
  NumberChannel,
  NumberScale,
} from './grammar/spec'
import type { UnlabelledPlaceholders } from './graphLabels'
import type { GenesNamed } from './labelLayout'
import type { TubeMapDrawing } from './layout/tubeMapLayout'
import type { Bounds } from './pipeline'
import type { ReferenceRamp } from './renderer/graphPaint'
import type { KeyMotifSwatch } from './renderer/keyMotifs'
import type { EdgeCurveBatch, RenderBatch } from './renderer/types'
import type { DrawnSite } from './siteEncoding'
import type { Graph, LayoutResult } from './types'
import type { BezierCurve } from './util/geometry'
import type { LiftedWalk, WalkLift } from './walkHighlight'

// The graph's key as data: what each mark the drawing holds means, in the
// order every reader stacks it, each entry only where the drawing holds a
// member of its class. Colours are packed ABGR (renderer/colorBits.ts), which
// a reader turns into its own colour syntax.

export interface KeyStop {
  offset: number
  ink: number
}

export type GraphKeySwatch =
  // a short bar of a scale
  | { kind: 'scale'; stops: KeyStop[] }
  // a walk's one colour, as a short bar
  | { kind: 'swatch'; ink: number }
  // a colour alone, as a square chip, ringed in `rim` where the colour alone
  // is too pale to see
  | { kind: 'chip'; ink: number; rim?: number }
  // a node or link as thick as the drawing makes it, `px` across
  | { kind: 'width'; ink: number; px: number }
  // a scale of thicknesses, tapering from `fromPx` across to `toPx`
  | { kind: 'wedge'; ink: number; fromPx: number; toPx: number }
  // a node the cut did not load, hollow in its rim
  | { kind: 'hollow'; ink: number; rim: number; rimPx: number }
  // a link's plain stroke
  | { kind: 'line'; ink: number }
  // a skip's stroke over the reference nodes it passes, or a line leaving
  // its node for sequence outside the region (renderer/keyMotifs.ts)
  | KeyMotifSwatch
  // a gene's outline, `fill` where its stretch of node is filled
  | { kind: 'outline'; ink: number; fill?: number }
  | { kind: 'halo'; ink: number }
  // a lane's threads side by side, one per pass through a node
  | { kind: 'threads'; ink: number }
  // heads along a lane
  // `against`: the heads point back along the line, as those it keys do
  | { kind: 'heads'; ink: number; haloed: boolean; against?: true }

// An entry with no swatch is a note on the drawing
export interface GraphKeyEntry {
  key: string
  text: string
  // the walk's name, ahead of the text
  strong?: string
  // the line under it: the stretch a scale runs over
  under?: string
  // more than fits, for a reader with a hover
  hover?: string
  swatch?: GraphKeySwatch
  walk?: LiftedWalk
  reserved?: boolean
}

export type GraphKeySectionId =
  | 'ramp'
  | 'node-color'
  | 'link-color'
  | 'walks'
  | 'node-width'
  | 'link-width'
  | 'opacity'
  | 'halo'
  | 'skips'
  | 'turns'
  | 'not-shown'
  | 'line-ends'
  | 'exon'
  | 'genes-named'
  | 'shares'
  | 'compressed'
  | 'too-small'

export interface GraphKeySection {
  id: GraphKeySectionId
  // the group a reader may head the section with: a thickness's entries are
  // counts that read only under it
  group?:
    | 'Color'
    | 'Walks'
    | 'Thickness'
    | 'Node thickness'
    | 'Link thickness'
    | 'Opacity'
    | 'Marks'
  entries: GraphKeyEntry[]
  // a reader starts the section on a line of its own
  newLine?: boolean
}

// The lane strokes of nodes drawn with an underlay of the walks not lifted:
// such a node is as thick as its underlay, which is what its thickness keys
export function lanesOverUnderlays(
  batch: Pick<RenderBatch, 'nodeStrokes'> &
    Partial<Pick<RenderBatch, 'nodeStrokeRuns'>>,
) {
  const lanes = new Set<number>()
  for (const { start, count } of batch.nodeStrokeRuns?.values() ?? []) {
    const run = batch.nodeStrokes.slice(start, start + count)
    if (
      run.some(s => s.walk === undefined) &&
      run.some(s => s.walk !== undefined)
    ) {
      for (const [k, s] of run.entries()) {
        if (s.walk !== undefined) {
          lanes.add(start + k)
        }
      }
    }
  }
  return lanes
}

// A skip a graph without walks draws long on screen, at the deletion width
// rather than its link's
const wideSkip = ({
  skip,
  arch,
  walk,
  span,
}: Pick<EdgeCurveBatch, 'skip' | 'arch' | 'walk' | 'span'>) =>
  !!skip && !arch && walk === undefined && longSkip(span ?? 0)

// The classes of mark a drawing's batches hold, which the key names: a skip
// as its arch, long on screen at the deletion width, or one plain stroke where
// its span on screen is short; a node hollow for the bp a cut did not load; a node or link in
// no lifted walk's lane, which under a lift is faded; a node in the
// off-reference charcoal, plain or in a lane; a lane's second thread through a
// node; nodes of more than one thickness; each lifted walk's passes, by lane;
// heads along a lane, pointing back along a node or either way; links drawn
// as a ribbon per walk; a band's pale stretch and its ticks; and the nodes and
// skips folded as too small to draw, and the skips too short on screen to
// arch, drawn as their plain links, which no key line names (tooSmallText
// says them where a host gives them outside the key); and the sites a fold
// hid before the drawing, by their index in the graph's `hiddenSites`. A
// lifted walk's lane on a skip is its walk's, keyed by the walk. Where a pane
// shows part of the drawing, `view`, in layout units, a mark counts only where
// a stroke of it meets the view, a folded site or short skip only where its
// place lies in it, a site hidden before the drawing only where the reference
// it lies on meets it, `nodes` holds the nodes a stroke of their own draws
// there, which the key's node thicknesses and exons are read off, and `lanes`
// the lifted walks' lanes a node or link stroke draws there, the only walks
// the key gives a row. Whether the nodes vary in thickness is the whole
// drawing's, as the batch states it for nodes a viewport culled too, so a view
// of one thickness still keys what it shows, and so is whether its links are
// ribbons.
export function drawnMarks(
  batches: readonly (Pick<RenderBatch, 'edgeCurves' | 'nodeStrokes'> &
    Partial<
      Pick<
        RenderBatch,
        | 'arrows'
        | 'looseEnds'
        | 'collapsed'
        | 'hiddenSites'
        | 'gaps'
        | 'nodeStrokeRuns'
        | 'edgeCurveRuns'
        | 'laneOnly'
        | 'nodeThicknessesVary'
        | 'countedLanes'
        | 'pathRibbons'
      >
    >)[],
  view?: Bounds,
) {
  const marks = {
    longSkip: false,
    archSkip: false,
    // a skip over one of two blocks read in swapped order, plain or a lifted
    // walk's lane
    swappedSkip: false,
    litSwappedSkip: false,
    // a deletion that runs past the window (layout/openSkips.ts)
    openSkip: false,
    // a lifted walk's lane along reference it skips, with both ends of the skip
    // in view, and along one that runs past the window
    litSkip: false,
    litOpenSkip: false,
    // a lifted turn's link goes on past its lane by a skip's arch
    turnSkip: false,
    turnArc: false,
    shortSkip: false,
    placeholder: false,
    plainNode: false,
    plainLink: false,
    offReference: false,
    threads: false,
    widthsVary: false,
    linkWidthsVary: false,
    ribbons: false,
    passes: new Map<number, Set<number>>(),
    laneInks: new Set<number>(),
    linkHeads: false,
    linkHeadsAgainst: false,
    headsAgainst: false,
    headsAlong: false,
    headsHaloed: false,
    stepHeads: false,
    ends: false,
    paleBand: undefined as { ink: number; px: number } | undefined,
    lengthTicks: false,
    groupTicks: false,
    foldedNodes: new Set<string>(),
    foldedSkips: new Set<number>(),
    foldedUnderBp: 0,
    foldedSites: new Map<string, boolean>(),
    enlarged: false,
    // a kept skip in view drawn as an arch wider than it spans
    enlargedArch: false,
    // the px along of each kept site in view drawn as a capsule longer than
    // its bp
    capsulesPx: new Set<number>(),
    hiddenSites: new Map<number, boolean>(),
    // the ends of walks at a gap in an assembly, by their index in the fold's
    // `gaps`
    gaps: new Set<number>(),
    nodes: undefined as Set<string> | undefined,
    lanes: view && new Set<number>(),
    view,
  }
  const inView = (points: readonly { x: number; y: number }[]) =>
    !view || lineMeetsView(points, view)
  const curveInView = ({ curves }: { curves: readonly BezierCurve[] }) =>
    !view || curves.some(curve => curveMeetsView(curve, view))
  let width: number | undefined
  let linkWidth: number | undefined
  for (const batch of batches) {
    const { nodeStrokeRuns, nodeStrokes, collapsed } = batch
    const shown = nodeStrokes.map(stroke => inView(stroke.points))
    if (nodeStrokeRuns) {
      const notDrawn = nodesNotDrawn(batch)
      const nodes = (marks.nodes ??= new Set())
      for (const [id, { start, count }] of nodeStrokeRuns) {
        let drawn = false
        for (let i = start; i < start + count && !drawn; i++) {
          drawn = shown[i]! && !nodeStrokes[i]!.placeholder
        }
        if (drawn && !notDrawn.has(id)) {
          nodes.add(id)
        }
      }
    }
    const arrows = (batch.arrows ?? []).filter(a => inView([a]))
    const edgeCurves = batch.edgeCurves.filter(curveInView)
    const underLanes = lanesOverUnderlays(batch)
    for (const [i, stroke] of nodeStrokes.entries()) {
      const { placeholder, openSkip, thickness, walk } = stroke
      const counted = batch.countedLanes && walk !== undefined
      if (!placeholder && !openSkip && !underLanes.has(i) && !counted) {
        marks.widthsVary ||= width !== undefined && width !== thickness
        width = thickness
      }
    }
    marks.widthsVary ||= !!batch.nodeThicknessesVary
    for (const stroke of batch.edgeCurves) {
      const { thickness, walk } = stroke
      if (walk === undefined && !wideSkip(stroke)) {
        marks.linkWidthsVary ||=
          linkWidth !== undefined && linkWidth !== thickness
        linkWidth = thickness
      }
    }
    marks.ribbons ||= !!batch.pathRibbons
    const sites = (collapsed?.sites ?? []).filter(site => inView([site]))
    const shortSkips = new Map(
      Array.from(collapsed?.shortSkips ?? []).filter(([, at]) => inView([at])),
    )
    for (const edge of shortSkips.keys()) {
      marks.foldedSkips.add(edge)
    }
    for (const site of sites) {
      marks.foldedSites.set(
        `${site.nodes.join(' ')}|${site.edges.join(' ')}`,
        2 * site.count > site.total,
      )
    }
    for (const at of collapsed?.enlarged ?? []) {
      if (inView([at])) {
        marks.enlarged = true
        if (at.capsulePx === undefined) {
          marks.enlargedArch = true
        } else {
          marks.capsulesPx.add(at.capsulePx)
        }
      }
    }
    for (const { index, common, lines } of batch.hiddenSites ?? []) {
      if (lines.some(line => inView(line))) {
        marks.hiddenSites.set(index, common)
      }
    }
    for (const { index, lines } of batch.gaps ?? []) {
      if (lines.some(line => inView(line))) {
        marks.gaps.add(index)
      }
    }
    marks.foldedUnderBp = Math.max(
      marks.foldedUnderBp,
      foldedUnderBp({
        sites,
        pxPerBp: collapsed?.pxPerBp ?? 0,
        smallPx: collapsed?.smallPx ?? SMALL_SITE_PX,
        shortSkips,
        ...(collapsed?.belowBp === undefined
          ? {}
          : { belowBp: collapsed.belowBp }),
      }),
    )
    for (const { nodes, edges } of sites) {
      for (const id of nodes) {
        marks.foldedNodes.add(id)
      }
      for (const edge of nodes.length === 0 ? edges : []) {
        marks.foldedSkips.add(edge)
      }
    }
    // a folded skip's lane runs along the reference, as wide as the others
    const foldedStrokes = new Set(
      Array.from(collapsed?.edges ?? []).flatMap(ei => {
        const run = batch.edgeCurveRuns?.get(ei)
        return run
          ? batch.edgeCurves.slice(run.start, run.start + run.count)
          : []
      }),
    )
    for (const stroke of edgeCurves) {
      const { skip, arch, walk } = stroke
      if (stroke.swapped && !foldedStrokes.has(stroke)) {
        marks.swappedSkip = true
        marks.litSwappedSkip ||= walk !== undefined
      }
      if (stroke.swapped === 'all') {
        // named by the swap's row alone
      } else if (walk !== undefined) {
        marks.litSkip ||= !!skip && !!arch && !foldedStrokes.has(stroke)
      } else {
        const wide = wideSkip(stroke)
        marks.longSkip ||= wide
        marks.archSkip ||= !!skip && !!arch
        marks.turnArc ||= !!stroke.turnArc
        marks.turnSkip ||= !!stroke.turnSkip
        marks.shortSkip ||= !!skip && !wide && !arch
        marks.plainLink ||= !skip
      }
    }
    const shownStrokes = nodeStrokes.filter((_, i) => shown[i])
    for (const { pale, tick, group, color, thickness } of shownStrokes) {
      const px = 2 * thickness
      if (pale && px > (marks.paleBand?.px ?? 0)) {
        marks.paleBand = { ink: color, px }
      }
      marks.lengthTicks ||= tick !== undefined && !group
      marks.groupTicks ||= tick !== undefined && !!group
    }
    for (const stroke of shownStrokes) {
      const { placeholder, openSkip, walk, pass = 0, color } = stroke
      if (placeholder) {
        marks.placeholder = true
      } else if (openSkip) {
        marks.openSkip = true
        marks.litOpenSkip ||= walk !== undefined
      } else {
        marks.plainNode ||= walk === undefined
      }
      if (color === REFERENCE_RAMP_ALT_COLOR) {
        marks.offReference = true
      }
      if (pass > 0) {
        marks.threads = true
      }
      if (walk !== undefined) {
        marks.laneInks.add(color)
      }
    }
    for (const strokes of [edgeCurves, shownStrokes]) {
      for (const { walk, walkPass = -1 } of strokes) {
        if (walk !== undefined && walkPass >= 0) {
          addTo(marks.passes, walk, walkPass)
        }
        if (walk !== undefined) {
          marks.lanes?.add(walk)
        }
      }
    }
    for (const { walk, against, halo, step, chevronPx } of arrows) {
      if (walk === undefined) {
        // a rail's chevrons are keyed with the rail, as an inversion
        marks.linkHeads ||= !against && chevronPx === undefined
        marks.linkHeadsAgainst ||= !!against
      } else if (step) {
        marks.stepHeads = true
      } else {
        marks.headsAgainst ||= !!against
        marks.headsAlong ||= !against
        marks.headsHaloed ||= !!halo
      }
    }
    marks.ends ||= !!batch.looseEnds?.some(end => inView([end.tip]))
  }
  return marks
}

export type DrawnMarks = ReturnType<typeof drawnMarks>

const CURVE_SAMPLES = Array.from({ length: 9 }, (_, i) => i / 8)

// Whether a curve meets the view: at once where its control points lie all
// outside it on one side or all inside it, else by points along it
function curveMeetsView(c: BezierCurve, view: Bounds) {
  const xs = [c.x0, c.cx0, c.cx1, c.x1]
  const ys = [c.y0, c.cy0, c.cy1, c.y1]
  return xs.every(x => x < view.minX) ||
    xs.every(x => x > view.maxX) ||
    ys.every(y => y < view.minY) ||
    ys.every(y => y > view.maxY)
    ? false
    : (xs.every(x => x >= view.minX && x <= view.maxX) &&
        ys.every(y => y >= view.minY && y <= view.maxY)) ||
        lineMeetsView(
          CURVE_SAMPLES.map(t => curvePointAt(c, t)),
          view,
        )
}

// Whether a line, or a lone point, meets the view: at once where its bounds
// lie outside the view or inside it, else by its segments
function lineMeetsView(
  points: readonly { x: number; y: number }[],
  view: Bounds,
) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { x, y } of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  const box = { x0: view.minX, x1: view.maxX, y0: view.minY, y1: view.maxY }
  return maxX < view.minX ||
    minX > view.maxX ||
    maxY < view.minY ||
    minY > view.maxY
    ? false
    : (minX >= view.minX &&
        maxX <= view.maxX &&
        minY >= view.minY &&
        maxY <= view.maxY) ||
        points.some((b, i) => i > 0 && segmentMeetsBox(points[i - 1]!, b, box))
}

export interface GraphKeyOptions {
  // the window the graph was cut for, which names the reference
  region?: { refName: string }
  // what the key calls the reference, keyReferenceName's where absent
  referenceName?: string
  // the resolved spec the drawing was drawn with: the position ramp, the
  // node and link widths and the site encoding the key names
  spec: ResolvedGraphSpec
  lift?: WalkLift
  // a lift per facet panel, whose titles key their walks
  panels?: readonly WalkLift[]
  walkLabel?: (name: string) => string
  // whether the layout draws nodes, as a tube map and walk rows' bars do not
  drawsNodes?: boolean
  // how many haplotypes the shares the labels write are of: labelledNodeShares'
  // `of` where a placed label writes one (writesShare), else 0 or absent
  nodeSharesOf?: number
  // the marks the drawing holds: drawnMarks of its batches
  marks: DrawnMarks
  genePins?: readonly GenePin[]
  // the exon outlines drawn, exonStretches of the pins, which the key's exon
  // row is read off in place of every exon the pins lay out
  exons?: readonly Pick<
    ExonStretch,
    'gene' | 'onReference' | 'nodeId' | 'stretches'
  >[]
  // set where a host reads the genes on sites off the reference (siteGenes), so
  // the key has their line before they are read
  siteGenes?: boolean
  // the genes' colours, geneColors' of the spec; gold outlines where absent
  geneColors?: GeneColors
  // where the genes came from, named after their outline's entry
  genesFrom?: string
  // the halos drawn, each keyed where a node it rings is drawn in the view
  halos?: readonly { whole: boolean; nodeIds: readonly string[] }[]
  // the PanSN haplotypes or samples the cut was asked for
  haplotypes?: readonly string[]
  // how many haplotypes the graph's file names in its own list, which the
  // line counting the chosen haplotypes gives as their denominator; absent
  // where the host has not read that list
  fileHaplotypes?: number
  // the placeholders the labels left without a length: layoutLabels'
  // `unlabelled`. A host that sizes its pane by the key before it places the
  // labels passes 'reserved': the line under is kept, blank, whenever
  // placeholders are drawn, for unlabelledText to fill once they are placed,
  // so no label can change the key's height
  unlabelled?: UnlabelledPlaceholders | 'reserved'
  // how many of the genes the pane shows are named: layoutLabels'
  // `genesNamed`, or 'reserved' as `unlabelled` is, which a host that sizes
  // its pane by the key passes where genesForDeeperZoom finds genes
  genesNamed?: GenesNamed | 'reserved'
  // the key in two lines where it can be: the lifted walks by their counts,
  // then the shares, the skips and what is not drawn, each entry short, and a
  // thickness only where the marks it keys vary in width
  compact?: boolean
  // set where the graph is a cut of a coarse tier, one gfa-to-tabix folded
  // under a threshold of its own when it built it, keeping no record of what
  // it folded: neither a count nor a size of what is hidden there holds, so
  // the line says only that not every change is drawn. At chr15:23.29 Mb on
  // the hosted HPRC fold10000 tier, "Variants < 440 kb hidden" stood over a
  // place where haplotypes run 501 to 556 kb longer than GRCh38, and of 479
  // places genome-wide where the walk file's changes passed a 10 Mb view's
  // stated bound, 476 were drawn nowhere, most absent from the tier
  coarseTier?: boolean
  // false: no entry counts, neither a lifted thread's line, a thickness nor
  // the folded sites, for a host whose own rows give each count; a thread whose
  // colour is one value with a legend title is keyed by that title alone, once
  // per colour and title, where a lane of that colour is drawn
  counts?: boolean
  abridged?: KeyedAbridged
  medium?: KeyMedium
}

// faded strokes paint as one layer, so the key's ink is exactly theirs
export const FADED_KEY_INK = fadeAbgr(LIFT_BACKDROP_COLOR, FADED_ALPHA)
export const LINE_END_KEY = 'continues outside the region'
// a coarse tier's line: what it folded when it was built has no record, so
// neither a count nor a size of it holds. It promises nothing of another zoom,
// since a track of a tier alone draws no more at any
export const NOT_EVERY_CHANGE = 'Not every change is drawn'
// a site a cut's fold kept that the drawing draws larger than its scale, a
// site with sequence of its own as a KEPT_CAPSULE, a skip as an arch; the rows
// after it name each of the two drawn in view
export const DRAWN_LARGER = 'Changes drawn larger than scale'

// A size of KEPT_CAPSULE in the key: how much sequence, where "off the
// reference, under 50 kb" read as how far off it
export const capsuleText = (k: number) => {
  const { underBp } = KEPT_CAPSULE.sizes[k]!
  const size =
    underBp === Infinity
      ? `${formatBp(KEPT_CAPSULE.sizes[k - 1]!.underBp)} or more`
      : `under ${formatBp(underBp)}`
  return `${size} not in reference`
}
const HALO_INK = hexAbgr(BUBBLE_HALO_COLOR)
export const THREAD_INK = packAbgr(68, 68, 68, 255)

// The reference-position ramp as a key's stops, one per RAMP_PIECE_DEG of
// hue, the step the drawing paints a long reference node in
const RAMP_KEY_STEPS = Math.ceil(REFERENCE_RAMP_MAX_HUE / RAMP_PIECE_DEG)
export const RAMP_KEY_STOPS: KeyStop[] = Array.from(
  { length: RAMP_KEY_STEPS + 1 },
  (_, i) => ({
    offset: i / RAMP_KEY_STEPS,
    ink: packHsl(
      rampHueAt(i / RAMP_KEY_STEPS),
      REFERENCE_RAMP_SATURATION,
      REFERENCE_RAMP_LIGHTNESS,
    ),
  }),
)

// The ramp's stops as the nodes are painted: a scale stating its range or
// scheme sampled at RAMP_KEY_STOPS' offsets over the ramp's span, else the
// hue ramp
function rampKeyStops(
  ramp: ReferenceRamp,
  colorAt: (bp: number) => number,
  scale: { range?: readonly string[]; scheme?: unknown } | undefined,
): KeyStop[] {
  return scale?.range || scale?.scheme
    ? RAMP_KEY_STOPS.map(({ offset }) => ({
        offset,
        ink: colorAt(ramp.start + offset * ramp.span),
      }))
    : RAMP_KEY_STOPS
}

const KEY_NODE_RAMP_AT = 0.8

// The reference node a line end's swatch draws: a place on the position ramp
// where the key has one, faded with the strokes over it under a lift, else a
// grey no other entry uses
const keyNodeInk = (ramped: boolean, lifted: boolean, fadedAlpha: number) =>
  ramped
    ? packHsl(
        rampHueAt(KEY_NODE_RAMP_AT),
        REFERENCE_RAMP_SATURATION,
        REFERENCE_RAMP_LIGHTNESS,
      )
    : lifted
      ? fadeAbgr(KEY_NODE_INK, fadedAlpha)
      : KEY_NODE_INK

const entry = (
  key: string,
  text: string,
  swatch?: GraphKeySwatch,
): GraphKeyEntry => (swatch ? { key, text, swatch } : { key, text })

interface Legended {
  legend?: ChannelLegend
  scale?: { names?: readonly string[] }
}

const reversedUnder = (under: string) =>
  under.split(' to ').toReversed().join(' to ')

const descendingEntry = (e: GraphKeyEntry): GraphKeyEntry => ({
  ...e,
  ...(e.under ? { under: reversedUnder(e.under) } : {}),
  ...(e.swatch?.kind === 'scale'
    ? {
        swatch: {
          ...e.swatch,
          stops: e.swatch.stops
            .toReversed()
            .map(stop => ({ ...stop, offset: 1 - stop.offset })),
        },
      }
    : {}),
})

// A channel's entries as its legend and scale state them: its domain's
// values under the scale's names, highest first where descending, and under
// the legend's title, which heads them where they are several and leads a
// wedge's range
export function legended(
  entries: readonly GraphKeyEntry[],
  channel: Legended | null | undefined,
  key: string,
): GraphKeyEntry[] {
  const names = channel?.scale?.names ?? []
  const title = channel?.legend?.title
  const named =
    names.length === 0
      ? entries
      : entries.length === 1
        ? entries.map(e => ({ ...e, under: names.join(' to ') }))
        : entries.map((e, i) => ({ ...e, text: names[i] ?? e.text }))
  const ordered =
    channel?.legend?.descending === true
      ? named.toReversed().map(descendingEntry)
      : [...named]
  return title === undefined || ordered.length === 0
    ? ordered
    : ordered.length === 1
      ? [
          ordered[0]!.swatch?.kind === 'wedge'
            ? { ...ordered[0]!, strong: title }
            : { ...ordered[0]!, text: title },
        ]
      : [{ key: `${key}-title`, text: '', strong: title }, ...ordered]
}

const counted = (n: number, one: string, many: string) =>
  `${groupDigits(n)} ${n === 1 ? one : many}`

// `12 of 40 genes named` where a deeper zoom names genes left off, which the
// room test knows before any name is placed, so the line comes and goes with
// the zoom alone; in print, where no zoom is, wherever names were left off
export function genesNamedText(
  genesNamed?: GenesNamed,
  medium: KeyMedium = 'app',
) {
  const left =
    genesNamed &&
    (medium === 'app'
      ? genesNamed.deeper > 0
      : genesNamed.named < genesNamed.of)
  return left
    ? `${groupDigits(genesNamed.named)} of ${groupDigits(genesNamed.of)} genes named`
    : ''
}

function genesNamedUnder(
  genesNamed: GraphKeyOptions['genesNamed'],
  medium?: KeyMedium,
) {
  const under =
    genesNamed === 'reserved' ? '' : genesNamedText(genesNamed, medium)
  return genesNamed === 'reserved'
    ? { under, reserved: true }
    : under === ''
      ? {}
      : { under }
}

// What a still picture needs said of the genes on sites off the reference: which
// are drawn, and that a site without one is not thereby shown to have none
function siteGeneEntry(pins: readonly GenePin[]): GraphKeyEntry {
  const onSites = pins.filter(pin => pin.onSite)
  const genes =
    onSites.length === 0 || onSites.some(pin => pin.gene.coding?.length)
      ? 'coding genes'
      : 'genes'
  return {
    key: 'site-genes',
    text: `loops: ${genes}, may miss some`,
  }
}

// The gene marks' rows, `onReference` whether each gene drawn lies on the
// reference. The first is keyed 'exon', which a host fills the named count under
function geneEntries(
  onReference: ReadonlyMap<GeneModel, boolean>,
  text: string,
  colors: GeneColors | undefined,
  named: Pick<GraphKeyEntry, 'under' | 'reserved'>,
): GraphKeyEntry[] {
  const genes = [...onReference.keys()]
  const filled = new Set(
    genes
      .filter(gene => colors?.fills(gene, !!onReference.get(gene)))
      .map(gene => onPaper(colors?.inkOf(gene) ?? EXON_INK)),
  )
  const mark = (given: number): GraphKeySwatch => {
    const ink = onPaper(given)
    return filled.has(ink)
      ? { kind: 'outline', ink: geneRim(ink), fill: ink }
      : { kind: 'outline', ink }
  }
  const channel = colors?.channel
  const field = channel?.field
  const title = channel?.legend?.title
  if (!colors || !channel || field === undefined) {
    const ink = colors ? colors.inkAt(undefined) : EXON_INK
    return [{ key: 'exon', text: title ?? text, swatch: mark(ink), ...named }]
  }
  const all = genes.map(gene => geneValue(gene, field))
  const values = all.filter(value => value !== null)
  const byField = title ?? `${text}, by ${fieldWords(field)}`
  const [first, ...rest] =
    values.length > 0
      ? colorEntries(
          'gene-color',
          byField,
          field,
          channel,
          () => values,
          colors.inkAt,
        )
      : []
  const several = all.includes(null)
    ? [entry('gene-several', 'several values', mark(EXON_INK))]
    : []
  const heading = { key: 'exon', text: '', strong: byField, ...named }
  return !first
    ? [{ key: 'exon', text, swatch: mark(EXON_INK), ...named }]
    : first.under !== undefined
      ? [
          heading,
          { key: 'gene-color', text: first.under, swatch: first.swatch },
          ...several,
        ]
      : [
          first.swatch ? { ...first, key: 'exon', ...named } : heading,
          ...rest.map(e =>
            e.swatch?.kind === 'chip'
              ? { ...e, swatch: mark(e.swatch.ink) }
              : e,
          ),
          ...several,
        ]
}

export function unlabelledText(unlabelled?: UnlabelledPlaceholders) {
  const n = unlabelled && groupDigits(unlabelled.count)
  return !unlabelled
    ? ''
    : unlabelled.count === 1
      ? `${n} unlabelled, ${formatBp(unlabelled.largest)}`
      : unlabelled.smallest === unlabelled.largest
        ? `${n} unlabelled, each ${formatBp(unlabelled.largest)}`
        : `${n} unlabelled, ${formatBp(unlabelled.largest)} or less each`
}

function hollowUnder(count: string, unlabelled: GraphKeyOptions['unlabelled']) {
  const reserved = unlabelled === 'reserved'
  const under = [count, reserved ? '' : unlabelledText(unlabelled)]
    .filter(text => text !== '')
    .join(' · ')
  return reserved ? { under, reserved } : under === '' ? {} : { under }
}

export function tooSmallText(nodes: number, skips: number, underBp = 0) {
  const parts = [
    ...(nodes > 0 ? [counted(nodes, 'node', 'nodes')] : []),
    ...(skips > 0 ? [counted(skips, 'skip', 'skips')] : []),
  ]
  return parts.length === 0
    ? ''
    : underBp > 0
      ? `${parts.join(' and ')} under ${counted(underBp, 'bp', 'bp')} not drawn`
      : `${parts.join(' and ')} too small to draw`
}

const have = (n: number) => (n === 1 ? 'has' : 'have')

// `of 8 haplotypes, 5 have no step on GRCh38 chr1 here and 3 have no walk
// here`: a departure over the window is the first, none the second, a thread
// fold's by the departures of the graph it folded
export function absentHaplotypesText(
  graph: Graph,
  asked: readonly string[],
  reference: string,
) {
  const absent = asked.filter(
    prefix =>
      !graph.paths?.some(
        path =>
          panSNMatchesPrefix(path.name, prefix) ||
          !!path.members?.some(name => panSNMatchesPrefix(name, prefix)),
      ),
  )
  const departures = graph.threadFold?.departing ?? graph.departures?.names
  const departing = absent.filter(prefix =>
    departures?.some(name => panSNMatchesPrefix(name, prefix)),
  ).length
  const walkless = absent.length - departing
  const noStep = `no step on ${reference} here`
  const noWalk = 'no walk here'
  const haplotypes = asked.filter(prefix => prefix.includes('#')).length
  const of = `of ${
    haplotypes === asked.length
      ? counted(asked.length, 'haplotype', 'haplotypes')
      : haplotypes === 0
        ? counted(asked.length, 'sample', 'samples')
        : `${groupDigits(asked.length)} haplotypes or samples`
  }`
  return absent.length === 0
    ? undefined
    : departing > 0 && walkless > 0
      ? `${of}, ${groupDigits(departing)} ${have(departing)} ${noStep} and ${groupDigits(walkless)} ${have(walkless)} ${noWalk}`
      : `${groupDigits(absent.length)} ${of} ${have(absent.length)} ${departing > 0 ? noStep : noWalk}`
}

// `GRCh38 and 8 chosen haplotypes of 463 in the file`: a cut asked for some
// of the file's haplotypes, so every count beside it is of those alone, and
// of `reference`, named where its walk is drawn among them, as a count of
// haplotypes beside it counts it too. The denominator is the file's own list,
// and where the host has not read it the line stops at the chosen count
export function chosenHaplotypesText(
  asked: readonly string[],
  inFile?: number,
  reference?: string,
) {
  const haplotypes = asked.filter(prefix => prefix.includes('#')).length
  const chosen =
    haplotypes === asked.length
      ? counted(asked.length, 'chosen haplotype', 'chosen haplotypes')
      : haplotypes === 0
        ? counted(asked.length, 'chosen sample', 'chosen samples')
        : `${groupDigits(asked.length)} chosen haplotypes or samples`
  const unit = haplotypes === asked.length ? '' : ' haplotypes'
  const named = reference === undefined ? chosen : `${reference} and ${chosen}`
  return asked.length === 0
    ? undefined
    : inFile === undefined
      ? named
      : `${named} of ${groupDigits(inFile)}${unit} in the file`
}

// The sample of the graph's reference where its walk is among those drawn and
// not among those `asked` for
export function drawnReferenceSample(
  graph: Pick<Graph, 'paths' | 'referencePath'>,
  asked: readonly string[],
) {
  const origin = graph.referencePath && pathOrigin(graph.referencePath).name
  return origin &&
    (graph.paths ?? []).some(path => pathOrigin(path.name).name === origin) &&
    !asked.some(prefix => panSNMatchesPrefix(origin, prefix))
    ? panSNSample(origin)
    : undefined
}

const walksUnit = (graph: Graph, n: number) =>
  graph.threadFold
    ? `${counted(n, 'haplotype', 'haplotypes')}${countsDrawn(graph) ? ' drawn through' : ''}`
    : walksRevisit(graph)
      ? counted(n, 'walk pass', 'walk passes')
      : counted(n, 'walk', 'walks')

// What a thickness runs over, least to most, and how wide each end is drawn
export interface WidthRange {
  lead?: string
  ends: readonly [string, string]
  tail?: string
  fromPx: number
  toPx: number
}

// The passes a width by walks spans, one to the most, and how wide the
// channel draws each end
export function walkScaleEnds(
  graph: Graph,
  channel: NumberChannel,
): WidthRange {
  const most = channel.scale?.domainMax ?? 1
  const px = compileWidthScale(channel.scale)
  return { ends: ['1', walksUnit(graph, most)], fromPx: px(1), toPx: px(most) }
}

// One thickness as a bar, a range of them as a wedge from its thin end to
// its thick, thick end first where the channel's legend is descending
export function widthRangeEntry(
  key: string,
  { lead = '', ends, tail = '', fromPx, toPx }: WidthRange,
  ink: number,
  channel?: Legended | null,
): GraphKeyEntry {
  const descending = channel?.legend?.descending === true
  return fromPx === toPx
    ? entry(key, `${lead}${ends[1]}${tail}`, { kind: 'width', ink, px: toPx })
    : entry(
        key,
        `${lead}${(descending ? ends.toReversed() : ends).join(' to ')}${tail}`,
        {
          kind: 'wedge',
          ink,
          fromPx: descending ? toPx : fromPx,
          toPx: descending ? fromPx : toPx,
        },
      )
}

const KEY_SAMPLES = 9

const FIELD_WORDS: Readonly<Record<string, string>> = {
  node: 'node',
  order: 'load order',
  depth: 'depth',
  haplotypes: 'haplotypes',
  length: 'length',
  rank: 'rank',
  position: 'position',
  frequency: 'frequency',
  lifted: 'lifted',
  walk: 'sole walk',
  sample: 'sole sample',
  haplotype: 'sole haplotype',
  gene: 'gene name',
  from: 'node left',
  to: 'node entered',
  skipped: 'bp skipped',
  drawnThrough: 'haplotypes drawn through',
  haplotypeCount: 'haplotype count',
} satisfies Record<
  LinkField | NodeField | GeneField | 'drawnThrough' | 'haplotypeCount',
  string
>

const fieldWords = (field: string) => FIELD_WORDS[field] ?? field

const countsDrawn = ({ nodes }: Graph) => nodes.some(node => node.countsDrawn)

// `field` as a key names it: where a fold can't say who walks the reference, a
// depth counts what is drawn, and some marks have no count of haplotypes
const keyedField = (graph: Graph, field: string) =>
  !countsDrawn(graph)
    ? field
    : field === 'depth'
      ? 'drawnThrough'
      : field === 'haplotypes'
        ? 'haplotypeCount'
        : field

const fieldValueText = (field: string, value: number) =>
  field === 'length' || field === 'skipped'
    ? formatBp(value)
    : field === 'frequency'
      ? `${roundDepth(value * 100)}%`
      : groupDigits(roundDepth(value))

const isContinuous = (scale: ColorScale | NumberScale | undefined) =>
  scale?.type === undefined ||
  scale.type === 'linear' ||
  scale.type === 'log' ||
  scale.type === 'sqrt'

function keyValues(
  scale: ColorScale | NumberScale | undefined,
  values: () => readonly FieldValue[],
) {
  const [min, max] = isContinuous(scale)
    ? [
        scale?.domainMin ?? scale?.domain?.[0],
        scale?.domainMax ?? scale?.domain?.at(-1),
      ].map(end => (end === undefined ? undefined : Number(end)))
    : []
  return min !== undefined && max !== undefined
    ? Array.from(
        { length: KEY_SAMPLES },
        (_, i) => min + ((max - min) * i) / (KEY_SAMPLES - 1),
      )
    : [
        ...new Set(
          (scale?.type === 'identity' ? undefined : scale?.domain) ?? values(),
        ),
      ]
        .filter(value => value !== '')
        .slice(0, KEY_SAMPLES)
}

function keyRange(field: string, scale: ColorScale | NumberScale | undefined) {
  if (!isContinuous(scale)) {
    return undefined
  }
  const min = scale?.domainMin ?? scale?.domain?.[0]
  const max = scale?.domainMax ?? scale?.domain?.at(-1)
  return min === undefined || max === undefined
    ? undefined
    : min === max
      ? fieldValueText(field, Number(min))
      : `${fieldValueText(field, Number(min))} to ${fieldValueText(field, Number(max))}`
}

const HASHED_BANDS = 5

// A few of the hues a scale hashes its values to, as hard-edged bands
function hashedEntry(
  key: string,
  field: string,
  values: readonly FieldValue[],
  inkAt: (value: FieldValue) => number,
): GraphKeyEntry {
  const inks = [...new Set(values)].slice(0, HASHED_BANDS).map(inkAt)
  return {
    key,
    text: `a random hue per ${fieldWords(field)}`,
    swatch: {
      kind: 'scale',
      stops: inks.flatMap((ink, i) => [
        { offset: i / inks.length, ink },
        { offset: (i + 1) / inks.length, ink },
      ]),
    },
  }
}

function channelEntry(
  key: string,
  text: string,
  field: string,
  scale: ColorScale | NumberScale | undefined,
  values: () => readonly FieldValue[],
  inkAt: (value: FieldValue) => number,
): GraphKeyEntry {
  const sampled = keyValues(scale, values)
  const under = keyRange(field, scale)
  return {
    key,
    text,
    ...(under ? { under } : {}),
    swatch: {
      kind: 'scale',
      stops: sampled.map((value, i) => ({
        offset: sampled.length > 1 ? i / (sampled.length - 1) : 0,
        ink: onPaper(inkAt(value)),
      })),
    },
  }
}

const CLASS_CHIPS = 8

interface KeyClass {
  text: string
  member: FieldValue
}

// What a colour's scale and a width's share of what names their classes
type ClassScale = Pick<ColorScale | NumberScale, 'domain' | 'names' | 'unknown'>

function thresholdClasses(
  field: string,
  scale: ClassScale,
  values: readonly FieldValue[],
): KeyClass[] {
  const cuts = thresholdCuts(scale.domain)
  const cut = (i: number) => fieldValueText(field, cuts[i]!)
  const bounds = (bin: number) =>
    cuts.length === 0
      ? 'every value'
      : bin === 0
        ? `under ${cut(0)}`
        : bin === cuts.length
          ? `${cut(bin - 1)} or more`
          : `${cut(bin - 1)} to under ${cut(bin)}`
  const firstIn = new Map<number, FieldValue>()
  for (const value of values) {
    const bin = binOf(cuts, Number(value))
    if (!firstIn.has(bin)) {
      firstIn.set(bin, value)
    }
  }
  return [...firstIn]
    .toSorted(([a], [b]) => a - b)
    .map(([bin, member]) => ({
      text: scale.names?.[bin] ?? bounds(bin),
      member,
    }))
}

function ordinalClasses(
  scale: ClassScale,
  values: readonly FieldValue[],
): KeyClass[] {
  const domain = (scale.domain ?? []).map(String)
  const drawn = [...new Set(values.map(String))]
  const outside = drawn.filter(value => !domain.includes(value))
  const sharesUnknown = scale.unknown !== undefined && domain.length > 0
  return [
    ...domain.flatMap((value, i) =>
      drawn.includes(value)
        ? [{ text: scale.names?.[i] ?? value, member: value }]
        : [],
    ),
    ...(sharesUnknown
      ? outside.slice(0, 1).map(member => ({ text: 'other', member }))
      : outside.map(member => ({ text: member, member }))),
  ]
}

// A threshold or ordinal colour scale as a chip per class the drawing holds,
// under a heading, and one for the marks with no value; undefined for any
// other scale, and one of more classes than a key lists
function classedEntries(
  key: string,
  heading: string,
  field: string,
  channel: MarkColorChannel,
  values: readonly FieldValue[],
  inkAt: (value: FieldValue) => number,
): GraphKeyEntry[] | undefined {
  const scale = channel.scale ?? {}
  const valued = values.filter(value => !lacksColorValue(scale.type, value))
  const classes =
    scale.type === 'threshold'
      ? thresholdClasses(field, scale, valued)
      : scale.type === 'ordinal'
        ? ordinalClasses(scale, valued)
        : undefined
  const chip = (id: string, text: string, member: FieldValue) =>
    entry(`${key}-${id}`, text, { kind: 'chip', ink: onPaper(inkAt(member)) })
  const chips = (classes ?? []).map(({ text, member }, i) =>
    chip(String(i), text, member),
  )
  return classes === undefined || classes.length > CLASS_CHIPS
    ? undefined
    : [
        {
          key: `${key}-title`,
          text: '',
          strong: channel.legend?.title ?? heading,
        },
        ...(channel.legend?.descending === true ? chips.toReversed() : chips),
        ...(valued.length < values.length
          ? [
              chip(
                'none',
                channel.legend?.invalid ?? `no ${fieldWords(field)}`,
                undefined,
              ),
            ]
          : []),
      ]
}

// A colour channel's rows: a few of the hues a scale hashes, a chip per class,
// or the scale as a bar over its range
const colorEntries = (
  key: string,
  heading: string,
  field: string,
  channel: MarkColorChannel,
  values: () => readonly FieldValue[],
  inkAt: (value: FieldValue) => number,
) =>
  hashesValues(channel.scale)
    ? legended([hashedEntry(key, field, values(), inkAt)], channel, key)
    : (classedEntries(key, heading, field, channel, values(), inkAt) ??
      legended(
        [channelEntry(key, heading, field, channel.scale, values, inkAt)],
        channel,
        key,
      ))

// The thickness of marks by a field: the least and the most of it drawn as
// one range, each class of a threshold or ordinal scale as a bar, and the
// marks with no value for it as a bar of their own. A range ends where the
// scale stops widening, at `5 kb or more`
function widthsByField(
  key: string,
  field: string,
  channel: NumberChannel,
  values: readonly FieldValue[],
  ink: number,
): GraphKeyEntry[] {
  const { scale = {} } = channel
  const pxAt = compileWidthScale(scale)
  const valued = values.filter(value => !lacksColorValue(scale.type, value))
  const bar = (id: string, text: string, member: FieldValue) =>
    entry(`${key}-${id}`, text, { kind: 'width', ink, px: pxAt(member) })
  const classes =
    scale.type === 'threshold'
      ? thresholdClasses(field, scale, valued)
      : scale.type === 'ordinal'
        ? ordinalClasses(scale, valued)
        : undefined
  const lead = `${fieldWords(field)} `
  const numbers = valued.map(Number)
  const held = scale.clamp !== false && isContinuous(scale)
  const least = minOf(numbers)
  const most = maxOf(numbers)
  const from = held ? Math.max(least, scale.domainMin ?? least) : least
  const to = held ? Math.min(most, scale.domainMax ?? most) : most
  const names = scale.names ?? []
  const keyed =
    valued.length === 0
      ? []
      : classes === undefined
        ? [
            {
              ...(names.length > 0 ? { under: names.join(' to ') } : {}),
              ...widthRangeEntry(
                key,
                {
                  lead,
                  ends: [
                    `${fieldValueText(field, from)}${least < from ? ' or less' : ''}`,
                    `${fieldValueText(field, to)}${most > to ? ' or more' : ''}`,
                  ],
                  fromPx: pxAt(from),
                  toPx: pxAt(to),
                },
                ink,
                channel,
              ),
            },
          ]
        : classes.length > CLASS_CHIPS
          ? [entry(key, `${lead}in ${groupDigits(classes.length)} classes`)]
          : classes.map(({ text, member }, i) =>
              bar(String(i), `${lead}${text}`, member),
            )
  return [
    ...keyed,
    ...(valued.length < values.length
      ? [bar('none', `no ${fieldWords(field)}`, undefined)]
      : []),
  ]
}

// The deepest and shallowest of the `shown` nodes, or every node, deepest
// first; one where they share a depth, none where there are none
function depthEnds(graph: Graph, shown?: ReadonlySet<string>) {
  let min = Infinity
  let max = -Infinity
  for (const { id, depth } of graph.nodes) {
    if (!shown || shown.has(id)) {
      min = Math.min(min, depth)
      max = Math.max(max, depth)
    }
  }
  return min < max ? [max, min] : min === max ? [max] : []
}

const FREQUENCY_ENDS = [0.1, 1] as const

const keyStops = (walk: LiftedWalk) =>
  liftedStops(walk).map(({ offset, abgr }) => ({
    offset,
    ink: abgr,
  }))

// A lifted walk's entry: a short bar of its colour or of the scale its lane
// shades by, its name and what its pieces leave out, and the stretch the scale
// runs over. A thread names its haplotypes as sample#haplotype
export function walkKeyEntry(
  walk: LiftedWalk,
  label: string,
  reference: { name?: string; start: number; end: number } | undefined,
  medium?: KeyMedium,
): GraphKeyEntry {
  const key = walkKey(walk, reference, medium)
  const stops = keyStops(walk)
  const thread = walk.count !== undefined
  return {
    key: `walk-${walk.name}`,
    strong:
      walk.label ??
      (thread
        ? threadLabel(
            walk,
            walk.members?.[0] === undefined
              ? label
              : haplotypeName(walk.members[0]),
            walk.picked?.map(haplotypeName),
          )
        : label),
    text: key.gaps,
    under: key.scale,
    hover: thread && walk.count !== 1 ? walk.variation : key.hover,
    swatch:
      stops.length > 1
        ? { kind: 'scale', stops }
        : thread
          ? {
              kind: 'width',
              ink: stops[0]!.ink,
              px: laneWidthPx(walk),
            }
          : { kind: 'swatch', ink: stops[0]!.ink },
    walk,
  }
}

// The pieces of one walk lifted alone as one entry (walkPieces.ts): the bar of
// the scale they share, the haplotype's name, what they leave out, and the
// stretch of the contig the scale runs over, as a walk in one piece has. How
// many pieces there are is in its hover on screen, which has no room for it
// on the name's line, and on a figure's line under it
function piecesKeyEntry(
  pieces: readonly [LiftedWalk, ...LiftedWalk[]],
  label: string,
  medium?: KeyMedium,
): GraphKeyEntry {
  const [first] = pieces
  const { hover: _pieceStretch, ...firstEntry } = walkKeyEntry(
    first,
    label,
    undefined,
    medium,
  )
  const key = piecesKey(pieces, medium)
  return {
    ...firstEntry,
    strong:
      first.members?.[0] === undefined
        ? label
        : haplotypeName(first.members[0]),
    ...(medium === 'print'
      ? { text: `, ${key.pieces}${key.gaps}` }
      : { text: key.gaps, hover: key.pieces }),
    ...(key.scale === undefined ? {} : { under: key.scale }),
  }
}

// Each channel a site encoding states (siteEncoding.ts), the mark that varies
// in it where drawn, and its entry; a channel the table lacks has no entry,
// and the node-width section keys thickness by all the site's haplotypes
export interface SiteChannelKey {
  channel: 'strokeWidth' | 'lightness' | 'ticks'
  field: string
  key: string
  varies: (marks: DrawnMarks) => boolean
  text: (graph: Graph, site: DrawnSite) => string
  swatch?: (marks: DrawnMarks) => GraphKeySwatch | undefined
}

export const SITE_CHANNEL_KEYS: readonly SiteChannelKey[] = [
  {
    channel: 'lightness',
    field: 'reaching',
    key: 'site-pale',
    varies: marks => marks.paleBand !== undefined,
    text: () => SITE_PALE_KEY,
    // the thickest pale stretch in view, as it is drawn
    swatch: ({ paleBand }) => paleBand && { kind: 'width', ...paleBand },
  },
  {
    channel: 'ticks',
    field: 'lengths',
    key: 'site-tick',
    varies: marks => marks.lengthTicks || marks.groupTicks,
    text: (graph, site) =>
      site.strokeWidth?.field === 'reaching'
        ? SITE_TICK_KEY
        : siteGroupTickKey(graph.threadFold?.belowBp ?? 0),
  },
]

// Each channel and field a site encoding states
export const siteStatements = (site: DrawnSite) => [
  { channel: 'strokeWidth', field: site.strokeWidth?.field },
  ...(site.lightness
    ? [{ channel: 'lightness', field: site.lightness.field }]
    : []),
  ...(site.ticks ? [{ channel: 'ticks', field: 'lengths' }] : []),
]

// The site encoding a key reads: the one the drawing drew
export const keyedSiteEncoding = (graph: Graph, o: GraphKeyOptions) =>
  drawnSiteEncoding(graph, o.spec)

// Each channel a fold's site encoding states that a drawn band varies in
function siteEntries(graph: Graph, o: GraphKeyOptions): GraphKeyEntry[] {
  const site = keyedSiteEncoding(graph, o)
  const channels = siteStatements(site).flatMap(statement =>
    SITE_CHANNEL_KEYS.filter(
      row =>
        row.channel === statement.channel &&
        row.field === statement.field &&
        row.varies(o.marks),
    ),
  )
  // the sites a fold hid before the drawing that the drawing places in view,
  // none of which its collapse can hold, since the fold left nothing of them
  const hidden = o.marks.hiddenSites
  const hiddenCommon = commonCount(hidden)
  // without walks, those and the sites the drawing collapses, which are
  // under the larger of the fold's threshold, where it hid one in view, and
  // the collapse's
  const walkless = hidden.size + o.marks.foldedSites.size
  const keysCounts = o.counts ?? true
  const { breaks = [], gaps: everyGap = [] } = graph.threadFold ?? {}
  const gaps = everyGap.filter((_, i) => o.marks.gaps.has(i))
  const enlarged = o.marks.enlarged
    ? [
        entry('enlarged', DRAWN_LARGER),
        // a row for each size of capsule in view
        ...KEPT_CAPSULE.sizes.flatMap(({ lengthPx }, k) =>
          o.marks.capsulesPx.has(lengthPx)
            ? [
                entry(`capsule${k}`, capsuleText(k), {
                  kind: 'tube',
                  ink: REFERENCE_RAMP_ALT_COLOR,
                  px: lengthPx,
                }),
              ]
            : [],
        ),
      ]
    : []
  return graph.threadFold
    ? [
        ...(keysCounts && hidden.size > 0
          ? [
              entry(
                'folded',
                foldedSitesText(
                  hidden.size,
                  hiddenCommon,
                  graph.threadFold.belowBp,
                ),
              ),
            ]
          : []),
        ...(keysCounts && graph.threadFold.uncounted
          ? [entry('folded', hiddenUnderText(graph.threadFold.belowBp))]
          : []),
        ...(keysCounts && gaps.length > 0
          ? [entry('gaps', assemblyGapsText(gaps))]
          : []),
        ...(keysCounts && breaks.length > 0
          ? [entry('breaks', breaksText(breaks, referenceBp(graph)))]
          : []),
        ...channels.flatMap(row =>
          legended(
            [entry(row.key, row.text(graph, site), row.swatch?.(o.marks))],
            row.channel === 'lightness'
              ? o.spec.sites?.encoding?.lightness
              : undefined,
            row.key,
          ),
        ),
      ]
    : keysCounts && o.coarseTier
      ? [...enlarged, entry('folded', NOT_EVERY_CHANGE)]
      : keysCounts && walkless > 0
        ? [
            ...enlarged,
            entry(
              'folded',
              foldedSitesText(
                walkless,
                hiddenCommon + commonCount(o.marks.foldedSites),
                Math.max(
                  hidden.size > 0 ? (graph.variantFold?.belowBp ?? 0) : 0,
                  widestHiddenBp(graph, hidden) + 1,
                  o.marks.foldedUnderBp,
                ),
              ),
            ),
          ]
        : enlarged
}

// The most reference a hidden site spans. A fold without walks sizes each
// allele of a site alone, so a deletion that runs through two short alleles is
// hidden at any size, and the key's bound has to hold it
const widestHiddenBp = (graph: Graph, hidden: ReadonlyMap<number, boolean>) => {
  let widest = 0
  for (const index of hidden.keys()) {
    const site = graph.hiddenSites?.[index]
    if (site) {
      widest = Math.max(widest, site.end - site.start)
    }
  }
  return widest
}

// how many sites most haplotypes carry, of sites keyed to that
const commonCount = (sites: ReadonlyMap<unknown, boolean>) => {
  let common = 0
  for (const carried of sites.values()) {
    if (carried) {
      common++
    }
  }
  return common
}

const roundedUp = (bp: number) => {
  const step = 10 ** Math.max(0, Math.floor(Math.log10(bp)) - 1)
  return Math.ceil(bp / step) * step
}

// what a fold hid: `sites` under `underBp`, `common` of them carried by most
// haplotypes
export const foldedSitesText = (
  sites: number,
  common: number,
  underBp: number,
) =>
  `${counted(sites, 'variant', 'variants')} under ${formatBp(roundedUp(underBp))} hidden${
    common > 0 ? `, ${groupDigits(common)} in most haplotypes` : ''
  }`

// the same where how many a fold hid can't be known, as from an events file's
// lines, but the size it hid them under is
export const hiddenUnderText = (underBp: number) =>
  `Variants under ${formatBp(roundedUp(underBp))} hidden`

// the bp of the reference drawn
const referenceBp = (graph: Graph) => {
  const placed = graph.nodes.flatMap(({ stable, length }) =>
    stable?.rank === 0 ? [[stable.start, stable.start + length] as const] : [],
  )
  return maxOf(placed.map(([, end]) => end)) - minOf(placed.map(([s]) => s))
}

// The haplotypes whose walks break off inside a drawing of `drawnBp` of the
// reference, which nothing drawn there says: where, near the middle one of
// their breaks or between the outermost where those are more than a sixth of
// the drawing apart, and what the graph lacks of each past it. It does not say
// they leave the reference: the graph does not say what it lacks
export function breaksText(
  breaks: NonNullable<NonNullable<Graph['threadFold']>['breaks']>,
  drawnBp: number,
) {
  const at = breaks.map(b => b.at).toSorted((a, b) => a - b)
  const missing = breaks.map(b => b.missingBp)
  const [least, most] = [at[0]!, at.at(-1)!]
  const middle = at[Math.floor(at.length / 2)]!
  const [unit, name] = most >= 1e6 ? [1e6, 'Mb'] : [1e3, 'kb']
  // the fewest that put a place within a tenth of the drawing
  const decimals = Math.max(0, Math.ceil(Math.log10((5 * unit) / drawnBp)))
  const place = (bp: number) => (bp / unit).toFixed(decimals)
  const where =
    most - least > drawnBp / 6 && place(least) !== place(most)
      ? `between ${place(least)} and ${place(most)} ${name}`
      : `near ${place(middle)} ${name}`
  const haplotypes = new Set(breaks.map(b => b.haplotype)).size
  return `${counted(haplotypes, 'haplotype breaks', 'haplotypes break')} off ${where}: ${formatBpSpan(minOf(missing), maxOf(missing))} of ${haplotypes === 1 ? 'it' : 'each'} is left out`
}

// The haplotypes whose walks stop at a gap in their assembly in view, which
// nothing drawn there says either
function assemblyGapsText(gaps: readonly { haplotype: string }[]) {
  const haplotypes = new Set(gaps.map(g => g.haplotype)).size
  return haplotypes === 1
    ? '1 haplotype has a gap in its assembly here'
    : `${groupDigits(haplotypes)} haplotypes have a gap in their assembly here`
}

// a box the tube map draws whose node the ramp does not place
function tubeBoxOffRamp(
  { layout, graph }: Pick<TubeMapDrawing, 'layout' | 'graph'>,
  ramp: ReferenceRamp,
) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  return layout.nodes.some(box => {
    const node = box.order >= 0 ? byId.get(box.name) : undefined
    return !!node && !node.placeholder && rampFraction(node, ramp) === undefined
  })
}

export function graphKey(
  graph: Graph,
  layout: Pick<LayoutResult, 'tubeMap' | 'compressed'>,
  o: GraphKeyOptions,
) {
  const reference = keyReferenceName(
    graph,
    o.region,
    o.referenceName,
    o.spec.labels?.reference,
  )
  const label = o.walkLabel ?? ((name: string) => name)
  const drawsNodes = o.drawsNodes ?? !layout.tubeMap
  const lifts = o.panels ?? (o.lift ? [o.lift] : [])
  const lifted = lifts.length > 0
  // under threads.mark 'line' the walks are lines over nodes and links in
  // their own colours and widths, which the key names as it does unlifted
  const lined = lifted && o.spec.threads?.mark === 'line'
  const recoloured = lifted && !lined
  const fadedAlpha = lifts[0]?.fadedAlpha ?? FADED_ALPHA
  const fadedInk = fadeAbgr(LIFT_BACKDROP_COLOR, fadedAlpha)
  const paint = graphPaint(o.spec, graph)
  const ramp = paint.ramp
  const compact = !!o.compact
  const counts = o.counts ?? true

  // a node off the reference as drawn: a tube map's box, else a piece of
  // tube, where a square chip matched nothing a force layout draws
  const rampReference =
    ramp?.positionContig === undefined
      ? reference
      : keyReferenceName(
          graph,
          { refName: ramp.positionContig },
          o.referenceName,
          o.spec.labels?.reference,
        )
  const offReference = (key: string) =>
    entry(
      key,
      offPathText(rampReference),
      layout.tubeMap
        ? { kind: 'chip', ink: REFERENCE_RAMP_ALT_COLOR }
        : { kind: 'tube', ink: REFERENCE_RAMP_ALT_COLOR },
    )
  const rampEntries: GraphKeyEntry[] =
    ramp && !recoloured
      ? [
          {
            key: 'ramp',
            text: `position on ${rampReference}`,
            under: rangeText(undefined, ramp.start, ramp.start + ramp.span),
            swatch: {
              kind: 'scale',
              stops: rampKeyStops(
                ramp,
                paint.colorAt,
                o.spec.nodes?.encoding?.color?.scale,
              ),
            },
          },
          ...((
            layout.tubeMap
              ? tubeBoxOffRamp(layout.tubeMap, ramp)
              : drawsNodes && o.marks.offReference
          )
            ? [offReference('off')]
            : []),
        ]
      : []

  const nodeColor = o.spec.nodes?.encoding?.color
  const nodeColorField = nodeColor?.field
  const drawnNodeValues = (field: string) => () =>
    graph.nodes
      .filter(
        node =>
          !node.placeholder && (!o.marks.nodes || o.marks.nodes.has(node.id)),
      )
      .map(node => nodeValue(node, field, paint.fields))
  // Rank colours the nodes off the reference, so its row keys a colour only
  // where one of them is drawn on screen: where every node drawn is the
  // reference's, each takes the reference's own colour, whatever the graph
  // holds and the drawing collapsed. Another domain that runs backwards is a
  // ramp read the other way, which colours its nodes and keeps its row.
  const emptyDomain =
    nodeColorField === 'rank' &&
    drawnNodeValues('rank')().every(rank => rank === 0)
  const nodeColorEntries: GraphKeyEntry[] =
    nodeColorField &&
    nodeColorField !== 'position' &&
    !emptyDomain &&
    !recoloured &&
    (layout.tubeMap ? paint.tinted : drawsNodes && o.marks.plainNode)
      ? colorEntries(
          'node-color',
          `nodes by ${fieldWords(keyedField(graph, nodeColorField))}`,
          keyedField(graph, nodeColorField),
          nodeColor,
          drawnNodeValues(nodeColorField),
          paint.colorAt,
        )
      : []

  const walksLabel = (lift: WalkLift) =>
    lift.walks.length === 1
      ? (lift.walks[0]!.label ?? label(lift.walks[0]!.name))
      : 'these walks'
  const fadedTexts = new Set(
    lifts.flatMap(
      lift =>
        fadedKey(
          graph,
          lift,
          o.panels ? "the panel's walk" : walksLabel(lift),
        ) ?? [],
    ),
  )
  // under threads.mark 'line' a graph with a reference keeps the reference's
  // own colours, so what the key greys is off it
  const offReferenceGrey = lined && graph.nodes.some(isBackbone)
  // a faded node keyed by what it is, else the faded links alone
  const fadedNode = lifted && o.marks.plainNode && fadedTexts.size > 0
  const faded = fadedNode
    ? [
        entry(
          'faded',
          fadedTexts.size > 1
            ? "not on the panel's walk"
            : offReferenceGrey && [...fadedTexts][0] === 'other haplotypes'
              ? // a pale stub off the reference
                'added by other haplotypes'
              : [...fadedTexts][0]!,
          offReferenceGrey
            ? // off the reference, what no lifted walk takes is pale grey
              { kind: 'chip', ink: LINE_UNTAKEN_COLOR, rim: LINE_TAKEN_COLOR }
            : lined
              ? {
                  kind: 'chip',
                  ink: fadeAbgr(
                    keyNodeInk(rampEntries.length > 0, false, 1),
                    fadedAlpha,
                  ),
                }
              : {
                  kind: 'chip',
                  ink: fadedInk,
                  ...(fadedAlpha < FADED_ALPHA
                    ? { rim: LIFT_BACKDROP_COLOR }
                    : {}),
                },
        ),
      ]
    : lifted && o.marks.plainLink
      ? [
          entry(
            'faded-links',
            `links not on ${o.panels ? "the panel's walk" : walksLabel(lifts[0]!)}`,
            {
              kind: 'line',
              ink: lined ? fadeAbgr(EDGE_DEFAULT_COLOR, fadedAlpha) : fadedInk,
            },
          ),
        ]
      : []
  const domain = o.lift?.referenceDomain
  const walkReference = domain && { ...domain, name: reference }
  const passEntries = (walk: LiftedWalk, lane: number) => {
    const drawn = walk.walkPasses
    const shown = o.marks.passes.get(lane)
    return !drawn || !shown?.size
      ? []
      : drawn.bundled
        ? drawn.passes
            .slice(0, 1)
            .map(({ title, ink }) =>
              entry(`passes-${walk.name}`, title, { kind: 'swatch', ink }),
            )
        : drawn.passes.flatMap(({ title, ink }, pass) =>
            shown.has(pass)
              ? [
                  entry(`pass-${walk.name}-${pass}`, title, {
                    kind: 'swatch',
                    ink,
                  }),
                ]
              : [],
          )
  }
  const absent =
    o.haplotypes && absentHaplotypesText(graph, o.haplotypes, reference)
  const chosen =
    o.haplotypes &&
    chosenHaplotypesText(
      o.haplotypes,
      o.fileHaplotypes,
      drawnReferenceSample(graph, o.haplotypes),
    )
  const drawnLane = (lane: number) => !o.marks.lanes || o.marks.lanes.has(lane)
  // the pieces of one walk lifted alone, each scale's drawn lanes, which take
  // one row at the first of them
  const piecesOn = new Map<object, LiftedWalk[]>()
  for (const [lane, w] of (o.lift?.walks ?? []).entries()) {
    if (w.contigScale && drawnLane(lane)) {
      pushTo(piecesOn, w.contigScale, w)
    }
  }
  const walkEntries: GraphKeyEntry[] = [
    ...(o.panels
      ? []
      : (o.lift?.walks ?? []).flatMap((w, lane) => {
          const [first, ...rest] =
            (w.contigScale ? piecesOn.get(w.contigScale) : undefined) ?? []
          if (!drawnLane(lane) || (first && first !== w)) {
            return []
          }
          const name = w.label ?? label(w.name)
          const keyed = first
            ? piecesKeyEntry([first, ...rest], name, o.medium)
            : walkKeyEntry(w, name, walkReference, o.medium)
          // a walk drawn as a line is keyed by its line
          const own =
            lined && keyed.swatch?.kind !== 'scale'
              ? {
                  ...keyed,
                  swatch: {
                    kind: 'width' as const,
                    ink: keyStops(w)[0]!.ink,
                    px: LANE_LINE_PX,
                  },
                }
              : keyed
          const channel = o.spec.walks?.find(walk => walk.name === w.name)
            ?.encoding?.color
          const walkEntry = legended([own], channel, `walk-${w.name}`)[0] ?? own
          const title = channel?.legend?.title
          const [only, ...more] = keyStops(w)
          return !counts && w.count !== undefined
            ? title !== undefined &&
              only &&
              more.length === 0 &&
              o.marks.laneInks.has(only.ink)
              ? [
                  entry(`walk-title-${only.ink}-${title}`, title, {
                    kind: 'swatch',
                    ink: only.ink,
                  }),
                ]
              : []
            : [
                compact && w.count !== undefined
                  ? {
                      ...walkEntry,
                      strong: first
                        ? threadCount(w)
                        : threadLabel(w, threadCount(w)),
                    }
                  : walkEntry,
                ...passEntries(w, lane),
              ]
        })),
    ...(recoloured && o.marks.offReference ? [offReference('lift-off')] : []),
    ...faded,
    ...(!o.panels && o.lift && o.marks.threads
      ? [
          entry('walk-passes', passesKey(o.lift.walks), {
            kind: 'threads',
            ink: THREAD_INK,
          }),
        ]
      : []),
    ...(lifted && (o.marks.headsAlong || o.marks.headsAgainst)
      ? [
          entry(
            'lane-heads',
            o.marks.headsAlong ? LANE_HEADS_KEY : LANE_HEADS_AGAINST_KEY,
            {
              kind: 'heads',
              ink: THREAD_INK,
              haloed: o.marks.headsHaloed,
              ...(o.marks.headsAlong ? {} : { against: true as const }),
            },
          ),
        ]
      : []),
    ...(lifted && o.marks.stepHeads
      ? [
          entry('step-heads', STEP_HEADS_KEY, {
            kind: 'heads',
            ink: THREAD_INK,
            haloed: false,
          }),
        ]
      : []),
    ...(chosen ? [entry('chosen', chosen)] : []),
    ...(absent ? [entry('absent', absent)] : []),
  ].filter((e, i, all) => all.findIndex(other => other.key === e.key) === i)

  // under a lift, a thickness is keyed in the backdrop's ink at full strength
  const keyInk = (ink: number) => (recoloured ? LIFT_BACKDROP_COLOR : ink)
  const rangeEntry = (
    key: string,
    range: WidthRange,
    ink: number,
    channel?: Legended | null,
  ) => widthRangeEntry(key, range, keyInk(ink), channel)
  const nodeChannel = o.spec.nodes?.encoding?.strokeWidth ?? {}
  const linkChannel = o.spec.links?.encoding?.strokeWidth ?? {}
  const linearDepth = isDepthLinear(nodeChannel)
  const [deepest, shallowest = deepest] = depthEnds(graph, o.marks.nodes)
  const frequencyEnds = [
    `${FREQUENCY_ENDS[0] * 100}%`,
    `${FREQUENCY_ENDS[1] * 100}%`,
  ] as const
  const linksByWalks = isDepthLinear(linkChannel) && !o.marks.ribbons
  const nodeRange: WidthRange | undefined = linearDepth
    ? walkScaleEnds(graph, nodeChannel)
    : nodeChannel.field === 'frequency'
      ? {
          ...(graph.nodes.some(n => n.frequency !== undefined)
            ? { lead: 'AF ' }
            : { tail: ' of haplotypes' }),
          ends: frequencyEnds,
          fromPx: paint.widthAt(FREQUENCY_ENDS[0]),
          toPx: paint.widthAt(FREQUENCY_ENDS[1]),
        }
      : nodeChannel.field === 'depth' &&
          nodeChannel.scale?.type === 'sqrt' &&
          deepest !== undefined &&
          shallowest !== undefined
        ? {
            lead: `${fieldWords(keyedField(graph, 'depth'))} `,
            ends: [
              groupDigits(roundDepth(shallowest)),
              groupDigits(roundDepth(deepest)),
            ],
            fromPx: paint.widthAt(shallowest),
            toPx: paint.widthAt(deepest),
          }
        : undefined
  const linkRange = walkScaleEnds(graph, linkChannel)
  // one row keys both only where one count draws one width on either
  const linksWithNodes =
    drawsNodes &&
    linearDepth &&
    linksByWalks &&
    nodeRange?.fromPx === linkRange.fromPx &&
    nodeRange.toPx === linkRange.toPx &&
    nodeRange.ends[1] === linkRange.ends[1]
  const nodeField = nodeChannel.field
  const nodeValues =
    nodeField === undefined || linearDepth
      ? []
      : graph.nodes
          .filter(n => !n.placeholder && (o.marks.nodes?.has(n.id) ?? true))
          .map(n => NODE_ACCESSORS[nodeField](n, paint.fields))
  const keyedByField =
    drawsNodes && !linearDepth && nodeField !== undefined && o.marks.widthsVary
  const fieldWidths = keyedByField
    ? widthsByField(
        'width',
        keyedField(graph, nodeField),
        nodeChannel,
        nodeRange ? nodeValues.filter(v => v === undefined) : nodeValues,
        keyInk(REFERENCE_RAMP_ALT_COLOR),
      )
    : []
  const nodeWidthEntries =
    drawsNodes &&
    nodeRange &&
    (o.marks.widthsVary || (linksWithNodes && o.marks.linkWidthsVary))
      ? [
          rangeEntry(
            'width',
            nodeRange,
            REFERENCE_RAMP_ALT_COLOR,
            o.spec.nodes?.encoding?.strokeWidth,
          ),
        ]
      : []
  const linkWidthEntries =
    drawsNodes && linksByWalks && !linksWithNodes && o.marks.linkWidthsVary
      ? [
          rangeEntry(
            'link-width',
            compact ? { ...linkRange, lead: 'links ' } : linkRange,
            EDGE_DEFAULT_COLOR,
            o.spec.links?.encoding?.strokeWidth,
          ),
        ]
      : []
  const nodeEntries = legended(
    counts ? [...nodeWidthEntries, ...fieldWidths] : [],
    nodeRange ? nodeChannel : { legend: nodeChannel.legend },
    'node-width',
  )
  const linkField = linkChannel.field
  const linkFieldWidths =
    drawsNodes &&
    !linksByWalks &&
    !o.marks.ribbons &&
    linkField !== undefined &&
    o.marks.linkWidthsVary
      ? widthsByField(
          'link-width',
          keyedField(graph, linkField),
          linkChannel,
          graph.edges.map((edge, i) =>
            LINK_ACCESSORS[linkField](edge, i, paint.fields),
          ),
          keyInk(EDGE_DEFAULT_COLOR),
        )
      : []
  const linkEntries = legended(
    counts ? [...linkWidthEntries, ...linkFieldWidths] : [],
    linksByWalks ? linkChannel : { legend: linkChannel.legend },
    'link-width',
  )

  const links = o.spec.links?.encoding
  const linkValues = (field: LinkField) => () =>
    graph.edges.map((edge, i) => LINK_ACCESSORS[field](edge, i, paint.fields))
  const linksDrawn = drawsNodes && !recoloured && o.marks.plainLink
  const linkColorField = links?.color?.field
  const linkColorEntries: GraphKeyEntry[] =
    linksDrawn &&
    linkColorField &&
    links.color &&
    // no count of haplotypes where a fold can't say who takes any of them
    !(
      countsDrawn(graph) &&
      linkValues(linkColorField)().every(value => value === undefined)
    )
      ? (classedEntries(
          'link-color',
          `links by ${fieldWords(keyedField(graph, linkColorField))}`,
          keyedField(graph, linkColorField),
          links.color,
          linkValues(linkColorField)(),
          value => paint.linkColorAt(value),
        ) ??
        legended(
          [
            channelEntry(
              'link-color',
              `links by ${fieldWords(keyedField(graph, linkColorField))}`,
              keyedField(graph, linkColorField),
              links.color.scale,
              linkValues(linkColorField),
              value => paint.linkColorAt(value),
            ),
          ],
          links.color,
          'link-color',
        ))
      : []
  const linkOpacityField = links?.opacity?.field
  const linkOpacityEntries: GraphKeyEntry[] =
    linksDrawn && linkOpacityField
      ? [
          channelEntry(
            'link-opacity',
            `link opacity by ${FIELD_WORDS[linkOpacityField]}`,
            linkOpacityField,
            links.opacity?.scale,
            linkValues(linkOpacityField),
            value =>
              fadeAbgr(
                paint.flatLinkInk(EDGE_DEFAULT_COLOR),
                paint.linkAlphaAt(value),
              ),
          ),
        ]
      : []
  const nodeOpacity = o.spec.nodes?.encoding?.opacity
  const nodeOpacityField = nodeOpacity?.field
  const nodeOpacityEntries: GraphKeyEntry[] =
    drawsNodes &&
    !recoloured &&
    o.marks.plainNode &&
    nodeOpacityField &&
    nodeOpacityField !== 'lifted'
      ? [
          channelEntry(
            'node-opacity',
            `node opacity by ${FIELD_WORDS[nodeOpacityField]}`,
            nodeOpacityField,
            nodeOpacity.scale,
            () => [],
            value =>
              fadeAbgr(
                cssAbgr(o.spec.nodes?.encoding?.color?.value ?? '') ??
                  REFERENCE_RAMP_ALT_COLOR,
                paint.nodeAlphaAt(value),
              ),
          ),
        ]
      : []
  const deletionField = o.spec.deletions?.encoding?.strokeWidth?.field
  const deletionValues =
    deletionField && drawsNodes && (o.marks.archSkip || o.marks.longSkip)
      ? deletionEdges(graph)
          .filter(({ edgeIndex }) => {
            const { swapped } = graph.edges[edgeIndex]!
            return (
              !o.marks.foldedSkips.has(edgeIndex) &&
              (!swapped || !!swapped.shared)
            )
          })
          .map(d =>
            Number(
              LINK_ACCESSORS[deletionField](
                graph.edges[d.edgeIndex]!,
                d.edgeIndex,
                paint.fields,
              ),
            ),
          )
          .filter(Number.isFinite)
      : []
  const deletionEnds = deletionValues.length
    ? [
        ...new Set([
          deletionValues.reduce((a, b) => Math.max(a, b)),
          deletionValues.reduce((a, b) => Math.min(a, b)),
        ]),
      ]
    : []
  const deletionInk = o.marks.archSkip
    ? EDGE_DEFAULT_COLOR
    : EDGE_DELETION_COLOR
  const [deletionMost, deletionLeast = deletionMost] = deletionEnds
  const deletionWidthEntries =
    deletionMost === undefined || deletionLeast === undefined
      ? []
      : [
          rangeEntry(
            'deletion-width',
            {
              ...(deletionField === 'skipped'
                ? {
                    lead: 'skips ',
                    ends: [formatBp(deletionLeast), formatBp(deletionMost)],
                  }
                : {
                    lead: 'skip, ',
                    ends: [
                      groupDigits(roundDepth(deletionLeast)),
                      walksUnit(graph, roundDepth(deletionMost)),
                    ],
                  }),
              fromPx: paint.deletionWidthAt(deletionLeast),
              toPx: paint.deletionWidthAt(deletionMost),
            },
            deletionInk,
            o.spec.deletions?.encoding?.strokeWidth,
          ),
        ]

  const skipInk = recoloured
    ? fadeAbgr(EDGE_DELETION_COLOR, fadedAlpha)
    : EDGE_DELETION_COLOR
  const notShownEntries: GraphKeyEntry[] =
    drawsNodes && o.marks.placeholder
      ? [
          {
            ...entry('not-shown', abridgedKeyText(o.abridged, o.medium), {
              kind: 'hollow',
              ink: NOT_LOADED_FILL_COLOR,
              rim: NOT_LOADED_COLOR,
              rimPx: NOT_LOADED_RIM_PX,
            }),
            ...hollowUnder(abridgedCountText(o.abridged), o.unlabelled),
          },
        ]
      : []
  // under a lift every head is a walk's, keyed with the walks
  const linkHeadEntries: GraphKeyEntry[] =
    drawsNodes && (o.marks.linkHeads || o.marks.linkHeadsAgainst)
      ? [
          entry(
            'link-heads',
            o.marks.linkHeads ? LINK_HEADS_KEY : LINK_HEADS_AGAINST_KEY,
            {
              kind: 'heads',
              ink: EDGE_DEFAULT_COLOR,
              haloed: true,
            },
          ),
        ]
      : []
  const lineEndEntries: GraphKeyEntry[] =
    drawsNodes && o.marks.ends
      ? [
          entry('line-end', LINE_END_KEY, {
            kind: 'lineEnd',
            ink: THREAD_INK,
            node: keyNodeInk(rampEntries.length > 0, recoloured, fadedAlpha),
          }),
        ]
      : []
  const skipText = deletionKey(reference)
  const skipEntries: GraphKeyEntry[] =
    o.marks.litSkip ||
    o.marks.archSkip ||
    (o.marks.turnSkip && !o.marks.longSkip && !o.marks.shortSkip)
      ? [
          entry('deletion', skipText, {
            kind: 'skip',
            ...(o.marks.litSkip && { lane: true as const }),
            ink: o.marks.litSkip
              ? THREAD_INK
              : recoloured
                ? fadedInk
                : EDGE_DEFAULT_COLOR,
          }),
        ]
      : o.marks.longSkip || o.marks.shortSkip
        ? [
            entry('deletion', skipText, {
              kind: 'skip',
              ink: skipInk,
            }),
          ]
        : []

  const swapEntries: GraphKeyEntry[] = o.marks.swappedSkip
    ? [
        entry('swap', SWAP_KEY, {
          kind: 'skip',
          swap: true,
          ...(o.marks.litSwappedSkip && { lane: true as const }),
          // as the skips' row takes it: link grey where every skip is an arch,
          // the deletion ink on a graph without walks
          ink: o.marks.litSwappedSkip
            ? THREAD_INK
            : recoloured
              ? fadedInk
              : graph.paths?.length
                ? EDGE_DEFAULT_COLOR
                : skipInk,
        }),
      ]
    : []
  const openSkipEntries: GraphKeyEntry[] = o.marks.openSkip
    ? [
        entry('open-skip', openSkipKey(reference), {
          kind: 'skip',
          open: true,
          ...(o.marks.litOpenSkip && { lane: true as const }),
          ink: o.marks.litOpenSkip
            ? THREAD_INK
            : recoloured
              ? fadedInk
              : changeInk(!!graph.paths?.length),
        }),
      ]
    : []

  // an inversion's row wherever one is drawn: as the lane over its stretch,
  // or as a lit thread's step over it, which is the same shape in the
  // thread's ink
  const stepped = lifted && o.marks.stepHeads
  const turnEntries: GraphKeyEntry[] =
    o.marks.turnArc || stepped
      ? [
          entry('turn', TURN_KEY, {
            kind: 'turn',
            ink: stepped
              ? THREAD_INK
              : recoloured
                ? fadedInk
                : changeInk(!!graph.paths?.length),
          }),
        ]
      : []

  const { nodes: shown, view } = o.marks
  const marked = new Map(
    (
      o.exons ??
      (o.genePins ?? []).flatMap(({ gene, onReference, exonsByNode }) =>
        exonsByNode.map(e => ({ ...e, gene, onReference })),
      )
    )
      .filter(
        ({ nodeId, stretches }) =>
          (!shown || shown.has(nodeId)) &&
          (!view || stretches.some(stretch => lineMeetsView(stretch, view))),
      )
      .map(({ gene, onReference }) => [gene, onReference] as const),
  )
  // how many genes are named stands on its own where none is outlined
  const namedOf =
    o.exons?.length === 0 && o.genesNamed !== 'reserved'
      ? genesNamedText(o.genesNamed, o.medium)
      : ''
  const wholeGenes = [...marked.keys()].every(g =>
    g.exons.every(e => e.start <= g.start && e.end >= g.end),
  )
  const outlined = wholeGenes ? 'gene' : 'exon'

  // with an arch drawn wider than it spans, the skips' row stands under the
  // line saying changes are drawn larger than scale, with the
  // capsules'
  const siteRows = siteEntries(graph, o)
  const archUnder =
    o.marks.enlargedArch && siteRows.some(e => e.key === 'enlarged')
  const sections: GraphKeySection[] = [
    {
      id: 'ramp',
      group: 'Color',
      entries: [
        ...legended(
          rampEntries.slice(0, 1),
          o.spec.nodes?.encoding?.color,
          'ramp',
        ),
        ...rampEntries.slice(1),
      ],
    },
    {
      id: 'node-color',
      group: 'Color',
      entries: nodeColorEntries,
    },
    {
      id: 'link-color',
      group: 'Color',
      entries: linkColorEntries,
    },
    { id: 'walks', group: 'Walks', entries: walkEntries },
    {
      id: 'node-width',
      ...(compact
        ? {}
        : {
            group: linksWithNodes ? 'Thickness' : 'Node thickness',
          }),
      entries: nodeEntries,
    },
    {
      id: 'link-width',
      ...(compact ? {} : { group: 'Link thickness' }),
      entries: [
        ...linkEntries,
        ...legended(
          deletionWidthEntries,
          o.spec.deletions?.encoding?.strokeWidth,
          'deletion-width',
        ),
      ],
    },
    {
      id: 'opacity',
      group: 'Opacity',
      entries: [
        ...legended(
          nodeOpacityEntries,
          o.spec.nodes?.encoding?.opacity,
          'node-opacity',
        ),
        ...legended(
          linkOpacityEntries,
          o.spec.links?.encoding?.opacity,
          'link-opacity',
        ),
      ],
    },
    {
      id: 'halo',
      group: 'Marks',
      entries: (o.halos ?? []).some(
        h =>
          !h.whole &&
          (!o.marks.nodes || h.nodeIds.some(id => o.marks.nodes?.has(id))),
      )
        ? [
            {
              key: 'halo',
              text: 'bubble',
              swatch: { kind: 'halo', ink: HALO_INK },
            },
          ]
        : [],
    },
    {
      id: 'skips',
      group: 'Marks',
      entries: [
        ...(archUnder ? [] : skipEntries),
        ...openSkipEntries,
        ...swapEntries,
      ],
    },
    { id: 'turns', group: 'Marks', entries: turnEntries },
    { id: 'not-shown', group: 'Marks', entries: notShownEntries },
    {
      id: 'line-ends',
      group: 'Marks',
      entries: [...linkHeadEntries, ...lineEndEntries],
    },
    {
      id: 'exon',
      group: 'Marks',
      entries:
        marked.size > 0
          ? [
              ...geneEntries(
                marked,
                o.genesFrom ? `${outlined}, from ${o.genesFrom}` : outlined,
                o.geneColors,
                genesNamedUnder(o.genesNamed, o.medium),
              ),
              ...(!compact &&
              (o.siteGenes || o.genePins?.some(pin => pin.onSite))
                ? [siteGeneEntry(o.genePins ?? [])]
                : []),
            ]
          : [],
    },
    {
      id: 'genes-named',
      group: 'Marks',
      entries: namedOf === '' ? [] : [entry('genes-named', namedOf)],
    },
    {
      id: 'shares',
      entries: o.nodeSharesOf
        ? [
            {
              key: 'shares',
              text: (compact ? sharesShortKey : sharesKey)(o.nodeSharesOf),
            },
          ]
        : [],
    },
    {
      id: 'compressed',
      entries: layout.compressed
        ? [{ key: 'compressed', text: COMPRESSED_KEY }]
        : [],
    },
    {
      id: 'too-small',
      group: 'Marks',
      entries: siteRows.flatMap(e =>
        e.key === 'enlarged' && archUnder ? [e, ...skipEntries] : [e],
      ),
    },
  ]
  const keyed = sections.filter(section => section.entries.length > 0)
  return compact ? compactLines(keyed) : keyed
}

const COMPACT_ORDER: readonly GraphKeySectionId[] = [
  'ramp',
  'node-color',
  'link-color',
  'walks',
  'shares',
  'skips',
  'turns',
  'too-small',
  'node-width',
  'link-width',
  'opacity',
  'halo',
  'not-shown',
  'line-ends',
  'exon',
  'genes-named',
  'compressed',
]

// The walks on one line, then the shares, the skips and what is not drawn
// opening the next
function compactLines(sections: GraphKeySection[]) {
  const ordered = sections.toSorted(
    (a, b) => COMPACT_ORDER.indexOf(a.id) - COMPACT_ORDER.indexOf(b.id),
  )
  const opening = ordered.findIndex(
    s => s.id !== 'ramp' && s.id !== 'node-color' && s.id !== 'walks',
  )
  return ordered.map((section, i) =>
    i > 0 && i === opening ? { ...section, newLine: true } : section,
  )
}

export type GraphKey = ReturnType<typeof graphKey>
