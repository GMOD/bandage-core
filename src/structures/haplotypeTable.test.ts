import { loadGraph } from '../pipeline'
import { haplotypeGenes } from './haplotypeGenes'
import { haplotypeTable } from './haplotypeTable'
import { haplotypeStructures } from './structures'

import type { GeneModel } from '../genes/genePins'

const LENGTHS = { a: 4000, b: 4000, c: 4000, d: 4000, e: 4000, x: 3000 }

function graphOf(walks: readonly (readonly [name: string, steps: string])[]) {
  const bp = (steps: string) =>
    [...steps.matchAll(/[<>](\w)/g)].reduce(
      (sum, [, id]) => sum + LENGTHS[id as keyof typeof LENGTHS],
      0,
    )
  return loadGraph(
    [
      'H\tVN:Z:1.1',
      ...Object.entries(LENGTHS).map(([id, n]) => `S\t${id}\t*\tLN:i:${n}`),
      'L\ta\t+\tb\t+\t0M',
      ...walks.map(
        ([name, steps]) =>
          `W\t${name.split('#').join('\t')}\t0\t${bp(steps)}\t${steps}`,
      ),
    ].join('\n'),
    'toy',
    { referencePath: 'REF#0#chr1' },
  )
}

const gene = (name: string, refName: string, start: number): GeneModel => ({
  name,
  refName,
  start,
  end: start + 1000,
  strand: 1,
  exons: [{ start, end: start + 1000 }],
})

const structures = haplotypeStructures(
  graphOf([
    ['REF#0#chr1', '>a>b>c>d>e'],
    ['S10#1#ctg', '>a>b>c>d>e'],
    ['S2#1#ctg', '>a>c>d>e'],
    ['S2#2#ctg', '>a>b<c>d>x>e'],
    ['S3#1#ctg', '>a>b'],
  ]),
  1000,
)!

const rowsOf = (table: string) =>
  table
    .trimEnd()
    .split('\n')
    .map(line => line.split('\t'))

test('a line for each haplotype, in the order of their names, with its variants by place and size, and NA for one that breaks off', () => {
  expect(rowsOf(haplotypeTable(structures))).toEqual([
    ['haplotype', 'sample', 'contig', 'start', 'end', 'strand', 'variants'],
    ['S2#1', 'S2', 'ctg', '1', '16000', '+', 'deletion:4001-8000:-4000'],
    [
      'S2#2',
      'S2',
      'ctg',
      '1',
      '23000',
      '+',
      'inversion:8001-12000;insertion:16000:+3000',
    ],
    ['S3#1', 'S3', 'NA', 'NA', 'NA', 'NA', 'NA'],
    ['S10#1', 'S10', 'ctg', '1', '20000', '+', 'none'],
  ])
})

test('a gene the edge cuts is not in the name of the column of a near copy that is counted', () => {
  const genes = [gene('NEAR', 'chr1', 5000), gene('CUT', 'chr1', 19_500)]
  const own = new Map([
    ['S10#1', [gene('CUT', 'ctg', 5000), gene('CUT', 'ctg', 19_500)]],
  ])
  const annotated = haplotypeGenes(structures, genes, name => own.get(name))
  expect(annotated.groups.map(({ names }) => names)).toEqual([['NEAR', 'CUT']])
  const [heads, ...rows] = rowsOf(haplotypeTable(structures, genes, annotated))
  expect(heads!.slice(7)).toEqual(['NEAR'])
  expect(rows.find(([name]) => name === 'S10#1')!.slice(7)).toEqual(['1'])
})

test('how many of each gene a haplotype has, NA where it has no annotation, and no column for a gene the edge of the region cuts', () => {
  const genes = [
    gene('GONE', 'chr1', 5000),
    gene('KEPT', 'chr1', 13_000),
    gene('CUT', 'chr1', 19_500),
  ]
  const own = new Map([
    ['S2#1', [gene('KEPT', 'ctg', 9000), gene('CUT', 'ctg', 15_500)]],
    [
      'S2#2',
      [
        gene('GONE', 'ctg', 5000),
        gene('KEPT', 'ctg', 13_000),
        gene('CUT', 'ctg', 22_500),
      ],
    ],
  ])
  const table = haplotypeTable(
    structures,
    genes,
    haplotypeGenes(structures, genes, name => own.get(name)),
  )
  expect(rowsOf(table).map(row => [row[0], ...row.slice(7)])).toEqual([
    ['haplotype', 'GONE', 'KEPT'],
    ['S2#1', '0', '1'],
    ['S2#2', '1', '1'],
    ['S3#1', 'NA', 'NA'],
    ['S10#1', 'NA', 'NA'],
  ])
})
