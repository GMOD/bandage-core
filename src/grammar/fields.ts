import { isBackbone, isLoadedBackbone } from '../anchoredNodes'
import { deletionEdges } from '../deletionEdges'
import {
  haplotypeOf,
  linkHaplotypes,
  linkPasses,
  nodeFrequency,
  nodeHaplotypes,
} from '../nodeWidths'
import { panSNSample } from '../pansn'
import { referenceMidpoints } from '../referenceSpan'
import { NODE_FIELDS, ROW_FIELDS } from './spec'

import type { Site } from '../levelOfDetail'
import type { Graph, GraphEdge, GraphNode, GraphPath } from '../types'
import type { FieldValue } from './scale'
import type {
  LaneField,
  LinkField,
  NodeColumn,
  NodeField,
  RowField,
  SiteField,
  ThreadField,
} from './spec'

export interface FieldContext {
  graph: Graph
  order: ReadonlyMap<string, number>
  midpoints: ReadonlyMap<string, number>
  skipped: () => ReadonlyMap<number, number>
  liftedNodes?: ReadonlySet<string>
  liftedLinks?: ReadonlySet<number>
}

export function fieldContext(
  graph: Graph,
  lifted: { nodes?: ReadonlySet<string>; links?: ReadonlySet<number> } = {},
): FieldContext {
  let skipped: Map<number, number> | undefined
  return {
    graph,
    order: new Map(graph.nodes.map((node, i) => [node.id, i])),
    midpoints: referenceMidpoints(graph),
    skipped: () => {
      skipped ??= new Map(deletionEdges(graph).map(d => [d.edgeIndex, d.bp]))
      return skipped
    },
    liftedNodes: lifted.nodes,
    liftedLinks: lifted.links,
  }
}

const liftedOf = <K>(lifted: ReadonlySet<K> | undefined, key: K) =>
  !lifted || lifted.has(key) ? 1 : 0

export const NODE_ACCESSORS: Record<
  NodeField,
  (node: GraphNode, context: FieldContext) => FieldValue
> = {
  node: node => node.id,
  order: (node, { order }) => order.get(node.id),
  depth: node => node.depth,
  haplotypes: (node, { graph }) => nodeHaplotypes(node, graph),
  length: node => node.length,
  rank: node => node.stable?.rank,
  position: (node, { midpoints }) =>
    isBackbone(node) ? midpoints.get(node.id) : undefined,
  frequency: (node, { graph }) => nodeFrequency(node, graph),
  lifted: (node, { liftedNodes }) => liftedOf(liftedNodes, node.id),
}

export const isNodeField = (field: string): field is NodeField =>
  NODE_FIELDS.some(known => known === field)

// A node's value for a field of the grammar's, or for a column of the node
// table, unset where its row has none
export const nodeValue = (
  node: GraphNode,
  field: NodeColumn,
  context: FieldContext,
): FieldValue =>
  isNodeField(field)
    ? NODE_ACCESSORS[field](node, context)
    : node.fields?.[field]

export const nodePositionSpan = (node: GraphNode) =>
  isLoadedBackbone(node)
    ? { start: node.stable.start, end: node.stable.start + node.length }
    : undefined

export const LINK_ACCESSORS: Record<
  LinkField,
  (edge: GraphEdge, index: number, context: FieldContext) => FieldValue
> = {
  from: edge => edge.from,
  to: edge => edge.to,
  depth: edge => linkPasses(edge),
  haplotypes: (edge, _index, { graph }) => linkHaplotypes(edge, graph),
  skipped: (_edge, index, { skipped }) => skipped().get(index) ?? 0,
  lifted: (_edge, index, { liftedLinks }) => liftedOf(liftedLinks, index),
}

export interface LaneRow {
  walk: string
  lane: number
  pass: number
  slot: number
  progress: number
  position?: number
}

export const LANE_ACCESSORS: Record<LaneField, (row: LaneRow) => FieldValue> = {
  walk: row => row.walk,
  lane: row => row.lane,
  pass: row => row.pass,
  slot: row => row.slot,
  progress: row => row.progress,
  position: row => row.position,
}

export interface SiteRow {
  site?: Site
  node?: GraphNode
  bp?: number
}

const haplotypesAt = (node: GraphNode | undefined) =>
  node?.alleleLengths?.reduce((sum, length) => sum + length.longest, 0)

const reachingAt = (node: GraphNode | undefined, bp = 0) =>
  node?.alleleLengths
    ?.filter(length => length.length >= bp)
    .reduce((sum, length) => sum + length.longest, 0)

export const SITE_ACCESSORS: Record<SiteField, (row: SiteRow) => FieldValue> = {
  reaching: row => reachingAt(row.node, row.bp),
  haplotypes: row => haplotypesAt(row.node),
  count: row => row.site?.count,
  total: row => row.site?.total,
}

export const THREAD_ACCESSORS: Record<
  ThreadField,
  (path: GraphPath) => FieldValue
> = {
  count: path => path.count ?? 1,
}

export type SampleTable = ReadonlyMap<string, Readonly<Record<string, string>>>

const sampleOf = (path: GraphPath) => path.sample ?? panSNSample(path.name)

export const ROW_ACCESSORS: Record<RowField, (path: GraphPath) => FieldValue> =
  {
    walk: path => path.name,
    sample: path => sampleOf(path),
    haplotype: path => haplotypeOf(path),
  }

const isRowField = (field: string): field is RowField =>
  ROW_FIELDS.some(f => f === field)

// A row's value for one of the row fields, or for a column of the sample
// table, read by the row's sample
export function rowValue(
  path: GraphPath,
  field: string,
  samples?: SampleTable,
) {
  return isRowField(field)
    ? ROW_ACCESSORS[field](path)
    : samples?.get(sampleOf(path))?.[field]
}
