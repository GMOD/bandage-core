import { figureSvg } from './figure'
import { figureData } from './figureData'
import { layoutModeByValue } from './layoutModes'
import { loadGraph } from './pipeline'
import { foldThreads } from './threadFold'

import type { GraphSpec } from './grammar/spec'

// A reference `a b c` and haplotypes that read b again after sequence of their own,
// x or y, of lengths near enough for a fold to draw them as one loop
const LENGTHS = { a: 20_000, b: 10_000, c: 20_000 }

function drawn(
  own: { x: number; y: number },
  haplotypes: [string, string][],
  spec: GraphSpec = {},
) {
  const lengths: Record<string, number> = { ...LENGTHS, ...own }
  const walks = [['ref', 'a b c'], ...haplotypes].map(
    ([sample = '', steps = ''], i) => ({
      sample,
      haplotype: i === 0 ? 0 : 1,
      steps: steps.split(' '),
    }),
  )
  const text = [
    ...Object.entries(lengths).map(([n, bp]) => `S\t${n}\t*\tLN:i:${bp}`),
    ...new Set(
      walks.flatMap(({ steps }) =>
        steps.slice(1).map((to, i) => `L\t${steps[i]}\t+\t${to}\t+\t0M`),
      ),
    ),
    ...walks.map(
      ({ sample, haplotype, steps }) =>
        `W\t${sample}\t${haplotype}\tctg\t0\t${steps.reduce((bp, n) => bp + (lengths[n] ?? 0), 0)}\t>${steps.join('>')}`,
    ),
  ].join('\n')
  const fold = foldThreads(
    loadGraph(text, 'g', { referencePath: 'ref#0#ctg' }),
    1000,
  )
  if (!fold.folded) {
    throw new Error(fold.reason)
  }
  const layout = layoutModeByValue('ordered').run(fold.graph, undefined)
  if (!layout) {
    throw new Error('no layout')
  }
  return {
    svg: figureSvg(fold.graph, layout, { spec }),
    data: figureData(fold.graph, layout, { spec }),
  }
}

const NOT_EVERY = 'pale: fewer haplotypes this long'
const byPass = (name: string): GraphSpec => ({
  width: 1200,
  walks: [{ name, encoding: { color: { field: 'pass' } } }],
})

test('a loop is pale past what every haplotype has, and not where the one haplotype has a short length and all of the long one', () => {
  const once = drawn({ x: 80_000, y: 85_000 }, [
    ['h1', 'a b x b c'],
    ['h2', 'a b y b c'],
  ])
  const both = drawn({ x: 80_000, y: 85_000 }, [['h1', 'a b x b y b c']])
  expect(once.svg).toContain('80–85 kb')
  expect(once.svg).toContain(NOT_EVERY)
  expect(both.svg).toContain('80–85 kb')
  expect(both.svg).not.toContain(NOT_EVERY)
})

test('two sequences of one haplotype drawn as one loop are not counted as one read again', () => {
  const { data } = drawn(
    { x: 80_000, y: 80_500 },
    [['h1', 'a b x b y b c']],
    byPass('h1#1#ctg'),
  )
  expect(data.passes.repeatBp).toEqual([10_000, 10_000, 10_000])
  expect(data.passes.againBp).toEqual([0, 10_000, 10_000])
})

test('a sequence one haplotype reads twice is counted at its own length, whatever another haplotype has there', () => {
  const repeatBp = (others: [string, string][]) =>
    drawn(
      { x: 80_000, y: 85_000 },
      [['h1', 'a b x b x b c'], ...others],
      byPass('h1#1#ctg'),
    ).data.passes.repeatBp
  expect(repeatBp([['h2', 'a b y b c']])).toEqual([90_000, 90_000, 10_000])
  expect(repeatBp([])).toEqual([90_000, 90_000, 10_000])
})

test('the bar of a walk coloured by pass is titled with the walk asked for, on a thread it shares with another', () => {
  const { svg } = drawn(
    { x: 80_000, y: 80_500 },
    [
      ['h1', 'a b x b c'],
      ['h2', 'a b y b c'],
    ],
    byPass('h2#1#ctg'),
  )
  expect(svg).toContain('>h2#1 along its drawn route<')
  expect(svg).not.toContain('>h1#1')
})

test('the node table gives the least and the most a joined loop stands for', () => {
  const { nodeInfo } = drawn({ x: 80_000, y: 87_000 }, [
    ['h1', 'a b x b c'],
    ['h2', 'a b y b c'],
  ]).data
  const at = nodeInfo.backbone.indexOf(false)
  expect([nodeInfo.leastLength[at], nodeInfo.mostLength[at]]).toEqual([
    80_000, 87_000,
  ])
})
