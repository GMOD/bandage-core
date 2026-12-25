import { deletionEdges } from './deletionEdges'
import { foldedCut } from './foldedCut'
import { SWAP_LABEL, swapLabelCandidates } from './graphLabels'
import { edgeHoverText } from './hoverText'
import { loadGraph } from './pipeline'
import {
  statedByLinks as statedWithRereads,
  withWalkedSwaps,
} from './rearrangements'
import { turnedStretches } from './turnedStretches'

import type { Graph } from './types'

const statedByLinks = (graph: Graph, belowBp: number) =>
  statedWithRereads(graph, belowBp).graph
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
    const read = statedByLinks(graph, 10_000)
    expect(named(read)).toEqual(['a+ b+', 'a+ b-', 'b+ c+', 'b- c+'])
    expect(read.nodes.map(n => n.name)).toEqual(['a', 'b', 'c'])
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

  test('may leave out reference beside the stretch it turns', () => {
    // as Taz-0 does 22 kb before arabidopsis Chr1:19.58-19.64 Mb
    const lacking = rgfa(
      [
        ref('a', 0, 50_000),
        ref('p', 50_000, 22_000),
        ref('b', 72_000, 64_000),
        ref('c', 136_000, 50_000),
        own('x', 4800),
      ],
      ['a+ p+', 'p+ b+', 'b+ c+', 'a+ x+', 'x+ b-', 'b- c+'],
    )
    expect(named(statedByLinks(lacking, 10_000))).toContain('a+ b-')
  })

  test('may be moved ahead of the block before it', () => {
    // a c- b, as Boxer Tasha reads dog chr11:8.65-10.86 Mb
    const moved = rgfa(
      [
        ref('a', 0, 50_000),
        ref('b', 50_000, 100_000),
        ref('c', 150_000, 95_000),
        ref('d', 245_000, 50_000),
        own('x', 28),
      ],
      ['a+ b+', 'b+ c+', 'c+ d+', 'a+ c-', 'c- x+', 'x+ b+'],
    )
    const read = statedByLinks(moved, 10_000)
    expect(named(read)).toEqual(['a+ b+', 'a+ c-', 'b+ c+', 'c+ d+', 'c- b+'])
    // c is what is read backwards, and b, which both links span, is not
    expect(turnedStretches(read)).toMatchObject([
      { start: 150_000, end: 245_000, skips: [] },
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
    const read = statedByLinks(spur, 10_000)
    expect(read.nodes.map(n => n.name)).toEqual(['a', 'b', 'c'])
    expect(named(read)).toEqual(['a+ b+', 'a+ b-', 'b+ c+', 'b- c+'])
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
    const read = statedByLinks(graph, 10_000)
    expect(swappedLinks(read)).toEqual([blocks, blocks])
    expect(read.nodes.map(n => n.name)).toEqual(['a', 'A', 'B', 'z'])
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

  test('take one label between them, with how many haplotypes where walks tell', () => {
    const graph = statedByLinks(
      rgfa(BLOCKS, [...ORDER, 'a+ B+', 'B+ A+', 'A+ z+']),
      10_000,
    )
    const over = graph.edges.flatMap((e, k) => (e.swapped ? [k] : []))
    const label = (edges: Graph['edges']) =>
      swapLabelCandidates({
        midpoints: new Map([
          [over[0]!, { x: 100, y: 60 }],
          [over[1]!, { x: 200, y: 50 }],
        ]),
        edges,
        axis: { scaleX: 1, scaleY: 1 },
        translateX: 0,
        translateY: 0,
        width: 400,
        height: 200,
      }).flatMap(c => c.along.map(a => a.label))
    // between the arches, else on one of them
    expect(label(graph.edges)).toMatchObject([
      { text: SWAP_LABEL, x: 150, y: 41 },
      { text: SWAP_LABEL, x: 100, y: 60 },
      { text: SWAP_LABEL, x: 200, y: 50 },
    ])
    // an arch some take to lack its block is a deletion's too
    expect(
      label(
        graph.edges.map((e, k) =>
          e.swapped && k === over[0]
            ? { ...e, swapped: { ...e.swapped, shared: true } }
            : e,
        ),
      ).map(l => l.x),
    ).toEqual([150, 200])
    expect(
      label(
        graph.edges.map(e =>
          e.swapped ? { ...e, swapped: { ...e.swapped, swapping: 10 } } : e,
        ),
      ).map(l => l.text),
    ).toEqual([
      ...Array.from({ length: 3 }, () => 'swapped, 10 hap.'),
      ...Array.from({ length: 3 }, () => SWAP_LABEL),
    ])
  })

  test('are marked at a second pair of breakpoints, and through a piece on the link back', () => {
    const graph = rgfa(
      [
        ...BLOCKS,
        own('x', 9),
        own('y', 17),
        own('x2', 5),
        own('y2', 6),
        own('b', 4),
      ],
      [
        ...ORDER,
        'a+ x+',
        'x+ B+',
        'A+ y+',
        'y+ z+',
        'a+ x2+',
        'x2+ B+',
        'A+ y2+',
        'y2+ z+',
        'B+ b+',
        'b+ A+',
      ],
    )
    const read = statedByLinks(graph, 10_000)
    expect(read.nodes.map(n => n.name)).toEqual(['a', 'A', 'B', 'z'])
    expect(swappedLinks(read)).toEqual([blocks, blocks])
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

describe('a piece other alleles share', () => {
  const S = [own('s', 10), own('x', 100)]

  test('keeps the large allele that reaches the join through it', () => {
    const graph = rgfa(
      [...INVERTED, ...S, own('Z', 500_000)],
      [...REFERENCE, 'a+ s+', 'a+ Z+', 'Z+ s+', 's+ x+', 'x+ b-', 'b- c+'],
    )
    expect(statedByLinks(graph, 250_000)).toBe(graph)
  })

  test('is left where it comes from two places of the reference, in either order', () => {
    const segments = [
      ref('d', 0, 50_000),
      ref('m', 50_000, 500_000),
      ref('b', 550_000, 100_000),
      ref('c', 650_000, 50_000),
      ...S,
    ]
    for (const both of [
      ['m+ s+', 'd+ s+'],
      ['d+ s+', 'm+ s+'],
    ]) {
      const graph = rgfa(segments, [
        'd+ m+',
        'm+ b+',
        'b+ c+',
        ...both,
        's+ x+',
        'x+ b-',
        'b- c+',
      ])
      expect(statedByLinks(graph, 250_000)).toBe(graph)
    }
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

  const links = (g: Graph) =>
    g.edges.flatMap(e =>
      e.swapped
        ? [
            `${e.from} ${e.to} ${e.swapped.haplotypes}${e.swapped.shared ? ' shared' : ''}`,
          ]
        : [],
    )

  test('one that reads the second block and then the first has them swapped', () => {
    const marked = withWalkedSwaps(load(['>a>B>A>z']))
    expect(swappedLinks(marked)).toMatchObject([
      { start: 20_000, middle: 50_000, end: 100_000 },
      { start: 20_000, middle: 50_000, end: 100_000 },
    ])
    expect(links(marked)).toEqual(['a+ B+ 1', 'A+ z+ 1'])
  })

  test('one stated from its other end does too', () => {
    expect(links(withWalkedSwaps(load(['<z<A<B<a'])))).toEqual([
      'a+ B+ 1',
      'A+ z+ 1',
    ])
  })

  test('one haplotype’s swap leaves the others’ deletions theirs', () => {
    const graph = load([
      '>a>B>A>z',
      ...Array.from({ length: 8 }, () => '>a>B>z'),
    ])
    const marked = withWalkedSwaps(graph)
    expect(links(marked)).toEqual(['a+ B+ 1 shared', 'A+ z+ 1'])
    const { threadEvents, graph: folded } = foldedCut(graph, 1000)
    expect(links(folded)).toEqual(['a+ B+ 1 shared', 'A+ z+ 1'])
    expect(threadEvents!.map(e => e.label)).toEqual([
      'deletion 30 kb, 8 haplotypes; swapped with the 50 kb after it, 1 haplotype',
      // the fold's own event for the link back
      'out-of-order 80 kb, 1 haplotype',
      '50 kb swapped with the 30 kb before it, 1 haplotype',
    ])
    const shared = deletionEdges(folded)
      .filter(d => folded.edges[d.edgeIndex]!.swapped?.shared)
      .map(d => edgeHoverText(folded.edges[d.edgeIndex]!, d))
    expect(shared).toEqual([
      { deletion: { bp: '30,000 bp', where: 'chr1:20,001-50,000' } },
    ])
  })

  test('two contigs of one haplotype that both read them so count once in a fold too', () => {
    const graph = loadGraph(
      [
        ref('a', 0, 20_000),
        ref('A', 20_000, 30_000),
        ref('B', 50_000, 50_000),
        ref('z', 100_000, 20_000),
        ...['a B', 'B A', 'A z', 'a A', 'A B', 'B z'].map(
          l => `L\t${l.replace(' ', '\t+\t')}\t+\t0M`,
        ),
        'W\tGRCh38\t0\tchr1\t0\t120000\t>a>A>B>z',
        'W\tHG1\t1\tc1\t0\t*\t>a>B>A>z',
        'W\tHG1\t1\tc2\t0\t*\t<z<A<B<a',
        'W\tHG2\t1\tc1\t0\t*\t>a>B>z',
      ].join('\n'),
      'toy',
      { referencePath: 'GRCh38#0#chr1' },
    )
    const both = ['a+ B+ 1 shared', 'A+ z+ 1']
    expect(links(withWalkedSwaps(graph))).toEqual(both)
    expect(links(foldedCut(graph, 1000).graph)).toEqual(both)
  })

  test('at two breakpoints a few bases apart, each link counts the walks on it', () => {
    // p is the last 50 bp before A: five leave after it, one before it, where
    // three more leave and lack A
    const graph = loadGraph(
      [
        ref('a', 0, 19_950),
        ref('p', 19_950, 50),
        ...BLOCKS.slice(1),
        ...['a+ p+', 'p+ A+', 'A+ B+', 'B+ z+', 'p+ B+', 'a+ B+', 'B+ A+'].map(
          link,
        ),
        link('A+ z+'),
        'W\tGRCh38\t0\tchr1\t0\t120000\t>a>p>A>B>z',
        ...[
          ...Array.from({ length: 5 }, () => '>a>p>B>A>z'),
          '>a>B>A>z',
          ...Array.from({ length: 3 }, () => '>a>B>z'),
        ].map((w, i) => `W\tHG${i + 1}\t1\tc\t0\t*\t${w}`),
      ].join('\n'),
      'toy',
      { referencePath: 'GRCh38#0#chr1' },
    )
    expect(links(withWalkedSwaps(graph)).toSorted()).toEqual([
      'A+ z+ 6',
      'a+ B+ 1 shared',
      'p+ B+ 5',
    ])
  })

  test('a swap counts each haplotype that reads it once, at whichever breakpoints', () => {
    // three swap A and B, and two more swap them 50 bp out at both ends
    const graph = loadGraph(
      [
        ref('a', 0, 19_950),
        ref('p', 19_950, 50),
        ...BLOCKS.slice(1, 3),
        ref('q', 100_000, 50),
        ref('z', 100_050, 19_950),
        ...[
          'a+ p+',
          'p+ A+',
          'A+ B+',
          'B+ q+',
          'q+ z+',
          'p+ B+',
          'B+ A+',
          'A+ q+',
          'a+ B+',
          'q+ p+',
          'A+ z+',
        ].map(link),
        'W\tGRCh38\t0\tchr1\t0\t120000\t>a>p>A>B>q>z',
        ...[
          ...Array.from({ length: 3 }, () => '>a>p>B>A>q>z'),
          ...Array.from({ length: 2 }, () => '>a>B>q>p>A>z'),
        ].map((w, i) => `W\tHG${i + 1}\t1\tc\t0\t*\t${w}`),
      ].join('\n'),
      'toy',
      { referencePath: 'GRCh38#0#chr1' },
    )
    const swapped = withWalkedSwaps(graph).edges.flatMap(e => e.swapped ?? [])
    expect(swapped.map(s => s.haplotypes)).toEqual([3, 3, 2, 2])
    expect(swapped.map(s => s.swapping)).toEqual([5, 5, 5, 5])
    expect(new Set(swapped.map(s => s.start)).size).toBe(1)
  })

  test('two swaps that share a link leave a third haplotype’s deletion its own', () => {
    // A past B alone, and A past B and C, where another lacks B and C
    const graph = loadGraph(
      [
        ...BLOCKS.slice(0, 3),
        ref('C', 100_000, 40_000),
        ref('z', 140_000, 20_000),
        ...[
          'a+ A+',
          'A+ B+',
          'B+ C+',
          'C+ z+',
          'a+ B+',
          'B+ A+',
          'A+ C+',
          'C+ A+',
          'A+ z+',
        ].map(link),
        'W\tGRCh38\t0\tchr1\t0\t160000\t>a>A>B>C>z',
        ...['>a>B>A>C>z', '>a>B>C>A>z', '>a>A>z'].map(
          (w, i) => `W\tHG${i + 1}\t1\tc\t0\t*\t${w}`,
        ),
      ].join('\n'),
      'toy',
      { referencePath: 'GRCh38#0#chr1' },
    )
    expect(links(withWalkedSwaps(graph)).toSorted()).toEqual([
      'A+ C+ 1',
      'A+ z+ 1 shared',
      'a+ B+ 2',
    ])
    // one of the two on a+ B+ swaps A with B alone
    expect(
      withWalkedSwaps(graph).edges.find(
        e => e.from === 'a+' && e.to === 'B+' && e.swapped,
      )?.swapped,
    ).toMatchObject({ haplotypes: 2, swapping: 1 })
  })

  test('one that takes the three links in another order has not', () => {
    const graph = load(['>a>A>B>A>z', '>a>B>z'])
    expect(withWalkedSwaps(graph)).toBe(graph)
  })

  test('three walks that take one each have not', () => {
    const graph = load(['>a>B>z', '>a>A>z', '>a>A>B>A>B>z'])
    expect(withWalkedSwaps(graph)).toBe(graph)
  })
})

test('a site a route rereads keeps its links through the fold though the piece that told it is taken out', () => {
  // rice chr4:14,162,195-14,275,533 of the hosted zoomed-out file, whose stretch
  // C-H 22 of 47 haplotypes read backwards by C+ H- and C- r+ J+, and a larger
  // insertion beside it, which its column's pick goes to
  const at = [
    14_162_195, 14_175_472, 14_185_201, 14_187_082, 14_196_591, 14_201_887,
    14_210_318, 14_244_210, 14_264_078, 14_266_708, 14_269_831, 14_273_522,
    14_275_533, 14_400_000, 14_500_000,
  ]
  const names = 'ABCDEFGHIJKMYZ'
  const graph = rgfa(
    [
      ...at.slice(1).map((end, k) => ref(names[k]!, at[k]!, end - at[k]!)),
      own('p', 19_440),
      own('q', 22_632),
      own('r', 916),
      own('s', 20_227),
      own('t', 12_827),
      own('u', 11),
      own('x', 300_000),
    ],
    [
      ...Array.from(names.slice(1), (name, k) => `${names[k]}+ ${name}+`),
      'B+ p+',
      'p+ F-',
      'F+ s+',
      's+ K+',
      'F- t+',
      't+ E-',
      'E- u+',
      'u+ M+',
      'G+ q-',
      'q- H+',
      'C+ H-',
      'C- r+',
      'r+ J+',
      'Y+ x+',
      'x+ Z+',
    ],
  )
  const { graph: cut } = foldedCut({ ...graph, wholeBubbles: true }, 341_881, {
    pick: { columnBp: 820_514, rereadSpanBp: 1_367_524 },
  })
  expect(turnedStretches(cut)).toMatchObject([
    { start: 14_185_201, end: 14_264_078 },
  ])
})
