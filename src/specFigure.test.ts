import { readFileSync } from 'node:fs'

import { specFigureInputs } from './specFigure'

import type { GraphSpec } from './grammar/spec'

const HBB = readFileSync('test_data/hprc_hbb.gfa', 'utf8')

const rowsOf = async (rows: GraphSpec['rows'], walks?: GraphSpec['walks']) =>
  (
    await specFigureInputs(HBB, 'hbb', {
      data: { reference: 'GRCh38', region: 'chr11:5225460-5228501' },
      layout: { mode: 'anchored' },
      rows,
      ...(walks ? { walks } : {}),
    })
  ).options.walkStrip?.rows.rows.map(row => row.label)

test('the strip keeps the rows rows.kept names, the lifted walks under lifted, and sorts them by shared sequence under sort shared', async () => {
  const all = await rowsOf({ show: true })
  expect(all?.length).toBeGreaterThan(2)
  expect(await rowsOf({ show: true, kept: ['HG00128', 'HG00097'] })).toEqual([
    'HG00128#1',
    'HG00097#1',
  ])
  expect(
    await rowsOf({ show: true, kept: ['lifted'] }, [{ name: 'HG00099#1' }]),
  ).toEqual(['HG00099#1'])
  expect(
    await rowsOf({ show: true, kept: ['HG00128', 'lifted'] }, [
      { name: 'HG00099#1' },
    ]),
  ).toEqual(['HG00128#1', 'HG00099#1'])
  const shared = await rowsOf({ show: true, sort: 'shared' })
  expect(new Set(shared)).toEqual(new Set(all))
  expect(shared).not.toEqual(all)
})

test('the reference row boxes the genes genes.data.names lists, every gene where it lists none', async () => {
  const gene = (name: string, start: number, end: number) => ({
    name,
    refName: 'GRCh38#0#chr11',
    start,
    end,
    strand: 1,
    exons: [{ start, end }],
  })
  const boxed = async (genes: GraphSpec['genes']) => {
    const { options } = await specFigureInputs(
      HBB,
      'hbb',
      {
        data: { reference: 'GRCh38', region: 'chr11:5225460-5228501' },
        layout: { mode: 'anchored' },
        rows: { show: true },
        genes,
      },
      () =>
        Promise.resolve([
          gene('geneA', 5225600, 5226000),
          gene('geneB', 5227000, 5227400),
        ]),
    )
    return [...(options.walkStrip?.rowGenes?.values() ?? [])].flatMap(row =>
      row.map(placed => placed.name),
    )
  }
  expect(await boxed(undefined)).toEqual(['geneA', 'geneB'])
  expect(await boxed({ data: { names: ['geneB'] } })).toEqual(['geneB'])
})
