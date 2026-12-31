import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { serializeEl } from '../el'
import { polylinePx } from '../util/geometry'
import {
  EXON_COLOR,
  exonCuts,
  exonOutlineStyle,
  exonOutlineTree,
  exonStretches,
  outlinedCopies,
} from './exonOutline'
import { genePins } from './genePins'

import type { NodeStroke } from '../renderer/types'
import type { Graph } from '../types'
import type { GenePin } from './genePins'

const at0 = (x: number) => ({ x, y: 0 })

const pin = (exonsByNode: GenePin['exonsByNode']): GenePin => ({
  gene: {
    name: 'LPA',
    refName: 'chr6',
    start: 0,
    end: 100,
    strand: -1,
    exons: [{ start: 10, end: 20 }],
  },
  exons: exonsByNode.map(e => e.d).join(''),
  exonsByNode,
  nodeIds: new Set(exonsByNode.map(e => e.nodeId)),
  at: { x: 0, y: 0 },
  covered: 1,
  anchored: 1,
  body: [],
  onReference: true,
  walks: 1,
})

describe('exonStretches', () => {
  it('clears each node’s ink and a gap round it', () => {
    const stretches = exonStretches(
      [pin([{ nodeId: 'a+', d: 'M0,0L10,0', stretches: [] }])],
      () => 3,
    )
    expect(stretches).toMatchObject([
      { key: 'LPA-chr6-0-a+', d: 'M0,0L10,0', inner: 8, nodeId: 'a+' },
    ])
  })

  it('clears the lifted lanes where they are wider than the node', () => {
    const lift = { nodeIds: new Set(['a+']), walks: [1, 2, 3] }
    const [s] = exonStretches(
      [pin([{ nodeId: 'a+', d: 'M0,0L10,0', stretches: [] }])],
      () => 3,
      lift,
    )
    expect(s!.inner).toBe(14)
  })

  it('clears as many lanes as the lift plans across the node, eased in from a wider neighbour, not every lifted walk', () => {
    const lift = {
      nodeIds: new Set(['a+', 'b+']),
      walks: [1, 2, 3, 4],
      wide: new Map([
        ['a+', 2],
        ['b+', 3],
      ]),
    }
    const [a, b] = exonStretches(
      [
        pin([
          { nodeId: 'a+', d: 'M0,0L10,0', stretches: [] },
          { nodeId: 'b+', d: 'M10,0L20,0', stretches: [] },
        ]),
      ],
      () => 3,
      lift,
    )
    expect(a!.inner).toBe(2 * 4 + 2)
    expect(b!.inner).toBe(3 * 4 + 2)
  })

  it('takes paths into the units the tree is drawn in', () => {
    const [s] = exonStretches(
      [pin([{ nodeId: 'a+', d: 'M0,0L10,0', stretches: [] }])],
      () => 3,
      undefined,
      d => d.replace('10', '20'),
    )
    expect(s!.d).toBe('M0,0L20,0')
  })

  // An exon a few px long drew as a ring round its node, its round caps
  // meeting, and a row of them as a chain of rings that read as loops
  describe('at a scale', () => {
    const node = {
      id: 'n+',
      name: 'n+',
      length: 1000,
      depth: 1,
      stable: { refName: 'chr1', start: 0, rank: 0, strand: '+' as const },
    }
    const graph: Graph = { name: 'g', nodes: [node], edges: [] }
    // the node's 1000 bp laid along 250 layout units
    const line = [
      { x: 0, y: 0 },
      { x: 250, y: 0 },
    ]
    // two 100 bp exons 200 bp apart
    const [twoExons] = genePins(
      graph,
      [
        {
          name: 'G',
          refName: 'chr1',
          start: 0,
          end: 1000,
          strand: 1,
          exons: [
            { start: 100, end: 200 },
            { start: 400, end: 500 },
          ],
        },
      ],
      { 'n+': line },
    )
    // px a layout unit at `bpPerPx`, by the node's layout units a bp
    const scaleAt = (bpPerPx: number) => {
      const s = 1 / bpPerPx / (polylinePx(line, 1, 1) / node.length)
      return { scaleX: s, scaleY: s }
    }
    // an outline clearing a node of no ink is 2 + 2 * 2 px wide
    const at = (bpPerPx?: number) =>
      exonStretches(
        [twoExons!],
        () => 0,
        undefined,
        undefined,
        undefined,
        bpPerPx === undefined ? undefined : scaleAt(bpPerPx),
      ).flatMap(s => s.stretches)

    const outlineAt = (bpPerPx: number) =>
      exonStretches(
        [twoExons!],
        () => 20,
        undefined,
        undefined,
        undefined,
        scaleAt(bpPerPx),
      )[0]!
    const xs = (d: string) => d.match(/-?[\d.]+(?=,)/g)!.map(Number)

    // 10 bp/px: 10 px exons 20 px apart on a node 40 px wide
    it('ends an outline a line past its exons, however wide the node', () => {
      const { d, hole, inner } = outlineAt(10)
      const px = scaleAt(10).scaleX
      expect(inner).toBe(42)
      const outer = xs(d)
      expect(outer[0]! * px).toBeCloseTo(10 - 2)
      expect(outer[1]! * px).toBeCloseTo(20 + 2)
      expect(outer[2]! * px).toBeCloseTo(40 - 2)
      expect(outer.at(-1)! * px).toBeCloseTo(50 + 2)
      expect(hole).toBe('M25,0L50,0M100,0L125,0')
    })

    it('opens exons too short to show the node inside to a hollow box 3 px inside', () => {
      const { d, hole } = outlineAt(1000)
      const px = scaleAt(1000).scaleX
      expect((xs(hole!).at(-1)! - xs(hole!)[0]!) * px).toBeCloseTo(3)
      expect((xs(d).at(-1)! - xs(d)[0]!) * px).toBeCloseTo(3 + 4)
    })

    const bent = (points: { x: number; y: number }[]) =>
      exonStretches(
        [pin([{ nodeId: 'a+', d: '', stretches: [points] }])],
        () => 47,
        undefined,
        undefined,
        undefined,
        { scaleX: 1, scaleY: 1 },
      )[0]!

    // a 100 px outline
    it('draws a short exon over a bend along its chord, its ends parallel', () => {
      const corner = [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 20, y: 10 },
      ]
      expect(bent(corner)).toMatchObject({
        hole: 'M0,0L20,10',
        stretches: [corner],
      })
    })

    // the last corner's piece would stand 11 px past the end, the first's none
    it('follows a long exon round its bends, but for a corner whose ink would stand past an end', () => {
      expect(
        bent([
          { x: 0, y: 0 },
          { x: 20, y: 5 },
          { x: 150, y: 5 },
          { x: 290, y: 5 },
          { x: 300, y: 0 },
        ]).hole,
      ).toBe('M0,0L20,5L150,5L300,0')
    })

    // `length` px of a loop of `radius` px, a point every 2 px
    const loop = (radius: number, length: number) =>
      Array.from({ length: length / 2 + 1 }, (_, i) => ({
        x: radius * Math.cos((2 * i) / radius),
        y: radius * Math.sin((2 * i) / radius),
      }))
    const holeOf = (points: { x: number; y: number }[]) =>
      Array.from(bent(points).hole!.matchAll(/([-\d.]+),([-\d.]+)/g), m => ({
        x: Number(m[1]),
        y: Number(m[2]),
      }))

    it('follows a loop that turns wider than its band is, however short the exon', () => {
      const exon = loop(60, 70)
      expect(holeOf(exon)).toHaveLength(exon.length)
    })

    it('ends flat on a loop that turns tighter than its band is', () => {
      const hole = holeOf(loop(30, 180))
      const end = hole.at(-1)!
      const before = hole.at(-2)!
      const length = Math.hypot(end.x - before.x, end.y - before.y)
      const past = (x: number, y: number) =>
        ((x - end.x) * (end.x - before.x) + (y - end.y) * (end.y - before.y)) /
        length
      // the corners of each piece within the band's half-width of the end
      let along = length
      for (let i = hole.length - 2; i > 0 && along < 50; i--) {
        const p = hole[i]!
        const q = hole[i - 1]!
        const run = Math.hypot(p.x - q.x, p.y - q.y)
        const side = {
          x: (50 * (q.y - p.y)) / run,
          y: (50 * (p.x - q.x)) / run,
        }
        expect(past(p.x + side.x, p.y + side.y)).toBeLessThan(1)
        expect(past(p.x - side.x, p.y - side.y)).toBeLessThan(1)
        along += run
      }
    })

    it('gives a stretch of no length a hollow box along x', () => {
      const [s] = exonStretches(
        [pin([{ nodeId: 'a+', d: 'M10,5', stretches: [[{ x: 10, y: 5 }]] }])],
        () => 3,
        undefined,
        undefined,
        undefined,
        { scaleX: 2, scaleY: 2 },
      )
      expect(s).toMatchObject({ d: 'M8.25,5L11.75,5', hole: 'M9.25,5L10.75,5' })
    })

    it('draws flat ends at a scale, and a hole in every box', () => {
      const svg = (bpPerPx: number) =>
        serializeEl(
          exonOutlineTree([outlineAt(bpPerPx)], {
            id: 'm',
            width: 100,
            height: 100,
          })!,
        )
      expect(svg(10)).toContain('stroke-linecap="butt"')
      expect(svg(10)).toContain('#000')
      expect(svg(1000)).toContain('#000')
    })

    it('outlines exons whose outlines would touch as one', () => {
      expect(at(50)).toEqual([
        [
          { x: 25, y: 0 },
          { x: 50, y: 0 },
          { x: 100, y: 0 },
          { x: 125, y: 0 },
        ],
      ])
    })

    // an exon over three nodes, the middle one laid the other way round
    const across = pin([
      { nodeId: 'a+', d: '', stretches: [[at0(0), at0(30)]] },
      { nodeId: 'b+', d: '', stretches: [[at0(60), at0(31)]] },
      { nodeId: 'c+', d: '', stretches: [[at0(61), at0(90)]] },
    ])
    const outlined = (scale: number) =>
      exonStretches(
        [across],
        id => (id === 'b+' ? 10 : 4),
        undefined,
        undefined,
        undefined,
        { scaleX: scale, scaleY: scale },
      )

    it('outlines an exon that runs on over several nodes as one box, as wide as the widest needs', () => {
      const boxes = outlined(1)
      expect(boxes).toHaveLength(1)
      expect(boxes[0]).toMatchObject({ nodeId: 'a+', inner: 22 })
      expect(boxes[0]!.stretches).toEqual([[0, 30, 31, 60, 61, 90].map(at0)])
    })

    it('outlines it a box a node where the nodes lie apart on screen', () => {
      expect(outlined(10).map(({ nodeId }) => nodeId)).toEqual([
        'a+',
        'b+',
        'c+',
      ])
    })

    it('outlines exons apart on screen each on its own', () => {
      expect(at(1)).toEqual([
        [
          { x: 25, y: 0 },
          { x: 50, y: 0 },
        ],
        [
          { x: 100, y: 0 },
          { x: 125, y: 0 },
        ],
      ])
    })

    // K-12's genes over 0.99-1.32 Mb, from NCBI RefSeq, on one straight line
    it('outlines no gene where most have no end of an outline to themselves', () => {
      const [start, end] = [993_236, 1_315_741]
      const genes = readFileSync(
        join(__dirname, '../../test_data/ecoli_k12_genes.bed'),
        'utf8',
      )
        .trim()
        .split('\n')
        .map(row => row.split('\t'))
        .map(([refName, from, to, name]) => ({
          name: name!,
          refName: refName!,
          start: Number(from),
          end: Number(to),
          strand: 1,
          exons: [{ start: Number(from), end: Number(to) }],
        }))
      const pins = genePins(
        {
          name: 'k12',
          nodes: [
            {
              id: 'k+',
              name: 'k',
              length: end - start,
              depth: 1,
              stable: { refName: 'K12#1#chr', start, rank: 0 },
            },
          ],
          edges: [],
        },
        genes,
        {
          'k+': [
            { x: start, y: 0 },
            { x: end, y: 0 },
          ],
        },
      )
      const outlinedAt = (bpPerPx: number) =>
        exonStretches(pins, () => 3, undefined, undefined, undefined, {
          scaleX: 1 / bpPerPx,
          scaleY: 1 / bpPerPx,
        }).length
      expect(pins).toHaveLength(341)
      // over 1,200 px, and 20 times nearer
      expect(outlinedAt((end - start) / 1200)).toBe(0)
      expect(outlinedAt((end - start) / 24_000)).toBe(341)
    })

    it('a gene clear of a packed run of genes keeps its outline', () => {
      const geneAt = (name: string, start: number) => ({
        name,
        refName: 'chr1',
        start,
        end: start + 40,
        strand: 1,
        exons: [{ start, end: start + 40 }],
      })
      const pins = genePins(
        {
          name: 'g',
          nodes: [
            {
              id: 'k+',
              name: 'k',
              length: 10_000,
              depth: 1,
              stable: { refName: 'chr1', start: 0, rank: 0 },
            },
          ],
          edges: [],
        },
        [
          geneAt('alone', 1000),
          ...Array.from({ length: 12 }, (_, i) =>
            geneAt(`packed${i}`, 8000 + i * 45),
          ),
        ],
        {
          'k+': [
            { x: 0, y: 0 },
            { x: 10_000, y: 0 },
          ],
        },
      )
      const scale = { scaleX: 0.1, scaleY: 0.1 }
      expect(
        exonStretches(
          pins,
          () => 3,
          undefined,
          undefined,
          undefined,
          scale,
        ).map(s => s.gene.name),
      ).toEqual(['alone'])
    })

    // PRSS2 on its node of the HPRC graph as the track lays it at
    // chr7:142,740,001-142,780,000, a fiftieth of a unit off level
    it('outlines a gene with no other near it, whichever way its ends round', () => {
      const name = '178500769~178501675'
      const refName = 'GRCh38#0#chr7'
      const pins = genePins(
        {
          name: 'g',
          nodes: [
            {
              id: `${name}+`,
              name,
              length: 18_133,
              depth: 1,
              stable: { refName, start: 142_768_085, rank: 0, strand: '+' },
            },
          ],
          edges: [],
        },
        [
          {
            name: 'PRSS2',
            refName,
            start: 142_770_969,
            end: 142_774_560,
            strand: 1,
            exons: [
              { start: 142_770_969, end: 142_771_022 },
              { start: 142_772_048, end: 142_772_208 },
              { start: 142_773_265, end: 142_773_519 },
              { start: 142_773_918, end: 142_774_055 },
              { start: 142_774_355, end: 142_774_560 },
            ],
          },
        ],
        {
          [`${name}+`]: [
            { x: 346.7107175520564, y: 0 },
            { x: 346.77467998166827, y: -0.02131816954803938 },
            { x: 449.5021137895813, y: 0 },
            { x: 449.55724606342477, y: 0 },
          ],
        },
        true,
      )
      const scale = { scaleX: 6.118000375, scaleY: 6.118000375 }
      expect(
        exonStretches(
          pins,
          () => 7,
          undefined,
          undefined,
          undefined,
          scale,
        ).flatMap(s => s.runs ?? []),
      ).toHaveLength(5)
    })

    it('outlines two genes with one exon between them, each of which it ends', () => {
      expect(
        exonStretches(
          [twoExons!, twoExons!],
          () => 0,
          undefined,
          undefined,
          undefined,
          scaleAt(10),
        ),
      ).toHaveLength(2)
    })

    it('outlines every exon as the pins lay it out with no scale', () => {
      const [s] = exonStretches([twoExons!], () => 0)
      expect(s!.stretches).toHaveLength(2)
      expect(s!.d).toBe(twoExons!.exonsByNode[0]!.d)
    })

    it('joins exons on a node the reference reads against its id end to start', () => {
      const against = {
        ...graph,
        nodes: [{ ...node, stable: { ...node.stable, strand: '-' as const } }],
      }
      const [read] = genePins(against, [twoExons!.gene], { 'n+': line }, true)
      const [s] = exonStretches(
        [read!],
        () => 0,
        undefined,
        undefined,
        undefined,
        scaleAt(50),
      )
      expect(read!.exonsByNode[0]!.stretches.map(p => p[0]!.x)).toEqual([
        200, 125,
      ])
      expect(s!.stretches).toEqual([
        [
          { x: 125, y: 0 },
          { x: 150, y: 0 },
          { x: 200, y: 0 },
          { x: 225, y: 0 },
        ],
      ])
    })
  })
})

describe('exonCuts', () => {
  const outline = {
    inner: 10,
    stretches: [
      [
        { x: 100, y: 0 },
        { x: 110, y: 0 },
      ],
    ],
  }
  const lane = (x0: number, x1: number, extra: Partial<NodeStroke> = {}) => ({
    points: [
      { x: x0, y: 3 },
      { x: x1, y: 3 },
    ],
    mark: 'lane' as const,
    thickness: 1.5,
    color: 0,
    walk: 0,
    ...extra,
  })
  const iso = { scaleX: 1, scaleY: 1 }

  it("cuts the outlines along each walk's line that passes one, as wide as its casing and half a px each side", () => {
    const cuts = exonCuts(
      {
        casedLines: true,
        nodeStrokes: [
          lane(0, 200),
          lane(300, 400),
          lane(0, 200, { faded: true }),
          { ...lane(0, 200), mark: 'node', walk: undefined },
        ],
        edgeCurves: [],
      },
      [outline],
      iso,
    )
    expect(cuts).toEqual([{ d: 'M0,3L200,3', width: 7 }])
  })

  it("follows a link's curve", () => {
    const [cut] = exonCuts(
      {
        casedLines: true,
        nodeStrokes: [],
        edgeCurves: [
          {
            curves: [
              {
                x0: 90,
                y0: 0,
                cx0: 95,
                cy0: 0,
                cx1: 100,
                cy1: 0,
                x1: 120,
                y1: 0,
              },
            ],
            mark: 'lane',
            thickness: 1.5,
            color: 0,
            walk: 1,
          },
        ],
      },
      [outline],
      iso,
    )
    expect(cut!.d.split('L')).toHaveLength(9)
  })

  it('cuts nothing but under threads.mark line', () => {
    expect(
      exonCuts({ nodeStrokes: [lane(0, 200)], edgeCurves: [] }, [outline], iso),
    ).toEqual([])
  })

  it("lays each cut in the mask over the outlines' holes", () => {
    const svg = serializeEl(
      exonOutlineTree(
        [{ key: 'k', d: 'M0,0L10,0', hole: 'M2,0L8,0', inner: 8 }],
        {
          id: 'm',
          width: 100,
          height: 50,
          cuts: [{ d: 'M0,3L200,3', width: 6 }],
        },
      )!,
    )
    expect(svg).toMatch(
      /stroke="#000" stroke-width="8".*d="M0,3L200,3" fill="none" stroke="#000" stroke-width="6" stroke-linecap="round"/,
    )
  })
})

describe('exonOutlineTree', () => {
  it('draws nothing without exons', () => {
    expect(exonOutlineTree([], { id: 'x', width: 10, height: 10 })).toBe(
      undefined,
    )
  })

  it('cuts each outline from a wash of the exon colour, the node clear', () => {
    const svg = serializeEl(
      exonOutlineTree([{ key: 'k', d: 'M0,0L10,0', inner: 8 }], {
        id: 'exons0',
        width: 100,
        height: 50,
      })!,
    )
    expect(svg).toContain('<mask id="exons0"')
    expect(svg).toContain('stroke="#fff" stroke-width="12"')
    expect(svg).toContain('stroke="#000" stroke-width="8"')
    expect(svg).toContain(`fill="${EXON_COLOR}" mask="url(#exons0)"`)
    expect(svg).not.toContain('vector-effect')
  })

  it('keeps px strokes under a layout transform', () => {
    const svg = serializeEl(
      exonOutlineTree([{ key: 'k', d: 'M0,0L10,0', inner: 8 }], {
        id: 'o',
        width: 100,
        height: 50,
        transform: 'scale(2 2)',
      })!,
    )
    expect(svg).toContain('<g transform="scale(2 2)">')
    expect(svg).toContain('vector-effect="non-scaling-stroke"')
  })

  it('draws the line genes.encoding.strokeWidth states, at its opacity', () => {
    const style = exonOutlineStyle({
      encoding: { strokeWidth: { value: 1.5 }, opacity: { value: 0.6 } },
    })
    expect(style).toEqual({ linePx: 1.5, opacity: 0.6 })
    expect(exonOutlineStyle(undefined)).toEqual({ linePx: 2, opacity: 1 })
    const svg = serializeEl(
      exonOutlineTree([{ key: 'k', d: 'M0,0L10,0', inner: 8 }], {
        id: 'exons0',
        width: 100,
        height: 50,
        ...style,
      })!,
    )
    expect(svg).toContain('stroke="#fff" stroke-width="11"')
    expect(svg).toContain(`fill="${EXON_COLOR}" fill-opacity="0.6"`)
  })
})

describe("exonOutlineTree in the genes' own colours", () => {
  const gene = (name: string, end: number) => ({
    ...pin([]).gene,
    name,
    end,
  })
  const inks = { short: 0xff0000ff, long: 0xffff0000 }
  const inkOf = ({ name }: { name: string }) =>
    name === 'short' ? inks.short : inks.long
  const stretches = [
    { key: 's', d: 'M4,0L6,0', inner: 8, gene: gene('short', 10) },
    { key: 'l', d: 'M0,0L10,0', inner: 8, gene: gene('long', 100) },
  ]
  const drawn = (filled: boolean, o = {}) =>
    serializeEl(
      exonOutlineTree(stretches, {
        id: 'm',
        width: 100,
        height: 50,
        colors: { fills: () => filled, inkOf },
        ...o,
      })!,
    )

  const scale = { scaleX: 1, scaleY: 1 }
  const strokes = (pins: GenePin[], halfWidthPx: (id: string) => number) =>
    Array.from(
      serializeEl(
        exonOutlineTree(
          exonStretches(pins, halfWidthPx, undefined, d => d, undefined, scale),
          {
            id: 'm',
            width: 100,
            height: 50,
            colors: { fills: () => true, inkOf },
          },
        )!,
      ).matchAll(
        /d="([^"]+)" fill="none" stroke="([^"]+)" stroke-width="(\d+)"/g,
      ),
      ([, d, color, px]) => `${d} ${color} ${px}`,
    )
  const over = (
    each: ReturnType<typeof gene>,
    ...exons: [nodeId: string, from: number, to: number][]
  ) => ({
    ...pin(
      exons.map(([nodeId, from, to]) => ({
        nodeId,
        d: '',
        stretches: [[at0(from), at0(to)]],
      })),
    ),
    gene: each,
  })

  it('fills each exon inside a darker line, the shorter exon last, whichever gene is longer', () => {
    expect(
      strokes(
        [
          over(gene('long', 900), ['a+', 20, 30]),
          over(gene('short', 50), ['a+', 0, 50]),
        ],
        () => 3,
      ),
    ).toEqual([
      'M-2,0L52,0 #b30000 12',
      'M0,0L50,0 #ff0000 8',
      'M18,0L32,0 #0000b3 12',
      'M20,0L30,0 #0000ff 8',
    ])
  })

  it('fills an exon that runs on over nodes as wide as each, those of one width as one', () => {
    const half: Record<string, number> = { 'a+': 9, 'b+': 9, 'c+': 3, 'd+': 9 }
    expect(
      strokes(
        [
          over(
            gene('short', 50),
            ['a+', 0, 10],
            ['b+', 10, 20],
            ['c+', 20, 40],
            ['d+', 40, 50],
          ),
        ],
        id => half[id]!,
      ).filter(stroke => stroke.includes('#ff')),
    ).toEqual([
      'M0,0L10,0L20,0L20,0L40,0L50,0 #ff0000 8',
      'M0,0L10,0L10,0L20,0 #ff0000 20',
      'M40,0L40,0L50,0 #ff0000 20',
    ])
  })

  it('fills some and outlines the rest, in gold where a gene has no ink', () => {
    const svg = drawn(true, {
      colors: {
        fills: (g: { name: string }) => g.name === 'long',
        inkOf: (g: { name: string }) =>
          g.name === 'long' ? inks.long : undefined,
      },
    })
    expect(svg).toContain('stroke="#0000ff" stroke-width="8"')
    expect(svg).toContain('d="M4,0L6,0" fill="none" stroke="#000"')
    expect(svg).toContain(
      'd="M4,0L6,0" fill="none" stroke="#daa520" stroke-width="12"',
    )
  })

  it('outlines alone keep the node clear', () => {
    const svg = drawn(false)
    expect(svg).toContain('stroke="#000" stroke-width="8"')
    expect(svg).toContain('stroke="#ff0000" stroke-width="12"')
    expect(svg).not.toContain('stroke="#ff0000" stroke-width="8"')
  })

  // Inkscape 1.4 draws no stroke whose colour is rgba(), so the outlines went
  // missing there; only the markup is checked, as no test opens Inkscape
  it('writes no rgba() colour, filled or outlined, so Inkscape draws them', () => {
    expect(drawn(true)).not.toContain('rgba(')
    expect(drawn(false)).not.toContain('rgba(')
  })

  it("lets a walk's line run on over a fill, and fades all as one", () => {
    const svg = drawn(true, {
      cuts: [{ d: 'M0,1L10,1', width: 3 }],
      opacity: 0.5,
    })
    expect(svg).toMatch(/<mask.*d="M0,1L10,1"[^>]*stroke="#000".*<\/mask>/)
    expect(svg).toContain('opacity="0.5" mask="url(#m-fill)"')
  })
})

describe('outlinedCopies', () => {
  const on = pin([{ nodeId: 'a+', d: 'M0,0L10,0', stretches: [] }])
  const off = { ...on, onReference: false }
  it('keeps every copy under all, and only the exons of the reference copy under reference', () => {
    expect(outlinedCopies([on, off])).toEqual([on, off])
    const [ref, hap] = outlinedCopies([on, off], 'reference')
    expect(ref).toBe(on)
    expect(hap).toMatchObject({ exons: '', exonsByNode: [], gene: off.gene })
    expect(hap!.nodeIds).toBe(off.nodeIds)
  })
})
