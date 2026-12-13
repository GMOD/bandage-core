import { isOffReference } from '../anchoredNodes'
import { departureAt, departureKind, departureSpan } from '../gfa/departures'

import type { AnchoredNode } from '../anchoredNodes'
import type { Graph } from '../types'
import type { ProjectedAllele } from './projectAlleles'

// The alleles a walk-file cut's departures state where their own steps are in
// the cut and the reference they leave or rejoin need not be: a departure's
// breakpoints are the span a run's anchors would give, so its steps replace
// the reference between them rather than hang from the one end the cut holds
export function departureAlleles(
  graph: Graph,
  placed: ReadonlySet<string>,
): ProjectedAllele[] {
  const d = graph.departures
  const claimed = new Set(placed)
  const alleles: ProjectedAllele[] = []
  if (d) {
    d.names.forEach((_, k) => {
      const departure = departureAt(d, k)
      const kind = departureKind(departure)
      const nodes = [...d.steps.subarray(d.offsets[k], d.offsets[k + 1])].map(
        index => graph.nodes[index],
      )
      if (
        nodes.length > 0 &&
        departure.breakAt === undefined &&
        departure.missingBp === 0 &&
        (kind === 'forward' || kind === 'adjacent') &&
        nodes.every(
          (node): node is AnchoredNode =>
            node !== undefined && isOffReference(node) && !claimed.has(node.id),
        )
      ) {
        const along = departure.leaveReversed ? nodes.toReversed() : nodes
        let pathLength = 0
        const nodeOffsets = along.map(node => {
          const offset = pathLength
          pathLength += node.length
          return offset
        })
        const { start, end } = departureSpan(departure)
        for (const node of along) {
          claimed.add(node.id)
        }
        alleles.push({
          start,
          refSpan: end - start,
          nodeIds: along.map(node => node.id),
          nodeOffsets,
          pathLength,
        })
      }
    })
  }
  return alleles
}
