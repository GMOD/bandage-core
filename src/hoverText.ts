import { bpReadout, hollowHoverText } from '@gmod/gfa-tabix/text'

import { hollowWalkOf } from './abridgedKey'
import { isBackbone } from './anchoredNodes'
import { formatBpSpan, groupDigits, roundDepth } from './graphLabels'
import { paddedFeet } from './layout/replacementFeet'
import { panSNHaplotype } from './pansn'
import { sampleContigLabel } from './reference'
import { weakMemo } from './util/weakMemo'

import type { KeyMedium } from './abridgedKey'
import type { DeletionEdge } from './deletionEdges'
import type { DeletionRoutes } from './layout/deletionRoutes'
import type { PaddedFoot } from './layout/replacementFeet'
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
// Any other edge names its two ends as the graph joins them, which needs the
// node's name rather than its id, strand and all.
export function edgeHoverText(
  edge: GraphEdge,
  skip: DeletionEdge | PaddedFoot | undefined,
  nameOf: (id: string) => string = id => id,
  endOf: (id: string, strand: string, side: 'from' | 'to') => string = (
    id,
    strand,
  ) => `${nameOf(id)}${strand}`,
) {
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
      }
}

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
// where the node stands for several, as its label gives it
export function nodeLengthText(node: Pick<GraphNode, 'length' | 'lengthSpan'>) {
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
      : nodeLengthText(node)
}

// Where on the reference an allele lies, as a hover states it: the stretch
// it stands in place of, or the two bases it lies between
export function replacedStretchText(
  reference: string,
  { start, end }: { start: number; end: number },
) {
  return end > start
    ? `in place of ${reference}:${groupDigits(start + 1)}-${groupDigits(end)}`
    : `between ${reference}:${groupDigits(start)} and ${groupDigits(start + 1)}`
}

// The walk a hollow node stands in for, which a Load could read; none for a
// stretch the file holds no step of
export const placeholderWalk = (node: GraphNode) =>
  node.placeholder && !node.notInFile
    ? (node.stable?.refName ?? node.name)
    : undefined

const NOT_IN_FILE_LISTED = 3

/**
 * What a hover says of a node a thread fold drew for, or folded with, the
 * stretch of a haplotype's contig between two joined walk records: each
 * haplotype's stretch, its length and that the file holds no step of it,
 * `HG01123#1: 167 kb here, left out of graph`, or, where the file holds part of
 * it, both to the bp, which rounded could read the same, `HG00128#2: 33,782
 * bp here, 14,378 bp of it left out of graph`; three, and how many more.
 * Undefined for any other node, and for one whose stretches the file holds
 * all of. A hollow node's whole hover (placeholderHoverText); a host adds it
 * to any other node's
 *
 * @category Haplotypes
 */
export function notInFileText(node: GraphNode) {
  const stretches = (node.notInFile ?? []).filter(s => s.missingBp > 0)
  const listed = stretches
    .slice(0, NOT_IN_FILE_LISTED)
    .map(({ haplotype, bp, missingBp }) =>
      missingBp === bp
        ? `${haplotype}: ${bpReadout(bp)} here, left out of graph`
        : `${haplotype}: ${groupDigits(bp)} bp here, ${groupDigits(missingBp)} bp of it left out of graph`,
    )
  const more = stretches.length - listed.length
  return listed.length === 0
    ? undefined
    : [
        ...listed,
        ...(more > 0
          ? [`${more} more ${more === 1 ? 'haplotype' : 'haplotypes'}`]
          : []),
      ].join('; ')
}

/**
 * A hollow node's hover in the reader's words for its walk among the cut's
 * `abridged.walks`: `not read yet`, `not read, to make room for the others`,
 * `too large to read in this region` or `sequence could not be read` by the
 * walk's `status`, and `not read` under the `'print'` medium, which is what a
 * GFA file's length-only node and a figure take; and for a hollow node a
 * thread fold drew for the stretch of a contig between two joined walk
 * records, notInFileText
 *
 * @category Haplotypes
 */
export function placeholderHoverText(
  node: GraphNode,
  abridged?: Pick<AbridgedCut, 'walks'>,
  medium: KeyMedium = 'app',
) {
  const walk = placeholderWalk(node)
  return node.placeholder && node.notInFile
    ? notInFileText(node)
    : walk === undefined
      ? undefined
      : hollowHoverText(
          panSNHaplotype(walk) ?? walk,
          node.length,
          hollowWalkOf(abridged, walk)?.status ?? 'loadable',
          medium,
        )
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
