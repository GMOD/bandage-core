import { cssAbgr } from '../grammar/scale'
import { geneColors } from './geneColor'

import type { GraphSpec } from '../grammar/spec'

const gene = (name: string, fields?: Record<string, string | null>) => ({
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
  geneColors({ ...spec, genes: { encoding: { color } } }, lifted)
const inksOf = (color: Color) => genes.map(each => colored(color)?.inkOf(each))

test('unset colours no gene', () => {
  expect(colored(undefined)).toBe(undefined)
  expect(geneColors(plain, false)).toBe(undefined)
})

test('a value colours every gene', () => {
  const red = cssAbgr('#d62728')
  expect(inksOf({ value: '#d62728' })).toEqual([red, red, red])
})

test('a see-through colour is the ink it makes on white', () => {
  const pink = cssAbgr('rgb(255, 178, 178)')
  const value = 'rgba(255, 0, 0, 0.3)'
  expect(inksOf({ value })).toEqual([pink, pink, pink])
  expect(
    inksOf({ field: 'group', scale: { domain: ['lac'], range: [value] } })[0],
  ).toBe(pink)
})

test('a field maps through its scale, unknown for a value outside the domain and invalid for none', () => {
  const scale = {
    domain: ['lac'],
    range: ['#d62728'],
    unknown: '#9a9a9a',
    invalid: '#eeeeee',
  }
  expect(inksOf({ field: 'group', scale })).toEqual(
    ['#d62728', '#9a9a9a', '#eeeeee'].map(cssAbgr),
  )
  expect(
    inksOf({
      field: 'gene',
      scale: { domain: ['cynT'], range: ['#ff7f0e'], unknown: '#9a9a9a' },
    }),
  ).toEqual(['#9a9a9a', '#ff7f0e', '#9a9a9a'].map(cssAbgr))
})

test('a gene the scale fixes no colour for stays gold: a value its domain leaves out with no unknown, and one the host cannot tell', () => {
  const scale = { domain: ['lac'], range: ['#d62728'], invalid: '#eeeeee' }
  expect(inksOf({ field: 'group', scale })).toEqual([
    cssAbgr('#d62728'),
    undefined,
    cssAbgr('#eeeeee'),
  ])
  const colors = colored({ field: 'group', scale })!
  const several = gene('several', { group: null })
  expect(colors.inkOf(several)).toBe(undefined)
  expect(colors.fills(several, true)).toBe(false)
  expect(colors.fills(lacZ, true)).toBe(true)
})

test('a domain with no range gives the values it lists the hues hashed from them and leaves the rest gold', () => {
  const [lac, cyn] = inksOf({ field: 'group' })
  expect(
    inksOf({ field: 'group', scale: { domain: ['cyn', 'lac'] } }).slice(0, 2),
  ).toEqual([lac, cyn])
  const scale = { domain: ['lac'], scheme: 'random' as const }
  expect(inksOf({ field: 'group', scale }).slice(0, 2)).toEqual([
    lac,
    undefined,
  ])
  expect(
    inksOf({ field: 'group', scale: { ...scale, unknown: '#9a9a9a' } }).slice(
      0,
      2,
    ),
  ).toEqual([lac, cssAbgr('#9a9a9a')])
})

test('a gene attribute named gene is read before the gene name', () => {
  const scale = { domain: ['b0344'], range: ['#d62728'], unknown: '#9a9a9a' }
  const colors = colored({ field: 'gene', scale })!
  expect(colors.inkOf(gene('lacZ', { gene: 'b0344' }))).toBe(cssAbgr('#d62728'))
  expect(colors.inkOf(gene('b0344'))).toBe(cssAbgr('#d62728'))
})

test('a scale whose colours would follow the genes loaded colours none', () => {
  const range = ['#111111', '#222222']
  expect(colored({ field: 'group', scale: { range } })).toBe(undefined)
  expect(
    colored({ field: 'score', scale: { type: 'linear', domainMin: 0 } }),
  ).toBe(undefined)
  expect(
    inksOf({
      field: 'score',
      scale: { type: 'linear', domainMin: 1, domainMax: 9, range },
    }).slice(0, 2),
  ).toEqual(range.map(cssAbgr))
  expect(inksOf({ field: 'group' }).slice(0, 2)).not.toContain(undefined)
})

test('genes are filled only where a fill hides nothing the nodes or the lifted walks show', () => {
  const color = { value: '#d62728' }
  const by = (field: string, opacity?: 'haplotypes' | 'lifted'): GraphSpec => ({
    nodes: {
      encoding: {
        color: { field },
        ...(opacity ? { opacity: { field: opacity } } : {}),
      },
    },
  })
  const fills = (spec?: GraphSpec, lifted?: boolean, onReference = true) =>
    colored(color, spec, lifted)!.fills(lacZ, onReference)
  expect(fills()).toBe(true)
  expect(fills(by('rank'))).toBe(true)
  expect(fills(by('rank', 'lifted'))).toBe(true)
  expect(fills(by('rank'), false, false)).toBe(false)
  expect(fills(plain, false, false)).toBe(true)
  expect(fills(by('rank', 'haplotypes'))).toBe(false)
  expect(fills(by('position'))).toBe(false)
  expect(fills({ ...plain, paths: { show: true } })).toBe(false)
  expect(fills(plain, true)).toBe(false)
  expect(fills({ ...plain, threads: { mark: 'line' } }, true)).toBe(true)
})
