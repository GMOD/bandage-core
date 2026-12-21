import { isBackbone, overlapsWindow } from '../anchoredNodes'
import { pathWalk, stretchSpan, trimOrigins } from '../pathAnchoring'
import { PathVisitsBuilder } from '../pathVisits'
import { stepVisits } from '../stepVisits'

import type { PathVisits } from '../pathVisits'
import type { Graph, GraphPath } from '../types'

// A cut reaches past its window by the track's context, which is what lets
// walk rows see where a walk ends. A tube map is a picture of the window, so
// it draws each walk only from its first reference node overlapping the
// window to its last, and the nodes and links those stretches use.
//
// A graph with no reference node in the window, or none at all, is returned
// as it is: there is nothing to trim it to.
export function trimToWindow(
  graph: Graph,
  window: { start: number; end: number },
): Graph {
  const inWindow = new Set(
    graph.nodes
      .filter(n => isBackbone(n) && overlapsWindow(n, window))
      .map(n => n.id),
  )
  const paths = graph.paths ?? []
  if (inWindow.size === 0 || paths.length === 0) {
    return graph
  }

  // each walk's kept stretch, as indexes into its steps; none when it never
  // meets the window's reference
  const spans = paths.map(path => {
    let first = -1
    let last = -1
    path.nodeIds.forEach((id, i) => {
      if (inWindow.has(id)) {
        if (first < 0) {
          first = i
        }
        last = i
      }
    })
    return first < 0 ? undefined : { first, last }
  })
  if (
    spans.every(
      (span, i) =>
        span?.first === 0 && span.last === paths[i]!.nodeIds.length - 1,
    )
  ) {
    return graph
  }

  const kept = new Set<string>()
  const lengthOf = new Map(graph.nodes.map(n => [n.id, n.length]))
  const trimmed: GraphPath[] = []
  const stretches = new Map<string, { first: number; nodeIds: string[] }>()
  paths.forEach((path, i) => {
    const span = spans[i]
    if (span) {
      const nodeIds = path.nodeIds.slice(span.first, span.last + 1)
      for (const id of nodeIds) {
        kept.add(id)
      }
      trimmed.push({
        ...path,
        ...stretchSpan(
          graph,
          path,
          id => lengthOf.get(id) ?? 0,
          span.first,
          span.last,
        ),
        nodeIds,
        ...(path.refStarts
          ? { refStarts: path.refStarts.subarray(span.first, span.last + 1) }
          : {}),
      })
      stretches.set(path.name, { first: span.first, nodeIds })
    }
  })

  return {
    ...graph,
    nodes: graph.nodes.filter(n => kept.has(n.id)),
    edges: graph.edges.filter(e => kept.has(e.from) && kept.has(e.to)),
    paths: trimmed,
    pathVisits:
      graph.pathVisits &&
      trimVisits(
        graph.pathVisits,
        paths,
        spans,
        new Map(graph.nodes.map(n => [n.id, n.name])),
      ),
    anchorPaths: trimOrigins(graph, stretches),
  }
}

// A visit is kept when its step lies in the kept stretch. The kept ones are
// filed in the order of the paths, as a graph's are, each step's own found by
// stepVisits.
function trimVisits(
  visits: PathVisits,
  paths: GraphPath[],
  spans: ({ first: number; last: number } | undefined)[],
  nameOf: Map<string, string>,
) {
  const segmentOf = (id: string) => nameOf.get(id) ?? id
  const visited = stepVisits(visits, paths, segmentOf)
  const out = new PathVisitsBuilder()
  paths.forEach((path, p) => {
    const origin = visits.pathIndex(pathWalk(visits, path))
    const span = spans[p]
    path.nodeIds.forEach((id, i) => {
      const at = visited[p]?.[i] ?? -1
      if (at >= 0 && span && i >= span.first && i <= span.last) {
        out.add(
          segmentOf(id),
          visits.paths[origin]!,
          visits.samples[origin]!,
          visits.start[at]!,
          visits.reversed[at] === 1,
        )
      }
    })
  })
  return out.build()
}

// A drawing of the window shows the window's reference: a backbone segment
// reaching past either edge is cut back to it, and one lying wholly outside,
// which a link from inside reaches, is drawn `reachBp` long at the end nearer
// the window. A fold merges the reference between kept variants into one
// segment, and a coarse tier's can run for megabases, which drawn whole
// squeezed the window into a corner of a force layout. One lying wholly
// outside that no link from another segment reaches is not drawn: a cut holds
// it for an allele the fold then folded away, and drawn it stood apart from
// the window's reference.
export function clipToWindow(
  graph: Graph,
  window: { start: number; end: number },
  reachBp: number,
): Graph {
  const linked = new Set<string>()
  for (const { from, to } of graph.edges) {
    if (from !== to) {
      linked.add(from)
      linked.add(to)
    }
  }
  const nodes = graph.nodes.flatMap(node => {
    if (!isBackbone(node)) {
      return [node]
    }
    const inside = overlapsWindow(node, window)
    if (!inside && !linked.has(node.id)) {
      return []
    }
    const from = node.stable.start
    const to = from + node.length
    const [start, end] = inside
      ? [Math.max(from, window.start), Math.min(to, window.end)]
      : to <= window.start
        ? [Math.max(from, to - reachBp), to]
        : [from, Math.min(to, from + reachBp)]
    return start === from && end === to
      ? [node]
      : [
          {
            ...node,
            length: end - start,
            stable: { ...node.stable, start },
            unclipped: { start: from, length: node.length },
          },
        ]
  })
  return nodes.length !== graph.nodes.length ||
    nodes.some((node, i) => node !== graph.nodes[i])
    ? { ...graph, nodes }
    : graph
}

// The graph with every clipped segment back at its full extent, which is what
// a link between two segments joins.
export function unclipped<G extends Pick<Graph, 'nodes'>>(graph: G): G {
  return graph.nodes.some(n => n.unclipped)
    ? {
        ...graph,
        nodes: graph.nodes.map(({ unclipped: full, ...node }) =>
          full && node.stable
            ? {
                ...node,
                length: full.length,
                stable: { ...node.stable, start: full.start },
              }
            : node,
        ),
      }
    : graph
}
