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

    // whole HPRC chr1 on 33.3.0: each sub-px exon opened to a 3 px box and
    // joined drew one outline along 93% of the reference
    it("leaves out an exon shorter on screen than its outline's two ends, which is all outline", () => {
      expect(at(1000)).toEqual([])
      // 100 bp exons, 6 px at 100 / 6 bp/px
      expect(at(100 / 6.01).length).toBe(2)
      expect(at(100 / 5.99)).toEqual([])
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

    it('follows a long exon round its bends, but for half its width at each end', () => {
      expect(
        bent([
          { x: 0, y: 0 },
          { x: 20, y: 5 },
          { x: 150, y: 5 },
          { x: 290, y: 5 },
          { x: 300, y: 0 },
        ]).hole,
      ).toBe('M0,0L150,5L300,0')
    })

    it("measures an exon of known bp by the reference's scale, not by its node drawn larger", () => {
      // 100 px of a ring drawn for a site whose exon is 10 bp, at 0.01 px a bp
      const ring = (pxPerBp?: number) =>
        exonStretches(
          [
            pin([
              {
                nodeId: 'a+',
                d: '',
                stretches: [
                  [
                    { x: 0, y: 0 },
                    { x: 100, y: 0 },
                  ],
                ],
                bps: [10],
              },
            ]),
          ],
          () => 3,
          undefined,
          undefined,
          undefined,
          { scaleX: 1, scaleY: 1 },
          undefined,
          pxPerBp,
        )
      expect(ring()).toHaveLength(1)
      expect(ring(0.01)).toEqual([])
      // 10 bp at a px a bp outlines
      expect(ring(1)).toHaveLength(1)
    })

    it('outlines no stretch of no length', () => {
      expect(
        exonStretches(
          [pin([{ nodeId: 'a+', d: 'M10,5', stretches: [[{ x: 10, y: 5 }]] }])],
          () => 3,
          undefined,
          undefined,
          undefined,
          { scaleX: 2, scaleY: 2 },
        ),
      ).toEqual([])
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
    })

    // 100 bp exons 20 bp apart: at 10 bp/px 10 px exons 2 px apart
    const CLOSE = {
      name: 'G',
      refName: 'chr1',
      start: 0,
      end: 1000,
      strand: 1,
      exons: [
        { start: 100, end: 200 },
        { start: 220, end: 320 },
      ],
    }

    it('outlines exons whose outlines would touch as one', () => {
      const [close] = genePins(graph, [CLOSE], { 'n+': line })
      expect(
        exonStretches(
          [close!],
          () => 0,
          undefined,
          undefined,
          undefined,
          scaleAt(10),
        ).flatMap(s => s.stretches),
      ).toEqual([
        [
          { x: 25, y: 0 },
          { x: 50, y: 0 },
          { x: 55, y: 0 },
          { x: 80, y: 0 },
        ],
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
      const [read] = genePins(against, [CLOSE], { 'n+': line }, true)
      const [s] = exonStretches(
        [read!],
        () => 0,
        undefined,
        undefined,
        undefined,
        scaleAt(10),
      )
      // to the layout unit, the reversed read rounding off
      const rounded = (lines: { x: number; y: number }[][]) =>
        lines.map(l => l.map(p => ({ x: Math.round(p.x), y: p.y })))
      expect(
        rounded(read!.exonsByNode[0]!.stretches).map(p => p[0]!.x),
      ).toEqual([200, 170])
      expect(rounded(s!.stretches)).toEqual([
        [
          { x: 170, y: 0 },
          { x: 195, y: 0 },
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
