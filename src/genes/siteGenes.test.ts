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

const namesOf = (reads: SiteGeneRead[], reference?: string[]) =>
  at(reads, reference).map(g => `${g.gene.name}${g.unsure ? '?' : ''}`)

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

test('a gene is named where more than half of the carriers read have it, and as unsure where fewer do', () => {
  const has = [gene('C4A', 3000, 5000)]
  expect(
    namesOf([read('A#1', has), read('B#1', []), read('C#1', has)]),
  ).toEqual(['C4A'])
  expect(namesOf([read('A#1', has), read('B#1', [])])).toEqual(['C4A?'])
  expect(namesOf([read('A#1', []), read('B#1', []), read('C#1', has)])).toEqual(
    ['C4A?'],
  )
  expect(namesOf([read('A#1', []), read('B#1', [])])).toEqual([])
  expect(namesOf([])).toEqual([])
})

test('beside a gene most of the carriers have, one that fewer have is left out', () => {
  const amy1 = gene('AMY1C', 6000, 8000)
  const both = [gene('AMY2A', 3000, 5000), amy1]
  expect(
    namesOf([read('A#1', both), read('B#1', [amy1]), read('C#1', [amy1])]),
  ).toEqual(['AMY1C'])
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

test('no gene is named where the carriers have different ones in one place', () => {
  const ds4 = gene('KIR2DS4', 3000, 5000)
  const dl1 = gene('KIR2DL1', 3100, 5400)
  const dl4 = gene('KIR2DL4', 6000, 8000)
  expect(
    namesOf([
      read('A#1', [ds4, dl4]),
      read('B#1', [ds4, dl4]),
      read('C#1', [dl1, dl4]),
    ]),
  ).toEqual(['KIR2DL4'])
  expect(namesOf([read('A#1', [ds4]), read('B#1', [dl1])])).toEqual([])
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
    ['GSTM1', ', 2 hap., may not be extra', ['ins:1+']],
    ['GSTM1', ', 2 hap., may not be extra', ['ins:2+']],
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
        undefined,
        counted,
      ),
    ).map(({ name, note, pin }) => [name, note, pin.at.x])
  expect(labelled(bySite)).toEqual([['HPR', ', 1 hap., may not be extra', 5]])
  expect(labelled(bySite, false)).toEqual([['HPR', '', 5]])
  expect(
    labelled(
      bySite.map(held => ({ ...held, unsure: true as const })),
      false,
    ),
  ).toEqual([['HPR', '?', 5]])
})

// The reference 0-60 kb in three nodes, whose middle one holds a gene over
// 22-28 kb, and a 10 kb insertion at 50 kb. `skip` walk the insertion and not the
// middle node, `keep` walk both
function drawing(o: { skip: string[]; keep: string[]; end?: number }) {
  const all = [...o.skip, ...o.keep, 'R#0']
  const stretch = (start: number, end: number, walkedBy: string[]) => ({
    id: `${start}+`,
    name: `${start}`,
    length: end - start,
    depth: walkedBy.length,
    stable: { refName: 'chr1', start, rank: 0 },
    walkedBy,
  })
  return [
    stretch(0, 20_000, all),
    stretch(20_000, 30_000, [...o.keep, 'R#0']),
    stretch(30_000, 50_000, all),
    stretch(50_000, o.end ?? 70_000, all),
    {
      id: 'ins:1+',
      name: 'ins:1',
      length: 10_000,
      depth: all.length - 1,
      site: { leaves: 50_000, rejoins: 50_000 },
      walkedBy: [...o.skip, ...o.keep],
    },
  ]
}

const labelsOf = (
  nodes: ReturnType<typeof drawing>,
  onLoop: string[],
  onReference?: GeneModel[],
) =>
  namedGenePins(
    siteGenePins(
      nodes,
      siteGenes(
        new Map([
          ['ins:1+', onLoop.map(name => read('A#1', [gene(name, 3000, 5000)]))],
        ]),
      ),
      {
        'ins:1+': [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ],
      },
      onReference,
    ),
  ).map(({ name, note }) => `${name}${note}`)

test('a label says in how many haplotypes the gene is an extra copy, those that skip the reference one having it only here', () => {
  const gstm1 = [{ ...gene('GSTM1', 22_000, 28_000), refName: 'chr1' }]
  const label = (skip: string[], keep: string[], end?: number) =>
    labelsOf(drawing({ skip, keep, end }), ['GSTM1'], gstm1)
  expect(label(['A#1', 'B#1'], ['C#1'])).toEqual([
    'GSTM1, extra copy in 1 of 3 hap.',
  ])
  expect(label(['A#1', 'B#1'], [])).toEqual(['GSTM1, 2 hap., no extra copy'])
  expect(label([], ['A#1', 'B#1'])).toEqual(['GSTM1, extra copy in 2 hap.'])
  // the drawing ends 5 kb past a 10 kb insertion, beyond which a haplotype may
  // skip a copy
  expect(label(['A#1'], ['C#1'], 55_000)).toEqual([
    'GSTM1, 2 hap., may not be extra',
  ])
})

test('a label gives the haplotypes alone of a gene the drawn reference lacks, and says where the drawing does not tell', () => {
  const nodes = drawing({ skip: ['A#1'], keep: ['B#1'] })
  expect(labelsOf(nodes, ['GSTT1'], [])).toEqual(['GSTT1, 2 hap.'])
  const past = { ...gene('GSTT1', 65_000, 90_000), refName: 'chr1' }
  const untold = ['GSTT1, 2 hap., may not be extra']
  // the reference's own runs past the drawing, or ends short of it
  expect(labelsOf(nodes, ['GSTT1'], [past])).toEqual(untold)
  expect(
    labelsOf(
      drawing({ skip: ['A#1'], keep: ['B#1'], end: 55_000 }),
      ['GSTT1'],
      [],
    ),
  ).toEqual(untold)
  // no gene of the reference's was read
  expect(labelsOf(nodes, ['GSTT1'])).toEqual(untold)
})

test("a gene with the name the reference's copies share is one of them, and AMY2A is not AMY2B", () => {
  const nodes = drawing({ skip: ['A#1'], keep: ['B#1'] })
  const amy = (name: string) => [
    { ...gene(name, 22_000, 28_000), refName: 'chr1' },
  ]
  expect(labelsOf(nodes, ['AMY1'], amy('AMY1A'))).toEqual([
    'AMY1, extra copy in 1 of 2 hap.',
  ])
  expect(labelsOf(nodes, ['AMY2A'], amy('AMY2B'))).toEqual(['AMY2A, 2 hap.'])
})

test('copies the annotations do not tell apart are counted together', () => {
  // C4B is skipped by A, whose third C4 the insertion then is not
  const copies = [
    { ...gene('C4A', 2000, 8000), refName: 'chr1' },
    { ...gene('C4B', 22_000, 28_000), refName: 'chr1' },
  ]
  expect(
    labelsOf(drawing({ skip: ['A#1'], keep: ['B#1'] }), ['C4A', 'C4B'], copies),
  ).toEqual(['C4A/B, extra copy in 1 of 2 hap.'])
})
