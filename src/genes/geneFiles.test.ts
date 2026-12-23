import {
  genesFromBed,
  genesFromGff3Lines,
  genesFromText,
  mergedIntervals,
} from './geneFiles'

const row = (...cols: (string | number)[]) => cols.join('\t')
const gff = (
  refName: string,
  type: string,
  start: number,
  end: number,
  strand: string,
  attributes: string,
) => row(refName, 'test', type, start, end, '.', strand, '.', attributes)

test('mergedIntervals joins overlapping and touching intervals', () => {
  expect(
    mergedIntervals([
      { start: 50, end: 60 },
      { start: 0, end: 10 },
      { start: 5, end: 20 },
      { start: 20, end: 30 },
    ]),
  ).toEqual([
    { start: 0, end: 30 },
    { start: 50, end: 60 },
  ])
})

test("genesFromGff3Lines merges a RefSeq gene's transcripts' exons", () => {
  const genes = genesFromGff3Lines([
    '##gff-version 3',
    gff('chr6', 'gene', 101, 400, '-', 'ID=LPA;gene_id=LPA'),
    gff('chr6', 'transcript', 101, 400, '-', 'ID=NM_1;Parent=LPA;gene_id=LPA'),
    gff('chr6', 'exon', 101, 150, '-', 'ID=e1;Parent=NM_1;gene_id=LPA'),
    gff('chr6', 'CDS', 120, 150, '-', 'ID=c1;Parent=NM_1;gene_id=LPA'),
    gff('chr6', 'exon', 301, 400, '-', 'ID=e2;Parent=NM_1;gene_id=LPA'),
    gff('chr6', 'transcript', 131, 400, '-', 'ID=NM_2;Parent=LPA;gene_id=LPA'),
    gff('chr6', 'exon', 131, 200, '-', 'ID=e3;Parent=NM_2;gene_id=LPA'),
  ])
  expect(genes).toMatchObject([
    {
      name: 'LPA',
      refName: 'chr6',
      start: 100,
      end: 400,
      strand: -1,
      exons: [
        { start: 100, end: 200 },
        { start: 300, end: 400 },
      ],
    },
  ])
})

test('genesFromGff3Lines climbs Parent to the gene and names it by Name', () => {
  const genes = genesFromGff3Lines([
    gff('1', 'chromosome', 1, 1000, '.', 'ID=chromosome:1'),
    gff('1', 'exon', 11, 20, '+', 'Parent=transcript:T1'),
    gff('1', 'mRNA', 11, 50, '+', 'ID=transcript:T1;Parent=gene:G1'),
    gff('1', 'gene', 11, 50, '+', 'ID=gene:G1;Name=ABC%3B1;gene_id=G1'),
    gff('1', 'gene', 101, 150, '.', 'ID=gene:G2;gene_id=G2'),
    '##FASTA',
    gff('1', 'gene', 201, 250, '+', 'ID=gene:G3'),
  ])
  expect(genes).toMatchObject([
    {
      name: 'ABC;1',
      refName: '1',
      start: 10,
      end: 50,
      strand: 1,
      exons: [{ start: 10, end: 20 }],
    },
    {
      name: 'G2',
      refName: '1',
      start: 100,
      end: 150,
      strand: 0,
      exons: [{ start: 100, end: 150 }],
    },
  ])
})

// what a range read over an intron returns: the gene and its transcript,
// which span the window, and none of their exons
test('genesFromGff3Lines gives a gene no exons where only its intron is read', () => {
  const [gene] = genesFromGff3Lines([
    gff('chr1', 'gene', 1001, 9000, '+', 'ID=G;Name=DENND1B'),
    gff('chr1', 'mRNA', 1001, 9000, '+', 'ID=T;Parent=G'),
  ])
  expect(gene).toMatchObject({ name: 'DENND1B', start: 1000, exons: [] })
})

test('genesFromGff3Lines reads CDS where a transcript lists no exons', () => {
  const [gene] = genesFromGff3Lines([
    gff('chr1', 'gene', 1, 900, '+', 'ID=G'),
    gff('chr1', 'mRNA', 1, 900, '+', 'ID=T;Parent=G'),
    gff('chr1', 'CDS', 101, 200, '+', 'Parent=T'),
    gff('chr1', 'CDS', 501, 600, '+', 'Parent=T'),
  ])
  expect(gene!.exons).toEqual([
    { start: 100, end: 200 },
    { start: 500, end: 600 },
  ])
})

test("genesFromGff3Lines draws a bacterium's gene and CDS as one exon", () => {
  const [gene] = genesFromGff3Lines([
    gff('NC_1', 'gene', 101, 400, '+', 'ID=gene-b1;Name=thrA'),
    gff('NC_1', 'CDS', 101, 400, '+', 'ID=cds-b1;Parent=gene-b1'),
  ])
  expect(gene!.exons).toEqual([{ start: 100, end: 400 }])
})

test("genesFromGff3Lines skips the rest of NCBI's top level", () => {
  const genes = genesFromGff3Lines([
    gff('NC_1', 'region', 1, 5000, '+', 'ID=NC_1:1..5000'),
    gff('NC_1', 'enhancer', 11, 50, '.', 'ID=id-3f1c9a'),
    gff('NC_1', 'cDNA_match', 11, 50, '+', 'ID=aln1'),
    gff('NC_1', 'pseudogene', 101, 200, '+', 'ID=gene-P1;Name=P1'),
    gff('NC_1', 'ncRNA_gene', 301, 400, '-', 'ID=gene-N1;Name=N1'),
    gff('NC_1', 'CDS', 501, 600, '+', 'ID=cds-C1;Name=C1'),
    gff('NC_1', 'tRNA', 701, 780, '+', 'ID=rna-T1;gene=trnA'),
  ])
  expect(genes.map(g => g.name)).toEqual(['P1', 'N1', 'C1', 'trnA'])
})

test('genesFromGff3Lines spans every row of a gene that gene_id alone groups', () => {
  const genes = genesFromGff3Lines([
    gff('chr1', 'exon', 101, 200, '+', 'gene_id=G1;gene_name=ABC'),
    gff('chr1', 'exon', 801, 900, '+', 'gene_id=G1;gene_name=ABC'),
  ])
  expect(genes).toMatchObject([
    {
      name: 'ABC',
      refName: 'chr1',
      start: 100,
      end: 900,
      strand: 1,
      exons: [
        { start: 100, end: 200 },
        { start: 800, end: 900 },
      ],
    },
  ])
})

const gtf = (type: string, start: number, end: number, transcript?: string) =>
  gff(
    'chr1',
    type,
    start,
    end,
    '+',
    `gene_id "ENSG1.4"; ${transcript ? `transcript_id "${transcript}"; ` : ''}gene_name "ABC"; level 2;`,
  )

test("genesFromText reads a GENCODE GTF's quoted attributes as one gene", () => {
  const genes = genesFromText(
    [
      gtf('gene', 101, 900),
      gtf('transcript', 101, 900, 'ENST1'),
      gtf('exon', 101, 200, 'ENST1'),
      gtf('exon', 801, 900, 'ENST1'),
      gtf('transcript', 151, 600, 'ENST2'),
      gtf('exon', 151, 250, 'ENST2'),
      gtf('exon', 501, 600, 'ENST2'),
    ].join('\n'),
  )
  expect(genes).toMatchObject([
    {
      name: 'ABC',
      refName: 'chr1',
      start: 100,
      end: 900,
      strand: 1,
      exons: [
        { start: 100, end: 250 },
        { start: 500, end: 600 },
        { start: 800, end: 900 },
      ],
    },
  ])
})

// UCSC's GTFs list transcripts and no gene
test('genesFromText spans the transcripts of a GTF gene with no row of its own', () => {
  const [gene] = genesFromText(
    [
      gtf('transcript', 101, 400, 'T1'),
      gtf('exon', 101, 400, 'T1'),
      gtf('start_codon', 121, 123, 'T1'),
      gtf('transcript', 301, 900, 'T2'),
      gtf('exon', 301, 900, 'T2'),
    ].join('\n'),
  )
  expect(gene).toMatchObject({
    name: 'ABC',
    start: 100,
    end: 900,
    exons: [{ start: 100, end: 900 }],
  })
})

test.each([
  ['a gene row for each', ['gene', 'transcript', 'exon']],
  ['transcripts and no gene row, as UCSC writes', ['transcript', 'exon']],
  ['exons alone', ['exon']],
])(
  'one gene_id at two places in a GTF is a gene at each, given %s, not one over all between them',
  (_, types) => {
    const copy = (start: number, transcript: string) =>
      types.map(type =>
        gtf(type, start, start + 99, type === 'gene' ? undefined : transcript),
      )
    const genes = genesFromText(
      [...copy(101, 'T1'), ...copy(5001, 'T1_dup1')].join('\n'),
    )
    expect(genes.map(g => [g.name, g.start, g.end, g.exons])).toEqual([
      ['ABC', 100, 200, [{ start: 100, end: 200 }]],
      ['ABC', 5000, 5100, [{ start: 5000, end: 5100 }]],
    ])
  },
)

test('one gene_id on both strands of a place is a gene on each', () => {
  const minus = (line: string) => line.replace('\t+\t', '\t-\t')
  const genes = genesFromText(
    [
      gtf('transcript', 101, 400, 'T1'),
      gtf('exon', 101, 200, 'T1'),
      minus(gtf('transcript', 301, 900, 'T2')),
      minus(gtf('exon', 801, 900, 'T2')),
    ].join('\n'),
  )
  expect(genes.map(g => [g.strand, g.start, g.end, g.exons])).toEqual([
    [1, 100, 400, [{ start: 100, end: 200 }]],
    [-1, 300, 900, [{ start: 800, end: 900 }]],
  ])
})

test('genesFromText tells a BED3 file with CRLF line ends from GFF3', () => {
  expect(
    genesFromText(
      `${row('chr1', 100, 200)}\r\n${row('chr1', 300, 400)}\r\n`,
    ).map(g => [g.start, g.end]),
  ).toEqual([
    [100, 200],
    [300, 400],
  ])
})

// bedtools writes `.` in an empty name column
test('genesFromBed keeps rows named `.` apart', () => {
  const genes = genesFromBed(
    [row('chr6', 100, 200, '.'), row('chr6', 5000, 5100, '.')].join('\n'),
  )
  expect(genes.map(g => [g.name, g.start, g.end])).toEqual([
    ['chr6:101-200', 100, 200],
    ['chr6:5001-5100', 5000, 5100],
  ])
})

test('genesFromBed skips headers but not a contig named like one', () => {
  const genes = genesFromBed(
    [
      'track name=genes',
      'browser position chr6:1-100',
      row('track7', 100, 200, 'a'),
    ].join('\n'),
  )
  expect(genes.map(g => [g.refName, g.name])).toEqual([['track7', 'a']])
})

// CAT annotates each copy of a gene in a haplotype under the gene's name
test('genesFromBed keeps copies of a name apart down the contig', () => {
  const genes = genesFromBed(
    [
      row('ctg', 226_565, 236_000, 'AMY1C'),
      row('ctg', 284_484, 294_000, 'AMY1C'),
      row('ctg', 230_000, 238_000, 'AMY1C'),
    ].join('\n'),
  )
  expect(genes.map(g => [g.name, g.start, g.end])).toEqual([
    ['AMY1C', 226_565, 238_000],
    ['AMY1C', 284_484, 294_000],
  ])
})

test('genesFromBed keeps a name apart on opposite strands', () => {
  const genes = genesFromBed(
    [row('ctg', 100, 200, 'G', 0, '+'), row('ctg', 150, 250, 'G', 0, '-')].join(
      '\n',
    ),
  )
  expect(genes.map(g => [g.start, g.strand])).toEqual([
    [100, 1],
    [150, -1],
  ])
})

test('genesFromBed reads blocks and merges rows that share a name', () => {
  const genes = genesFromBed(
    [
      'track name=mine',
      '# a comment',
      row('chr6', 100, 400, 'G', 0, '+', 100, 400, 0, 2, '50,100,', '0,200,'),
      row('chr6', 150, 500, 'G', 0, '+', 150, 500, 0, 1, '100,', '0,'),
      row('chr6', 1000, 1100),
      '',
    ].join('\n'),
  )
  expect(genes).toMatchObject([
    {
      name: 'G',
      refName: 'chr6',
      start: 100,
      end: 500,
      strand: 1,
      exons: [
        { start: 100, end: 250 },
        { start: 300, end: 400 },
      ],
    },
    {
      name: 'chr6:1001-1100',
      refName: 'chr6',
      start: 1000,
      end: 1100,
      strand: 0,
      exons: [{ start: 1000, end: 1100 }],
    },
  ])
})

test('genesFromText tells BED from GFF3 by its columns', () => {
  expect(genesFromText(`track x\n${row('chr1', 0, 10, 'A')}\n`)[0]?.name).toBe(
    'A',
  )
  expect(
    genesFromText(
      `##gff-version 3\n${gff('chr1', 'gene', 1, 10, '+', 'ID=B')}\n`,
    )[0]?.name,
  ).toBe('B')
  expect(genesFromText('')).toEqual([])
})

test('genesFromText reads the format it is given over the one it sniffs', () => {
  const bed = `chrom\tstart\tend\tname\n${row('chr1', 0, 10, 'A')}\n`
  expect(genesFromText(bed)).toEqual([])
  expect(genesFromText(bed, 'bed').map(g => g.name)).toEqual(['A'])
})

test('genesFromText reads a GTF file under gtf as it does under gff3', () => {
  const file = [
    gff('chr1', 'gene', 1, 90, '+', 'gene_id "G1"; gene_name "ALPHA";'),
    gff('chr1', 'exon', 1, 30, '+', 'gene_id "G1"; transcript_id "T1";'),
    gff('chr1', 'exon', 60, 90, '+', 'gene_id "G1"; transcript_id "T1";'),
  ].join('\n')
  const read = genesFromText(file, 'gtf')
  expect(read.map(g => g.name)).toEqual(['ALPHA'])
  expect(read[0]?.exons).toHaveLength(2)
  expect(read).toEqual(genesFromText(file, 'gff3'))
})

test('a gene keeps the attributes of its own row, in lower case too, which genes.encoding.color may name', () => {
  const [gene] = genesFromGff3Lines([
    gff('chr1', 'gene', 101, 900, '+', 'ID=g1;Name=ABC;gene_biotype=lncRNA'),
    gff('chr1', 'exon', 101, 200, '+', 'Parent=g1;gene_biotype=other'),
  ])
  expect(gene!.fields).toEqual({
    ID: 'g1',
    id: 'g1',
    Name: 'ABC',
    name: 'ABC',
    gene_biotype: 'lncRNA',
  })
})

test('a gene has its coding sequence apart from its exons where the file states it', () => {
  // two transcripts, and a gene that codes for nothing
  const bed = genesFromBed(
    [
      'chr1\t100\t500\tA\t0\t+\t150\t420\t0\t2\t100,100\t0,300',
      'chr1\t100\t500\tA\t0\t+\t120\t180\t0\t2\t100,100\t0,300',
      'chr1\t900\t950\tRNA\t0\t+\t900\t900\t0\t1\t50\t0',
      'chr1\t960\t990\tPLAIN',
    ].join('\n'),
  )
  expect(bed.map(({ name, coding }) => [name, coding])).toEqual([
    [
      'A',
      [
        { start: 120, end: 200 },
        { start: 400, end: 420 },
      ],
    ],
    ['RNA', undefined],
    ['PLAIN', undefined],
  ])
  const [stated] = genesFromGff3Lines([
    'chr1\tx\tgene\t101\t500\t.\t+\t.\tID=g;Name=A',
    'chr1\tx\tmRNA\t101\t500\t.\t+\t.\tID=t;Parent=g',
    'chr1\tx\texon\t101\t500\t.\t+\t.\tParent=t',
    'chr1\tx\tCDS\t151\t420\t.\t+\t0\tParent=t',
  ])
  expect(stated).toMatchObject({
    exons: [{ start: 100, end: 500 }],
    coding: [{ start: 150, end: 420 }],
  })
})
