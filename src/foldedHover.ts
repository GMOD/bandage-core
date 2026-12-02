import { walksAgainstReference } from './againstReference'
import { isBackbone } from './anchoredNodes'
import { groupDigits } from './graphLabels'
import { nodeLengthText, readEdgeSides, replacedStretchText } from './hoverText'
import { panSNContig, panSNSample } from './pansn'
import { haplotypeName } from './threadFold'

import type { Graph, GraphNode, GraphPath } from './types'

// the most names a hover lists in a line
const HOVER_NAMES = 8

const haplotypes = (n: number) =>
  `${groupDigits(n)} ${n === 1 ? 'haplotype' : 'haplotypes'}`

const referenceOf = (refName: string) =>
  `${panSNSample(refName)} ${panSNContig(refName)}`

// The head of a folded node's hover: its length and where it lies on the
// reference. A reference node at the first or last base the fold read states
// no length, and only where it runs to on the side the read did not stop at;
// a node off the reference states the reference it stands in place of where
// every haplotype that walks it leaves and rejoins the reference at the same
// bases
export function foldedNodeTitle(
  graph: Pick<Graph, 'threadFold' | 'nodes'>,
  node: GraphNode,
) {
  const length = nodeLengthText(node)
  const open = readEdgeSides(graph, node)
  const onReference = graph.nodes.find(isBackbone)
  return isBackbone(node)
    ? open.start && open.end
      ? `${referenceOf(node.stable.refName)}, starts left of the view and ends right of it`
      : open.start
        ? `${referenceOf(node.stable.refName)}, up to ${groupDigits(node.stable.start + node.length)}; starts left of the view`
        : open.end
          ? `${referenceOf(node.stable.refName)}, from ${groupDigits(node.stable.start + 1)}; ends right of the view`
          : `${length}, ${referenceOf(node.stable.refName)}:${groupDigits(node.stable.start + 1)}-${groupDigits(node.stable.start + node.length)}`
    : node.replaces && onReference
      ? `${length}, ${replacedStretchText(referenceOf(onReference.stable.refName), node.replaces)}`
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

const walkersByNode = new WeakMap<
  readonly GraphPath[],
  Map<string, Set<string>>
>()

// The haplotypes that walk a node: those a fold names on it, or on a graph
// drawn unfolded those whose walks step it, so its hover reads as a fold's
function walkersOf(graph: Graph, node: GraphNode): ReadonlySet<string> {
  if (node.walkedBy) {
    return new Set(node.walkedBy)
  }
  const paths = graph.paths ?? []
  let byNode = walkersByNode.get(paths)
  if (!byNode) {
    byNode = new Map()
    for (const path of paths) {
      const name = haplotypeName(path.name)
      for (const id of path.nodeIds) {
        const names = byNode.get(id) ?? new Set<string>()
        names.add(name)
        byNode.set(id, names)
      }
    }
    walkersByNode.set(paths, byNode)
  }
  return byNode.get(node.id) ?? new Set()
}

// The lines under a folded node's head: how many haplotypes walk it, each
// length a collapsed site's have, then
// who: those of them that run through it opposite to the reference, by name
// and how many, and the rest by name, and how many more
export function foldedNodeLines(graph: Graph, node: GraphNode) {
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
  return [
    haplotypes(walkers.size),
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
