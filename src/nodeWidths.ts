import { panSNHaplotype } from './pansn'
import { weakMemo } from './util/weakMemo'

import type { Run } from './levelOfDetail'
import type { Graph, GraphEdge, GraphNode, GraphPath } from './types'

export const MIN_WALKS_PX = 1
export const UNWALKED_PX = 0.5

// Length-weighted, as Bandage's mean depth is, so a cut's long reference nodes
// set the norm and the alleles read against it.
export function meanDepth(graph: Graph) {
  let weighted = 0
  let length = 0
  for (const node of graph.nodes) {
    weighted += node.depth * node.length
    length += node.length
  }
  return length > 0 ? weighted / length : 0
}

export function haplotypeOf(path: GraphPath) {
  return path.sample === undefined
    ? (panSNHaplotype(path.name) ?? path.name)
    : `${path.sample}#${path.haplotype ?? 0}`
}

// The haplotypes the graph's walks belong to, numbered as met, a contig split
// into several records one haplotype
export function haplotypeIndex(graph: Graph) {
  const index = new Map<string, number>()
  for (const path of graph.paths ?? []) {
    const haplotype = haplotypeOf(path)
    if (!index.has(haplotype)) {
      index.set(haplotype, index.size)
    }
  }
  return index
}

export function haplotypeCount(graph: Graph) {
  return graph.threadFold?.haplotypes ?? haplotypeIndex(graph).size
}

// The node's passes per haplotype: its AF tag, or its depth over the
// haplotypes. Above 1 where a haplotype passes the node more than once, as
// through a repeat's copies; undefined with neither.
export function nodeFrequency(node: GraphNode, haplotypes: number) {
  return (
    node.frequency ?? (haplotypes > 0 ? node.depth / haplotypes : undefined)
  )
}

// The graph with each segment `frequencies` names taking that frequency, as an
// AF tag would give it
export function withFrequencies(
  graph: Graph,
  frequencies: Readonly<Record<string, number>> | undefined,
): Graph {
  if (!frequencies) {
    return graph
  }
  const nodes = graph.nodes.map(node => {
    const frequency = frequencies[node.name]
    return frequency === undefined ? node : { ...node, frequency }
  })
  return { ...graph, nodes }
}

export const passesUncounted = (graph: Graph) =>
  graph.nodes.some(node => node.placeholder)

export function mostPasses(graph: Graph, nodes = true) {
  let most = 1
  for (const node of nodes ? graph.nodes : []) {
    if (!node.placeholder) {
      most = Math.max(most, node.depth)
    }
  }
  for (const edge of graph.edges) {
    most = Math.max(most, linkPasses(edge))
  }
  return most
}

const revisitCache = weakMemo<Graph, boolean>()

// Whether some walk steps a node more than once
export function walksRevisit(graph: Graph) {
  return revisitCache(graph, [], () => {
    const visits = graph.pathVisits
    return graph.nodes.some(node => {
      const slot = visits ? visits.slot(node.name) : -1
      const paths =
        visits && slot >= 0
          ? Array.from(
              visits.path.subarray(
                visits.offsets[slot],
                visits.offsets[slot + 1],
              ),
              p => visits.paths[p],
            )
          : []
      for (const visit of node.departureVisits ?? []) {
        paths.push(visit.path)
      }
      return new Set(paths).size < paths.length
    })
  })
}

export const linkPasses = (edge: GraphEdge) =>
  edge.passes ?? edge.pathIds?.length ?? 0

// A lifted walk's lane is never thinner than this, so a node carrying three
// lifted walks widens rather than splitting into hairlines
export const MIN_WALK_LANE_PX = 4

// One lane's width when a node of `width` carries `lanes` lifted walks
export function walkLaneWidthPx(width: number, lanes: number) {
  return Math.max(width / lanes, MIN_WALK_LANE_PX)
}

// A lane that states how many haplotypes it stands for, as a thread of a
// folded graph does (threadFold.ts), is as wide as that count says, on a log
// scale as the tube map's tubes are, so a thread of one haplotype and a thread
// of hundreds both show, a lone haplotype as thick as Bandage draws a node
export const COUNT_LANE_PX = 9
export const COUNT_LANE_LOG_PX = 2

// The node thickness a graph folded to threads is drawn at, for the most
// walks in it, where a reader states none: as thick as a lone thread and more
export const THREAD_CONTIG_THICKNESS = 14

export function countLaneWidthPx(count: number) {
  return COUNT_LANE_PX + COUNT_LANE_LOG_PX * Math.log(Math.max(count, 1))
}

// A lane as the figure's `countLaneScale` draws it: 0.4 draws a thread of 137
// haplotypes 5.1 px wide where it was 12.8 and one of 464 6.1 px
export interface CountedLane {
  count?: number
  laneScale?: number
}

// A lane as wide as its share of the haplotypes, where the thread width is
// linear (`threads.encoding.strokeWidth.scale.type`): every haplotype
// together is this wide, 137 of 464 are 3.5 px and 314 are 8.1 px, where the
// log widths are 12.8 and 14.5, and a lane of one still draws
export const SHARE_LANE_PX = 12
export const MIN_SHARE_LANE_PX = 1.5

export const laneWidthPx = (lane: CountedLane) =>
  (lane.laneScale ?? 1) * countLaneWidthPx(lane.count ?? 1)

// Each lane's width and its middle's offset from the middle of the band they
// make side by side, where any lane states a count: the same on every node,
// whatever the node's own width, so a lane runs straight from node to node
export function countLanes(lanes: readonly CountedLane[]) {
  const widths = lanes.map(laneWidthPx)
  const band = widths.reduce((a, b) => a + b, 0)
  let at = -band / 2
  return lanes.some(lane => lane.count !== undefined)
    ? {
        widths,
        band,
        offsets: widths.map(width => {
          at += width
          return at - width / 2
        }),
      }
    : undefined
}

// The width the reference through a run of folded sites is drawn at: the
// thinner of the drawn reference nodes at its two ends, or `own` where
// neither is known
export function runWidthPx(
  run: Run,
  own: number,
  widthOf: (id: string) => number | undefined,
) {
  const widths = [...run.from, ...run.to].flatMap(id => {
    const width = widthOf(id)
    return width === undefined ? [] : [width]
  })
  return widths.length > 0
    ? widths.reduce((a, b) => Math.min(a, b), Infinity)
    : own
}
