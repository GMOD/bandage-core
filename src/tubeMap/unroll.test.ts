import { readFileSync } from 'fs'
import { join } from 'path'
import { gunzipSync } from 'zlib'

import { isBackbone } from '../anchoredNodes'
import { gfaGraph } from '../gfa/gfaTables'
import { resolveGraphSpec } from '../grammar/resolve'
import { transformedGraph } from '../graphTransform'
import { copyOfText } from '../hoverText'
import { pathSteps, tubeMapLayout } from '../layout/tubeMapLayout'
import { loadGraph } from '../pipeline'
import { ownStrand } from '../util/geometry'
import { tubeMapPicture } from './draw'
import { foldTubeMap } from './fold'
import { tubeMapNodeColors } from './nodeColors'
import { unrolled } from './unroll'

import type { GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'

const steps = (walk: string) => walk.match(/[<>][^<>]+/g)!
const signed = (step: string) =>
  `${step.slice(1)}\t${step.startsWith('>') ? '+' : '-'}`

// The first walk is the reference; a node is 4 kb where `lengths` gives none
function graphOf(walks: string[], lengths: Record<string, number> = {}) {
  const bp = (step: string) => lengths[step.slice(1)] ?? 4000
  const nodes = new Set(walks.flatMap(steps).map(step => step.slice(1)))
  const links = new Set(
    walks.flatMap(walk =>
      steps(walk)
        .slice(1)
        .map((step, i) => `L\t${signed(steps(walk)[i]!)}\t${signed(step)}\t0M`),
    ),
  )
  return loadGraph(
    [
      'H\tVN:Z:1.1',
      ...[...nodes].map(id => `S\t${id}\t*\tLN:i:${bp(`>${id}`)}`),
      ...links,
      ...walks.map((walk, i) => {
        const total = steps(walk).reduce((sum, step) => sum + bp(step), 0)
        return `W\ts${i}\t0\tchr1\t0\t${total}\t${walk}`
      }),
    ].join('\n'),
    'g',
    { referencePath: 's0#0#chr1' },
  )
}

const walkText = (graph: Graph) =>
  pathSteps(graph).map(walk =>
    walk
      .map(
        ({ node, strand }) =>
          `${strand === '+' ? '>' : '<'}${node.copyOf?.names[0] ?? node.name}`,
      )
      .join(''),
  )

const copies = (graph: Graph) =>
  graph.nodes.flatMap(({ copyOf }) => (copyOf ? [copyOf] : []))

function laidOut(graph: Graph, transform: GraphSpec['transform'] = []) {
  const spec: GraphSpec = {
    layout: { mode: 'tubemap' },
    nodes: { encoding: { color: { field: 'position' } } },
    transform,
  }
  const drawn = transformedGraph(graph, spec)
  const resolved = resolveGraphSpec(spec, drawn).spec
  return { drawn, resolved, layout: tubeMapLayout(drawn, resolved)!.tubeMap! }
}

const turnsOf = (graph: Graph, transform: GraphSpec['transform']) =>
  laidOut(graph, transform).layout.layout.shapes.turns.length

const UNROLL = { type: 'unroll' } as const
const FOLD = { type: 'fold', threshold: 1000 } as const

test('an inversion, a tandem copy and two swapped blocks each draw as a box of what they copy, and no walk turns back', () => {
  const kb = (n: number) => n * 1000
  const place = (start: number, end: number) => ({
    refName: 's0#0#chr1',
    start: kb(start),
    end: kb(end),
  })
  const cases = [
    ['>a>b<d<c>e>f', { ...place(8, 16), reversed: true }],
    ['>a>b>c>d>c>d>e>f', place(8, 16)],
    ['>a>b>d>c>e>f', place(8, 12)],
  ] as const
  for (const [walk, copied] of cases) {
    const graph = graphOf(['>a>b>c>d>e>f', walk])
    expect(turnsOf(graph, [FOLD])).toBeGreaterThan(0)
    expect(turnsOf(graph, [UNROLL, FOLD])).toBe(0)
    const [made, ...more] = copies(
      transformedGraph(graph, {
        layout: { mode: 'tubemap' },
        transform: [UNROLL, FOLD],
      }),
    )
    expect(more).toEqual([])
    expect(made).toMatchObject(copied)
  }
})

test("a walk that reads the reference's node once is on it, whatever copies other walks have of it", () => {
  const graph = graphOf(['>a>b>c>d', '>a>b>b>c>d', '>a>y>b>c>d'])
  const drawn = unrolled(graph)
  const own = pathSteps(drawn)[2]!
  expect(own.map(({ node }) => node.copyOf?.names[0] ?? node.name)).toEqual([
    'a',
    'y',
    'b',
    'c',
    'd',
  ])
  expect(own.filter(({ node }) => node.copyOf)).toEqual([])
})

test('a walk stored from its other end is lined up as the reference reads it, and one that turns nowhere keeps the graph as it is', () => {
  const graph = graphOf(['>a>b>c>d', '<d<c<b<a', '>a>c>d', '>a>x>d'])
  expect(unrolled(graph)).toBe(graph)
})

test('a reference that reads a segment twice has a place on itself for each reading, end to end', () => {
  const graph = graphOf(['>a>b>c>b>c>d', '>a>b>c>d'])
  const reference = unrolled(graph)
    .nodes.filter(isBackbone)
    .sort((a, b) => a.stable.start - b.stable.start)
  expect(reference.map(node => node.stable.start)).toEqual([
    0, 4000, 8000, 12_000, 16_000, 20_000,
  ])
  expect(foldTubeMap(unrolled(graph), 1000)!.cuts).not.toContain(
    'reference-gap',
  )
})

test('a copy beside new sequence is a box of its own, whether a fold or a merge joins the nodes', () => {
  const graph = graphOf(['>a>b>c>d', '>a>b>c>x>y>b>c>d'])
  for (const transform of [
    [UNROLL, FOLD],
    [UNROLL, { type: 'merge' }],
  ] as const) {
    const { layout } = laidOut(graph, transform)
    const boxes = layout.graph.nodes
      .filter(node => !isBackbone(node))
      .map(node => [node.length, !!node.copyOf])
    expect(boxes).toContainEqual([8000, true])
    expect(boxes).toContainEqual([8000, false])
  }
})

test("a copy takes its original's colour, is captioned as one, and says in a hover what it copies", () => {
  const graph = graphOf(['>a>b>c>d', '>a<c>b>c>d'])
  const { drawn, resolved, layout } = laidOut(graph, [UNROLL])
  const colors = tubeMapNodeColors(drawn, resolved)!
  const copy = drawn.nodes.find(node => node.copyOf)!
  expect(colors.get(copy.id)).toBe(colors.get('c+'))
  expect(copyOfText(copy)).toBe('reversed copy of s0 chr1:8,001-12,000')
  expect(copyOfText({})).toBeUndefined()
  expect(
    tubeMapPicture(layout).nodes.find(node => node.name === copy.id)
      ?.offReference?.word,
  ).toBe('reversed')
})

test('a random walk reads the same nodes on the same strands unrolled, and never steps back', () => {
  let state = 11
  const random = (below: number) => {
    state = (state * 48_271) % 2_147_483_647
    return state % below
  }
  const turnRound = (walk: string[]) =>
    walk.map(s => (s.startsWith('>') ? '<' : '>') + s.slice(1)).reverse()
  for (let round = 0; round < 200; round++) {
    const base = Array.from({ length: 4 + random(12) }, (_, i) => `>n${i}`)
    // each edit takes a stretch out, reads it twice, turns it, moves it, or
    // puts a new node in
    const edited = (walk: string[]) => {
      const at = random(walk.length)
      const part = walk.slice(at, at + 1 + random(4))
      const rest = walk.slice(at + part.length)
      const before = walk.slice(0, at)
      const edits = [
        [...before, ...rest],
        [...before, ...part, ...part, ...rest],
        [...before, ...turnRound(part), ...rest],
        [...before, ...rest.slice(0, 2), ...part, ...rest.slice(2)],
        [...before, `>x${random(5)}`, ...part, ...rest],
      ]
      const next = edits[random(edits.length)]!
      return next.length > 1 ? next : walk
    }
    const walks = Array.from({ length: 1 + random(5) }, () => {
      let walk = base
      for (let i = random(4); i > 0; i--) {
        walk = edited(walk)
      }
      return (random(5) === 0 ? turnRound(walk) : walk).join('')
    })
    const lengths = Object.fromEntries(
      [...base.keys()].map(i => [`n${i}`, 1 + random(9000)]),
    )
    const graph = graphOf(walks, lengths)
    const flat = unrolled(graph)
    expect(walkText(flat), `round ${round}`).toEqual(walks)
    // each walk runs one way along the line, whichever end it is stored from
    const mixed = pathSteps(flat).filter(
      walk =>
        new Set(walk.map(s => s.strand === ownStrand(s.node.id))).size > 1,
    )
    expect(flat === graph ? [] : mixed).toEqual([])
    const ids = flat.nodes.map(node => node.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const threshold of [0, 1000]) {
      const { layout } = laidOut(graph, [
        UNROLL,
        ...(threshold ? [{ type: 'fold', threshold } as const] : []),
        { type: 'merge' },
      ])
      expect(
        layout.layout.shapes.turns.length,
        `round ${round} at ${threshold}: ${walks.join(' ')}`,
      ).toBe(0)
    }
  }
})

test("C4's syng graph draws with no turn, each walk of the length it had", () => {
  const text = gunzipSync(
    readFileSync(
      join(__dirname, '..', '..', 'test_data', 'syng', 'c4.syng.gfa.gz'),
    ),
  ).toString()
  const kept = text
    .split('\n')
    .filter(
      line =>
        !/^[PW]\t/.test(line) ||
        /^[PW]\t(grch38|HG01978[#\t]2|HG01952[#\t]1)/.test(line),
    )
    .join('\n')
  const graph = loadGraph(kept, 'c4', { referencePath: 'grch38#chr6' })
  const fold = { type: 'fold', threshold: 3000 } as const
  expect(graph.paths!.length).toBeGreaterThan(2)
  // 8 on tubemap-core 10.1.0
  expect(turnsOf(graph, [fold])).toBeGreaterThan(0)
  expect(turnsOf(graph, [UNROLL, fold])).toBe(0)
  const bpOf = (g: Graph) =>
    pathSteps(g).map(walk => walk.reduce((bp, s) => bp + s.node.length, 0))
  expect(bpOf(unrolled(graph))).toEqual(bpOf(graph))
})

const tagged = (walks: Record<string, string>, at = 0) =>
  gfaGraph(
    [
      'H\tVN:Z:1.1',
      ...['a', 'b', 'c', 'd'].map(
        (id, i) =>
          `S\t${id}\t*\tLN:i:4000\tSN:Z:chr1\tSO:i:${at + i * 4000}\tSR:i:0`,
      ),
      ...new Set(
        Object.values(walks).flatMap(walk =>
          steps(walk)
            .slice(1)
            .map(
              (step, i) => `L\t${signed(steps(walk)[i]!)}\t${signed(step)}\t0M`,
            ),
        ),
      ),
      ...Object.entries(walks).map(
        ([name, walk]) =>
          `W\t${name}\t1\tctg\t0\t${steps(walk).length * 4000}\t${walk}`,
      ),
    ].join('\n'),
  )

test("a graph tagged with its reference's coordinates, and holding no walk of it, places no copy on the reference", () => {
  const graph = tagged({ H1: '>a>b>b>d', H2: '>a>b>c>d' })
  const flat = unrolled(graph)
  const copy = flat.nodes.find(node => node.copyOf)!
  expect(isBackbone(copy)).toBe(false)
  const { drawn } = laidOut(graph, [UNROLL, FOLD])
  const ids = drawn.nodes.map(node => node.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(drawn.paths![0]!.nodeIds).not.toEqual(drawn.paths![1]!.nodeIds)
})

test('an inversion of most of a window is the box said to be reversed, and not the sequence either side of it', () => {
  const { drawn } = laidOut(graphOf(['>a>b>c>d>e>f', '>a<e<d<c<b>f']), [
    UNROLL,
    FOLD,
  ])
  expect(copies(drawn)).toMatchObject([
    { start: 4000, end: 20_000, reversed: true, moved: true },
  ])
})

test('two walks of a contig the reference does not hold, stored from opposite ends, share its nodes', () => {
  const graph = graphOf(['>a>b', '>x>y>z', '<z<y<x'])
  expect(unrolled(graph)).toBe(graph)
})

test('a box states the stretch most of it copies, and never one that spans sequence it does not hold', () => {
  const graph = graphOf(['>a>b>c>d>e>f>g', '>a>b>e>b>c>d>e>f>g'])
  for (const step of [FOLD, { type: 'merge' }] as const) {
    const { drawn } = laidOut(graph, [UNROLL, step])
    for (const node of drawn.nodes) {
      const { start = 0, end = 0 } = node.copyOf ?? {}
      expect(end - start).toBeLessThanOrEqual(node.length)
    }
  }
})

test('a stretch its walk reads once, elsewhere than the others, is said to be moved and not another copy', () => {
  const swap = copies(unrolled(graphOf(['>a>b>c>d>e>f', '>a>b>d>c>e>f'])))
  expect(swap).toMatchObject([{ moved: true }])
  expect(copyOfText({ copyOf: swap[0]! })).toMatch(/^moved from s0 chr1:/)
  const twice = copies(unrolled(graphOf(['>a>b>c>d', '>a>b>c>b>c>d'])))
  expect(twice.map(copy => copy.moved)).toEqual([undefined, undefined])
})

test('the step is named where it unrolls nothing: under a layout that is no tube map', () => {
  const graph = graphOf(['>a>b>c>d', '>a<c<b>d'])
  const spec: GraphSpec = { layout: { mode: 'force' }, transform: [UNROLL] }
  const drawn = transformedGraph(graph, spec)
  expect(drawn).toBe(graph)
  expect(
    resolveGraphSpec(spec, drawn).fallbacks.map(({ path, code }) => [
      path,
      code,
    ]),
  ).toContainEqual(['transform[0]', 'mode-inapplicable'])
})
