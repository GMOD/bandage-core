import { figureSvg } from './figure'
import { figureData, laidOutGraph } from './figureData'
import { gfaTables } from './gfa/gfaTables'
import { ownSequenceTexts } from './graphLabels'
import { loadGraph } from './pipeline'
import { replacedReference, runKey } from './replacedReference'
import { foldThreads } from './threadFold'

import type { GraphSpec } from './grammar/spec'
import type { Graph } from './types'

const steps = (walk: string) => walk.match(/[<>]\w/g) ?? []
const sign = (step: string) => (step.startsWith('>') ? '+' : '-')

// The GFA of `walks` over a and c, each 1 kb, s of `s` bp, t of 300 and x of
// 5 kb with y of 40 bp, neither on the reference, which walks a s c
function gfaOf(
  s: number,
  walks: Record<string, string>,
  reference: Record<string, string> = { ref: '>a>s>c' },
  lengths: Record<string, number> = {},
) {
  const bp: Record<string, number> = {
    a: 1000,
    s,
    t: 300,
    c: 1000,
    x: 5000,
    y: 40,
    ...lengths,
  }
  const walked = { ...reference, ...walks }
  const taken = Object.values(walked).map(steps)
  const links = taken.flatMap(all =>
    all.slice(1).map((to, i) => {
      const from = all[i]!
      return `L\t${from[1]}\t${sign(from)}\t${to[1]}\t${sign(to)}\t0M`
    }),
  )
  return [
    ...new Set(
      taken.flat().map(([, id]) => `S\t${id}\t*\tLN:i:${bp[id ?? '']}`),
    ),
    ...new Set(links),
    ...Object.entries(walked).map(([sample, walk]) => {
      const end = steps(walk).reduce((sum, step) => sum + bp[step[1]!]!, 0)
      return `W\t${sample}\t${sample === 'ref' ? 0 : 1}\tchr\t0\t${end}\t${walk}`
    }),
  ].join('\n')
}

const graphOf = (
  s: number,
  walks: Record<string, string>,
  reference?: Record<string, string>,
) =>
  loadGraph(gfaTables(gfaOf(s, walks, reference)), 'g', {
    referencePath: 'ref#0#chr',
  })

// What the walks' own 5 kb says where changes under `belowBp` are hidden
function said(graph: Graph, belowBp = graph.threadFold?.belowBp ?? 0) {
  const own = graph.nodes.filter(node => node.length === 5000)
  const { nodes } = replacedReference(graph)
  expect(own).toHaveLength(1)
  expect([...nodes.keys()]).toContain(own[0]!.id)
  return ownSequenceTexts('5 kb', nodes.get(own[0]!.id), belowBp)
}

function folded(graph: Graph, belowBp: number) {
  const result = foldThreads(graph, belowBp)
  if (!result.folded) {
    throw new Error(result.reason)
  }
  return result.graph
}

const ADDS = ['adds 5 kb', '5 kb']
const BARE = ['5 kb']

test('sequence in place of reference says how much from the size the fold draws, and under it that it adds', () => {
  const at = (s: number) => said(folded(graphOf(s, { h1: '>a>x>c' }), 500))
  expect(at(499)).toEqual(ADDS)
  expect(at(500)).toEqual(['500 bp replaced by 5 kb'])
  expect(at(2000)).toEqual(['2 kb replaced by 5 kb'])
  expect(said(folded(graphOf(2000, { h1: '>a>x>s>c' }), 500))).toEqual(ADDS)
})

test('reference under the size a drawing hides counts as none, by a fold or by the zoom', () => {
  const graph = graphOf(80, { h1: '>a>x>c', h2: '>a>s>x>c' })
  // one leaves out 80 bp and one none
  expect(said(graph, 0)).toEqual(BARE)
  expect(said(graph, 80)).toEqual(BARE)
  expect(said(graph, 81)).toEqual(ADDS)
  // one leaves out 380 bp and one 300
  const more = graphOf(
    80,
    { h1: '>a>x>c', h2: '>a>s>x>c' },
    { ref: '>a>s>t>c' },
  )
  expect(said(more, 0)).toEqual(['300\u2013380 bp replaced by 5 kb'])
  expect(said(more, 300)).toEqual(['300\u2013380 bp replaced by 5 kb'])
  expect(said(more, 301)).toEqual(BARE)
  expect(said(more, 381)).toEqual(ADDS)
})

test("a fold's loop of one node has what the node says", () => {
  const graph = folded(graphOf(2000, { h1: '>a>x>c' }), 500)
  const { nodes, runs } = replacedReference(graph)
  const own = graph.nodes.find(node => node.length === 5000)!.id
  expect(runs.get(runKey([own]))).toEqual({ least: 2000, most: 2000 })
  expect(nodes.get(own)).toEqual({ least: 2000, most: 2000 })
})

test('unfolded it says any it stands in place of, whichever way its walk reads', () => {
  expect(said(graphOf(499, { h1: '>a>x>c' }))).toEqual([
    '499 bp replaced by 5 kb',
  ])
  expect(said(graphOf(499, { h1: '<c<x<a' }))).toEqual([
    '499 bp replaced by 5 kb',
  ])
  expect(said(graphOf(499, { h1: '>a>x>s>c' }))).toEqual(ADDS)
})

test('where walks leave out unlike amounts it says the span, and its length alone where one leaves out none', () => {
  const reference = { ref: '>a>s>t>c' }
  const all = '>a>x>c'
  const less = '>a>x>t>c'
  for (const walks of [
    { h1: all, h2: less },
    { h1: less, h2: all },
  ]) {
    expect(said(graphOf(2000, walks, reference))).toEqual([
      '2\u20132.3 kb replaced by 5 kb',
    ])
  }
  expect(said(graphOf(2000, { h1: all, h2: '>a>s>x>c' }))).toEqual(BARE)
})

test('one of several nodes in place of reference has its length alone, and of several that add says it adds', () => {
  const replacing = graphOf(2000, { h1: '>a>x>y>c' })
  expect(said(replacing)).toEqual(BARE)
  expect([...replacedReference(replacing).runs.values()]).toEqual([
    { least: 2000, most: 2000 },
  ])
  // and where another walk has it alone
  expect(said(graphOf(2000, { h1: '>a>x>y>c', h2: '>a>x>c' }))).toEqual(BARE)
  expect(said(graphOf(2000, { h1: '>a>x>c', h2: '>a>x>y>c' }))).toEqual(BARE)
  expect(said(graphOf(2000, { h1: '>a>x>y>s>c' }))).toEqual(ADDS)
  expect(said(graphOf(80, { h1: '>a>x>y>c' }), 81)).toEqual(ADDS)
})

test('its length alone where the reference it stands in place of cannot be told', () => {
  // on to the reference read the other way
  expect(said(graphOf(2000, { h1: '>a>x<c' }))).toEqual(BARE)
  // back on before where it left
  expect(said(graphOf(2000, { h1: '>a>s>x>s>c' }))).toEqual(BARE)
  // from the walk's own end
  expect(said(graphOf(2000, { h1: '>x>c' }))).toEqual(BARE)
  // off a node the reference walks twice, and on to one
  expect(said(graphOf(2000, { h1: '>a>x>c' }, { ref: '>a>a>s>c' }))).toEqual(
    BARE,
  )
  expect(said(graphOf(2000, { h1: '>a>x>c' }, { ref: '>a>s>c>c' }))).toEqual(
    BARE,
  )
  const graph = graphOf(2000, { h1: '>a>x>c' })
  // from one chromosome to another
  expect(
    said({
      ...graph,
      nodes: graph.nodes.map(node =>
        node.name === 'c'
          ? { ...node, stable: { ...node.stable!, refName: 'ref#0#chr2' } }
          : node,
      ),
    }),
  ).toEqual(BARE)
  // through a node that stands for what was not loaded
  expect(
    said({
      ...graph,
      nodes: graph.nodes.map(node =>
        node.length === 5000 ? { ...node, placeholder: true } : node,
      ),
    }),
  ).toEqual(BARE)
})

// What the drawing writes of sizes, in its data
async function drawnSizes(gfa: string, more: GraphSpec) {
  const spec: GraphSpec = { width: 600, height: 300, ...more }
  const { graph, layout } = await laidOutGraph(gfa, 'g', spec)
  return figureData(graph, layout, { spec })
    .labels.text.map(String)
    .filter(text => / (?:bp|kb)$/.test(text))
}

test('one in place of reference whose line is too short for it is written outside its bend, whole', async () => {
  // as at tomato CSR: about 400 bp drawn over the 900 it stands in place of
  const gfa = gfaOf(900, { h1: '>a>x>c' }, undefined, {
    a: 3000,
    c: 3000,
    x: 400,
  })
  for (const show of [true, false]) {
    expect(
      await drawnSizes(gfa, {
        width: 1200,
        layout: { mode: 'force' },
        sites: { small: { show: true } },
        labels: { loops: { show } },
      }),
    ).toEqual(['900 bp replaced by 400 bp'])
  }
})

test("a fold's own threshold is the size it counts as none", async () => {
  const drawn = (threshold: number) =>
    drawnSizes(gfaOf(600, { h1: '>a>x>c' }), {
      layout: { mode: 'anchored' },
      labels: { haplotypes: { show: false } },
      transform: [{ type: 'fold', threshold }],
    })
  expect(await drawn(500)).toEqual(['600 bp replaced by 5 kb'])
  expect(await drawn(601)).toEqual(['adds 5 kb'])
})

test('a drawing whose key says variants under some size are hidden counts reference under it as none', async () => {
  // y, 40 bp added in s, is under what this zoom hides, as s's 80 bp are
  const gfa = gfaOf(80, { h1: '>a>x>c', h2: '>a>s>y>c' })
  const written = async (show: boolean) => {
    const spec: GraphSpec = {
      width: 600,
      height: 300,
      layout: { mode: 'force' },
      sites: { small: { show } },
    }
    const { graph, layout } = await laidOutGraph(gfa, 'g', spec)
    const svg = figureSvg(graph, layout, { spec })
    return {
      figure: [...svg.matchAll(/>([^<>]*5 kb)</g)].map(([, text]) => text),
      data: figureData(graph, layout, { spec })
        .labels.text.map(String)
        .filter(text => text.endsWith('5 kb')),
      key: /[Vv]ariants? under|variants? </.test(svg),
    }
  }
  expect(await written(false)).toEqual({
    figure: ['adds 5 kb'],
    data: ['adds 5 kb'],
    key: true,
  })
  expect(await written(true)).toEqual({
    figure: ['80 bp replaced by 5 kb'],
    data: ['80 bp replaced by 5 kb'],
    key: false,
  })
})
