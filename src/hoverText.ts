import { bpReadout, hollowHoverText } from '@gmod/gfa-tabix/text'

import { hollowWalkOf } from './abridgedKey'
import { isBackbone, isWindowExit } from './anchoredNodes'
import {
  formatBpSpan,
  groupDigits,
  openSkipText,
  roundDepth,
} from './graphLabels'
import { paddedFeet } from './layout/replacementFeet'
import { panSNHaplotype } from './pansn'
import { sampleContigLabel } from './reference'
import { weakMemo } from './util/weakMemo'

import type { KeyMedium } from './abridgedKey'
import type { DeletionEdge } from './deletionEdges'
import type { DeletionRoutes } from './layout/deletionRoutes'
import type { PaddedFoot } from './layout/replacementFeet'
import type { TurnedStretch } from './turnedStretches'
import type { Graph, GraphEdge, GraphNode } from './types'
import type { AbridgedCut } from '@gmod/gfa-tabix'

// A span as a reader states one: 1-based and inclusive, the way a node's own
// location reads, so a deletion and the nodes around it can be compared.
export function regionLabel(loc: {
  refName: string
  start: number
  end: number
}) {
  return `${loc.refName}:${groupDigits(loc.start + 1)}-${groupDigits(loc.end)}`
}

// What a hovered edge says. A deletion edge is the one link that means
// something on its own — the backbone it skips is sequence some haplotype does
// not carry — so it says how much and where rather than naming its endpoints.
// One over either of two blocks that every haplotype on it reads in swapped order
// says that in `swap`, since they carry what it passes over.
// One that turns a stretch of the reference, `turn` as turnedStretch gives it,
// is an inversion's, and says the same of what it turns beside its ends.
// Any other edge names its two ends as the graph joins them, which needs the
// node's name rather than its id, strand and all. A link with
// `ownNotInGraph` says, in `notInGraph`, whose own sequence there the graph
// leaves out, and how much.
export function edgeHoverText(
  edge: GraphEdge,
  skip: DeletionEdge | PaddedFoot | undefined,
  nameOf: (id: string) => string = id => id,
  endOf: (id: string, strand: string, side: 'from' | 'to') => string = (
    id,
    strand,
  ) => `${nameOf(id)}${strand}`,
  turn?: TurnedStretch,
) {
  const { swapped } = edge
  if (skip && swapped && !swapped.shared) {
    const { refName, start, middle, end } = swapped
    const first = skip.start < middle && skip.end <= (middle + end) / 2
    const [own, other] = first
      ? [
          { refName, start, end: middle },
          { refName, start: middle, end },
        ]
      : [
          { refName, start: middle, end },
          { refName, start, end: middle },
        ]
    return {
      swap: {
        bp: `${groupDigits(own.end - own.start)} bp`,
        other: `${groupDigits(other.end - other.start)} bp`,
        first,
        where: regionLabel(own),
      },
    }
  }
  return skip
    ? {
        deletion:
          'sameStretch' in skip && !skip.sameStretch
            ? {}
            : {
                bp: `${groupDigits(skip.end - skip.start)} bp`,
                where: skip.startUnstated ? undefined : regionLabel(skip),
              },
      }
    : {
        ends: `${endOf(edge.from, edge.fromStrand ?? '', 'from')} → ${endOf(edge.to, edge.toStrand ?? '', 'to')}`,
        inversion: turn && {
          bp: `${groupDigits(turn.end - turn.start)} bp`,
          where: turn.startUnstated ? undefined : regionLabel(turn),
        },
        notInGraph: edge.ownNotInGraph?.length
          ? edge.ownNotInGraph.map(notInGraphText)
          : undefined,
      }
}

/**
 * What a hover says of a haplotype's own sequence a link crosses that the
 * graph leaves out, as a link's `ownNotInGraph` states it: `HG01123#1: 167 kb
 * of its sequence here is not in the graph`
 *
 * @category Drawing to a canvas
 */
export const notInGraphText = ({
  haplotype,
  bp,
}: {
  haplotype: string
  bp: number
}) => `${haplotype}: ${bpReadout(bp)} of its sequence here is not in the graph`

// The name a hover gives a node: none for sequence a fold made of the
// haplotypes' own, whose name the fold wrote from where it lies and its size
// and no file holds, so it goes by its length alone
export function nodeHoverName(
  graph: Pick<Graph, 'threadFold'> | undefined,
  node: GraphNode,
) {
  return graph?.threadFold && !isBackbone(node) ? undefined : node.name
}

/**
 * A node's depth as a hover states it, `depth 2.5`, rounded as the key rounds
 * it; none where the file states no depth, whose nodes' depth is a default
 *
 * @category Drawing to a canvas
 */
export const nodeDepthText = (
  graph: Pick<Graph, 'depthStated'> | undefined,
  node: Pick<GraphNode, 'depth'>,
) =>
  graph?.depthStated
    ? `depth ${groupDigits(roundDepth(node.depth))}`
    : undefined

/**
 * Where a node lies on its contig, for a hover to print or a link to open:
 * none where nothing anchors it, or where the walk that places it states no
 * start (a W line's `*`), whose `stable.start` counts bp along that walk
 *
 * @category Loading a graph
 */
export const statedLocus = (node: Pick<GraphNode, 'stable' | 'length'>) =>
  node.stable && !node.stable.startUnstated
    ? {
        refName: node.stable.refName,
        start: node.stable.start,
        end: node.stable.start + node.length,
      }
    : undefined

const readExtentCache = weakMemo<
  readonly GraphNode[],
  { start: number; end: number } | undefined
>()

function readExtent(nodes: readonly GraphNode[]) {
  return readExtentCache(nodes, [], () =>
    nodes.reduce<{ start: number; end: number } | undefined>(
      (extent, node) =>
        isBackbone(node)
          ? {
              start: Math.min(extent?.start ?? Infinity, node.stable.start),
              end: Math.max(
                extent?.end ?? -Infinity,
                node.stable.start + node.length,
              ),
            }
          : extent,
      undefined,
    ),
  )
}

export function readEdgeSides(
  graph: Pick<Graph, 'threadFold' | 'nodes'> | undefined,
  node: GraphNode,
) {
  const extent =
    graph?.threadFold && isBackbone(node) ? readExtent(graph.nodes) : undefined
  return extent && isBackbone(node)
    ? {
        start: node.stable.start <= extent.start,
        end: node.stable.start + node.length >= extent.end,
      }
    : { start: false, end: false }
}

// A node's length as a hover states it: the range of its alleles' own lengths
// where the node stands for several, as its label gives it, and the reference
// it skips where it is a deletion that runs past the window, which has none
export function nodeLengthText(
  node: Pick<
    GraphNode,
    'length' | 'lengthSpan' | 'continuesPastRead' | 'replaces'
  >,
) {
  if (isWindowExit(node) && node.replaces) {
    return openSkipText(node.replaces.end - node.replaces.start)
  }
  return node.lengthSpan && node.lengthSpan.least < node.lengthSpan.most
    ? formatBpSpan(node.lengthSpan.least, node.lengthSpan.most)
    : `${groupDigits(node.length)} bp`
}

// A link's end as a hover states it: the node's name and strand; on a fold,
// where on the reference the link meets a reference node, or that it lies left
// or right of the view where the node runs on past the read, and the length of
// any other node
export function nodeEndLabel(
  graph: Pick<Graph, 'threadFold' | 'nodes'> | undefined,
  node: GraphNode,
  strand: string,
  side: 'from' | 'to' = 'from',
) {
  const open = readEdgeSides(graph, node)
  const atStart = (side === 'from') === (strand === '-')
  const where =
    isBackbone(node) &&
    !node.stable.startUnstated &&
    sampleContigLabel(node.stable.refName)
  const reference = graph?.nodes.find(isBackbone)?.stable
  return !graph?.threadFold
    ? `${node.name}${strand}`
    : isBackbone(node) && where
      ? atStart
        ? open.start
          ? `${where}, left of the view`
          : `${where}:${groupDigits(node.stable.start + 1)}`
        : open.end
          ? `${where}, right of the view`
          : `${where}:${groupDigits(node.stable.start + node.length)}`
      : isWindowExit(node) &&
          node.replaces &&
          reference &&
          !reference.startUnstated
        ? // where its haplotypes meet the reference again, past the window
          `${sampleContigLabel(reference.refName)}:${groupDigits(side === 'to' ? node.replaces.end + 1 : node.replaces.start)}, outside the region`
        : nodeLengthText(node)
}

// Where on the reference an allele lies, as a hover states it: the stretch
// it stands in place of, or the two bases it lies between, as where it does not
// `replace` what lies between them
export function replacedStretchText(
  reference: string,
  { start, end }: { start: number; end: number },
  replaces = true,
) {
  return end > start && replaces
    ? `in place of ${reference}:${groupDigits(start + 1)}-${groupDigits(end)}`
    : `between ${reference}:${groupDigits(start)} and ${groupDigits(end + 1)}`
}

export const placeholderWalk = (node: GraphNode) =>
  node.placeholder ? (node.stable?.refName ?? node.name) : undefined

/**
 * A hollow node's hover in the reader's words for its walk among the cut's
 * `abridged.walks`: `not read yet`, `not read, to make room for the others`,
 * `too large to read in this region` or `sequence could not be read` by the
 * walk's `status`, and `not read` under the `'print'` medium, which is what a
 * GFA file's length-only node and a figure take
 *
 * @category Haplotypes
 */
export function placeholderHoverText(
  node: GraphNode,
  abridged?: Pick<AbridgedCut, 'walks'>,
  medium: KeyMedium = 'app',
) {
  const walk = placeholderWalk(node)
  return walk === undefined
    ? undefined
    : hollowHoverText(
        panSNHaplotype(walk) ?? walk,
        node.length,
        hollowWalkOf(abridged, walk)?.status ?? 'loadable',
        medium,
      )
}

/**
 * What a box of an unrolled tube map copies, for its hover: `another copy of
 * GRCh38 chr6:31,980,001-31,985,000`, or `reversed copy of` it, and for a
 * stretch its walks read nowhere else `moved from` or `reversed from` it. It
 * gives the nodes' names where what it copies lies off the reference, and
 * `partly` before the place that most of a box of several comes from. Undefined
 * for any other node
 *
 * @category Haplotypes
 */
export function copyOfText({ copyOf }: Pick<GraphNode, 'copyOf'>) {
  if (!copyOf) {
    return undefined
  }
  const { names, refName, start, end, partly, reversed, moved } = copyOf
  const more = names.length > 1 ? ` and ${names.length - 1} more` : ''
  const what =
    refName !== undefined && start !== undefined && end !== undefined
      ? `${partly ? 'partly ' : ''}${regionLabel({ refName: sampleContigLabel(refName), start, end })}`
      : `${names[0]}${more}`
  return moved
    ? `${reversed ? 'reversed' : 'moved'} from ${what}`
    : `${reversed ? 'reversed' : 'another'} copy of ${what}`
}

const feetCache = weakMemo<Graph, ReadonlyMap<number, PaddedFoot>>()

// The skip a link is drawn as: the deletion it is, or a foot a force layout
// routed of a walk's run in place of longer reference
export function skipAt(
  graph: Graph,
  edgeIndex: number,
  deletions: readonly DeletionEdge[],
  routes: DeletionRoutes | undefined,
) {
  return (
    deletions.find(d => d.edgeIndex === edgeIndex) ??
    (routes?.[edgeIndex]
      ? feetCache(
          graph,
          [],
          () => new Map(paddedFeet(graph).map(foot => [foot.edgeIndex, foot])),
        ).get(edgeIndex)
      : undefined)
  )
}
