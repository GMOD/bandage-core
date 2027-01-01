import { readFileSync } from 'node:fs'

import { specFigureInputs } from './specFigure'

const HBB = readFileSync('test_data/hprc_hbb.gfa', 'utf8')

test('a figure is handed the graph laid out as its spec asks and the genes read for it', async () => {
  const spec = {
    data: { reference: 'GRCh38', region: 'chr11:5225460-5228501' },
    layout: { mode: 'anchored' },
  } as const
  const gene = {
    name: 'geneA',
    refName: 'GRCh38#0#chr11',
    start: 5225600,
    end: 5226000,
    strand: 1,
    exons: [{ start: 5225600, end: 5226000 }],
  }
  const { graph, layout, options } = await specFigureInputs(
    HBB,
    'hbb',
    spec,
    () => Promise.resolve([gene]),
  )
  expect(graph.referencePath).toMatch(/^GRCh38#0#chr11/)
  expect(layout.referenceAxis).toBe(true)
  expect(options).toEqual({ spec, genes: [gene] })
})
