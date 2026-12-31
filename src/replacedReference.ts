import { isBackbone, readsAsReference } from './anchoredNodes'
import { referenceVisits } from './pathAnchoring'
import { stepVisits } from './stepVisits'
import { ownStrand } from './util/geometry'
import { weakMemo } from './util/weakMemo'

import type { Graph } from './types'

// The least and the most reference that the haplotypes with some sequence off
// it leave out where they have it: 0 where they come back on at the base they
// left at. `part`: of one node of several, or one loop of a run of several, what
// they all stand in place of together
export interface ReplacedBp {
  least: number
  most: number
  part?: true
}

// A run of nodes off the reference as one key, whichever way it is walked
export function runKey(nodes: readonly string[]) {
  const forward = nodes.join(' ')
  const backward = nodes.toReversed().join(' ')
  return forward < backward ? forward : backward
}

// Undefined where one of them can't be told
export const joinReplaced = (
  all: readonly (ReplacedBp | undefined)[],
): ReplacedBp | undefined =>
  all.reduce(
    (a, b) =>
      a &&
      b && {
        least: Math.min(a.least, b.least),
        most: Math.max(a.most, b.most),
        ...(a.part || b.part ? { part: true as const } : {}),
      },
    all[0],
  )

export interface ReplacedReference {
  runs: ReadonlyMap<string, ReplacedBp | undefined>
  nodes: ReadonlyMap<string, ReplacedBp | undefined>
}

const cache = weakMemo<Graph['nodes'], ReplacedReference>()

// By run of nodes off the reference between two steps on it, and by node, the
// reference its walks leave out. A fold states it on the node
// (GraphNode.replaces) where all its carriers leave and rejoin at one pair of
// bases, and a fold's steps on the reference, moved to a site's own ends, are
// not read for it. Unfolded, it is the bp between the two steps of each walk.
export const replacedReference = (
  graph: Pick<Graph, 'nodes' | 'paths' | 'pathVisits' | 'threadFold'>,
): ReplacedReference =>
  cache(graph.nodes, [graph.paths, graph.pathVisits, graph.threadFold], () => {
    const byId = new Map(graph.nodes.map(node => [node.id, node]))
    const visits = graph.pathVisits
    const paths = graph.paths ?? []
    const visited =
      visits && stepVisits(visits, paths, id => byId.get(id)?.name)
    const visitsOf = referenceVisits(graph)
    const runs = new Map<string, ReplacedBp | undefined>()
    const nodes = new Map<string, ReplacedBp | undefined>()
    const add = (
      map: Map<string, ReplacedBp | undefined>,
      key: string,
      bp: ReplacedBp | undefined,
    ) => {
      map.set(key, map.has(key) ? joinReplaced([map.get(key), bp]) : bp)
    }
    const stated = (id: string) => {
      const replaces = byId.get(id)?.replaces
      const bp = replaces && replaces.end - replaces.start
      return bp === undefined ? undefined : { least: bp, most: bp }
    }
    paths.forEach(({ nodeIds }, p) => {
      const strandOf = (i: number) => {
        const at = visited?.[p]?.[i] ?? -1
        return at >= 0 && visits
          ? visits.strand(at)
          : ownStrand(nodeIds[i] ?? '')
      }
      const between = (from: number, to: number) => {
        const leave = byId.get(nodeIds[from] ?? '')
        const rejoin = byId.get(nodeIds[to] ?? '')
        if (
          !leave ||
          !rejoin ||
          !isBackbone(leave) ||
          !isBackbone(rejoin) ||
          leave.stable.refName !== rejoin.stable.refName ||
          visitsOf(leave).length > 1 ||
          visitsOf(rejoin).length > 1
        ) {
          return undefined
        }
        const along = readsAsReference(leave, strandOf(from))
        const bp = along
          ? rejoin.stable.start - leave.stable.start - leave.length
          : leave.stable.start - rejoin.stable.start - rejoin.length
        return along === readsAsReference(rejoin, strandOf(to)) && bp >= 0
          ? { least: bp, most: bp }
          : undefined
      }
      let last = -1
      const close = (to: number) => {
        const own = nodeIds.slice(last + 1, to)
        if (own.length > 0) {
          const bp = graph.threadFold
            ? own.length === 1
              ? stated(own[0]!)
              : undefined
            : own.some(id => byId.get(id)?.placeholder)
              ? undefined
              : between(last, to)
          add(runs, runKey(own), bp)
          for (const id of own) {
            add(
              nodes,
              id,
              graph.threadFold
                ? stated(id)
                : own.length === 1
                  ? bp
                  : bp && { ...bp, part: true },
            )
          }
        }
        last = to
      }
      nodeIds.forEach((id, i) => {
        const node = byId.get(id)
        if (node && isBackbone(node)) {
          close(i)
        }
      })
      close(nodeIds.length)
    })
    return { runs, nodes }
  })
