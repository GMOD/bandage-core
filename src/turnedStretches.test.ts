import { deletionEdges } from './deletionEdges'
import { foldedCut } from './foldedCut'
import { inversionLabelCandidates } from './graphLabels'
import { edgeHoverText } from './hoverText'
import { layoutEngine } from './layoutEngines'
import { forceLayout, loadGraph } from './pipeline'
import {
  turnedBetween,
  turnedStretch,
  turnedStretches,
} from './turnedStretches'
import { baseEdgeCurves } from './util/edgeCurves'
import { axisScaleOf } from './viewport'

import type { Graph } from './types'

const LENGTHS: Record<string, number> = {
  a: 10_000,
  b: 4000,
  c: 8000,
  d: 4000,
  e: 10_000,
  x: 300,
}
// a b c d e as the reference reads them, and each haplotype's steps, its contigs
// apart by |
const cut = (
  haplotypes: string[],
  keepWalks = true,
  lengths = LENGTHS,
  reference = 'a+ b+ c+ d+ e+',
) => {
  const records = [reference, ...haplotypes].flatMap((haplotype, i) =>
    haplotype.split(' | ').map((steps, k) => ({
      steps: steps.split(' '),
      name: i === 0 ? 'ref\t0\tchr1' : `HG${i}\t1\tc${k === 0 ? '' : k + 1}`,
    })),
  )
  const walks = records.map(r => r.steps)
  const flip = (step: string) =>
    `${step.slice(0, -1)}${step.endsWith('+') ? '-' : '+'}`
  const links = new Set(
    walks.flatMap(steps =>
      steps.slice(1).map((to, i) => {
        const from = steps[i]!
        const [one, other] = [`${from} ${to}`, `${flip(to)} ${flip(from)}`]
        return one < other ? one : other
      }),
    ),
  )
  let at = 0
  const used = new Set(walks.flat().map(step => step.slice(0, -1)))
  return loadGraph(
    [
      ...Object.entries(lengths).flatMap(([name, length]) => {
        const start = at
        at += name === 'x' ? 0 : length
        return used.has(name)
          ? [
              `S\t${name}\t*\tLN:i:${length}\tSN:Z:${name === 'x' ? 'HG1#1#c' : 'chr1'}\tSO:i:${name === 'x' ? 0 : start}\tSR:i:${name === 'x' ? 1 : 0}`,
            ]
          : []
      }),
      ...[...links].map(link => {
        const [from, to] = link.split(' ')
        return `L\t${from!.slice(0, -1)}\t${from!.at(-1)}\t${to!.slice(0, -1)}\t${to!.at(-1)}\t0M`
      }),
      ...(keepWalks
        ? records.map(
            ({ steps, name }) =>
              `W\t${name}\t0\t*\t${steps.map(s => `${s.endsWith('+') ? '>' : '<'}${s.slice(0, -1)}`).join('')}`,
          )
        : []),
    ].join('\n'),
    'toy',
    keepWalks ? { referencePath: 'ref#0#chr1' } : {},
  )
}
const spans = (graph: Graph) =>
  turnedStretches(graph).map(({ start, end }) => [start, end])
const rails = async (graph: Graph) => {
  const {
    result: { nodePositions },
  } = await forceLayout(graph, { layout: { engine: 'stress' } }, layoutEngine)
  return baseEdgeCurves(
    nodePositions,
    graph,
    axisScaleOf(1, false),
    new Map(deletionEdges(graph).map(d => [d.edgeIndex, d.bypassed])),
    0,
    undefined,
    true,
    undefined,
    undefined,
    true,
  )
}

test('the stretch is what every walk that takes both links reads backwards', () => {
  const at = (lo: number, hi: number) => ({ lo, hi })
  // a b- c: in at b's end, out at its start
  expect(turnedBetween(at(10, 90), at(10, 90))).toEqual({ start: 10, end: 90 })
  // breakpoints a few bases apart
  expect(turnedBetween(at(10, 91), at(11, 90))).toEqual({ start: 11, end: 91 })
  // a c- b d, and b read backwards after c
  expect(turnedBetween(at(10, 90), at(10, 60))).toEqual({ start: 60, end: 90 })
  expect(turnedBetween(at(40, 90), at(10, 90))).toEqual({ start: 10, end: 40 })
  // the one read backwards the longer: the two meet at one breakpoint
  expect(turnedBetween(at(1000, 9000), at(1000, 2000))).toEqual({
    start: 2000,
    end: 9000,
  })
  // rice chr4:14.94-15.14 Mb, whose walks lack what lies either side
  expect(
    turnedBetween(at(14_608_679, 15_135_319), at(14_939_911, 15_330_162)),
  ).toEqual({ start: 14_939_911, end: 15_135_319 })
  // two links that turn over mostly different reference
  expect(turnedBetween(at(1000, 5000), at(4000, 9000))).toBeUndefined()
  // b read backwards ahead of far more, at no breakpoint the two share
  expect(turnedBetween(at(2000, 9000), at(1000, 4000))).toBeUndefined()
})

test('a block read backwards ahead of the one before it is the one turned, with walks or without', () => {
  const moved = ['a+ c- b+ d+ e+']
  expect(spans(cut(moved))).toEqual([[14_000, 22_000]])
  expect(spans(cut(moved, false))).toEqual([[14_000, 22_000]])
  // and none of what it moved past is called skipped
  expect(turnedStretches(cut(moved, false))[0]!.skips).toEqual([])
})

test('a small block read backwards past a far longer one is the one turned, by the link that passes over it', () => {
  // p, 1000 bp, read after q, 40 kb
  const graph = loadGraph(
    [
      ...[
        ['a', 0, 30_000],
        ['p', 30_000, 1000],
        ['q', 31_000, 40_000],
        ['z', 71_000, 30_000],
      ].map(
        ([name, start, length]) =>
          `S\t${name}\t*\tLN:i:${length}\tSN:Z:chr1\tSO:i:${start}\tSR:i:0`,
      ),
      'L\ta\t+\tp\t+\t0M',
      'L\tp\t+\tq\t+\t0M',
      'L\tq\t+\tz\t+\t0M',
      'L\ta\t+\tq\t+\t0M',
      'L\tq\t+\tp\t-\t0M',
      'L\tp\t-\tz\t+\t0M',
    ].join('\n'),
    'small-moved',
  )
  expect(spans(graph)).toEqual([[30_000, 31_000]])
  // with none passing over it, it is where one inversion's breakpoints play
  const without = {
    ...graph,
    edges: graph.edges.filter(e => !(e.from === 'a+' && e.to === 'q+')),
  }
  expect(spans(without)).toEqual([[30_000, 71_000]])
})

test('one link that turns strand names no stretch, and a hover gives its ends', () => {
  const graph = cut(['a+ b+ c+ d+ e+'], false)
  const lone: Graph = {
    ...graph,
    edges: [
      ...graph.edges,
      { ...graph.edges[0]!, to: graph.nodes[3]!.id, toStrand: '-' },
    ],
  }
  const link = lone.edges.at(-1)!
  expect(turnedStretches(lone)).toEqual([])
  expect(turnedStretch(lone, link)).toBeUndefined()
  const text = edgeHoverText(
    link,
    undefined,
    undefined,
    undefined,
    turnedStretch(lone, link),
  )
  expect(text.inversion).toBeUndefined()
  expect(text.ends).toBe('a++ → d+-')
})

test('a walk that goes in and is not seen to come out has its stretch where it reads it all backwards', () => {
  // HG1's record stops at b's start
  expect(spans(cut(['a+ d- c- b-']))).toEqual([[10_000, 26_000]])
  // and of one that reads little of what its link turns over, what it does read
  expect(spans(cut(['a+ d- a+']))).toEqual([[22_000, 26_000]])
})

test('a stretch turned with reference left out beside it says what is skipped', () => {
  // b skipped, c turned
  const [stretch] = turnedStretches(cut(['a+ c- d+ e+'], false))
  expect(stretch).toMatchObject({ start: 14_000, end: 22_000 })
  expect(stretch!.skips).toMatchObject([{ start: 10_000, end: 14_000 }])
})

test('an arch is drawn beside a rail where reference is skipped, and none over the gap between two nodes that abut', async () => {
  expect((await rails(cut(['a+ b+ c- d+ e+'], false))).turnSkips.size).toBe(0)
  expect((await rails(cut(['a+ c- d+ e+'], false))).turnSkips.size).toBe(1)
})

test('an inversion with a piece at its breakpoint keeps its rail where a fold to threads reports it, and the piece its links', async () => {
  const { graph } = foldedCut(cut(['a+ b+ x+ c- d+ e+', 'a+ b+ c+ d+ e+']), 100)
  expect(graph.threadFold).toBeDefined()
  expect(spans(graph)).toEqual([[14_000, 22_000]])
  const named = graph.edges.flatMap(({ from, to, inversion }) =>
    inversion ? [[from, to, inversion.into, inversion.haplotypes]] : [],
  )
  expect(named).toHaveLength(2)
  expect(new Set(named.map(([, , into]) => into))).toEqual(
    new Set([false, true]),
  )
  const curves = await rails(graph)
  expect([...curves.turnBeside.values()]).toHaveLength(1)
  expect(curves.turnArcs.size).toBe(1)
  // the piece's link runs to the piece, not along the rail
  const [piece] = curves.turnBeside.keys()
  expect(curves.get(piece!)).not.toEqual(curves.turnBeside.get(piece!))
})

test('a stretch keeps its rail where a zoomed-out fold keeps one of its two links', async () => {
  const { graph } = foldedCut(
    { ...cut(['a+ b- c+ d+ e+'], false), wholeBubbles: true },
    6000,
    { pick: { columnBp: 14_000, rereadSpanBp: 24_000 } },
  )
  expect(graph.edges.filter(e => e.fromStrand !== e.toStrand)).toHaveLength(1)
  expect(spans(graph)).toEqual([[10_000, 14_000]])
  expect((await rails(graph)).turnArcs.size).toBe(1)
})

test('a rail whose count has no room is named by the word alone', () => {
  const rail = {
    x: 100,
    y: 50,
    ends: [
      { x: 60, y: 50 },
      { x: 140, y: 50 },
    ] as const,
  }
  const texts = inversionLabelCandidates({
    turns: new Map([
      [0, rail],
      [1, rail],
    ]),
    edges: [true, false].map(into => ({
      from: 'a',
      inversion: {
        event: 0,
        into,
        start: 0,
        end: 1000,
        bp: 1000,
        haplotypes: 1,
        of: 26,
      },
    })),
    axis: axisScaleOf(1, false),
    translateX: 0,
    translateY: 0,
    width: 400,
    height: 100,
  }).flatMap(c => c.along.map(({ label }) => label.text))
  const counted = 'inversion, 1 of 26 hap.'
  expect(texts[0]).toBe(counted)
  expect(texts.at(-1)).toBe('inversion')
  // every place for the count is tried before the word's
  expect(texts.lastIndexOf(counted)).toBeLessThan(texts.indexOf('inversion'))
})

test('a name past the end of a short rail is tried close to it first', () => {
  const [short] = inversionLabelCandidates({
    turns: new Map([
      [
        0,
        {
          x: 200,
          y: 50,
          ends: [
            { x: 190, y: 50 },
            { x: 210, y: 50 },
          ],
        },
      ],
    ]),
    edges: [{ from: 'a' }],
    axis: axisScaleOf(1, false),
    translateX: 0,
    translateY: 0,
    width: 400,
    height: 100,
  })
  // the box holds some 15 px more than the word at each side
  expect(
    short!.along
      .slice(3)
      .map(({ box }) => (box.x0 > 200 ? box.x0 - 210 : 190 - box.x1)),
  ).toEqual([-6, -6, 6, 6].map(gap => expect.closeTo(gap, 0) as number))
})

describe('a cut no wider than an inversion, with one link that turns', () => {
  // each reads what is right of b backwards, as contigs stored against the
  // reference do, and b forwards, past which its record stops
  const against = Array.from({ length: 3 }, () => 'e- d- c- b+')

  test('has its rail on a fold to threads that reports no inversion', () => {
    const { graph } = foldedCut(cut([...against, 'a+ b+ c+ d+ e+']), 100)
    expect(graph.threadFold).toBeDefined()
    // as at chr5:70,640,780-70,664,320 of the hosted HPRC graph
    const silent = {
      ...graph,
      edges: graph.edges.map(({ inversion: _, ...edge }) => edge),
    }
    expect(spans(silent)).toEqual([[10_000, 14_000]])
  })

  test('has it with the walks not folded', () => {
    expect(spans(cut(against))).toEqual([[10_000, 14_000]])
  })

  test('has none where every haplotype reads the stretch as it reads what is beside it', () => {
    // the link is there, and b is read backwards with the rest
    const graph = cut(['e- d- c- b- a-'])
    const [b, c] = ['b+', 'c+'] as const
    expect(
      spans({
        ...graph,
        edges: [
          ...graph.edges,
          { from: c, fromStrand: '-', to: b, toStrand: '+' },
        ],
      }),
    ).toEqual([])
  })
})

test('the word alone may stand over another rail on its line, and not over one on another', () => {
  const rail = (x: number, y: number) => ({
    x,
    y,
    ends: [
      { x: x - 9, y },
      { x: x + 9, y },
    ] as const,
  })
  const [first] = inversionLabelCandidates({
    turns: new Map([
      [0, rail(100, 50)],
      [1, rail(112, 50)],
      [2, rail(106, 41)],
    ]),
    edges: Array.from({ length: 3 }, () => ({ from: 'a' })),
    axis: axisScaleOf(1, false),
    translateX: 0,
    translateY: 0,
    width: 400,
    height: 100,
  })
  expect([0, 1, 2].map(edge => first!.own({ edge }))).toEqual([
    true,
    true,
    false,
  ])
})

describe('with walks, which say more than the links', () => {
  const folded = (walks: string[]) =>
    foldedCut(cut([...walks, 'a+ b+ c+ d+ e+']), 100).graph

  test('two inversions that touch are two arrows', () => {
    // c+ d- is the way into d, and lies at c's end
    expect(
      spans(folded(['a+ b+ c- d+ e+', 'a+ b+ c+ d- e+'])).toSorted(
        (a, b) => a[0]! - b[0]!,
      ),
    ).toEqual([
      [14_000, 22_000],
      [22_000, 26_000],
    ])
  })

  test('one that two contigs of a haplotype stop in is over what they read backwards', () => {
    // each contig alone reads more of it backwards than of what is beside it
    expect(spans(folded(['a+ d- c- | c- b- e+']))).toEqual([[10_000, 26_000]])
    // one that stops in it, and says no more
    expect(spans(folded(['a+ d- c-']))).toEqual([[10_000, 26_000]])
  })

  test('a piece between two blocks is the way into the one read backwards past it', () => {
    const graph = folded([
      ...Array.from({ length: 3 }, () => 'a+ b+ c+ x+ d- e+'),
      'a+ b+ c- d+ e+',
    ])
    const into = graph.edges.flatMap(({ inversion }) =>
      inversion?.into ? [[inversion.start, inversion.haplotypes]] : [],
    )
    expect(into.toSorted((a, b) => a[0]! - b[0]!)).toEqual([
      [14_000, 1],
      [22_000, 3],
    ])
  })

  test('an inverted copy set down elsewhere is no inversion of all it moved past', () => {
    expect(spans(folded(['a+ d- b+ c+ d+ e+']))).toEqual([[22_000, 26_000]])
  })

  test('nothing is skipped beside a stretch its haplotypes read', () => {
    // HG1 turns c and lacks b; HG2 turns c alone
    const lacks = turnedStretches(folded(['a+ c- d+ e+', 'a+ b+ c- d+ e+']))
    expect(lacks.flatMap(s => s.skips)).toMatchObject([
      { start: 10_000, end: 14_000 },
    ])
    // b is passed over by the way in, and read after
    const reads = turnedStretches(folded(['a+ c- b+ d+ e+']))
    expect(reads.flatMap(s => s.skips)).toEqual([])
  })

  test('nor beside one whose contig stops in what it reads next', () => {
    // Boxer Tasha's reads dog chr11:9.80-10.86 Mb backwards, then 8.65-9.80,
    // and stops 42% of the way through that
    const reference = 'a+ b+ g+ c+ e+'
    const { graph } = foldedCut(
      cut(
        ['a+ c- b+', reference],
        true,
        { a: 10_000, b: 4200, g: 5800, c: 8000, e: 10_000 },
        reference,
      ),
      100,
    )
    expect(turnedStretches(graph)).toMatchObject([
      { start: 20_000, end: 28_000, skips: [] },
    ])
  })

  test('a link alone names no stretch where under half of what it turns over is read backwards', () => {
    expect(spans(cut(['a+ d-']))).toEqual([])
    // a fold reports what is
    expect(spans(folded(['a+ d-']))).toEqual([[22_000, 26_000]])
    // three quarters of it
    expect(spans(cut(['a+ d- c-']))).toEqual([[10_000, 26_000]])
  })
})

describe('inversions of two lengths that leave by one link', () => {
  // as at dog chr15:17.13-17.17 Mb: three read b and c backwards and lack d, by
  // the link b- e+, and a fourth reads b alone so, in through a piece
  const { graph } = foldedCut(
    cut([
      ...Array.from({ length: 3 }, () => 'a+ c- b- e+'),
      'a+ x+ b- e+',
      'a+ b+ c+ d+ e+',
    ]),
    100,
  )
  const out = graph.edges.findIndex(
    ({ fromStrand, toStrand, inversion }) =>
      inversion?.into === false && fromStrand !== toStrand,
  )

  test('a longer one that few carry, though it ends where the link does, is not the link’s', () => {
    // as at dog chr18:11.53-11.63 Mb: one more reads b, c and d backwards
    const { graph: longer } = foldedCut(
      cut([
        ...Array.from({ length: 3 }, () => 'a+ c- b- e+'),
        'a+ d- c- b- e+',
        'a+ b+ c+ d+ e+',
      ]),
      100,
    )
    expect(
      longer.edges.find(
        ({ fromStrand, toStrand, inversion }) =>
          inversion?.into === false && fromStrand !== toStrand,
      )!.inversion,
    ).toMatchObject({ start: 10_000, end: 22_000, haplotypes: 4 })
  })

  test('the link is the end of the one most haplotypes carry', () => {
    expect(graph.edges[out]!.inversion).toMatchObject({
      start: 10_000,
      end: 22_000,
      haplotypes: 4,
    })
  })

  test('what it passes over beside the stretch is skipped', () => {
    const stretch = turnedStretches(graph).find(s => s.links.includes(out))
    expect(stretch).toMatchObject({ start: 10_000, end: 22_000 })
    expect(stretch!.skips).toContainEqual({
      ei: out,
      start: 22_000,
      end: 26_000,
    })
  })
})

test('two inversions a base apart are one arrow, and what each skips meets it at both ends', async () => {
  // as at fly chr3L:19.47 Mb: one turns o and c and three c and r, o and r a
  // base each, and all of them lack s and t
  const reference = 'a+ s+ o+ c+ r+ t+ z+'
  const { graph } = foldedCut(
    cut(
      [
        'a+ c- o- z+',
        ...Array.from({ length: 3 }, () => 'a+ r- c- z+'),
        reference,
      ],
      true,
      { a: 40_000, s: 10_000, o: 1, c: 20_000, r: 1, t: 10_000, z: 40_000 },
      reference,
    ),
    100,
  )
  const stretches = turnedStretches(graph)
  expect(stretches).toHaveLength(1)
  const { start, end, skips } = stretches[0]!
  expect(
    skips
      .map(s => [s.start, s.end])
      .toSorted(([a], [b]) => (a ?? 0) - (b ?? 0)),
  ).toEqual([
    [40_000, start],
    [40_000, start],
    [end, 80_002],
    [end, 80_002],
  ])
  // and no arch lies over what is turned
  const { turnHeads, turnSkips } = await rails(graph)
  const rail = turnHeads.values().next().value!.top
  const strays = [...turnSkips.values()].map(
    ([arch]) =>
      Math.min(Math.max(arch!.x0, arch!.x1), rail.x1) -
      Math.max(Math.min(arch!.x0, arch!.x1), rail.x0),
  )
  expect(strays).toHaveLength(4)
  for (const over of strays) {
    expect(over).toBeLessThan(0.01)
  }
})

test('with a piece at one breakpoint, what a link skips at the other is told by the walks', () => {
  // b read backwards, in through x, and c lacked
  const lacked = foldedCut(cut(['a+ x+ b- d+ e+', 'a+ b+ c+ d+ e+']), 100).graph
  expect(turnedStretches(lacked)).toMatchObject([
    { start: 10_000, end: 14_000, skips: [{ start: 14_000, end: 22_000 }] },
  ])
  // c read backwards ahead of b, which is read past x
  const moved = foldedCut(
    cut(['a+ c- x+ b+ d+ e+', 'a+ b+ c+ d+ e+']),
    100,
  ).graph
  expect(turnedStretches(moved)).toMatchObject([
    { start: 14_000, end: 22_000, skips: [] },
  ])
})

test('an inversion too short for a rail has one where a link of it goes on past it', async () => {
  const graph = cut(['a+ b- d+ e+'], false)
  const at = async (scale: number) => {
    const {
      result: { nodePositions },
    } = await forceLayout(graph, { layout: { engine: 'stress' } }, layoutEngine)
    const xs = Object.values(nodePositions).flatMap(ps => ps.map(p => p.x))
    const span =
      xs.reduce((a, b) => Math.max(a, b)) - xs.reduce((a, b) => Math.min(a, b))
    return baseEdgeCurves(
      nodePositions,
      graph,
      axisScaleOf(scale / span, false),
      new Map(deletionEdges(graph).map(d => [d.edgeIndex, d.bypassed])),
      0,
      undefined,
      true,
      undefined,
      undefined,
      true,
    )
  }
  // b is a ninth of the drawing: 8 px, and c past it, which the link skips, 18
  const curves = await at(80)
  expect(curves.turnArcs.size).toBe(2)
  expect(curves.turnSkips.size).toBe(1)
})

test('a rail counts each haplotype that comes in, through a piece too', () => {
  const rail = {
    x: 200,
    y: 50,
    ends: [
      { x: 60, y: 50 },
      { x: 340, y: 50 },
    ] as const,
  }
  const link = (into: boolean, haplotypes: number, event = 0) => ({
    from: 'a',
    inversion: {
      event,
      into,
      start: 0,
      end: 1000,
      bp: 1000,
      haplotypes,
      of: 25,
    },
  })
  const text = (edges: ReturnType<typeof link>[]) =>
    inversionLabelCandidates({
      turns: new Map(edges.map((_, i) => [i, rail])),
      edges,
      axis: axisScaleOf(1, false),
      translateX: 0,
      translateY: 0,
      width: 400,
      height: 100,
    })[0]!.along[0]!.label.text
  expect(text([link(true, 10), link(true, 2), link(false, 12)])).toBe(
    'inversion, 12 of 25 hap.',
  )
  // two events drawn as one arrow
  expect(text([link(true, 10), link(true, 2, 1), link(false, 12)])).toBe(
    'inversion, 12 hap.',
  )
})

test('a rail runs its whole stretch in an untagged file, whichever way its nodes are drawn', async () => {
  const graph = loadGraph(
    [
      ...['a', 'm1', 'm2', 'z'].map(name => `S\t${name}\t*\tLN:i:3000`),
      ...['a\t+\tm1\t+', 'm1\t+\tm2\t+', 'm2\t+\tz\t+', 'a\t+\tm2\t-'].map(
        link => `L\t${link}\t0M`,
      ),
      'L\tm1\t-\tz\t+\t0M',
      'W\tREF\t0\tchr1\t0\t12000\t>a>m1>m2>z',
      'W\tHG2\t1\tc\t0\t12000\t>a<m2<m1>z',
    ].join('\n'),
    'untagged',
    { referencePath: 'REF#0#chr1' },
  )
  const { result } = await forceLayout(
    graph,
    { layout: { engine: 'stress' } },
    layoutEngine,
  )
  // as an anchored layout lays them: each along the reference, at its bp
  const anchored = Object.fromEntries(
    graph.nodes.map(({ id, stable, length }) => [
      id,
      [
        { x: stable!.start, y: 0 },
        { x: stable!.start + length, y: 0 },
      ],
    ]),
  )
  const topOf = (
    nodePositions: Record<string, { x: number; y: number }[]>,
    stranded: boolean,
  ) => {
    const curves = baseEdgeCurves(
      nodePositions,
      graph,
      axisScaleOf(1, false),
      new Map(),
      0,
      undefined,
      stranded,
      undefined,
      undefined,
      true,
    )
    const [head] = curves.turnHeads.values()
    return head && [head.top.x0, head.top.x1]
  }
  expect(topOf(anchored, false)).toEqual([3000, 9000])
  const laid = topOf(result.nodePositions, true)!
  const ends = ['m1', 'm2'].flatMap(name =>
    result.nodePositions[graph.nodes.find(n => n.name === name)!.id]!.map(
      p => p.x,
    ),
  )
  expect(Math.abs(laid[1]! - laid[0]!)).toBeCloseTo(
    ends.reduce((a, b) => Math.max(a, b)) -
      ends.reduce((a, b) => Math.min(a, b)),
  )
})
