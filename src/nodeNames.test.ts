import { figureSvg } from './figure'
import { figureData, laidOutGraph } from './figureData'
import { readGraphSpec } from './grammar/read'
import { resolveGraphSpec } from './grammar/resolve'
import { nodeTableFromText } from './nodeTable'

const GFA = `S\t1\t*\tLN:i:400
S\t2\t*\tLN:i:300
S\t3\t*\tLN:i:500
L\t1\t+\t2\t+\t0M
L\t2\t+\t3\t+\t0M
P\tring\t1+,2+,3+\t*`

const TABLE = nodeTableFromText(
  'node\tlabel\tgene\n1\tJ\tcob\n2\tE\tcob\n3\tB\tcoxIII\n',
)

const spec = {
  data: { nodes: { url: 'node-labels.tsv' } },
  labels: { nodes: { field: 'label' }, lengths: { show: false } },
}

const names = (d: ReturnType<typeof figureData>) =>
  d.labels.kind.flatMap((kind, i) =>
    kind === 'name' ? [[d.labels.item[i], d.labels.text[i]]] : [],
  )

test('labels.nodes.field writes each node its value from the node table data.nodes reads, the longest node first', async () => {
  const { graph, layout } = await laidOutGraph(GFA, 'names', spec, TABLE)
  expect(names(figureData(graph, layout, { spec }))).toEqual([
    ['3+', 'B'],
    ['1+', 'J'],
    ['2+', 'E'],
  ])
  const svg = figureSvg(graph, layout, { spec })
  expect(svg).toContain('>J</text>')
  expect(svg).toContain('>E</text>')
})

test('a node with no row in the table goes unnamed', async () => {
  const partial = nodeTableFromText('node\tlabel\n1\tJ\n')
  const { graph, layout } = await laidOutGraph(GFA, 'names', spec, partial)
  expect(names(figureData(graph, layout, { spec }))).toEqual([['1+', 'J']])
})

test("labels.nodes.field names a node field of the grammar's with no table", async () => {
  const own = { labels: { nodes: { field: 'node' } } }
  const { graph, layout } = await laidOutGraph(GFA, 'names', own)
  expect(names(figureData(graph, layout, { spec: own }))).toEqual([
    ['3+', '3+'],
    ['1+', '1+'],
    ['2+', '2+'],
  ])
})

test('a node table column is a node field any node channel may name, each of its values a colour of its own', async () => {
  const coloured = {
    ...spec,
    nodes: { encoding: { color: { field: 'gene' } } },
  }
  const { graph, layout } = await laidOutGraph(GFA, 'names', coloured, TABLE)
  const d = figureData(graph, layout, { spec: coloured })
  const colorOf = (node: string) => d.nodes.color[d.nodes.node.indexOf(node)]
  expect(colorOf('1+')).toBe(colorOf('2+'))
  expect(colorOf('1+')).not.toBe(colorOf('3+'))
})

test('the reader takes a column only where data.nodes names a table', () => {
  expect(readGraphSpec(spec).problems).toBeUndefined()
  expect(
    readGraphSpec({ labels: { nodes: { field: 'label' } } }).problems,
  ).toEqual([
    {
      path: 'labels.nodes.field',
      message:
        'takes one of node, order, depth, haplotypes, length, rank, position, frequency, walk, sample, haplotype, or a column of data.nodes',
    },
  ])
})

test('a column no node has falls back to unset, and says so', async () => {
  const { graph } = await laidOutGraph(GFA, 'names', spec, TABLE)
  const missing = { ...spec, labels: { nodes: { field: 'nickname' } } }
  expect(resolveGraphSpec(missing, graph).fallbacks).toContainEqual({
    path: 'labels.nodes.field',
    code: 'column-unheld',
    level: 'unhonoured',
    stated: 'nickname',
    drew: null,
    reason:
      'names nickname, which no node of data.nodes has, so it draws as unset',
  })
})

test("a node table's header starts with node", () => {
  expect(() => nodeTableFromText('id\tlabel\n1\tJ\n')).toThrow(
    "a node table's header starts with the column node, not id",
  )
})
