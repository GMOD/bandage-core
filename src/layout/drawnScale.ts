import { isBackbone } from '../anchoredNodes'
import { buildNeighbors } from '../referenceSpan'

import type { Graph, GraphNode } from '../types'

export interface BandageScaleOpts {
  nodeLengthPerMegabase: number
  minimumNodeLength: number
  nodeSegmentLength: number
  edgeLength: number
}

// Node drawn length, in FMMM units, as a function of bp. Used both by the layouts
// that run here and by the options handed to the WASM engine, so a graph is drawn
// at the same scale whichever one draws it. Bandage's own auto rule
// (`AssemblyGraph::determineGraphInfo`):
// pick units-per-megabase so the *mean* drawn node length lands on 40, with a
// floor on total drawn length so a small graph doesn't collapse to a speck.
//
// This has to be derived per graph, not fixed. The scale that suits a bacterial
// assembly's 10-100 kb contigs is wrong by orders of magnitude for a minigraph
// pangenome window, whose nodes run 300 bp to a few kb: a fixed 1000 units/Mbp
// makes every node shorter than the edges between them and the graph reads as
// beads on a string, while 1 unit/bp makes each node a long sweeping curve and
// the graph sprawls. For the 53-node E. coli window this lands near 35,000.
//
// It matters most at the small end. The WASM wrapper's own default of 1000
// units/Mbp puts *every* node in a 400 bp pggb window below minimumNodeLength,
// so all 31 clamp to the floor and a 1 bp SNP allele draws the same size as the
// 164 bp backbone segment beside it — which is what made that figure read as a
// chain of same-sized two-node bubbles. Bandage draws the same file with a 75:1
// length ratio, the SNP alleles as specks.
//
// The remaining three are upstream Bandage's shipped defaults
// (`program/settings.cpp`), which the WASM wrapper's own header does not match —
// it defaults all of them to 1.0, so they have to be passed explicitly.
const MEAN_NODE_LENGTH = 40
const MIN_TOTAL_GRAPH_LENGTH = 500

// Bandage's own floor on a node's drawn length. Right for an assembly graph,
// whose nodes are kb to Mb, and the reason a variation graph draws as a rope:
// see BUBBLE_SPREADS, which is how a view asks for more.
export const BANDAGE_MINIMUM_NODE_LENGTH = 5

// The engine's own rule (`settings.h`, `getDrawnNodeLength`), so a seed computed
// here spans exactly the chain the engine builds from the same numbers.
export function drawnNodeLength(opts: BandageScaleOpts, length: number) {
  return Math.max(
    (opts.nodeLengthPerMegabase * length) / 1_000_000,
    opts.minimumNodeLength,
  )
}

export function bandageAutoScale(
  graph: Graph,
  // Floor on a node's drawn length, in the same FMMM units as the scale below.
  // Anything at or under Bandage's own floor leaves the drawing exactly as it
  // was, which is what keeps `'auto'` byte-identical to the shipped behaviour.
  minNodeLength = BANDAGE_MINIMUM_NODE_LENGTH,
  // a scale the caller holds the drawing to in place of this graph's own, as
  // forceLayout holds a cut with walk-event marks to the cut's without them
  perMegabase?: number,
): BandageScaleOpts {
  const totalLength = graph.nodes.reduce((sum, n) => sum + n.length, 0)
  const megabases = totalLength / 1_000_000
  const target = Math.max(
    graph.nodes.length * MEAN_NODE_LENGTH,
    MIN_TOTAL_GRAPH_LENGTH,
  )
  return {
    nodeLengthPerMegabase:
      perMegabase ?? (megabases > 0 ? target / megabases : 10_000),
    minimumNodeLength: Math.max(BANDAGE_MINIMUM_NODE_LENGTH, minNodeLength),
    edgeLength: 5,
    nodeSegmentLength: 20,
  }
}

// How a node's bp becomes its drawn length, as a power law against the graph's
// own mean. The idiom is Bandage's, moved onto the axis a pangenome needs it on:
// upstream derives a node's *width* from its depth exactly this way
// (`graph/graphicsitemnode.cpp`, `getNodeWidth`), at a `depthPower` of 0.5 and a
// `depthEffectOnWidth` of 0.5, because depth in an assembly graph spans orders
// of magnitude and drawing it linearly is unreadable.
//
//   drawn = meanDrawn * (((bp / meanBp) ^ power - 1) * effect + 1)
//
// Length in a *variation* graph spans those same orders of magnitude — a 1 bp
// allele beside a 16 kb backbone segment — and upstream still maps it linearly,
// because its own nodes are assembled contigs where that range does not arise.
// That linear map is what draws a pggb window as one rope: past the small end
// every allele falls under `minimumNodeLength` and clamps, so both arms of a
// bubble land inside one node thickness of each other.
//
// power 1 with effect 1 is exactly proportional, so Bandage's shipped behaviour
// is a point in this family rather than a mechanism sitting beside it. See
// BUBBLE_SPREADS for the points a view can ask for.
export interface DrawnLengthLaw {
  // exponent applied to a node's length relative to the graph's mean
  power: number
  // how much of that relative length survives. 0 draws every node at the mean,
  // 1 applies the power law undamped.
  effect: number
}

export const PROPORTIONAL_LENGTH: DrawnLengthLaw = { power: 1, effect: 1 }

// The most a node off the reference draws at where it goes on past the window
// (continuesPastRead), as a share of the reference's bp: a departure of a
// megabase beside a 40 kb window drew 26 times the reference's length and
// squeezed the window into a corner
export const PAST_READ_SHARE = 1 / 8

// The bp each node of `graph` draws at: its own, but for a node off the
// reference that goes on past the window no more than PAST_READ_SHARE of the
// reference's. Its label and hover keep its own
export function drawnBpOf(graph: Pick<Graph, 'nodes'>) {
  const span = graph.nodes.reduce(
    (sum, node) => (isBackbone(node) ? sum + node.length : sum),
    0,
  )
  const most = span * PAST_READ_SHARE
  return (node: GraphNode) =>
    span > 0 && !isBackbone(node) && node.continuesPastRead !== undefined
      ? Math.min(node.length, most)
      : node.length
}

export function isProportional(law: DrawnLengthLaw) {
  return law.power === 1 && law.effect === 1
}

// Drawn length in FMMM units for one node of `graph`, under `law`.
export function drawnLengthFor(graph: Graph, law: DrawnLengthLaw) {
  const count = graph.nodes.length
  const totalLength = graph.nodes.reduce((sum, n) => sum + n.length, 0)
  const meanBp = count > 0 ? totalLength / count : 0
  // The mean drawn length `bandageAutoScale` already targets, small-graph floor
  // included, so a compressed drawing comes out the same overall size as the
  // proportional one it replaces. That is the property a per-node floor does
  // not have, and the reason raising one is unusable at scale: it lifts the
  // hundreds of non-branching chain nodes along with the alleles, which on a
  // 521-node cut inflates the drawing past what zoom-to-fit can frame.
  const meanDrawn =
    count > 0
      ? Math.max(count * MEAN_NODE_LENGTH, MIN_TOTAL_GRAPH_LENGTH) / count
      : MEAN_NODE_LENGTH
  return (bp: number) => {
    if (meanBp <= 0) {
      return meanDrawn
    }
    const relative = (bp / meanBp) ** law.power
    return Math.max(
      meanDrawn * ((relative - 1) * law.effect + 1),
      BANDAGE_MINIMUM_NODE_LENGTH,
    )
  }
}

// The engine's own length rule is linear with a floor and takes two numbers
// (`settings.h`, `getDrawnNodeLength`), so a non-linear law cannot be expressed
// through them. It can be expressed in the lengths themselves: node length
// crosses the RPC boundary only to become a drawn length — `getLength()` has
// exactly two call sites upstream, both inside that rule — so handing the engine
// pre-transformed lengths and a 1:1 scale draws the law without touching the
// WASM build. Scaled by this factor first because the binding reads a node's
// length as an `unsigned`, and rounding drawn units straight to integers would
// quantise the small end where the whole point is legibility.
const LAYOUT_LENGTH_PRECISION = 1000

// How a view asks for its node lengths: a law, plus Bandage's own per-node
// floor. Orthogonal on purpose — see BUBBLE_SPREADS for which does what.
export interface NodeLengthSpread {
  law: DrawnLengthLaw
  // in the same FMMM units as the drawn lengths. At or under Bandage's own
  // floor this leaves the drawing exactly as it was.
  minNodeLength: number
}

const PROPORTIONAL_SPREAD: NodeLengthSpread = {
  law: PROPORTIONAL_LENGTH,
  minNodeLength: 0,
}

export interface LayoutScaling {
  // the nodes to hand the engine. Under any law but the proportional one their
  // `length` is a scaled drawn length rather than a bp count, which is why this
  // is a separate array and never the graph's own nodes.
  nodes: GraphNode[]
  opts: BandageScaleOpts
}

// The nodes off the reference that links join to one another, where any of
// them links to the reference: a bubble's arm, or a loop that variation inside
// it cuts into many runs.
export function loopsOf(graph: Graph) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const neighbours = buildNeighbors(graph)
  const seen = new Set<string>()
  const loops: GraphNode[][] = []
  for (const start of graph.nodes) {
    if (!isBackbone(start) && !seen.has(start.id)) {
      seen.add(start.id)
      const members = [start]
      let anchored = false
      for (const member of members) {
        for (const id of neighbours.get(member.id) ?? []) {
          const node = byId.get(id)
          if (node && isBackbone(node)) {
            anchored = true
          } else if (node && !seen.has(id)) {
            seen.add(id)
            members.push(node)
          }
        }
      }
      if (anchored) {
        loops.push(members)
      }
    }
  }
  return loops
}

// The shortest take their floor first, so the shares sum to `total` wherever
// it holds the floor for every one of them.
function shareOut(total: number, bps: number[]) {
  const shares = bps.map(() => BANDAGE_MINIMUM_NODE_LENGTH)
  let budget = total
  let rest = bps.reduce((sum, bp) => sum + bp, 0)
  let left = bps.length
  for (const k of bps.map((_, i) => i).sort((a, b) => bps[a]! - bps[b]!)) {
    const share = rest > 0 ? (budget * bps[k]!) / rest : budget / left
    const given = Math.max(share, BANDAGE_MINIMUM_NODE_LENGTH)
    shares[k] = given
    budget -= given
    rest -= bps[k]!
    left -= 1
  }
  return shares
}

// `loopFloor` is the share of the reference's drawn length below which a law
// may not pull a loop off the reference, unless the loop is shorter than that
// at proportional length. Past the floor a loop grows as the law does, lifted
// to meet it, so rank holds in the lengths requested from the engine until the
// 5-unit minimum per run dominates.
//
// The law and the floor take a loop's whole bp, and its runs split what it
// draws by bp. Run by run, a loop of many short runs outdraws one long run, as
// the law is concave and each run is floored on its own.
//
// `keptFloor`, under the proportional law, is the share of the reference's
// drawn length a px of the fitted pane is: a cut's fold kept each site
// standing to be drawn (Graph.variantFold), and a loop shorter than a few px
// would draw none, so each loop the plan draws as a capsule (`capsules`,
// keptPlan) is drawn at least that long, its runs sharing it by bp, and every
// other node
// keeps its proportional length.
export function layoutScaling(
  graph: Graph,
  spread: NodeLengthSpread = PROPORTIONAL_SPREAD,
  loopFloor = 0,
  perMegabase?: number,
  keptFloor = 0,
  // the px along of the capsule each node's loop is drawn as (keptPlan), by
  // node
  capsules: ReadonlyMap<string, number> = new Map(),
  // the nodes a plain fold would also keep, drawn at least `units` long
  plainFloor?: { nodes: ReadonlySet<string>; units: number },
): LayoutScaling {
  const { law, minNodeLength } = spread
  const opts = bandageAutoScale(graph, minNodeLength, perMegabase)
  // The proportional law is what every committed force figure was drawn
  // against, and it is already exactly what `bandageAutoScale` expresses, so it
  // keeps the untransformed path rather than round-tripping through a rounding
  // step FMMM would be free to amplify. Every floor-based spread comes through
  // here too, unchanged, save a loop under `keptFloor`.
  if (isProportional(law)) {
    return keptFloor > 0
      ? keptLoopsLifted(graph, opts, keptFloor, capsules, plainFloor)
      : { nodes: graph.nodes, opts }
  }
  const drawn = drawnLengthFor(graph, law)
  const floor =
    loopFloor *
    graph.nodes
      .filter(isBackbone)
      .reduce((sum, node) => sum + drawn(node.length), 0)
  const lift = floor / drawn((floor * 1_000_000) / opts.nodeLengthPerMegabase)
  const held = (bp: number) =>
    Math.max(drawn(bp), Math.min(drawnNodeLength(opts, bp), lift * drawn(bp)))
  const inLoops = new Map<string, number>()
  for (const loop of loopsOf(graph)) {
    const bps = loop.map(node => node.length)
    const shares = shareOut(held(bps.reduce((sum, bp) => sum + bp, 0)), bps)
    loop.forEach((node, k) => {
      inLoops.set(node.id, shares[k]!)
    })
  }
  const lengthOf = (node: GraphNode) =>
    isBackbone(node)
      ? drawn(node.length)
      : (inLoops.get(node.id) ?? held(node.length))
  return {
    nodes: graph.nodes.map(node => ({
      ...node,
      length: Math.round(lengthOf(node) * LAYOUT_LENGTH_PRECISION),
    })),
    opts: {
      ...opts,
      nodeLengthPerMegabase: 1_000_000 / LAYOUT_LENGTH_PRECISION,
      // Bandage's own floor only. A law and a raised floor are alternatives
      // rather than a stack: the law has already lifted the small end, and a
      // floor on top of it would flatten exactly what it just spread.
      minimumNodeLength: BANDAGE_MINIMUM_NODE_LENGTH,
    },
  }
}

// The proportional scaling with each capsule's loop (`capsules`) drawn at least
// its length, `keptFloor` being the share of the reference's drawn length a px
// is; the graph's own nodes where no loop is lifted
function keptLoopsLifted(
  graph: Graph,
  opts: BandageScaleOpts,
  keptFloor: number,
  capsules: ReadonlyMap<string, number>,
  plainFloor?: { nodes: ReadonlySet<string>; units: number },
): LayoutScaling {
  const drawn = (bp: number) => drawnNodeLength(opts, bp)
  const perPx =
    keptFloor *
    graph.nodes
      .filter(isBackbone)
      .reduce((sum, node) => sum + drawn(node.length), 0)
  const lifted = new Map<string, number>()
  loopsOf(graph).forEach(loop => {
    const capsulePx = loop.reduce(
      (most, node) => Math.max(most, capsules.get(node.id) ?? 0),
      0,
    )
    const floor = perPx * capsulePx
    if (loop.reduce((sum, node) => sum + drawn(node.length), 0) < floor) {
      const shares = shareOut(
        floor,
        loop.map(node => node.length),
      )
      loop.forEach((node, j) => {
        lifted.set(node.id, Math.max(shares[j]!, drawn(node.length)))
      })
    }
  })
  // a site a plain fold would also keep is drawn at least as long as the
  // plain fold's layout would draw it: the cut's picked sites raise the
  // units a megabase is, and Bandage's floor with them shrank its short
  // nodes on screen, GOLGA8S at chr15:23.29 Mb from 76 px to 46 at 10 Mb
  for (const node of graph.nodes) {
    if (
      plainFloor?.nodes.has(node.id) &&
      !lifted.has(node.id) &&
      drawn(node.length) < plainFloor.units
    ) {
      lifted.set(node.id, plainFloor.units)
    }
  }
  if (lifted.size === 0) {
    return { nodes: graph.nodes, opts }
  }
  return {
    nodes: graph.nodes.map(node => ({
      ...node,
      length: Math.round(
        (lifted.get(node.id) ?? drawn(node.length)) * LAYOUT_LENGTH_PRECISION,
      ),
    })),
    opts: {
      ...opts,
      nodeLengthPerMegabase: 1_000_000 / LAYOUT_LENGTH_PRECISION,
    },
  }
}

// What `bp` of sequence draws as under `layoutScaling(graph, spread)`.
export function drawnLengthOf(
  graph: Graph,
  spread: NodeLengthSpread = PROPORTIONAL_SPREAD,
  perMegabase?: number,
) {
  if (isProportional(spread.law)) {
    const opts = bandageAutoScale(graph, spread.minNodeLength, perMegabase)
    return (bp: number) => drawnNodeLength(opts, bp)
  }
  return drawnLengthFor(graph, spread.law)
}

// The mean drawn node length `bandageAutoScale` targets, exported so
// BUBBLE_SPREADS can state its laws against it rather than against unanchored
// constants.
export { MEAN_NODE_LENGTH }
