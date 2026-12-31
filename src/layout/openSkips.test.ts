import { figureSvg } from '../figure'
import { figureData } from '../figureData'
import { openSkipLabelCandidates, placeOpenSkipLabels } from '../graphLabels'
import { layoutEngine } from '../layoutEngines'
import { layoutModeByValue } from '../layoutModes'
import { occupancy } from '../overlayLabels'
import { forceLayout } from '../pipeline'
import { maxOf, minOf } from '../util/minMax'
import { levelOpenSkips, openSkips, withoutOpenSkips } from './openSkips'

import type { Graph, GraphNode } from '../types'

const REFERENCE = [0, 1, 2, 3, 4].map((i): GraphNode => ({
  id: `r${i}+`,
  name: `r${i}`,
  length: 10_000,
  depth: 9,
  stable: { refName: 'chr', start: i * 10_000, rank: 0 },
}))

const exit = (
  name: string,
  start: number,
  end: number,
  side: 'start' | 'end',
): GraphNode => ({
  id: `${name}+`,
  name,
  length: 0,
  depth: 2,
  replaces: { start, end },
  continuesPastRead: side,
})

const joined = (from: string, to: string) => ({
  from: `${from}+`,
  to: `${to}+`,
  fromStrand: '+' as const,
  toStrand: '+' as const,
})

const along = [0, 1, 2, 3].map(i => joined(`r${i}`, `r${i + 1}`))

// a skip of r2 to r3, and three deletions running out of the window: two on
// the right, from the ends of r0 and r2, and one on the left, back on at r3
const graph: Graph = {
  name: 'open',
  nodes: [
    ...REFERENCE,
    exit('near', 30_000, 57_000, 'end'),
    exit('far', 10_000, 90_000, 'end'),
    exit('left', -4000, 30_000, 'start'),
  ],
  edges: [
    joined('r2', 'near'),
    along[0]!,
    joined('r0', 'far'),
    ...along.slice(1),
    joined('left', 'r3'),
    joined('r1', 'r3'),
  ],
}

const plain: Graph = {
  name: 'plain',
  nodes: REFERENCE,
  edges: [...along, joined('r1', 'r3')],
}

const ordered = (g: Graph) => layoutModeByValue('ordered').run(g, undefined)!

test('an open skip runs from the side of the reference its link meets, over the reference the graph holds past it, and counts all it skips', () => {
  expect(
    openSkips(graph).map(({ node, foot, towards, bp, skipped }) => [
      node,
      `${foot?.node} ${foot?.side}`,
      towards,
      bp,
      skipped.join(' '),
    ]),
  ).toEqual([
    ['near+', 'r2+ end', 'end', 27_000, 'r3+ r4+'],
    ['far+', 'r0+ end', 'end', 80_000, 'r1+ r2+ r3+ r4+'],
    ['left+', 'r3+ start', 'start', 34_000, 'r2+ r1+ r0+'],
  ])
})

test('a node with bp of its own that leaves the window is no open skip, and a graph without one is laid out as given', () => {
  const own: Graph = {
    ...graph,
    nodes: graph.nodes.map(n => (n.length === 0 ? { ...n, length: 900 } : n)),
  }
  expect(openSkips(own)).toEqual([])
  expect(withoutOpenSkips(own).graph).toBe(own)
})

test('on a straight reference each lies level over it, raised to its end, the ones reaching further over the rest', () => {
  const { nodePositions } = ordered(graph)
  const near = nodePositions['near+']!
  const far = nodePositions['far+']!
  const left = nodePositions['left+']!
  for (const line of [near, far, left]) {
    expect(new Set(line.map(p => p.y)).size).toBe(1)
    expect(line[0]!.y).toBeLessThan(0)
    expect(line[0]!.x).toBeLessThan(line[1]!.x)
  }
  expect(far[0]!.y).toBeLessThan(near[0]!.y)
  expect([near[1]!.x, far[1]!.x]).toEqual([
    nodePositions['r4+']![1]!.x,
    nodePositions['r4+']![1]!.x,
  ])
  expect(left[0]!.x).toBe(nodePositions['r0+']![0]!.x)
  expect(far[0]!.x).toBeGreaterThan(nodePositions['r0+']![1]!.x)
})

test('one lies over whatever else is drawn above the reference on its way', () => {
  const { nodePositions } = ordered(plain)
  const under = {
    ...nodePositions,
    above: [
      { x: nodePositions['r4+']![0]!.x, y: -40 },
      { x: nodePositions['r4+']![1]!.x, y: -40 },
    ],
  }
  const { 'near+': near, 'left+': left } = levelOpenSkips(graph, under)
  expect(near![0]!.y).toBeLessThan(-40)
  expect(left![0]!.y).toBeGreaterThan(-40)
})

test('any number on one side stand within a set height', () => {
  const many: Graph = {
    ...plain,
    nodes: [
      ...REFERENCE,
      ...Array.from({ length: 40 }, (_, i) =>
        exit(`x${i}`, 10_000, 60_000 + i, 'end'),
      ),
    ],
    edges: [
      ...plain.edges,
      ...Array.from({ length: 40 }, (_, i) => joined('r0', `x${i}`)),
    ],
  }
  const { nodePositions } = ordered(many)
  const heights = many.nodes
    .filter(n => n.length === 0)
    .map(n => nodePositions[n.id]![0]!.y)
  expect(new Set(heights).size).toBe(40)
  expect(maxOf(heights) - minOf(heights)).toBeLessThan(57)
})

test.each(['fmmm', 'stress'] as const)(
  'a %s layout places every other node, and runs the closed skip, as it does with no open skip there, and each open one stays off the reference it passes',
  async engine => {
    const run = async (g: Graph) =>
      (await forceLayout(g, { layout: { engine } }, layoutEngine)).result
    const [open, without] = [await run(graph), await run(plain)]
    const {
      'near+': near,
      'far+': far,
      'left+': left,
      ...rest
    } = open.nodePositions
    expect(rest).toEqual(without.nodePositions)
    // the closed skip is link 7 here and link 4 there
    expect(open.deletionRoutes?.[7]).toEqual(without.deletionRoutes?.[4])
    expect(Object.keys(open.deletionRoutes ?? {})).toEqual(['7'])
    const reference = Object.values(rest).flat()
    const reach =
      maxOf(reference.map(p => p.x)) - minOf(reference.map(p => p.x))
    for (const line of [near!, far!, left!]) {
      const closest = minOf(
        line
          .slice(5, -5)
          .flatMap(a => reference.map(b => Math.hypot(a.x - b.x, a.y - b.y))),
      )
      expect(closest / reach).toBeGreaterThan(0.012)
    }
    const tip = rest['r4+']!.at(-1)!
    const end = far!.at(-1)!
    expect(Math.hypot(end.x - tip.x, end.y - tip.y) / reach).toBeLessThan(0.08)
  },
)

test('the drawing keys an open skip, writes all it skips on it, and puts a head only where one comes back on the reference in view', () => {
  const layout = ordered(graph)
  const svg = figureSvg(graph, layout, { spec: { width: 900 } })
  expect(svg).toContain("skips chr past the region's edge")
  for (const text of ['skips 27 kb', 'skips 80 kb', 'skips 34 kb']) {
    expect(svg).toContain(`>${text}</text>`)
  }
  const bare = figureSvg(plain, ordered(plain), {
    spec: { width: 900 },
  })
  expect(bare).not.toContain("past the region's edge")
  const { arrows } = figureData(graph, layout, {
    spec: { width: 900, links: { arrows: { every: true } } },
  })
  const heads = new Set(arrows.edge)
  const linked = (id: string) =>
    graph.edges.findIndex(e => e.from === id || e.to === id)
  expect([
    heads.has(linked('left+')),
    heads.has(linked('near+')),
    heads.has(linked('far+')),
  ]).toEqual([true, false, false])
})

test("figureData marks an open skip's stroke 'skip', at its link's width, so a reader that scales the nodes leaves it a line", () => {
  const { nodes, edges } = figureData(graph, ordered(graph), {
    spec: { width: 900 },
  })
  const marks = (open: boolean) => [
    ...new Set(
      nodes.mark.filter(
        (_, i) => ['near+', 'far+', 'left+'].includes(nodes.node[i]!) === open,
      ),
    ),
  ]
  expect(marks(true)).toEqual(['skip'])
  expect(marks(false)).toEqual(['node'])
  const near = graph.edges.findIndex(e => e.to === 'near+')
  expect(nodes.width[nodes.node.indexOf('near+')]).toBe(
    edges.width[edges.edge.indexOf(near)],
  )
})

test('an open skip that lit haplotypes take is keyed, and the line of others that share it marked a skip', () => {
  const path = (name: string, ids: string[]) => ({
    name,
    nodeIds: ids.map(id => `${id}+`),
  })
  const walked: Graph = {
    ...graph,
    paths: [
      path('A#1#c', ['r0', 'r1', 'r2', 'near']),
      path('B#1#c', ['r0', 'r1', 'r2', 'near']),
      path('C#1#c', ['r0', 'r1', 'r2', 'r3', 'r4']),
    ],
  }
  const layout = ordered(walked)
  const spec = { width: 900, walks: [{ name: 'A#1' }, { name: 'C#1' }] }
  const { nodes } = figureData(walked, layout, { spec })
  expect(
    new Set(nodes.mark.filter((_, i) => nodes.node[i] === 'near+')),
  ).toEqual(new Set(['lane', 'skip']))
  // only the skip the lit haplotype takes is in the graph
  const only: Graph = {
    ...walked,
    nodes: walked.nodes.filter(n => !['far+', 'left+'].includes(n.id)),
    edges: walked.edges.filter(
      e => !['far+', 'left+'].some(id => e.from === id || e.to === id),
    ),
  }
  const keyed = "skips chr past the region's edge"
  expect(figureSvg(only, ordered(only), { spec })).toContain(keyed)
  const allLit = {
    ...only,
    paths: only.paths!.filter(p => !p.name.startsWith('B')),
  }
  expect(figureSvg(allLit, ordered(allLit), { spec })).toContain(keyed)
})

// Whichever place its walk has among the lit ones, and whichever are nested
test.each(['ordered', 'anchored'] as const)(
  'the strands of lit haplotypes along open skips are clear of those on the reference under them, and of each other: %s',
  mode => {
    const path = (name: string, ids: string[]) => ({
      name: `${name}#1#c`,
      nodeIds: ids.map(id => `${id}+`),
    })
    const walked: Graph = {
      ...graph,
      paths: [
        path('REF', ['r0', 'r1', 'r2', 'r3', 'r4']),
        path('NEAR', ['r0', 'r1', 'r2', 'near']),
        path('FAR', ['r0', 'far']),
        path('LEFT', ['left', 'r3', 'r4']),
      ],
    }
    const layout = layoutModeByValue(mode).run(walked, undefined)!
    const overlapping = (names: string[]) => {
      const { nodes } = figureData(walked, layout, {
        spec: {
          width: 900,
          nodes: { encoding: { strokeWidth: { value: 40 } } },
          links: { encoding: { strokeWidth: { value: 30 } } },
          walks: names.map(name => ({ name: `${name}#1` })),
        },
      })
      const strokes = [
        ...Map.groupBy(
          nodes.node.flatMap((id, i) =>
            nodes.mark[i] === 'lane'
              ? [
                  {
                    id,
                    walk: nodes.walk[i],
                    x: nodes.x[i]!,
                    y: nodes.y[i]!,
                    half: nodes.width[i]! / 2,
                  },
                ]
              : [],
          ),
          ({ id, walk }) => `${id} ${walk}`,
        ).values(),
      ].map(points => ({
        id: points[0]!.id,
        xs: points.map(p => p.x),
        y: points[0]!.y,
        half: points[0]!.half,
      }))
      const skips = strokes.filter(s => /near|far|left/.test(s.id))
      expect(skips.length).toBeGreaterThan(0)
      return skips.flatMap(a =>
        strokes
          .filter(
            b =>
              b.id !== a.id &&
              minOf(a.xs) < maxOf(b.xs) &&
              maxOf(a.xs) > minOf(b.xs) &&
              Math.abs(a.y - b.y) < a.half + b.half,
          )
          .map(b => `${a.id} on ${b.id}`),
      )
    }
    expect(overlapping(['REF', 'NEAR'])).toEqual([])
    expect(overlapping(['NEAR', 'REF'])).toEqual([])
    expect(overlapping(['LEFT', 'REF', 'FAR', 'NEAR'])).toEqual([])
  },
)

// Three lit of which one skips, so its strand is to a side of the skip's line,
// a pair, whose strands are either side of it, and one of a pair, whose other has the
// skip's own line drawn faded
test.each(['ordered', 'anchored'] as const)(
  'the arrow of an open skip that lit haplotypes take is at the end of one of their strands: %s',
  mode => {
    const path = (name: string, ids: string[]) => ({
      name: `${name}#1#c`,
      nodeIds: ids.map(id => `${id}+`),
    })
    const walked: Graph = {
      ...graph,
      paths: [
        path('REF', ['r0', 'r1', 'r2', 'r3', 'r4']),
        path('NEAR', ['r0', 'r1', 'r2', 'near']),
        path('NEAR2', ['r0', 'r1', 'r2', 'near']),
        path('FAR', ['r0', 'far']),
        path('LEFT', ['left', 'r3', 'r4']),
      ],
    }
    const layout = layoutModeByValue(mode).run(walked, undefined)!
    const offLine = (names: string[]) => {
      const { nodes, tips } = figureData(walked, layout, {
        spec: {
          width: 900,
          nodes: { encoding: { strokeWidth: { value: 40 } } },
          walks: names.map(name => ({ name: `${name}#1` })),
        },
      })
      const laned = new Set(
        nodes.node.filter((_, i) => nodes.mark[i] === 'lane'),
      )
      const skipTips = tips.node.flatMap((id, i) =>
        /near|far|left/.test(id) && laned.has(id)
          ? [{ id, y: tips.y[i]!, color: tips.color[i] }]
          : [],
      )
      expect(skipTips.length).toBeGreaterThan(0)
      return skipTips.filter(
        tip =>
          !nodes.node.some(
            (id, i) =>
              id === tip.id &&
              nodes.mark[i] === 'lane' &&
              nodes.color[i] === tip.color &&
              Math.abs(nodes.y[i]! - tip.y) < 0.01,
          ),
      )
    }
    expect(offLine(['REF', 'NEAR', 'NEAR2', 'FAR'])).toEqual([])
    expect(offLine(['NEAR', 'REF', 'FAR'])).toEqual([])
    expect(offLine(['LEFT', 'REF', 'FAR'])).toEqual([])
    expect(offLine(['NEAR', 'NEAR2'])).toEqual([])
    expect(offLine(['REF', 'NEAR'])).toEqual([])
  },
)

// an open skip drawn from (410, 80) to (450, 80), up from the reference's end at
// (400, 100), on a pane 460 px wide with level ink at each of `inkAt`
const shortSkipLabel = (inkAt: readonly number[]) =>
  placeOpenSkipLabels(
    openSkipLabelCandidates({
      skips: [
        {
          node: 'skip',
          foot: { node: 'ref', side: 'end' },
          towards: 'end',
          bp: 17_000,
        },
      ],
      nodePositions: {
        ref: [
          { x: 0, y: 100 },
          { x: 400, y: 100 },
        ],
        skip: [
          { x: 410, y: 80 },
          { x: 450, y: 80 },
        ],
      },
      axis: { scaleX: 1, scaleY: 1, pixelRows: true },
      translateX: 0,
      translateY: 0,
      width: 460,
      height: 200,
    }),
    occupancy({ width: 460, height: 200 }),
    box => inkAt.some(y => box.y0 < y && y < box.y1),
  )

test('an open skip too short to hold its label has it over the line, else before its foot and clear of the rise, and none where neither is free', () => {
  const [over] = shortSkipLabel([100])
  expect(over).toMatchObject({ text: 'skips 17 kb', node: 'skip' })
  expect(over!.y).toBeLessThan(80 - 8)
  // another line 14 px over it, as where two are nested
  const [before] = shortSkipLabel([66, 100, 50])
  expect(before).toMatchObject({ text: 'skips 17 kb', y: 80 })
  expect(before!.x + ('skips 17 kb'.length * 5.7) / 2).toBeLessThan(400)
  expect(shortSkipLabel([66, 100, 80, 50])).toEqual([])
})

test("no length takes an open skip's label from it", () => {
  const texts = (skipPx?: number) =>
    [
      ...figureSvg(graph, ordered(graph), {
        spec: {
          width: 260,
          ...(skipPx && {
            deletions: { encoding: { strokeWidth: { value: skipPx } } },
          }),
        },
      }).matchAll(/middle">([^<]*)</g),
    ].map(([, text]) => text)
  // two give their length alone, as closed skips do, where the words do not fit
  expect(texts()).toEqual(
    expect.arrayContaining(['skips 80 kb', '34 kb', '27 kb']),
  )
  // and one of them has its words where a thinner line leaves them the room
  expect(texts(1)).toEqual(
    expect.arrayContaining(['skips 80 kb', '34 kb', 'skips 27 kb']),
  )
})
