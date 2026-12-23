// agent-docs/graph-grammar.md's field, table and mark blocks: each field with
// the keys the reader accepts it under (readGraphSpec, probed field by field),
// each table figureData returns with its columns, read off a drawn graph, and
// each mark with the tables that hold it

import { gfaFigureData } from '../../src/figureData.ts'
import { MARK_KINDS } from '../../src/grammar/descriptions.ts'
import { readGraphSpec, specPaths } from '../../src/grammar/read.ts'
import {
  GENE_FIELDS,
  LANE_FIELDS,
  LINK_FIELDS,
  NODE_FIELDS,
  SITE_FIELDS,
  THREAD_FIELDS,
  TUBE_FIELDS,
} from '../../src/grammar/spec.ts'
import {
  ARROW_MARKS,
  LINK_MARKS,
  NODE_MARKS,
  TIP_MARKS,
} from '../../src/renderer/types.ts'
import {
  code,
  markdownTable,
  sourceHeader,
  writeBlocks,
} from '@jbrowse/autogen'

export const GENERATOR = 'scripts/autogen/grammarDoc.ts'
const FILE = 'agent-docs/graph-grammar.md'
const SOURCE = {
  path: 'src/grammar',
  url: 'https://github.com/GMOD/bandage-core/tree/main/src/grammar',
}

const ROW_NAMES = [
  'Nodes',
  'Links',
  'Lanes',
  'Sites',
  'Threads',
  'Genes',
  'Rows and tubes',
] as const

type Rows = (typeof ROW_NAMES)[number]

const FIELDS: Record<Rows, readonly string[]> = {
  Nodes: NODE_FIELDS,
  Links: LINK_FIELDS,
  Lanes: LANE_FIELDS,
  Sites: SITE_FIELDS,
  Threads: THREAD_FIELDS,
  Genes: GENE_FIELDS,
  'Rows and tubes': TUBE_FIELDS,
}

// the rows each part's field keys read; labels.reference.field names a label,
// not a column
const ROWS_OF_PART: Record<string, Rows | undefined> = {
  nodes: 'Nodes',
  'labels.nodes': 'Nodes',
  links: 'Links',
  deletions: 'Links',
  'walks[]': 'Lanes',
  sites: 'Sites',
  threads: 'Threads',
  genes: 'Genes',
  tubes: 'Rows and tubes',
  facet: 'Rows and tubes',
  'labels.loops': 'Rows and tubes',
  'labels.reference': undefined,
}

const TABLES: readonly { name: string; rows: Rows; data: object }[] = [
  { name: 'data.nodes', rows: 'Nodes', data: { nodes: { url: 'nodes.tsv' } } },
  { name: 'genes.data', rows: 'Genes', data: {} },
  {
    name: 'data.samples',
    rows: 'Rows and tubes',
    data: { samples: { url: 'samples.tsv' } },
  },
]

const A_COLUMN = 'a column of no built-in name'

const partOf = (key: string) =>
  Object.keys(ROWS_OF_PART)
    .filter(part => key.startsWith(`${part}.`))
    .toSorted((a, b) => b.length - a.length)[0]

function rowsOf(key: string) {
  const part = partOf(key)
  if (part === undefined) {
    throw new Error(
      `${key} takes a field: add its part to ROWS_OF_PART in ${GENERATOR}`,
    )
  }
  return ROWS_OF_PART[part]
}

function stating(key: string, value: unknown): Record<string, unknown> {
  const [head = '', ...rest] = key.split('.')
  const inner = rest.length > 0 ? stating(rest.join('.'), value) : value
  return head.endsWith('[]')
    ? { [head.slice(0, -2)]: [inner] }
    : { [head]: inner }
}

const accepts = (key: string, field: string, data?: object) =>
  !(
    readGraphSpec({ ...stating(key, field), ...(data ? { data } : {}) })
      .problems ?? []
  ).some(problem => problem.path.replace(/\[\d+\]/g, '[]') === key)

const keysTaking = (keys: readonly string[], field: string, data?: object) =>
  keys
    .filter(key => accepts(key, field, data))
    .map(key => code(key.replace(/\.field$/, '')))
    .join(', ')

export function fieldRows() {
  const fieldKeys = specPaths()
    .map(p => p.path)
    .filter(path => path.endsWith('.field'))
  const keysOf = (rows: Rows) => fieldKeys.filter(key => rowsOf(key) === rows)
  return ROW_NAMES.flatMap(rows => [
    ...FIELDS[rows].map(field => ({
      rows,
      name: field,
      field: code(field),
      keys: keysTaking(keysOf(rows), field),
    })),
    ...TABLES.filter(table => table.rows === rows).map(table => ({
      rows,
      name: table.name,
      field: `a column of ${code(table.name)}`,
      keys: keysTaking(keysOf(rows), A_COLUMN, table.data),
    })),
  ])
}

function fieldsBlock() {
  return [
    sourceHeader({
      what: "the field tables in `spec.ts` and the reader's answer to each field under each key",
      ...SOURCE,
    }),
    markdownTable(
      ['Rows', 'Field', 'Keys that take it'],
      fieldRows().map(({ rows, field, keys }) => [
        rows,
        field,
        keys || 'none: a column only',
      ]),
    ),
  ].join('\n\n')
}

const GFA = [
  'H\tVN:Z:1.1',
  'S\t1\tACGTACGTAC',
  'S\t2\tA',
  'S\t3\tC',
  'S\t4\tGGGGGGGGGG',
  'L\t1\t+\t2\t+\t0M',
  'L\t1\t+\t3\t+\t0M',
  'L\t2\t+\t4\t+\t0M',
  'L\t3\t+\t4\t+\t0M',
  'W\tref\t0\tchr1\t0\t21\t>1>2>4',
  'W\tHG1\t1\tchr1\t0\t21\t>1>3>4',
].join('\n')

const isTable = (value: unknown): value is Record<string, unknown[]> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every(column => Array.isArray(column))

async function tablesBlock() {
  const data = await gfaFigureData(GFA, 'graph', {
    walks: [{ name: 'HG1#1#chr1' }],
  })
  return [
    sourceHeader({
      what: 'the tables `figureData` returns for a small graph with one walk lifted',
      path: 'src/figureData.ts',
      url: 'https://github.com/GMOD/bandage-core/blob/main/src/figureData.ts',
    }),
    markdownTable(
      ['Table', 'Columns'],
      Object.entries(data).flatMap(([name, value]) =>
        isTable(value)
          ? [
              [
                code(name),
                Object.keys(value)
                  .map(column => code(column))
                  .join(', '),
              ],
            ]
          : [],
      ),
    ),
  ].join('\n\n')
}

const MARKS_OF_TABLE: Record<string, readonly string[]> = {
  nodes: NODE_MARKS,
  edges: LINK_MARKS,
  arrows: ARROW_MARKS,
  tips: TIP_MARKS,
}

function marksBlock() {
  return [
    sourceHeader({
      what: 'the marks in `renderer/types.ts` and `MARK_KINDS` in `descriptions.ts`',
      path: 'src/renderer/types.ts',
      url: 'https://github.com/GMOD/bandage-core/blob/main/src/renderer/types.ts',
    }),
    markdownTable(
      ['Mark', 'Tables', 'What it painted'],
      Object.entries(MARK_KINDS).map(([mark, kind]) => [
        code(mark),
        Object.entries(MARKS_OF_TABLE)
          .filter(([, marks]) => marks.includes(mark))
          .map(([table]) => code(table))
          .join(', '),
        kind,
      ]),
    ),
  ].join('\n\n')
}

export async function grammarDocBlocks() {
  return [
    { file: FILE, name: 'fields', content: fieldsBlock() },
    { file: FILE, name: 'tables', content: await tablesBlock() },
    { file: FILE, name: 'marks', content: marksBlock() },
  ]
}

if (import.meta.main) {
  writeBlocks(await grammarDocBlocks(), GENERATOR)
}
