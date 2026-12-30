import { gfaGraph } from '../gfa/gfaTables'
import { layoutEngine } from '../layoutEngines'
import { engineKey, forceLayout, loadGraph } from '../pipeline'
import { polylinePx } from '../util/geometry'
import { maxOf, minOf } from '../util/minMax'
import { readAlongReference } from './referenceReading'
import { twoScaleLayout } from './twoScale'

import type { EngineRequest, LayoutEngine } from '../pipeline'
import type { Graph, NodeSegment } from '../types'

const FMMM = { layout: { mode: 'force', engine: 'fmmm' } } as const
const FIT = { width: 1080, height: 400 }

interface Segment {
  id: string
  bp: number
  contig?: string
  start?: number
}

const rgfa = (segments: Segment[], links: string[]) =>
  gfaGraph(
    [
      'H\tVN:Z:1.0',
      ...segments.map(({ id, bp, contig = 'chr1', start }) =>
        start === undefined
          ? `S\t${id}\t*\tLN:i:${bp}\tSN:Z:alt\tSO:i:0\tSR:i:1`
          : `S\t${id}\t*\tLN:i:${bp}\tSN:Z:${contig}\tSO:i:${start}\tSR:i:0`,
      ),
      ...links.map(link => {
        const [from, to] = link.split(' ')
        const step = (s: string) =>
          `${s.slice(1)}\t${s.startsWith('>') ? '+' : '-'}`
        return `L\t${step(from!)}\t${step(to!)}\t0M`
      }),
    ].join('\n'),
  )

// reference nodes r0, r1, ... of the lengths given, end to end
function backbone(lengths: number[], contig = 'chr1', name = 'r') {
  let start = 0
  return lengths.map((bp, i) => {
    const segment = { id: `${name}${i}`, bp, contig, start }
    start += bp
    return segment
  })
}

const chain = (count: number, name = 'r') =>
  Array.from({ length: count - 1 }, (_, i) => `>${name}${i} >${name}${i + 1}`)

async function drawn(graph: Graph, engine: LayoutEngine = layoutEngine) {
  const { result } = await forceLayout(graph, FMMM, engine, FIT)
  return result.nodePositions
}

// The nodes each FMMM request names, by the engine run
async function skeletonOf(graph: Graph) {
  const given: string[][] = []
  await forceLayout(
    graph,
    FMMM,
    async request => {
      const nodePositions = await twoScaleLayout(
        readAlongReference(request).request,
        request.options.fitWidth!,
        async inner => {
          given.push(inner.graph.nodes.map(n => n.id))
          return (await plain(inner)).result.nodePositions
        },
        async inner =>
          (
            await layoutEngine({
              ...inner,
              options: { ...inner.options, engine: 'stress' },
            })
          ).result.nodePositions,
      )
      return { result: { nodePositions }, duration: 0 }
    },
    FIT,
  )
  return given
}

const plain = (request: EngineRequest) =>
  layoutEngine({
    ...request,
    options: { ...request.options, fitWidth: undefined },
  })

const turning = (line: NodeSegment[]) =>
  line.slice(2).reduce((sum, c, i) => {
    const a = line[i]!
    const b = line[i + 1]!
    const t =
      Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(b.y - a.y, b.x - a.x)
    return sum + Math.abs(Math.atan2(Math.sin(t), Math.cos(t)))
  }, 0)

// 4 pi A / L^2 of the loop a line closes: 1 is a circle, 0 is flat
function openness(line: NodeSegment[]) {
  const closed = [...line, line[0]!]
  const area = closed
    .slice(1)
    .reduce((sum, p, i) => sum + closed[i]!.x * p.y - p.x * closed[i]!.y, 0)
  return (2 * Math.PI * Math.abs(area)) / polylinePx(closed, 1, 1) ** 2
}

const inserted = (bps: number[]) => {
  const reference = backbone([...bps.map(() => 20_000), 20_000])
  return rgfa(
    [...reference, ...bps.map((bp, i) => ({ id: `i${i}`, bp }))],
    [
      ...chain(reference.length),
      ...bps.flatMap((_, i) => [`>r${i} >i${i}`, `>i${i} >r${i + 1}`]),
    ],
  )
}

test('insertions small at the fit draw as open loops on a reference they do not bend', async () => {
  const graph = inserted([4000, 6000, 9000, 5000, 7000, 4000, 8000])
  const at = await drawn(graph)
  const reference = Array.from({ length: 8 }, (_, i) => at[`r${i}+`]!).flat()
  expect(turning(reference)).toBeLessThan(0.5)
  for (let i = 0; i < 7; i++) {
    // the shortest are arcs, and a loop folded into a hook is under 0.2
    expect(openness(at[`i${i}+`]!)).toBeGreaterThan(0.55)
  }
  const { result } = await forceLayout(graph, FMMM, plain, FIT)
  const before = Array.from(
    { length: 8 },
    (_, i) => result.nodePositions[`r${i}+`]!,
  ).flat()
  expect(turning(before)).toBeGreaterThan(2 * turning(reference))
})

// An allele about as long as the reference it stands in for has no slack to
// open with, and lay on that reference: C4A and C4B's 67 bp in place of 6.4 kb
test('a small allele stands clear of the reference it stands in for, whatever its length', async () => {
  const replaced = 6000
  const alts = [1, 2500, 5000, 5900, 6100, 7000]
  const reference = backbone([
    ...alts.flatMap(() => [15_000, replaced]),
    15_000,
  ])
  const graph = rgfa(
    [...reference, ...alts.map((bp, i) => ({ id: `a${i}`, bp }))],
    [
      ...chain(reference.length),
      ...alts.flatMap((_, i) => [`>r${2 * i} >a${i}`, `>a${i} >r${2 * i + 2}`]),
    ],
  )
  const at = await drawn(graph)
  const line = reference.flatMap(({ id }) => at[`${id}+`]!)
  const px = polylinePx(line, 1, 1) / FIT.width
  alts.forEach((bp, i) => {
    const own = at[`r${2 * i + 1}+`]!
    const width = polylinePx(own, 1, 1) / px
    const alt = at[`a${i}+`]!
    const height =
      maxOf(
        alt.map(p => minOf(own.map(q => Math.hypot(p.x - q.x, p.y - q.y)))),
      ) / px
    expect(height, `${bp} bp over ${width} px`).toBeGreaterThan(width / 5)
  })
})

test('FMMM is handed the large pieces and the reference in chains, and no small piece', async () => {
  const [given] = await skeletonOf(inserted([5000, 90_000, 6000]))
  expect(given).toContain('i1+')
  expect(given).not.toContain('i0+')
  expect(given).not.toContain('i2+')
  // r0 r1 is one chain up to the large insertion, and r2 r3 the next
  expect(given!.filter(id => id.startsWith('r')).sort()).toEqual(['r0+', 'r2+'])
})

// What FMMM is asked for in a pane so wide
async function requestAt(graph: Graph, width: number) {
  const asked: EngineRequest[] = []
  const engine: LayoutEngine = request =>
    twoScaleLayout(
      readAlongReference(request).request,
      request.options.fitWidth!,
      inner => {
        asked.push(inner)
        return Promise.reject(new Error('asked'))
      },
      () => ({}),
    ).then(nodePositions => ({ result: { nodePositions }, duration: 0 }))
  await expect(
    forceLayout(graph, FMMM, engine, { width, height: 400 }),
  ).rejects.toThrow('asked')
  return asked[0]!
}

// An insertion of `count` pieces of 8 kb with two alleles of `bp` between each
// two of them, off the middle of 200 kb of reference or as much as `half` twice
const variedLoop = (
  count: number,
  bp: number,
  more: string[] = [],
  half = 100_000,
) => {
  const ids = Array.from({ length: count }, (_, i) => i)
  const reference = backbone([half, half])
  return rgfa(
    [
      ...reference,
      ...ids.flatMap(i => [
        { id: `l${i}`, bp: 8000 },
        ...(i > 0
          ? [
              { id: `x${i}`, bp: bp + 1 },
              { id: `y${i}`, bp },
            ]
          : []),
      ]),
    ],
    [
      ...chain(2),
      '>r0 >l0',
      ...ids
        .slice(1)
        .flatMap(i => [
          `>l${i - 1} >x${i}`,
          `>x${i} >l${i}`,
          `>l${i - 1} >y${i}`,
          `>y${i} >l${i}`,
        ]),
      `>l${count - 1} >r1`,
      ...more,
    ],
  )
}

test('a big loop is handed to FMMM as one line, and drawn as a smooth ring its small variants stand on', async () => {
  const graph = variedLoop(12, 40)
  const [given] = await skeletonOf(graph)
  expect([...given!].sort()).toEqual(['l0+', 'r0+', 'r1+'])
  const at = await drawn(graph)
  const loop = Array.from({ length: 12 }, (_, i) => [
    ...(i > 0 ? at[`x${i}+`]! : []),
    ...at[`l${i}+`]!,
  ]).flat()
  expect(openness(loop)).toBeGreaterThan(0.6)
  // once round, and little more
  expect(turning(loop)).toBeLessThan(2.4 * Math.PI)
  const px = polylinePx(loop, 1, 1) / 12
  for (let i = 1; i < 12; i++) {
    const [first] = at[`y${i}+`]!
    const end = at[`l${i - 1}+`]!.at(-1)!
    expect(Math.hypot(first!.x - end.x, first!.y - end.y)).toBeLessThan(px / 4)
  }
})

test('a variant large beside the loop it is on is left to FMMM', async () => {
  const [given] = await skeletonOf(variedLoop(3, 9000))
  expect(given).toContain('y1+')
  expect(given).toContain('y2+')
})

test('a big loop whose only variants skip a piece, or repeat one, is one line as well', async () => {
  const reference = backbone([100_000, 100_000])
  const pieces = Array.from({ length: 23 }, (_, i) => ({
    id: `l${i}`,
    bp: i % 2 === 0 ? 8000 : 41,
  }))
  const through = [
    ...chain(2),
    '>r0 >l0',
    ...pieces.slice(1).map((_, i) => `>l${i} >l${i + 1}`),
    '>l22 >r1',
  ]
  const skips = Array.from(
    { length: 11 },
    (_, i) => `>l${2 * i} >l${2 * i + 2}`,
  )
  const given = async (more: string[]) =>
    (
      await skeletonOf(rgfa([...reference, ...pieces], [...through, ...more]))
    )[0]!.sort()
  expect(await given(skips)).toEqual(['l0+', 'r0+', 'r1+'])
  // the piece that repeats is a node of its own on the line, for its ring
  expect(await given(['>l5 >l5', '>l4 >l6'])).toEqual([
    'l0+',
    'l5+',
    'l6+',
    'r0+',
    'r1+',
  ])
})

test('a branch of many nodes from a big loop to the reference is handed to FMMM as one line', async () => {
  const branch = Array.from({ length: 60 }, (_, i) => ({
    id: `b${i}`,
    bp: 300,
  }))
  const detours = branch.slice(0, -2).map((_, i) => `>b${i} >b${i + 2}`)
  const [given] = await skeletonOf(
    rgfa(
      [
        ...backbone([60_000, 60_000, 60_000]),
        { id: 'l0', bp: 45_000 },
        { id: 'l1', bp: 45_000 },
        ...branch,
      ],
      [
        ...chain(3),
        '>r0 >l0',
        '>l0 >l1',
        '>l1 >r1',
        '>l0 >b0',
        ...branch.slice(1).map((_, i) => `>b${i} >b${i + 1}`),
        ...detours,
        '>b59 >r2',
      ],
    ),
  )
  expect(given!.filter(id => id.startsWith('b')).length).toBeLessThan(4)
})

test('a pane a few px wider asks FMMM for the same drawing', async () => {
  const graph = variedLoop(200, 40, [], 1_000_000)
  const asked = await Promise.all(
    [1000, 1001, 1010, 1020].map(width => requestAt(graph, width)),
  )
  expect(asked[0]!.options.nodeSegmentLength).toBeGreaterThan(20)
  for (const other of asked.slice(1)) {
    expect(other.options.nodeSegmentLength).toBe(
      asked[0]!.options.nodeSegmentLength,
    )
    expect(other.graph).toEqual(asked[0]!.graph)
  }
})

test('a small piece that joins the reference backwards or on two contigs is left to FMMM', async () => {
  const reference = [
    ...backbone([40_000, 40_000, 40_000]),
    ...backbone([40_000, 40_000], 'chr2', 'q'),
  ]
  const [given] = await skeletonOf(
    rgfa(
      [...reference, { id: 'turns', bp: 4000 }, { id: 'joins', bp: 4000 }],
      [
        ...chain(3),
        ...chain(2, 'q'),
        '>r0 >turns',
        '>turns <r1',
        '>r1 >joins',
        '>joins >q1',
      ],
    ),
  )
  expect(given).toContain('turns+')
  expect(given).toContain('joins+')
})

test('small insertions open as wide under every spread', async () => {
  const graph = inserted([4000, 6000, 9000, 5000, 7000])
  for (const spread of ['auto', 'open', 'wide'] as const) {
    const { result } = await forceLayout(
      graph,
      { layout: { ...FMMM.layout, spread } },
      layoutEngine,
      FIT,
    )
    for (let i = 0; i < 5; i++) {
      expect(openness(result.nodePositions[`i${i}+`]!), spread).toBeGreaterThan(
        0.6,
      )
    }
  }
})

test('insertions open whichever end the first walk of an untagged file is stored from, and whatever a node is named', async () => {
  const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const forwards = [...letters].flatMap(id =>
    id === 'c' ? ['c', 'x1'] : id === 'f' ? ['f', 'x2'] : [id],
  )
  const read = (ids: string[], strand: string) =>
    ids.map(id => strand + id).join('')
  const linked = (ids: string[]) =>
    ids.slice(1).map((id, i) => `L\t${ids[i]}\t+\t${id}\t+\t0M`)
  for (const first of [read(letters, '>'), read([...letters].reverse(), '<')]) {
    const graph = loadGraph(
      [
        'H\tVN:Z:1.1',
        ...letters.map(id => `S\t${id}\t*\tLN:i:20000`),
        'S\tx1\t*\tLN:i:3000',
        'S\tx2\t*\tLN:i:3000',
        ...new Set([...linked(letters), ...linked(forwards)]),
        `W\tFIRST\t0\tchr1\t0\t160000\t${first}`,
        `W\tREF\t0\tchr1\t0\t160000\t${read(letters, '>')}`,
        `W\tALT\t1\tchr1\t0\t166000\t${read(forwards, '>')}`,
      ].join('\n'),
      'g',
      { referencePath: 'REF#0#chr1' },
    )
    const at = await drawn(graph)
    const [given] = await skeletonOf(graph)
    for (const name of ['x1', 'x2']) {
      const { id } = graph.nodes.find(node => node.name === name)!
      expect(given, `${name} beside ${first}`).not.toContain(id)
      expect(openness(at[id]!), `${name} beside ${first}`).toBeGreaterThan(0.4)
    }
  }
  for (const name of ['turns', 'aturns']) {
    const [given] = await skeletonOf(
      rgfa(
        [...backbone([80_000, 1000, 1000, 80_000]), { id: name, bp: 4000 }],
        [...chain(4), `>r0 >${name}`, `>${name} <r2`],
      ),
    )
    expect(given).toContain(`${name}+`)
  }
})

test('each node meets the next: a small piece on the curve FMMM drew stands at its feet', async () => {
  const graph = inserted([5000, 90_000, 6000, 3000, 120_000, 5000])
  const at = await drawn(graph)
  const lengths = Object.values(at).map(line => polylinePx(line, 1, 1))
  const total = lengths.reduce((a, b) => a + b, 0)
  for (const i of [0, 2, 3, 5]) {
    const before = at[`r${i}+`]!.at(-1)!
    const loop = at[`i${i}+`]!
    const after = at[`r${i + 1}+`]![0]!
    for (const [a, b] of [
      [before, loop[0]!],
      [loop.at(-1)!, after],
    ] as const) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.03 * total)
    }
  }
})

// Nodes are painted in the order the layout returns them. Small pieces returned
// last lay over GSTM1's reference as specks of their own colours
test('nodes come back in the order plain FMMM returns them', async () => {
  const graph = inserted([5000, 90_000, 6000, 3000])
  const { result } = await forceLayout(graph, FMMM, plain, FIT)
  expect(Object.keys(await drawn(graph))).toEqual(
    Object.keys(result.nodePositions),
  )
})

test('a second contig is drawn apart from the first, with its own small pieces on it', async () => {
  const reference = [
    ...backbone([60_000, 60_000]),
    ...backbone([60_000, 60_000], 'chr2', 'q'),
  ]
  const at = await drawn(
    rgfa(
      [...reference, { id: 'a', bp: 5000 }, { id: 'b', bp: 5000 }],
      [...chain(2), ...chain(2, 'q'), '>r0 >a', '>a >r1', '>q0 >b', '>b >q1'],
    ),
  )
  const gap = (id: string, near: string) => {
    const [p] = at[id]!
    const q = at[near]!.at(-1)!
    return Math.hypot(p!.x - q.x, p!.y - q.y)
  }
  expect(gap('b+', 'q0+')).toBeLessThan(gap('b+', 'r0+') / 2)
  expect(gap('a+', 'r0+')).toBeLessThan(gap('a+', 'q0+') / 2)
})

test('a reference that passes a segment twice is laid out whole', async () => {
  const text = (alt: string) =>
    [
      'H\tVN:Z:1.1',
      ...['a', 'b', 'c', 'd', 'e'].map(id => `S\t${id}\t*\tLN:i:20000`),
      'S\ti\t*\tLN:i:2000',
      ...['a b', 'b c', 'c b', 'c d', 'd e', 'd i', 'i e'].map(
        link => `L\t${link.replace(' ', '\t+\t')}\t+\t0M`,
      ),
      alt,
    ].join('\n')
  const fitWidthOf = async (gfa: string) => {
    const widths: unknown[] = []
    await forceLayout(
      loadGraph(gfa, 'g', { referencePath: 'REF#0#chr1' }),
      FMMM,
      request => {
        widths.push(request.options.fitWidth)
        return layoutEngine(request)
      },
      FIT,
    )
    return widths
  }
  expect(
    await fitWidthOf(text('W\tREF\t0\tchr1\t0\t140000\t>a>b>c>b>c>d>e')),
  ).toEqual([undefined])
  expect(
    await fitWidthOf(text('W\tREF\t0\tchr1\t0\t100000\t>a>b>c>d>e')),
  ).toEqual([1000])
})

test('the pane width decides which pieces are small, so the cache key of an anchored graph holds it', () => {
  const graph = inserted([5000])
  expect(engineKey(graph, FMMM, { width: 600, height: 400 })).not.toBe(
    engineKey(graph, FMMM, { width: 1200, height: 400 }),
  )
  // and how high it is, which loops are turned off other ink (standClear)
  expect(engineKey(graph, FMMM, { width: 600, height: 400 })).not.toBe(
    engineKey(graph, FMMM, { width: 600, height: 300 }),
  )
})

test('every node of a random graph is drawn, at finite points', async () => {
  let state = 7
  const random = (below: number) => {
    state = (state * 48_271) % 2_147_483_647
    return state % below
  }
  for (let round = 0; round < 60; round++) {
    const count = 2 + random(12)
    const reference = backbone(
      Array.from({ length: count }, () => 1 + random(30_000)),
    )
    const alts = Array.from({ length: random(10) }, (_, i) => ({
      id: `a${i}`,
      bp: 1 + random(random(4) === 0 ? 200_000 : 6000),
    }))
    const all = [...reference, ...alts]
    const step = () =>
      `${random(6) === 0 ? '<' : '>'}${all[random(all.length)]!.id}`
    const links = new Set([
      ...chain(count).filter(() => random(8) > 0),
      ...alts.flatMap(({ id }) => {
        const from = random(count)
        const to = Math.min(count - 1, from + random(4))
        return [`>r${from} >${id}`, `>${id} >r${to}`]
      }),
      ...Array.from({ length: random(5) }, () => `${step()} ${step()}`),
    ])
    const graph = rgfa(all, [...links])
    const at = await drawn(graph)
    for (const { id } of graph.nodes) {
      const line = at[id] ?? []
      expect(line.length, `${id} of round ${round}`).toBeGreaterThan(1)
      expect(
        line.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)),
      ).toBe(true)
    }
  }
})
