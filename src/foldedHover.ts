import { walksAgainstReference } from './againstReference'
import { isBackbone, isWindowExit } from './anchoredNodes'
import { departureOwnText } from './gfa/departures'
import { formatShare, groupDigits } from './graphLabels'
import { nodeLengthText, readEdgeSides, replacedStretchText } from './hoverText'
import { linkPasses } from './nodeWidths'
import { panSNContig, panSNSample } from './pansn'
import { eventsAtNode, haplotypeName } from './threadFold'
import { weakMemo } from './util/weakMemo'
import { walksThrough } from './walksThrough'

import type { ThreadEvent } from './threadFold'
import type { Graph, GraphEdge, GraphNode } from './types'
import type { LiftedWalk } from './walkHighlight'

// the most names a hover lists in a line
const HOVER_NAMES = 8

const haplotypes = (n: number) =>
  `${groupDigits(n)} ${n === 1 ? 'haplotype' : 'haplotypes'}`

const everyStepLoaded = (graph: Graph) =>
  !graph.paths?.some(path => path.abridgedSteps) &&
  !graph.nodes.some(node => node.placeholder)

const membersCache = weakMemo<Graph, ReadonlyMap<string, readonly string[]>>()

const membersOf = (graph: Graph) =>
  membersCache(
    graph,
    [],
    () =>
      new Map(
        (graph.paths ?? []).map(path => [
          path.name,
          path.members ?? [path.name],
        ]),
      ),
  )

const drawnCache = weakMemo<Graph, number>()

const haplotypesDrawn = (graph: Graph) =>
  drawnCache(graph, [], () =>
    graph.threadFold
      ? graph.threadFold.haplotypes
      : new Set([
          ...(graph.paths ?? [])
            .filter(path => path.nodeIds.length > 0)
            .flatMap(path => (path.members ?? [path.name]).map(haplotypeName)),
          ...graph.nodes.flatMap(node =>
            (node.departureVisits ?? []).map(visit =>
              haplotypeName(visit.path),
            ),
          ),
        ]).size,
  )

function shareOfDrawn(graph: Graph, walkers: number) {
  const drawn = haplotypesDrawn(graph)
  return drawn < 2 || walkers === 0 || !everyStepLoaded(graph)
    ? undefined
    : walkers >= drawn
      ? 'all of the haplotypes drawn'
      : `${formatShare(walkers, drawn)} of the ${groupDigits(drawn)} haplotypes drawn`
}

const linkWalkers = (graph: Graph, edge: GraphEdge) =>
  graph.threadFold
    ? linkPasses(edge)
    : new Set(
        (edge.pathIds ?? []).flatMap(name =>
          (membersOf(graph).get(name) ?? [name]).map(haplotypeName),
        ),
      ).size

/**
 * A node's share of the haplotypes drawn, as its hover states it under how
 * many walk it: `20% of the 60 haplotypes drawn`, or `all of the haplotypes
 * drawn`; none where a walk has steps the cut did not load, or where a fold can't
 * say who walks it (`GraphNode.countsDrawn`)
 *
 * @category Haplotypes
 */
export const nodeShareText = (graph: Graph, node: GraphNode) =>
  shareOfDrawn(graph, walkersOf(graph, node).size)

/**
 * A link's share of the haplotypes drawn, as its hover states it under what
 * it joins or skips: `20% of the 60 haplotypes drawn`, or `all of the haplotypes
 * drawn`; none where a walk has steps the cut did not load, or where a fold can't
 * say who takes it (`GraphEdge.countsDrawn`)
 *
 * @category Haplotypes
 */
export const linkShareText = (graph: Graph, edge: GraphEdge) =>
  edge.countsDrawn ? undefined : shareOfDrawn(graph, linkWalkers(graph, edge))

const referenceOf = (refName: string) =>
  `${panSNSample(refName)} ${panSNContig(refName)}`

// The head of a folded node's hover: its length and where it lies on the
// reference. A reference node at the first or last base the fold read states
// no length, and only where it runs to on the side the read did not stop at;
// a node off the reference states the two bases of it that it lies between
// where every haplotype that walks it leaves and rejoins the reference there
export function foldedNodeTitle(
  graph: Pick<Graph, 'threadFold' | 'nodes'>,
  node: GraphNode,
) {
  const length = nodeLengthText(node)
  const open = readEdgeSides(graph, node)
  const onReference = graph.nodes.find(isBackbone)
  return isBackbone(node) && !node.stable.startUnstated
    ? open.start && open.end
      ? `${referenceOf(node.stable.refName)}, starts left of the view and ends right of it`
      : open.start
        ? `${referenceOf(node.stable.refName)}, up to ${groupDigits(node.stable.start + node.length)}; starts left of the view`
        : open.end
          ? `${referenceOf(node.stable.refName)}, from ${groupDigits(node.stable.start + 1)}; ends right of the view`
          : `${length}, ${referenceOf(node.stable.refName)}:${groupDigits(node.stable.start + 1)}-${groupDigits(node.stable.start + node.length)}`
    : node.replaces && onReference && !onReference.stable.startUnstated
      ? isWindowExit(node)
        ? `${length} of ${referenceOf(onReference.stable.refName)}:${groupDigits(node.replaces.start + 1)}-${groupDigits(node.replaces.end)}, past the region's edge`
        : `${length}, ${replacedStretchText(referenceOf(onReference.stable.refName), node.replaces)}`
      : length
}

// Each length a collapsed site's haplotypes have, with how many have it, the
// most carried first
function siteLengthLines(node: GraphNode) {
  const lengths = (node.alleleLengths ?? []).toSorted(
    (a, b) => b.haplotypes - a.haplotypes || a.length - b.length,
  )
  const more = lengths.length - HOVER_NAMES
  return [
    ...lengths
      .slice(0, HOVER_NAMES)
      .map(
        ({ length, haplotypes: n }) =>
          `${groupDigits(length)} bp: ${haplotypes(n)}`,
      ),
    ...(more > 0
      ? [`and ${groupDigits(more)} more ${more === 1 ? 'length' : 'lengths'}`]
      : []),
  ]
}

// The haplotypes that walk a node: those a fold names on it, or on a graph
// drawn unfolded every walk walksThrough finds there, its fragments' steps
// and its departures' own, a bundled route counted as the walks it stands for.
// Empty where a fold can't say
function walkersOf(graph: Graph, node: GraphNode): ReadonlySet<string> {
  if (node.walkedBy) {
    return new Set(node.walkedBy)
  }
  if (node.countsDrawn) {
    return new Set()
  }
  return new Set(
    walksThrough(graph, node).flatMap(({ name }) =>
      (membersOf(graph).get(name) ?? [name]).map(haplotypeName),
    ),
  )
}

// The lines under a folded node's head: how many haplotypes walk it and
// their share of those drawn, each length a collapsed site's have, then
// who: those of them that run through it opposite to the reference, by name
// and how many, and the rest by name, and how many more. None where a fold can't
// say who walks it
export function foldedNodeLines(graph: Graph, node: GraphNode) {
  if (node.countsDrawn) {
    return []
  }
  const walkers = walkersOf(graph, node)
  const reference = graph.referencePath
    ? haplotypeName(graph.referencePath)
    : 'the reference'
  const against = [
    ...new Set(
      (walksAgainstReference(graph).get(node.id) ?? []).map(haplotypeName),
    ),
  ].filter(name => walkers.has(name))
  const opposite = new Set(against)
  const rest = [...walkers].filter(name => !opposite.has(name)).toSorted()
  const listed = (names: readonly string[]) =>
    names.length > HOVER_NAMES
      ? `${names.slice(0, HOVER_NAMES).join(', ')} and ${groupDigits(names.length - HOVER_NAMES)} more`
      : names.join(', ')
  const more = rest.length - HOVER_NAMES
  // those that skip all that is drawn are none of the haplotypes drawn
  const share =
    isWindowExit(node) && node.continuesPastRead === 'both'
      ? undefined
      : shareOfDrawn(graph, walkers.size)
  const across = node.drawnAcrossBy?.length ?? 0
  return [
    haplotypes(walkers.size),
    ...(share ? [share] : []),
    ...(across > 0
      ? [
          `${groupDigits(across)} more ${across === 1 ? 'is' : 'are'} drawn through this but ${across === 1 ? 'skips' : 'skip'} it, up to a gap in ${reference}`,
        ]
      : []),
    ...siteLengthLines(node),
    ...(against.length > 0
      ? [
          `${haplotypes(against.length)} ${against.length === 1 ? 'runs' : 'run'} through this opposite to ${reference}: ${listed(against)}`,
          ...(rest.length > 0
            ? [
                `${haplotypes(rest.length)} ${rest.length === 1 ? 'runs' : 'run'} through this as ${reference} does: ${listed(rest)}`,
              ]
            : []),
        ]
      : [
          ...(rest.length > 0 ? [rest.slice(0, HOVER_NAMES).join(', ')] : []),
          ...(more > 0
            ? [
                `and ${groupDigits(more)} more ${more === 1 ? 'haplotype' : 'haplotypes'}`,
              ]
            : []),
        ]),
  ]
}

interface EventPlaces {
  // the labels of the events a node is drawn for
  nodes: ReadonlyMap<string, readonly string[]>
  // those of the events the graph draws no node or link for, on the nodes at
  // their breakpoints
  breakpoints: ReadonlyMap<string, readonly string[]>
  // those of the events a link is drawn for, by its index
  links: ReadonlyMap<number, readonly string[]>
}

const placesCache = weakMemo<Pick<Graph, 'edges'>, EventPlaces>()

const added = <K>(map: Map<K, string[]>, key: K, line: string) => {
  const lines = map.get(key) ?? []
  if (!lines.includes(line)) {
    map.set(key, [...lines, line])
  }
}

// Where a hover finds each of a fold's events: on the nodes it is drawn as;
// else, as for a skip, on each link its threads take straight from one of
// its breakpoints to the other, whichever way the link is written; else on
// the nodes at its breakpoints, as for a branch that continues past the
// window or a skip beside an inversion, whose threads leave its first
// breakpoint for the far end of the stretch they turn. A branch with no
// breakpoint in the graph, as a walk's end, is in no hover.
const eventPlaces = (
  graph: Pick<Graph, 'edges'>,
  events: readonly ThreadEvent[],
): EventPlaces =>
  placesCache(graph, [events], () => {
    const between = new Map<string, number[]>()
    graph.edges.forEach((edge, i) => {
      for (const key of new Set([
        `${edge.from}\t${edge.to}`,
        `${edge.to}\t${edge.from}`,
      ])) {
        between.set(key, [...(between.get(key) ?? []), i])
      }
    })
    const nodes = new Map<string, string[]>()
    const breakpoints = new Map<string, string[]>()
    const links = new Map<number, string[]>()
    for (const event of events) {
      const skips =
        event.anchored && event.from !== undefined && event.to !== undefined
          ? (between.get(`${event.from}\t${event.to}`) ?? [])
          : []
      if (event.nodeIds.length > 0) {
        for (const id of event.nodeIds) {
          added(nodes, id, event.label)
        }
      } else if (skips.length > 0) {
        for (const i of skips) {
          added(links, i, event.label)
        }
      } else {
        for (const end of new Set([event.from, event.to])) {
          if (end !== undefined) {
            added(breakpoints, end, `breakpoint: ${event.label}`)
          }
        }
      }
    }
    return { nodes, breakpoints, links }
  })

// Whether every haplotype carrying `event`, an inversion, is one the hover of
// reference node `nodeId` names as running through it opposite to the
// reference (foldedNodeLines)
function namedOpposite(graph: Graph, nodeId: string, event: ThreadEvent) {
  const opposite = new Set(
    (walksAgainstReference(graph).get(nodeId) ?? []).map(haplotypeName),
  )
  return (
    event.kind === 'inversion' &&
    event.paths.length > 0 &&
    event.paths.every(path =>
      (membersOf(graph).get(path) ?? [path]).every(walk =>
        opposite.has(haplotypeName(walk)),
      ),
    )
  )
}

/**
 * The labels of the fold events a node is drawn for, `adds 4.9 kb, 306
 * haplotypes`; then, as `breakpoint: skips 86 kb, 2 haplotypes`, those of the
 * events the graph draws no node or link for whose breakpoint it is, as a branch
 * that continues past the window. `events` are the fold's of `graph`. A label
 * carried by more than one is given once. An inversion whose every carrier the
 * node's hover names as running through it opposite to the reference has no line:
 * that one counts them, by name and among the haplotypes that walk the node, where
 * the inversion's own would count them again among those whose walk crosses its
 * site
 *
 * @category Haplotypes
 */
export const nodeEventLines = (
  graph: Graph,
  events: readonly ThreadEvent[] | undefined,
  nodeId: string,
): readonly string[] => {
  const places = events && eventPlaces(graph, events)
  const drawn = eventsAtNode(events ?? [], nodeId)
  return [
    ...(places?.nodes.get(nodeId) ?? []).filter(label =>
      drawn.some(
        event => event.label === label && !namedOpposite(graph, nodeId, event),
      ),
    ),
    ...(places?.breakpoints.get(nodeId) ?? []),
  ]
}

/**
 * The fold events the link at `edgeIndex` is drawn for, as `nodeEventLines`
 * words a node's: a skip's, on the link its threads take past what they leave
 * out, or its swap's (rearrangements.ts withSwapsWorded)
 *
 * @category Haplotypes
 */
export const linkEventLines = (
  graph: Pick<Graph, 'edges'>,
  events: readonly ThreadEvent[] | undefined,
  edgeIndex: number,
): readonly string[] =>
  (events && eventPlaces(graph, events).links.get(edgeIndex)) ?? []

const pieceGapLine = (bp: number, walk: string, nBp?: number) =>
  nBp
    ? `${haplotypeName(walk)}: ${departureOwnText({ ownBp: bp, missingBp: bp, nBp }, undefined, 0)}`
    : `${groupDigits(bp)} bp of ${haplotypeName(walk)}'s contig is not in the graph here`

// Where a piece of a walk lifted alone (walkPieces.ts) ends at `nodeId` and its
// contig goes on past bp the graph lacks, or starts at it after such bp: a
// line saying how much, as the departure there states it (missingPast). The
// contig's bp elsewhere in the graph, and a gap no departure states, have none
export function pieceGapLines(
  graph: Pick<Graph, 'paths'>,
  walks: readonly Pick<LiftedWalk, 'name' | 'contigScale'>[],
  nodeId: string,
) {
  const pieces = new Map(
    walks.flatMap(({ name, contigScale }) =>
      contigScale ? [[name, contigScale.walk] as const] : [],
    ),
  )
  return pieces.size < 2
    ? []
    : (graph.paths ?? []).flatMap(path => {
        const walk = pieces.get(path.name)
        const missing =
          walk === undefined ? undefined : path.memberMissing?.[walk]
        if (walk === undefined || !missing) {
          return []
        }
        const ids = path.readsFromEnd ? path.nodeIds.toReversed() : path.nodeIds
        return [
          ...(missing.before && ids[0] === nodeId
            ? [pieceGapLine(missing.before, walk, missing.nBefore)]
            : []),
          ...(missing.after && ids.at(-1) === nodeId
            ? [pieceGapLine(missing.after, walk, missing.nAfter)]
            : []),
        ]
      })
}
