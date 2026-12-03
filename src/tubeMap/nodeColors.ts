import { abgrToCssRgba } from '../renderer/colorBits'
import { graphPaint } from '../renderer/graphPaint'

import type { ResolvedGraphSpec } from '../grammar/spec'
import type { Graph } from '../types'

// Each box in the colour the force and anchored drawings give its node, so on
// the position ramp a box reads against the linear view's segments. A node
// colour that is one value leaves the boxes clear, as sequenceTubeMap draws
// them, and a box of steps the cut did not load is clear whatever the colour.
export function tubeMapNodeColors(graph: Graph, spec: ResolvedGraphSpec) {
  const paint = graphPaint(spec, graph)
  return paint.tinted
    ? new Map(
        graph.nodes.flatMap(node =>
          node.placeholder
            ? []
            : [[node.id, abgrToCssRgba(paint.color(node))] as const],
        ),
      )
    : undefined
}
