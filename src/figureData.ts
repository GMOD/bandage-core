import { isBackbone } from './anchoredNodes'
import { BUBBLE_HALO_COLOR } from './bubbles/bubbleLabel'
import {
  figureFit,
  figureRegion,
  figureScene,
  shownGenes,
  stepUndrawn,
} from './figureScene'
import { isFoldedWalks } from './foldedWalks'
import {
  EXON_COLOR,
  EXON_INK,
  exonOutlineStyle,
  exonStretches,
  geneRim,
  outlinedCopies,
} from './genes/exonOutline'
import { geneColors } from './genes/geneColor'
import { namedGenePins } from './genes/geneNames'
import { genePins } from './genes/genePins'
import { siteGenePins } from './genes/siteGenes'
import { GRAPH_DEFAULTS } from './grammar/defaults'
import {
  LINK_ACCESSORS,
  NODE_ACCESSORS,
  columnValue,
  onPositionContig,
} from './grammar/fields'
import { graphSpecOf } from './grammar/read'
import { laneFieldOf } from './grammar/resolve'
import {
  FADED_KEY_INK,
  RAMP_KEY_STOPS,
  drawnMarks,
  graphKey,
  tooSmallText,
} from './graphKey'
import {
  labelledNodeLengths,
  labelledHaplotypes,
  writesHaplotypes,
} from './graphLabels'
import { transformedGraph, withSwaps } from './graphTransform'
import { HALO_FACTOR, HALO_OPACITY, TICK_PX, TICK_WIDTH } from './halo'
import { exonOutlinePieces, geneLeader, layoutLabels } from './labelLayout'
import { rowInkAlong, rowInkOf } from './layout/rowInks'
import { layoutEngine } from './layoutEngines'
import { LAYOUT_MODES, layoutModeByValue } from './layoutModes'
import { NO_FOLD, foldedUnderBp, nodesNotDrawn } from './levelOfDetail'
import { NODE_NAME_PX, nodeNames } from './nodeNames'
import { withNodeTable } from './nodeTable'
import { withFrequencies } from './nodeWidths'
import { LABEL_PX } from './overlayLabels'
import { passBars } from './passBar'
import { passLabelCandidates, passLeader } from './passLabels'
import { anchorGraph, referenceVisitStarts } from './pathAnchoring'
import { forceLayout, loadGraph } from './pipeline'
import { TICK_FONT_PX, TICK_INK } from './referenceTicks'
import {
  EDGE_DELETION_COLOR,
  LIFT_BACKDROP_COLOR,
} from './renderer/GeometryBuilder'
import {
  FADED_ALPHA,
  NOT_LOADED_COLOR,
  NOT_LOADED_FILL_COLOR,
  REFERENCE_RAMP_ALT_COLOR,
  abgrAlpha,
  abgrHex,
  fadeAbgr,
} from './renderer/colorBits'
import { batchInk } from './renderer/graphPaint'
import { isMotifSwatch, keyMotif } from './renderer/keyMotifs'
import { tipSize, tipStroke } from './renderer/looseEnds'
import { laneSlideAt, passesKey, threadsPasses } from './renderer/walkLanes'
import { shownWalkLabels, shownWalkName } from './shownWalk'
import { version } from './version'
import { axisScaleOf } from './viewport'
import { liftedStops } from './walkEncoding'
import { referencePlaces } from './walkHighlight'
import { liftedLabelsOf } from './walkLabels'

import type { FigureOptions } from './figure'
import type { FoldedWalks } from './foldedWalks'
import type { ExonStretch } from './genes/exonOutline'
import type { GraphTables } from './gfa/graphTables'
import type { GraphKeySection } from './graphKey'
import type { RowInk } from './layout/rowInks'
import type { Fold } from './levelOfDetail'
import type { NodeTable } from './nodeTable'
import type {
  ArrowMark,
  LaneSlide,
  LinkMark,
  NodeMark,
  RenderBatch,
  TipMark,
} from './renderer/types'
import type { Graph, GraphNode, LayoutResult } from './types'
import type { NodeInk } from './util/hitDetection'
import type { LiftedWalk, WalkLift } from './walkHighlight'

// A figure as tables rather than ink: what figureSvg would paint, in layout
// units, for a host with its own graphics system (ggplot2 through V8) to draw.
// Every table is columnar, one array per column, so it reads as a data frame.
// Widths are css px, which a host draws at an absolute size, as the canvas
// does; y grows downward, as on screen.

export type FigureDataOptions = Pick<
  FigureOptions,
  'spec' | 'genes' | 'siteGenes' | 'abridged'
>

type Columns<T> = { [K in keyof T]: T[K][] }

interface NodeRow {
  panel: string
  node: string
  stroke: number
  mark: NodeMark
  x: number
  y: number
  color: string
  alpha: number
  // on a lifted walk, or drawn where no walk is lifted; false where faded
  lifted: boolean
  width: number
  // drawn as round dots SKIP_DOT_GAP_PX apart, as a skip is
  dotted: boolean
  // the lifted walk the stroke is a lane of, by name and by its key row
  walk: string | null
  lane: number | null
  // the path a stripe of paths.show is of, as the key names it
  path: string | null
  // the trip round repeated nodes, -1 for none; the slot is the place across
  // a band, not a visit
  pass: number | null
  slot: number | null
  visit: number | null
  progress: number | null
  position: number | null
  start: number | null
  end: number | null
  nx: number
  ny: number
  offset: number
}

interface EdgeRow {
  panel: string
  edge: number
  from: string
  to: string
  curve: number
  mark: LinkMark
  x0: number
  y0: number
  cx0: number
  cy0: number
  cx1: number
  cy1: number
  x1: number
  y1: number
  color: string
  alpha: number
  lifted: boolean
  width: number
  dotted: boolean
  depth: number
  haplotypes: number | null
  skipped: number
  deletion: boolean
  // a skip drawn as an arch, as a graph with walks draws them
  arch: boolean
  // a link reading one reference node as the reference does and the other
  // against it, which the canvas paints over the nodes, as a skip
  turn: boolean
  // a plain link the nodes would hide, its ends laid apart along them, which
  // the canvas paints over them, as a skip
  along: boolean
  walk: string | null
  lane: number | null
  path: string | null
  // at the node the link leaves
  pass: number | null
  slot: number | null
  visit: number | null
  progress: number | null
  position: number | null
  nx: number
  ny: number
  offset: number
  nx1: number
  ny1: number
  offset1: number
}

// a lifted walk's key: its colour stops as hex, the field they run over, the
// note and scale its bar is labelled with, and the stretch of its contig a
// progress ramp runs over
interface KeyRow {
  panel: string
  walk: string
  name: string
  color: string
  note: string
  scale: string
  stops: string
  field: string
  contig: string | null
  start: number | null
  end: number | null
  // false where the walk's nodes are not drawn at its own lengths, so its
  // pass runs are bp along the drawn route and lie on no row
  ownLengths: boolean
}

interface ThreadKeyRow {
  panel: string
  note: string
}

// a point of a bubble's halo, the wide pale stroke along each node inside it,
// one `stroke` per node, under the bubble's name
interface HaloRow {
  bubble: string
  stroke: number
  x: number
  y: number
}

// the foot of the tick over a small variant's bubble, which has no halo
interface HaloTickRow {
  bubble: string
  x: number
  y: number
}

// a path paths.show stripes: its name, the label the key and the stripes'
// `path` column give it, and the stripes' colour
interface PathKeyRow {
  name: string
  path: string
  color: string
}

interface PinRow {
  gene: string
  // what the drawing names the gene, null where namedGenePins names it nowhere
  label: string | null
  x: number
  y: number
  covered: number
  bp: number
}

// a point of the line an exon's outline is drawn along, flat at its ends, one
// `stretch` per outline in each panel, `node` the first it is on; `inner` is the
// px it clears either side together, its line outside that and past each end, `color` its
// outline's and `fill` its node's under it, null where the node shows
interface ExonRow {
  panel: string
  gene: string
  node: string
  stretch: number
  x: number
  y: number
  inner: number
  color: string
  fill: string | null
}

// a label the figure places, as the canvas places it: a node's length, a
// placeholder's first, a gene's name, a bubble's, at the middle of its text,
// `size` px tall, with the leader to what a gene's name names
interface LabelRow {
  kind:
    | 'placeholder'
    | 'length'
    | 'loop'
    | 'gene'
    | 'bubble'
    | 'pass'
    | 'name'
    | 'tick'
  item: string
  text: string
  size: number
  x: number
  y: number
  x1: number | null
  y1: number | null
  x2: number | null
  y2: number | null
  // a pass's colour, that of a loop naming its walks or a tick's grey, ''
  // for the rest
  color: string
}

interface PassRow {
  walk: string
  pass: number
  start: number
  end: number
  repeatBp: number
  againBp: number
  reversedBp: number
  text: string
  color: string
  reversed: boolean
}

interface PassRunRow {
  walk: string
  pass: number
  start: number
  end: number
  color: string
}

// a pass bar as core draws it: its bp, along the walk where its nodes are
// drawn at its own lengths, else along the route drawn
interface PassBarRow {
  walk: string
  bp: number
  ownLengths: boolean
}

// an entry of the graph's key, its colours as hex with their alpha
interface GraphKeyRow {
  section: string
  group: string
  key: string
  text: string
  strong: string
  under: string
  swatch: string
  color: string
  alpha: number
  stops: string
  // a width's px, or a wedge's at its thick end, `fromPx` at its thin
  px: number | null
  fromPx: number | null
  motifWidth: number | null
  rim: string
  rimPx: number | null
  fill: string
}

// a part of a key's motif swatch (renderer/keyMotifs.ts), a row a point: a
// node's block as its corners to fill, or a stroke's points, joined by lines
// or the start, controls and end of a cubic bezier, in css px about the
// entry's middle
interface GraphKeyMarkRow {
  key: string
  part: number
  shape: 'fill' | 'line' | 'curve'
  x: number
  y: number
  lineWidth: number | null
  round: boolean
  // an SVG dash array, "" for an unbroken line
  dash: string
  color: string
  alpha: number
}

// a site folded as too small to draw: where it attaches to the reference,
// the nodes and links it folds, and how many of the shown haplotypes step it
interface SiteRow {
  site: number
  refName: string
  start: number
  end: number
  bp: number
  x: number
  y: number
  count: number
  total: number
  nodes: string
  links: string
  // the reference nodes and links inside the site that, with walks lifted,
  // are drawn only by the lanes crossing it
  laneNodes: string
  laneLinks: string
}

// A line end's tip, its apex at (x, y) on the line's tip in layout units, the
// line running out to it at the screen angle `angle`, its arms `back` css px
// back along the line and `side` out from it, stroked `width` css px
interface TipRow {
  panel: string
  node: string
  mark: TipMark
  x: number
  y: number
  angle: number
  back: number
  side: number
  width: number
  color: string
  alpha: number
  lifted: boolean
}

interface ArrowRow {
  panel: string
  mark: ArrowMark
  edge: number | null
  walk: string | null
  lane: number | null
  node: string | null
  against: boolean
  x: number
  y: number
  angle: number
  length: number
  halfWidth: number
  // an inversion's open chevron, its two arms this thick, null for a solid head
  chevronPx: number | null
  color: string
  alpha: number
  lifted: boolean
  // a head the canvas strokes a white halo under, LANE_HEAD_HALO_PX each side
  halo: boolean
}

function columns<T extends object>(out: Columns<T>) {
  return {
    out,
    push(row: T) {
      for (const k in out) {
        out[k].push(row[k])
      }
    },
  }
}

// a faded row's alpha is the one it shows with, alone, and `lifted` false says
// it is faded
// laid down as one layer with the rest
const alphaOf = (c: number, faded?: true, fadedAlpha = FADED_ALPHA) =>
  (abgrAlpha(c) / 255) * (faded ? fadedAlpha : 1)

// a name's baseline lies about this many of its px under its middle; a
// length's label is placed by its middle already, in 10 px text
const BASELINE_TO_MIDDLE = 0.35
const SIZE_LABEL_PX = 10

function siteTable(
  fold: Fold,
  laneOnly: RenderBatch['laneOnly'],
  edgeEnds: (edge: number) => { from: string; to: string } | undefined,
) {
  const index = new Map(fold.sites.map((s, site) => [s, site]))
  const siteOfNode = (id: string) => {
    const s = fold.within.get(id) ?? fold.siteOf.get(id)
    return s ? index.get(s) : undefined
  }
  const laneNodes = fold.sites.map((): string[] => [])
  const laneLinks = fold.sites.map((): number[] => [])
  for (const id of laneOnly?.nodes ?? []) {
    const site = siteOfNode(id)
    if (site !== undefined) {
      laneNodes[site]!.push(id)
    }
  }
  for (const edge of laneOnly?.edges ?? []) {
    const { from = '', to = '' } = edgeEnds(edge) ?? {}
    const site = siteOfNode(from) ?? siteOfNode(to)
    if (site !== undefined) {
      laneLinks[site]!.push(edge)
    }
  }
  const sites = columns<SiteRow>({
    site: [],
    refName: [],
    start: [],
    end: [],
    bp: [],
    x: [],
    y: [],
    count: [],
    total: [],
    nodes: [],
    links: [],
    laneNodes: [],
    laneLinks: [],
  })
  fold.sites.forEach((s, site) => {
    sites.push({
      site,
      refName: s.refName,
      start: s.start,
      end: s.end,
      bp: s.bp,
      x: s.x,
      y: s.y,
      count: s.count,
      total: s.total,
      nodes: s.nodes.join(','),
      links: s.edges.join(','),
      laneNodes: laneNodes[site]!.join(','),
      laneLinks: laneLinks[site]!.join(','),
    })
  })
  return sites.out
}

interface Interval {
  start: number
  end: number
}

const backboneSpan = (node: GraphNode, from = 0, to = 1) =>
  isBackbone(node)
    ? {
        start: node.stable.start + node.length * from,
        end: node.stable.start + node.length * to,
      }
    : undefined

const centredOn = (node: GraphNode, place: number | undefined) =>
  place === undefined
    ? undefined
    : { start: place - node.length / 2, end: place + node.length / 2 }

const intervalColumns = (span: Interval | undefined) => ({
  position: span ? (span.start + span.end) / 2 : null,
  start: span?.start ?? null,
  end: span?.end ?? null,
})

function graphKeyTable(sections: GraphKeySection[]) {
  const table = columns<GraphKeyRow>({
    section: [],
    group: [],
    key: [],
    text: [],
    strong: [],
    under: [],
    swatch: [],
    color: [],
    alpha: [],
    stops: [],
    px: [],
    fromPx: [],
    motifWidth: [],
    rim: [],
    rimPx: [],
    fill: [],
  })
  for (const { id, group, entries } of sections) {
    for (const entry of entries) {
      const swatch = entry.swatch
      const ink = swatch && swatch.kind !== 'scale' ? swatch.ink : undefined
      table.push({
        section: id,
        group: group ?? '',
        key: entry.key,
        text: entry.text,
        strong: entry.strong ?? '',
        under: entry.under ?? '',
        swatch: swatch?.kind ?? '',
        color: ink === undefined ? '' : abgrHex(ink),
        alpha: ink === undefined ? 1 : alphaOf(ink),
        stops:
          swatch?.kind === 'scale'
            ? swatch.stops.map(s => abgrHex(s.ink)).join(',')
            : '',
        px:
          swatch?.kind === 'width'
            ? swatch.px
            : swatch?.kind === 'wedge'
              ? swatch.toPx
              : null,
        fromPx: swatch?.kind === 'wedge' ? swatch.fromPx : null,
        motifWidth: isMotifSwatch(swatch) ? keyMotif(swatch).width : null,
        rim: swatch?.kind === 'hollow' ? abgrHex(swatch.rim) : '',
        rimPx: swatch?.kind === 'hollow' ? swatch.rimPx : null,
        fill:
          swatch?.kind === 'outline' && swatch.fill !== undefined
            ? abgrHex(swatch.fill)
            : '',
      })
    }
  }
  return table.out
}

function graphKeyMarksTable(sections: GraphKeySection[]) {
  const table = columns<GraphKeyMarkRow>({
    key: [],
    part: [],
    shape: [],
    x: [],
    y: [],
    lineWidth: [],
    round: [],
    dash: [],
    color: [],
    alpha: [],
  })
  for (const { key, swatch } of sections.flatMap(s => s.entries)) {
    if (isMotifSwatch(swatch)) {
      const { blocks, strokes } = keyMotif(swatch)
      const ink = (c: number) => ({ color: abgrHex(c), alpha: alphaOf(c) })
      for (const [part, b] of blocks.entries()) {
        const corners = [
          [b.x, b.y],
          [b.x + b.width, b.y],
          [b.x + b.width, b.y + b.height],
          [b.x, b.y + b.height],
        ] as const
        for (const [x, y] of corners) {
          table.push({
            key,
            part,
            shape: 'fill',
            x,
            y,
            lineWidth: null,
            round: false,
            dash: '',
            ...ink(b.ink),
          })
        }
      }
      for (const [i, s] of strokes.entries()) {
        for (const { x, y } of s.points) {
          table.push({
            key,
            part: blocks.length + i,
            shape: s.curve ? 'curve' : 'line',
            x,
            y,
            lineWidth: s.width,
            round: s.round,
            dash: s.dash ?? '',
            ...ink(s.ink),
          })
        }
      }
    }
  }
  return table.out
}

/**
 * The same drawing as `figureSvg` as tables of coordinates, which ggbandage
 * draws in ggplot2, each drawn row with the `mark` that painted it and the
 * grammar's fields as columns ([Fields are table
 * columns](https://github.com/GMOD/bandage-core/blob/main/agent-docs/graph-grammar.md#fields-are-table-columns)),
 * and as `fallbacks` each stated key the drawing was made without
 * ([Fallbacks](https://github.com/GMOD/bandage-core/blob/main/docs/spec.md#fallbacks))
 *
 * @category Figures
 */
export function figureData(
  graph: Graph,
  layout: LayoutResult,
  o: FigureDataOptions = {},
) {
  if (layout.tubeMap) {
    throw new Error('figure data has no tables for a tube map yet')
  }
  const pixelRows = layout.pixelRows ?? false
  const {
    spec,
    region,
    paint,
    bounds,
    drawnDeletions,
    lift,
    stripedPaths,
    halos,
    facets,
    labelOf,
    referenceName,
    keyText,
    nodeById,
    geometry,
    fallbacks,
  } = figureScene(graph, layout, o)
  const width = spec.width ?? GRAPH_DEFAULTS.width
  const height = spec.height ?? GRAPH_DEFAULTS.height
  const contigThickness = paint.thickness
  const fit = figureFit(bounds, width, height, pixelRows)
  const axis = axisScaleOf(fit.scale, pixelRows)

  const panels: {
    highlight?: WalkLift
    name: string
    key: string
    range: string
    firstKeyRow: number
  }[] = []
  const keys = columns<KeyRow>({
    panel: [],
    walk: [],
    name: [],
    color: [],
    note: [],
    scale: [],
    stops: [],
    field: [],
    contig: [],
    start: [],
    end: [],
    ownLengths: [],
  })
  const threadKeys = columns<ThreadKeyRow>({ panel: [], note: [] })
  const shown = shownWalkLabels(
    facets?.panels.flatMap(panel => panel.walks) ?? lift?.walks ?? [],
    labelOf,
  )
  const shownOf = (name: string) => shown.get(name) ?? labelOf(name)
  const pushKey = (walk: LiftedWalk, panel: string) => {
    const key = keyText(walk)
    const stops = liftedStops(walk).map(s => abgrHex(s.abgr))
    keys.push({
      panel,
      walk: shownOf(walk.name),
      name: shownWalkName(walk),
      color: walk.encoding.field === 'walk' ? stops[0]! : '',
      note: key.note,
      scale: key.scale ?? '',
      stops: stops.join(','),
      field: laneFieldOf(walk.encoding.field),
      contig: walk.range?.contig ?? null,
      start: walk.range?.start ?? null,
      end: walk.range?.end ?? null,
      ownLengths: walk.ownLengths,
    })
    return key
  }
  if (facets) {
    const ordered = facets.panels
      .map((panel, i) => ({ panel, cell: facets.place.cells[i]! }))
      .sort((a, b) => a.cell - b.cell)
    for (const { panel } of ordered) {
      const walk = panel.walks[0]!
      const name = shownOf(walk.name)
      const firstKeyRow = keys.out.panel.length
      const key = pushKey(walk, name)
      panels.push({
        highlight: panel,
        name,
        key: key.note,
        range: key.scale ?? '',
        firstKeyRow,
      })
    }
  } else {
    for (const walk of lift?.walks ?? []) {
      pushKey(walk, '')
    }
    if (threadsPasses(lift?.walks ?? [])) {
      threadKeys.push({ panel: '', note: passesKey(lift?.walks ?? []) })
    }
    panels.push({
      highlight: lift,
      name: '',
      key: '',
      range: '',
      firstKeyRow: 0,
    })
  }

  const pins = columns<PinRow>({
    gene: [],
    label: [],
    x: [],
    y: [],
    covered: [],
    bp: [],
  })
  const exons = columns<ExonRow>({
    panel: [],
    gene: [],
    node: [],
    stretch: [],
    x: [],
    y: [],
    inner: [],
    color: [],
    fill: [],
  })
  let stretch = 0
  const genes = shownGenes(o.genes, spec)
  const colors = geneColors(spec, !!lift || !!facets)
  const sites = spec.genes?.show === false ? undefined : o.siteGenes
  const pinned =
    genes.length || sites?.size
      ? outlinedCopies(
          [
            ...genePins(graph, genes, layout.nodePositions, layout.stranded),
            ...(sites
              ? siteGenePins(
                  graph.nodes,
                  sites,
                  layout.nodePositions,
                  spec.labels?.carriers?.show,
                )
              : []),
          ],
          spec.genes?.copies,
        )
      : []
  const names = new Map(
    namedGenePins(
      pinned,
      lift?.walks.map(w => w.name),
    ).map(({ pin, name }) => [pin, name]),
  )
  for (const pin of pinned) {
    const gene = pin.gene.name
    pins.push({
      gene,
      label: names.get(pin) ?? null,
      x: pin.at.x,
      y: pin.at.y,
      covered: pin.covered,
      bp: pin.gene.end - pin.gene.start,
    })
  }

  const nodes = columns<NodeRow>({
    panel: [],
    node: [],
    stroke: [],
    mark: [],
    x: [],
    y: [],
    color: [],
    alpha: [],
    lifted: [],
    width: [],
    dotted: [],
    walk: [],
    lane: [],
    path: [],
    pass: [],
    slot: [],
    visit: [],
    progress: [],
    position: [],
    start: [],
    end: [],
    nx: [],
    ny: [],
    offset: [],
  })
  const edges = columns<EdgeRow>({
    panel: [],
    edge: [],
    from: [],
    to: [],
    curve: [],
    mark: [],
    x0: [],
    y0: [],
    cx0: [],
    cy0: [],
    cx1: [],
    cy1: [],
    x1: [],
    y1: [],
    color: [],
    alpha: [],
    lifted: [],
    width: [],
    dotted: [],
    depth: [],
    haplotypes: [],
    skipped: [],
    deletion: [],
    arch: [],
    turn: [],
    along: [],
    walk: [],
    lane: [],
    path: [],
    pass: [],
    slot: [],
    visit: [],
    progress: [],
    position: [],
    nx: [],
    ny: [],
    offset: [],
    nx1: [],
    ny1: [],
    offset1: [],
  })
  const tips = columns<TipRow>({
    panel: [],
    node: [],
    mark: [],
    x: [],
    y: [],
    angle: [],
    back: [],
    side: [],
    width: [],
    color: [],
    alpha: [],
    lifted: [],
  })
  const arrows = columns<ArrowRow>({
    panel: [],
    mark: [],
    edge: [],
    walk: [],
    lane: [],
    node: [],
    against: [],
    x: [],
    y: [],
    angle: [],
    length: [],
    halfWidth: [],
    chevronPx: [],
    color: [],
    alpha: [],
    lifted: [],
    halo: [],
  })

  const fields = paint.fields
  const placesOf = new Map<LiftedWalk, ReturnType<typeof referencePlaces>>()
  const placeOn = (walk: LiftedWalk, id: string, visit: number) => {
    const places = placesOf.get(walk) ?? referencePlaces(graph, nodeById, walk)
    placesOf.set(walk, places)
    return places.get(id)?.[visit]
  }
  const laneAt = (walk: LiftedWalk | undefined, id: string, visit: number) =>
    walk && {
      progress: walk.passProgress.get(id)?.[visit],
      place: placeOn(walk, id, visit),
    }
  const linkValue = (
    field: 'depth' | 'haplotypes' | 'skipped',
    index: number,
  ) => {
    const link = graph.edges[index]
    const value = link && LINK_ACCESSORS[field](link, index, fields)
    return typeof value === 'number' ? value : null
  }
  const linkNumber = (field: 'depth' | 'skipped', index: number) =>
    linkValue(field, index) ?? 0

  const batches: RenderBatch[] = []
  const inks: NodeInk[] = []
  const outlined: ExonStretch[][] = []
  for (const { highlight, name: panel, firstKeyRow } of panels) {
    const batch = geometry(highlight, axis)
    batches.push(batch)
    const ink = batchInk(
      graph,
      nodeById,
      spec,
      highlight,
      batch,
      layout.nodePositions,
      axis,
    )
    inks.push(ink)
    const stretches = exonStretches(
      pinned,
      ink.halfWidthPx,
      highlight,
      undefined,
      nodesNotDrawn(batch),
      axis,
      exonOutlineStyle(spec.genes).linePx,
    )
    outlined.push(stretches)
    for (const { gene, onReference, nodeId, runs = [] } of stretches) {
      const own = colors?.inkOf(gene) ?? EXON_INK
      const filled = !!colors?.fills(gene, onReference)
      for (const { inner, line } of runs.flatMap(run =>
        filled ? run.fills : [run],
      )) {
        stretch++
        for (const { x, y } of line) {
          exons.push({
            panel,
            gene: gene.name,
            node: nodeId,
            stretch,
            x,
            y,
            inner,
            color: abgrHex(filled ? geneRim(own) : own),
            fill: filled ? abgrHex(own) : null,
          })
        }
      }
    }
    const keyRowOf = (walk?: number) =>
      walk === undefined ? null : firstKeyRow + walk
    const walkNameOf = (walk?: number) => {
      const lane = walk === undefined ? undefined : highlight?.walks[walk]
      return lane ? shownWalkName(lane) : null
    }
    const pathOf = (path?: number) => {
      const name = path === undefined ? undefined : graph.paths?.[path]?.name
      return name === undefined ? null : labelOf(name)
    }
    const screen = ({ normal, offsetX }: LaneSlide) => ({
      nx: normal.nx,
      ny: normal.ny,
      offset: offsetX * axis.scaleX,
    })
    for (const [node, run] of batch.nodeStrokeRuns) {
      const drawn = nodeById.get(node)
      for (let i = run.start; i < run.start + run.count; i++) {
        const s = batch.nodeStrokes[i]!
        const walk = s.walk === undefined ? undefined : highlight?.walks[s.walk]
        const atLane = laneAt(walk, node, s.visit ?? 0)
        const span =
          drawn &&
          (s.piece
            ? backboneSpan(drawn, s.piece.from, s.piece.to)
            : walk
              ? centredOn(drawn, atLane?.place)
              : backboneSpan(drawn))
        s.points.forEach((p, k) => {
          nodes.push({
            panel,
            node,
            stroke: i,
            mark: s.mark,
            x: p.x,
            y: p.y,
            color: abgrHex(s.color),
            alpha: alphaOf(s.color, s.faded, lift?.fadedAlpha),
            lifted: s.faded !== true,
            width: s.thickness * 2,
            dotted: s.dotted === true,
            walk: walkNameOf(s.walk),
            lane: keyRowOf(s.walk),
            path: pathOf(s.path),
            pass: s.walkPass ?? null,
            slot: s.pass ?? null,
            visit: s.visit ?? null,
            progress: atLane?.progress ?? null,
            ...intervalColumns(span),
            ...(drawn && !onPositionContig(drawn, fields)
              ? { position: null }
              : {}),
            nx: s.normals?.[k]?.nx ?? 0,
            ny: s.normals?.[k]?.ny ?? 0,
            offset: (s.offsets?.[k] ?? s.offsetX ?? 0) * axis.scaleX,
          })
        })
      }
    }
    for (const [edge, run] of batch.edgeCurveRuns) {
      for (let i = run.start; i < run.start + run.count; i++) {
        const b = batch.edgeCurves[i]!
        const n = b.curves.length
        const link = graph.edges[edge]
        const joined = batch.collapsed?.skipAlleles.get(edge)
        const walk = b.walk === undefined ? undefined : highlight?.walks[b.walk]
        const atLane = link && laneAt(walk, link.from, b.visit ?? 0)
        const start = b.normal && { normal: b.normal, offsetX: b.offsetX ?? 0 }
        const finish = b.endNormal && {
          normal: b.endNormal,
          offsetX: b.endOffsetX ?? 0,
        }
        const slideAlong = (along: number) =>
          start && finish
            ? screen(laneSlideAt(start, finish, along))
            : { nx: 0, ny: 0, offset: 0 }
        b.curves.forEach((c, k) => {
          const end = slideAlong((k + 1) / n)
          edges.push({
            panel,
            edge,
            from: joined?.from ?? link?.from ?? '',
            to: joined?.to ?? link?.to ?? '',
            curve: i,
            mark: b.mark,
            ...c,
            color: abgrHex(b.color),
            alpha: alphaOf(b.color, b.faded, lift?.fadedAlpha),
            lifted: b.faded !== true,
            width: b.thickness * 2,
            dotted: b.dotted === true,
            depth: linkNumber('depth', edge),
            haplotypes: linkValue('haplotypes', edge),
            skipped: joined?.bp ?? linkNumber('skipped', edge),
            deletion: b.skip === true,
            arch: b.arch === true,
            turn: b.turn === true,
            along: b.along === true,
            walk: walkNameOf(b.walk),
            lane: keyRowOf(b.walk),
            path: pathOf(b.path),
            pass: b.walkPass ?? null,
            slot: b.pass ?? null,
            visit: b.visit ?? null,
            progress: atLane?.progress ?? null,
            position: atLane?.place ?? null,
            ...slideAlong(k / n),
            nx1: end.nx,
            ny1: end.ny,
            offset1: end.offset,
          })
        })
      }
    }
    const edgeOf = new Map<number, number>()
    for (const [edge, run] of batch.arrowRuns) {
      for (let i = run.start; i < run.start + run.count; i++) {
        edgeOf.set(i, edge)
      }
    }
    for (const end of batch.looseEnds ?? []) {
      const { back, side } = tipSize(end.halfWidth)
      tips.push({
        panel,
        node: end.node,
        mark: 'tip',
        x: end.tip.x,
        y: end.tip.y,
        angle: end.angle,
        back,
        side,
        width: tipStroke(end.halfWidth),
        color: abgrHex(end.color),
        alpha: alphaOf(end.color, end.faded, lift?.fadedAlpha),
        lifted: end.faded !== true,
      })
    }
    batch.arrows.forEach((a, i) => {
      const edge = edgeOf.get(i)
      if (edge !== undefined || a.walk !== undefined) {
        arrows.push({
          panel,
          mark: a.walk === undefined ? 'link' : 'lane',
          edge: edge ?? null,
          walk: walkNameOf(a.walk),
          lane: keyRowOf(a.walk),
          node: a.node ?? null,
          against: !!a.against,
          x: a.x,
          y: a.y,
          angle: a.angle,
          length: a.length,
          halfWidth: a.halfWidth,
          chevronPx: a.chevronPx ?? null,
          color: abgrHex(a.color),
          alpha: alphaOf(a.color, a.faded, lift?.fadedAlpha),
          lifted: a.faded !== true,
          halo: a.halo === true,
        })
      }
    })
  }

  const fold = spec.sites?.small?.show
    ? undefined
    : (batches[0]?.collapsed ?? NO_FOLD)
  const notDrawn = new Set<string>()
  for (const batch of batches) {
    for (const id of nodesNotDrawn(batch)) {
      notDrawn.add(id)
    }
  }

  const nodeHaplotypes = labelledHaplotypes(graph, spec.labels)
  const placed = layoutLabels({
    paneWidth: width,
    canvasHeight: height,
    axisScale: axis,
    translateX: fit.translateX,
    translateY: fit.translateY,
    contigThickness,
    legendSize: { width: 0, height: 0 },
    drawnRowLabels: layout.rowLabels ?? [],
    bubbleHalos: halos,
    genePins: pinned,
    liftedWalks: lift?.walks.map(w => w.name),
    liftedLabels: liftedLabelsOf(lift?.walks),
    nodePositions: layout.nodePositions,
    labelsNodeSizes: !lift,
    nodeLengths: labelledNodeLengths(graph, spec.labels),
    labels: spec.labels,
    nodeHaplotypes: nodeHaplotypes.nodes,
    linkHaplotypes: nodeHaplotypes.links,
    named: nodeNames(graph, layout.nodePositions, spec.labels, notDrawn),
    nodeById,
    graph,
    drawnInk: batches[0],
    alleleDeletions: layout.alleleDeletions ?? [],
    positionsVersion: 0,
    folded: fold?.nodes,
    ...(fold ? { foldedUnderBp: foldedUnderBp(fold) } : {}),
    nodeColor: spec.nodes?.encoding?.color,
    axis: spec.axis,
    tickRegion: region,
    passLabels:
      facets || !batches[0]
        ? []
        : passLabelCandidates(
            batches[0],
            lift,
            {
              scaleX: axis.scaleX,
              scaleY: axis.scaleY,
              translateX: fit.translateX,
              translateY: fit.translateY,
            },
            { width, height },
          ),
  })
  const toX = (x: number) => (x - fit.translateX) / axis.scaleX
  const toY = (y: number) => (y - fit.translateY) / axis.scaleY
  const labels = columns<LabelRow>({
    kind: [],
    item: [],
    text: [],
    size: [],
    x: [],
    y: [],
    x1: [],
    y1: [],
    x2: [],
    y2: [],
    color: [],
  })
  const pushLabel = (
    kind: LabelRow['kind'],
    item: string,
    text: string,
    at: { x: number; y: number },
    leader?: { x1: number; y1: number; x2: number; y2: number },
    color = '',
  ) => {
    labels.push({
      kind,
      item,
      text,
      size:
        kind === 'length' || kind === 'placeholder'
          ? SIZE_LABEL_PX
          : kind === 'name'
            ? NODE_NAME_PX
            : kind === 'tick'
              ? TICK_FONT_PX
              : LABEL_PX,
      x: toX(at.x),
      y: toY(at.y),
      x1: leader ? toX(leader.x1) : null,
      y1: leader ? toY(leader.y1) : null,
      x2: leader ? toX(leader.x2) : null,
      y2: leader ? toY(leader.y2) : null,
      color,
    })
  }
  for (const label of placed.sizes) {
    pushLabel(
      nodeById.get(label.node)?.placeholder ? 'placeholder' : 'length',
      label.node,
      label.text,
      label,
      undefined,
      label.color === undefined ? '' : abgrHex(label.color),
    )
  }
  // where a skip's line runs out of the pane, as a line's open end is tipped
  for (const { node, points, halfWidth, width: px, color } of placed.edgeTips ??
    []) {
    const [arm, apex, other] = points
    const back = { x: (arm.x + other.x) / 2, y: (arm.y + other.y) / 2 }
    const size = tipSize(halfWidth)
    tips.push({
      panel: panels[0]!.name,
      node,
      mark: 'tip',
      x: toX(apex.x),
      y: toY(apex.y),
      angle: Math.atan2(apex.y - back.y, apex.x - back.x),
      ...size,
      width: px,
      color: abgrHex(color),
      alpha: alphaOf(color),
      lifted: true,
    })
  }
  for (const { item, x, y, text, leader } of placed.loopNames) {
    pushLabel(
      'loop',
      item.node,
      text,
      { x, y: y - LABEL_PX * BASELINE_TO_MIDDLE },
      leader?.(x, y),
      item.color === undefined ? '' : abgrHex(item.color),
    )
  }
  for (const name of placed.names) {
    pushLabel('name', name.node, name.text, name, name.leader)
  }
  for (const {
    item: { pin },
    x,
    y,
    text,
  } of placed.genes) {
    const screen = (p: { x: number; y: number }) => ({
      x: p.x * axis.scaleX + fit.translateX,
      y: p.y * axis.scaleY + fit.translateY,
    })
    pushLabel(
      'gene',
      pin.gene.name,
      text,
      { x, y: y - LABEL_PX * BASELINE_TO_MIDDLE },
      geneLeader(
        { x, y },
        screen(pin.at),
        contigThickness,
        outlined[0]?.length
          ? exonOutlinePieces(
              pin,
              screen,
              inks[0]?.halfWidthPx ?? (() => contigThickness / 2),
              lift,
              notDrawn,
            )
          : undefined,
      ),
    )
  }
  for (const { item, x, y, text } of placed.passes) {
    pushLabel(
      'pass',
      item.walk,
      text,
      { x, y: y - LABEL_PX * BASELINE_TO_MIDDLE },
      passLeader({ x, y }, item.at),
      abgrHex(item.ink),
    )
  }
  // a reference coordinate, its tick the leader from where it lies
  for (const { node, text, box, x1, y1, x2, y2 } of placed.referenceTicks ??
    []) {
    pushLabel(
      'tick',
      node,
      text,
      { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 },
      { x1, y1, x2, y2 },
      TICK_INK,
    )
  }
  for (const { item: halo, x, y, text } of placed.bubbles) {
    pushLabel(
      'bubble',
      halo.label,
      text,
      { x, y: y - LABEL_PX * BASELINE_TO_MIDDLE },
      undefined,
      BUBBLE_HALO_COLOR,
    )
  }
  const haloRows = columns<HaloRow>({ bubble: [], stroke: [], x: [], y: [] })
  let haloStroke = 0
  for (const halo of halos) {
    if (halo.whole || halo.tick) {
      continue
    }
    for (const id of halo.nodeIds) {
      const line = layout.nodePositions[id] ?? []
      // a one-point line still needs a segment to stroke as a dot
      for (const p of line.length === 1 ? [line[0]!, line[0]!] : line) {
        haloRows.push({
          bubble: halo.label,
          stroke: haloStroke,
          x: p.x,
          y: p.y,
        })
      }
      haloStroke++
    }
  }
  const haloTicks = columns<HaloTickRow>({ bubble: [], x: [], y: [] })
  for (const { item, x, y } of placed.ticks) {
    haloTicks.push({ bubble: item.label, x: toX(x), y: toY(y) })
  }
  const pathKey = columns<PathKeyRow>({ name: [], path: [], color: [] })
  for (const { name, label, ink } of stripedPaths) {
    pathKey.push({ name, path: label, color: abgrHex(ink) })
  }

  const marks = drawnMarks(batches)
  const tooSmall = graph.threadFold
    ? ''
    : tooSmallText(
        marks.foldedNodes.size,
        marks.foldedSkips.size,
        marks.foldedUnderBp,
      )
  const key = graphKey(graph, layout, {
    region,
    referenceName,
    spec,
    lift,
    panels: facets?.panels,
    walkLabel: labelOf,
    haplotypesDrawn: writesHaplotypes(placed.sizes) ? nodeHaplotypes.of : 0,
    compact: !!spec.legend?.compact,
    counts: spec.legend?.counts !== false,
    marks,
    genePins: pinned,
    exons: outlined.flat(),
    geneColors: colors,
    halos,
    unlabelled: placed.unlabelled,
    genesNamed: placed.genesNamed,
    abridged: o.abridged,
    medium: 'print',
  })

  const passes = columns<PassRow>({
    walk: [],
    pass: [],
    start: [],
    end: [],
    repeatBp: [],
    againBp: [],
    reversedBp: [],
    text: [],
    color: [],
    reversed: [],
  })
  const passRuns = columns<PassRunRow>({
    walk: [],
    pass: [],
    start: [],
    end: [],
    color: [],
  })
  const bars = columns<PassBarRow>({ walk: [], bp: [], ownLengths: [] })
  for (const bar of facets ? [] : passBars(lift)) {
    const walk = shownOf(bar.walk)
    bars.push({ walk, bp: bar.bp, ownLengths: bar.ownLengths })
    for (const { ink, ...pass } of bar.passes) {
      passes.push({ walk, ...pass, color: abgrHex(ink) })
    }
    for (const { ink, ...run } of bar.runs) {
      passRuns.push({ walk, ...run, color: abgrHex(ink) })
    }
  }

  const startsOf = referenceVisitStarts(graph)
  const column = (field: keyof typeof NODE_ACCESSORS) =>
    graph.nodes.map(n => NODE_ACCESSORS[field](n, fields) ?? null)
  const builtIn = {
    node: column('node'),
    name: graph.nodes.map(n => n.name),
    order: column('order'),
    length: column('length'),
    // the least and the most a node a fold joined of several lengths stands for
    leastLength: graph.nodes.map(n => n.lengthSpan?.least ?? n.length),
    mostLength: graph.nodes.map(n => n.lengthSpan?.most ?? n.length),
    depth: column('depth'),
    haplotypes: column('haplotypes'),
    rank: column('rank'),
    position: column('position'),
    frequency: column('frequency'),
    walk: column('walk'),
    sample: column('sample'),
    haplotype: column('haplotype'),
    lifted: graph.nodes.map(n => !lift || lift.nodeIds.has(n.id)),
    backbone: graph.nodes.map(n => isBackbone(n)),
    referenceVisits: graph.nodes.map(n =>
      isBackbone(n) ? startsOf(n).length : 0,
    ),
  }
  const tableColumns = Object.fromEntries(
    [...new Set(graph.nodes.flatMap(n => Object.keys(n.fields ?? {})))].map(
      name => [
        name,
        graph.nodes.map(n => columnValue(n, name, fields) ?? null),
      ],
    ),
  )
  const nodeInfo = { ...tableColumns, ...builtIn }
  return {
    meta: {
      generator: `@jbrowse/bandage-core@${version}`,
      width,
      scaleX: axis.scaleX,
      scaleY: axis.scaleY,
      pixelRows,
      referenceAxis: layout.referenceAxis ?? false,
      // the spec as resolved on the graph, every default filled and each
      // domain measured, which the tables' columns are mapped through
      spec,
      referenceName: referenceName ?? null,
      // the reference bp the position hues run between, hue 0 to 300
      referenceRamp: paint.positionDomain ?? null,
      deletions: drawnDeletions.shown.length,
      // the inks the drawing paints what the key names with
      inks: {
        exon: EXON_COLOR,
        ramp: RAMP_KEY_STOPS.map(s => abgrHex(s.ink)),
        offReference: abgrHex(REFERENCE_RAMP_ALT_COLOR),
        placeholderFill: abgrHex(NOT_LOADED_FILL_COLOR),
        placeholderRim: abgrHex(NOT_LOADED_COLOR),
        deletion: abgrHex(EDGE_DELETION_COLOR),
        faded: abgrHex(
          lift?.fadedAlpha === undefined
            ? FADED_KEY_INK
            : fadeAbgr(LIFT_BACKDROP_COLOR, lift.fadedAlpha),
        ),
      },
      // what a bubble's halo is stroked with, `width` px wide, and the px of
      // a small variant's tick, where bubbles.show draws any
      ...(halos.length
        ? {
            halo: {
              color: BUBBLE_HALO_COLOR,
              alpha: HALO_OPACITY,
              width: contigThickness * HALO_FACTOR,
              tickWidth: TICK_WIDTH,
              tickHeight: TICK_PX,
            },
          }
        : {}),
      // the graph's key, as every reader draws it (graphKey.ts)
      graphKey: graphKeyTable(key),
      // the blocks and strokes of the key's motif swatches, by entry key
      graphKeyMarks: graphKeyMarksTable(key),
      // what the drawing folds as too small to draw, which no key line names,
      // for a host to say outside the key
      ...(tooSmall ? { notDrawn: tooSmall } : {}),
      ...(fold
        ? {
            smallSites: {
              mode: 'hidden',
              px: fold.smallPx,
              bp: foldedUnderBp(fold) || null,
            },
          }
        : {}),
    },
    panels: {
      panel: panels.map(p => p.name),
      key: panels.map(p => p.key),
      range: panels.map(p => p.range),
    },
    keys: keys.out,
    threadKeys: threadKeys.out,
    passes: passes.out,
    passRuns: passRuns.out,
    passBars: bars.out,
    pins: pins.out,
    exons: exons.out,
    labels: labels.out,
    halos: haloRows.out,
    haloTicks: haloTicks.out,
    pathKey: pathKey.out,
    walkNames: [...new Set((graph.paths ?? []).map(p => p.name))],
    fallbacks: [...fallbacks, ...stepUndrawn(spec, batches, fallbacks)],
    nodes: nodes.out,
    edges: edges.out,
    arrows: arrows.out,
    tips: tips.out,
    ...(fold
      ? {
          sites: siteTable(
            fold,
            batches[0]?.laneOnly,
            edge => graph.edges[edge],
          ),
        }
      : {}),
    // one row per node, its grammar fields beside its name, whether it is on
    // the reference and how often the reference visits it, then each column
    // of the node table no field of the grammar's is named. `position` is
    // empty off the reference, as the grammar's field is
    nodeInfo,
    rowLabels: {
      label: (layout.rowLabels ?? []).map(r => r.label),
      y: (layout.rowLabels ?? []).map(r => r.y),
    },
  }
}

type KeyColumns = Pick<
  Columns<KeyRow>,
  'name' | 'stops' | 'field' | 'contig' | 'start' | 'end'
> &
  Partial<Pick<Columns<KeyRow>, 'ownLengths'>>

interface WalkRowColumns {
  name: string[]
  bp: number[]
  contig: (string | null)[]
  contigStart: (number | null)[]
}

// For a host that tiles walk rows itself: the key row naming each walk row's
// walk, or null, and each tile's colour `offset` bp along its row's bar, as
// walk rows draw it (layout/rowInks.ts), null on a row no lifted walk inks.
// `passRuns` are the figure's passRuns with `key` the key row of their walk
export function walkRowInks(
  keys: KeyColumns,
  rows: WalkRowColumns,
  tiles: { row: number[]; offset: number[] },
  passRuns?: { key: number[]; start: number[]; end: number[]; color: string[] },
  breaks?: { row: number[]; at: number[]; bp: number[]; drawn: number[] },
) {
  const inks = keys.name.map((walk, k): RowInk => {
    const contig = keys.contig[k]
    const start = keys.start[k]
    const end = keys.end[k]
    const passes = (passRuns?.key ?? []).flatMap((key, i) =>
      key === k && keys.ownLengths?.[k] !== false
        ? [
            {
              start: passRuns!.start[i]!,
              end: passRuns!.end[i]!,
              color: passRuns!.color[i]!,
            },
          ]
        : [],
    )
    return {
      walk,
      stops: keys.stops[k]!.split(','),
      range:
        contig != null && start != null && end != null
          ? { contig, start, end }
          : undefined,
      ...(passes.length ? { passes } : {}),
    }
  })
  const named = rows.name.map(name => rowInkOf({ name }, inks))
  const inkAt = named.map((ink, r) => {
    const contig = rows.contig[r]
    const start = rows.contigStart[r]
    const along = {
      breaks: (breaks?.row ?? []).flatMap((row, b) =>
        row === r
          ? [
              {
                at: breaks!.at[b]!,
                bp: breaks!.bp[b]!,
                drawn: breaks!.drawn[b]!,
              },
            ]
          : [],
      ),
    }
    return ink && keys.field[inks.indexOf(ink)] !== 'position'
      ? rowInkAlong(ink, {
          bp: rows.bp[r]!,
          along,
          axis:
            contig != null && start != null
              ? { contig, start, ...along }
              : undefined,
        })
      : undefined
  })
  return {
    key: named.map(ink => (ink ? inks.indexOf(ink) : null)),
    color: tiles.row.map((r, t) => inkAt[r]?.(tiles.offset[t]!) ?? null),
  }
}

const FIGURE_LAYOUTS: string[] = LAYOUT_MODES.filter(m => m.drawsNodes).map(
  m => m.value,
)

function checkLayout(mode: string) {
  if (!FIGURE_LAYOUTS.includes(mode)) {
    throw new Error(
      `a figure draws no "${mode}" layout: one of ${FIGURE_LAYOUTS.join(', ')}`,
    )
  }
}

/**
 * The graph and the layout a graph spec asks for, from GFA text or a region
 * read from a walk file, its `transform` run before layout, to pass to
 * `figureSvg` or `figureData`, and as `whole` the graph before its
 * `transform`, whose walks `figureSvg` measures walk rows on. It throws an error
 * for a spec the grammar does not read and a `layout.mode` that draws no nodes
 *
 * A graph laid out as a spec asks: anchored on data.reference's path, its
 * transform's steps run on it, then laid out by its layout mode, or by the
 * force engine where the mode leaves the layout to it, along layout.along's
 * path where it names one. The layout follows layout.along alone, so specs that
 * differ only in their reference or genes share one layout. `nodeTable` is
 * data.nodes read, whose columns join each node's fields. The graph is GFA
 * text, or a region read from a walk file as tables. The spec is read here, and
 * refused with every problem the reader finds. A region `foldedWalks` read is
 * folded already, and is its own `whole`.
 *
 * @category Figures
 */
export async function laidOutGraph(
  source: string | GraphTables | FoldedWalks,
  name: string,
  given: unknown,
  nodeTable?: NodeTable,
) {
  const spec = graphSpecOf(given)
  const mode = spec.layout?.mode ?? GRAPH_DEFAULTS.layout.mode
  checkLayout(mode)
  // runs folded as they were read have no graph under the fold
  const read = typeof source === 'object' && isFoldedWalks(source)
  const whole = read
    ? source.folded
    : withFrequencies(
        loadGraph(source, name, { referencePath: spec.data?.reference }),
        spec.data?.frequencies,
      )
  const graph = withNodeTable(
    read ? withSwaps(whole, spec) : transformedGraph(whole, spec),
    nodeTable,
  )
  const along = spec.layout?.along
  const laid = along === undefined ? graph : anchorGraph(graph, along)
  const layout =
    layoutModeByValue(mode).run(laid, figureRegion(spec)) ??
    (
      await forceLayout(laid, spec, layoutEngine, {
        width: spec.width ?? GRAPH_DEFAULTS.width,
        height: spec.height ?? GRAPH_DEFAULTS.height,
      })
    ).result
  return { graph, whole, layout }
}

/**
 * `figureData` from GFA text and a graph spec
 *
 * GFA text to tables, the whole way, for a host that holds the text and a spec.
 * One that holds a loaded graph, as ggbandage does, calls laidOutGraph and
 * figureData itself.
 *
 * @category Figures
 */
export async function gfaFigureData(
  text: string,
  name: string,
  given: unknown = {},
) {
  const spec = graphSpecOf(given)
  const { graph, layout } = await laidOutGraph(text, name, spec)
  return figureData(graph, layout, { spec })
}
