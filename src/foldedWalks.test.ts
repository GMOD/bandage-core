import { CUT_PRESETS, WalkFile } from '@gmod/gfa-tabix'
import { vi } from 'vitest'

import { readSource } from './cli/readSource'
import { figureSvg } from './figure'
import { foldedWalks } from './foldedWalks'
import { specFigureInputs } from './specFigure'

import type { GraphSpec } from './grammar/spec'

const DIR = 'test_data/walks8'
const at = (file: string) => `${DIR}/${file}`

const reader = (file: string) =>
  new WalkFile({ walksPath: at(file), idxPath: at(`${file}.idx`) })

type Spec = GraphSpec & { data: { url: string; region: string } }

const ORIENT: Spec = {
  data: { url: 'orient.GRCh38.walks.gz', region: 'chr1:0-10000' },
  transform: [{ type: 'fold', threshold: 100 }],
}

async function drawn(
  source: Parameters<typeof specFigureInputs>[0],
  name: string,
  spec: Spec,
) {
  const { graph, layout, options } = await specFigureInputs(source, name, spec)
  return figureSvg(graph, layout, options)
}

const byCut = async (spec: Spec) => {
  const { source, name } = await readSource(spec, DIR)
  return drawn(source, name, spec)
}

const byRuns = async (spec: Spec) => {
  const read = await foldedWalks(reader(spec.data.url), spec)
  if (!read) {
    throw new Error('the region was not folded from runs')
  }
  return drawn(read.source, read.name, spec)
}

const FILES = [
  ['orient.GRCh38.walks.gz', 'chr1:0-10000'],
  ['records.GRCh38.walks.gz', 'chr1:0-10000'],
  ['skip.GRCh38.walks.gz', 'chr1:0-10000'],
  ['follow.GRCh38.walks.gz', 'chr1:0-10000'],
  ['drawnedge.R.walks.gz', 'chr:0-30000'],
] as const

test.each(FILES)(
  '%s folded from its runs is the figure its cut gives',
  async (url, region) => {
    const spec = { ...ORIENT, data: { url, region } }
    expect(await byRuns(spec)).toBe(await byCut(spec))
  },
)

test.each<[string, Omit<GraphSpec, 'data'>]>([
  [
    'a fold to auto',
    { width: 500, transform: [{ type: 'fold', threshold: 'auto' }] },
  ],
  [
    'its sites open',
    { transform: [{ type: 'fold', threshold: 100, sites: 'open' }] },
  ],
  ['a walk lifted', { walks: [{ name: 'HG00099#1#c' }] }],
  [
    'a panel a walk',
    {
      walks: [{ name: 'HG00099#1#c' }, { name: 'HG01960#1#a' }],
      facet: { field: 'walk' },
    },
  ],
  ['the anchored layout', { layout: { mode: 'anchored' } }],
  ['no haplotypes counted', { labels: { haplotypes: { show: false } } }],
])('%s is drawn from runs as from the cut', async (_, keys) => {
  const spec = { ...ORIENT, ...keys }
  expect(await byRuns(spec)).toBe(await byCut(spec))
})

test('a skip that ends past the region is drawn from the cut as from the runs', async () => {
  const spec: Spec = {
    data: { url: 'blocks.R.walks.gz', region: 'c:36-98', context: 0 },
    transform: [{ type: 'fold', threshold: 50 }],
  }
  const svg = await byRuns(spec)
  expect(svg).toContain('skips 60 bp')
  expect(await byCut(spec)).toBe(svg)
})

test('a walk asked for in full is read under no less of a budget than a cut reads it', async () => {
  const file = reader(ORIENT.data.url)
  const read = vi.spyOn(file, 'getRunsForRange')
  await foldedWalks(file, {
    ...ORIENT,
    data: { ...ORIENT.data, unabridged: 'all' },
  })
  const { stepBudget, byteBudget, departureByteBudget } = CUT_PRESETS.figure
  expect(read.mock.calls[0]?.[3]).toMatchObject({
    stepBudget,
    byteBudget,
    departureByteBudget,
  })
})

test.each<[string, Omit<GraphSpec, 'data'>]>([
  ['no fold', { transform: [] }],
  [
    'a fold under the size walks fold from',
    { transform: [{ type: 'fold', threshold: 20 }] },
  ],
  [
    'a transform after the fold',
    { transform: [{ type: 'fold', threshold: 100 }, { type: 'merge' }] },
  ],
  ['the walk rows', { rows: { show: true } }],
  ["nodes' names", { labels: { nodes: { field: 'name' } } }],
])('%s needs the cut', async (_, keys) => {
  expect(
    await foldedWalks(reader(ORIENT.data.url), { ...ORIENT, ...keys }),
  ).toBeUndefined()
})
