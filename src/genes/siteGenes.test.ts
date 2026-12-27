import { genesOverNode, namedGenePins } from './geneNames'
import { siteGenePins, siteGenes } from './siteGenes'

import type { SiteCarrier } from '../types'
import type { GeneModel } from './genePins'
import type { SiteGene, SiteGeneRead } from './siteGenes'

const carrier = (
  haplotype: string,
  o: Partial<SiteCarrier> = {},
): SiteCarrier => ({ path: `${haplotype}#c`, start: 1000, bp: 10_000, ...o })

// a gene of coding exons 100 bp long at its two ends, or of one with no coding
// sequence
const gene = (
  name: string,
  start: number,
  end: number,
  coding = true,
): GeneModel => {
  const exons = [
    { start, end: start + 100 },
    { start: end - 100, end },
  ]
  return {
    name,
    refName: 'c',
    start,
    end,
    strand: 1,
    exons,
    ...(coding ? { coding: exons } : {}),
  }
}

const read = (
  haplotype: string,
  genes: GeneModel[],
  o?: Partial<SiteCarrier>,
): SiteGeneRead => ({ carrier: carrier(haplotype, o), genes })

const at = (reads: SiteGeneRead[], reference: string[] = []) =>
  siteGenes(
    new Map([['ins:1+', reads]]),
    reference.map(name => ({ name })),
  ).get('ins:1+')!

// a gene some of the carriers read lack is followed by how many have it
const namesOf = (reads: SiteGeneRead[], reference?: string[]) =>
  at(reads, reference).map(({ gene: { name }, partial }) =>
    partial ? `${name} ${partial.having}/${partial.read}` : name,
  )

test('a gene whole in the site is placed by its share of it', () => {
  const [gstt1, ...rest] = at([read('A#1', [gene('GSTT1', 6000, 8000)])])
  expect(rest).toEqual([])
  expect(gstt1).toMatchObject({ span: [0.5, 0.7], held: 1 })
  expect(gstt1!.exons).toEqual([
    [0.5, 0.51],
    [0.69, 0.7],
  ])
})

test('on a walk run against the reference a gene is placed from the other end', () => {
  const [{ span, exons }] = at([
    read('A#1', [gene('GSTT1', 6000, 8000)], { reversed: true }),
  ]) as [SiteGene]
  expect(span.map(v => Number(v.toFixed(6)))).toEqual([0.3, 0.5])
  expect(exons[0]!.map(v => Number(v.toFixed(6)))).toEqual([0.49, 0.5])
})

test('a gene the site holds less than three quarters of is not named', () => {
  expect(namesOf([read('A#1', [gene('GSTT4', 0, 2000)])])).toEqual([])
  expect(namesOf([read('A#1', [gene('GSTT4', 400, 2900)])])).toEqual(['GSTT4'])
})

test("two copies the site's ends cut are one gene, by both their names", () => {
  const reads = [
    read('A#1', [gene('C4A', 2000, 12_000), gene('C4B', 0, 1100, true)]),
  ]
  // 90% of C4A runs off one end, and 9% of C4B is in at the other
  const [c4, ...rest] = at(reads)
  expect(rest).toEqual([])
  expect(c4!.gene.name).toBe('C4A/B')
  expect(c4!.held).toBeCloseTo(0.991, 2)
  expect(c4!.exons).toHaveLength(2)
})

test('two near-whole copies cut at each end stay two genes', () => {
  expect(
    namesOf([
      read('A#1', [gene('C4A', 900, 1900), gene('C4B', 10_100, 11_100)]),
    ]),
  ).toEqual(['C4A', 'C4B'])
})

test('a gene some of the carriers read lack is given with how many have it', () => {
  const named = (having: number, of: number) =>
    namesOf(
      Array.from({ length: of }, (_, i) =>
        read(`A${i}#1`, i < having ? [gene('C4A', 3000, 5000)] : []),
      ),
    )
  expect(named(5, 5)).toEqual(['C4A'])
  expect(named(1, 1)).toEqual(['C4A'])
  expect(named(4, 5)).toEqual(['C4A 4/5'])
  expect(named(1, 5)).toEqual(['C4A 1/5'])
  expect(named(0, 2)).toEqual([])
  expect(named(0, 0)).toEqual([])
})

test('of the genes that not each carrier has, those most have together are given', () => {
  // the 82 kb insertion at chr1:161.613 Mb, which some take 1.6 kb of
  const b = gene('FCGR3B', 1000, 2000)
  const c = gene('FCGR2C', 5000, 7000)
  const a = gene('FCGR3A', 1000, 2000)
  expect(
    namesOf([
      read('A#1', []),
      read('B#1', [b]),
      read('C#1', [a, c]),
      read('D#1', [b, c]),
      read('E#1', [b, c]),
      read('F#1', []),
      read('G#1', []),
    ]),
  ).toEqual(['FCGR3B 3/7', 'FCGR2C 3/7'])
  // beside a gene each has, at the places of one carrier that has both
  const amy1 = gene('AMY1C', 6000, 8000)
  const both = [gene('AMY2A', 3000, 5000), gene('AMY1C', 7000, 9000)]
  const sites = [read('A#1', [amy1]), read('B#1', both), read('C#1', [amy1])]
  expect(namesOf(sites)).toEqual(['AMY2A 1/3', 'AMY1C'])
  expect(at(sites)[1]!.span).toEqual([0.6, 0.8])
  // as many have each: the one with more genes
  expect(namesOf([read('A#1', [b]), read('B#1', [b, c])])).toEqual([
    'FCGR3B',
    'FCGR2C 1/2',
  ])
})

test("a gene some carriers lack does not join its name to another site's", () => {
  const byNode = siteGenes(
    new Map([
      ['ins:1+', [read('A#1', [gene('FCGR3A', 1000, 2000)])]],
      ['ins:2+', [read('A#1', [gene('FCGR3B', 1000, 2000)]), read('B#1', [])]],
    ]),
  )
  expect(
    [...byNode.values()].map(g => g.map(({ gene: { name } }) => name)),
  ).toEqual([['FCGR3A'], ['FCGR3B']])
})

test('carriers that differ in the copy give each name they have for it', () => {
  const has = (name: string) => [gene(name, 3000, 5000)]
  expect(
    namesOf([
      read('A#1', has('AMY1C')),
      read('B#1', has('AMY1B')),
      read('C#1', has('AMY1A')),
    ]),
  ).toEqual(['AMY1A/B/C'])
  expect(
    namesOf([read('A#1', has('GSTT2')), read('B#1', has('GSTT2B'))]),
  ).toEqual(['GSTT2/GSTT2B'])
})

test('where the carriers have different genes in one place, the one most have is given', () => {
  const ds4 = gene('KIR2DS4', 3000, 5000)
  const dl1 = gene('KIR2DL1', 3100, 5400)
  const dl4 = gene('KIR2DL4', 6000, 8000)
  expect(
    namesOf([
      read('A#1', [dl1, dl4]),
      read('B#1', [ds4, dl4]),
      read('C#1', [ds4, dl4]),
    ]),
  ).toEqual(['KIR2DS4 2/3', 'KIR2DL4'])
})

test('the name copies share gives way to one that says which, unless the reference has a gene of that name', () => {
  const has = (name: string) => [gene(name, 3000, 5000)]
  const reads = (a: string, b: string) => [
    read('A#1', has(a)),
    read('B#1', has(b)),
  ]
  expect(namesOf(reads('C4', 'C4A'), ['C4A', 'C4B'])).toEqual(['C4A'])
  expect(namesOf(reads('C4', 'C4'), ['C4A', 'C4B'])).toEqual(['C4'])
  expect(namesOf(reads('GSTT2', 'GSTT2B'), ['GSTT2', 'GSTT2B'])).toEqual([
    'GSTT2/GSTT2B',
  ])
  // the site's ends cut the copy, and the lesser piece holds the exon that names it
  const cut = [gene('C4', 2000, 12_000), gene('C4B', 0, 1100)]
  expect(namesOf([read('A#1', cut)], ['C4A', 'C4B'])).toEqual(['C4B'])
})

test('a gene whose letter the carriers agree on keeps it, beside one they do not', () => {
  const has = (first: string, second: string) => [
    gene(first, 2000, 4000),
    gene(second, 6000, 8000),
  ]
  const byNode = siteGenes(
    new Map([
      [
        'ins:1+',
        [
          read('A#1', has('AMY1A', 'AMY1C')),
          read('B#1', has('AMY1A', 'AMY1B')),
        ],
      ],
      ['ins:2+', [read('A#1', has('AMY2A', 'AMY1C'))]],
    ]),
  )
  expect(
    [...byNode.values()].map(g => g.map(({ gene: { name } }) => name)),
  ).toEqual([
    ['AMY1A/B/C', 'AMY1A/B/C'],
    ['AMY2A', 'AMY1A/B/C'],
  ])
})

test('a site with no coding gene names none where another site has one', () => {
  const byNode = siteGenes(
    new Map([
      ['ins:1+', [read('A#1', [gene('ACTG1P4', 3000, 5000, false)])]],
      ['ins:2+', [read('A#1', [gene('AMY2A', 3000, 5000)])]],
    ]),
  )
  expect([...byNode].map(([node, held]) => [node, held.length])).toEqual([
    ['ins:1+', 0],
    ['ins:2+', 1],
  ])
})

test('a gene with no coding sequence is left out beside one with some', () => {
  const tnxa = gene('TNXA', 6000, 8000, false)
  expect(namesOf([read('A#1', [gene('C4A', 2000, 4000), tnxa])])).toEqual([
    'C4A',
  ])
  expect(namesOf([read('A#1', [tnxa])])).toEqual(['TNXA'])
})

test("a site's gene is named on its node though the reference carries it", () => {
  const line = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]
  const [onSite] = siteGenePins(
    [
      {
        id: 'ins:1+',
        name: 'ins:1',
        length: 10_000,
        depth: 2,
        walkedBy: ['A#1', 'B#1'],
      },
      { id: '1+', name: '1', length: 10_000, depth: 2 },
    ],
    new Map([['ins:1+', at([read('A#1', [gene('GSTM1', 6000, 8000)])])]]),
    { 'ins:1+': line, '1+': line },
  )
  expect(onSite).toMatchObject({
    onSite: { haplotypes: 2 },
    walks: 2,
    at: { x: 60, y: 0 },
  })
  expect(onSite!.exonsByNode[0]!.stretches[0]!.map(p => p.x)).toEqual([50, 51])
  expect(genesOverNode([onSite!], 'ins:1+')).toEqual(['GSTM1 · A#1'])
  const reference = {
    ...onSite!,
    gene: { ...onSite!.gene, refName: 'GRCh38#0#chr1' },
    nodeIds: new Set(['1+']),
    onReference: true,
    onSite: undefined,
  }
  const again = { ...onSite!, nodeIds: new Set(['ins:2+']) }
  expect(
    namedGenePins([reference, onSite!, again]).map(({ name, note, pin }) => [
      name,
      note,
      [...pin.nodeIds],
    ]),
  ).toEqual([
    ['GSTM1', undefined, ['1+']],
    ['GSTM1', ', 2 hap.', ['ins:1+']],
    ['GSTM1', ', 2 hap.', ['ins:2+']],
  ])
})

test('several copies of a gene on one site are named once, and with no count where none is asked', () => {
  const nodes = [
    {
      id: 'ins:1+',
      name: 'ins:1',
      length: 10_000,
      depth: 1,
      walkedBy: ['A#1'],
    },
  ]
  const line = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]
  const bySite = at([
    read('A#1', [gene('HPR', 1000, 2000), gene('HPR', 5000, 6000)]),
  ])
  const labelled = (sites: typeof bySite, counted?: boolean) =>
    namedGenePins(
      siteGenePins(
        nodes,
        new Map([['ins:1+', sites]]),
        { 'ins:1+': line },
        counted,
      ),
    ).map(({ name, note, pin }) => [name, note, pin.at.x])
  expect(labelled(bySite)).toEqual([['HPR', ', 1 hap.', 5]])
  expect(labelled(bySite, false)).toEqual([['HPR', '', 5]])
  const some = at([read('A#1', [gene('HPR', 1000, 2000)]), read('B#1', [])])
  expect(labelled(some)).toEqual([['HPR', ', 1 of 2 hap.', 5]])
  expect(labelled(some, false)).toEqual([['HPR', '', 5]])
})
