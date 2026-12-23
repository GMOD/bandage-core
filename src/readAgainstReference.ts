import { drawnAlongStable, isBackbone } from './anchoredNodes'
import {
  FORWARD,
  REVERSED,
  readingsFromBackbone,
} from './gfa/segmentOrientation'
import { pathOrigin } from './pathAnchoring'
import { ownStrand } from './util/geometry'
import { weakMemo } from './util/weakMemo'

import type { Graph } from './types'

const NONE: ReadonlySet<string> = new Set()

// Whether the ids are read along the reference itself: a tagged file's are, and
// an untagged one's where its first walk is the reference
const namesNodes = ({ anchoredBy, anchorPaths, referencePath }: Graph) =>
  anchoredBy !== 'paths' ||
  referencePath === undefined ||
  pathOrigin(referencePath).name ===
    pathOrigin(anchorPaths?.[0]?.name ?? '').name

const cache = weakMemo<Graph, ReadonlySet<string>>()

/**
 * The nodes a walk along the graph's reference reads against their ids. An id
 * is the strand the file's first walk reads a node on, so where another walk
 * is the reference it can read a node of its own the other way, and an allele
 * off it is read as the links from the reference reach it
 * (segmentOrientation.ts).
 */
export const readAgainstReference = (graph: Graph) =>
  cache(graph, [graph.nodes, graph.edges], () => {
    const { nodes, edges } = graph
    if (
      namesNodes(graph) &&
      !nodes.some(node => isBackbone(node) && !drawnAlongStable(node))
    ) {
      return NONE
    }
    const at = new Map(nodes.map((node, i) => [node.id, i]))
    const linked = edges.filter(edge => at.has(edge.from) && at.has(edge.to))
    const readings = readingsFromBackbone(
      nodes.length,
      nodes.map(node =>
        isBackbone(node)
          ? node.stable.strand === '-'
            ? REVERSED
            : FORWARD
          : 0,
      ),
      {
        from: linked.map(edge => at.get(edge.from)!),
        to: linked.map(edge => at.get(edge.to)!),
        strands: linked.map(
          edge =>
            ((edge.fromStrand ?? ownStrand(edge.from)) === '-' ? 1 : 0) +
            ((edge.toStrand ?? ownStrand(edge.to)) === '-' ? 2 : 0),
        ),
      },
      // as its id does, which is how a stranded layout lays it
      i => (ownStrand(nodes[i]!.id) === '-' ? REVERSED : FORWARD),
    )
    return new Set(
      nodes.flatMap((node, i) => {
        const reading = readings[i]
        return reading !== 0 &&
          (reading === REVERSED) !== (ownStrand(node.id) === '-')
          ? [node.id]
          : []
      }),
    )
  })
