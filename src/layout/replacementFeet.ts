import {
  isBackbone,
  isLoadedBackbone,
  readsAsReference,
} from '../anchoredNodes'
import { linkKey } from '../gfa/linkKey'
import { referenceVisits } from '../pathAnchoring'
import { stepVisits } from '../stepVisits'
import { ownStrand } from '../util/geometry'
import { addTo } from '../util/groups'
import { partitionPoint } from '../util/partitionPoint'
import { loopsOf } from './drawnScale'
import { unclipped } from './trimToWindow'

import type { AnchoredNode } from '../anchoredNodes'
import type { Graph } from '../types'

interface Skipped {
  refName: string
  start: number
  end: number
  startUnstated?: true
}

export interface PaddedFoot extends Skipped {
  edgeIndex: number
  from: string
  to: string
  fromStrand?: '+' | '-'
  toStrand?: '+' | '-'
  // the loaded reference between its run's ends, which its arms are sized by
  replacedBp: number
  nodes: string[]
  sameStretch: boolean
}

// The reference a walk skips forward over on one pass of it
function forwardSkip(
  leave: AnchoredNode,
  leaveStrand: '+' | '-',
  rejoin: AnchoredNode,
  rejoinStrand: '+' | '-',
  passesOf: (node: AnchoredNode) => number,
): Skipped | undefined {
  const along = readsAsReference(leave, leaveStrand)
  const [start, end] = along
    ? [leave.stable.start + leave.length, rejoin.stable.start]
    : [rejoin.stable.start + rejoin.length, leave.stable.start]
  return leave.stable.refName === rejoin.stable.refName &&
    along === readsAsReference(rejoin, rejoinStrand) &&
    passesOf(leave) === 1 &&
    passesOf(rejoin) === 1 &&
    end > start
    ? {
        refName: leave.stable.refName,
        start,
        end,
        ...(leave.stable.startUnstated ? { startUnstated: true } : {}),
      }
    : undefined
}

// The bp of the loaded reference nodes starting within a span, as a
// deletion's route counts its bypassed nodes
function loadedReference(nodes: readonly AnchoredNode[]) {
  const bySequence = new Map<string, { starts: number[]; sums: number[] }>()
  for (const node of nodes.toSorted(
    (a, b) => a.stable.start - b.stable.start,
  )) {
    const held = bySequence.get(node.stable.refName) ?? {
      starts: [],
      sums: [0],
    }
    held.starts.push(node.stable.start)
    held.sums.push(held.sums.at(-1)! + node.length)
    bySequence.set(node.stable.refName, held)
  }
  return ({ refName, start, end }: Skipped) => {
    const held = bySequence.get(refName)
    const at = (bp: number) =>
      held ? partitionPoint(held.starts.length, i => held.starts[i]! < bp) : 0
    return held ? held.sums[at(end)]! - held.sums[at(start)]! : 0
  }
}

// The links an allele shorter than the reference it replaces is padded on, by
// route nodes drawn as skips, to the length of that reference
export function paddedFeet(cut: Graph) {
  const graph = unclipped(cut)
  return graph.paths?.length ? walkFeet(graph) : linkFeet(graph)
}

// Without walks an allele is a group of nodes off the reference that two
// links join to it, one where the replaced stretch opens and one where it
// closes
function linkFeet(graph: Graph): PaddedFoot[] {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const loadedBetween = loadedReference(graph.nodes.filter(isLoadedBackbone))
  const groups = loopsOf(graph)
  const groupOf = new Map(
    groups.flatMap((members, group) =>
      members.map(member => [member.id, group] as const),
    ),
  )
  const joins = groups.map(
    (): { link: number; anchor: AnchoredNode; opens: boolean }[] => [],
  )
  graph.edges.forEach((edge, link) => {
    const from = byId.get(edge.from)
    const leaves = !!from && isBackbone(from)
    const anchor = leaves ? from : byId.get(edge.to)
    const group = groupOf.get(leaves ? edge.to : edge.from)
    if (anchor && isBackbone(anchor) && group !== undefined) {
      const strand = leaves
        ? (edge.fromStrand ?? ownStrand(edge.from))
        : (edge.toStrand ?? ownStrand(edge.to))
      joins[group]!.push({
        link,
        anchor,
        opens: readsAsReference(anchor, strand) === leaves,
      })
    }
  })
  return groups
    .flatMap((members, group) => {
      const found = joins[group]!
      const opens = found.find(join => join.opens)?.anchor
      const closes = found.find(join => !join.opens)?.anchor
      const skipped =
        found.length === 2 &&
        isLoadedBackbone(opens) &&
        isLoadedBackbone(closes) &&
        opens.stable.refName === closes.stable.refName &&
        closes.stable.start > opens.stable.start + opens.length &&
        members.every(member => !member.placeholder)
          ? {
              refName: opens.stable.refName,
              start: opens.stable.start + opens.length,
              end: closes.stable.start,
            }
          : undefined
      const replacedBp = skipped ? loadedBetween(skipped) : 0
      const ownBp = members.reduce((sum, member) => sum + member.length, 0)
      return skipped && ownBp < replacedBp
        ? found.map(({ link }) => {
            const edge = graph.edges[link]!
            return {
              edgeIndex: link,
              from: edge.from,
              to: edge.to,
              ...(edge.fromStrand ? { fromStrand: edge.fromStrand } : {}),
              ...(edge.toStrand ? { toStrand: edge.toStrand } : {}),
              ...skipped,
              replacedBp,
              nodes: members.map(member => member.id),
              sameStretch: true,
            }
          })
        : []
    })
    .sort((a, b) => a.edgeIndex - b.edgeIndex)
}

// With walks, the first and last links of each walk's run off the reference
// that is a forward skip shorter than what it replaces, unless a run replacing
// less takes them. Nothing on a collapsed repeat.
function walkFeet(graph: Graph) {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const visits = graph.pathVisits
  const visitsOf = referenceVisits(graph)
  const passesOf = (node: AnchoredNode) => visitsOf(node).length
  const collapsed = graph.nodes.some(
    node => isLoadedBackbone(node) && passesOf(node) > 1,
  )
  const loadedBetween = loadedReference(graph.nodes.filter(isLoadedBackbone))
  const linkAt = new Map<string, number>()
  graph.edges.forEach((e, i) => {
    linkAt.set(
      linkKey(
        e.from,
        e.fromStrand ?? ownStrand(e.from),
        e.to,
        e.toStrand ?? ownStrand(e.to),
      ),
      i,
    )
  })
  const runs: (Skipped & {
    replacedBp: number
    nodes: string[]
    links: number[]
  })[] = []
  const replacing = new Map<number, number>()
  const paths = collapsed ? [] : (graph.paths ?? [])
  const visited = visits && stepVisits(visits, paths, id => byId.get(id)?.name)
  paths.forEach(({ nodeIds }, p) => {
    const strandOf = (i: number) => {
      const at = visited?.[p]?.[i] ?? -1
      return at >= 0 && visits ? visits.strand(at) : ownStrand(nodeIds[i] ?? '')
    }
    let last = -1
    const close = (to: number) => {
      const leave = byId.get(nodeIds[last] ?? '')
      const rejoin = byId.get(nodeIds[to] ?? '')
      const own = nodeIds.slice(last + 1, to)
      const runLinks: number[] = []
      for (let i = Math.max(last, 0) + 1; i <= to && i < nodeIds.length; i++) {
        const link = linkAt.get(
          linkKey(nodeIds[i - 1]!, strandOf(i - 1), nodeIds[i]!, strandOf(i)),
        )
        if (link !== undefined) {
          runLinks.push(link)
        }
      }
      const skipped =
        isLoadedBackbone(leave) &&
        isLoadedBackbone(rejoin) &&
        own.every(id => !byId.get(id)?.placeholder) &&
        new Set(own).size === own.length
          ? forwardSkip(leave, strandOf(last), rejoin, strandOf(to), passesOf)
          : undefined
      const replacedBp = skipped ? loadedBetween(skipped) : 0
      const ownBp = own.reduce(
        (sum, id) => sum + (byId.get(id)?.length ?? 0),
        0,
      )
      const padded = ownBp < replacedBp
      for (const link of runLinks) {
        replacing.set(
          link,
          Math.min(replacing.get(link) ?? Infinity, padded ? replacedBp : 0),
        )
      }
      if (padded && skipped) {
        runs.push({
          ...skipped,
          replacedBp,
          nodes: own,
          links: runLinks,
        })
      }
    }
    for (let i = 0; i < nodeIds.length; i++) {
      if (isLoadedBackbone(byId.get(nodeIds[i]!))) {
        if (i > last + 1) {
          close(i)
        }
        last = i
      }
    }
    if (last < nodeIds.length - 1) {
      close(nodeIds.length)
    }
  })
  const stretches = new Map<number, Set<string>>()
  for (const { links, refName, start, end } of runs) {
    for (const link of links) {
      addTo(stretches, link, `${refName}:${start}-${end}`)
    }
  }
  const feet = new Map<number, PaddedFoot>()
  for (const { links, ...run } of runs) {
    const own = links.filter(link => replacing.get(link)! >= run.replacedBp)
    for (const link of new Set([own[0], own.at(-1)])) {
      if (link !== undefined && !feet.has(link)) {
        const edge = graph.edges[link]!
        feet.set(link, {
          edgeIndex: link,
          from: edge.from,
          to: edge.to,
          ...(edge.fromStrand ? { fromStrand: edge.fromStrand } : {}),
          ...(edge.toStrand ? { toStrand: edge.toStrand } : {}),
          ...run,
          sameStretch: stretches.get(link)!.size === 1,
        })
      }
    }
  }
  return [...feet.values()].sort((a, b) => a.edgeIndex - b.edgeIndex)
}

// A foot the layout gives a route, as long as `drawn` and never under `floor`
export interface RoutedFoot extends PaddedFoot {
  drawn: number
  floor?: number
}

// The engine draws its shortest nodes longer than asked: an arm of three at
// `least` came out 1.23 times the reference it was padded to
const SHORTEST_ROUTE_IN_ENGINE_MINIMUMS = 2

// The padded feet whose route on the engine's scale the engine draws at the
// length asked, each with that route's drawn length
export function footRoutes(
  feet: readonly PaddedFoot[],
  drawnOf: (bp: number) => number,
  ownDrawn: (nodes: readonly string[]) => number,
  least: number,
): RoutedFoot[] {
  return feet.flatMap(foot => {
    const drawn = (drawnOf(foot.replacedBp) - ownDrawn(foot.nodes)) / 2
    return drawn >= SHORTEST_ROUTE_IN_ENGINE_MINIMUMS * least
      ? [{ ...foot, drawn }]
      : []
  })
}
