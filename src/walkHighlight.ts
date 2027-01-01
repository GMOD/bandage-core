import { drawnAlongStable, isBackbone, isLoadedBackbone } from './anchoredNodes'
import { parseRegion } from './gbzCut'
import { departureAt, gapParts } from './gfa/departures'
import { linkKey } from './gfa/linkKey'
import { onPositionContig } from './grammar/fields'
import { resolveGraphSpec, walkLayerOf, walkSpecOf } from './grammar/resolve'
import { compileColorScale, cssAbgr } from './grammar/scale'
import { lanePlan } from './lanePlan'
import { referenceWalkName } from './layout/walkRowRuns'
import { countLaneWidthPx, countLanes } from './nodeWidths'
import { onOtherWalks } from './otherWalks'
import { panSNContig } from './pansn'
import {
  isReferenceWalk,
  pathOrigin,
  pathWalk,
  placeOnReference,
  referenceCopies,
  spanStated,
  stepStarts,
  stepsAlongContig,
} from './pathAnchoring'
import { rampContigOf } from './reference'
import { rampPieces } from './referenceRampCss'
import { FADED_ALPHA, NOT_LOADED_COLOR, abgrHex } from './renderer/colorBits'
import { graphFields, graphPaint } from './renderer/graphPaint'
import { threadsPasses } from './renderer/walkLanes'
import { ownStrand } from './util/geometry'
import { pushTo } from './util/groups'
import { encodingStops, resolveEncoding, splitFamilies } from './walkEncoding'
import { liftedPasses, passInk, walkPassesOf } from './walkPasses'
import { onPiecesScale, piecesScale } from './walkPieces'

import type { GraphGap } from './gfa/departures'
import type {
  ColorChannel,
  ResolvedGraphSpec,
  WalkColorField,
} from './grammar/spec'
import type { Graph, GraphNode, GraphPath } from './types'
import type { WalkEncoding, WalkLayer } from './walkEncoding'
import type { LiftedPasses } from './walkPasses'
import type { PiecesScale } from './walkPieces'

// The lengths a walk has at a node a fold drew for sequences of several: its
// thread's, or where the node does not say them, any of the node's range
const lengthsAt = (
  node: Pick<GraphNode, 'lengthSpan' | 'threadLengths'> | undefined,
  walk: string,
) => {
  const { least, most } = node?.lengthSpan ?? { least: 0, most: 0 }
  return least < most
    ? (node?.threadLengths?.[walk] ?? [least, most])
    : undefined
}

export interface RouteStep {
  id: string
  strand: Strand
  start: number
}

// One walk lifted out of the drawing: the nodes it visits and the links it
// takes, how far along the walk each node is, and what it carries through the
// window against the reference walk.
export interface WalkHighlight {
  name: string
  // whether this is the graph's reference walk, which keeps the node colours
  reference: boolean
  nodeIds: Set<string>
  edgeIndexes: Set<number>
  // each node's first visit, as the fraction of the walk's bp before its
  // midpoint: 0 at the walk's start, 1 at its end; on a piece of a walk
  // lifted alone, of its contig's scale (contigScale)
  progress: Map<string, number>
  // the same fraction at every visit, in the order the walk makes them
  passProgress: Map<string, number[]>
  passes: Map<string, number>
  backwards: Map<string, boolean[]>
  mostPasses: number
  route: readonly (readonly string[])[]
  routeSteps: readonly (readonly RouteStep[])[]
  // whether the walk is a circle: one whole record whose last step a link it
  // takes nowhere else joins back to its first, a link its lane takes
  circular: boolean
  steps: number
  bp: number
  unloadedBp: number
  // where the walk's stretch of the cut sits on its own contig, as its W or P
  // records and a cut's stated stretches give it: none where a piece states
  // no start, or no end, as a thread of several records does
  range?: { contig: string; start: number; end: number }
  // from its first piece's start on its contig to its furthest piece's start
  // plus the bp drawn of it: what progress and the key's gaps are measured
  // over
  extent?: { start: number; end: number }
  // whether its nodes are drawn at the walk's own lengths, as they are on any
  // graph not folded to threads
  ownLengths: boolean
  readsFromEnd: boolean
  spansStated: boolean
  // bp of the gaps between its pieces that a walk-file cut's departures say
  // the graph lacks, or are its own sequence the cut did not read
  // (gfa/departures.ts gapParts)
  missingBp: number
  ownBp: number
  // and those at a gap in the haplotype's assembly
  assemblyGapBp?: number
  // what ownBp is measured off, and Graph.revisited, which says whether it is
  // the walk's own sequence or only off that path (gfa/departures.ts ownIsExact)
  referencePath: string | undefined
  revisited: number | undefined
  // where a walk-file cut states its stretches: bp it read and kept out
  readBp?: number
  // on a thread of a folded graph (threadFold.ts): the haplotypes it stands
  // for, which its lane is as wide as, their walks' names, what they differ
  // by under the fold, and how many walks its one haplotype has
  count?: number
  members?: readonly string[]
  variation?: string
  pieces?: number
  // where the spec's thread width is not core's own: how much thinner or
  // wider than countLaneWidthPx a lane stating a count is drawn
  // (nodeWidths.ts laneWidthPx)
  laneScale?: number
}

export interface LiftedWalk extends WalkHighlight {
  encoding: WalkEncoding
  // walks[].label: the walk's name as a reader sees it
  label?: string
  walkPasses?: LiftedPasses
  // the lane colour at each node the walk visits
  colors: Map<string, number>
  // the colour at each visit, in the order the walk makes them
  passColors: Map<string, number[]>
  // a lane coloured by reference position across a reference node it visits
  // once, where its span takes more than one hue: the flat pieces of it, as
  // fractions of the span from its start, each in its middle's colour
  rampColors: Map<string, { from: number; to: number; color: number }[]>
  // WalkLayer.picked
  picked?: readonly string[]
  // the key's stops, read off the scale that paints the lane
  stops?: readonly { offset: number; abgr: number }[]
  // on each piece of one walk lifted alone (walkPieces.ts), the one object:
  // the walk, and the stretch of its contig the scale they shade on runs
  // over, from the first piece's start to the last piece's end
  contigScale?: { walk: string; contig: string; start: number; end: number }
  // the stretch of its contig a lane's progress ramp runs over where a region
  // is stated: the lane's ends past it are flat, in the ramp's end colours
  rampRange?: { contig: string; start: number; end: number }
}

// The values a lane channel's bar shows, evenly along it: a walk's start to its
// end for progress, whatever stretch of it the scale spans, since the key says
// the bar is the walk; for position the scale's ends, or a value in each class
// a threshold scale cuts
function barValues({ field, scale }: ColorChannel<WalkColorField>) {
  const listed = (scale?.domain ?? []).flatMap(v =>
    typeof v === 'number' ? [v] : [],
  )
  if (
    field === 'position' &&
    scale?.type === 'threshold' &&
    listed.length > 0
  ) {
    return [listed[0]! - 1, ...listed]
  }
  const ends = [
    scale?.domainMin ?? listed[0],
    scale?.domainMax ?? listed.at(-1),
  ]
  const [from = 0, to = 1] = field === 'progress' ? [] : ends
  return Array.from({ length: 7 }, (_, i) => from + ((to - from) * i) / 6)
}

// A lane channel's stops at a walk, read off the scale that paints the lane:
// its one colour, or its ramp
function channelStops(channel: ColorChannel<WalkColorField>, name: string) {
  const colorAt = laneColorOf(channel)
  const ramps = channel.field === 'progress' || channel.field === 'position'
  const values = ramps ? barValues(channel) : []
  return values.length > 0
    ? values.map((value, i) => ({
        offset: i / (values.length - 1),
        abgr: colorAt(value),
      }))
    : [{ offset: 0, abgr: colorAt(name) }]
}

// The walks lifted together, reference first and the rest in the order they
// were picked, each in its lane of the nodes it visits. A node or link on any
// of them keeps its ink. With no walks it is a focus, such as an open bubble:
// its nodes and links keep their own colours and the rest fades.
export interface WalkLift {
  walks: LiftedWalk[]
  // the reference interval a lane coloured by reference position spans
  referenceDomain?: { start: number; end: number }
  nodeIds: Set<string>
  edgeIndexes: Set<number>
  names: Set<string>
  // where the spec's nodes.encoding.opacity fades the ink off the lift to
  // other than FADED_ALPHA: the alpha it is laid down at
  fadedAlpha?: number
  // lanePlan's, where the walks are drawn as flat lanes
  slots?: ReadonlyMap<string, ReadonlyMap<number, number>>
  wide?: ReadonlyMap<string, number>
}

// What a lift's faded key says of what it draws in grey, or nothing where it
// draws none: the nodes it fades, and under a lifted walk's lanes the nodes
// other walks share with it at their own width. That is other haplotypes when
// every faded node lies on a walk the lift leaves out, or no walk where some lie
// on no walk at all. Links don't decide it,
// since a cut keeps the source graph's links between the nodes it keeps even
// where it drops the walks that take them.
export function fadedKey(graph: Graph, lift: WalkLift, walks: string) {
  const onOthers = onOtherWalks(graph, lift.names)
  const faded = graph.nodes.filter(n => !lift.nodeIds.has(n.id))
  const shared =
    lift.walks.length > 0 &&
    graph.nodes.some(n => lift.nodeIds.has(n.id) && onOthers.has(n.id))
  return faded.length > 0 || shared
    ? faded.every(n => onOthers.has(n.id))
      ? 'other haplotypes'
      : onOthers.size > 0
        ? 'other haplotypes, or no walk'
        : `not on ${walks}`
    : undefined
}

// The records of one walk in the order they lie on its contig: a cut hands a
// haplotype back as one W line per piece of its walk inside the cut's nodes,
// and vg names each piece with its own range
function piecesOf(graph: Graph, name: string) {
  const origin = pathOrigin(name).name
  return (graph.paths ?? [])
    .filter(p => pathOrigin(p.name).name === origin)
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0))
}

const nodesById = (graph: Graph) => new Map(graph.nodes.map(n => [n.id, n]))

type Strand = '+' | '-'

const strandOf = (reversed: boolean): Strand => (reversed ? '-' : '+')

// Each link by the steps that take it, read either way along it, so two links
// joining the same two nodes in different orientations stay two links
function graphIndex(graph: Graph) {
  const linkAt = new Map<string, number>()
  graph.edges.forEach((e, i) => {
    linkAt.set(
      linkKey(
        e.from,
        e.fromStrand ?? ownStrand(e.from),
        e.to,
        e.toStrand ?? ownStrand(e.to),
      ),
      i,
    )
  })
  return { byId: nodesById(graph), linkAt }
}

// The strand each step of a walk's records reads its node on: the walk's
// visits replayed in path order, as tubeMapLayout's pathSteps reads them, and
// the node's own strand where no visit is recorded
function recordStrands(
  graph: Graph,
  byId: Map<string, GraphNode>,
  origin: string,
) {
  const visits = graph.pathVisits
  const next = visits?.replay()
  const records = (graph.paths ?? []).filter(
    path => pathOrigin(path.name).name === origin,
  )
  const walk =
    visits && records[0] ? visits.pathIndex(pathWalk(visits, records[0])) : -1
  const strands = new Map<GraphPath, Strand[]>()
  for (const path of records) {
    strands.set(
      path,
      path.nodeIds.map(id => {
        const node = byId.get(id)
        const at =
          visits && next && node ? next(visits.slot(node.name), walk) : -1
        return at >= 0 && visits ? visits.strand(at) : ownStrand(id)
      }),
    )
  }
  return strands
}

// The link from a whole walk's last step back to its first, where the graph
// has one: a walk the cut kept in one record, all of it. A walk that steps
// that link itself as well runs round a repeat, and is not taken for a circle
function closingLink(
  walked: readonly GraphPath[],
  attached: number,
  routeSteps: readonly (readonly RouteStep[])[],
  linkAt: ReadonlyMap<string, number>,
) {
  const [only] = walked
  const first = routeSteps[0]?.[0]
  const last = routeSteps.at(-1)?.at(-1)
  return walked.length === 1 &&
    attached === 0 &&
    only &&
    (only.start ?? 0) === 0 &&
    !only.trimmedBefore &&
    !only.trimmedAfter &&
    !only.abridgedSteps &&
    first &&
    last
    ? linkAt.get(linkKey(last.id, last.strand, first.id, first.strand))
    : undefined
}

export function walkHighlight(graph: Graph, name: string) {
  return highlightOf(graph, name, graphIndex(graph))
}

function highlightOf(
  graph: Graph,
  name: string,
  { byId, linkAt }: ReturnType<typeof graphIndex>,
): WalkHighlight | undefined {
  const pieces = piecesOf(graph, name)
  const first = pieces[0]
  const lengthOf = (id: string) => byId.get(id)?.length ?? 0
  const bpOf = (path: GraphPath) =>
    path.nodeIds.reduce((sum, id) => sum + lengthOf(id), 0)
  const origin = pathOrigin(name).name
  const stated = (graph.gaps ?? []).filter(
    g => pathOrigin(g.name).name === origin,
  )
  const stretches = new Map(stated.map(g => [`${g.start}\t${g.end}`, g]))
  const endOf = (piece: GraphPath) => (piece.start ?? 0) + bpOf(piece)
  const drawnBp = (gap: GraphGap) =>
    gap.segments.reduce(
      (sum, x) =>
        sum +
        (x.kind === 'steps'
          ? x.nodes.reduce((total, id) => total + lengthOf(id), 0)
          : x.bp),
      0,
    )
  const between = (p: number) => {
    const a = pieces[p - 1]
    const b = pieces[p]
    const gap =
      a?.start !== undefined && b?.start !== undefined
        ? stretches.get(`${endOf(a)}\t${b.start}`)
        : undefined
    return gap && drawnBp(gap) === gap.end - gap.start ? gap : undefined
  }
  const rowEnds = stated.filter(
    g => g.edge !== 0 && drawnBp(g) === g.end - g.start,
  )
  const strandsOf = recordStrands(graph, byId, origin)
  const stranded = (steps: GraphPath, reversed: boolean[]) => {
    strandsOf.set(steps, reversed.map(strandOf))
    return steps
  }
  const attached = [...pieces.map((_, p) => between(p)), ...rowEnds].flatMap(
    gap => {
      let at = gap?.start ?? 0
      return (gap?.segments ?? []).flatMap(x => {
        const start = at
        at += x.bp
        const stretch: GraphPath = {
          name,
          nodeIds: x.nodes,
          start,
          end: start + x.bp,
          ...(gap?.readsFromEnd ? { readsFromEnd: true } : {}),
        }
        return x.kind === 'steps' && x.nodes.length > 0
          ? [stranded(stretch, x.reversed)]
          : []
      })
    },
  )
  const alongContig = [...pieces, ...attached].sort(
    (a, b) => (a.start ?? 0) - (b.start ?? 0) || endOf(a) - endOf(b),
  )
  const readsFromEnd =
    alongContig.length > 0 && alongContig.every(piece => piece.readsFromEnd)
  const walked = readsFromEnd ? alongContig.toReversed() : alongContig
  const bp = walked.reduce((sum, piece) => sum + bpOf(piece), 0)
  const unloaded = (id: string) => byId.get(id)?.placeholder === true
  // from the first piece's start to the furthest piece's end, gaps included
  const extentOf = (ps: GraphPath[]) => {
    const start = ps.reduce(
      (least, p) => Math.min(least, p.start ?? Infinity),
      Infinity,
    )
    return Number.isFinite(start)
      ? {
          start,
          end: ps.reduce(
            (most, p) => Math.max(most, (p.start ?? 0) + bpOf(p)),
            -Infinity,
          ),
        }
      : undefined
  }
  if (walked.length === 0) {
    return undefined
  }
  const extent = extentOf(walked)
  const range = walked.every(p => p.start !== undefined && p.end !== undefined)
    ? {
        contig: first?.contig ?? panSNContig(pathOrigin(name).name),
        start: walked.reduce((least, p) => Math.min(least, p.start!), Infinity),
        end: walked.reduce((most, p) => Math.max(most, p.end!), -Infinity),
      }
    : undefined
  // progress runs over the contig where the records place the pieces, so the
  // stretch between two pieces counts though no node draws it
  const span = extent ? extent.end - extent.start : bp
  const nodeIds = new Set<string>()
  const edgeIndexes = new Set<number>()
  const progress = new Map<string, number>()
  const passProgress = new Map<string, number[]>()
  const backwards = new Map<string, boolean[]>()
  const passes = new Map<string, number>()
  let mostPasses = 1
  let before = 0
  const steppedOn = new Set<GraphPath>(attached)
  const routeSteps: RouteStep[][] = []
  let previous: GraphPath | undefined
  const abuts = (lower: GraphPath, upper: GraphPath) =>
    lower.start !== undefined && endOf(lower) === upper.start
  for (const piece of walked) {
    const pieceStart = !extent
      ? before
      : piece.readsFromEnd
        ? (piece.start ?? 0) - extent.start
        : Math.max(before, (piece.start ?? 0) - extent.start)
    const starts = stepStarts(piece, lengthOf, pieceStart)
    const steps: RouteStep[] = []
    routeSteps.push(steps)
    const joins =
      previous !== undefined &&
      (steppedOn.has(previous) || steppedOn.has(piece)) &&
      (readsFromEnd ? abuts(piece, previous) : abuts(previous, piece))
    const last = previous?.nodeIds.at(-1)
    const lastStrand = previous && strandsOf.get(previous)?.at(-1)
    const strands = strandsOf.get(piece)
    piece.nodeIds.forEach((id, i) => {
      nodeIds.add(id)
      const passed = (passes.get(id) ?? 0) + 1
      passes.set(id, passed)
      mostPasses = Math.max(mostPasses, passed)
      const a = i > 0 ? piece.nodeIds[i - 1] : joins ? last : undefined
      if (a !== undefined) {
        const index = linkAt.get(
          linkKey(
            a,
            (i > 0 ? strands?.[i - 1] : lastStrand) ?? ownStrand(a),
            id,
            strands?.[i] ?? ownStrand(id),
          ),
        )
        if (index !== undefined) {
          edgeIndexes.add(index)
        }
      }
      const start = starts[i]!
      steps.push({ id, strand: strands?.[i] ?? ownStrand(id), start })
      const at = span > 0 ? (start + lengthOf(id) / 2) / span : 0
      if (readsFromEnd || !progress.has(id)) {
        progress.set(id, at)
      }
      const seen = passProgress.get(id)
      const turned = (strands?.[i] ?? ownStrand(id)) !== ownStrand(id)
      if (seen) {
        seen.push(at)
        backwards.get(id)?.push(turned)
      } else {
        passProgress.set(id, [at])
        backwards.set(id, [turned])
      }
    })
    before = pieceStart + bpOf(piece)
    previous = piece
  }
  const link = closingLink(walked, attached.length, routeSteps, linkAt)
  const closing =
    link !== undefined && !edgeIndexes.has(link) ? link : undefined
  if (closing !== undefined) {
    edgeIndexes.add(closing)
  }
  const departures = departuresOf(graph, origin)
  let missingBp = 0
  let assemblyGapBp = 0
  let ownBp = 0
  let readBp = 0
  const countOwn = (gap: GraphGap) => {
    let at = gap.start
    for (const x of gap.segments) {
      const inRange = !extent || (at >= extent.start && at + x.bp <= extent.end)
      const keptBp = inRange ? x.bp : 0
      const missing = x.kind === 'own' ? Math.min(x.missingBp, keptBp) : 0
      missingBp += x.nBp ? 0 : missing
      assemblyGapBp += x.nBp ? missing : 0
      ownBp += x.kind === 'own' ? keptBp - missing : 0
      readBp += x.kind === 'read' ? keptBp : 0
      at += x.bp
    }
  }
  let end: number | undefined
  pieces.forEach((piece, p) => {
    const gap = between(p)
    if (gap) {
      countOwn(gap)
    } else if (
      end !== undefined &&
      piece.start !== undefined &&
      piece.start > end
    ) {
      for (const part of gapParts(
        end,
        piece.start,
        { after: pieces[p - 1]!.trimmedAfter, before: piece.trimmedBefore },
        departures,
      )) {
        missingBp += part.cause === 'missing' ? part.bp : 0
        assemblyGapBp += part.cause === 'assembly' ? part.bp : 0
        ownBp += part.cause === 'own' ? part.bp : 0
        readBp += part.cause === undefined ? part.bp : 0
      }
    }
    end = piece.start === undefined ? undefined : piece.start + bpOf(piece)
  })
  rowEnds.forEach(countOwn)
  const reference = isReferenceWalk(graph, name)
  return {
    name,
    reference,
    range,
    extent,
    ownLengths: !graph.threadFold,
    readsFromEnd,
    spansStated: walked.every(piece => spanStated(piece, bpOf(piece))),
    nodeIds,
    edgeIndexes,
    progress,
    passProgress,
    passes,
    backwards,
    mostPasses,
    route: walked.map(piece => piece.nodeIds),
    routeSteps,
    circular: closing !== undefined,
    steps: walked.reduce(
      (sum, piece) => sum + piece.nodeIds.filter(id => !unloaded(id)).length,
      0,
    ),
    bp,
    unloadedBp: walked.reduce(
      (sum, piece) =>
        sum +
        piece.nodeIds.reduce(
          (run, id) => run + (unloaded(id) ? lengthOf(id) : 0),
          0,
        ),
      0,
    ),
    missingBp,
    ownBp,
    ...(assemblyGapBp > 0 ? { assemblyGapBp } : {}),
    referencePath: graph.referencePath,
    revisited: graph.revisited,
    ...(stated.length > 0 ? { readBp } : {}),
    ...(first?.count === undefined
      ? {}
      : {
          count: first.count,
          members: first.members,
          variation: first.variation,
          pieces: first.pieces,
        }),
  }
}

// The departures over a walk-file cut of the walk `origin` names
function departuresOf(graph: Graph, origin: string) {
  const table = graph.departures
  const out = []
  if (table) {
    for (let k = 0; k < table.names.length; k++) {
      if (pathOrigin(table.names[k]!).name === origin) {
        out.push(departureAt(table, k))
      }
    }
  }
  return out
}

const NO_LANE_CHANNEL: ColorChannel<WalkColorField> = {}

// A lane's colour channel compiled once: the colour at each value of its
// field, the walk's own where it is one colour
function laneColorOf(channel: ColorChannel<WalkColorField>) {
  const flat = channel.value === undefined ? undefined : cssAbgr(channel.value)
  const colorOf = compileColorScale(channel.scale)
  return (value: number | string | undefined) => flat ?? colorOf(value)
}

// The position domain a lane channel spans, where it colours by position
const positionDomainOf = (
  channel: ColorChannel<WalkColorField> | undefined,
) => {
  const scale = channel?.field === 'position' ? channel.scale : undefined
  return scale?.domainMin !== undefined && scale.domainMax !== undefined
    ? { start: scale.domainMin, end: scale.domainMax }
    : undefined
}

// How many contigs the graph's reference nodes lie on
const contigCounts = new WeakMap<Graph, number>()
function backboneContigs(graph: Graph) {
  let count = contigCounts.get(graph)
  if (count === undefined) {
    count = new Set(
      graph.nodes.filter(isBackbone).map(node => node.stable.refName),
    ).size
    contigCounts.set(graph, count)
  }
  return count
}

interface BpRegion {
  refName: string
  start: number
  end: number
}

// The region a spec's walks are measured over, where it states one
function specRegion(spec: { data?: { region?: string } }) {
  const text = spec.data?.region
  try {
    return text === undefined ? undefined : parseRegion(text)
  } catch {
    return undefined
  }
}

// The walk's own stretch over the region, as fractions of its progress, which
// the ramp is re-based on: 0 where its
// first step on a reference node in the region enters the region, 1 where its
// last leaves it, so a walk cut to the region keeps its progress, and the
// ramp spans the region however far the cut runs past it, as it spans a cut
// that is the region. A reference node across the region's edge counts for
// the part inside, at the end the walk enters it by. Sequence the walk has
// inside the region and the reference lacks, a loop's, counts along it, so
// past an insertion the walk is further along than one that keeps to the
// reference. Where the graph's reference spans several contigs, only nodes on
// the region's own count. Unchanged where the walk steps on no such node, or
// the spec states no region. The figure data's progress column stays the
// walk's own, unbased: this is the ramp's, not a position.
function regionStretch(
  byId: Map<string, GraphNode>,
  walk: WalkHighlight,
  region: BpRegion | undefined,
  contigs: number,
) {
  let lo = Infinity
  let hi = -Infinity
  // progress is measured over this many bp (walkHighlight)
  const span = walk.extent ? walk.extent.end - walk.extent.start : walk.bp
  const onContig = (refName: string) =>
    contigs <= 1 ||
    refName === region?.refName ||
    panSNContig(refName) === region?.refName
  if (region && span > 0) {
    for (const [id, visits] of walk.passProgress) {
      const node = byId.get(id)
      if (!node || !isBackbone(node) || !onContig(node.stable.refName)) {
        continue
      }
      const nodeEnd = node.stable.start + node.length
      // bp of the node outside the region, before it and after it
      const before = Math.max(0, region.start - node.stable.start)
      const after = Math.max(0, nodeEnd - region.end)
      if (before + after >= node.length) {
        continue
      }
      const half = node.length / 2 / span
      const turned = walk.backwards.get(id)
      visits.forEach((t, i) => {
        // whether the walk's progress runs with the reference's bp here
        const alongId = (turned?.[i] ?? false) === walk.readsFromEnd
        const forward = alongId === drawnAlongStable(node)
        lo = Math.min(lo, t - half + (forward ? before : after) / span)
        hi = Math.max(hi, t + half - (forward ? after : before) / span)
      })
    }
  }
  return hi > lo ? { lo, hi } : undefined
}

// Each visit's value for the walk's field, through its compiled scale; a run
// of steps not loaded keeps its own ink
function laneColors(
  graph: Graph,
  byId: Map<string, GraphNode>,
  walk: WalkHighlight,
  encoding: WalkEncoding,
  channel: ColorChannel<WalkColorField>,
  layer: WalkLayer | undefined,
  lanes: readonly string[] = [],
  taken: readonly string[] = [],
  region?: BpRegion,
) {
  const colorAt = laneColorOf(channel)
  const stretch =
    channel.field === 'progress'
      ? regionStretch(byId, walk, region, backboneContigs(graph))
      : undefined
  const along = (t: number) =>
    stretch ? (t - stretch.lo) / (stretch.hi - stretch.lo) : t
  const domain = positionDomainOf(channel)
  const places = domain ? referencePlaces(graph, byId, walk) : undefined
  const midpoints = graphFields(graph).midpoints
  // a lane by position takes the ramp on the one contig it runs over
  const positionContig = domain && rampContigOf(graph, region)
  const offRamp = (node: GraphNode | undefined) =>
    !!node && !onPositionContig(node, { positionContig })
  const walkPasses =
    encoding.field === 'pass'
      ? liftedPasses(
          walkPassesOf(
            walk,
            id => byId.get(id)?.length ?? 0,
            walk.ownLengths ? layer?.passes : undefined,
            id => lengthsAt(byId.get(id), walk.name),
          ),
          colorAt(walk.name),
          walk.ownLengths,
          layer?.passNames,
          lanes,
          taken,
        )
      : undefined
  const valueAt = (t: number, place: number | undefined) =>
    channel.field === 'progress'
      ? along(t)
      : channel.field === 'position'
        ? place
        : walk.name
  const colors = new Map<string, number>()
  const passColors = new Map<string, number[]>()
  const rampColors = new Map<
    string,
    { from: number; to: number; color: number }[]
  >()
  for (const [id, progress] of walk.passProgress) {
    const node = byId.get(id)
    const pieces =
      domain &&
      progress.length === 1 &&
      isLoadedBackbone(node) &&
      !offRamp(node) &&
      places?.get(id)?.[0] === midpoints.get(id)
        ? rampPieces({ start: node.stable.start, bp: node.length }, domain)
        : []
    if (node && pieces.length > 1) {
      rampColors.set(
        id,
        pieces.map(({ from, to }) => ({
          from,
          to,
          color: colorAt(node.stable!.start + (node.length * (from + to)) / 2),
        })),
      )
    }
    const at = offRamp(node) ? undefined : places?.get(id)
    const passed = walkPasses?.visitPass.get(id)
    const each = progress.map((t, visit) =>
      node?.placeholder
        ? NOT_LOADED_COLOR
        : walkPasses
          ? passInk(walkPasses, passed?.[visit] ?? -1)
          : colorAt(valueAt(t, at?.[visit])),
    )
    colors.set(id, each.at(walk.readsFromEnd ? -1 : 0)!)
    passColors.set(id, each)
  }
  return {
    colors,
    passColors,
    rampColors,
    ...(walkPasses ? { walkPasses } : {}),
    ...rampRangeOf(walk, stretch),
  }
}

// The stretch of its contig a walk's ramp runs over, where that is less than
// the walk's whole stretch of the cut
function rampRangeOf(
  { range, extent }: WalkHighlight,
  stretch: { lo: number; hi: number } | undefined,
): Pick<LiftedWalk, 'rampRange'> {
  if (!range || !extent || !stretch || (stretch.lo <= 0 && stretch.hi >= 1)) {
    return {}
  }
  const at = (t: number) =>
    Math.round(extent.start + t * (extent.end - extent.start))
  const start = Math.max(range.start, at(stretch.lo))
  const end = Math.min(range.end, at(stretch.hi))
  return end > start ? { rampRange: { contig: range.contig, start, end } } : {}
}

const placements = new WeakMap<Graph, ReturnType<typeof graphPlacement>>()

// What places a walk's steps on a graph's reference as its walk rows do
// (pathAnchoring.ts placeOnReference): the reference's copies off its records
// in contig order, its nodes each by an index and every node off it by one
// more, a record by its steps, and whether the records state each step's pass.
// A node the records do not step lies where it is tagged, as does every node
// where the records and the tags disagree.
function graphPlacement(graph: Graph, byId: Map<string, GraphNode>) {
  const paths = graph.paths ?? []
  const reference = referenceWalkName(graph)
  const records = paths
    .filter(path => pathOrigin(path.name).name === reference)
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0))
  const backbone = graph.nodes.filter(isBackbone)
  const startsOf = new Map<string, number[]>()
  const lengthOf = (id: string) => byId.get(id)?.length ?? 0
  for (const record of records) {
    for (const { id, start } of stepsAlongContig(
      record,
      lengthOf,
      record.start ?? 0,
    )) {
      pushTo(startsOf, id, start)
    }
  }
  const stepped = backbone.filter(node => startsOf.has(node.id))
  const onRecords =
    stepped.length > 0 &&
    stepped.every(node => startsOf.get(node.id)!.includes(node.stable.start))
  const sequences = new Set(stepped.map(node => node.stable.refName))
  const placed = new Map(onRecords ? startsOf : [])
  for (const { id, stable } of backbone) {
    if (!placed.has(id) && (!onRecords || sequences.has(stable.refName))) {
      placed.set(id, [stable.start])
    }
  }
  const nodes = [...placed.keys()].map(id => byId.get(id))
  const index = new Map([...placed.keys()].map((id, i) => [id, i]))
  const off = nodes.length
  const nodeOf = (id: string) => index.get(id) ?? off
  const copies = referenceCopies(off + 1)
  for (const [id, starts] of placed) {
    for (const start of starts) {
      copies.visit(nodeOf(id), start)
    }
  }
  return {
    reference: onRecords ? reference : undefined,
    copies,
    nodeOf,
    bp: (node: number) => nodes[node]?.length ?? 0,
    unloaded: (node: number) => nodes[node]?.placeholder === true,
    recordOf: new Map<readonly string[], GraphPath>(
      paths.map(path => [path.nodeIds, path]),
    ),
    stated: paths.every(path => path.refStarts),
  }
}

// Each visit's position on the reference, in the order the walk makes them,
// where its walk row places the step on the reference and undefined off it:
// the node's midpoint where the row places it at the node's own start. A
// node the reference walks more than once takes the copy the row gives the
// step, so each pass through a collapsed repeat takes its own copy's hue, the
// hue its row's bar has there.
export function referencePlaces(
  graph: Graph,
  byId: Map<string, GraphNode>,
  walk: WalkHighlight,
) {
  const midpoints = graphFields(graph).midpoints
  const placing = placements.get(graph) ?? graphPlacement(graph, byId)
  placements.set(graph, placing)
  const ids = walk.route.flat()
  const own = new Float64Array(ids.length)
  const stated = new Float64Array(ids.length).fill(Number.NaN)
  let at = 0
  walk.route.forEach((piece, p) => {
    // a route's piece is a record's own steps, or a stretch attached between
    // two, which lies where the walk reaches it
    const record = placing.recordOf.get(piece)
    const recordStarts =
      record &&
      stepStarts(record, id => byId.get(id)?.length ?? 0, record.start ?? 0)
    const from = walk.extent?.start ?? 0
    piece.forEach((_, k) => {
      own[at] =
        recordStarts?.[k] ?? from + (walk.routeSteps[p]?.[k]?.start ?? 0)
      stated[at++] = record?.refStarts?.[k] ?? Number.NaN
    })
  })
  const placed = new Float64Array(ids.length)
  placeOnReference(
    placing.copies,
    {
      steps: ids.length,
      nodes: Int32Array.from(ids, placing.nodeOf),
      bp: placing.bp,
      unloaded: placing.unloaded,
      own: pathOrigin(walk.name).name === placing.reference ? own : undefined,
      stated: placing.stated ? stated : undefined,
    },
    placed,
  )
  const places = new Map<string, (number | undefined)[]>()
  ids.forEach((id, i) => {
    const node = byId.get(id)
    const drawn = midpoints.get(id)
    const start = placed[i]!
    pushTo(
      places,
      id,
      node && isBackbone(node) && drawn !== undefined && !Number.isNaN(start)
        ? start === node.stable.start
          ? drawn
          : start + node.length / 2
        : undefined,
    )
  })
  return places
}

// A piece's progress moved onto the scale its walk's pieces share, where it
// runs over the piece's own stretch of the contig
function onScale(walk: WalkHighlight, scale: PiecesScale): WalkHighlight {
  const span = scale.spans.get(walk.name)
  const moved = (t: number) => (span ? onPiecesScale(scale, span, t) : t)
  return {
    ...walk,
    progress: new Map([...walk.progress].map(([id, t]) => [id, moved(t)])),
    passProgress: new Map(
      [...walk.passProgress].map(([id, at]) => [id, at.map(moved)]),
    ),
  }
}

// A thread holding one walk a host picked spans what that walk does on its
// own contig
function pickedRange(
  graph: Graph,
  thread: string,
  picked: readonly string[] | undefined,
) {
  const origin = picked?.length === 1 ? pathOrigin(picked[0]!).name : undefined
  const span =
    origin === undefined
      ? undefined
      : graph.paths?.find(path => path.name === thread)?.memberSpans?.[origin]
  return origin !== undefined && span
    ? { range: { contig: panSNContig(origin), ...span } }
    : {}
}

/**
 * Highlights the resolved spec's `walks`: draws each along the nodes it passes
 * through, colored from its start to its end, and fades the rest of the graph;
 * a renamed record reads its steps from the walk its `walk` names
 *
 * The resolved spec's walks lifted together, each lane in the colour its
 * channel compiles to, a thread as wide as the spec's thread width says and
 * what no lifted walk takes faded as its node opacity says. On a folded graph
 * `picks` is view state beside the spec: by thread name, the walks a host
 * picked that the thread holds (threadPicks)
 *
 * @category Haplotypes
 */
export function walkLift(
  graph: Graph,
  spec: ResolvedGraphSpec,
  picks?: ReadonlyMap<string, readonly string[]>,
): WalkLift | undefined {
  const paint = graphPaint(spec, graph)
  const channels = new Map(
    (spec.walks ?? []).map(w => [w.name, w.encoding?.color] as const),
  )
  // what a lane of `count` is drawn at against its count's own log width
  const laneScaleOf = (count: number) =>
    paint.threadWidth(count) / countLaneWidthPx(count)
  const index = graphIndex(graph)
  // a walk named by two of its pieces is lifted once
  const seen = new Set<string>()
  const lifted = (spec.walks ?? [])
    .map(walkLayerOf)
    .filter(layer => {
      const origin = pathOrigin(layer.walk).name
      return !seen.has(origin) && seen.add(origin)
    })
    .flatMap(layer => {
      const walk = highlightOf(graph, layer.walk, index)
      return walk ? [{ walk, layer }] : []
    })
    .sort((a, b) => Number(b.walk.reference) - Number(a.walk.reference))
  if (lifted.length === 0) {
    return undefined
  }
  // the pieces of one walk shade as the walk lifted alone does, on one scale
  const scale = piecesScale(
    graph,
    lifted.map(({ layer }) => layer.walk),
    picks,
  )
  const alone = lifted.length === 1 || scale !== undefined
  let picked = 0
  const resolved = lifted.map(({ walk, layer }) =>
    resolveEncoding(
      layer,
      walk.reference,
      walk.reference || alone ? 0 : picked++,
      alone,
    ),
  )
  const encodings = alone ? resolved : splitFamilies(resolved)
  const contigScale = scale && {
    walk: scale.origin,
    contig: scale.contig,
    start: scale.start,
    end: scale.end,
  }
  const laneInks = encodings.map(encoding =>
    encodingStops(encoding).map(stop => abgrHex(stop.abgr)),
  )
  const taken: string[] = []
  const region = specRegion(spec)
  const walks = lifted.map(({ walk: own, layer }, i) => {
    // a piece on its walk's contig scale ramps over the contig, not the region
    const onPieces = scale?.spans.has(own.name) === true
    const walk = scale ? onScale(own, scale) : own
    const encoding = encodings[i]!
    const channel = channels.get(layer.walk) ?? NO_LANE_CHANNEL
    const laneScale = walk.count === undefined ? 1 : laneScaleOf(walk.count)
    const colored = laneColors(
      graph,
      index.byId,
      walk,
      encoding,
      channel,
      layer,
      laneInks.filter((_, j) => j !== i).flat(),
      taken,
      onPieces ? undefined : region,
    )
    for (const { ink } of colored.walkPasses?.passes ?? []) {
      taken.push(abgrHex(ink))
    }
    return {
      ...walk,
      encoding,
      ...(layer.label === undefined ? {} : { label: layer.label }),
      ...colored,
      stops: channelStops(channel, walk.name),
      ...(picks?.has(layer.walk) ? { picked: picks.get(layer.walk) } : {}),
      ...pickedRange(graph, layer.walk, picks?.get(layer.walk)),
      ...(Math.abs(laneScale - 1) < 1e-9 ? {} : { laneScale }),
      ...(contigScale ? { contigScale } : {}),
    }
  })
  const flat = walks.length > 1 && !threadsPasses(walks) && !countLanes(walks)
  const plan = flat ? lanePlan(graph, walks) : undefined
  return {
    ...liftOf(
      walks,
      [...channels.values()].map(positionDomainOf).find(d => d !== undefined),
      paint.fadedAlpha,
    ),
    ...(plan ? { slots: plan.slots, wide: plan.wide } : {}),
  }
}

// The scale every facet panel shares, as a faceted plot shares its axes
const FACET_COLOR: Partial<WalkEncoding> = { field: 'progress', scheme: 'red' }

/**
 * Splits a highlight into one per haplotype, for a panel each in the order its
 * `walks` names them, from the spec as stated
 *
 * A lift split into one lift per walk, in the order the spec's walks[] names
 * them, each walk alone on the scale the panels share, unless its walks[] entry
 * in the spec as stated, before the resolver fills each lane's colour, states a
 * colour of its own
 *
 * @category Haplotypes
 */
export function facetLifts(
  graph: Graph,
  lift: WalkLift,
  stated: ResolvedGraphSpec,
) {
  const byId = nodesById(graph)
  const layers = (stated.walks ?? []).map(walkLayerOf)
  const statedAt = (name: string) => layers.findIndex(l => l.walk === name)
  return lift.walks
    .toSorted((a, b) => statedAt(a.name) - statedAt(b.name))
    .map(walk => {
      const layer = layers.find(l => l.walk === walk.name)
      const own = {
        walk: walk.name,
        color: { ...FACET_COLOR, ...layer?.color },
        ...(layer?.scale ? { scale: layer.scale } : {}),
        ...(layer?.legend ? { legend: layer.legend } : {}),
      }
      const encoding = resolveEncoding(own, walk.reference, 0)
      const channel =
        resolveGraphSpec({ data: stated.data, walks: [walkSpecOf(own)] }, graph)
          .spec.walks?.[0]?.encoding?.color ?? NO_LANE_CHANNEL
      return liftOf(
        [
          {
            ...walk,
            encoding,
            stops: channelStops(channel, walk.name),
            ...laneColors(
              graph,
              byId,
              walk,
              encoding,
              channel,
              layer,
              [],
              [],
              specRegion(stated),
            ),
          },
        ],
        positionDomainOf(channel),
        lift.fadedAlpha,
      )
    })
}

function liftOf(
  walks: LiftedWalk[],
  referenceDomain: { start: number; end: number } | undefined,
  fadedAlpha?: number,
): WalkLift {
  return {
    ...(fadedAlpha === undefined || fadedAlpha === FADED_ALPHA
      ? {}
      : { fadedAlpha }),
    walks,
    referenceDomain,
    nodeIds: new Set(walks.flatMap(w => [...w.nodeIds])),
    edgeIndexes: new Set(walks.flatMap(w => [...w.edgeIndexes])),
    names: new Set(walks.map(w => w.name)),
  }
}
