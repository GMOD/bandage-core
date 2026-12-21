import { ROUTE_ID } from '@jbrowse/graph-stress-layout'

import { compareValues } from '../util/canonicalOrder'

import type { DeletionEdge } from '../deletionEdges'
import type { Graph, GraphEdge, GraphNode, NodeSegment } from '../types'
import type { BandageScaleOpts } from './drawnScale'

// A deletion is a bubble whose own arm is a bare link. A force layout runs that
// link through a node of its own, so the simulation makes room for the arm like
// any other and the drawing follows where it went. Its id starts with ROUTE_ID,
// which the stress engine's placement arches over the backbone.
//
// The node of a skip that is a small share of the reference is half as long as
// what it skips, which draws as a ring on it. From a large share it is as
// long, so the two draw as a lens and the reference stays level (ADR-008).
const SMALL_SKIP_ROUTE = 0.5
const SMALL_SKIP_SHARE_OF_REFERENCE = 0.09
const LARGE_SKIP_SHARE_OF_REFERENCE = 0.18

export function routeShareOfSkip(shareOfReference: number) {
  const t = Math.min(
    1,
    Math.max(
      0,
      (shareOfReference - SMALL_SKIP_SHARE_OF_REFERENCE) /
        (LARGE_SKIP_SHARE_OF_REFERENCE - SMALL_SKIP_SHARE_OF_REFERENCE),
    ),
  )
  return SMALL_SKIP_ROUTE + (1 - SMALL_SKIP_ROUTE) * t * t * (3 - 2 * t)
}

export type DeletionRoutes = Record<number, NodeSegment[]>

type RoutedLink = Pick<
  DeletionEdge,
  'edgeIndex' | 'from' | 'to' | 'fromStrand' | 'toStrand'
>

const linkKey = (d: RoutedLink) =>
  `${d.from}${d.fromStrand ?? ''}>${d.to}${d.toStrand ?? ''}`

export function withDeletionRoutes(
  graph: Graph,
  deletions: RoutedLink[],
  dropped: ReadonlySet<number> = new Set(),
) {
  // named for the link, not its place in the file, so the engine is handed
  // the same nodes whatever order the L lines came in
  const seen = new Map<string, number>()
  const routes = new Map(
    deletions
      .map(d => ({ d, key: linkKey(d) }))
      .sort((a, b) => compareValues(a.key, b.key))
      .map(({ d, key }) => {
        const copy = seen.get(key) ?? 0
        seen.set(key, copy + 1)
        return [d.edgeIndex, `${ROUTE_ID}${key}${copy ? `#${copy}` : ''}`]
      }),
  )
  const edges: GraphEdge[] = []
  graph.edges.forEach((edge, ei) => {
    const id = routes.get(ei)
    if (dropped.has(ei)) {
      return
    }
    if (id === undefined) {
      edges.push(edge)
    } else {
      const { fromStrand, toStrand } = edge
      edges.push(
        { from: edge.from, to: id, ...(fromStrand ? { fromStrand } : {}) },
        { from: id, to: edge.to, ...(toStrand ? { toStrand } : {}) },
      )
    }
  })
  return {
    graph: {
      ...graph,
      nodes: [
        ...graph.nodes,
        ...[...routes.values()].map(id => ({
          id,
          name: id,
          length: 0,
          depth: 0,
        })),
      ],
      edges,
    },
    routes,
    ids: new Set(routes.values()),
  }
}

// The route nodes as the engine takes them, each `length` in whatever unit
// `opts` turns into drawn length. A deletion's is its skip's drawn length
// times `routeShareOfSkip` of the share that is of `reference`, the reference's
// drawn length, and a padded foot's the drawn length it wants. Together they
// draw no longer
// than `budget`, the drawn length of everything else laid out, shrunk alike
// to fit: the engine's work grows with drawn length, and a cut with hundreds
// of deletions to segments far along the reference, as a collapsed repeat's
// cut has, would otherwise spend nearly all of it on routes. A deletion's
// route is drawn at least `floor` whatever the budget, so that a skip a cut's
// fold kept rises off the band however little reference it skips.
export function routeNodes(
  graph: Graph,
  deletions: DeletionEdge[],
  routes: Map<number, string>,
  drawnOf: (bp: number) => number,
  opts: BandageScaleOpts,
  budget: number,
  reference: number,
  feet: { edgeIndex: number; drawn: number; floor?: number }[] = [],
  floor = 0,
): GraphNode[] {
  const lengths = new Map(graph.nodes.map(n => [n.id, n.length]))
  const routed = [
    ...deletions.map(d => {
      const skip = drawnOf(
        d.bypassed.reduce((sum, id) => sum + (lengths.get(id) ?? 0), 0),
      )
      return {
        edgeIndex: d.edgeIndex,
        drawn: skip * routeShareOfSkip(skip / reference),
        floor,
      }
    }),
    ...feet.map(foot => ({ ...foot, floor: foot.floor ?? 0 })),
  ]
  const wanted = routed.map(({ drawn }) =>
    Math.max(opts.minimumNodeLength, drawn),
  )
  const total = wanted.reduce((sum, drawn) => sum + drawn, 0)
  const scale = total > budget ? budget / total : 1
  return routed
    .map((d, i) => {
      const drawn = Math.max(
        opts.minimumNodeLength,
        wanted[i]! * scale,
        d.floor,
      )
      const id = routes.get(d.edgeIndex)!
      return {
        id,
        name: id,
        length: Math.round((drawn * 1_000_000) / opts.nodeLengthPerMegabase),
        depth: 0,
      }
    })
    .sort((a, b) => compareValues(a.id, b.id))
}

// The route nodes split back out of a finished layout, keyed by the edge each
// one stood in for.
export function takeRoutes(
  positions: Record<string, NodeSegment[]>,
  routes: Map<number, string>,
) {
  const nodePositions = { ...positions }
  const deletionRoutes: DeletionRoutes = {}
  for (const [edgeIndex, id] of routes) {
    const route = nodePositions[id]
    delete nodePositions[id]
    if (route?.length) {
      deletionRoutes[edgeIndex] = route
    }
  }
  return { nodePositions, deletionRoutes }
}
