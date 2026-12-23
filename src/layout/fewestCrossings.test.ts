import { crossings, fewestCrossings } from './fewestCrossings'

import type { EngineRequest } from '../pipeline'
import type { NodeSegment } from '../types'

const request = {
  graph: { nodes: [], edges: [] },
  options: {},
} as unknown as EngineRequest

// a level line, and one that crosses it `count` times
const crossed = (count: number): Record<string, NodeSegment[]> => ({
  level: [0, 5, 3000, 3005].map(x => ({ x, y: 0 })),
  zigzag: Array.from({ length: count + 1 }, (_, i) => ({
    x: 10 + i,
    y: i % 2 === 0 ? 5 : -5,
  })),
})

// the drawing kept, and the seeds drawn, where seed s crosses counts[s - 1] times
async function choose(counts: number[]) {
  const seeds: number[] = []
  const lines = await fewestCrossings(request, ({ options }) => {
    const seed = Number(options.seed)
    seeds.push(seed)
    return Promise.resolve({
      ...crossed(counts[seed - 1]!),
      [`seed ${seed}`]: [],
    })
  })
  return { seeds, kept: Object.keys(lines).find(id => id.startsWith('seed')) }
}

test('the drawing with the fewest crossings is kept, the earliest of equals', async () => {
  expect(await choose([4, 5, 2, 3, 2, 9, 4, 4])).toEqual({
    seeds: [1, 2, 3, 4, 5, 6, 7, 8],
    kept: 'seed 3',
  })
  expect((await choose([1, 1, 1, 1, 1, 1, 1, 1])).kept).toBe('seed 1')
})

test('no more is drawn once a drawing crosses nowhere', async () => {
  expect(await choose([0])).toEqual({ seeds: [1], kept: 'seed 1' })
  expect(await choose([2, 0])).toEqual({ seeds: [1, 2], kept: 'seed 2' })
})

test('a drawing of 2,000 points, as a cut of KIR is, is chosen from several', async () => {
  expect(await choose([2000, 0])).toEqual({ seeds: [1, 2], kept: 'seed 2' })
})

test('a large graph is drawn once, whatever it crosses', async () => {
  expect((await choose([7000])).seeds).toEqual([1])
})

const level = (xs: number[], y: number) => xs.map(x => ({ x, y }))
const upright = (ys: number[], x: number) => ys.map(y => ({ x, y }))

test('a link counts as drawn, and does not cross the nodes it joins', () => {
  const lines = {
    'a+': level([0, 10], 0),
    'b+': level([20, 30], 0),
    'c+': upright([-30, -10, 10, 30], 15),
  }
  expect(crossings(lines, [])).toBe(0)
  expect(crossings(lines, [{ from: 'a+', to: 'b+' }])).toBe(1)
})

test('lines that cross where both end are not counted, and one that ends across the middle of another is', () => {
  const across = level([0, 10, 20, 30], 0)
  expect(crossings({ across, foot: upright([-5, 5, 15, 25], 5) }, [])).toBe(0)
  expect(crossings({ across, foot: upright([-5, 5, 15, 25], 15) }, [])).toBe(1)
})
