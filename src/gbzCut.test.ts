import { HPRC_GBZ, cutGbzRegion, gbzLocations, parseRegion } from './gbzCut'
import { walkRowReadout } from './layout/walkRowDraw'
import { walkRows } from './layout/walkRows'
import { loadGraph } from './pipeline'

test('`hprc` keeps an index the source names', () => {
  expect(gbzLocations({ db: 'hprc', index: 'mine.db' })).toEqual({
    db: HPRC_GBZ.db,
    index: 'mine.db',
  })
  expect(gbzLocations({ db: 'hprc' })).toEqual(HPRC_GBZ)
  expect(gbzLocations({ db: 'a.gbz.db' })).toEqual({
    db: 'a.gbz.db',
    index: undefined,
  })
})

test('a region reads its bounds, commas and all', () => {
  expect(parseRegion(' chr6:160,614,798-160,647,758 ')).toEqual({
    refName: 'chr6',
    start: 160_614_798,
    end: 160_647_758,
  })
})

test('a region may name a contig with colons', () => {
  expect(parseRegion('HLA:01:5-10')).toEqual({
    refName: 'HLA:01',
    start: 5,
    end: 10,
  })
})

test('a region that ends at or before its start is refused', () => {
  expect(() => parseRegion('chr1:100-50')).toThrow('ends at or before')
  expect(() => parseRegion('chr1:100-100')).toThrow('ends at or before')
})

const noPaths = { paths: () => Promise.resolve([]) } as never

test.each([
  ['CHM13', 'CHM13'],
  ['_gbwt_ref', '_gbwt_ref'],
  ['hg38', 'GRCh38'],
  [undefined, 'GRCh38'],
])(
  'a cut asked for %s on a GRCh38 graph resolves against %s',
  async (asked, sample) => {
    await expect(
      cutGbzRegion(
        { base: noPaths, referenceSamples: ['GRCh38'] },
        { region: 'chr1:1-10', referenceSample: asked },
      ),
    ).rejects.toThrow(`${sample} has no indexed path named chr1`)
  },
)

test('a cut on a graph naming no reference sample needs one asked for', async () => {
  await expect(
    cutGbzRegion(
      { base: noPaths, referenceSamples: [] },
      { region: 'chr1:1-10' },
    ),
  ).rejects.toThrow('names no reference sample')
})

// What panbandage and bandage-figure load: the text of a cut
test("a region's GFA states that it counts no node the reference passes more than once, so loading it calls no bp a walk's own", async () => {
  const gfa = [
    'H\tVN:Z:1.1\tRS:Z:GRCh38',
    'S\t1\tACGT',
    'S\t2\tAAAAAA',
    'S\t3\tTTT',
    'S\t4\tGG',
    'L\t1\t+\t2\t+\t0M',
    'L\t2\t+\t4\t+\t0M',
    'L\t1\t+\t3\t+\t0M',
    'L\t3\t+\t4\t+\t0M',
    'W\tGRCh38\t0\tchr6\t100\t112\t>1>2>4',
    'W\tHG002\t1\tCM1.1\t5\t14\t>1>3>4',
    '',
  ].join('\n')
  const base = {
    paths: () =>
      Promise.resolve([
        {
          isIndexed: true,
          name: { sample: 'GRCh38', contig: 'chr6', haplotype: 0 },
        },
      ]),
    getSubgraphs: () =>
      Promise.resolve([{ toGFA: () => Promise.resolve(gfa) }]),
  } as never
  const { text, region } = await cutGbzRegion(
    { base, referenceSamples: ['GRCh38'] },
    { region: 'chr6:105-109' },
  )
  const graph = loadGraph(text, 'cut')
  const bars = walkRows(graph, region)!
  expect(graph.revisited).toBeNaN()
  expect(bars.rows.map(row => walkRowReadout(row, bars.reference))).toEqual([
    "3 bp off GRCh38's path in place of GRCh38's 6 bp",
  ])
  expect(loadGraph(gfa, 'whole').revisited).toBe(0)
})

test.each([
  [undefined, 100_000],
  [7, 7],
])(
  'a cut asked for a node limit of %s walks at most %s nodes',
  async (nodeLimit, limit) => {
    const asked: number[] = []
    const base = {
      paths: () =>
        Promise.resolve([
          {
            isIndexed: true,
            name: { sample: 'GRCh38', contig: 'chr6', haplotype: 0 },
          },
        ]),
      getSubgraphs: (opts: { limit: number }) => {
        asked.push(opts.limit)
        return Promise.resolve([])
      },
    } as never
    await cutGbzRegion(
      { base, referenceSamples: ['GRCh38'] },
      { region: 'chr6:105-109', nodeLimit },
    )
    expect(asked).toEqual([limit])
  },
)
