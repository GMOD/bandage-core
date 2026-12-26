import { buildGeometry } from './GeometryBuilder'
import { linksAgainstReference } from './againstLinks'
import { drawnSpec } from './specFixtures.fixture'

import type { Graph, GraphEdge } from '../types'

// a, b and c along the reference, x and y off it
const ref = (id: string, start: number) => ({
  id,
  name: id,
  length: 100,
  depth: 1,
  stable: { refName: 'chr1', start, rank: 0 },
})
const off = (id: string) => ({
  id,
  name: id,
  length: 100,
  depth: 1,
  stable: { refName: 'alt', start: 0, rank: 1 },
})
const graphOf = (edges: GraphEdge[]): Graph => ({
  name: 'g',
  nodes: [ref('a', 0), ref('b', 100), ref('c', 200), off('x'), off('y')],
  edges,
  paths: [],
})
const link = (
  from: string,
  to: string,
  fromStrand: '+' | '-' = '+',
  toStrand: '+' | '-' = '+',
): GraphEdge => ({ from, to, fromStrand, toStrand })
const REFERENCE = [link('a', 'b'), link('b', 'c')]
const idsOf = (graph: Graph) => new Map(graph.nodes.map(n => [n.id, n]))
const againstIn = (...links: GraphEdge[]) => {
  const graph = graphOf([...REFERENCE, ...links])
  return [...linksAgainstReference(graph, idsOf(graph))!]
}

test('the reference, a skip and an insertion run its way', () => {
  expect(againstIn(link('a', 'c'))).toEqual([])
  expect(againstIn(link('a', 'x'), link('x', 'b'))).toEqual([])
  expect(againstIn(link('a', 'x'), link('x', 'y'), link('y', 'c'))).toEqual([])
})

test('a link spelled from its other end is read the same', () => {
  expect(againstIn(link('c', 'a', '-', '-'))).toEqual([])
  expect(againstIn(link('a', 'c', '-', '-'))).toEqual([[2, true]])
})

test('a link back along the reference runs against it, onto its own node too', () => {
  expect(againstIn(link('c', 'a'))).toEqual([[2, false]])
  expect(againstIn(link('b', 'b'))).toEqual([[2, false]])
})

test('a strand turn is marked, straight or through a node off it, one way from its lower end', () => {
  expect(againstIn(link('a', 'b', '+', '-'))).toEqual([[2, false]])
  expect(againstIn(link('a', 'x'), link('x', 'b', '+', '-'))).toEqual([
    [2, false],
    [3, false],
  ])
  // the same turn from its other end
  expect(againstIn(link('b', 'x', '+', '-'), link('x', 'a', '-', '-'))).toEqual(
    [
      [3, true],
      [2, true],
    ],
  )
})

test("a link the reference's own walk takes back through a repeat, or a circle's closing one, is not marked", () => {
  const walked = (nodeIds: string[], ...links: GraphEdge[]) => {
    const graph: Graph = {
      ...graphOf([...REFERENCE, ...links]),
      referencePath: 'ref',
      paths: [{ name: 'ref', nodeIds }],
    }
    return [...linksAgainstReference(graph, idsOf(graph))!.keys()]
  }
  expect(walked(['a', 'b', 'c'], link('b', 'a'))).toEqual([2])
  expect(walked(['a', 'b', 'a', 'b', 'c'], link('b', 'a'))).toEqual([])
  // another walk's way back into the repeat
  expect(
    walked(['a', 'b', 'a', 'b', 'c'], link('b', 'a'), link('c', 'a')),
  ).toEqual([])
  expect(walked(['a', 'b', 'c'], link('c', 'a'))).toEqual([])
})

test("a sample's walk is not taken for the reference's where the graph names none", () => {
  const graph: Graph = {
    ...graphOf([...REFERENCE, link('c', 'a')]),
    paths: [{ name: 's#1#c', nodeIds: ['b', 'c', 'a'] }],
  }
  expect([...linksAgainstReference(graph, idsOf(graph))!.keys()]).toEqual([2])
})

test('a link between two contigs is not marked', () => {
  const graph = graphOf([link('a', 'b', '+', '-')])
  const onTwo: Graph = {
    ...graph,
    nodes: graph.nodes.map(n =>
      n.id === 'b'
        ? { ...n, stable: { refName: 'chr2', start: 0, rank: 0 } }
        : n,
    ),
  }
  expect([...linksAgainstReference(onTwo, idsOf(onTwo))!]).toEqual([])
})

test('a chain off the reference that rejoins it before where it left runs against it, however its links are spelled', () => {
  expect(againstIn(link('c', 'x'), link('a', 'x', '-', '-'))).toEqual([
    [2, false],
    [3, true],
  ])
})

test('a chain that branches is not followed', () => {
  expect(againstIn(link('c', 'x'), link('x', 'a'), link('x', 'y'))).toEqual([])
})

test('a graph with no reference has no way to run against', () => {
  const graph: Graph = {
    ...graphOf([link('x', 'y')]),
    nodes: [off('x'), off('y')],
  }
  expect(linksAgainstReference(graph, idsOf(graph))).toBeUndefined()
})

describe('the heads drawn', () => {
  const line = (x: number, y: number) => [
    { x, y },
    { x: x + 40, y },
  ]
  const drawn = (
    links: GraphEdge[],
    {
      every = false,
      show = true,
      scale = 4,
      engine,
    }: {
      every?: boolean
      show?: boolean
      scale?: number
      engine?: 'stress'
    } = {},
  ) => {
    const graph = graphOf([...REFERENCE, ...links])
    const { arrows, arrowRuns } = buildGeometry({
      axis: { scaleX: scale, scaleY: scale },
      nodePositions: {
        a: line(0, 0),
        b: line(60, 0),
        c: line(120, 0),
        x: line(60, 40),
        y: line(60, 80),
      },
      graph,
      nodeById: idsOf(graph),
      spec: drawnSpec(graph, {
        layout: { mode: 'force', ...(engine && { engine }) },
        sites: { small: { show: true } },
        links: { arrows: { every, show } },
      }),
      stranded: true,
    })
    return { arrows, links: [...arrowRuns.keys()] }
  }

  test('an insertion and the reference have none, at any zoom', () => {
    for (const scale of [0.2, 1, 4, 20]) {
      expect(drawn([link('a', 'x'), link('x', 'c')], { scale }).arrows).toEqual(
        [],
      )
    }
  })

  test('links.arrows.every draws them there', () => {
    expect(
      drawn([link('a', 'x'), link('x', 'c')], { every: true }).arrows.length,
    ).toBeGreaterThan(0)
  })

  test('a link back along the reference has one however far out the zoom, the way the reference takes it', () => {
    for (const scale of [0.05, 0.2, 1, 4]) {
      for (const back of [link('c', 'a'), link('a', 'c', '-', '-')]) {
        const { arrows, links } = drawn([back], { scale })
        expect(links).toEqual([2])
        expect(arrows[0]!.against).toBe(true)
        // at a's start, where it arrives, and not at c's end
        expect(arrows[0]!.x).toBeLessThan(60)
      }
    }
  })

  test('links.arrows.show false draws none, whatever every says', () => {
    for (const every of [false, true]) {
      expect(drawn([link('c', 'a')], { show: false, every }).arrows).toEqual([])
    }
  })

  test('links that go back to one place share a head', () => {
    const { arrows } = drawn([link('c', 'a'), link('b', 'a')])
    expect(arrows).toHaveLength(1)
  })

  test('a turn drawn flat, with no head, leaves the link that ends beside it its own', () => {
    // the turn ends on b's far end, 20 px from c's start, where c comes back
    const flat = drawn([link('a', 'b', '+', '-'), link('c', 'c')], {
      engine: 'stress',
      scale: 1,
    })
    expect(flat.links).toEqual([3])
  })
})
