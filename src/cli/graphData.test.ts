import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { hollowByHaplotype, hollowWalks } from '@gmod/gfa-tabix'

import { resolveGraphSpec } from '../grammar/resolve'
import { walkOverlapsText } from '../graphLabels'
import { transformedGraph } from '../graphTransform'
import { loadGraph } from '../pipeline'
import { specFigureInputs } from '../specFigure'
import {
  checkHonoured,
  cliFallbacks,
  cliRefusals,
  dataFormat,
  fallbackWarnings,
  readWalkFile,
  unabridgedRefusal,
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
  const hollow = async (unabridged?: GraphData['unabridged']) => {
    const { tables, abridged } = await read({
      url: 'drawnedge.R.walks.gz',
      region: 'chr:0-30000',
      unabridged,
    })
    return {
      placeholders: placeholders(tables),
      hollow: hollowWalks(abridged).map(walk => walk.haplotype),
      inFull: abridged.replay.read,
    }
  }
  expect(await hollow()).toEqual(await hollow('auto'))
  expect(await hollow('none')).toMatchObject({ placeholders: 2, inFull: [] })
  expect(await hollow({ only: [] })).toEqual(await hollow('none'))
  for (const named of [
    ['H#1#h'],
    ['H#1'],
    ['H'],
    'all',
    { only: ['H', 'G'] },
  ] as const) {
    expect(await hollow(named)).toMatchObject({ placeholders: 0, hollow: [] })
  }
  expect(await hollow({ only: ['H'] })).toMatchObject({
    placeholders: 1,
    hollow: ['G#1'],
    inFull: ['H#1#h'],
  })
  expect((await hollow(['H'])).inFull).toContain('H#1#h')
})

const MISSED = {
  walks: [
    {
      name: 'H#1#h',
      haplotype: 'H#1',
      bp: 70_000,
      fragmentBp: 70_000,
      status: 'tooLarge' as const,
      requestedAs: 'H',
      advice: { fitsBp: 12_000, zoomHelps: true },
    },
  ],
  haplotypes: 3,
  requested: ['H'],
  unmatched: [],
  advice: { fitsBp: 12_000, zoomHelps: true },
  region: {
    refName: 'R#0#chr',
    start: 0,
    end: 30_000,
    context: 1000,
    contained: false,
    attachBp: 65_536,
  },
  replay: { read: [], windowOnly: [] },
}

test('a figure is refused where a walk data.unabridged names stayed length only, or a name matches no haplotype', async () => {
  const refusal = async (unabridged: GraphData['unabridged']) => {
    const { abridged } = await read({
      url: 'drawnedge.R.walks.gz',
      region: 'chr:0-30000',
      unabridged,
    })
    return unabridgedRefusal(abridged, 'chr:0-30000')
  }
  expect(await refusal('auto')).toBeUndefined()
  expect(await refusal('none')).toBeUndefined()
  expect(await refusal(['H'])).toBeUndefined()
  expect(await refusal(['H', 'HG0002', 'NA1'])).toBe(
    'No haplotype over chr:0-30000 matches "HG0002" or "NA1" in unabridged: name each by sample ("G"), haplotype ("G#1") or sequence ("G#1#g")',
  )
  expect(await refusal({ only: ['nobody'] })).toBe(
    'No haplotype over chr:0-30000 matches "nobody" in unabridged: name each by sample ("G"), haplotype ("G#1") or sequence ("G#1#g")',
  )
  expect(unabridgedRefusal(MISSED, 'chr:0-30000')).toBe(
    'H is too large to read in full here, so it stays length only. Use a smaller region.',
  )
  const crowded = {
    name: 'G#1#g',
    haplotype: 'G#1',
    bp: 6,
    fragmentBp: 6,
    status: 'crowded' as const,
    requestedAs: 'G',
  }
  expect(
    unabridgedRefusal(
      {
        ...MISSED,
        walks: [...MISSED.walks, crowded],
        requested: ['H', 'G'],
      },
      'chr:0-30000',
    ),
  ).toBe(
    'H is too large to read in full here, so it stays length only. Use a smaller region. G stays length only to make room for the haplotypes read in full. Read fewer haplotypes in full.',
  )
})

test('a figure cut counts the haplotypes it leaves length only', async () => {
  const { abridged } = await read({
    url: 'drawnedge.R.walks.gz',
    region: 'chr:0-30000',
    unabridged: 'none',
  })
  const hollow = hollowByHaplotype(abridged).length
  expect(hollow).toBeGreaterThan(0)
  expect(abridged.haplotypes).toBeGreaterThanOrEqual(hollow)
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

const leftOut = (spec: GraphSpec) =>
  cliFallbacks(spec).map(({ path: key, code, level }) => ({ key, code, level }))

const unused = (key: string, code = 'source-inapplicable') => ({
  key,
  code,
  level: 'inapplicable',
})

test('every data key each format reads is honoured', () => {
  const honoured: GraphSpec[] = [
    {
      data: {
        ...GFA,
        format: { type: 'gfa' },
        region: 'chr1:0-1000',
        reference: 'GRCh38',
        haplotypes: ['HG002'],
        frequencies: { s1: 0.5 },
      },
      rows: { show: true },
    },
    {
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
    },
    {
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
    },
  ]
  for (const spec of honoured) {
    expect(refusedPaths(spec)).toEqual([])
    expect(leftOut(spec)).toEqual([])
  }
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
  ['a gbz database', GBZ, 'data.links', { links: 'walked' }],
  [
    'a gbz database',
    GBZ,
    'data.unabridged',
    { unabridged: { only: ['HG002'] } },
  ],
  ['a walk file', WALKS, 'data.snarls', { snarls: 'contained' }],
] satisfies [string, GraphData, string, GraphData][])(
  '%s is read without %s, which picks what another kind of source reads, and it is named as a fallback',
  (_, source, key, keys) => {
    const spec = { data: { ...source, ...keys } }
    expect(refusedPaths(spec)).toEqual([])
    expect(leftOut(spec)).toEqual([unused(key)])
  },
)

test.each([
  ['a GFA file', GFA],
  ['a gbz database', GBZ],
  ['a walk file', WALKS],
] satisfies [string, GraphData][])(
  "%s is read without the keys a host's adapter reads, each named as a host-drawn fallback",
  (_, source) => {
    const spec: GraphSpec = {
      data: {
        ...source,
        hops: 1,
        resolution: 'coarse',
        samples: { url: 's.tsv' },
      },
    }
    expect(refusedPaths(spec)).toEqual([])
    expect(leftOut(spec)).toEqual([
      unused('data.hops', 'host-drawn'),
      unused('data.resolution', 'host-drawn'),
      unused('data.samples', 'host-drawn'),
    ])
  },
)

test.each([
  ['a gbz database', GBZ, 'data.limits.bp', { limits: { bp: 999 } }],
  ['a gbz database', GBZ, 'data.region', { region: undefined }],
  ['a walk file', WALKS, 'data.limits.bp', { limits: { bp: 999 } }],
  ['a walk file', WALKS, 'data.region', { region: undefined }],
  ['no file', {}, 'data.url', {}],
] satisfies [string, GraphData, string, GraphData][])(
  '%s refuses %s, without which no figure can be made as asked',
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

test('the CLI throws before any read only where no figure can be made, naming each key and why', () => {
  expect(() => {
    checkHonoured({ data: { region: 'chr1:0-1000' } })
  }).toThrow(
    'the spec asks what bandage-figure cannot honour: data.url is missing, and names the graph bandage-figure reads',
  )
  expect(() => {
    checkHonoured({
      data: { ...GFA, links: 'between', samples: { url: 's' } },
      hover: 'everything',
    })
  }).not.toThrow()
})

test('a key bandage-figure draws without is a warning that says why, where it stopped the figure', () => {
  const spec: GraphSpec = {
    data: { ...GFA, links: 'between', samples: { url: 's' }, hops: 2 },
  }
  expect(cliFallbacks(spec)).toEqual([
    {
      path: 'data.links',
      code: 'source-inapplicable',
      level: 'inapplicable',
      stated: 'between',
      drew: null,
      reason:
        'picks the links a walk-file cut keeps, and a GFA file is read whole, with every link',
    },
    {
      path: 'data.hops',
      code: 'host-drawn',
      level: 'inapplicable',
      stated: 2,
      drew: null,
      reason:
        "counts the link hops a cut of a tabix segment index follows past the region, which GGV's GfaTabixAdapter reads, and a GFA file is read whole",
    },
    {
      path: 'data.samples',
      code: 'host-drawn',
      level: 'inapplicable',
      stated: { url: 's' },
      drew: null,
      reason: 'is a sample table, which bandage-figure does not read',
    },
  ])
  expect(
    fallbackWarnings(cliFallbacks(spec), loadGraph(FIVE_WALKS, 'toy.gfa'), ''),
  ).toEqual([
    'data.links picks the links a walk-file cut keeps, and a GFA file is read whole, with every link',
    "data.hops counts the link hops a cut of a tabix segment index follows past the region, which GGV's GfaTabixAdapter reads, and a GFA file is read whole",
    'data.samples is a sample table, which bandage-figure does not read',
  ])
})

test("a spec a host's pane wrote is drawn by bandage-figure, each key only a host draws named as a host-drawn fallback, and one stated false as nothing", () => {
  const pane: GraphSpec = {
    data: GFA,
    hover: 'everything',
    extent: 'view',
    heightMode: 'grow',
    growMaxHeight: 600,
    strip: { show: true },
    labels: { repeats: { show: false } },
    repeats: { key: 'KIV-2' },
    genes: { data: { hubs: ['hub.txt'], contigs: { chr6: 'NC_000006.12' } } },
  }
  expect(() => {
    checkHonoured(pane)
  }).not.toThrow()
  expect(
    cliFallbacks(pane).map(({ path: key, reason }) => [key, reason]),
  ).toEqual([
    [
      'heightMode',
      "is a host's to draw (a host's pane fits its height to the drawing), and bandage-figure draws no pane",
    ],
    [
      'growMaxHeight',
      "is a host's to draw (a host's pane grows to it, under heightMode), and bandage-figure draws no pane",
    ],
    [
      'hover',
      "is a host's to draw (what the pointer lights in a host's pane), and bandage-figure draws no pane",
    ],
    [
      'extent',
      "is a host's to draw (how much of the cut a host's pane scrolls over), and bandage-figure draws no pane",
    ],
    [
      'strip.show',
      "is a host's to draw (the reference strip over a drawing in a linear view), and bandage-figure draws no pane",
    ],
    [
      'repeats.key',
      "is a host's to draw (the repeat array GGV's walk rows tile by), and bandage-figure draws no pane",
    ],
    [
      'genes.data.hubs',
      'names the track hubs a host reads genes from, and bandage-figure reads genes from genes.data.url alone, which the spec does not name, so no genes draw',
    ],
  ])
  expect(cliFallbacks(pane).map(({ code, level }) => [code, level])).toEqual(
    Array.from({ length: 7 }, () => ['host-drawn', 'inapplicable']),
  )
  expect(
    cliFallbacks({
      data: GFA,
      genes: { data: { url: 'genes.gff3', contigs: { chr6: 'NC_000006.12' } } },
      labels: { lengths: { show: false } },
    }),
  ).toEqual([])
})

const FIVE_WALKS = [
  'S\ta\tACGT',
  'S\tb\tAC',
  'L\ta\t+\tb\t+\t0M',
  'W\tREF\t0\tchr1\t0\t6\t>a>b',
  ...['EUR1\t1\tctg1', 'EUR1\t2\tctg2', 'AFR1\t1\tctg3', 'AFR1\t2\tctg4'].map(
    walk => `W\t${walk}\t0\t6\t>a>b`,
  ),
].join('\n')

function warningsOf(spec: GraphSpec, gfa = FIVE_WALKS) {
  const graph = loadGraph(gfa, 'toy.gfa')
  const { fallbacks } = resolveGraphSpec(spec, graph)
  return fallbackWarnings(fallbacks, graph, 'toy.gfa')
}

test('walks over overlapping links are warned of, with or without a data.url, folded or not, and overlaps no walk crosses are not', () => {
  const overlapping = FIVE_WALKS.replace('0M', '1M')
  const warning =
    'data.url has overlapping links: 5 walks cross links whose segments overlap by up to 1 bp, so lengths and positions along them count the shared sequence twice'
  expect(warningsOf({}, overlapping)).toEqual([warning])
  expect(warningsOf({ data: GFA }, overlapping)).toEqual([warning])
  expect(warningsOf({}, FIVE_WALKS)).toEqual([])
  expect(
    warningsOf({}, overlapping.split('\n').slice(0, 3).join('\n')),
  ).toEqual([])
  const fold: GraphSpec = { transform: [{ type: 'fold', threshold: 100 }] }
  const folded = transformedGraph(loadGraph(overlapping, 'toy.gfa'), fold)
  expect(folded.threadFold).toBeDefined()
  expect(folded.walkOverlaps).toEqual({ walks: 5, largestBp: 1 })
  expect(walkOverlapsText({ walks: 1, largestBp: 55 })).toBe(
    '1 walk crosses links whose segments overlap by up to 55 bp, so lengths and positions along it count the shared sequence twice',
  )
})

test('a walk name no walk has is warned of once, in one line with the walks the graph does have, where a second line repeated it', () => {
  expect(warningsOf({ walks: [{ name: 'EUR1#1' }, { name: 'NOPE' }] })).toEqual(
    [
      'walks[1].name names no walk in the graph: not lifted; "NOPE" is none of toy.gfa\'s walks, REF#0#chr1, EUR1#1#ctg1, EUR1#2#ctg2, AFR1#1#ctg3, …',
    ],
  )
  expect(warningsOf({ walks: [{ name: 'EUR1' }] })).toEqual([
    'walks[0].name begins 2 walks, EUR1#1#ctg1, EUR1#2#ctg2: none lifted; name one in full',
  ])
  expect(
    warningsOf({ walks: [{ name: 'NOPE' }] }, 'S\ta\tACGT\nS\tb\tAC'),
  ).toEqual([
    'walks[0].name names no walk in the graph: not lifted; "NOPE" is none of toy.gfa\'s walks, for it has none',
  ])
})

test('a default the graph took for an unset key is no warning, and its record says so by its level', () => {
  const graph = loadGraph(FIVE_WALKS, 'toy.gfa')
  expect(resolveGraphSpec({}, graph).fallbacks.map(f => f.level)).toEqual([
    'default',
  ])
  expect(warningsOf({})).toEqual([])
})
