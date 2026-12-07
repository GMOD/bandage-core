import type { Graph } from './types'

// data.nodes read: each node's row by its segment name, its columns by name
export type NodeTable = ReadonlyMap<string, Readonly<Record<string, string>>>

const cellsOf = (line: string) => line.split('\t').map(cell => cell.trim())

// A node table's text: a TSV whose header names its columns, the first of
// them `node`, and a row per node by its segment name
export function nodeTableFromText(text: string): NodeTable {
  const [header, ...rows] = text
    .split(/\r?\n/)
    .filter(line => line.trim() !== '' && !line.startsWith('#'))
  const [first, ...columns] = cellsOf(header ?? '')
  if (first !== 'node') {
    throw new Error(
      `a node table's header starts with the column node, not ${first === undefined || first === '' ? 'nothing' : first}`,
    )
  }
  return new Map(
    rows.map(line => {
      const [node = '', ...cells] = cellsOf(line)
      return [
        node,
        Object.fromEntries(
          columns.map((column, i) => [column, cells[i] ?? '']),
        ),
      ] as const
    }),
  )
}

// The graph with each node's row of the table as its fields
export const withNodeTable = (graph: Graph, table: NodeTable | undefined) =>
  table
    ? {
        ...graph,
        nodes: graph.nodes.map(node => {
          const row = table.get(node.name)
          return row ? { ...node, fields: row } : node
        }),
      }
    : graph
