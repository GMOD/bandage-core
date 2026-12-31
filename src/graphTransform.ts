import { backboneSpan, isBackbone } from './anchoredNodes'
import { FOLD_PX, THREAD_FOLD_MIN_BP, foldedCut } from './foldedCut'
import { parseRegion } from './gbzCut'
import { linkKey } from './gfa/linkKey'
import { NODE_PX } from './grammar/channels'
import { GRAPH_DEFAULTS } from './grammar/defaults'
import { BOX_MODES } from './grammar/spec'
import { mergeRuns } from './layout/mergeRuns'
import { smallSitePx } from './levelOfDetail'
import { pathOrigin } from './pathAnchoring'
import { PathVisits, PathVisitsBuilder } from './pathVisits'
import { withSwapsShared, withWalkedSwaps } from './rearrangements'
import { cutAtRegion } from './regionEdge'
import { siteEncodingOf } from './siteEncoding'
import { stepVisits } from './stepVisits'
import { specTubeMapFold } from './tubeMap/fold'
import { copiesRunOn, copyKind, joinedCopies, unrolled } from './tubeMap/unroll'
import { ownStrand, strandSides } from './util/geometry'
import { pushTo } from './util/groups.ts'

import type { GraphGap } from './gfa/departures'
import type { DepartureTable } from './gfa/graphTables'
import type { FoldStep, GraphSpec, TransformStep } from './grammar/spec'
import type { Graph, GraphEdge, GraphNode, GraphPath } from './types'

type Strand = '+' | '-'

const flip = (strand: Strand): Strand => (strand === '+' ? '-' : '+')

const statedStrands = (edge: GraphEdge) => ({
  from: edge.fromStrand ?? ownStrand(edge.from),
  to: edge.toStrand ?? ownStrand(edge.to),
})

function unregionedSpan(graph: Graph) {
  const backbone = graph.nodes.filter(isBackbone)
  return backbone.length
    ? backboneSpan(backbone)
    : graph.nodes.reduce((bp, n) => bp + n.length, 0)
}

function spanBp(graph: Graph, spec: GraphSpec) {
  const region = spec.data?.region ? parseRegion(spec.data.region) : undefined
  return region ? region.end - region.start : unregionedSpan(graph)
}

// what a fold to `auto` folds under in a figure of `bp`
export const figureFoldBp = (bp: number, spec: GraphSpec) =>
  Math.round((FOLD_PX * bp) / (spec.width ?? GRAPH_DEFAULTS.width))

export const autoFoldBp = (graph: Graph, spec: GraphSpec) =>
  figureFoldBp(spanBp(graph, spec), spec)

// The size of a site drawn too small to show at the spec's width
const smallSiteBp = (graph: Graph, spec: GraphSpec) =>
  (smallSitePx(NODE_PX) * spanBp(graph, spec)) /
  (spec.width ?? GRAPH_DEFAULTS.width)

const walksStayUnfolded = (graph: Graph, threshold: number) =>
  threshold < THREAD_FOLD_MIN_BP &&
  !graph.reads &&
  !!graph.paths?.some(path => path.nodeIds.length > 0)

const underThreadFold = (graph: Graph, threshold: FoldStep['threshold']) =>
  typeof threshold === 'number' &&
  threshold > 0 &&
  walksStayUnfolded(graph, threshold)

function folded(graph: Graph, spec: GraphSpec, step: FoldStep) {
  const threshold =
    step.threshold === 'auto' ? autoFoldBp(graph, spec) : step.threshold
  const cut = drawsBoxes(spec)
    ? undefined
    : foldedCut(graph, graph.reads ? 0 : threshold, {
        region: drawnRegion(spec),
        sites: step.sites,
        encoding: siteEncodingOf(spec.sites?.encoding),
      })
  const foldRefusal =
    cut?.foldRefusal ??
    (cut && underThreadFold(graph, step.threshold)
      ? `walks fold to threads from ${THREAD_FOLD_MIN_BP} bp, and its threshold is ${step.threshold} bp`
      : step.threshold === 0
        ? 'nothing is under a threshold of 0 bp'
        : undefined)
  const drawn = cut ? cut.graph : (specTubeMapFold(graph, spec)?.graph ?? graph)
  const autoFoldShortfall =
    cut && step.threshold === 'auto' && walksStayUnfolded(graph, threshold)
      ? `walks fold to threads from ${THREAD_FOLD_MIN_BP} bp, and 'auto' is ${threshold} bp at this figure's width over its region`
      : undefined
  return foldRefusal !== undefined
    ? { ...drawn, foldRefusal }
    : autoFoldShortfall === undefined
      ? drawn
      : { ...drawn, autoFoldShortfall }
}

function stepStrands(graph: Graph) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const paths = graph.paths ?? []
  const visits = graph.pathVisits
  const at = visits
    ? stepVisits(visits, paths, id => byId.get(id)?.name)
    : undefined
  return paths.map((path, p) =>
    path.nodeIds.map((id, i): Strand => {
      const visit = at?.[p]?.[i] ?? -1
      return visits && visit >= 0 ? visits.strand(visit) : ownStrand(id)
    }),
  )
}

function joinedLinks(held: GraphEdge, edge: GraphEdge): GraphEdge {
  const pathIds = [
    ...new Set([...(held.pathIds ?? []), ...(edge.pathIds ?? [])]),
  ]
  const swapped = held.swapped ?? edge.swapped
  return {
    ...held,
    ...(swapped ? { swapped } : {}),
    ...(pathIds.length ? { pathIds } : {}),
    ...(held.passes !== undefined || edge.passes !== undefined
      ? { passes: (held.passes ?? 0) + (edge.passes ?? 0) }
      : {}),
    ...(edge.countsDrawn ? { countsDrawn: true } : {}),
  }
}

function passStarts(
  ids: readonly string[],
  strandAt: (i: number) => Strand,
  runOf: ReadonlyMap<string, { head: string; index: number }>,
) {
  return ids.flatMap((id, i) => {
    const run = runOf.get(id)
    const before = i > 0 ? runOf.get(ids[i - 1]!) : undefined
    const along = strandAt(i) === ownStrand(id) ? 1 : -1
    return run &&
      before?.head === run.head &&
      run.index - before.index === along
      ? []
      : [i]
  })
}

function chainBreaks(graph: Graph, strands: readonly Strand[][]) {
  const linkAt = new Map(
    graph.edges.map((edge, i) => {
      const stated = statedStrands(edge)
      return [linkKey(edge.from, stated.from, edge.to, stated.to), i] as const
    }),
  )
  const visits = new Map<string, number>()
  const crossings = new Int32Array(graph.edges.length)
  ;(graph.paths ?? []).forEach((path, p) => {
    path.nodeIds.forEach((id, i) => {
      visits.set(id, (visits.get(id) ?? 0) + 1)
      const from = path.nodeIds[i - 1]
      const link =
        from === undefined
          ? undefined
          : linkAt.get(linkKey(from, strands[p]![i - 1], id, strands[p]![i]))
      if (link !== undefined) {
        crossings[link]!++
      }
    })
  })
  const departures = graph.departures
  const stepOf = (j: number) => {
    const id = graph.nodes[departures?.steps[j] ?? -1]?.id
    return id === undefined
      ? undefined
      : {
          id,
          strand: departures?.reversed[j] ? flip(ownStrand(id)) : ownStrand(id),
        }
  }
  const brokenLinks = new Set(
    Array.from(departures?.breakAt ?? []).flatMap((at, k) => {
      const first = departures?.offsets[k] ?? 0
      const from = at > 0 ? stepOf(first + at - 1) : undefined
      const to = at > 0 ? stepOf(first + at) : undefined
      const link =
        from &&
        to &&
        linkAt.get(linkKey(from.id, from.strand, to.id, to.strand))
      return link === undefined ? [] : [link]
    }),
  )
  const backbone = new Set(graph.nodes.filter(isBackbone).map(node => node.id))
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  // a copy and what it lies beside stay two boxes, as do copies of two places
  const joinsCopies = (edge: GraphEdge) => {
    const from = byId.get(edge.from)
    const to = byId.get(edge.to)
    return (
      !from ||
      !to ||
      (copyKind(from) === copyKind(to) &&
        (copiesRunOn(from, to) || copiesRunOn(to, from)))
    )
  }
  const everyVisitCrosses = (edge: GraphEdge, i: number) =>
    crossings[i] === (visits.get(edge.from) ?? 0) &&
    crossings[i] === (visits.get(edge.to) ?? 0)
  const leavesReference = (edge: GraphEdge) =>
    backbone.has(edge.from) !== backbone.has(edge.to)
  return new Set(
    graph.edges.flatMap((edge, i) =>
      everyVisitCrosses(edge, i) &&
      !leavesReference(edge) &&
      joinsCopies(edge) &&
      !brokenLinks.has(i)
        ? []
        : [i],
    ),
  )
}

// The merge step: each of mergeRuns' chains one node, stepped once a pass
export function mergedChains(graph: Graph): Graph {
  const placeholders = new Set(
    graph.nodes.filter(node => node.placeholder).map(node => node.id),
  )
  const strands = stepStrands(graph)
  const { graph: merged, runs } = mergeRuns(
    graph,
    placeholders,
    chainBreaks(graph, strands),
  )
  const runOf = new Map(
    [...runs].flatMap(([head, members]) =>
      members.map((id, index) => [id, { head, index }] as const),
    ),
  )
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const namesHeld = (id: string) => {
    const held = byId.get(id)
    return held ? [held.name, ...(held.members ?? [])] : []
  }
  const nodes = merged.nodes.map(node => {
    const run = runs.get(node.id)
    return run
      ? {
          ...byId.get(node.id),
          ...node,
          members: [...new Set(run.flatMap(namesHeld))],
          ...(byId.get(node.id)?.copyOf
            ? { copyOf: joinedCopies(run.flatMap(id => byId.get(id) ?? [])) }
            : {}),
        }
      : byId.get(node.id)!
  })
  const sides = graph.edges.map(strandSides)
  const edges = new Map<string, GraphEdge>()
  graph.edges.forEach((edge, i) => {
    const side = sides[i]!
    const a = runOf.get(edge.from)
    const b = runOf.get(edge.to)
    const join =
      !!a &&
      a.head === b?.head &&
      b.index === a.index + 1 &&
      side.from === 'end' &&
      side.to === 'start'
    const from = a?.head ?? edge.from
    const to = b?.head ?? edge.to
    const key = `${from}|${side.from}>${to}|${side.to}`
    const held = edges.get(key)
    if (!join) {
      edges.set(
        key,
        held
          ? joinedLinks(held, edge)
          : {
              ...edge,
              from,
              to,
              fromStrand:
                side.from === 'start' ? flip(ownStrand(from)) : ownStrand(from),
              toStrand: side.to === 'end' ? flip(ownStrand(to)) : ownStrand(to),
            },
      )
    }
  })
  const visits = graph.pathVisits
  const at = visits
    ? stepVisits(visits, graph.paths ?? [], id => byId.get(id)?.name)
    : undefined
  const headOf = (id: string) => runOf.get(id)?.head ?? id
  const kept = (graph.paths ?? []).map((path, p) =>
    passStarts(path.nodeIds, i => strands[p]![i]!, runOf),
  )
  const paths = (graph.paths ?? []).map((path, p): GraphPath => {
    const steps = kept[p]!
    const refStarts = path.refStarts
    return {
      ...path,
      nodeIds: steps.map(i => headOf(path.nodeIds[i]!)),
      ...(refStarts
        ? { refStarts: Float64Array.from(steps, i => refStarts[i]!) }
        : {}),
    }
  })
  const pathVisits =
    visits && at && mergedVisits(visits, graph, kept, at, runOf)
  const gaps = graph.gaps?.map((gap): GraphGap => ({
    ...gap,
    segments: gap.segments.map(segment => {
      const steps = passStarts(
        segment.nodes,
        i =>
          segment.reversed[i]
            ? flip(ownStrand(segment.nodes[i]!))
            : ownStrand(segment.nodes[i]!),
        runOf,
      )
      return {
        ...segment,
        nodes: steps.map(i => headOf(segment.nodes[i]!)),
        reversed: steps.map(i => segment.reversed[i]!),
      }
    }),
  }))
  const threadEvents = graph.threadEvents?.map(event => ({
    ...event,
    nodeIds: [...new Set(event.nodeIds.map(headOf))],
    from: event.from === undefined ? undefined : headOf(event.from),
    to: event.to === undefined ? undefined : headOf(event.to),
  }))
  return runs.size === 0
    ? graph
    : {
        ...graph,
        nodes,
        edges: [...edges.values()],
        ...(graph.paths ? { paths } : {}),
        ...(threadEvents ? { threadEvents } : {}),
        ...(pathVisits ? { pathVisits } : {}),
        ...(gaps ? { gaps } : {}),
        ...(graph.departures
          ? {
              departures: mergedDepartures(
                graph.departures,
                graph.nodes,
                nodes,
                runOf,
              ),
            }
          : {}),
      }
}

function mergedDepartures(
  table: DepartureTable,
  before: readonly GraphNode[],
  after: readonly GraphNode[],
  runOf: ReadonlyMap<string, { head: string; index: number }>,
): DepartureTable {
  const indexAfter = new Map(after.map((node, i) => [node.id, i]))
  const stepIds = Array.from(table.steps, index => before[index]?.id ?? '')
  const kept = table.names.map((_, k) => {
    const first = table.offsets[k]!
    const ids = stepIds.slice(first, table.offsets[k + 1])
    return passStarts(
      ids,
      i =>
        table.reversed[first + i]
          ? flip(ownStrand(ids[i]!))
          : ownStrand(ids[i]!),
      runOf,
    ).map(i => first + i)
  })
  const steps = kept.flat()
  const offsets = [0]
  for (const held of kept) {
    offsets.push(offsets.at(-1)! + held.length)
  }
  const breakAt = table.breakAt
  return {
    ...table,
    offsets: Int32Array.from(offsets),
    steps: Int32Array.from(steps, j => {
      const id = stepIds[j]!
      return indexAfter.get(runOf.get(id)?.head ?? id) ?? -1
    }),
    reversed: Uint8Array.from(steps, j => table.reversed[j]!),
    ...(breakAt
      ? {
          breakAt: Int32Array.from(breakAt, (at, k) =>
            at < 0
              ? at
              : kept[k]!.filter(j => j < table.offsets[k]! + at).length,
          ),
        }
      : {}),
  }
}

function mergedVisits(
  visits: PathVisits,
  graph: Graph,
  kept: readonly number[][],
  at: readonly Int32Array[],
  runOf: ReadonlyMap<string, { head: string; index: number }>,
) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const inRun = new Set(
    [...runOf.keys()].flatMap(id => byId.get(id)?.name ?? []),
  )
  const builder = new PathVisitsBuilder()
  visits.segments.forEach((segment, s) => {
    if (!inRun.has(segment)) {
      const slot = builder.declare(segment)
      for (let i = visits.offsets[s]!; i < visits.offsets[s + 1]!; i++) {
        const p = visits.path[i]!
        builder.addAt(
          slot,
          builder.pathOf(visits.paths[p]!, visits.samples[p]!),
          visits.start[i]!,
          visits.reversed[i] === 1,
        )
      }
    }
  })
  ;(graph.paths ?? []).forEach((path, p) => {
    for (const i of kept[p]!) {
      const id = path.nodeIds[i]!
      const run = runOf.get(id)
      const visit = at[p]![i]!
      if (run && visit >= 0) {
        const along = visits.strand(visit) === ownStrand(id)
        const head = byId.get(run.head)!
        const strand = along ? ownStrand(head.id) : flip(ownStrand(head.id))
        builder.add(
          head.name,
          visits.paths[visits.path[visit]!]!,
          visits.samples[visits.path[visit]!]!,
          visits.start[visit]!,
          strand === '-',
        )
      }
    }
  })
  return builder.build()
}

// The unstrand step: walks read forward, one reading most of its bp reversed
// turned round, and links joined end to start in the order the first walk
// takes them, so links that differed by strand alone are one
export function unstranded(graph: Graph): Graph {
  const byId = new Map(graph.nodes.map(node => [node.id, node]))
  const lengthOf = (id: string) => byId.get(id)?.length ?? 0
  const paths = graph.paths ?? []
  const strands = stepStrands(graph)
  const turned = paths.map(
    (path, p) =>
      path.nodeIds.reduce(
        (bp, id, i) =>
          bp + (strands[p]![i] === ownStrand(id) ? -1 : 1) * lengthOf(id),
        0,
      ) > 0,
  )
  const linkAt = new Map(
    graph.edges.map((edge, i) => {
      const stated = statedStrands(edge)
      return [linkKey(edge.from, stated.from, edge.to, stated.to), i] as const
    }),
  )
  const walkedWay = new Map<number, { from: string; to: string }>()
  paths.forEach((path, p) => {
    path.nodeIds.forEach((to, i) => {
      const from = path.nodeIds[i - 1]
      const ei =
        from === undefined
          ? undefined
          : linkAt.get(linkKey(from, strands[p]![i - 1], to, strands[p]![i]))
      if (ei !== undefined && !walkedWay.has(ei)) {
        walkedWay.set(
          ei,
          turned[p] ? { from: to, to: from! } : { from: from!, to },
        )
      }
    })
  })
  const edges = new Map<string, GraphEdge>()
  graph.edges.forEach((edge, i) => {
    const stated = statedStrands(edge)
    const reversed =
      stated.from !== ownStrand(edge.from) && stated.to !== ownStrand(edge.to)
    const way =
      walkedWay.get(i) ??
      (reversed
        ? { from: edge.to, to: edge.from }
        : { from: edge.from, to: edge.to })
    const key = linkKey(
      way.from,
      ownStrand(way.from),
      way.to,
      ownStrand(way.to),
    )
    const held = edges.get(key)
    edges.set(
      key,
      held
        ? joinedLinks(held, edge)
        : {
            ...edge,
            ...way,
            fromStrand: ownStrand(way.from),
            toStrand: ownStrand(way.to),
          },
    )
  })
  const turnedWalks = new Set(
    paths.flatMap((path, p) => (turned[p] ? [pathOrigin(path.name).name] : [])),
  )
  const visits = graph.pathVisits
  return withSwapsShared({
    ...graph,
    // with every walk read forward none reads a node against the reference
    nodes: graph.nodes.map(({ walkedAgainstBy: _, ...node }) => node),
    edges: [...edges.values()],
    ...(graph.paths
      ? {
          paths: paths.map((path, p) => (turned[p] ? turnedPath(path) : path)),
        }
      : {}),
    ...(visits
      ? {
          pathVisits: new PathVisits({
            segments: visits.segments,
            offsets: visits.offsets,
            path: visits.path,
            start: turnedVisitStarts(
              visits,
              paths,
              turned,
              stepVisits(visits, paths, id => byId.get(id)?.name),
            ),
            reversed: new Uint8Array(visits.reversed.length),
            paths: visits.paths,
            samples: visits.samples,
          }),
        }
      : {}),
    ...(graph.gaps
      ? {
          gaps: graph.gaps.map((gap): GraphGap => {
            const isTurned = turnedWalks.has(pathOrigin(gap.name).name)
            return {
              ...gap,
              ...(isTurned ? { readsFromEnd: true } : {}),
              segments: gap.segments.map(segment => ({
                ...segment,
                nodes: isTurned ? segment.nodes.toReversed() : segment.nodes,
                reversed: segment.reversed.map(() => false),
              })),
            }
          }),
        }
      : {}),
  })
}

function turnedPath(path: GraphPath): GraphPath {
  const { nodeIds, refStarts } = path
  return {
    ...path,
    nodeIds: nodeIds.toReversed(),
    ...(refStarts ? { refStarts: refStarts.slice().reverse() } : {}),
    readsFromEnd: true,
  }
}

// stepVisits hands a node's visits to a record's steps in the order filed
function turnedVisitStarts(
  visits: PathVisits,
  paths: readonly GraphPath[],
  turned: readonly boolean[],
  visitOf: readonly Int32Array[],
) {
  const start = visits.start.slice()
  paths.forEach((path, p) => {
    const visitsTo = new Map<string, number[]>()
    path.nodeIds.forEach((id, i) => {
      const visit = visitOf[p]?.[i] ?? -1
      if (turned[p] && visit >= 0) {
        pushTo(visitsTo, id, visit)
      }
    })
    for (const own of visitsTo.values()) {
      own.forEach((visit, k) => {
        start[visit] = visits.start[own[own.length - 1 - k]!]!
      })
    }
  })
  return start
}

// The region a spec asks for, with the bp it states to keep past each end
function drawnRegion({ data }: GraphSpec) {
  const region = data?.region ? parseRegion(data.region) : undefined
  const context = data?.context ?? 0
  return (
    region && {
      ...region,
      start: region.start - context,
      end: region.end + context,
    }
  )
}

const drawsBoxes = (spec: GraphSpec) =>
  BOX_MODES.some(mode => mode === spec.layout?.mode)

const hasCopies = (graph: Graph) => graph.nodes.some(node => node.copyOf)

// A tube map draws the order itself
export const withSwaps = (graph: Graph, spec: GraphSpec) =>
  drawsBoxes(spec) ? graph : withWalkedSwaps(graph)

// A tube map merges at layout, in tubemap-core, which would join a copy to
// what it lies beside, so an unrolled graph merges here
const stepOf = (graph: Graph, spec: GraphSpec, step: TransformStep) =>
  step.type === 'fold'
    ? folded(graph, spec, step)
    : step.type === 'merge'
      ? drawsBoxes(spec) && !hasCopies(graph)
        ? graph
        : mergedChains(graph)
      : step.type === 'unroll'
        ? drawsBoxes(spec)
          ? unrolled(graph)
          : graph
        : unstranded(withSwaps(graph, spec))

/**
 * The graph a spec's `transform` makes of a loaded one: a tube map's walks
 * unrolled, the fold to threads, or a tube map's fold under its modes, the merge
 * of chains and the drop of strand, in that order. Blocks its walks read in
 * swapped order are marked with or without a fold
 *
 * @category Figures
 */
export function transformedGraph(graph: Graph, spec: GraphSpec) {
  const steps = spec.transform ?? []
  // a fold reads the cut whole and ends its own drawing at the edge
  const read =
    drawsBoxes(spec) || steps.some(step => step.type === 'fold')
      ? graph
      : cutAtRegion(graph, drawnRegion(spec), {
          smallBp: smallSiteBp(graph, spec),
        })
  const drawn = steps.reduce<Graph>(
    (before, step) => stepOf(before, spec, step),
    read,
  )
  // a drop of strand has marked them already: after it, an inversion of two
  // blocks is read as their swap
  return steps.some(step => step.type === 'unstrand')
    ? drawn
    : withSwaps(drawn, spec)
}
