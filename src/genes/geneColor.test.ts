import { cssAbgr } from '../grammar/scale'
import { geneColors } from './geneColor'

import type { GraphSpec } from '../grammar/spec'

const gene = (name: string, fields?: Record<string, string>) => ({
  name,
  refName: 'chr1',
  start: 0,
  end: 10,
  strand: 1,
  exons: [],
  ...(fields ? { fields } : {}),
})
const lacZ = gene('lacZ', { group: 'lac', score: '1' })
const cynT = gene('cynT', { group: 'cyn', score: '9' })
const yaiL = gene('yaiL')
const genes = [lacZ, cynT, yaiL]

type Color = NonNullable<NonNullable<GraphSpec['genes']>['encoding']>['color']
const plain: GraphSpec = {
  nodes: { encoding: { color: { value: '#cccccc' } } },
}
const colored = (color: Color, spec = plain, lifted = false) =>
  geneColors({ ...spec, genes: { encoding: { color } } }, genes, lifted)
const inksOf = (color: Color) => genes.map(colored(color)!.inkOf)

test('unset colours no gene', () => {
  expect(colored(undefined)).toBe(undefined)
  expect(geneColors(plain, genes, false)).toBe(undefined)
})

test('a value colours every gene', () => {
  const red = cssAbgr('#d62728')
  expect(inksOf({ value: '#d62728' })).toEqual([red, red, red])
})

test('a field maps through its scale, unknown for a value outside the domain and invalid for none', () => {
  expect(
    inksOf({
      field: 'group',
      scale: {
        domain: ['lac'],
        range: ['#d62728'],
        unknown: '#9a9a9a',
        invalid: '#eeeeee',
      },
    }),
  ).toEqual(['#d62728', '#9a9a9a', '#eeeeee'].map(cssAbgr))
  expect(
    inksOf({
      field: 'gene',
      scale: { domain: ['cynT'], range: ['#ff7f0e'], unknown: '#9a9a9a' },
    }),
  ).toEqual(['#9a9a9a', '#ff7f0e', '#9a9a9a'].map(cssAbgr))
})

test('a scale with no domain deals its range in the order of the values, whatever order the genes come in', () => {
  const scale = { range: ['#111111', '#222222'] }
  expect(inksOf({ field: 'group', scale }).slice(0, 2)).toEqual(
    ['#222222', '#111111'].map(cssAbgr),
  )
  expect(
    inksOf({ field: 'score', scale: { ...scale, type: 'linear' } }).slice(0, 2),
  ).toEqual(['#111111', '#222222'].map(cssAbgr))
})

test('genes are filled where the reference is one colour, and outlined where a fill would hide what the nodes or the lifted walks show', () => {
  const color = { value: '#d62728' }
  const by = (field: string): GraphSpec => ({
    nodes: { encoding: { color: { field } } },
  })
  expect(colored(color)!.filled).toBe(true)
  expect(colored(color, by('rank'))!.filled).toBe(true)
  expect(colored(color, by('position'))!.filled).toBe(false)
  expect(colored(color, by('depth'))!.filled).toBe(false)
  expect(colored(color, { ...plain, paths: { show: true } })!.filled).toBe(
    false,
  )
  expect(colored(color, plain, true)!.filled).toBe(false)
  expect(
    colored(color, { ...plain, threads: { mark: 'line' } }, true)!.filled,
  ).toBe(true)
})
