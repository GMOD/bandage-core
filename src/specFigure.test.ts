import { readFileSync } from 'node:fs'

import { figureSvg } from './figure'
import { figureScene } from './figureScene'
import { specFigureInputs } from './specFigure'

import type { GraphSpec } from './grammar/spec'
import type { Graph } from './types'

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

const FOLDED = (() => {
  const seq = (bp: number) => 'A'.repeat(bp)
  const each = [...Array(10).keys()]
  const ref = each.map(i => `>r${i}`).join('')
  const carrier = each.map(i => `${i === 5 ? '>sv' : ''}>r${i}>i${i}`).join('')
  const links = each.flatMap(i => [
    ...(i < 9 ? [`r${i}\t+\tr${i + 1}`, `i${i}\t+\tr${i + 1}`] : []),
    `r${i}\t+\ti${i}`,
  ])
  return [
    'H\tVN:Z:1.1',
    ...each.flatMap(i => [`S\tr${i}\t${seq(1000)}`, `S\ti${i}\t${seq(90)}`]),
    `S\tsv\t${seq(3000)}`,
    ...[...links, 'i4\t+\tsv', 'sv\t+\tr5'].map(link => `L\t${link}\t+\t0M`),
    `W\tGRCh38\t0\tchr6\t0\t10000\t${ref}`,
    `W\tHG1\t1\tc1\t0\t13900\t${carrier}`,
    `W\tHG2\t1\tc2\t0\t10000\t${ref}`,
    `W\tHG3\t1\tc3\t0\t10000\t${ref}`,
  ].join('\n')
})()

const GENE = {
  name: 'geneA',
  refName: 'GRCh38#0#chr6',
  start: 2000,
  end: 4000,
  strand: 1,
  exons: [{ start: 2000, end: 4000 }],
}

const foldedFigure = async (
  transform: GraphSpec['transform'],
  rows: GraphSpec['rows'] = { show: true },
) => {
  const spec: GraphSpec = { layout: { mode: 'anchored' }, rows, transform }
  const { graph, layout, options } = await specFigureInputs(
    FOLDED,
    'folded',
    spec,
    () => Promise.resolve([GENE]),
  )
  return { graph, layout, options, spec }
}

test('a fold to threads leaves the strip a row for each haplotype, its whole length and the genes', async () => {
  const { graph, options } = await foldedFigure([
    { type: 'fold', threshold: 100 },
  ])
  expect(graph.threadFold).toBeDefined()
  const strip = options.walkStrip!
  expect(strip.rows.rows.map(row => [row.label, row.bp])).toEqual([
    ['HG1#1', 13900],
    ['HG2#1', 10000],
    ['HG3#1', 10000],
  ])
  expect(
    [...(strip.rowGenes?.values() ?? [])].flat().map(gene => gene.name),
  ).toEqual(['geneA'])
})

test('figureSvg reads the strip off the whole graph it is handed with a folded one', async () => {
  const { graph, layout, options, spec } = await foldedFigure([
    { type: 'fold', threshold: 100 },
  ])
  const svg = (whole?: Graph) =>
    figureSvg(graph, layout, { spec, genes: [GENE], whole })
  expect(svg(options.whole)).toBe(figureSvg(graph, layout, options))
  expect(svg(options.whole)).toContain('HG3#1')
})

test('rows.kept keeps the row of a haplotype in the middle of a thread, and names none unmatched', async () => {
  const { graph, layout, options } = await foldedFigure(
    [{ type: 'fold', threshold: 100 }],
    { show: true, kept: ['HG3', 'HG9'] },
  )
  expect(options.walkStrip!.rows.rows.map(row => row.label)).toEqual(['HG3#1'])
  expect(
    figureScene(graph, layout, options)
      .fallbacks.filter(fallback => fallback.code === 'haplotype-unmatched')
      .map(fallback => fallback.path),
  ).toEqual(['rows.kept[1]'])
})
