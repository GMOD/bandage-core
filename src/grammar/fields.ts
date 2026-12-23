import { isBackbone, isLoadedBackbone } from '../anchoredNodes'
import { deletionEdges } from '../deletionEdges'
import {
  haplotypeOf,
  linkHaplotypes,
  linkPasses,
  nodeFrequency,
  nodeHaplotypes,
} from '../nodeWidths'
import { isGenericSample, panSNSample } from '../pansn'
import { rampContigOf } from '../reference'
import { referenceMidpoints } from '../referenceSpan'
import { weakMemo } from '../util/weakMemo'
import { NODE_FIELDS, ROW_FIELDS } from './spec'

import type { Site } from '../levelOfDetail'
import type { CopyOf, Graph, GraphEdge, GraphNode, GraphPath } from '../types'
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
  // where the reference lies on several contigs, the one `position` is on
  positionContig?: string
  // the node table's columns whose every value is a number
  numericColumns: () => ReadonlySet<string>
  skipped: () => ReadonlyMap<number, number>
  liftedNodes?: ReadonlySet<string>
  liftedLinks?: ReadonlySet<number>
}

export function fieldContext(
  graph: Graph,
  lifted: { nodes?: ReadonlySet<string>; links?: ReadonlySet<number> } = {},
  region?: { refName: string },
): FieldContext {
  let skipped: Map<number, number> | undefined
  let numeric: ReadonlySet<string> | undefined
  return {
    graph,
    order: new Map(graph.nodes.map((node, i) => [node.id, i])),
    midpoints: referenceMidpoints(graph),
    positionContig: rampContigOf(graph, region),
    numericColumns: () => (numeric ??= numericColumnsOf(graph.nodes)),
    skipped: () => {
      skipped ??= new Map(deletionEdges(graph).map(d => [d.edgeIndex, d.bp]))
      return skipped
    },
    liftedNodes: lifted.nodes,
    liftedLinks: lifted.links,
  }
}

// A number as a table writes one. A code such as 007 is a name, and so is an
// id too long for a number to hold every digit of
const isNumeral = (cell: string) =>
  /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(cell) &&
  !/^[-+]?0\d/.test(cell) &&
  !(/^[-+]?\d+$/.test(cell) && !Number.isSafeInteger(Number(cell)))

// The node table's columns that hold numbers alone, as a score or a count
// does, which a channel reads as numbers. A cell left empty has no value
function numericColumnsOf(nodes: readonly GraphNode[]) {
  const numeric = new Map<string, boolean>()
  for (const { fields } of nodes) {
    for (const [column, cell] of Object.entries(fields ?? {})) {
      if (cell !== '') {
        numeric.set(column, (numeric.get(column) ?? true) && isNumeral(cell))
      }
    }
  }
  return new Set([...numeric].flatMap(([column, all]) => (all ? [column] : [])))
}

const liftedOf = <K>(lifted: ReadonlySet<K> | undefined, key: K) =>
  !lifted || lifted.has(key) ? 1 : 0

// The walks a record stands for: a bundled route's members, a folded
// thread's walks where it states where each lies, else its own
export const walkNamesOf = (walk: GraphPath) =>
  walk.members ??
  (walk.memberSpans ? Object.keys(walk.memberSpans) : [walk.name])

const soleCache = () =>
  weakMemo<readonly GraphNode[], ReadonlyMap<string, string>>()

const soleCaches: Record<RowField, ReturnType<typeof soleCache>> = {
  walk: soleCache(),
  sample: soleCache(),
  haplotype: soleCache(),
}

// Whether the graph holds every step of every walk: a walk-file cut may
// leave steps unloaded or stand nodes for others, so a walk may step on a
// node no loaded step of its says it does
export const walksWhole = (graph: Pick<Graph, 'nodes' | 'paths'>) =>
  !(graph.paths ?? []).some(path => path.abridgedSteps) &&
  !graph.nodes.some(node => node.placeholder)

const sampleOf = (path: GraphPath) => path.sample ?? panSNSample(path.name)

// A walk's value of a row field as its record states it: a sample or
// haplotype only where a W line or a PanSN name gives one, and no generic
// sample such as _gbwt_ref
function statedRowValue(path: GraphPath, name: string, field: RowField) {
  const record = name === path.name ? path : { name, nodeIds: [] }
  const stated =
    field === 'walk' ||
    ((record.sample !== undefined || name.includes('#')) &&
      !isGenericSample(sampleOf(record)))
  return stated ? String(rowValue(record, field) ?? '') : ''
}

// Each node's value of a row field where every walk stepping on it has the
// one value, as a sample whose haplotypes alone take an insertion; a node no
// walk steps on, or walks of several values do, has none, as has every node
// where the graph does not hold every walk whole. A folded thread standing
// for more haplotypes than it names has none either, as the rest may hold
// another value
export function soleRowValues(
  graph: Pick<Graph, 'nodes' | 'paths'>,
  field: RowField,
) {
  return soleCaches[field](graph.nodes, [graph.paths], () => {
    const values = new Map<string, Set<string>>()
    for (const path of walksWhole(graph) ? (graph.paths ?? []) : []) {
      const names = walkNamesOf(path)
      const own = new Set(names.map(name => statedRowValue(path, name, field)))
      if ((path.count ?? 1) > names.length) {
        own.add('')
      }
      for (const id of path.nodeIds) {
        const held = values.get(id) ?? new Set<string>()
        for (const value of own) {
          held.add(value)
        }
        values.set(id, held)
      }
    }
    return new Map(
      [...values].flatMap(([id, held]) => {
        const [value = ''] = held
        return held.size === 1 && value !== '' ? [[id, value] as const] : []
      }),
    )
  })
}

// Whether a reference node lies on the contig `position` is on
export const onPositionContig = (
  node: GraphNode,
  { positionContig }: Pick<FieldContext, 'positionContig'>,
) => positionContig === undefined || node.stable?.refName === positionContig

// A copy takes the place of what it copies, so it draws in that one's colour
const copiedPosition = (
  { refName, start, end }: CopyOf,
  { positionContig }: Pick<FieldContext, 'positionContig'>,
) =>
  start !== undefined &&
  end !== undefined &&
  (positionContig === undefined || refName === positionContig)
    ? (start + end) / 2
    : undefined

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
  position: (node, context) =>
    node.copyOf
      ? copiedPosition(node.copyOf, context)
      : isBackbone(node) && onPositionContig(node, context)
        ? context.midpoints.get(node.id)
        : undefined,
  frequency: (node, { graph }) => nodeFrequency(node, graph),
  lifted: (node, { liftedNodes }) => liftedOf(liftedNodes, node.id),
  walk: (node, { graph }) => soleRowValues(graph, 'walk').get(node.id),
  sample: (node, { graph }) => soleRowValues(graph, 'sample').get(node.id),
  haplotype: (node, { graph }) =>
    soleRowValues(graph, 'haplotype').get(node.id),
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
    : columnValue(node, field, context)

// The fields with a node table column's cells read as the table writes them,
// 1.0 and not 1, as the classes of an ordinal scale are named
export const withTextColumn = <F extends FieldContext>(
  fields: F,
  column: string | undefined,
): F =>
  column !== undefined && fields.numericColumns().has(column)
    ? {
        ...fields,
        numericColumns: () =>
          new Set([...fields.numericColumns()].filter(c => c !== column)),
      }
    : fields

// A node's value in a column of the node table, a number where the column
// holds numbers alone
export function columnValue(
  node: GraphNode,
  column: string,
  context: FieldContext,
): FieldValue {
  const cell = node.fields?.[column]
  return cell !== undefined && context.numericColumns().has(column)
    ? cell === ''
      ? undefined
      : Number(cell)
    : cell
}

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

export const ROW_ACCESSORS: Record<RowField, (path: GraphPath) => FieldValue> =
  {
    walk: path => path.name,
    sample: path => sampleOf(path),
    haplotype: path => haplotypeOf(path),
  }

export const isRowField = (field: string): field is RowField =>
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
