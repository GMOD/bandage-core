import { fieldContext, nodeValue } from './grammar/fields'
import { polylineSlice } from './layout/mergeRuns'

import type { GraphSpec } from './grammar/spec'
import type { Graph, NodeSegment } from './types'

export const NODE_NAME_PX = 12
export const NODE_NAME_INK = '#18181c'

// Each drawn node's value of labels.nodes.field, written at the middle of
// its line; a node with none is left unnamed
export function nodeNames(
  graph: Graph,
  positions: Record<string, NodeSegment[]>,
  labels: GraphSpec['labels'],
  notDrawn: ReadonlySet<string> = new Set(),
) {
  const field = labels?.nodes?.field
  const context = field === undefined ? undefined : fieldContext(graph)
  return field === undefined || !context
    ? []
    : graph.nodes.flatMap(node => {
        const value = nodeValue(node, field, context)
        const line = positions[node.id]
        const at = line?.length ? polylineSlice(line, 0.5, 0.5)[0] : undefined
        return value === undefined ||
          value === '' ||
          !at ||
          node.placeholder ||
          notDrawn.has(node.id)
          ? []
          : [{ node: node.id, text: String(value), at }]
      })
}
