import { isBackbone, isLoadedBackbone } from './anchoredNodes'
import { spreadFor } from './bubbleSpreads'
import { deletionDrawing, deletionEdges } from './deletionEdges'
import { departureTails } from './gfa/departures'
import { gfaTables } from './gfa/gfaTables'
import { graphFromTables } from './gfa/graphTables'
import { archSeeds } from './layout/archSeeds'
import {
  routeNodes,
  takeRoutes,
  withDeletionRoutes,
} from './layout/deletionRoutes'
import {
  bandageAutoScale,
  drawnBpOf,
  drawnLengthOf,
  drawnNodeLength,
  isProportional,
  layoutScaling,
} from './layout/drawnScale'
import { FIT_PADDING, fitOrAssumed, fitRoom } from './layout/fitAssumptions'
import { heldApart, heldArches } from './layout/heldApart'
import {
  insertionSites,
  movedFeet,
  withoutSites,
} from './layout/insertionSites'
import { keptArches, keptSiteArches } from './layout/keptArches'
import {
  keptPlan,
  keptPxPerBp,
  keptCapsules,
  keptSites,
  liveDrawn,
  turningSites,
  plainlyKept,
} from './layout/keptCapsules'
import { loopSeeds } from './layout/loopSeeds'
import { mergeRuns, splitRuns } from './layout/mergeRuns'
import { atTheirBases, offRuler, onRuler } from './layout/onRuler'
import { archedOpenSkips, withoutOpenSkips } from './layout/openSkips'
import { orientToReference } from './layout/orientToReference'
import { clearOfReference, clearancePx } from './layout/referenceClearance'
import {
  FMMM_SEED_STRETCH,
  rereadsReference,
  seededNodes,
} from './layout/referenceSeeds'
import { footRoutes, paddedFeet } from './layout/replacementFeet'
import { archFlatRoutes } from './layout/routeArches'
import { smoothChain } from './layout/smoothChains'
import { smoothPositions } from './layout/smoothPositions'
import { standClear } from './layout/standClear'
import { collapsedNodesAt, foldsUnder } from './levelOfDetail'
import { anchorGraph } from './pathAnchoring'
import { isPicked } from './pickedFold'
import { buildNeighbors, nodeReferenceSpan } from './referenceSpan'
import { MAX_BAND_PX } from './renderer/walkLanes'
import { rereadSites } from './rereadSites'
import { canonicalEdgeOrder, canonicalNodeOrder } from './util/canonicalOrder'
import { ownStrand, polylinePx, strandSides } from './util/geometry'
import { thinLine } from './util/thinLine'
import { weakMemo } from './util/weakMemo'
import { MAX_ZOOM, clampZoom } from './zoomLimits'

import type { BubbleSpread } from './bubbleSpreads'
import type { GraphTables } from './gfa/graphTables'
import type { GraphSpec } from './grammar/spec'
import type { BandageScaleOpts, LayoutScaling } from './layout/drawnScale'
import type { FitSize, Ruler } from './layout/fitAssumptions'
import type { InsertionSites } from './layout/insertionSites'
import type { KeptAllele } from './layout/keptArches'
import type { LayoutNode } from './layout/referenceSeeds'
import type { PaddedFoot, RoutedFoot } from './layout/replacementFeet'
import type { RouteArm } from './layout/routeArches'
import type { LayoutEngineKind } from './layoutEngines'
import type { LayoutQuality } from './layoutQualities'
import type { ReferenceSpan } from './referenceSpan'
import type { Graph, GraphNode, LayoutResult, NodeSegment } from './types'
import type { StressPane } from '@jbrowse/graph-stress-layout'

// The graph a view draws, from GFA text to layouts, with no host in it: the
// GraphGenomeView model and a standalone page both drive this.

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

// GFA as text or bytes is read into tables first, so every graph is built by
// index, never a string per walk step
function graphOf(source: string | Uint8Array | GraphTables, name: string) {
  return graphFromTables(
    typeof source === 'string' || source instanceof Uint8Array
      ? gfaTables(source)
      : source,
    name,
  )
}

/**
 * Reads a GFA or rGFA, as text or bytes, or a region read from a walk file
 * with `@gmod/gfa-tabix`, into a `Graph`. `referencePath` names the reference
 * path of a plain GFA, and `maxNodes` makes it throw an error for a larger
 * graph
 *
 * GFA text or bytes, or the same graph as typed arrays. A general GFA states
 * its coordinates only in its P/W lines, so the walk that recovers them happens
 * before anything reads `stable`; otherwise the anchored layouts see an
 * unanchored graph and hand off to force. `maxNodes` is checked here because it
 * is upstream of everything that scales with the node count, and it counts a
 * run of steps not loaded as the node a layout places for it.
 *
 * @category Loading a graph
 */
export function loadGraph(
  source: string | Uint8Array | GraphTables,
  name: string,
  opts: { referencePath?: string; maxNodes?: number } = {},
) {
  const graph = graphOf(source, name)
  if (graph.nodes.length === 0) {
    throw new Error(`No graph segments in ${name}`)
  }
  if (opts.maxNodes !== undefined && graph.nodes.length > opts.maxNodes) {
    const unloaded = graph.nodes.filter(node => node.placeholder).length
    throw new Error(
      unloaded > 0
        ? `Graph too large to draw: ${graph.nodes.length.toLocaleString()} nodes, ${unloaded.toLocaleString()} of them length only (limit ${opts.maxNodes.toLocaleString()}). Zoom in to a smaller region, show fewer haplotypes, or raise maxGraphNodes on this view.`
        : `Graph too large to draw: ${graph.nodes.length.toLocaleString()} nodes (limit ${opts.maxNodes.toLocaleString()}). Zoom in to a smaller region, or raise maxGraphNodes on this view.`,
    )
  }
  return anchorGraph(graph, opts.referencePath)
}

// What the Bandage engine is handed. A node may carry an `x`/`y` seed, which
// the engine reads as where its chain starts (referenceSeeds.ts).
export interface EngineRequest {
  graph: { nodes: LayoutNode[]; edges: Graph['edges'] }
  options: BandageScaleOpts & {
    fitWidth?: number
    // what the stress engine lays an anchored graph out for
    pane?: StressPane
    loopsToScale?: boolean
    unitsPerBase?: number
  } & Record<string, unknown>
}

export type LayoutEngine = (
  request: EngineRequest,
) => Promise<{ result: LayoutResult; duration: number }>

// What the engine reads of a graph spec: its layout, and whether deletions
// are shown, since a shown deletion is laid out and moves nodes
export type EngineSettings = Pick<GraphSpec, 'layout' | 'deletions'>

/**
 * What the engine reads where the spec leaves it out: engine, quality, linear,
 * spread, spacing, separation and deletions
 *
 * What every setting means when a caller leaves it out, so a spec, a view and
 * the CLI lay the same graph out the same way.
 *
 * @category Layouts
 */
export const ENGINE_DEFAULTS = {
  quality: 2,
  linear: false,
  spread: 'auto',
  spacing: 1,
  separation: 1,
  deletions: true,
} as const satisfies {
  quality: LayoutQuality
  linear: boolean
  spread: BubbleSpread
  spacing: number
  separation: number
  deletions: boolean
}

/**
 * The force engine a graph is laid out by: the one stated, or where none is,
 * stress, which holds the reference level, on a graph with a reference.
 * Bandage's FMMM keeps a graph with none, and one whose reference passes a
 * segment twice, as a syng graph's does: its loops are rings, which a level
 * reference would press into one band (ADR-013)
 *
 * @category Layouts
 */
export const layoutEngineOf = (
  layout: { engine?: LayoutEngineKind } | undefined,
  graph: Graph,
): LayoutEngineKind =>
  layout?.engine === 'stress' || layout?.engine === 'fmmm'
    ? layout.engine
    : graph.nodes.some(isBackbone) && !rereadsReference(graph)
      ? 'stress'
      : 'fmmm'

// Settings from a partial set, which is what a figure spec and a host's own
// settings both are. An explicit `undefined` reads as absent, so spreading a
// spec in cannot turn a default off, and an engine left out, or one no build
// has, is the graph's, so the seeds, the cache key and the run agree on which.
export function engineSettingsOf(s: EngineSettings, graph: Graph) {
  const layout = s.layout ?? {}
  return {
    engine: layoutEngineOf(layout, graph),
    quality: layout.quality ?? ENGINE_DEFAULTS.quality,
    linear: layout.linear ?? ENGINE_DEFAULTS.linear,
    spread: layout.spread ?? ENGINE_DEFAULTS.spread,
    spacing: layout.spacing ?? ENGINE_DEFAULTS.spacing,
    separation: layout.separation ?? ENGINE_DEFAULTS.separation,
    deletions: s.deletions?.show ?? ENGINE_DEFAULTS.deletions,
  }
}

// The stress engine keeps a line clear of the reference by 0.8 of a lane gap and
// of another line by 0.7
const LANES_PER_CLEARANCE = 1.5
// room between two loops for the exons outlined on them
const LEAST_LANE_PX = 14

// the engine's own gap between components, which `componentSeparation` scales
const COMPONENT_SEPARATION = 15

// `scaling.nodes` rather than the graph's own: under a compressing drawn-length
// law a node's `length` crosses this boundary as a drawn length, which is all
// the engine ever reads it as. An anchored graph also carries a seed per node,
// the backbone along x, and asks the engine not to rotate components: FMMM
// then keeps the reference's coarse shape instead of curling it into a C
// (ADR-042). A graph with no reference has no seeds to hold its shape, and
// asks for FMMM's iterations scaled to its size instead.
export function engineRequest(
  graph: Graph,
  scaling: LayoutScaling,
  settings: EngineSettings,
  fit?: FitSize,
): EngineRequest {
  const anchored = graph.nodes.some(isBackbone)
  const s = engineSettingsOf(settings, graph)
  const canonical = {
    ...graph,
    nodes: canonicalNodeOrder(graph.nodes),
    edges: canonicalEdgeOrder(graph.edges),
  }
  // the seeds lay the backbone out at the spaced link length too
  const spaced = {
    nodes: canonicalNodeOrder(scaling.nodes),
    opts: {
      ...scaling.opts,
      edgeLength: scaling.opts.edgeLength * s.spacing,
    },
  }
  const seeded = anchored
    ? seededNodes(
        canonical,
        spaced,
        s.engine === 'fmmm' ? FMMM_SEED_STRETCH : 1,
      )
    : spaced.nodes
  return {
    graph: {
      nodes:
        anchored && s.engine === 'fmmm'
          ? loopSeeds(
              archSeeds(seeded, canonical.edges, spaced.opts),
              canonical.edges,
            )
          : seeded,
      edges: canonical.edges,
    },
    options: {
      quality: s.quality,
      linearLayout: s.linear,
      ...spaced.opts,
      componentSeparation: COMPONENT_SEPARATION * s.separation,
      ...(anchored ? { rotateComponents: false } : { iterations: 'scaled' }),
      engine: s.engine,
      // what twoScaleLayout reads a piece's px against. A reference that reads
      // a segment twice is a ring, which FMMM draws alike at every seed whole
      // and not without its small pieces: C4's tail fell inside its ring
      ...(anchored && s.engine === 'fmmm' && !rereadsReference(canonical)
        ? { fitWidth: fitRoom(fitOrAssumed(fit)).width }
        : {}),
    },
  }
}

// What a force layout of this graph is a function of, as a cache key: every
// engine setting, whether it seeds, the reference path the seeds follow, and
// what it reads of the pane it is sized for: the stress engine's clearance, and
// the turning of an anchored graph's loops off other ink (standClear), its width
// and height; a compressing spread's loop floor its width.
export function engineKey(
  graph: Graph,
  settings: EngineSettings,
  fit?: FitSize,
) {
  const s = engineSettingsOf(settings, graph)
  const anchored = graph.nodes.some(isBackbone)
  const { width, height, ruler } = fitOrAssumed(fit)
  return [
    ...Object.values(s),
    anchored,
    graph.referencePath ?? '',
    ...(s.engine === 'stress' || anchored
      ? [
          width,
          height,
          ...(s.engine === 'stress' ? rulerKey(ruler) : []),
          leftOutKey(leftOutOf(graph, s, ruler).sites),
        ]
      : isProportional(spreadFor(s.spread).law)
        ? []
        : [width]),
  ].join('|')
}

const rulerKey = (ruler: Ruler | undefined) =>
  ruler ? [ruler.start, ruler.end, ruler.pxPerBp, ruler.heightPx] : []

// What a graph is laid out at whole: layout units a bp (onRuler), and the length per
// megabase its skips are sized by (bandageAutoScale)
interface WholeScale {
  unit: number
  perMegabase: number
}

interface LeftOut {
  sites: InsertionSites
  scale?: WholeScale
}
const NONE_LEFT_OUT: LeftOut = { sites: [] }
const leftOutCache = weakMemo<Graph, LeftOut>()

// The small variants of insertions a layout on this ruler is made without: those
// the drawing would hide of the reference, at the same size (foldsUnder). A fold
// has left out its own, and one that picked its sites chose them to be drawn
function leftOutOf(
  graph: Graph,
  { engine, deletions, spread }: ReturnType<typeof engineSettingsOf>,
  ruler: Ruler | undefined,
): LeftOut {
  const { hides } = ruler ?? {}
  if (
    !ruler ||
    !hides ||
    engine !== 'stress' ||
    graph.threadFold ||
    isPicked(graph)
  ) {
    return NONE_LEFT_OUT
  }
  const { refName, start, end } = ruler
  return leftOutCache(
    graph,
    [hides.px, hides.pxPerBp, refName, start, end, deletions, spread],
    () => {
      const placed = placedGraph(graph).graph
      const { runs } = layoutRuns(
        asLaidOut(placed),
        deletions,
        true,
      ).routedWith([])
      const unit = onRuler(placed, runs.nodes, ruler)?.unit
      return unit === undefined
        ? NONE_LEFT_OUT
        : {
            scale: {
              unit,
              perMegabase:
                unmarkedScale(placed, deletions, spread) ??
                bandageAutoScale(runs, spreadFor(spread).minNodeLength)
                  .nodeLengthPerMegabase,
            },
            sites: insertionSites(graph, bp =>
              foldsUnder(bp, hides.pxPerBp, unit * MAX_ZOOM, hides.px),
            ),
          }
    },
  )
}

// The graph the engine places of one, without the skips that run off the view,
// which are drawn on what it placed (archedOpenSkips), and each link's index in it
function placedGraph(given: Graph) {
  const { graph, edgeAt } = withoutOpenSkips(given)
  const { walkEventsOn } = given
  return {
    edgeAt,
    graph:
      graph !== given && walkEventsOn
        ? { ...graph, walkEventsOn: withoutOpenSkips(walkEventsOn).graph }
        : graph,
  }
}

const leftOutKey = (sites: InsertionSites) =>
  sites
    .map(({ nodes, edges }) => `${nodes.join(',')}:${edges.join(',')}`)
    .join()

/**
 * Whether a layout was made without the small variants its host hides now. A host
 * that zooms within a step of its ruler lays a graph out again only where not
 */
export const leavesOutAsNow = (
  graph: Graph,
  settings: EngineSettings,
  fit: FitSize,
  { leftOut = [] }: Pick<LayoutResult, 'leftOut'>,
) =>
  leftOutKey(leftOut) ===
  leftOutKey(
    leftOutOf(graph, engineSettingsOf(settings, graph), fit.ruler).sites,
  )

// A graph as forceLayout lays it out: its nodes in one order whatever the
// file's, each of the bp it draws at (drawnBpOf). Labels and hovers read the
// graph itself, which keeps each node's own bp
function asLaidOut(graph: Graph): Graph {
  const drawnBp = drawnBpOf(graph)
  return {
    ...graph,
    nodes: canonicalNodeOrder(graph.nodes).map(node =>
      drawnBp(node) === node.length ? node : { ...node, length: drawnBp(node) },
    ),
    departures: undefined,
  }
}

// The runs forceLayout hands the engine for a graph: its skips as the spec's
// `deletions` draw them, routed, and its unbranching chains merged, with feet
// padded in where a layout asks for them. `ruled` holds the reference to runs of
// its own (offRuler)
function layoutRuns(graph: Graph, drawDeletions: boolean, ruled = false) {
  const { shown, hidden } = deletionDrawing(
    graph,
    deletionEdges(graph),
    drawDeletions,
  )
  const apart = heldApart(graph)
  const deletions = shown.filter(d => !apart.links.has(d.edgeIndex))
  const dropped = new Set([...hidden, ...apart.links])
  const tied = { ...graph, edges: [...graph.edges, ...apart.ties] }
  const routedWith = (feet: readonly PaddedFoot[]) => {
    const routed = withDeletionRoutes(tied, [...deletions, ...feet], dropped)
    const merged = mergeRuns(
      routed.graph,
      routed.ids,
      ruled ? offRuler(routed.graph) : undefined,
    )
    const runs = {
      ...merged.graph,
      nodes: merged.graph.nodes.filter(n => !routed.ids.has(n.id)),
    }
    return { routed, merged, runs }
  }
  return { shown, hidden, apart, deletions, routedWith }
}

/**
 * A force-directed layout as the spec's `layout` and `deletions` ask, by the
 * engine `layoutEngineOf` names: stress, which keeps the reference in a straight
 * line, or Bandage's FMMM. `fit` is the pane size the drawing will be
 * fitted to
 *
 * The engine lays out the runs, not the nodes: a base-level cut is thousands of
 * nodes in unbranching chains, and one chain per run is the same drawing at a
 * third of the time. Members take their share of the run's polyline by drawn
 * length, so the picture is per node again before anything else sees it, and it
 * is turned so the reference reads left to right. Seeding a re-cut from the
 * layout before it, and turning the result to match, was prototyped and
 * declined (scripts/layout-lab/continuity.ts): FMMM keeps only its coarsest
 * level's seeds, and the matched turn carried a curled reference's angle
 * forward, to 45 degrees by 125 kb at bovine DEFB. `fit` is the pane in px the
 * host will fit the drawing into, the size it hands fitTransform: the gap
 * between the reference and what lies beside it, and under compress the
 * shortest loop off it, are sized in px at that fit. Absent, or too small to
 * hold a drawing, the layout assumes ASSUMED_FIT.
 *
 * @category Layouts
 */
export async function forceLayout(
  given: Graph,
  asked: EngineSettings,
  engine: LayoutEngine,
  fit?: FitSize,
) {
  const { sites, scale } = leftOutOf(
    given,
    engineSettingsOf(asked, given),
    fit?.ruler,
  )
  return scale && sites.length > 0
    ? withoutSites(
        given,
        sites,
        feetOf(given, engineSettingsOf(asked, given), fit, scale),
        (graph, feet) =>
          laidByForce(graph, asked, engine, fit, { ...scale, feet }),
      )
    : laidByForce(given, asked, engine, fit)
}

// What a layout of part of a graph takes from the whole of it, so that what is left
// is drawn as it is there: its scale and the feet of its skips
interface PartOf extends WholeScale {
  feet: RoutedFoot[]
}

// The feet of a graph's skips that a layout of it whole gives a route, on its own
// links
function feetOf(
  given: Graph,
  settings: ReturnType<typeof engineSettingsOf>,
  fit: FitSize | undefined,
  { perMegabase }: WholeScale,
) {
  const { graph: placed, edgeAt } = placedGraph(given)
  const graph = asLaidOut(placed)
  const spread = spreadFor(settings.spread)
  const { apart, routedWith } = layoutRuns(graph, settings.deletions, true)
  const unpadded = routedWith([])
  return routedFeet(
    paddedFeet(graph).filter(foot => !apart.links.has(foot.edgeIndex)),
    unpadded,
    layoutScaling(
      unpadded.runs,
      spread,
      loopFloor(fitOrAssumed(fit)),
      perMegabase,
    ),
    spread,
    perMegabase,
  ).map(foot => ({ ...foot, edgeIndex: edgeAt(foot.edgeIndex) }))
}

type LaidRuns = ReturnType<ReturnType<typeof layoutRuns>['routedWith']>

const runOfNode = ({ merged }: Pick<LaidRuns, 'merged'>) =>
  new Map(
    [...merged.runs].flatMap(([run, members]) =>
      members.map((member): [string, string] => [member, run]),
    ),
  )

// Those of `feet` long enough to be drawn as skips, with nothing routed yet
function routedFeet(
  feet: readonly PaddedFoot[],
  unpadded: LaidRuns,
  { nodes, opts }: LayoutScaling,
  spread: ReturnType<typeof spreadFor>,
  perMegabase: number | undefined,
) {
  const runOf = runOfNode(unpadded)
  const drawn = new Map(nodes.map(n => [n.id, drawnNodeLength(opts, n.length)]))
  return footRoutes(
    feet,
    drawnLengthOf(unpadded.runs, spread, perMegabase),
    ids =>
      [...new Set(ids.map(id => runOf.get(id) ?? id))].reduce(
        (sum, id) => sum + (drawn.get(id) ?? 0),
        0,
      ),
    opts.minimumNodeLength,
  )
}

async function laidByForce(
  given: Graph,
  asked: EngineSettings,
  engine: LayoutEngine,
  fit?: FitSize,
  partOf?: PartOf,
): Promise<{ result: LayoutResult; duration: number }> {
  // decided on the graph given, before its runs are merged and routed
  const settings = {
    ...asked,
    layout: { ...asked.layout, engine: layoutEngineOf(asked.layout, given) },
  }
  const { graph, edgeAt } = placedGraph(given)
  if (graph === given) {
    return placedByForce(given, settings, engine, fit, partOf)
  }
  const place = new Map(graph.edges.map((_, i) => [edgeAt(i), i]))
  const { result, duration } = await placedByForce(
    graph,
    settings,
    engine,
    fit,
    partOf && { ...partOf, feet: movedFeet(partOf.feet, place) },
  )
  const routes = Object.fromEntries(
    Object.entries(result.deletionRoutes ?? {}).map(([i, line]) => [
      edgeAt(Number(i)),
      line,
    ]),
  )
  return {
    result: {
      ...result,
      nodePositions: {
        ...result.nodePositions,
        ...archedOpenSkips(given, result.nodePositions, routes, {
          ...fitOrAssumed(fit),
          pxPerUnit:
            result.ruled && fit?.ruler
              ? fit.ruler.pxPerBp / result.ruled.unit
              : undefined,
        }),
      },
      ...(result.deletionRoutes ? { deletionRoutes: routes } : {}),
    },
    duration,
  }
}

// How near its points the engine lays a line on a ruler, and how far one node
// ends from the next
const pxOf = (pxPerUnit: number, { width, height }: FitSize) => ({
  nodeSegmentLength: RULED_STEP_PX / pxPerUnit,
  // no more than a line round the pane takes: zoomed in on, an insertion of 1 Mb
  // is a million px long before it is drawn in to the height
  maximumNodeSegments: Math.ceil((2 * (width + height)) / RULED_STEP_PX),
  edgeLength: RULED_LINK_PX / pxPerUnit,
})
const RULED_STEP_PX = 6
const RULED_LINK_PX = 2
// how far a line drawn may pass from where it was laid
const THINNED_PX = 0.25

// A cut with walk-event marks draws its reference as the cut they were drawn on
// draws it, so the marks move no stretch of the reference they leave alone: at
// that cut's scale, which is a mean over its runs, a node cut where a mark ends
// being a run more (layoutScaling lays the pieces out as long in all as the node,
// the links between them included). Undefined for any other cut
function unmarkedScale(
  { walkEventsOn }: Graph,
  drawDeletions: boolean,
  spread: BubbleSpread,
) {
  return (
    walkEventsOn &&
    bandageAutoScale(
      layoutRuns(asLaidOut(walkEventsOn), drawDeletions).routedWith([]).runs,
      spreadFor(spread).minNodeLength,
    ).nodeLengthPerMegabase
  )
}

async function placedByForce(
  given: Graph,
  settings: EngineSettings,
  engine: LayoutEngine,
  fit?: FitSize,
  partOf?: PartOf,
): Promise<{ result: LayoutResult; duration: number }> {
  const fitted = fitOrAssumed(fit)
  const s = engineSettingsOf(settings, given)
  const spread = spreadFor(s.spread)
  const perMegabase =
    partOf?.perMegabase ?? unmarkedScale(given, s.deletions, s.spread)
  const graph = asLaidOut(given)
  const ruler = s.engine === 'stress' ? fitted.ruler : undefined
  const { shown, apart, deletions, routedWith } = layoutRuns(
    graph,
    s.deletions,
    ruler !== undefined,
  )
  const unpadded = routedWith([])
  const kept = isPicked(given) ? keptLoopFloor(fitted) : 0
  // what each kept site is drawn as, decided once at the scale the host will
  // draw the cut (keptPlan)
  // each node drawn along at least the engine's floor, as the layout will draw
  // it unlifted, at the scale the host will draw the cut
  const base = bandageAutoScale(
    unpadded.runs,
    spread.minNodeLength,
    perMegabase,
  )
  const nodePx = (node: GraphNode, pxPerBp: number) =>
    isProportional(spread.law)
      ? (drawnNodeLength(base, node.length) * pxPerBp * 1_000_000) /
        base.nodeLengthPerMegabase
      : node.length * pxPerBp
  const plan = kept > 0 ? keptPlan(graph, fitted, nodePx) : undefined
  const runOf = runOfNode(unpadded)
  const capsuleRuns = new Map(
    [...(plan?.capsules ?? [])].map(([id, px]) => [runOf.get(id) ?? id, px]),
  )
  const plainFloor = plan
    ? keptPlainFloor(graph, unpadded.runs.nodes.length, base, runOf, fitted)
    : undefined
  const scaledAs = layoutScaling(
    unpadded.runs,
    spread,
    loopFloor(fitted),
    perMegabase,
    kept,
    capsuleRuns,
    plainFloor,
  )
  const padded = partOf
    ? []
    : paddedFeet(graph).filter(foot => !apart.links.has(foot.edgeIndex))
  // a kept deletion the plan arches is drawn as a skip of that reference
  // (levelOfDetail's skip alleles): its feet are routed however short they
  // would draw, at least a kept skip's arch, and its loop is not drawn as a
  // capsule
  const keptDeletion = (foot: PaddedFoot) =>
    !!plan && foot.nodes.every(id => plan.arches.has(id))
  const skipFloor =
    kept *
    KEPT_SKIP_PX *
    scaledAs.nodes
      .filter(isBackbone)
      .reduce((sum, n) => sum + drawnNodeLength(scaledAs.opts, n.length), 0)
  const feet: RoutedFoot[] = partOf?.feet ?? [
    ...routedFeet(
      padded.filter(foot => !keptDeletion(foot)),
      unpadded,
      scaledAs,
      spread,
      perMegabase,
    ),
    ...padded
      .filter(keptDeletion)
      .map(foot => ({ ...foot, drawn: skipFloor, floor: skipFloor })),
  ]
  const { routed, merged, runs } = feet.length > 0 ? routedWith(feet) : unpadded
  const engineScaling =
    runs === unpadded.runs
      ? scaledAs
      : layoutScaling(
          runs,
          spread,
          loopFloor(fitted),
          perMegabase,
          kept,
          capsuleRuns,
          plainFloor,
        )
  const drawnOf = drawnLengthOf(runs, spread, perMegabase)
  const drawnTotal = (nodes: readonly GraphNode[]) =>
    nodes.reduce(
      (sum, n) => sum + drawnNodeLength(engineScaling.opts, n.length),
      0,
    )
  const backbone = engineScaling.nodes.filter(isBackbone)
  const request = engineRequest(
    merged.graph,
    {
      ...engineScaling,
      nodes: [
        ...engineScaling.nodes,
        ...routeNodes(
          graph,
          deletions,
          routed.routes,
          drawnOf,
          engineScaling.opts,
          drawnTotal(engineScaling.nodes),
          drawnTotal(backbone),
          feet,
          kept * KEPT_SKIP_PX * drawnTotal(backbone),
        ),
      ],
    },
    settings,
    fitted,
  )
  const ruled = ruler && onRuler(graph, runs.nodes, ruler, partOf?.unit)
  const sized: FitSize = ruled
    ? { ...fitted, pxPerUnit: fitted.ruler!.pxPerBp / ruled.unit }
    : fitted
  const { result, duration } = await engine(
    s.engine === 'stress' && backbone.length > 0
      ? {
          graph: {
            ...request.graph,
            nodes: atTheirBases(request.graph.nodes, runs.nodes, ruled),
          },
          options: {
            ...request.options,
            pane: {
              ...fitRoom(sized),
              ...(ruled
                ? {
                    height: fitted.ruler!.heightPx,
                    unitsPerPx: 1 / sized.pxPerUnit!,
                  }
                : {}),
              lanePx: Math.max(
                LEAST_LANE_PX,
                clearancePx(graph) * LANES_PER_CLEARANCE,
              ),
            },
            loopsToScale:
              isProportional(spread.law) && spread.minNodeLength === 0,
            ...(ruled
              ? { unitsPerBase: ruled.unit, ...pxOf(sized.pxPerUnit!, fitted) }
              : {}),
          },
        }
      : request,
  )
  const scaling = layoutScaling(graph, spread, 0, perMegabase)
  const drawn = new Map(
    scaling.nodes.map(n => [n.id, drawnNodeLength(scaling.opts, n.length)]),
  )
  const smoothed = Object.fromEntries(
    Object.entries(result.nodePositions).map(([id, line]) => [
      id,
      smoothChain(line),
    ]),
  )
  const positions = splitRuns(
    smoothed,
    merged.runs,
    id => ruled?.lengths.get(id) ?? drawn.get(id) ?? 0,
  )
  const referenceStraight = s.engine === 'stress'
  const routedPositions = takeRoutes(
    graph.nodes.some(isBackbone)
      ? orientToReference(
          graph,
          positions,
          referenceStraight ? 'kept' : 'weighed',
        )
      : positions,
    routed.routes,
  )
  const tails = departureTails(given)
  const laid = referenceStraight
    ? archFlatRoutes(
        routedPositions.nodePositions,
        routedPositions.deletionRoutes,
        routeArms(graph, deletions, feet),
        graph.edges,
        fittedExtent(
          routedPositions.nodePositions,
          routedPositions.deletionRoutes,
          tails,
        ),
        sized,
      )
    : routedPositions
  const routesHeld = {
    ...laid.deletionRoutes,
    ...heldArches(
      graph,
      laid.nodePositions,
      shown.flatMap(d => (apart.links.has(d.edgeIndex) ? [d.edgeIndex] : [])),
    ),
  }
  const cleared = referenceStraight
    ? clearOfReference(
        graph,
        laid.nodePositions,
        fittedExtent(laid.nodePositions, routesHeld, tails),
        sized,
      )
    : graph.nodes.some(isBackbone)
      ? standClear(graph, laid.nodePositions, Object.values(routesHeld), sized)
      : laid.nodePositions
  // on a cut whose fold kept sites, a skip too narrow to bow, and a kept
  // allele under half what it bypasses, draw as open arches (keptArches)
  const alleles = keptAlleles(graph, feet)
  const perPx =
    referenceStraight && kept > 0
      ? sized.pxPerUnit === undefined
        ? keptPerPx(graph, cleared, sized)
        : 1 / sized.pxPerUnit
      : undefined
  // what the render-time collapse folds is read at the reference's px a bp
  // as drawn, which the layout knows only now: a site it would hide at that
  // scale, which the plan left as laid out at the view's, is a capsule or
  // an arch too
  const drawnPlan =
    plan && perPx !== undefined
      ? keptPlan(graph, sized, nodePx, drawnPxPerBp(graph, cleared, perPx))
      : plan
  const arched =
    perPx !== undefined
      ? keptArches(
          graph,
          cleared,
          routesHeld,
          deletions.map(d => d.edgeIndex),
          alleles,
          perPx,
        )
      : { nodePositions: cleared, deletionRoutes: routesHeld }
  // and every other kept site as the key draws it (keptCapsules)
  const placed =
    perPx !== undefined
      ? keptCapsules(
          graph,
          arched.nodePositions,
          new Set(alleles.flatMap(a => a.nodes)),
          perPx,
          drawnPlan ?? { capsules: new Map(), arches: new Set() },
        )
      : arched.nodePositions
  // and the links of every arched deletion keptArches had no allele for
  const deletionRoutes =
    perPx !== undefined && drawnPlan
      ? keptSiteArches(
          graph,
          placed,
          arched.deletionRoutes,
          drawnPlan.arches,
          new Set(alleles.flatMap(a => a.nodes)),
          perPx,
        )
      : arched.deletionRoutes
  // haplotype threads are drawn as curves through the points placed
  const curved = graph.threadFold
    ? smoothPositions(graph, placed, { level: referenceStraight })
    : placed
  // a label is weighed against every piece of every line at each step of a pan,
  // and laid at RULED_STEP_PX a straight reference alone has hundreds
  const nodePositions = ruled
    ? Object.fromEntries(
        Object.entries(curved).map(([id, line]) => [
          id,
          thinLine(line, THINNED_PX / sized.pxPerUnit!),
        ]),
      )
    : curved
  return {
    result: {
      ...result,
      nodePositions,
      stranded: true,
      ...(ruled ? { ruled: { origin: ruled.origin, unit: ruled.unit } } : {}),
      // a ruler draws the nodes of its own contig and what hangs off them at
      // their bp under any spread, and those of another as the spread has them
      ...(isProportional(spread.law) ||
      (ruled &&
        graph.nodes.every(n => !isBackbone(n) || ruled.lengths.has(n.id)))
        ? {}
        : { compressed: true }),
      ...(tails.size > 0
        ? {
            frame: layoutExtent(
              Object.fromEntries(
                Object.entries(nodePositions).filter(([id]) => !tails.has(id)),
              ),
            ),
          }
        : {}),
      ...(shown.length || feet.length
        ? { deletionRoutes, extent: layoutExtent(deletionRoutes) }
        : {}),
      ...(drawnPlan && perPx !== undefined
        ? {
            kept: {
              capsules: Object.fromEntries(drawnPlan.capsules),
              arches: [...drawnPlan.arches],
            },
          }
        : {}),
    },
    duration,
  }
}

// The reference's px a bp as the layout drew it, at `perPx` layout units a
// px: what the render-time collapse reads a site's bp against
function drawnPxPerBp(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  perPx: number,
) {
  let px = 0
  let bp = 0
  for (const node of graph.nodes) {
    const line = isLoadedBackbone(node) ? positions[node.id] : undefined
    if (line?.length) {
      px += polylinePx(line, 1 / perPx, 1 / perPx)
      bp += node.length
    }
  }
  return bp > 0 ? px / bp : 0
}

// Layout units a px as a host will draw a cut whose fold kept sites: at the
// windowScale of its `drawn` and the fit, the scale a linear view's track
// draws the cut's widest view-width stretch across the fit at; else as the
// fit lays the reference across it. A capsule or arch sized at the fit alone
// drew at 0.7 to 0.83 of its size on a track following its view's window
function keptPerPx(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  fit: FitSize,
) {
  const drawn = graph.variantFold?.drawn
  const scale = drawn
    ? windowScale(
        referenceProfile(graph, positions),
        drawn,
        drawn.viewBp,
        fitRoom(fit).width,
        { padLeft: 0, padRight: 0 },
      )
    : undefined
  if (scale !== undefined && scale > 0) {
    return 1 / scale
  }
  let minX = Infinity
  let maxX = -Infinity
  for (const node of graph.nodes) {
    for (const p of isBackbone(node) ? (positions[node.id] ?? []) : []) {
      minX = Math.min(minX, p.x)
      maxX = Math.max(maxX, p.x)
    }
  }
  return maxX > minX ? (maxX - minX) / fitRoom(fit).width : 1
}

// On a cut whose fold picked, the nodes of the sites a plain fold would also
// keep, those at or over its size or reread, by their runs, and Bandage's
// floor on a node's drawn length scaled by the runs the plain fold would lay
// out against the runs this cut lays out: a cut's picked sites, each its own
// nodes and the reference it splits, raise the units a megabase is, and the
// floor shrank on screen with them
function keptPlainFloor(
  graph: Graph,
  runs: number,
  base: ReturnType<typeof bandageAutoScale>,
  runOf: ReadonlyMap<string, string>,
  fit: FitSize,
) {
  const collapsed = collapsedNodesAt(graph, keptPxPerBp(graph, fit))
  const belowBp = graph.variantFold?.belowBp ?? 0
  const refName = graph.nodes.find(isBackbone)?.stable.refName
  if (refName === undefined) {
    return undefined
  }
  const reread = rereadSites(graph).nodes
  const nodes = new Set<string>()
  let picked = 0
  for (const site of keptSites(graph, refName)) {
    // the sites the drawing without the pick draws are floored as it
    // floors them; one the collapse would hide is a capsule or an arch
    if (liveDrawn(site, belowBp, reread, collapsed)) {
      for (const id of site.nodes) {
        nodes.add(runOf.get(id) ?? id)
      }
    }
    if (!plainlyKept(site, belowBp, reread)) {
      picked += site.nodes.length + 2
    }
  }
  const plain = Math.max(1, runs - picked)
  return {
    nodes,
    units:
      (base.minimumNodeLength * Math.max(runs * 40, 500)) /
      Math.max(plain * 40, 500),
  }
}

// The kept deletion-like alleles among the padded feet (those given a floor),
// each by its nodes and the links that open and close it
function keptAlleles(
  graph: Graph,
  feet: readonly (PaddedFoot & { floor?: number })[],
): KeptAllele[] {
  const byNodes = new Map<string, KeptAllele & { links: number[] }>()
  for (const foot of feet) {
    if (foot.floor !== undefined) {
      const key = foot.nodes.join(',')
      const held = byNodes.get(key) ?? {
        nodes: foot.nodes,
        opens: -1,
        closes: -1,
        links: [],
      }
      held.links.push(foot.edgeIndex)
      byNodes.set(key, held)
    }
  }
  const backbone = new Set(graph.nodes.filter(isBackbone).map(n => n.id))
  // an inversion's allele is never arched (turningSites)
  const turning = turningSites(graph)
  return [...byNodes.values()].flatMap(({ nodes, links }) => {
    if (nodes.some(id => turning.has(id))) {
      return []
    }
    const opens = links.find(k => backbone.has(graph.edges[k]!.from))
    const closes = links.find(k => backbone.has(graph.edges[k]!.to))
    return links.length === 2 && opens !== undefined && closes !== undefined
      ? [{ nodes, opens, closes }]
      : []
  })
}

// What arches as one over the reference: each skip's route, and each padded
// allele's feet's routes with its own nodes, between the reference nodes on
// either side of what it replaces
function routeArms(
  graph: Graph,
  deletions: readonly { edgeIndex: number; from: string; to: string }[],
  feet: readonly PaddedFoot[],
): RouteArm[] {
  const padded = new Map<string, RouteArm>()
  for (const foot of feet) {
    const key = `${foot.refName}:${foot.start}-${foot.end}|${foot.nodes.join(',')}`
    const arm = padded.get(key)
    padded.set(
      key,
      arm
        ? { ...arm, routes: [...arm.routes, foot.edgeIndex] }
        : {
            routes: [foot.edgeIndex],
            nodes: foot.nodes,
            anchors: graph.nodes
              .filter(
                n =>
                  isBackbone(n) &&
                  n.stable.refName === foot.refName &&
                  (n.stable.start + n.length === foot.start ||
                    n.stable.start === foot.end),
              )
              .map(n => n.id),
          },
    )
  }
  return [
    ...deletions.map(d => ({
      routes: [d.edgeIndex],
      nodes: [],
      anchors: [d.from, d.to],
    })),
    ...padded.values(),
  ]
}

// What the fit frames of a force layout: its nodes but the departure tails it
// leaves to run off the pane, and its deletion routes
function fittedExtent(
  nodePositions: Record<string, NodeSegment[]>,
  deletionRoutes: Record<number, NodeSegment[]>,
  tails: ReadonlySet<string>,
) {
  const nodes = layoutExtent(
    Object.fromEntries(
      Object.entries(nodePositions).filter(([id]) => !tails.has(id)),
    ),
  )
  const routes = layoutExtent(deletionRoutes)
  return {
    minX: Math.min(nodes.minX, routes.minX),
    minY: Math.min(nodes.minY, routes.minY),
    maxX: Math.max(nodes.maxX, routes.maxX),
    maxY: Math.max(nodes.maxY, routes.maxY),
  }
}

export function layoutExtent(
  nodePositions: Record<string | number, NodeSegment[]>,
): Bounds {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const segments of Object.values(nodePositions)) {
    for (const seg of segments) {
      minX = Math.min(minX, seg.x)
      minY = Math.min(minY, seg.y)
      maxX = Math.max(maxX, seg.x)
      maxY = Math.max(maxY, seg.y)
    }
  }
  return { minX, minY, maxX, maxY }
}

// A stretch off the reference draws as a loop beside it, and shows only where
// the loop reaches past the widest band of lanes the reference draws with. A
// loop spans its length over pi, and the fit lays the reference across the
// pane.
export function loopFloor(fit?: FitSize) {
  return (Math.PI * MAX_BAND_PX) / fitRoom(fitOrAssumed(fit)).width
}

// A site a cut's fold kept is drawn whatever its size (levelOfDetail's
// collapse leaves it), a loop as a KEPT_CAPSULE: the share of the
// reference a px of the pane is, as the fit lays the reference across it
export function keptLoopFloor(fit?: FitSize) {
  return 1 / fitRoom(fitOrAssumed(fit)).width
}

// the px a skip a cut's fold kept is drawn at least, as an arch
export const KEPT_SKIP_PX = 18

export { clampZoom }

// Centre the leftover, but only when there IS leftover. A row layout fits on x
// alone, so its drawing is routinely taller than the pane, and centring an
// overflow would push the top row, the reference backbone, off the top.
export function fittedTranslateY(
  bounds: { minY: number; h: number },
  usableHeight: number,
  yScale: number,
  padTop = FIT_PADDING,
) {
  const leftoverY = usableHeight - bounds.h * yScale
  return padTop - bounds.minY * yScale + Math.max(0, leftoverY) / 2
}

/**
 * The zoom and offset that fit the drawing to a pane
 *
 * The transform that fits `bounds` in the pane, or undefined when there is
 * nothing to fit or nothing to fit into. Each axis constrains the scale only
 * when it has extent, since an anchored window holding only backbone puts every
 * node on row 0. A row layout (`pixelRows`) fits on x alone and keeps y in
 * screen px; an isotropic one fits on whichever axis binds. Below `minScale`
 * the drawing overflows x instead, its left end at the padding. `padLeft`
 * widens the left gap past the row labels pinned to that edge, `padTop` the top
 * one for the gene rows over a tube map.
 *
 * @category Drawing to a canvas
 */
export function fitTransform(
  bounds: { minX: number; minY: number; w: number; h: number },
  paneWidth: number,
  paneHeight: number,
  pixelRows: boolean,
  {
    minScale = 0,
    padLeft = FIT_PADDING,
    padTop = FIT_PADDING,
    padRight = FIT_PADDING,
    padBottom = FIT_PADDING,
  } = {},
) {
  const usableWidth = paneWidth - padLeft - padRight
  const usableHeight = paneHeight - padTop - padBottom
  if (
    usableWidth <= 0 ||
    usableHeight <= 0 ||
    !(bounds.w > 0 || (!pixelRows && bounds.h > 0))
  ) {
    return undefined
  }
  const fitX = bounds.w > 0 ? usableWidth / bounds.w : Infinity
  const fitY = bounds.h > 0 ? usableHeight / bounds.h : Infinity
  const scale = clampZoom(
    Math.max(minScale, pixelRows ? fitX : Math.min(fitX, fitY)),
  )
  const leftoverX = usableWidth - bounds.w * scale
  return {
    scale,
    translateX: padLeft - bounds.minX * scale + Math.max(0, leftoverX) / 2,
    translateY: fittedTranslateY(
      bounds,
      usableHeight,
      pixelRows ? 1 : scale,
      padTop,
    ),
  }
}

export interface ReferencePiece {
  bp0: number
  bp1: number
  x0: number
  x1: number
  y0: number
  y1: number
}

interface ReferenceEnd {
  bp: number
  x: number
  y: number
}

type Axis = 'x' | 'y'

export interface ReferenceProfile {
  pieces: ReferencePiece[]
  ends: ReferenceEnd[]
}

export function referenceProfile(
  graph: Graph,
  positions: Readonly<Record<string, readonly NodeSegment[]>>,
) {
  const pieces: ReferencePiece[] = []
  for (const node of graph.nodes) {
    const line = positions[node.id]
    if (isBackbone(node) && node.length > 0 && line?.length) {
      const forwards = ownStrand(node.id) === (node.stable.strand ?? '+')
      const bpAt = (f: number) =>
        node.stable.start + node.length * (forwards ? f : 1 - f)
      const steps =
        line.length > 1
          ? line.slice(1).map((b, i) => {
              const a = line[i] ?? b
              return { a, b, length: Math.hypot(b.x - a.x, b.y - a.y) }
            })
          : line.map(p => ({ a: p, b: p, length: 0 }))
      const total = steps.reduce((sum, step) => sum + step.length, 0)
      let walked = 0
      for (const { a, b, length } of steps) {
        const f0 = total > 0 ? walked / total : 0
        walked += length
        const f1 = total > 0 ? walked / total : 1
        if (f1 > f0) {
          pieces.push(
            forwards
              ? {
                  bp0: bpAt(f0),
                  bp1: bpAt(f1),
                  x0: a.x,
                  x1: b.x,
                  y0: a.y,
                  y1: b.y,
                }
              : {
                  bp0: bpAt(f1),
                  bp1: bpAt(f0),
                  x0: b.x,
                  x1: a.x,
                  y0: b.y,
                  y1: a.y,
                },
          )
        }
      }
    }
  }
  pieces.sort((p, q) => p.bp0 - q.bp0)
  return {
    pieces,
    ends: pieces
      .flatMap(p => [
        { bp: p.bp0, x: p.x0, y: p.y0 },
        { bp: p.bp1, x: p.x1, y: p.y1 },
      ])
      .sort((p, q) => p.bp - q.bp),
  }
}

const onPiece = (piece: ReferencePiece, bp: number, axis: Axis) => {
  const [a, b] = axis === 'x' ? [piece.x0, piece.x1] : [piece.y0, piece.y1]
  return a + ((b - a) * (bp - piece.bp0)) / (piece.bp1 - piece.bp0)
}

const xOn = (piece: ReferencePiece, bp: number) => onPiece(piece, bp, 'x')

function slidingExtreme(
  axis: Axis,
  keep: (kept: number, value: number) => boolean,
) {
  const ends: ReferenceEnd[] = []
  let from = 0
  return {
    add(end: ReferenceEnd) {
      while (
        ends.length > from &&
        keep(ends.at(-1)?.[axis] ?? end[axis], end[axis])
      ) {
        ends.pop()
      }
      ends.push(end)
    },
    from(bp: number) {
      while ((ends[from]?.bp ?? Infinity) < bp) {
        from++
      }
      return ends[from]?.[axis]
    },
  }
}

function pieceCursor(pieces: readonly ReferencePiece[], axis: Axis) {
  let at = 0
  return (bp: number) => {
    while ((pieces[at]?.bp1 ?? Infinity) <= bp) {
      at++
    }
    const piece = pieces[at]
    return piece && piece.bp0 < bp ? onPiece(piece, bp, axis) : undefined
  }
}

function windowStarts(
  ends: readonly ReferenceEnd[],
  from: number,
  to: number,
  reach: number,
) {
  const starts = [from]
  let i = 0
  let j = 0
  while (i < ends.length || j < ends.length) {
    const entering = (ends[i]?.bp ?? Infinity) - reach
    const leaving = ends[j]?.bp ?? Infinity
    const a = Math.min(entering, leaving)
    if (entering <= leaving) {
      i++
    } else {
      j++
    }
    if (a > (starts.at(-1) ?? from) && a < to) {
      starts.push(a)
    }
  }
  if (to > from) {
    starts.push(to)
  }
  return starts
}

// The most the reference any `reach`-long window starting between `from` and
// `to` takes in spans along `axis`, as the layout drew it
function widestStretch(
  { pieces, ends }: ReferenceProfile,
  from: number,
  to: number,
  reach: number,
  axis: Axis,
) {
  const high = slidingExtreme(axis, (kept, value) => kept <= value)
  const low = slidingExtreme(axis, (kept, value) => kept >= value)
  const atStart = pieceCursor(pieces, axis)
  const atEnd = pieceCursor(pieces, axis)
  let added = 0
  let widest = 0
  for (const a of windowStarts(ends, from, to, reach)) {
    const b = a + reach
    for (let end = ends[added]; end && end.bp <= b; end = ends[++added]) {
      high.add(end)
      low.add(end)
    }
    let x0 = Infinity
    let x1 = -Infinity
    for (const x of [high.from(a), low.from(a), atStart(a), atEnd(b)]) {
      if (x !== undefined) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
      }
    }
    widest = Math.max(widest, x1 - x0)
  }
  return widest
}

// Where on the reference each node lies: its own bp on the reference, the
// flanks an allele hangs between, and for a chain too long for the flank
// search the span of the nearest node placed
function locatedSpans(graph: Graph) {
  const nodeById = new Map(graph.nodes.map(node => [node.id, node]))
  const neighbors = buildNeighbors(graph)
  const spans = new Map<string, ReferenceSpan>()
  for (const node of graph.nodes) {
    const span = nodeReferenceSpan({ nodeId: node.id, nodeById, neighbors })
    if (span) {
      spans.set(node.id, span)
    }
  }
  let frontier = [...spans.keys()]
  while (frontier.length > 0) {
    const next: string[] = []
    for (const id of frontier) {
      const span = spans.get(id)
      for (const neighborId of neighbors.get(id) ?? []) {
        if (span && !spans.has(neighborId)) {
          spans.set(neighborId, span)
          next.push(neighborId)
        }
      }
    }
    frontier = next
  }
  return spans
}

// The nodes off the reference that hang by one end: links reach one end of
// each or none, counting only links to nodes not already taken, so a chain
// that ends loose is taken whole, from its loose end in
export function oneEnded(graph: Pick<Graph, 'nodes' | 'edges'>) {
  const ends = new Map<string, { start: Set<number>; end: Set<number> }>()
  for (const node of graph.nodes) {
    ends.set(node.id, { start: new Set(), end: new Set() })
  }
  graph.edges.forEach((edge, i) => {
    const sides = strandSides(edge)
    ends.get(edge.from)?.[sides.from].add(i)
    ends.get(edge.to)?.[sides.to].add(i)
  })
  const hangs = (id: string) => {
    const linked = ends.get(id)
    return !!linked && (linked.start.size === 0 || linked.end.size === 0)
  }
  const taken = new Set<string>()
  let frontier = graph.nodes
    .filter(node => !isBackbone(node) && hangs(node.id))
    .map(node => node.id)
  const offReference = new Set(
    graph.nodes.filter(node => !isBackbone(node)).map(node => node.id),
  )
  while (frontier.length > 0) {
    const next: string[] = []
    for (const id of frontier) {
      if (!taken.has(id)) {
        taken.add(id)
        const linked = ends.get(id)!
        for (const i of [...linked.start, ...linked.end]) {
          const edge = graph.edges[i]!
          const sides = strandSides(edge)
          ends.get(edge.from)?.[sides.from].delete(i)
          ends.get(edge.to)?.[sides.to].delete(i)
          const other = edge.from === id ? edge.to : edge.from
          if (offReference.has(other) && !taken.has(other) && hangs(other)) {
            next.push(other)
          }
        }
      }
    }
    frontier = next
  }
  return taken
}

// The nodes a held cut's height counts: the reference over the cut and every
// node off it whose place on the reference lies inside the cut. A node off
// the reference hanging from where the cut's edge runs through a reference
// node lies inside no window, a departure tail runs on to a place the cut
// does not hold, and a node hanging by one end leads nowhere the cut must
// show, so each may run past the pane.
export function countedNodes(
  graph: Graph,
  cut: { start: number; end: number },
) {
  const spans = locatedSpans(graph)
  const tails = departureTails(graph)
  const hanging = oneEnded(graph)
  const counted = new Set<string>()
  for (const node of graph.nodes) {
    const span = spans.get(node.id)
    if (
      span !== undefined &&
      !tails.has(node.id) &&
      !hanging.has(node.id) &&
      (isBackbone(node)
        ? span.start < cut.end && span.end > cut.start
        : span.start >= cut.start && span.end <= cut.end)
    ) {
      counted.add(node.id)
    }
  }
  return counted
}

// The height a held cut is drawn in: its counted nodes with the deletion
// routes
export function shownBounds(
  graph: Graph,
  layout: LayoutResult,
  cut: { start: number; end: number },
) {
  let { minY, maxY } = layoutExtent(layout.deletionRoutes ?? {})
  for (const id of countedNodes(graph, cut)) {
    for (const p of layout.nodePositions[id] ?? []) {
      minY = Math.min(minY, p.y)
      maxY = Math.max(maxY, p.y)
    }
  }
  return maxY >= minY ? { minY, h: maxY - minY } : undefined
}

function stretchInView(
  profile: ReferenceProfile,
  cut: { start: number; end: number },
  viewSpan: number,
  axis: Axis,
) {
  const reach = Math.min(viewSpan, cut.end - cut.start)
  return widestStretch(
    profile,
    cut.start,
    Math.max(cut.start, cut.end - reach),
    reach,
    axis,
  )
}

function cappedToHeight(
  across: number | undefined,
  tall: number,
  usableHeight: number,
) {
  return across !== undefined && usableHeight > 0
    ? clampZoom(Math.min(across, tall > 0 ? usableHeight / tall : Infinity))
    : undefined
}

// The scale at which the widest stretch of the reference any view-width
// window in the cut takes in fills the pane's width, so a zoom inside the cut
// magnifies as a camera does
export function windowScale(
  profile: ReferenceProfile,
  cut: { start: number; end: number },
  viewSpan: number,
  paneWidth: number,
  { padLeft = FIT_PADDING, padRight = FIT_PADDING } = {},
) {
  const usableWidth = paneWidth - padLeft - padRight
  const widest = stretchInView(profile, cut, viewSpan, 'x')
  return usableWidth > 0 && widest > 0
    ? clampZoom(usableWidth / widest)
    : undefined
}

// windowScale, lowered where it must be so the reference any view-width window
// inside the cut takes in, as the layout drew it, is no taller than the pane:
// what hangs off that reference may run past the top or bottom, the reference
// never. Like windowScale it reads the cut and the view's width, never where
// the view is, so a pan only slides the drawing.
export function referenceScale(
  profile: ReferenceProfile,
  cut: { start: number; end: number },
  viewSpan: number,
  paneWidth: number,
  paneHeight: number,
  {
    padLeft = FIT_PADDING,
    padTop = FIT_PADDING,
    padRight = FIT_PADDING,
    padBottom = FIT_PADDING,
  } = {},
) {
  return cappedToHeight(
    windowScale(profile, cut, viewSpan, paneWidth, { padLeft, padRight }),
    stretchInView(profile, cut, viewSpan, 'y'),
    paneHeight - padTop - padBottom,
  )
}

// windowScale, capped so the whole cut is no taller than the pane
export function cutScale(
  profile: ReferenceProfile,
  cut: { start: number; end: number },
  viewSpan: number,
  bounds: { h: number },
  paneWidth: number,
  paneHeight: number,
  {
    padLeft = FIT_PADDING,
    padTop = FIT_PADDING,
    padRight = FIT_PADDING,
    padBottom = FIT_PADDING,
  } = {},
) {
  return cappedToHeight(
    windowScale(profile, cut, viewSpan, paneWidth, { padLeft, padRight }),
    bounds.h,
    paneHeight - padTop - padBottom,
  )
}

// How high and low the reference whose bp lie in the window, ends included,
// reaches as the layout drew it, each piece cut where the window's ends fall
export function referenceReach(
  { pieces }: ReferenceProfile,
  window: { start: number; end: number },
) {
  let minY = Infinity
  let maxY = -Infinity
  for (const piece of pieces) {
    const lo = Math.max(window.start, piece.bp0)
    const hi = Math.min(window.end, piece.bp1)
    if (hi >= lo) {
      for (const bp of [lo, hi]) {
        const y = onPiece(piece, bp, 'y')
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
    }
  }
  return maxY >= minY ? { minY, maxY } : undefined
}

function nearestEnd(ends: readonly ReferenceEnd[], bp: number) {
  return ends.reduce<ReferenceEnd | undefined>(
    (best, end) =>
      best && Math.abs(best.bp - bp) <= Math.abs(end.bp - bp) ? best : end,
    undefined,
  )
}

export function followTransform(
  { pieces, ends }: ReferenceProfile,
  window: { start: number; end: number },
  scale: number,
  bounds: { minY: number; h: number },
  paneWidth: number,
  paneHeight: number,
  {
    padLeft = FIT_PADDING,
    padTop = FIT_PADDING,
    padRight = FIT_PADDING,
    padBottom = FIT_PADDING,
  } = {},
) {
  const usableWidth = paneWidth - padLeft - padRight
  const usableHeight = paneHeight - padTop - padBottom
  const span = window.end - window.start
  const ruler = (bp: number) =>
    padLeft + (usableWidth * (bp - window.start)) / span
  let covered = 0
  let offset = 0
  let x0 = Infinity
  let x1 = -Infinity
  for (const piece of pieces) {
    const lo = Math.max(window.start, piece.bp0)
    const hi = Math.min(window.end, piece.bp1)
    if (hi > lo) {
      const mid = (lo + hi) / 2
      covered += hi - lo
      offset += (hi - lo) * (ruler(mid) - scale * xOn(piece, mid))
      x0 = Math.min(x0, xOn(piece, lo), xOn(piece, hi))
      x1 = Math.max(x1, xOn(piece, lo), xOn(piece, hi))
    }
  }
  const inside = (tx: number) => {
    const lower = -scale * x0
    const upper = paneWidth - scale * x1
    return lower <= upper
      ? Math.min(upper, Math.max(lower, tx))
      : (lower + upper) / 2
  }
  const end =
    covered > 0 ? undefined : nearestEnd(ends, (window.start + window.end) / 2)
  const translateX =
    covered > 0
      ? inside(offset / covered)
      : end && ruler(end.bp) - scale * end.x
  return usableWidth > 0 &&
    usableHeight > 0 &&
    span > 0 &&
    translateX !== undefined
    ? {
        scale,
        translateX,
        translateY: fittedTranslateY(bounds, usableHeight, scale, padTop),
      }
    : undefined
}

/**
 * The size of the drawing
 *
 * Extent of the drawing in layout units, which the fit and the pane height
 * read. On a reference-bp layout x is the cut window rather than how far the
 * drawing reaches: an allele anchored far outside it is a fact about the graph,
 * not a reason to draw the window at 6% of the frame. `extent` stands in for
 * the layout's own when an overlay's rows reach further (walk rows).
 *
 * @category Drawing to a canvas
 */
export function drawingBounds(
  layout: LayoutResult,
  opts: {
    region?: { start: number; end: number }
    extent?: LayoutResult['extent']
  } = {},
) {
  let { minX, minY, maxX, maxY } =
    layout.frame ?? layoutExtent(layout.nodePositions)
  const { region } = opts
  if (layout.referenceAxis && region && region.end > region.start) {
    minX = region.start
    maxX = region.end
  }
  const extent = opts.extent ?? layout.extent
  if (extent) {
    minX = Math.min(minX, extent.minX ?? minX)
    minY = Math.min(minY, extent.minY ?? minY)
    maxX = Math.max(maxX, extent.maxX ?? maxX)
    maxY = Math.max(maxY, extent.maxY ?? maxY)
  }
  return { minX, minY, w: maxX - minX, h: maxY - minY }
}
