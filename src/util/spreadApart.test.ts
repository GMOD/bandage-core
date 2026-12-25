import { spreadApart } from './spreadApart'

test('positions already far enough apart stay where they are', () => {
  expect(spreadApart([0, 10, 25], [0, 10, 5])).toEqual([0, 10, 25])
})

test('positions too close move apart about their middle, and no other moves', () => {
  expect(spreadApart([0, 100, 100, 200], [0, 10, 10, 10])).toEqual([
    0, 95, 105, 200,
  ])
})

test('a run pushed into its neighbour takes it along', () => {
  expect(spreadApart([0, 0, 6], [0, 6, 6])).toEqual([-4, 2, 8])
})

test('nothing to place', () => {
  expect(spreadApart([], [])).toEqual([])
})

test('bounds hold the ends, and what they push goes along', () => {
  expect(spreadApart([0, 2, 50], [0, 10, 10], 5, 100)).toEqual([5, 15, 50])
  expect(spreadApart([50, 98, 99], [0, 10, 10], 0, 95)).toEqual([50, 85, 95])
})
