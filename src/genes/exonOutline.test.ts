import { describe, expect, it } from 'vitest'

import { serializeEl } from '../el'
import { polylinePx } from '../util/geometry'
import {
  EXON_COLOR,
  exonOutlineTree,
  exonStretches,
  stretchesAtScale,
} from './exonOutline'
import { genePins } from './genePins'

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

    // 1000 bp/px: the joined exons 0.4 px long, lengthened to the 6 px the
    // outline is wide, half each end
    it('lengthens exons too short on screen to the outline width, a capsule rather than a ring', () => {
      const [stretch, ...rest] = at(1000)
      expect(rest).toEqual([])
      expect(stretch!.map(p => p.x)).toEqual([
        expect.closeTo(-675),
        25,
        50,
        100,
        125,
        expect.closeTo(825),
      ])
      expect(polylinePx(stretch!, scaleAt(1000).scaleX, 1)).toBeCloseTo(6)
    })

    it('lengthens a stretch of no length along x', () => {
      expect(
        stretchesAtScale([[{ x: 10, y: 5 }]], 6, { scaleX: 2, scaleY: 2 }),
      ).toEqual([
        [
          { x: 8.5, y: 5 },
          { x: 10, y: 5 },
          { x: 11.5, y: 5 },
        ],
      ])
    })

    it('outlines exons closer on screen than the outline is wide as one', () => {
      expect(at(50)).toEqual([
        [
          { x: 25, y: 0 },
          { x: 50, y: 0 },
          { x: 100, y: 0 },
          { x: 125, y: 0 },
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
})
