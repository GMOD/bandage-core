import { longestWay } from './loopLines'

import type { GraphEdge } from '../types'
import type { LayoutNode } from './referenceSeeds'

const node = (id: string, length: number) =>
  ({ id, name: id, length, depth: 1 }) as LayoutNode

const links = (...pairs: string[]): GraphEdge[] =>
  pairs.map(pair => {
    const [from, to] = pair.split(' ')
    return { from: from!, to: to! }
  })

const way = (nodes: LayoutNode[], edges: GraphEdge[]) =>
  longestWay(
    nodes,
    edges,
    id => id.startsWith('r'),
    n => n.length,
  )?.map(n => n.id)

const nodes = [
  node('a+', 10),
  node('b+', 3),
  node('c+', 5),
  node('d+', 10),
  node('tail+', 100),
]

test('the longest way from the reference back to it is taken, whatever order the nodes are in', () => {
  const edges = links('r0+ a+', 'a+ b+', 'a+ c+', 'b+ d+', 'c+ d+', 'd+ r1+')
  expect(way(nodes, edges)).toEqual(['a+', 'c+', 'd+'])
  expect(way([...nodes].reverse(), edges)).toEqual(['a+', 'c+', 'd+'])
})

test('a longer branch that does not come back to the reference is not taken', () => {
  expect(way(nodes, links('r0+ a+', 'a+ d+', 'a+ tail+', 'd+ r1+'))).toEqual([
    'a+',
    'd+',
  ])
})

test('a node that repeats itself is read once', () => {
  expect(
    way(nodes, links('r0+ a+', 'a+ b+', 'b+ b+', 'b+ d+', 'd+ r1+')),
  ).toEqual(['a+', 'b+', 'd+'])
})

test('a piece that only leaves the reference, or circles, has no way through', () => {
  expect(way(nodes, links('r0+ a+', 'a+ tail+'))).toBeUndefined()
  expect(
    way(nodes, links('r0+ a+', 'a+ b+', 'b+ c+', 'c+ b+', 'c+ r1+')),
  ).toBeUndefined()
})
