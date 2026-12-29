import { LINK_PX, NODE_PX } from '../grammar/channels'
import { resolvedSpecOf } from '../grammar/resolve'
import { UNIFORM_COLOR } from '../grammar/scale'

import type { GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'
import type { Picks } from '../walkPieces'

// What the tests that draw a graph draw it with: one colour, every node
// NODE_PX wide and every link LINK_PX, unless a test states otherwise
export const PLAIN_SPEC: GraphSpec = {
  nodes: {
    encoding: {
      color: { value: UNIFORM_COLOR },
      strokeWidth: { value: NODE_PX },
    },
  },
  links: { encoding: { strokeWidth: { value: LINK_PX } } },
}

// A spec resolved on the graph a test draws, PLAIN_SPEC's parts where it
// states none of its own, with the walks a host picked on a folded graph. The
// engine is FMMM where a test states none, so a lane read backwards carries
// heads and takes no step
export const drawnSpec = (graph: Graph, spec: GraphSpec = {}, picks?: Picks) =>
  resolvedSpecOf(
    {
      ...spec,
      layout: { engine: 'fmmm', ...spec.layout },
      nodes: {
        encoding: { ...PLAIN_SPEC.nodes?.encoding, ...spec.nodes?.encoding },
      },
      links: {
        ...spec.links,
        encoding: { ...PLAIN_SPEC.links?.encoding, ...spec.links?.encoding },
      },
    },
    graph,
    picks,
  )
