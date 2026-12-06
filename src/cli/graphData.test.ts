import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { specFigureInputs } from '../specFigure'
import {
  checkHonoured,
  cliRefusals,
  dataFormat,
  hostRefusals,
  readWalkFile,
} from './graphData'

import type { GraphData, GraphSpec } from '../grammar/spec'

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

test('data.unabridged reads in full the walks it names, then as many others as fit, where the file abridges them', async () => {
  const cut = (unabridged?: 'auto' | boolean | string[]) =>
    read({ url: 'drawnedge.R.walks.gz', region: 'chr:0-30000', unabridged })
  const hollow = async (unabridged?: 'auto' | boolean | string[]) => {
    const { tables, abridged } = await cut(unabridged)
    return {
      placeholders: placeholders(tables),
      hollow: abridged.hollow.map(walk => walk.haplotype),
      inFull: abridged.inFull,
    }
  }
  expect(await hollow()).toEqual(await hollow('auto'))
  expect(await hollow(false)).toMatchObject({ placeholders: 2, inFull: [] })
  for (const named of [['H#1#h'], ['H#1'], ['H'], true] as const) {
    expect(
      await hollow(typeof named === 'boolean' ? named : [...named]),
    ).toMatchObject({ placeholders: 0, hollow: [] })
  }
  expect((await hollow(['H'])).inFull).toContain('H#1#h')
})

test('a figure cut counts the haplotypes it leaves length only', async () => {
  const { abridged } = await read({
    url: 'drawnedge.R.walks.gz',
    region: 'chr:0-30000',
    unabridged: false,
  })
  expect(abridged.hollowHaplotypes).toBeGreaterThan(0)
  expect(abridged.haplotypes).toBeGreaterThanOrEqual(abridged.hollowHaplotypes)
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

const GFA = { url: 'a.gfa.gz' }
const GBZ = { url: 'a.gbz.db', region: 'chr1:0-1000' }
const WALKS = { url: 'a.GRCh38.walks.gz', region: 'chr1:0-1000' }

const refusedPaths = (spec: GraphSpec) =>
  cliRefusals(spec).map(refusal => refusal.path)

test('every data key each format reads is honoured', () => {
  expect(
    refusedPaths({
      data: {
        ...GFA,
        format: { type: 'gfa' },
        region: 'chr1:0-1000',
        reference: 'GRCh38',
        haplotypes: ['HG002'],
        frequencies: { s1: 0.5 },
      },
      rows: { show: true },
    }),
  ).toEqual([])
  expect(
    refusedPaths({
      data: {
        ...GBZ,
        format: { type: 'gbz' },
        index: 'a.haplotype-index.db',
        reference: 'GRCh38',
        haplotypes: ['HG002'],
        context: 0,
        snarls: 'none',
        limits: { nodes: 10, bp: 1000 },
      },
    }),
  ).toEqual([])
  expect(
    refusedPaths({
      data: {
        ...WALKS,
        format: { type: 'walks' },
        index: 'a.GRCh38.walks.gz.idx',
        reference: 'GRCh38',
        haplotypes: ['HG002'],
        unabridged: ['HG002#1#chr1'],
        context: 0,
        links: 'between',
        limits: { nodes: 10, bp: 1000 },
      },
    }),
  ).toEqual([])
})

test.each([
  ['a GFA file', GFA, 'data.index', { index: 'a.idx' }],
  ['a GFA file', GFA, 'data.links', { links: 'between' }],
  ['a GFA file', GFA, 'data.unabridged', { unabridged: ['HG002#1#chr1'] }],
  ['a GFA file', GFA, 'data.context', { context: 0 }],
  ['a GFA file', GFA, 'data.snarls', { snarls: 'none' }],
  ['a GFA file', GFA, 'data.haplotypes', { haplotypes: ['HG002'] }],
  ['a GFA file', GFA, 'data.limits.nodes', { limits: { nodes: 10 } }],
  ['a GFA file', GFA, 'data.limits.bp', { limits: { bp: 1000 } }],
  ['a GFA file', GFA, 'data.hops', { hops: 1 }],
  ['a GFA file', GFA, 'data.resolution', { resolution: 'fine' }],
  ['a GFA file', GFA, 'data.samples', { samples: { url: 's.tsv' } }],
  ['a gbz database', GBZ, 'data.links', { links: 'walked' }],
  ['a gbz database', GBZ, 'data.unabridged', { unabridged: ['HG002#1#chr1'] }],
  ['a gbz database', GBZ, 'data.limits.bp', { limits: { bp: 999 } }],
  ['a gbz database', GBZ, 'data.region', { region: undefined }],
  ['a gbz database', GBZ, 'data.hops', { hops: 1 }],
  ['a gbz database', GBZ, 'data.resolution', { resolution: 'coarse' }],
  ['a gbz database', GBZ, 'data.samples', { samples: { url: 's.tsv' } }],
  ['a walk file', WALKS, 'data.snarls', { snarls: 'contained' }],
  ['a walk file', WALKS, 'data.limits.bp', { limits: { bp: 999 } }],
  ['a walk file', WALKS, 'data.region', { region: undefined }],
  ['a walk file', WALKS, 'data.hops', { hops: 1 }],
  ['a walk file', WALKS, 'data.resolution', { resolution: 'coarse' }],
  ['a walk file', WALKS, 'data.samples', { samples: { url: 's.tsv' } }],
  ['no file', {}, 'data.url', {}],
] satisfies [string, GraphData, string, GraphData][])(
  '%s refuses %s',
  (_, source, refused, keys) => {
    expect(refusedPaths({ data: { ...source, ...keys } })).toEqual([refused])
  },
)

test('a region longer than data.limits.bp is refused, saying how long each is', () => {
  expect(cliRefusals({ data: { ...WALKS, limits: { bp: 999 } } })).toEqual([
    {
      path: 'data.limits.bp',
      message: 'is 999 bp, and data.region spans 1000 bp',
    },
  ])
})

test("gfa-to-tabix's node and link index is refused, naming the formats read", () => {
  const refusals = cliRefusals({
    data: { url: 'a.graph.bed.gz', format: { type: 'tabix' } },
  })
  expect(refusals.map(refusal => refusal.path)).toEqual(['data.format.type'])
  expect(refusals[0]?.message).toMatch(
    /GfaTabixAdapter reads; bandage-figure reads gfa, gbz and walks/,
  )
})

test('the CLI throws before any read, naming each key it cannot honour and why', () => {
  expect(() => {
    checkHonoured({
      data: { ...GFA, links: 'between', samples: { url: 's' } },
    })
  }).toThrow(
    'the spec asks what bandage-figure cannot honour: data.links picks the links a walk-file cut keeps, and a GFA file is read whole, with every link; data.samples is a sample table, which bandage-figure does not read',
  )
  expect(() => {
    checkHonoured({ data: GFA })
  }).not.toThrow()
})

test('bandage-figure refuses the host-drawn keys a spec states, and says why no genes draw from hubs alone', () => {
  expect(
    hostRefusals({
      hover: 'nodes',
      strip: { show: true },
      repeats: { key: 'KIV-2' },
      genes: { data: { hubs: ['hub.txt'], contigs: { chr6: 'NC_000006.12' } } },
    }).map(p => p.path),
  ).toEqual(['hover', 'strip.show', 'repeats.key', 'genes.data.hubs'])
  expect(
    hostRefusals({ genes: { data: { hubs: ['hub.txt'] } } })[0]?.message,
  ).toMatch(/so no genes draw$/)
  expect(
    hostRefusals({
      genes: { data: { url: 'genes.gff3', contigs: { chr6: 'NC_000006.12' } } },
      labels: { lengths: { show: false } },
    }),
  ).toEqual([])
})
