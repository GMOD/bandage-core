import { readFileSync } from 'node:fs'

import { deletionEdges } from './deletionEdges'
import { SMUDGE_NODES, foldVariants, foldedVariants } from './foldVariants'
import { columnPick, foldedCut } from './foldedCut'
import { gfaGraph } from './gfa/gfaTables'
import { writeRgfa } from './gfa/writeRgfa'
import { loadGraph } from './pipeline'

import type { Graph } from './types'

function rgfa(lines: string[]) {
  return gfaGraph(lines.join('\n'))
}

function seg(id: string, sn: string, so: number, len: number, rank: number) {
  return `S\t${id}\t*\tLN:i:${len}\tSN:Z:${sn}\tSO:i:${so}\tSR:i:${rank}`
}

function link(a: string, b: string, sa = '+', sb = '+') {
  return `L\t${a}\t${sa}\t${b}\t${sb}\t0M`
}

const names = (graph: Graph) => graph.nodes.map(n => n.name).sort()

// chr runs r1..r6, 1 kb each. On it:
// - a 50 bp insertion between r1 and r2 (small)
// - a 20 kb insertion between r2 and r3 (big)
// - a 100 bp allele standing in for r4 (1 kb), between r3 and r5 (small)
// - a deletion r1 -> r6 skipping 4 kb
const BASE = [
  seg('r1', 'ref#chr', 0, 1000, 0),
  seg('r2', 'ref#chr', 1000, 1000, 0),
  seg('r3', 'ref#chr', 2000, 1000, 0),
  seg('r4', 'ref#chr', 3000, 1000, 0),
  seg('r5', 'ref#chr', 4000, 1000, 0),
  seg('r6', 'ref#chr', 5000, 1000, 0),
  link('r1', 'r2'),
  link('r2', 'r3'),
  link('r3', 'r4'),
  link('r4', 'r5'),
  link('r5', 'r6'),
  seg('ins50', 'a#chr', 0, 50, 1),
  link('r1', 'ins50'),
  link('ins50', 'r2'),
  seg('ins20k', 'b#chr', 0, 20_000, 1),
  link('r2', 'ins20k'),
  link('ins20k', 'r3'),
  seg('sub', 'a#chr', 500, 100, 1),
  link('r3', 'sub'),
  link('sub', 'r5'),
  link('r1', 'r6'),
]

test('variants under the threshold fold, larger ones stay', () => {
  const folded = foldVariants(rgfa(BASE), 10_000)
  expect(names(folded)).toContain('ins20k')
  expect(names(folded)).not.toContain('ins50')
  expect(names(folded)).not.toContain('sub')
  // the 4 kb deletion folds too
  expect(
    folded.edges.some(e => e.from.startsWith('r1') && e.to.startsWith('r6')),
  ).toBe(false)
})

test('an allele standing in for more reference than the threshold stays', () => {
  const folded = foldVariants(rgfa(BASE), 500)
  // 100 bp of sequence, but it replaces r4's 1 kb
  expect(names(folded)).toContain('sub')
  expect(names(folded)).not.toContain('ins50')
})

test('a deletion as long as the threshold stays', () => {
  const folded = foldVariants(rgfa(BASE), 4000)
  expect(
    folded.edges.some(e => e.from.startsWith('r1') && e.to.startsWith('r6')),
  ).toBe(true)
})

test('the backbone between kept structure merges into one segment', () => {
  const folded = foldVariants(rgfa(BASE), 10_000)
  // r1-r2 stays split from r3-r6 only where ins20k hangs
  const backbone = folded.nodes
    .filter(n => n.stable?.rank === 0)
    .map(n => [n.name, n.stable!.start, n.length])
  expect(backbone).toEqual([
    ['r1', 0, 2000],
    ['r3', 2000, 4000],
  ])
  expect(folded.edges.map(e => `${e.from}>${e.to}`).sort()).toEqual([
    'ins20k+>r3+',
    'r1+>ins20k+',
    'r1+>r3+',
  ])
})

// A 30 kb allele on x#chr hung off the backbone through a 200 bp piece of
// another assembly's sequence, with small pieces tangled around it: one on
// its interior joining two other small pieces, which reach back to it.
const TANGLE = [
  seg('r1', 'ref#chr', 0, 1000, 0),
  seg('r2', 'ref#chr', 1000, 1000, 0),
  link('r1', 'r2'),
  seg('bridge', 'y#chr', 0, 200, 2),
  link('r1', 'bridge'),
  seg('big1', 'x#chr', 0, 15_000, 1),
  seg('big2', 'x#chr', 15_000, 15_000, 1),
  link('bridge', 'big1'),
  link('big1', 'big2'),
  link('big2', 'r2'),
  seg('t1', 'z#chr', 0, 300, 3),
  seg('t2', 'w#chr', 0, 400, 3),
  link('big1', 't1'),
  link('t1', 't2'),
  link('t2', 'big2', '+', '-'),
  link('t2', 'r2'),
]

test('a big allele keeps the small piece that hangs it on the backbone, and the tangle around it goes', () => {
  const folded = foldVariants(rgfa(TANGLE), 10_000)
  expect(names(folded)).toEqual(['big1', 'bridge', 'r1', 'r2'])
  const big = folded.nodes.find(n => n.name === 'big1')!
  // big1 and big2 are one allele, and nothing kept branches between them
  expect(big.length).toBe(30_000)
})

test('folding twice is folding once at the larger threshold', () => {
  const graph = gfaGraph(readFileSync('test_data/ecoli_rgfa_slice.gfa', 'utf8'))
  for (const [a, b] of [
    [50, 500],
    [100, 2000],
    [500, 500],
  ] as const) {
    expect(writeRgfa(foldVariants(foldVariants(graph, a), b))).toBe(
      writeRgfa(foldVariants(graph, b)),
    )
  }
  expect(foldVariants(graph, 2000).nodes.length).toBeLessThan(
    graph.nodes.length,
  )
})

test('the result does not depend on the order the file lists things in', () => {
  const graph = rgfa(TANGLE)
  const reversed = {
    ...graph,
    nodes: [...graph.nodes].reverse(),
    edges: [...graph.edges].reverse(),
  }
  expect(names(foldVariants(reversed, 10_000))).toEqual(
    names(foldVariants(graph, 10_000)),
  )
})

test('a graph with walks, or with no backbone, is left as it is', () => {
  const walked = rgfa([...BASE, 'P\thap\tr1+,ins50+,r2+\t*'])
  expect(foldVariants(walked, 10_000)).toBe(walked)
  const unanchored = rgfa([
    'S\ta\t*\tLN:i:5',
    'S\tb\t*\tLN:i:5',
    link('a', 'b'),
  ])
  expect(foldVariants(unanchored, 10_000)).toBe(unanchored)
})

test('a link to a segment the graph does not hold is not written', () => {
  expect(
    writeRgfa(rgfa([seg('r1', 'ref#chr', 0, 5, 0), link('r1', 'ghost')])),
  ).toBe('H\tVN:Z:1.0\nS\tr1\t*\tLN:i:5\tSN:Z:ref#chr\tSO:i:0\tSR:i:0\n')
})

// The fold as bandage-fold writes it, and the same graph re-read from that
const written = (graph: Graph, below: number) =>
  writeRgfa(foldVariants(graph, below))
const reread = (text: string) => gfaGraph(text)

function pathGfa(lines: string[]) {
  const graph = loadGraph(lines.join('\n'), 'paths.gfa')
  return { ...graph, paths: undefined }
}

const rgfaOut = (segments: string[], links: string[]) =>
  ['H\tVN:Z:1.0', ...segments, ...links, ''].join('\n')

// a, b and c abut on the reference; the inversion reads b reversed
const INVERSION = [
  seg('a', 'ref#chr', 0, 1000, 0),
  seg('b', 'ref#chr', 1000, 140, 0),
  seg('c', 'ref#chr', 1140, 1000, 0),
  link('a', 'b'),
  link('b', 'c'),
  link('a', 'b', '+', '-'),
  link('b', 'c', '-', '+'),
]

test('a 140 bp inversion folds at 100 kb and stays at 100 bp', () => {
  expect(written(rgfa(INVERSION), 100_000)).toBe(
    rgfaOut([seg('a', 'ref#chr', 0, 2140, 0)], []),
  )
  expect(written(rgfa(INVERSION), 100)).toBe(
    rgfaOut(INVERSION.slice(0, 3), INVERSION.slice(3)),
  )
})

// b1, b2 and b3 read reversed between a and c; the breakpoints each span
// all 170 bp, though a's end lies 70 bp from b3's start
const UNEVEN = [
  seg('a', 'ref#chr', 0, 1000, 0),
  seg('b1', 'ref#chr', 1000, 30, 0),
  seg('b2', 'ref#chr', 1030, 40, 0),
  seg('b3', 'ref#chr', 1070, 100, 0),
  seg('c', 'ref#chr', 1170, 1000, 0),
  link('a', 'b1'),
  link('b1', 'b2'),
  link('b2', 'b3'),
  link('b3', 'c'),
  link('a', 'b3', '+', '-'),
  link('b1', 'c', '-', '+'),
]

test('an uneven inversion keeps both breakpoints at 100 bp and folds both at 1 kb', () => {
  expect(written(rgfa(UNEVEN), 100)).toBe(
    rgfaOut(
      [
        seg('a', 'ref#chr', 0, 1000, 0),
        seg('b1', 'ref#chr', 1000, 170, 0),
        seg('c', 'ref#chr', 1170, 1000, 0),
      ],
      [
        link('a', 'b1'),
        link('b1', 'c'),
        link('a', 'b1', '+', '-'),
        link('b1', 'c', '-', '+'),
      ],
    ),
  )
  expect(written(rgfa(UNEVEN), 1000)).toBe(
    rgfaOut([seg('a', 'ref#chr', 0, 2170, 0)], []),
  )
})

test('an uneven inversion folded at 50 bp and then 1 kb folds as at 1 kb', () => {
  const graph = rgfa(UNEVEN)
  expect(written(foldVariants(graph, 50), 1000)).toBe(written(graph, 1000))
})

test('a 140 bp tandem duplication folds at 1 kb and stays at 100 bp', () => {
  const graph = rgfa([...INVERSION.slice(0, 5), link('b', 'b')])
  expect(written(graph, 1000)).toBe(
    rgfaOut([seg('a', 'ref#chr', 0, 2140, 0)], []),
  )
  expect(written(graph, 100)).toBe(
    rgfaOut(INVERSION.slice(0, 3), [
      link('a', 'b'),
      link('b', 'c'),
      link('b', 'b'),
    ]),
  )
})

// r3 links back to r1's start, 3 kb behind its end. A 600 bp insertion keeps
// r3 apart at 500 bp, while r1 and r2 merge into a segment r3 abuts.
const BACK_LINK = [
  seg('r1', 'ref#chr', 0, 1000, 0),
  seg('r2', 'ref#chr', 1000, 1000, 0),
  seg('r3', 'ref#chr', 2000, 1000, 0),
  link('r1', 'r2'),
  link('r2', 'r3'),
  link('r3', 'r1'),
  seg('ins', 'a#chr', 0, 600, 1),
  link('r2', 'ins'),
  link('ins', 'r3'),
]

test('a link back to a segment that abuts after a merge does not continue it', () => {
  const graph = rgfa(BACK_LINK)
  const once = foldVariants(graph, 500)
  expect(writeRgfa(once)).toBe(
    rgfaOut(
      [
        seg('r1', 'ref#chr', 0, 2000, 0),
        seg('r3', 'ref#chr', 2000, 1000, 0),
        seg('ins', 'a#chr', 0, 600, 1),
      ],
      [
        link('r1', 'r3'),
        link('r3', 'r1'),
        link('r1', 'ins'),
        link('ins', 'r3'),
      ],
    ),
  )
  const direct = rgfaOut([seg('r1', 'ref#chr', 0, 3000, 0)], [link('r1', 'r1')])
  expect(written(graph, 1000)).toBe(direct)
  expect(written(once, 1000)).toBe(direct)
})

// x leaves r1's end and comes back onto r3's end, 2 kb along the reference,
// carrying 100 bp of its own. r2 and r3 merge at 50 bp, which moves r3's start
// but not the end x lands on.
const FAR_SIDE = [
  seg('r1', 'ref#chr', 0, 1000, 0),
  seg('r2', 'ref#chr', 1000, 1000, 0),
  seg('r3', 'ref#chr', 2000, 1000, 0),
  link('r1', 'r2'),
  link('r2', 'r3'),
  seg('x', 'a#chr', 0, 100, 1),
  link('r1', 'x'),
  link('x', 'r3', '+', '-'),
]

test('an allele on a neighbour’s far side keeps its size when the backbone beside it merges', () => {
  const graph = rgfa(FAR_SIDE)
  const kept = rgfaOut(
    [
      seg('r1', 'ref#chr', 0, 1000, 0),
      seg('r2', 'ref#chr', 1000, 2000, 0),
      seg('x', 'a#chr', 0, 100, 1),
    ],
    // the link into r3's far end, as the graph states it: read one way, as
    // an inversion's links are, it is stated from its lower-named end
    [link('r1', 'r2'), link('r1', 'x'), link('r2', 'x', '+', '-')],
  )
  expect(written(graph, 1500)).toBe(kept)
  expect(written(foldVariants(graph, 50), 1500)).toBe(kept)
  expect(written(graph, 2500)).toBe(
    rgfaOut([seg('r1', 'ref#chr', 0, 3000, 0)], []),
  )
})

// The reference path reads b reversed; another path detours through a 5 kb x
const REVERSED_ON_REFERENCE = [
  'S\ta\t*\tLN:i:1000',
  'S\tb\t*\tLN:i:100',
  'S\tc\t*\tLN:i:1000',
  'S\tx\t*\tLN:i:5000',
  link('a', 'b', '+', '-'),
  link('b', 'c', '-', '+'),
  link('a', 'x'),
  link('x', 'c'),
  'P\tref\ta+,b-,c+\t*',
  'P\talt\ta+,x+,c+\t*',
]

test('a segment the reference path reads reversed stays on the reference', () => {
  const graph = pathGfa(REVERSED_ON_REFERENCE)
  const folded = rgfaOut(
    [
      `${seg('a', 'ref', 0, 1000, 0)}\tSM:Z:alt,ref`,
      `${seg('b', 'ref', 1000, 100, 0)}\tSM:Z:ref`,
      `${seg('c', 'ref', 1100, 1000, 0)}\tSM:Z:alt,ref`,
      `${seg('x', 'alt', 1000, 5000, 1)}\tSM:Z:alt`,
    ],
    [link('a', 'b'), link('b', 'c'), link('a', 'x'), link('x', 'c')],
  )
  expect(written(graph, 1000)).toBe(folded)
  expect(written(reread(folded), 1000)).toBe(folded)
  expect(written(reread(written(graph, 50)), 1000)).toBe(folded)
})

// alt reads a 300 bp y and a 300 bp x reversed, in place of 2 kb of reference
const REVERSED_OFF_REFERENCE = [
  'S\ta\t*\tLN:i:1000',
  'S\tb\t*\tLN:i:2000',
  'S\tc\t*\tLN:i:1000',
  'S\tx\t*\tLN:i:300',
  'S\ty\t*\tLN:i:300',
  link('a', 'b'),
  link('b', 'c'),
  link('a', 'y', '+', '-'),
  link('y', 'x', '-', '-'),
  link('x', 'c', '-', '+'),
  'P\tref\ta+,b+,c+\t*',
  'P\talt\ta+,y-,x-,c+\t*',
]

test('an allele its path reads reversed stays whole', () => {
  const graph = pathGfa(REVERSED_OFF_REFERENCE)
  const folded = rgfaOut(
    [
      `${seg('a', 'ref', 0, 1000, 0)}\tSM:Z:alt,ref`,
      `${seg('b', 'ref', 1000, 2000, 0)}\tSM:Z:ref`,
      `${seg('c', 'ref', 3000, 1000, 0)}\tSM:Z:alt,ref`,
      `${seg('y', 'alt', 1000, 600, 1)}\tSM:Z:alt`,
    ],
    [link('a', 'b'), link('b', 'c'), link('a', 'y'), link('y', 'c')],
  )
  expect(written(graph, 1000)).toBe(folded)
  expect(written(reread(folded), 1000)).toBe(folded)
  expect(written(reread(written(graph, 50)), 1000)).toBe(folded)
})

test('an allele run that starts with a 0 bp segment keeps its orientation', () => {
  const folded = foldVariants(
    rgfa([
      seg('A', 'ref', 0, 100, 0),
      seg('B', 'ref', 100, 100, 0),
      seg('x', 'alt', 500, 0, 1),
      seg('y', 'alt', 500, 1000, 1),
      link('A', 'B'),
      link('A', 'x'),
      link('x', 'y'),
      link('y', 'B'),
    ]),
    50,
  )
  expect(folded.edges).toContainEqual({
    from: 'A+',
    to: 'x+',
    fromStrand: '+',
    toStrand: '+',
  })
})

test('a short skip whose reference a cut left out stays, so the cut does not split', () => {
  const cut = rgfa([
    seg('r1', 'ref#chr', 0, 1000, 0),
    seg('r3', 'ref#chr', 1063, 1000, 0),
    link('r1', 'r3'),
  ])
  const folded = foldVariants(cut, 432, { cut: true })
  expect(folded.edges.map(e => [e.from, e.to, e.foldBridge])).toEqual([
    ['r1+', 'r3+', true],
  ])
  expect(deletionEdges(folded)).toEqual([])
})

test('of the small skips that could rejoin a cut, the shortest stays', () => {
  const cut = rgfa([
    seg('r1', 'ref#chr', 0, 1000, 0),
    seg('r2', 'ref#chr', 1000, 40, 0),
    seg('r4', 'ref#chr', 1100, 1000, 0),
    seg('a', 'alt#chr', 0, 5000, 1),
    link('r1', 'r2'),
    link('r1', 'a'),
    link('r1', 'r4'),
    link('r2', 'r4'),
  ])
  const folded = foldVariants(cut, 432, { cut: true })
  expect(
    folded.edges.filter(e => e.foldBridge).map(e => [e.from, e.to]),
  ).toEqual([['r2+', 'r4+']])
})

test('a short skip folds where the reference it skips is in the cut', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 1000, 0),
    seg('r2', 'ref#chr', 1000, 63, 0),
    seg('r3', 'ref#chr', 1063, 1000, 0),
    link('r1', 'r2'),
    link('r2', 'r3'),
    link('r1', 'r3'),
  ])
  const folded = foldVariants(graph, 432)
  expect(folded.nodes).toHaveLength(1)
  expect(folded.edges).toEqual([])
})

test('without `cut` a short skip folds even where it is the only link', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 1000, 0),
    seg('r3', 'ref#chr', 1063, 1000, 0),
    link('r1', 'r3'),
  ])
  expect(foldVariants(graph, 432).edges).toEqual([])
})

const LEAVES_THE_CUT = [
  seg('a', 'ref#chr', 0, 1000, 0),
  seg('b', 'ref#chr', 1000, 7000, 0),
  seg('x', 'alt#chr', 0, 93, 1),
  link('a', 'b'),
  link('a', 'x'),
]

test('a short allele that leaves a cut without rejoining stays, its size unknown', () => {
  const folded = foldVariants(rgfa(LEAVES_THE_CUT), 5000, { cut: true })
  expect(names(folded)).toEqual(['a', 'b', 'x'])
  expect(folded.edges.map(e => [e.from, e.to])).toContainEqual(['a+', 'x+'])
})

test('a short allele that rejoins inside a cut still folds', () => {
  const folded = foldVariants(
    rgfa([
      seg('a', 'ref#chr', 0, 1000, 0),
      seg('b', 'ref#chr', 1000, 1000, 0),
      seg('c', 'ref#chr', 2000, 1000, 0),
      seg('y', 'alt#chr', 0, 93, 1),
      link('a', 'b'),
      link('b', 'c'),
      link('a', 'y'),
      link('y', 'c'),
    ]),
    5000,
    { cut: true },
  )
  expect(names(folded)).toEqual(['a'])
})

test('without `cut` a short dead end folds, as a whole graph has all of it', () => {
  expect(names(foldVariants(rgfa(LEAVES_THE_CUT), 5000))).toEqual(['a'])
})

// chr15:23.29 Mb on the HPRC fold10000 tier, small (rereadSites.test.ts): a
// route reads a forward, back across r2 and through t and a backwards, and
// round through v, read either way, into a forward again
const TURN_CLOSED = [
  seg('r1', 'ref#chr', 0, 1000, 0),
  seg('r2', 'ref#chr', 1000, 5, 0),
  seg('r3', 'ref#chr', 1005, 1000, 0),
  link('r1', 'r2'),
  link('r2', 'r3'),
  seg('v', 'alt#chr', 0, 10, 1),
  seg('a', 'alt#chr', 10, 100, 1),
  seg('t', 'alt#chr', 110, 3, 1),
  link('r1', 'v'),
  link('v', 'a'),
  link('v', 'a', '-', '+'),
  link('a', 'r2', '+', '-'),
  link('a', 't'),
  link('t', 'r2'),
]

test("a cut's fold keeps whole a site a route can read twice, with the short inversion that closes its cycle, where the tiers' fold folds it", () => {
  const { graph, hidden } = foldedVariants(rgfa(TURN_CLOSED), 10_000, {
    cut: true,
    wholeBubbles: true,
  })
  expect(names(graph)).toEqual(['a', 'r1', 'r2', 'r3', 't', 'v'])
  expect(hidden).toEqual([])
  // both of v's links into a, read either way, and the turn into r2
  const name = new Map(graph.nodes.map(node => [node.id, node.name]))
  const joins = (x: string, y: string) =>
    graph.edges.filter(
      e =>
        [e.from, e.to]
          .map(id => name.get(id) ?? id)
          .sort()
          .join() === [x, y].join(),
    ).length
  expect(joins('a', 'v')).toBe(2)
  expect(joins('a', 'r2')).toBe(1)
  // gfa-to-tabix's fold, which builds the tiers, folds it as before
  expect(names(foldVariants(rgfa(TURN_CLOSED), 10_000))).not.toContain('a')
  // a turn back across r2 that nothing brings round again folds by its bp
  const open = TURN_CLOSED.filter(line => line !== link('v', 'a', '-', '+'))
  expect(
    names(foldVariants(rgfa(open), 10_000, { cut: true, wholeBubbles: true })),
  ).not.toContain('a')
})

// chr runs r1..r10, 1 kb each, with four sites under a 50 kb fold
const COLUMNS = [
  ...Array.from({ length: 10 }, (_, i) =>
    seg(`r${i + 1}`, 'ref#chr', i * 1000, 1000, 0),
  ),
  ...Array.from({ length: 9 }, (_, i) => link(`r${i + 1}`, `r${i + 2}`)),
  seg('ins300', 'a#chr', 0, 300, 1),
  link('r1', 'ins300'),
  link('ins300', 'r2'),
  seg('ins800', 'b#chr', 0, 800, 1),
  link('r2', 'ins800'),
  link('ins800', 'r3'),
  link('r3', 'r5'),
  seg('ins200', 'c#chr', 0, 200, 1),
  link('r4', 'ins200'),
  link('ins200', 'r5'),
  seg('ins100', 'd#chr', 0, 100, 1),
  link('r8', 'ins100'),
  link('ins100', 'r9'),
]

const joined = (graph: Graph, x: string, y: string) => {
  const name = new Map(graph.nodes.map(node => [node.id, node.name]))
  return graph.edges.some(e => name.get(e.from) === x && name.get(e.to) === y)
}

test("a pick keeps each column's largest site under the fold's size, a skip among them, and folds the rest", () => {
  const pick = { columnBp: 2500, rereadSpanBp: 0 }
  const { graph } = foldedVariants(rgfa(COLUMNS), 50_000, { cut: true, pick })
  // [0, 2500): ins800 over ins300; [2500, 5000): the 1 kb skip over ins200;
  // [7500, 10000): ins100 alone
  expect(names(graph).filter(n => n.startsWith('ins'))).toEqual([
    'ins100',
    'ins800',
  ])
  expect(joined(graph, 'r3', 'r5')).toBe(true)
  // without a pick every one folds
  const plain = foldedVariants(rgfa(COLUMNS), 50_000, { cut: true }).graph
  expect(names(plain).filter(n => n.startsWith('ins'))).toEqual([])
  expect(joined(plain, 'r3', 'r5')).toBe(false)
})

// r2 to r8 of COLUMNS read backwards, 7 kb, by a link in and a link out
const TURNED = [
  ...COLUMNS,
  link('r1', 'r8', '+', '-'),
  link('r2', 'r9', '-', '+'),
]

test("an inversion the fold keeps by its size takes no small site's column, and a smaller one is picked like any other", () => {
  const pick = { columnBp: 2500, rereadSpanBp: 0 }
  const fold = (belowBp: number) =>
    foldedVariants(rgfa(TURNED), belowBp, { cut: true, pick }).graph
  const turns = (graph: Graph) =>
    graph.edges.filter(e => (e.fromStrand ?? '+') !== (e.toStrand ?? '+'))
      .length
  const inserts = (graph: Graph) =>
    names(graph).filter(name => name.startsWith('ins'))
  // ins800 starts in the inversion's column, [0, 2500), and is kept as it is
  // with no inversion there
  const kept = fold(5000)
  expect(turns(kept)).toBe(2)
  expect(inserts(kept)).toEqual(['ins100', 'ins800'])
  // under the size, its column is all that keeps a link of it
  const small = fold(50_000)
  expect(turns(small)).toBeGreaterThan(0)
  expect(inserts(small)).toEqual(['ins100'])
})

test("a pick's columns count from coordinate 0, not from where the cut starts", () => {
  // a cut from 1000 to 6000: insA at 2000 lies in [0, 2500), insB at 3000 in
  // [2500, 5000), where columns from the cut's start would hold both in
  // [1000, 3500)
  const cut = [
    ...Array.from({ length: 5 }, (_, i) =>
      seg(`r${i + 2}`, 'ref#chr', (i + 1) * 1000, 1000, 0),
    ),
    ...Array.from({ length: 4 }, (_, i) => link(`r${i + 2}`, `r${i + 3}`)),
    seg('insA', 'a#chr', 0, 300, 1),
    link('r2', 'insA'),
    link('insA', 'r3'),
    seg('insB', 'b#chr', 0, 500, 1),
    link('r3', 'insB'),
    link('insB', 'r4'),
  ]
  const pick = { columnBp: 2500, rereadSpanBp: 0 }
  const { graph } = foldedVariants(rgfa(cut), 50_000, { cut: true, pick })
  expect(names(graph).filter(n => n.startsWith('ins'))).toEqual([
    'insA',
    'insB',
  ])
})

test('a pick keeps whole a reread site, and picks one like any other only where it smudges: more than SMUDGE_NODES segments whose landings span under its reread width', () => {
  // TURN_CLOSED with 5 bp alleles beside a, each on a sequence of its own
  const widened = (alleles: number) => [
    ...TURN_CLOSED,
    ...Array.from({ length: alleles }, (_, k) => [
      seg(`w${k}`, `alt${k + 2}#chr`, 0, 5, 1),
      link('v', `w${k}`),
      link(`w${k}`, 'a'),
    ]).flat(),
  ]
  const fold = (alleles: number, rereadSpanBp: number) =>
    names(
      foldedVariants(rgfa(widened(alleles)), 10_000, {
        cut: true,
        wholeBubbles: true,
        pick: { columnBp: 10_000, rereadSpanBp },
      }).graph,
    )
  // its landings span 5 bp: four segments and one allele beside a stay whole
  expect(fold(1, 6)).toContain('w0')
  // 44 segments in under the reread width are a smudge, picked
  expect(fold(SMUDGE_NODES, 6)).not.toContain('w0')
  expect(fold(SMUDGE_NODES, 6)).toContain('a')
  // spanning the width, they stay whole
  expect(fold(SMUDGE_NODES, 5)).toContain('w0')
})

test('a cut fold with a pick says how wide its columns were, and only a cut of an anchored tier picks', () => {
  const pick = columnPick(50_000)
  expect(pick).toEqual({ columnBp: 120_000, rereadSpanBp: 200_000 })
  // a cut whose text says it holds its bubbles whole, as an anchored tier's
  const whole = { ...rgfa(COLUMNS), wholeBubbles: true }
  const { graph } = foldedCut(whole, 1000, { pick })
  expect(graph.variantFold).toEqual({ belowBp: 1000, columnBp: 120_000 })
  expect(foldedCut(whole, 1000).graph.variantFold).toEqual({ belowBp: 1000 })
  // a contig-layout tier's cut says no such thing, and is folded as before
  const contig = foldedCut(rgfa(COLUMNS), 1000, { pick }).graph
  expect(contig.variantFold).toEqual({ belowBp: 1000 })
  expect(names(contig)).toEqual(names(foldedCut(rgfa(COLUMNS), 1000).graph))
})

// r1>x>y>r3 skips r2's 500 kb, and x and y are 300 bp each
const CHAIN = [
  seg('r1', 'ref#chr', 0, 100_000, 0),
  seg('r2', 'ref#chr', 100_000, 500_000, 0),
  seg('r3', 'ref#chr', 600_000, 100_000, 0),
  seg('x', 'a#c', 0, 300, 1),
  seg('y', 'b#c', 0, 300, 2),
  link('r1', 'r2'),
  link('r2', 'r3'),
  link('r1', 'x'),
  link('x', 'y'),
  link('y', 'r3'),
]

test('a deletion through two small alleles stays, whole', () => {
  const all = ['r1', 'r2', 'r3', 'x', 'y']
  expect(names(foldVariants(rgfa(CHAIN), 10_000))).toEqual(all)
  expect(names(foldVariants(rgfa(CHAIN), 500_000))).toEqual(all)
  expect(names(foldVariants(rgfa(CHAIN), 500_001))).toEqual(['r1'])
})

test('a cut a viewer folds keeps the deletion through two small alleles', () => {
  const { graph } = foldedCut(loadGraph(CHAIN.join('\n'), 'chain'), 10_000, {
    region: { start: 0, end: 700_000 },
  })
  expect(names(graph)).toEqual(['r1', 'r2', 'r3', 'x', 'y'])
})

// as CHAIN, with x and y 400 bp apart on one contig
const ONE_CONTIG = CHAIN.map(line =>
  line === seg('y', 'b#c', 0, 300, 2) ? seg('y', 'a#c', 700, 300, 1) : line,
)
const linked = (graph: Graph) => graph.edges.map(e => `${e.from}>${e.to}`)

test('a large change keeps a small skip along its own contig', () => {
  const whole = linked(rgfa(ONE_CONTIG))
  expect(linked(foldVariants(rgfa(ONE_CONTIG), 10_000))).toEqual(whole)
  const anchored = { ...rgfa(ONE_CONTIG), wholeBubbles: true }
  for (const graph of [rgfa(ONE_CONTIG), anchored]) {
    const pick = columnPick(10_000)
    expect(linked(foldedCut(graph, 10_000, { pick }).graph)).toEqual(whole)
  }
})

test('a big allele keeps the small skip its way back takes', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 100_000, 0),
    seg('r2', 'ref#chr', 100_000, 100_000, 0),
    seg('b', 'a#c', 0, 20_000, 1),
    seg('x', 'a#c', 20_400, 300, 1),
    link('r1', 'r2'),
    link('r1', 'b'),
    link('b', 'x'),
    link('x', 'r2'),
  ])
  expect(linked(foldVariants(graph, 10_000))).toEqual(linked(graph))
})

// b and d, 400 bp apart on one contig, stand on either side of r2, whose 500 kb
// only the link between them skips
test('a small skip stays where its ends are far apart without it', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 100_000, 0),
    seg('r2', 'ref#chr', 100_000, 500_000, 0),
    seg('r3', 'ref#chr', 600_000, 100_000, 0),
    seg('b', 'a#c', 0, 20_000, 1),
    seg('d', 'a#c', 20_400, 20_000, 1),
    link('r1', 'r2'),
    link('r2', 'r3'),
    link('r1', 'b'),
    link('b', 'r2'),
    link('r2', 'd'),
    link('d', 'r3'),
    link('b', 'd'),
  ])
  expect(linked(foldVariants(graph, 10_000))).toEqual(linked(graph))
  expect(linked(foldVariants(graph, 1000))).toEqual(linked(graph))
})

// x is the shorter way from b's end to the reference, but only by going into it
// and out again by its start, which no haplotype does: y's end is the way
test('a way back leaves a segment by its other side', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 100_000, 0),
    seg('r2', 'ref#chr', 100_000, 100_000, 0),
    seg('r3', 'ref#chr', 200_000, 100_000, 0),
    seg('b', 'a#c', 0, 20_000, 1),
    seg('x', 'b#c', 0, 300, 1),
    seg('y', 'c#c', 0, 900, 1),
    link('r1', 'r2'),
    link('r2', 'r3'),
    link('r1', 'b'),
    link('b', 'x'),
    link('x', 'r2', '-'),
    link('x', 'y'),
    link('y', 'r3'),
  ])
  expect(names(foldVariants(graph, 10_000))).toEqual(names(graph))
})

// each step through a segment of no length costs nothing, and the way back from
// it ran round its own link forever
test('a segment of no length that links to itself folds', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 1000, 0),
    seg('r2', 'ref#chr', 1000, 1000, 0),
    seg('b', 'a#c', 0, 200, 1),
    seg('x', 'b#c', 0, 0, 1),
    seg('y', 'b#c', 0, 30, 1),
    link('r1', 'r2'),
    link('r1', 'b'),
    link('b', 'x'),
    link('x', 'x'),
    link('x', 'y'),
    link('y', 'r2'),
  ])
  expect(names(foldVariants(graph, 100))).toEqual(names(graph))
})

// from b on, x and z are the shorter side of each small variant, and h runs on
// by itself to the reference, so it is the way back and merges
test('of two ways back, the one that changes sequence less is kept', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 100_000, 0),
    seg('r2', 'ref#chr', 100_000, 100_000, 0),
    seg('b', 'a#c', 0, 20_000, 1),
    seg('h1', 'h#c', 0, 20, 1),
    seg('h2', 'h#c', 20, 500, 1),
    seg('h3', 'h#c', 520, 20, 1),
    seg('x', 'x#c', 0, 1, 1),
    seg('z', 'z#c', 0, 1, 1),
    link('r1', 'r2'),
    link('r1', 'b'),
    link('b', 'h1'),
    link('h1', 'h2'),
    link('h2', 'h3'),
    link('h3', 'r2'),
    link('b', 'x'),
    link('x', 'h2'),
    link('h2', 'z'),
    link('z', 'r2'),
  ])
  expect(names(foldVariants(graph, 10_000))).toEqual(['b', 'h1', 'r1', 'r2'])
})

test('a small deletion inside a big allele folds', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 100_000, 0),
    seg('r2', 'ref#chr', 100_000, 100_000, 0),
    seg('b1', 'a#c', 0, 20_000, 1),
    seg('b2', 'a#c', 20_000, 400, 1),
    seg('b3', 'a#c', 20_400, 20_000, 1),
    link('r1', 'r2'),
    link('r1', 'b1'),
    link('b1', 'b2'),
    link('b2', 'b3'),
    link('b1', 'b3'),
    link('b3', 'r2'),
  ])
  expect(names(foldVariants(graph, 10_000))).toEqual(['b1', 'r1', 'r2'])
  expect(linked(foldVariants(graph, 10_000))).toHaveLength(3)
})

test('an insertion of twenty small alleles stays, whole', () => {
  const alleles = Array.from({ length: 20 }, (_, i) => `a${i}`)
  const run = ['r1', ...alleles, 'r2']
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 100_000, 0),
    seg('r2', 'ref#chr', 100_000, 100_000, 0),
    ...alleles.map(a => seg(a, `${a}#c`, 0, 900, 1)),
    link('r1', 'r2'),
    ...run.slice(1).map((b, i) => link(run[i]!, b)),
  ])
  expect(names(foldVariants(graph, 18_000))).toEqual([...run].sort())
  expect(names(foldVariants(graph, 18_001))).toEqual(['r1'])
})

// as at dog chr13:37.5-41.0 Mb, a jump one haplotype makes: b, small itself, is
// the largest site where it meets the reference, and the 500 kb deletion runs on
// from it through y
test('a pick that keeps a small allele keeps the deletion that runs through it', () => {
  const graph = {
    ...rgfa([
      seg('r1', 'ref#chr', 0, 100_000, 0),
      seg('r2', 'ref#chr', 100_000, 100, 0),
      seg('r3', 'ref#chr', 100_100, 500_000, 0),
      seg('r4', 'ref#chr', 600_100, 100_000, 0),
      seg('b', 'a#c', 0, 9000, 1),
      seg('y', 'b#c', 0, 600, 1),
      link('r1', 'r2'),
      link('r2', 'r3'),
      link('r3', 'r4'),
      link('r1', 'b'),
      link('b', 'r3'),
      link('b', 'y'),
      link('y', 'r4'),
    ]),
    wholeBubbles: true,
  }
  for (const pick of [undefined, columnPick(15_000)]) {
    const cut = foldedCut(graph, 15_000, { pick }).graph
    expect(names(cut)).toEqual(expect.arrayContaining(['b', 'y']))
  }
})

test('of two routes between the same two places, the fold keeps one', () => {
  // z stands in for y, so the 500 kb are skipped two ways, and x's own way back
  // is the shorter, by z
  const graph = rgfa([
    ...CHAIN,
    seg('z', 'c#c', 0, 200, 1),
    link('x', 'z'),
    link('z', 'r3'),
  ])
  expect(names(foldVariants(graph, 10_000))).toEqual([
    'r1',
    'r2',
    'r3',
    'x',
    'z',
  ])
})

test('a route that turns back through a segment is not sized by it twice', () => {
  const graph = rgfa([
    seg('r1', 'ref#chr', 0, 1000, 0),
    seg('r2', 'ref#chr', 1000, 1000, 0),
    seg('x', 'a#c', 0, 60, 1),
    seg('y', 'b#c', 0, 10, 1),
    link('r1', 'r2'),
    link('r1', 'x'),
    link('x', 'y'),
    link('y', 'y', '+', '-'),
  ])
  expect(names(foldVariants(graph, 100))).toEqual(['r1'])
})
