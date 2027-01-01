import { referenceOf } from './gfa/graphTables'
import { recordWalk, walkOriginName } from './pathAnchoring'

import type { Graph } from './types'

export function referenceWalkName(
  graph: Pick<Graph, 'nodes' | 'paths' | 'pathVisits' | 'referencePath'>,
) {
  const filed = referenceOf(
    (graph.paths ?? []).map(p => recordWalk(graph.pathVisits, p.name)),
    graph.referencePath,
    new Set(
      graph.nodes.flatMap(n =>
        n.stable?.rank === 0 ? [n.stable.refName] : [],
      ),
    ),
  )
  return filed === undefined ? undefined : walkOriginName(graph, filed)
}
