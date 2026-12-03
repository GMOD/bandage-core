import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { specFigureInputs } from '../specFigure'
import { dataFormat, readWalkFile } from './graphData'

import type { GraphData } from '../grammar/spec'

const resolve = (location: string) => path.resolve('test_data/walks8', location)

const read = (data: Partial<GraphData> & { url: string; region: string }) =>
  readWalkFile(data, resolve)

const placeholders = (tables: { nodes: { placeholders?: Uint8Array } }) =>
  [...(tables.nodes.placeholders ?? [])].filter(Boolean).length

test('a url names its format where data.format does not', () => {
  expect(dataFormat({ url: 'a.GRCh38.walks.gz' })).toBe('walks')
  expect(dataFormat({ url: 'a.gbz.db' })).toBe('gbz')
  expect(dataFormat({ url: 'hprc' })).toBe('gbz')
  expect(dataFormat({ url: 'a.gfa.gz' })).toBe('gfa')
  expect(dataFormat({ url: 'a.walks.gz', format: { type: 'gfa' } })).toBe('gfa')
})

test("a walk file is cut to the region, every haplotype's walk with the reference's", async () => {
  const { tables, name } = await read({
    url: 'orient.GRCh38.walks.gz',
    region: 'chr1:0-10000',
  })
  expect(name).toBe('GRCh38 chr1:0-10000')
  expect(new Set(tables.walks.names)).toEqual(
    new Set([
      'GRCh38#0#chr1',
      'HG00097#1#b',
      'HG00099#1#c',
      'HG01123#1#d',
      'HG01960#1#a',
    ]),
  )
})

test('data.haplotypes keeps the reference and the haplotypes it names', async () => {
  const { tables } = await read({
    url: 'orient.GRCh38.walks.gz',
    region: 'chr1:0-10000',
    haplotypes: ['HG00099'],
  })
  expect(tables.walks.names).toEqual(['GRCh38#0#chr1', 'HG00099#1#c'])
})

test("data.links: 'between' keeps the links other haplotypes take between the nodes kept", async () => {
  const links = async (drawn: GraphData['links']) =>
    (
      await read({
        url: 'orient.GRCh38.walks.gz',
        region: 'chr1:0-10000',
        haplotypes: ['HG00099'],
        links: drawn,
      })
    ).tables.links.from.length
  expect(await links('walked')).toBe(9)
  expect(await links('between')).toBe(12)
})

test('data.expand reads the walks it names whole, where a cut abridges them', async () => {
  const cut = (expand?: string[]) =>
    read({ url: 'drawnedge.R.walks.gz', region: 'chr:0-30000', expand })
  expect(placeholders((await cut()).tables)).toBe(2)
  expect(placeholders((await cut(['H#1#h'])).tables)).toBe(1)
})

test('data.context is the graph kept past the region', async () => {
  const nodes = async (context: number) =>
    (
      await read({
        url: 'follow.GRCh38.walks.gz',
        region: 'chr1:0-600',
        context,
      })
    ).tables.nodes.lengths.length
  expect(await nodes(0)).toBe(2)
  expect(await nodes(2000)).toBe(8)
})

test('data.limits.nodes refuses a cut of more nodes', async () => {
  await expect(
    read({
      url: 'orient.GRCh38.walks.gz',
      region: 'chr1:0-10000',
      limits: { nodes: 3 },
    }),
  ).rejects.toThrow('Zoom in')
})

test('data.reference names the sample the region lies on, by itself or by a walk of it', async () => {
  const cut = (reference: string) =>
    read({ url: 'orient.GRCh38.walks.gz', region: 'chr1:0-10000', reference })
  expect((await cut('GRCh38#0#chr1')).name).toBe('GRCh38 chr1:0-10000')
  await expect(cut('CHM13')).rejects.toThrow('no sequence chr1 on CHM13')
})

test('data.index names the directory the walk file is read through', async () => {
  const cut = (index: string) =>
    read({ url: 'orient.GRCh38.walks.gz', region: 'chr1:0-10000', index })
  expect(
    (await cut('orient.GRCh38.walks.gz.idx')).tables.walks.names,
  ).toHaveLength(6)
  await expect(cut('absent.walks.gz.idx')).rejects.toThrow(
    'absent.walks.gz.idx',
  )
})

test('a walk file cut lays out and draws the walk rows its GFA does', async () => {
  const spec = {
    data: { url: 'follow.GRCh38.walks.gz', region: 'chr1:0-6000' },
    rows: { show: true },
  }
  const { tables, name } = await read(spec.data)
  const drawn = async (source: string | typeof tables) => {
    const { graph, options } = await specFigureInputs(source, name, spec)
    return {
      nodes: new Set(graph.nodes.map(node => node.name)),
      rows: options.walkStrip?.rows.rows.map(row => row.label),
    }
  }
  const walks = await drawn(tables)
  const gfa = await drawn(await readFile(resolve('follow.GRCh38.gfa'), 'utf8'))
  expect(walks.rows).toEqual(['HG002#1', 'HG002#2', 'HG003#1'])
  expect(walks.rows).toEqual(gfa.rows)
  expect([...walks.nodes].every(node => gfa.nodes.has(node))).toBe(true)
  expect(walks.nodes.has('20')).toBe(true)
})
