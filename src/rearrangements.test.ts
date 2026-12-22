import { deletionEdges } from './deletionEdges'
import { foldedCut } from './foldedCut'
import { SWAP_LABEL, swapLabelCandidates } from './graphLabels'
import { edgeHoverText } from './hoverText'
import { loadGraph } from './pipeline'
import { statedByLinks, withWalkedSwaps } from './rearrangements'

import type { Graph } from './types'

const ref = (id: string, start: number, length: number) =>
  `S\t${id}\t*\tLN:i:${length}\tSN:Z:chr1\tSO:i:${start}\tSR:i:0`
const own = (id: string, length: number) =>
  `S\t${id}\t*\tLN:i:${length}\tSN:Z:HG1#1#c\tSO:i:0\tSR:i:1`
const link = (l: string) => {
  const [from, to] = l.split(' ')
  return `L\t${from!.slice(0, -1)}\t${from!.at(-1)}\t${to!.slice(0, -1)}\t${to!.at(-1)}\t0M`
}
const rgfa = (segments: string[], links: string[]) =>
  loadGraph([...segments, ...links.map(link)].join('\n'), 'toy')
const named = (g: Graph) =>
  g.edges
    .map(e => {
      const name = (id: string) => g.nodes.find(n => n.id === id)!.name
      return `${name(e.from)}${e.fromStrand} ${name(e.to)}${e.toStrand}`
    })
    .toSorted()

// a b c, b of 100 kb read backwards by a walk that crosses x on the way in and
// y on the way out
const INVERTED = [
  ref('a', 0, 50_000),
  ref('b', 50_000, 100_000),
  ref('c', 150_000, 50_000),
]
const REFERENCE = ['a+ b+', 'b+ c+']

describe('an inversion with a piece at its breakpoint', () => {
  const graph = rgfa(
    [...INVERTED, own('x', 4800), own('y', 24)],
    [...REFERENCE, 'a+ x+', 'x+ b-', 'b- y+', 'y+ c+'],
  )

  test('is stated by one link in and one out', () => {
    const stated = statedByLinks(graph, 10_000)
    expect(named(stated)).toEqual(['a+ b+', 'a+ b-', 'b+ c+', 'b- c+'])
    expect(stated.nodes.map(n => n.name)).toEqual(['a', 'b', 'c'])
  })

  test('is left as it is where a piece is at or over the size the view folds under', () => {
    expect(statedByLinks(graph, 4800)).toBe(graph)
  })

  test('keeps a piece over a quarter of the stretch', () => {
    const long = rgfa(
      [...INVERTED, own('x', 25_001), own('y', 24)],
      [...REFERENCE, 'a+ x+', 'x+ b-', 'b- y+', 'y+ c+'],
    )
    expect(statedByLinks(long, 250_000).nodes.map(n => n.name)).toContain('x')
  })

  test('is left as it is where only one end turns', () => {
    const oneEnd = rgfa(
      [...INVERTED, own('x', 4800)],
      [...REFERENCE, 'a+ x+', 'x+ b-'],
    )
    expect(statedByLinks(oneEnd, 10_000)).toBe(oneEnd)
  })

  test('counts a direct link as the other end', () => {
    const oneDirect = rgfa(
      [...INVERTED, own('x', 4800)],
      [...REFERENCE, 'a+ x+', 'x+ b-', 'b- c+'],
    )
    expect(named(statedByLinks(oneDirect, 10_000))).toEqual([
      'a+ b+',
      'a+ b-',
      'b+ c+',
      'b- c+',
    ])
  })

  test('meets the reference through a piece another allele shares, which stays', () => {
    // s is a substitution for r, and x follows it
    const shared = rgfa(
      [
        ref('a', 0, 49_999),
        ref('r', 49_999, 1),
        ref('b', 50_000, 100_000),
        ref('c', 150_000, 50_000),
        own('s', 1),
        own('x', 4800),
      ],
      ['a+ r+', 'r+ b+', 'b+ c+', 'a+ s+', 's+ b+', 's+ x+', 'x+ b-', 'b- c+'],
    )
    expect(named(statedByLinks(shared, 10_000))).toEqual([
      'a+ b-',
      'a+ r+',
      'a+ s+',
      'b+ c+',
      'b- c+',
      'r+ b+',
      's+ b+',
    ])
  })

  test('leaves no piece that only led to the ones taken out', () => {
    const spur = rgfa(
      [...INVERTED, own('s', 1), own('x', 4800), own('z', 4000)],
      [...REFERENCE, 'a+ s+', 's+ x+', 's+ z+', 'x+ b-', 'z+ b-', 'b- c+'],
    )
    const stated = statedByLinks(spur, 10_000)
    expect(stated.nodes.map(n => n.name)).toEqual(['a', 'b', 'c'])
    expect(named(stated)).toEqual(['a+ b+', 'a+ b-', 'b+ c+', 'b- c+'])
  })

  test('leaves an insertion and a deletion alone', () => {
    const plain = rgfa(
      [...INVERTED, own('x', 4800), own('y', 24)],
      [...REFERENCE, 'a+ x+', 'x+ b+', 'a+ y+', 'y+ c+'],
    )
    expect(statedByLinks(plain, 10_000)).toBe(plain)
  })
})

// a A B z, whose blocks A of 30 kb and B of 50 kb a walk reads B then A
const BLOCKS = [
  ref('a', 0, 20_000),
  ref('A', 20_000, 30_000),
  ref('B', 50_000, 50_000),
  ref('z', 100_000, 20_000),
]
const ORDER = ['a+ A+', 'A+ B+', 'B+ z+']
const blocks = { refName: 'chr1', start: 20_000, middle: 50_000, end: 100_000 }
const swappedLinks = (g: Graph) =>
  g.edges.flatMap(e => (e.swapped ? [e.swapped] : []))

describe('two blocks in swapped order', () => {
  test('are marked on the link over each, pieces at their ends taken out', () => {
    const graph = rgfa(
      [...BLOCKS, own('x', 9), own('y', 17)],
      [...ORDER, 'a+ x+', 'x+ B+', 'B+ A+', 'A+ y+', 'y+ z+'],
    )
    const stated = statedByLinks(graph, 10_000)
    expect(swappedLinks(stated)).toEqual([blocks, blocks])
    expect(stated.nodes.map(n => n.name)).toEqual(['a', 'A', 'B', 'z'])
  })

  test('are not two deletions, nor a block read twice', () => {
    for (const links of [
      ['a+ B+', 'A+ z+'],
      ['B+ A+'],
      ['B+ A+', 'a+ B+'],
      ['B+ A+', 'A+ z+'],
    ]) {
      const graph = rgfa(BLOCKS, [...ORDER, ...links])
      expect(statedByLinks(graph, 10_000)).toBe(graph)
    }
  })

  test('keep their mark through the fold of a cut', () => {
    const graph = {
      ...rgfa(BLOCKS, [...ORDER, 'a+ B+', 'B+ A+', 'A+ z+']),
      wholeBubbles: true,
    }
    const { graph: cut } = foldedCut(graph, 10_000, {
      pick: { columnBp: 24_000, rereadSpanBp: 40_000 },
    })
    expect(swappedLinks(cut)).toEqual([blocks, blocks])
  })

  test('take one label between them, with the fewer of their haplotypes', () => {
    const graph = statedByLinks(
      rgfa(BLOCKS, [...ORDER, 'a+ B+', 'B+ A+', 'A+ z+']),
      10_000,
    )
    const over = graph.edges.flatMap((e, k) => (e.swapped ? [k] : []))
    const label = (carried?: (edge: number) => number) =>
      swapLabelCandidates({
        midpoints: new Map([
          [over[0]!, { x: 100, y: 60 }],
          [over[1]!, { x: 200, y: 50 }],
        ]),
        edges: graph.edges,
        carried,
        axis: { scaleX: 1, scaleY: 1 },
        translateX: 0,
        translateY: 0,
        width: 400,
        height: 200,
      }).flatMap(c => c.along.map(a => a.label))
    expect(label()).toMatchObject([{ text: SWAP_LABEL, x: 150, y: 41 }])
    expect(label(edge => (edge === over[0] ? 10 : 12))).toMatchObject([
      { text: 'swapped, 10 hap.' },
    ])
  })

  test('are said by a hover to be swapped, not skipped', () => {
    const graph = statedByLinks(
      rgfa(BLOCKS, [...ORDER, 'a+ B+', 'B+ A+', 'A+ z+']),
      10_000,
    )
    const hovers = deletionEdges(graph)
      .filter(d => graph.edges[d.edgeIndex]!.swapped)
      .map(d => edgeHoverText(graph.edges[d.edgeIndex]!, d))
    expect(hovers).toEqual([
      {
        swap: {
          bp: '30,000 bp',
          other: '50,000 bp',
          first: true,
          where: 'chr1:20,001-50,000',
        },
      },
      {
        swap: {
          bp: '50,000 bp',
          other: '30,000 bp',
          first: false,
          where: 'chr1:50,001-100,000',
        },
      },
    ])
  })
})

describe('with walks', () => {
  const load = (walks: string[]) =>
    loadGraph(
      [
        ...BLOCKS,
        ...[...ORDER, 'a+ B+', 'B+ A+', 'A+ z+'].map(link),
        'W\tGRCh38\t0\tchr1\t0\t120000\t>a>A>B>z',
        ...walks.map((w, i) => `W\tHG${i + 1}\t1\tc\t0\t*\t${w}`),
      ].join('\n'),
      'toy',
      { referencePath: 'GRCh38#0#chr1' },
    )

  test('one walk that takes all three links has the blocks swapped', () => {
    const graph = load(['>a>B>A>z'])
    expect(swappedLinks(withWalkedSwaps(graph))).toMatchObject([
      { start: 20_000, middle: 50_000, end: 100_000 },
      { start: 20_000, middle: 50_000, end: 100_000 },
    ])
  })

  test('three walks that take one each have not', () => {
    const graph = load(['>a>B>z', '>a>A>z', '>a>A>B>A>B>z'])
    expect(withWalkedSwaps(graph)).toBe(graph)
  })
})
