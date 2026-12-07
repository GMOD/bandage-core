import { fieldContext, nodeValue } from './grammar/fields'
import { polylinePointAt } from './layout/mergeRuns'

import type { GraphSpec } from './grammar/spec'
import type { Box, TakeBox } from './overlayLabels'
import type { Graph, NodeSegment } from './types'

export const NODE_NAME_PX = 12
export const NODE_NAME_INK = '#18181c'

const NAME_CHIP_HALF_HEIGHT = NODE_NAME_PX * 0.7

// Along its node, where a name is tried: its middle, then a quarter of the
// way from either end
const NAME_SPOTS = [0.5, 0.25, 0.75]

export const nameChipHalfWidth = (text: string) =>
  (text.length * NODE_NAME_PX * 0.6 + 6) / 2

export const nameChipBox = (text: string, { x, y }: NodeSegment): Box => ({
  x0: x - nameChipHalfWidth(text),
  x1: x + nameChipHalfWidth(text),
  y0: y - NAME_CHIP_HALF_HEIGHT,
  y1: y + NAME_CHIP_HALF_HEIGHT,
})

// Each drawn node's value of labels.nodes.field with the spots along its
// line its name may take, in layout units; a node with none is left unnamed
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
        const line = positions[node.id] ?? []
        return value === undefined ||
          value === '' ||
          line.length === 0 ||
          node.placeholder ||
          notDrawn.has(node.id)
          ? []
          : [
              {
                node: node.id,
                text: String(value),
                bp: node.length,
                spots: NAME_SPOTS.map(f => polylinePointAt(line, f)),
              },
            ]
      })
}

export type NodeName = ReturnType<typeof nodeNames>[number]

// Each name, in the order given, on the first of its spots, in screen px,
// whose chip `take` finds free; a name with none free is not written
export function placeNodeNames(names: readonly NodeName[], take: TakeBox) {
  return names.flatMap(({ node, text, spots }) => {
    const spot = spots.find(s => take(nameChipBox(text, s)))
    return spot ? [{ node, text, x: spot.x, y: spot.y }] : []
  })
}
