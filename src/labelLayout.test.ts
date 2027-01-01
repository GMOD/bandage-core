import { EXON_RIM_PX } from './genes/exonOutline'
import { genePins as pinsOn } from './genes/genePins'
import { gfaGraph } from './gfa/gfaTables'
import { LABEL_DEFAULTS, labelledNodeLengths } from './graphLabels'
import {
  HALO_FACTOR,
  LEGEND_INSET_PX,
  exonOutlinePieces,
  geneCoverageNote,
  geneLabelCandidates,
  geneLeader,
  genesForDeeperZoom,
  layoutLabels,
} from './labelLayout'
import { SMALL_SITE_PX } from './levelOfDetail'
import { nameChipBox } from './nodeNames'
import {
  LABEL_CHAR_PX,
  LABEL_PAD,
  boxAt,
  labelWidth,
  overlaps,
} from './overlayLabels'
import { anchorGraph } from './pathAnchoring'
import { buildGeometry } from './renderer/GeometryBuilder'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { curvePointAt } from './util/geometry'
import { walkLift } from './walkHighlight'

import type { BubbleHalo } from './bubbles/bubbleHalos'
import type { InkBatch } from './drawnInk'
import type { GenePin } from './genes/genePins'
import type { GraphLabel } from './graphLabels'
import type { Highlighted, LabelLayoutSource } from './labelLayout'
import type { GraphNode, NodeSegment } from './types'
import type { BezierCurve } from './util/geometry'

const bubble = {
  refName: 'chr1',
  start: 0,
  end: 1000,
  segmentCount: 3,
  pathCount: 2,
  inversion: false,
  shortestAlleleLength: 1000,
  longestAlleleLength: 1600,
  segments: 's1,s2,s3',
  shortestAllele: undefined,
  longestAllele: undefined,
}

function halo(labelAt: NodeSegment, tick = false): BubbleHalo {
  return {
    bubble,
    label: '1.6 kb, 2 routes',
    path: '',
    labelAt,
    members: 3,
    nodeIds: ['s2'],
    whole: false,
    tick,
  }
}

function pin(at: NodeSegment): GenePin {
  return {
    gene: {
      name: 'hemA',
      refName: 'chr1',
      start: 0,
      end: 1200,
      strand: 1,
      exons: [],
    },
    exons: '',
    exonsByNode: [],
    nodeIds: new Set(['bb']),
    at,
    covered: 1,
    anchored: 1,
    body: [],
    onReference: true,
    walks: 1,
  }
}

// an exon outlined along `nodeId` from x0 to x1 at y, in layout units
function exonOn(nodeId: string, x0: number, x1: number, y: number) {
  return {
    nodeId,
    d: '',
    stretches: [
      [
        { x: x0, y },
        { x: x1, y },
      ],
    ],
  }
}

function source(overrides: Partial<LabelLayoutSource>): LabelLayoutSource {
  return {
    paneWidth: 800,
    canvasHeight: 400,
    axisScale: { scaleX: 1, scaleY: 1 },
    translateX: 0,
    translateY: 0,
    contigThickness: 6,
    legendSize: { width: 0, height: 0 },
    drawnRowLabels: [],
    bubbleHalos: [],
    genePins: [],
    labelsNodeSizes: true,
    nodeLengths: new Map(),
    nodeById: undefined,
    graph: undefined,
    drawnInk: undefined,
    alleleDeletions: [],
    positionsVersion: 0,
    folded: undefined,
    ...overrides,
  }
}

// `pangenome/pggb_bubble_tier` drew "1.1 kb sub, partial" over the backbone
// length beside it, because the two overlays placed their labels apart.
test('a node length gives way to the bubble label over it', () => {
  const layout = layoutLabels(
    source({
      bubbleHalos: [halo({ x: 300, y: 216 })],
      nodePositions: {
        s1: [
          { x: 200, y: 200 },
          { x: 400, y: 200 },
        ],
      },
      nodeLengths: new Map([['s1', 700]]),
    }),
  )
  expect(layout.bubbles.map(l => l.text)).toEqual(['1.6 kb, 2 routes'])
  expect(layout.sizes).toEqual([])
})

test('a node length clear of every chip keeps its label', () => {
  const layout = layoutLabels(
    source({
      bubbleHalos: [halo({ x: 300, y: 100 })],
      nodePositions: {
        s1: [
          { x: 200, y: 300 },
          { x: 400, y: 300 },
        ],
      },
      nodeLengths: new Map([['s1', 700]]),
    }),
  )
  expect(layout.sizes.map(l => l.text)).toEqual(['700 bp'])
})

// amylase's "nodes not shown" loops lost their 75 kb and 116 kb with node
// lengths turned off, the only cue to how much sequence each one holds
test('a node writes its length unless the host turns lengths off, a placeholder always', () => {
  const nodes = [
    { id: 'ref', name: 'ref', length: 700, depth: 1 },
    { id: 'off', name: 'off', length: 900, depth: 1 },
    {
      id: 'loop',
      name: 'loop',
      length: 75_000,
      depth: 1,
      placeholder: true as const,
    },
  ]
  const lengths = (nodeLengths?: boolean) =>
    layoutLabels(
      source({
        nodePositions: {
          ref: [
            { x: 100, y: 100 },
            { x: 300, y: 100 },
          ],
          off: [
            { x: 100, y: 200 },
            { x: 300, y: 200 },
          ],
          loop: [
            { x: 100, y: 300 },
            { x: 300, y: 300 },
          ],
        },
        nodeLengths: labelledNodeLengths(
          { nodes },
          nodeLengths === undefined
            ? undefined
            : { lengths: { show: nodeLengths } },
        ),
        nodeById: new Map(nodes.map(n => [n.id, n])),
      }),
    ).sizes.map(l => l.text)
  expect(LABEL_DEFAULTS.nodeLengths).toBe(true)
  expect(lengths(undefined)).toEqual(['75 kb', '900 bp', '700 bp'])
  expect(lengths(false)).toEqual(['75 kb'])
  expect(lengths(true)).toEqual(['75 kb', '900 bp', '700 bp'])
})

const loopNodes = [
  { id: 'bb', name: 'bb', length: 30_000, depth: 8 },
  {
    id: 'loop',
    name: 'loop',
    length: 11_084,
    depth: 1,
    placeholder: true as const,
  },
]

function lpaBesideLoop(
  y: number,
  canvasHeight: number,
  named: boolean,
  exon = { x0: 295, x1: 305 },
) {
  const at = { x: 300, y }
  const lpa = {
    ...pin(at),
    // a name as wide as the 13.5.0 label 'LPA (partly in view)', so it would
    // cover the loop's length
    gene: {
      ...pin(at).gene,
      name: 'ENSG00000198670.13',
      start: 0,
      end: 132_800,
    },
    exonsByNode: [exonOn('bb', exon.x0, exon.x1, y)],
    covered: 32_800 / 132_800,
  }
  return layoutLabels(
    source({
      canvasHeight,
      genePins: named ? [lpa] : [],
      nodePositions: {
        bb: [
          { x: 100, y },
          { x: 500, y },
        ],
        loop: [
          { x: 250, y: y + 34 },
          { x: 350, y: y + 34 },
        ],
      },
      nodeLengths: new Map(loopNodes.map(n => [n.id, n.length])),
      nodeById: new Map(loopNodes.map(n => [n.id, n])),
    }),
  )
}

test("a gene's name pinned on an exon goes over it where under it it would leave a placeholder loop beside it no length, so both are written", () => {
  expect(
    new Set(lpaBesideLoop(100, 400, false).sizes.map(l => l.text)),
  ).toEqual(new Set(['30 kb', '11.1 kb']))
  const named = lpaBesideLoop(100, 400, true)
  const [label] = named.genes
  expect(label?.text).toBe('ENSG00000198670.13')
  expect(label!.y).toBeLessThan(100)
  expect(new Set(named.sizes.map(l => l.text))).toEqual(
    new Set(['30 kb', '11.1 kb']),
  )
  const loopLength = named.sizes.find(l => l.text === '11.1 kb')!
  expect(
    overlaps(
      boxAt(label!.x, label!.y, label!.w),
      boxAt(loopLength.x, loopLength.y, labelWidth(loopLength.text)),
    ),
  ).toBe(false)
  expect(named.unlabelled).toBeUndefined()
})

test("a gene's name with no other spot than over a placeholder loop's length keeps its place, and the key counts the length", () => {
  expect(lpaBesideLoop(20, 80, false).sizes.map(l => l.text)).toContain(
    '11.1 kb',
  )
  const named = lpaBesideLoop(20, 80, true, { x0: 100, x1: 500 })
  expect(named.genes.map(l => [l.text, l.x, l.y])).toEqual([
    ['ENSG00000198670.13', 300, 44],
  ])
  expect(named.sizes.map(l => l.text)).not.toContain('11.1 kb')
  expect(named.unlabelled).toEqual({
    count: 1,
    smallest: 11_084,
    largest: 11_084,
  })
})

const lengthsOf = (lengths: number[]) =>
  new Map(lengths.map((length, i) => [`n${i}`, length]))

// Three nodes 17 px apart, each with room for its length on it: a length
// within half its width of one ranked above it is not written
test('lengths rank by the bp of the event they write, and one lying within half its width of one ranked above it is not written', () => {
  const rows = (lengths: number[]) =>
    layoutLabels(
      source({
        nodePositions: Object.fromEntries(
          lengths.map((_, i) => [
            `n${i}`,
            [
              { x: 200, y: 100 + 17 * i },
              { x: 400, y: 100 + 17 * i },
            ],
          ]),
        ),
        nodeLengths: lengthsOf(lengths),
      }),
    ).sizes.map(l => l.text)
  expect(rows([30_000, 10_000, 20_000])).toEqual(['30 kb', '20 kb'])
  expect(rows([10_000, 30_000, 20_000])).toEqual(['30 kb'])
  const { sizes } = layoutLabels(
    source({
      nodePositions: {
        n0: [
          { x: 200, y: 200 },
          { x: 400, y: 200 },
        ],
        p: [
          { x: 200, y: 204 },
          { x: 400, y: 204 },
        ],
      },
      nodeLengths: new Map([
        ['n0', 50_000],
        ['p', 1000],
      ]),
      nodeById: new Map([['p', { placeholder: true }]]),
    }),
  )
  expect(sizes.map(l => l.text)).toEqual(['50 kb'])
})

// Nodes laid level at random in rows 12 px apart, none over another, so
// lengths on neighbouring rows crowd each other; some too short to hold their
// lengths, of 100 bp to 100 kb; zoomed in step by step about the pane's
// middle, on an isotropic layout and on a row layout
test('zooming in only adds lengths', () => {
  const lost: string[] = []
  for (const rows of [false, true]) {
    for (let drawing = 0; drawing < 10; drawing++) {
      const random = seeded(drawing + (rows ? 100 : 0))
      const nodePositions: Record<string, NodeSegment[]> = {}
      const nodeLengths = new Map<string, number>()
      for (let row = 0; row < 24; row++) {
        const y = 60 + row * 12 + (rows ? 0 : random() * 0.9)
        for (let x = random() * 30; x < 760;) {
          const id = `n${row}-${Math.round(x)}`
          const length = 10 + random() * 90
          nodePositions[id] = [
            { x, y },
            { x: x + length, y },
          ]
          nodeLengths.set(id, Math.round(10 ** (2 + random() * 3)))
          x += length + random() * 30
        }
      }
      const at = (zoom: number) =>
        layoutLabels(
          source({
            axisScale: rows
              ? { scaleX: zoom, scaleY: 1, pixelRows: true }
              : { scaleX: zoom, scaleY: zoom },
            translateX: 400 - 400 * zoom,
            translateY: rows ? 0 : 200 - 200 * zoom,
            nodePositions,
            nodeLengths,
          }),
        ).sizes
      const zooms = [1, 1.5, 2, 3, 4]
      zooms.slice(1).forEach((zoom, k) => {
        const written = new Set(at(zoom).map(l => l.node))
        const k2 = zoom / zooms[k]!
        for (const l of at(zooms[k]!)) {
          const x = (l.x - 400) * k2 + 400
          const y = rows ? l.y : (l.y - 200) * k2 + 200
          if (x > 60 && x < 740 && y > 30 && y < 370 && !written.has(l.node)) {
            lost.push(`${rows ? 'rows' : 'iso'} ${drawing} ${zoom} ${l.node}`)
          }
        }
      })
    }
  }
  expect(lost).toEqual([])
})

// A row layout draws an insertion as a stub a few px long whatever its bp
test('on a row layout a node drawn too short to hold its length writes it just past its tip, on its row', () => {
  const at = (stub: NodeSegment[]) =>
    layoutLabels(
      source({
        axisScale: { scaleX: 1, scaleY: 1, pixelRows: true },
        nodePositions: { x: stub },
        nodeLengths: new Map([['x', 20_000]]),
      }),
    ).sizes.map(l => [l.text, l.x, l.y])
  const half = (5 * 5.7 + 9) / 2
  expect(
    at([
      { x: 300, y: 150 },
      { x: 310, y: 150 },
    ]),
  ).toEqual([['20 kb', 310 + half, 150]])
  expect(
    at([
      { x: 310, y: 150 },
      { x: 300, y: 150 },
    ]),
  ).toEqual([['20 kb', 300 - half, 150]])
})

// a row's name over the loop's middle
test('a placeholder whose middle is taken writes its length further along its loop', () => {
  const loop = {
    id: 'a',
    name: 'a',
    length: 11_084,
    depth: 1,
    placeholder: true as const,
  }
  const layout = layoutLabels(
    source({
      drawnRowLabels: [{ label: 'HG00438#1', y: 250 }],
      nodePositions: {
        a: [
          { x: 40, y: 200 },
          { x: 40, y: 300 },
        ],
      },
      nodeLengths: new Map([['a', loop.length]]),
      nodeById: new Map([['a', loop]]),
    }),
  )
  expect(layout.sizes.map(l => [l.text, l.y])).toEqual([['11.1 kb', 231.25]])
})

const placeholders = (lengths: number[]) =>
  lengths.map((length, i) => ({
    id: `p${i}`,
    name: `p${i}`,
    length,
    depth: 1,
    placeholder: true as const,
  }))

// A size label's box as the canvas draws it: 10 px text at 5.7 px a
// character in 6 px of padding and a 3 px gap, on a 13 px line
const sizeBox = (l: { text: string; x: number; y: number }) => {
  const halfW = (l.text.length * 5.7 + 9) / 2
  return { x0: l.x - halfW, x1: l.x + halfW, y0: l.y - 8, y1: l.y + 8 }
}
const apart = (a: ReturnType<typeof sizeBox>, b: ReturnType<typeof sizeBox>) =>
  a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0

// a 75 kb loop drawn on from the end of the 116 kb loop: every spot along it
// whose length would clear the 116 kb loop's stroke lies too near its own end
// for the loop to run on past the length
const covered = (more: Record<string, NodeSegment[]> = {}) => {
  const nodes = placeholders([116_000, 75_000])
  return {
    nodePositions: {
      p0: [
        { x: 220, y: 200 },
        { x: 340, y: 200 },
      ],
      p1: [
        { x: 320, y: 200 },
        { x: 390, y: 200 },
      ],
      ...more,
    },
    nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
    nodeById: new Map(nodes.map(n => [n.id, n])),
  }
}

// KIV-2 stood its placeholders' lengths off their loops on leaders, where
// "22.2 kb" read as the length of whatever stroke it stood by
test('a placeholder whose every spot along its loop is taken, or whose loop is too short to hold its length, writes none, and the key counts it', () => {
  const { sizes, unlabelled } = layoutLabels(source(covered()))
  expect(sizes.map(l => l.text)).toEqual(['116 kb'])
  expect(unlabelled).toEqual({ count: 1, smallest: 75_000, largest: 75_000 })
  const nodes = placeholders([75_000])
  const short = layoutLabels(
    source({
      nodePositions: {
        p0: [
          { x: 300, y: 200 },
          { x: 306, y: 200 },
        ],
      },
      nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
      nodeById: new Map(nodes.map(n => [n.id, n])),
    }),
  )
  expect(short.sizes).toEqual([])
  expect(short.unlabelled).toEqual({
    count: 1,
    smallest: 75_000,
    largest: 75_000,
  })
})

// the gap between two boxes, 0 where they touch or overlap
const gap = (a: ReturnType<typeof sizeBox>, b: ReturnType<typeof sizeBox>) =>
  Math.hypot(
    Math.max(0, a.x0 - b.x1, b.x0 - a.x1),
    Math.max(0, a.y0 - b.y1, b.y0 - a.y1),
  )

// The amylase locus under FMMM drew its 75 kb and 116 kb loops as blades
// fanning out of one knot; drawn on a narrower track, two blades' "75 kb"
// stood 9.6 px apart, one length written twice
test('loops fanning out of one knot keep their lengths along their blades, two of one length a line apart or the second counted', () => {
  const nodes = placeholders([116_000, 75_000, 75_000])
  const blade = (...tip: NodeSegment[]) => [
    { x: 400, y: 200 },
    ...tip,
    { x: 400, y: 200 },
  ]
  const at = (p2Tip: number) =>
    layoutLabels(
      source({
        nodePositions: {
          p0: blade({ x: 400, y: 300 }, { x: 410, y: 300 }),
          p1: blade({ x: 520, y: 150 }, { x: 528, y: 160 }),
          p2: blade({ x: 520, y: p2Tip }, { x: 528, y: p2Tip + 10 }),
        },
        nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
        nodeById: new Map(nodes.map(n => [n.id, n])),
      }),
    )
  const spread = at(200).sizes
  expect(new Set(spread.map(l => `${l.node} ${l.text}`))).toEqual(
    new Set(['p0 116 kb', 'p1 75 kb', 'p2 75 kb']),
  )
  spread.forEach((a, i) => {
    for (const b of spread.slice(i + 1)) {
      expect(apart(sizeBox(a), sizeBox(b))).toBe(true)
    }
  })
  const [, first, second] = spread
  expect(gap(sizeBox(first!), sizeBox(second!))).toBeGreaterThanOrEqual(13)
  const close = at(172)
  expect(close.sizes.map(l => l.text)).toEqual(['116 kb', '75 kb'])
  expect(close.unlabelled).toEqual({
    count: 1,
    smallest: 75_000,
    largest: 75_000,
  })
})

// pggb's chrY at 9.3 Mb drew twenty haplotypes' 3.7 kb placeholders as loops
// long enough to hold their length, one over another in a knot, and the
// figure stacked "3.7 kb" in a column off it, leaders into the knot
test('loops drawn on one spot, each long enough to hold its length, take one length between them, the longest, and the key counts the rest', () => {
  const nodes = placeholders([3700, 3700, 3700, 3700, 2800])
  const drop = (d: number) => [
    { x: 300 + d, y: 200 + d },
    { x: 304 + d, y: 160 + d },
    { x: 308 + d, y: 200 + d },
  ]
  const { sizes, unlabelled } = layoutLabels(
    source({
      nodePositions: Object.fromEntries(nodes.map((n, i) => [n.id, drop(i)])),
      nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
      nodeById: new Map(nodes.map(n => [n.id, n])),
    }),
  )
  expect(sizes.map(l => [l.node, l.text])).toEqual([['p3', '3.7 kb']])
  expect(unlabelled).toEqual({ count: 4, smallest: 2800, largest: 3700 })
})

// KIV-2 buried its graph under more than a hundred stacked "1 bp" lengths;
// here loops drawn 6 px long, 20 px apart in two rows, each a spot of its own
const shortLoops = (lengths: number[]) => {
  const nodes = placeholders(lengths)
  return {
    paneWidth: 1200,
    canvasHeight: 320,
    nodePositions: Object.fromEntries(
      nodes.map((n, i) => [
        n.id,
        [
          { x: 100 + (i % 50) * 20, y: 110 + Math.floor(i / 50) * 100 },
          { x: 106 + (i % 50) * 20, y: 110 + Math.floor(i / 50) * 100 },
        ],
      ]),
    ),
    nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
    nodeById: new Map(nodes.map(n => [n.id, n])),
  }
}

// pggb's chrY at 9.3 Mb stacked a placeholder's "2.8 kb" half off the
// track's bottom edge; a loop against the left edge has no spot whole on the
// pane, and the key counts it
test("a length's box lies whole on the pane, or the length is counted", () => {
  const nodes = placeholders([2800, 5000])
  const { sizes, unlabelled } = layoutLabels(
    source({
      nodePositions: {
        p0: [
          { x: 300, y: 391 },
          { x: 400, y: 391 },
        ],
        p1: [
          { x: 4, y: 100 },
          { x: 4, y: 300 },
        ],
      },
      nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
      nodeById: new Map(nodes.map(n => [n.id, n])),
    }),
  )
  expect(sizes.map(l => l.node)).toEqual(['p0'])
  expect(sizeBox(sizes[0]!).y1).toBeLessThanOrEqual(400)
  expect(unlabelled).toEqual({ count: 1, smallest: 5000, largest: 5000 })
})

// KIV-2 buried its graph under more than a hundred stacked "1 bp" lengths,
// and sv-49 stacked "133 bp" four times off four specks on one point
test('placeholders drawn too short to hold their lengths write none, however many, and the key counts each that is not folded', () => {
  const loops = shortLoops(Array.from({ length: 100 }, (_, i) => i + 1))
  const all = layoutLabels(source(loops))
  expect(all.sizes).toEqual([])
  expect(all.unlabelled).toEqual({ count: 100, smallest: 1, largest: 100 })
  const folded = new Set(Array.from({ length: 60 }, (_, i) => `p${i}`))
  const some = layoutLabels(source({ ...loops, folded }))
  expect(some.sizes).toEqual([])
  expect(some.unlabelled).toEqual({ count: 40, smallest: 61, largest: 100 })
  const none = layoutLabels(
    source({ ...loops, folded: new Set(Object.keys(loops.nodePositions)) }),
  )
  expect(none.unlabelled).toBeUndefined()
})

const onReference = (id: string, start: number, length: number) => ({
  id,
  name: id,
  length,
  depth: 2,
  stable: { refName: 'chr3', start, rank: 0 },
})
const offReference = (id: string, length: number) => ({
  id,
  name: id,
  length,
  depth: 1,
  stable: { refName: 'chr3', start: 2000, rank: 1 },
})

// sv-10's 148 kb loop drew as long as the 4 kb window's reference does twice
// over and nothing on it said 148 kb: a loop of loaded nodes up from r1,
// across and down to r2, whose middle is b's
const nodesById = (nodes: GraphNode[]) => new Map(nodes.map(n => [n.id, n]))
const loopGraph = (offNodes: GraphNode[]) => ({
  nodes: [
    onReference('r1', 0, 2000),
    onReference('r2', 2000, 2000),
    ...offNodes,
  ],
  edges: [],
  paths: [
    { name: 'GRCh38', nodeIds: ['r1', 'r2'] },
    { name: 'HG00350#1', nodeIds: ['r1', ...offNodes.map(n => n.id), 'r2'] },
  ],
})
const loopPositions = {
  r1: [
    { x: 0, y: 300 },
    { x: 200, y: 300 },
  ],
  r2: [
    { x: 600, y: 300 },
    { x: 800, y: 300 },
  ],
  a: [
    { x: 200, y: 300 },
    { x: 200, y: 100 },
  ],
  b: [
    { x: 600, y: 100 },
    { x: 200, y: 100 },
  ],
  c: [
    { x: 600, y: 100 },
    { x: 600, y: 300 },
  ],
}

// what a pane paints of these nodes, 6 px wide, and of these links, 2 px
const inkOf = (
  positions: Record<string, NodeSegment[]>,
  links: BezierCurve[] = [],
): InkBatch => ({
  nodeStrokes: Object.values(positions).map(points => ({
    points,
    mark: 'node' as const,
    thickness: 3,
    color: 0,
  })),
  nodeStrokeRuns: new Map(
    Object.keys(positions).map((id, i) => [id, { start: i, count: 1 }]),
  ),
  edgeCurves: links.map(curve => ({
    curves: [curve],
    mark: 'link' as const,
    thickness: 1,
    color: 0,
  })),
  edgeCurveRuns: new Map(links.map((_, i) => [i, { start: i, count: 1 }])),
})

const straight = (a: NodeSegment, b: NodeSegment): BezierCurve => ({
  x0: a.x,
  y0: a.y,
  cx0: a.x + (b.x - a.x) / 3,
  cy0: a.y + (b.y - a.y) / 3,
  cx1: a.x + ((b.x - a.x) * 2) / 3,
  cy1: a.y + ((b.y - a.y) * 2) / 3,
  x1: b.x,
  y1: b.y,
})

// the box a length's chip takes, as layoutLabels measures it
const chipBox = ({ text, x, y }: GraphLabel) => {
  const half = (text.length * 5.7 + 9) / 2
  return { x0: x - half, x1: x + half, y0: y - 8, y1: y + 8 }
}

const meetsBox = (
  a: NodeSegment,
  b: NodeSegment,
  box: ReturnType<typeof chipBox>,
  by: number,
) =>
  Array.from({ length: 101 }, (_, k) => ({
    x: a.x + ((b.x - a.x) * k) / 100,
    y: a.y + ((b.y - a.y) * k) / 100,
  })).some(
    p =>
      p.x >= box.x0 - by &&
      p.x <= box.x1 + by &&
      p.y >= box.y0 - by &&
      p.y <= box.y1 + by,
  )

const bigLoop = () =>
  loopGraph([
    offReference('a', 30_000),
    offReference('b', 88_000),
    offReference('c', 30_000),
  ])

test("a loop of loaded nodes writes its length at the loop's middle, read along the walk whichever way its nodes are drawn", () => {
  const graph = loopGraph([
    offReference('a', 30_000),
    offReference('b', 88_000),
    offReference('c', 30_000),
  ])
  const { sizes } = layoutLabels(
    source({
      nodePositions: loopPositions,
      nodeById: nodesById(graph.nodes),
      graph,
      drawnInk: inkOf(loopPositions),
    }),
  )
  expect(sizes.map(l => [l.node, l.text, l.x, l.y])).toEqual([
    ['b', 'adds 148 kb', 400, 100],
  ])
})

test("a named loop writes its chip at the loop's middle where it fits, and its length where the chip does not", () => {
  const graph = bigLoop()
  const sizes = (chip: string) =>
    layoutLabels(
      source({
        nodePositions: loopPositions,
        nodeById: nodesById(graph.nodes),
        graph,
        drawnInk: inkOf(loopPositions),
        nodeNames: new Map(['a', 'b', 'c'].map(id => [id, chip])),
      }),
    ).sizes.map(l => [l.node, l.text])
  expect(sizes('L1HS · HG002#1')).toEqual([
    ['b', 'adds 148 kb · L1HS · HG002#1'],
  ])
  expect(sizes(`${'L1HS'.repeat(60)} · HG002#1`)).toEqual([
    ['b', 'adds 148 kb'],
  ])
  expect(
    layoutLabels(
      source({
        nodePositions: loopPositions,
        nodeById: nodesById(graph.nodes),
        graph,
        drawnInk: inkOf(loopPositions),
        nodeNames: new Map([['b', 'L1HS · HG002#1']]),
      }),
    ).sizes.map(l => l.text),
  ).toEqual(['adds 148 kb'])
})

test('loopLengths false writes no loop its length, and a placeholder still writes its own', () => {
  const loaded = bigLoop()
  const held = loopGraph([
    { ...offReference('a', 30_000), placeholder: true as const },
    offReference('b', 88_000),
    offReference('c', 30_000),
  ])
  const sizes = (graph: typeof loaded, loopLengths?: boolean) =>
    layoutLabels(
      source({
        nodePositions: loopPositions,
        nodeById: nodesById(graph.nodes),
        nodeLengths: labelledNodeLengths(graph, { lengths: { show: false } }),
        graph,
        drawnInk: inkOf(loopPositions),
        ...(loopLengths === undefined
          ? {}
          : { labels: { loops: { show: loopLengths } } }),
      }),
    ).sizes.map(l => [l.node, l.text])
  expect(sizes(loaded)).toEqual([['b', 'adds 148 kb']])
  expect(sizes(loaded, false)).toEqual([])
  expect(sizes(held, false)).toEqual([['a', '30 kb']])
})

test('a loop stepping a node not loaded writes no length of its own, and its placeholder writes its own', () => {
  const graph = loopGraph([
    { ...offReference('a', 30_000), placeholder: true as const },
    offReference('b', 88_000),
    offReference('c', 30_000),
  ])
  const { sizes } = layoutLabels(
    source({
      nodePositions: loopPositions,
      nodeById: nodesById(graph.nodes),
      nodeLengths: labelledNodeLengths(graph, { lengths: { show: false } }),
      graph,
      drawnInk: inkOf(loopPositions),
    }),
  )
  expect(sizes.map(l => [l.node, l.text])).toEqual([['a', '30 kb']])
})

test('a loop drawn too short to hold its length, or folded, writes none', () => {
  const graph = loopGraph([
    offReference('a', 30_000),
    offReference('b', 88_000),
    offReference('c', 30_000),
  ])
  const nodeById = nodesById(graph.nodes)
  const shrunk = layoutLabels(
    source({
      nodePositions: loopPositions,
      axisScale: { scaleX: 0.02, scaleY: 0.02 },
      translateX: 300,
      translateY: 200,
      nodeById,
      graph,
      drawnInk: inkOf(loopPositions),
    }),
  )
  expect(shrunk.sizes).toEqual([])
  const folded = layoutLabels(
    source({
      nodePositions: loopPositions,
      nodeById,
      graph,
      drawnInk: inkOf(loopPositions),
      folded: new Set(['a', 'b', 'c']),
    }),
  )
  expect(folded.sizes).toEqual([])
})

test('loops walks take between the same two reference nodes over mostly the same nodes write one span, and a loop two walks take writes it once', () => {
  const graph = loopGraph([
    offReference('a', 30_000),
    offReference('b', 88_000),
    offReference('c', 30_000),
  ])
  const both = {
    nodes: [...graph.nodes, offReference('c2', 9000)],
    edges: [],
    paths: [
      ...graph.paths,
      { name: 'NA21309#1', nodeIds: ['r1', 'a', 'b', 'c', 'r2'] },
      { name: 'HG002#2', nodeIds: ['r1', 'a', 'b', 'c2', 'r2'] },
    ],
  }
  const { sizes } = layoutLabels(
    source({
      nodePositions: { ...loopPositions, c2: loopPositions.c },
      nodeById: nodesById(both.nodes),
      graph: both,
      drawnInk: inkOf({ ...loopPositions, c2: loopPositions.c }),
    }),
  )
  expect(sizes.map(l => [l.node, l.text])).toEqual([
    ['b', 'adds 127\u2013148 kb'],
  ])
})

test('loops leaving the reference at other nodes over mostly the same nodes write one span, and a loop sharing less than half a longer one writes its own', () => {
  const graph = loopGraph([
    offReference('a', 30_000),
    offReference('b', 88_000),
    offReference('c', 30_000),
  ])
  const r0 = onReference('r0', -1000, 1000)
  const both = {
    nodes: [r0, ...graph.nodes, offReference('c2', 9000)],
    edges: [],
    paths: [
      { name: 'GRCh38', nodeIds: ['r0', 'r1', 'r2'] },
      { name: 'HG00350#1', nodeIds: ['r0', 'r1', 'a', 'b', 'c', 'r2'] },
      { name: 'HG002#2', nodeIds: ['r0', 'a', 'b', 'c2', 'r2'] },
      { name: 'HG003#1', nodeIds: ['r1', 'a', 'r2'] },
    ],
  }
  const positions = {
    ...loopPositions,
    r0: [
      { x: 0, y: 380 },
      { x: 0, y: 300 },
    ],
    c2: loopPositions.c,
  }
  const { sizes } = layoutLabels(
    source({
      nodePositions: positions,
      nodeById: nodesById(both.nodes),
      graph: both,
      drawnInk: inkOf(positions),
    }),
  )
  expect(sizes.map(l => [l.node, l.text])).toEqual([
    ['b', '127\u2013148 kb'],
    ['a', 'adds 30 kb'],
  ])
})

// CYP2D6: some walks take a second 13.7 kb and then the loop others take alone,
// and two loops drawn alike were written 27.4 and 13.7 kb
// Where the walks leave 1 kb of reference out, no one of the two loops stands in
// place of it
test.each([
  [0, 'adds 13.6 kb', 'adds 13.7 kb'],
  [1000, '13.6 kb', '13.7 kb'],
])(
  'a walk through two loops on one foot, one of them its own, writes on that one its own length, with %i bp of reference left out',
  (left, again, once) => {
    const both = {
      nodes: [
        onReference('r1', 0, 2000),
        ...(left ? [onReference('out', 2000, left)] : []),
        onReference('r2', 2000 + left, 2000),
        offReference('again', 13_600),
        offReference('once', 13_700),
      ],
      edges: [],
      paths: [
        {
          name: 'GRCh38',
          nodeIds: ['r1', ...(left ? ['out'] : []), 'r2'],
        },
        { name: 'HG00350#1', nodeIds: ['r1', 'once', 'r2'] },
        { name: 'HG002#2', nodeIds: ['r1', 'again', 'once', 'r2'] },
      ],
    }
    const loopAt = (x: number) => [
      { x: 400, y: 100 },
      { x, y: 200 },
      { x, y: 350 },
      { x: x < 400 ? 390 : 410, y: 350 },
      { x: 400, y: 100 },
    ]
    const positions = {
      r1: [
        { x: 0, y: 100 },
        { x: 400, y: 100 },
      ],
      r2: [
        { x: 400, y: 100 },
        { x: 800, y: 100 },
      ],
      ...(left
        ? {
            out: [
              { x: 400, y: 100 },
              { x: 400, y: 100 },
            ],
          }
        : {}),
      again: loopAt(150),
      once: loopAt(650),
    }
    const { sizes } = layoutLabels(
      source({
        nodePositions: positions,
        nodeById: nodesById(both.nodes),
        graph: both,
        drawnInk: inkOf(positions),
      }),
    )
    expect(
      sizes
        .map(l => [l.text, l.x < 400])
        .sort((a, b) => (a[0]! < b[0]! ? -1 : 1)),
    ).toEqual([
      [again, true],
      [once, false],
    ])
  },
)

test('loops between the same two reference nodes over other nodes each write their own length', () => {
  const graph = loopGraph([
    offReference('a', 30_000),
    offReference('b', 88_000),
    offReference('c', 30_000),
  ])
  const other = offReference('d', 6000)
  const both = {
    nodes: [...graph.nodes, other],
    edges: [],
    paths: [...graph.paths, { name: 'HG002#2', nodeIds: ['r1', 'd', 'r2'] }],
  }
  const positions = {
    ...loopPositions,
    d: [
      { x: 200, y: 300 },
      { x: 400, y: 370 },
      { x: 600, y: 300 },
    ],
  }
  const { sizes } = layoutLabels(
    source({
      nodePositions: positions,
      nodeById: nodesById(both.nodes),
      graph: both,
      drawnInk: inkOf(positions),
    }),
  )
  expect(sizes.map(l => [l.node, l.text])).toEqual([
    ['b', 'adds 148 kb'],
    ['d', 'adds 6 kb'],
  ])
})

// sv-49 wrote "634 bp" over the knot where other nodes meet its loop, and
// sv-37 "216–283 bp" over a node on the reference line
test("a loop's length over another node's ink moves along its loop to a spot clear of it", () => {
  const graph = bigLoop()
  const positions = {
    ...loopPositions,
    x: [
      { x: 400, y: 60 },
      { x: 400, y: 140 },
    ],
  }
  const { sizes } = layoutLabels(
    source({
      nodePositions: positions,
      nodeById: nodesById(graph.nodes),
      graph,
      drawnInk: inkOf(positions),
    }),
  )
  // three 48ths of the loop's 800 px from its middle, the nearest clear of x
  expect(sizes.map(l => [l.text, l.y])).toEqual([['adds 148 kb', 100]])
  expect(sizes[0]!.x).toBeCloseTo(400 - (3 / 48) * 800)
  expect(400 - sizes[0]!.x).toBeGreaterThan(labelWidth('adds 148 kb') / 2)
})

test("labels.lengths.show false writes no loop's length, as it writes no node's", () => {
  const graph = bigLoop()
  const { sizes } = layoutLabels(
    source({
      nodePositions: loopPositions,
      nodeById: nodesById(graph.nodes),
      graph,
      drawnInk: inkOf(loopPositions),
      labels: { lengths: { show: false } },
    }),
  )
  expect(sizes).toEqual([])
})

// pantubemap's toxoplasma gene map wrote loop lengths over I and T
test("a loop's length keeps off a node's name, which is placed first", () => {
  const graph = bigLoop()
  const named = (on: boolean) =>
    layoutLabels(
      source({
        nodePositions: loopPositions,
        nodeById: nodesById(graph.nodes),
        graph,
        drawnInk: inkOf(loopPositions),
        named: on
          ? [{ node: 'b', text: 'I', bp: 1, spots: [{ x: 400, y: 100 }] }]
          : [],
      }),
    )
  expect(named(false).sizes.map(l => [l.x, l.y])).toEqual([[400, 100]])
  const { sizes, names } = named(true)
  expect(names).toEqual([{ node: 'b', text: 'I', x: 400, y: 100 }])
  expect(sizes).toHaveLength(1)
  const [{ x, y, text }] = sizes as [(typeof sizes)[0]]
  expect(
    overlaps(
      boxAt(x, y, labelWidth(text)),
      nameChipBox('I', { x: 400, y: 100 }),
    ),
  ).toBe(false)
})

const crossings = (spots: NodeSegment[]) =>
  Object.fromEntries(
    spots.map(({ x, y }, k) => [
      `x${k}`,
      [
        { x: x - 10, y: y - 10 },
        { x: x + 10, y: y + 10 },
      ],
    ]),
  )

// every spot along the loop that a length may take, each sixteenth of its
// 800 units up, across and down, a node crossing each
const everySpot = Array.from({ length: 15 }, (_, k) => {
  const along = (800 * (k + 1)) / 16
  return along <= 200
    ? { x: 200, y: 300 - along }
    : along <= 600
      ? { x: along, y: 100 }
      : { x: 600, y: along - 500 }
})

test("a loop's length with every spot along its loop over another node's ink is not written, and the key does not count it", () => {
  const graph = bigLoop()
  const positions = { ...loopPositions, ...crossings(everySpot) }
  const { sizes, unlabelled } = layoutLabels(
    source({
      nodePositions: positions,
      nodeById: nodesById(graph.nodes),
      graph,
      drawnInk: inkOf(positions),
    }),
  )
  expect(sizes).toEqual([])
  expect(unlabelled).toBeUndefined()
})

// sv-19 wrote "252 bp" over a skip and two crossing strokes
// GSTM1's 18 kb deletion, an arch over the reference it skips, said nothing
// of its size
const skipGraph = (bp: number, nodes: GraphNode[] = []) => ({
  nodes: [
    onReference('r1', 0, 2000),
    onReference('x', 2000, bp),
    onReference('r2', 2000 + bp, 2000),
    ...nodes,
  ],
  edges: [{ from: 'r1', to: 'r2' }],
  paths: [{ name: 'GRCh38', nodeIds: ['r1', 'x', 'r2'] }],
})
const skipPositions = {
  r1: [
    { x: 0, y: 300 },
    { x: 200, y: 300 },
  ],
  x: [
    { x: 200, y: 300 },
    { x: 600, y: 300 },
  ],
  r2: [
    { x: 600, y: 300 },
    { x: 800, y: 300 },
  ],
}
// an arch from r1's end to r2's start, halfway along at (400, 150)
const skipInk = (positions: Record<string, NodeSegment[]>): InkBatch => ({
  ...inkOf(positions),
  edgeCurves: [
    {
      curves: [
        {
          x0: 200,
          y0: 300,
          cx0: 200,
          cy0: 100,
          cx1: 600,
          cy1: 100,
          x1: 600,
          y1: 300,
        },
      ],
      mark: 'link',
      thickness: 1,
      color: 0,
      skip: true,
    },
  ],
  edgeCurveRuns: new Map([[0, { start: 0, count: 1 }]]),
})

test('a skip drawn as an arch writes the reference bp it leaves out at its middle, with how many haplotypes take it where that shows', () => {
  const graph = skipGraph(18_100)
  const sizes = (linkHaplotypes?: ReadonlyMap<number, number>) =>
    layoutLabels(
      source({
        nodePositions: skipPositions,
        nodeById: nodesById(graph.nodes),
        graph,
        drawnInk: skipInk(skipPositions),
        ...(linkHaplotypes ? { linkHaplotypes } : {}),
      }),
    ).sizes.map(l => [l.text, Math.round(l.x), Math.round(l.y)])
  expect(sizes()).toEqual([['skips 18.1 kb', 400, 150]])
  expect(sizes(new Map([[0, 137]]))).toEqual([
    ['skips 18.1 kb, 137 hap.', 400, 150],
  ])
})

// panbandage's KIV-2 kept a skip's "22.2 kb" with View → Node lengths off
test('a skip writes no bp where lengths are off, and how many haplotypes take it alone where that shows', () => {
  const graph = skipGraph(18_100)
  const sizes = (linkHaplotypes?: ReadonlyMap<number, number>) =>
    layoutLabels(
      source({
        nodePositions: skipPositions,
        nodeById: nodesById(graph.nodes),
        graph,
        drawnInk: skipInk(skipPositions),
        labels: { lengths: { show: false } },
        ...(linkHaplotypes ? { linkHaplotypes } : {}),
      }),
    ).sizes.map(l => l.text)
  expect(sizes()).toEqual([])
  expect(sizes(new Map([[0, 137]]))).toEqual(['137 hap.'])
})

test('of a skip and a node of the same bp crowding each other, the node keeps its length', () => {
  const graph = skipGraph(18_100, [offReference('n', 18_100)])
  const positions = {
    ...skipPositions,
    n: [
      { x: 300, y: 164 },
      { x: 500, y: 164 },
    ],
  }
  const { sizes } = layoutLabels(
    source({
      nodePositions: positions,
      nodeLengths: new Map([['n', 18_100]]),
      nodeById: nodesById(graph.nodes),
      graph,
      drawnInk: skipInk(positions),
    }),
  )
  expect(sizes.map(l => [l.key, l.text])).toEqual([['node:n', '18.1 kb']])
})

test("a loop's length keeps off a link that is not its loop's", () => {
  const graph = { ...bigLoop(), edges: [{ from: 'r1', to: 'r2' }] }
  const from = { x: 380, y: 40 }
  const to = { x: 420, y: 160 }
  const at = (links: BezierCurve[]) =>
    layoutLabels(
      source({
        nodePositions: loopPositions,
        nodeById: nodesById(graph.nodes),
        graph,
        drawnInk: inkOf(loopPositions, links),
      }),
    ).sizes
  const [alone] = at([])
  expect(meetsBox(from, to, chipBox(alone!), 1)).toBe(true)
  const [length] = at([straight(from, to)])
  expect(length?.text).toBe('adds 148 kb')
  expect(meetsBox(from, to, chipBox(length!), 1)).toBe(false)
})

// sv-26's "1.4–1.5 kb" left its loop for the nodes of the shorter loop the
// span names
test("a loop's length may cover the walks' loops drawn over it, whose lengths its span writes", () => {
  const graph = bigLoop()
  const both = {
    nodes: [...graph.nodes, offReference('c2', 9000)],
    edges: [],
    paths: [
      ...graph.paths,
      { name: 'HG002#2', nodeIds: ['r1', 'a', 'b', 'c2', 'r2'] },
    ],
  }
  const positions = {
    ...loopPositions,
    c2: [
      { x: 400, y: 60 },
      { x: 400, y: 140 },
    ],
  }
  const { sizes } = layoutLabels(
    source({
      nodePositions: positions,
      nodeById: nodesById(both.nodes),
      graph: both,
      drawnInk: inkOf(positions),
    }),
  )
  expect(sizes.map(l => [l.text, l.x, l.y])).toEqual([
    ['adds 127\u2013148 kb', 400, 100],
  ])
})

// sv-7 wrote "230 kb" over a curl at the foot of its own loop
test("a loop drawn back on itself under its length's box writes none, as only one stretch of its own stroke may run under the text", () => {
  const graph = bigLoop()
  const positions = {
    ...loopPositions,
    a: [
      { x: 200, y: 300 },
      { x: 200, y: 100 },
    ],
    b: [
      { x: 200, y: 100 },
      { x: 600, y: 100 },
      { x: 600, y: 108 },
      { x: 220, y: 108 },
    ],
    c: [
      { x: 220, y: 108 },
      { x: 220, y: 300 },
    ],
  }
  const { sizes } = layoutLabels(
    source({
      nodePositions: positions,
      nodeById: nodesById(graph.nodes),
      graph,
      drawnInk: inkOf(positions),
    }),
  )
  expect(sizes).toEqual([])
})

test('a loop writes no length without the drawing it would stand on', () => {
  const graph = bigLoop()
  const { sizes } = layoutLabels(
    source({
      nodePositions: loopPositions,
      nodeById: nodesById(graph.nodes),
      graph,
    }),
  )
  expect(sizes).toEqual([])
})

// a host that rebuilds its batch reads it again only for a drawing that
// places a length
test('a drawing with no length to place does not read the drawn ink', () => {
  const graph = {
    ...bigLoop(),
    paths: [{ name: 'GRCh38', nodeIds: ['r1', 'r2'] }],
  }
  let reads = 0
  const layoutWith = (g: typeof graph) =>
    layoutLabels({
      ...source({
        nodePositions: loopPositions,
        nodeById: nodesById(g.nodes),
        graph: g,
      }),
      get drawnInk() {
        reads++
        return inkOf(loopPositions)
      },
    })
  expect(layoutWith(graph).sizes).toEqual([])
  expect(reads).toBe(0)
  expect(layoutWith(bigLoop()).sizes.map(l => l.text)).toEqual(['adds 148 kb'])
  expect(reads).toBe(1)
})

// sv-16 at its fit wrote several "1 bp" lengths along the reference
test("a loop whose bp at the reference's px a bp comes to less than SMALL_SITE_PX writes no length, and writes it at the zoom where it comes to that", () => {
  const graph = loopGraph([
    offReference('a', 1),
    offReference('b', 1),
    offReference('c', 1),
  ])
  const at = (scale: number) =>
    layoutLabels(
      source({
        nodePositions: loopPositions,
        axisScale: { scaleX: scale, scaleY: scale },
        translateX: 400 - 400 * scale,
        translateY: 200 - 100 * scale,
        nodeById: nodesById(graph.nodes),
        graph,
        drawnInk: inkOf(loopPositions),
      }),
    ).sizes.map(l => l.text)
  // the reference's 4000 bp drawn 400 px long at scale 1, and the loop's 3 bp
  const comesTo = (SMALL_SITE_PX * 4000) / (3 * 400)
  expect(at(1)).toEqual([])
  expect(at(comesTo * 0.99)).toEqual([])
  expect(at(comesTo)).toEqual(['adds 3 bp'])
})

test('a folded node under a label moves it no more than no node there would', () => {
  const nodes = placeholders([116_000])
  const p0 = [
    { x: 200, y: 200 },
    { x: 400, y: 200 },
  ]
  const lengthWith = (more: Record<string, NodeSegment[]>, folded?: string) =>
    layoutLabels(
      source({
        nodePositions: { p0, ...more },
        nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
        nodeById: new Map(nodes.map(n => [n.id, n])),
        ...(folded ? { folded: new Set([folded]) } : {}),
      }),
    ).sizes[0]
  const alone = lengthWith({})
  expect(alone).toMatchObject({ x: 300, y: 200 })
  const a1 = [
    { x: 319, y: 192 },
    { x: 319, y: 208 },
  ]
  expect(lengthWith({ a1 })?.x).not.toBe(300)
  expect(lengthWith({ a1 }, 'a1')).toEqual(alone)

  const at = { x: 300, y: 100 }
  const bb = [
    { x: 100, y: 100 },
    { x: 500, y: 100 },
  ]
  const [gene] = layoutLabels(
    source({ genePins: [pin(at)], nodePositions: { bb } }),
  ).genes
  const onGene = {
    bb,
    a1: [
      { x: gene!.x - 4, y: gene!.y - 4 },
      { x: gene!.x + 4, y: gene!.y - 4 },
    ],
  }
  const [moved] = layoutLabels(
    source({ genePins: [pin(at)], nodePositions: onGene }),
  ).genes
  expect([moved?.x, moved?.y]).not.toEqual([gene?.x, gene?.y])
  const [kept] = layoutLabels(
    source({
      genePins: [pin(at)],
      nodePositions: onGene,
      folded: new Set(['a1']),
    }),
  ).genes
  expect([kept?.x, kept?.y]).toEqual([gene?.x, gene?.y])
})

test('a row label holds its space against a gene pin', () => {
  const at = { x: 20, y: 200 }
  const without = layoutLabels(source({ genePins: [pin(at)] }))
  expect(without.genes.map(l => l.text)).toEqual(['hemA'])
  const pinY = without.genes[0]!.y
  const layout = layoutLabels(
    source({
      genePins: [pin(at)],
      drawnRowLabels: [{ label: 'Rank 1', y: pinY - 4 }],
    }),
  )
  expect(layout.genes.map(l => l.y)).not.toContain(pinY)
})

// MHC class II lost HLA-DRB1's name under "2.7 kb ref → 0 bp–2.9 kb, 49
// alleles", placed first as the bubble's.
test("a gene name under a bubble name moves instead of vanishing, never to where its leader would pass under the bubble's", () => {
  const at = { x: 300, y: 100 }
  const without = layoutLabels(source({ genePins: [pin(at)] }))
  const pinY = without.genes[0]!.y
  const layout = layoutLabels(
    source({
      genePins: [pin(at)],
      bubbleHalos: [halo({ x: 300, y: pinY + 6 * 3.4 * 0.5 + 6 })],
    }),
  )
  expect(layout.bubbles.map(l => l.y)).toEqual([pinY])
  expect(layout.genes.map(l => l.text)).toEqual(['hemA'])
  const gene = layout.genes[0]!
  const bubbleChip = boxAt(layout.bubbles[0]!.x, pinY, layout.bubbles[0]!.w)
  const { x1, y1, x2, y2 } = geneLeader(gene, at, 6)
  expect(gene.y).not.toBe(pinY)
  expect(overlaps(boxAt(gene.x, gene.y, gene.w), bubbleChip)).toBe(false)
  expect(meetsBox({ x: x1, y: y1 }, { x: x2, y: y2 }, bubbleChip, 0)).toBe(
    false,
  )
})

// pggb's partial bubbles name only their allele, which an anchored layout
// draws a row below the reference.
test('on a row layout a bubble name goes above the top row', () => {
  const allele = { x: 300, y: 120 }
  const free = layoutLabels(source({ bubbleHalos: [halo(allele)] }))
  const rows = layoutLabels(
    source({
      bubbleHalos: [halo(allele)],
      drawnRowLabels: [
        { label: 'Reference (rank 0)', y: 100 },
        { label: 'Rank 1', y: 120 },
      ],
    }),
  )
  expect(rows.bubbles[0]!.y).toBe(free.bubbles[0]!.y - 20)
})

// A sample-row layout overflows downward, and scrolling it takes the top row
// off the pane; the band sticks to the top edge rather than following it out.
test('a scrolled row layout keeps its bubble names at the top edge', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({
    label: `row ${i}`,
    y: i * 20,
  }))
  const layout = layoutLabels(
    source({
      bubbleHalos: [halo({ x: 300, y: 400 })],
      drawnRowLabels: rows,
      translateY: -300,
    }),
  )
  expect(layout.bubbles.map(l => l.y)).toEqual([15])
})

test('the legend holds its own box, and no box when none is drawn', () => {
  const corner = {
    nodePositions: {
      s1: [
        { x: 700, y: 20 },
        { x: 790, y: 20 },
      ],
    },
    nodeLengths: new Map([['s1', 700]]),
  }
  expect(layoutLabels(source(corner)).sizes.map(l => l.text)).toEqual([
    '700 bp',
  ])
  expect(
    layoutLabels(source({ ...corner, legendSize: { width: 170, height: 40 } }))
      .sizes,
  ).toEqual([])
})

test("the key's column holds the pane's height under the key too", () => {
  const key = { legendSize: { width: 170, height: 40 } }
  const below = {
    nodePositions: {
      s1: [
        { x: 700, y: 380 },
        { x: 790, y: 380 },
      ],
    },
    nodeLengths: new Map([['s1', 700]]),
  }
  expect(layoutLabels(source(below)).sizes.map(l => l.text)).toEqual(['700 bp'])
  expect(layoutLabels(source({ ...below, ...key })).sizes).toEqual([])
})

test('a gene the cut carries only part of is labelled with its name alone, and its note says how much in its own unit', () => {
  const at = { x: 300, y: 200 }
  const lpa = {
    ...pin(at),
    gene: { ...pin(at).gene, name: 'LPA', start: 0, end: 132_800 },
    exonsByNode: [exonOn('bb', 290, 310, 200)],
    covered: 35_000 / 132_800,
  }
  expect(geneCoverageNote(lpa)).toBe('35 of 132.8 kb')
  expect(geneCoverageNote(pin(at))).toBeUndefined()
  expect(
    layoutLabels(source({ genePins: [lpa] })).genes.map(l => l.text),
  ).toEqual(['LPA'])
})

test('a gene the drawing holds only intron of is labelled with its name alone, and its note still says how much', () => {
  const at = { x: 300, y: 200 }
  const tai = {
    ...pin(at),
    gene: { ...pin(at).gene, name: 'tai', start: 0, end: 83_434 },
    covered: 50_000 / 83_434,
  }
  expect(geneCoverageNote(tai)).toBe('50 of 83.4 kb')
  expect(
    layoutLabels(source({ genePins: [tai] })).genes.map(l => l.text),
  ).toEqual(['tai'])
})

// A gene none of whose reference span is drawn is pinned where its walks run,
// and its sequence may be drawn there as shared nodes
test('a gene the drawing holds none of its reference span of is named alone', () => {
  const at = { x: 300, y: 200 }
  const elsewhere = { ...pin(at), covered: 0 }
  expect(
    layoutLabels(source({ genePins: [elsewhere] })).genes.map(l => l.text),
  ).toEqual([elsewhere.gene.name])
})

// 1.35 of PRKN's 1.38 Mb reads "1.4 of 1.4 Mb" at one decimal, but the
// drawing still lacks 2% of it
test('a gene the cut lacks part of says so in its note where its amounts read the same, and is labelled with its name alone', () => {
  const at = { x: 300, y: 200 }
  const prkn = {
    ...pin(at),
    gene: { ...pin(at).gene, name: 'PRKN', start: 0, end: 1_380_350 },
    exonsByNode: [exonOn('bb', 290, 310, 200)],
    covered: 1_352_000 / 1_380_350,
  }
  expect(geneCoverageNote(prkn)).toBe('1.35 of 1.38 Mb')
  expect(
    layoutLabels(source({ genePins: [prkn] })).genes.map(l => l.text),
  ).toEqual(['PRKN'])
})

// sv-31's window, 8.2 kb inside PRKN's 1.38 Mb, was labelled "PRKN · 0 of
// 1.4 Mb", and a pggb copy holding 3 bp of its 5.6 kb "0 of 5.6 kb"
test('a gene the cut holds a sliver of says how much in the unit of the sliver, never 0', () => {
  const at = { x: 300, y: 200 }
  const gene = (end: number, held: number) => ({
    ...pin(at),
    gene: { ...pin(at).gene, name: 'PRKN', start: 0, end },
    covered: held / end,
  })
  expect(geneCoverageNote(gene(1_380_350, 8231))).toBe('8.2 kb of 1.4 Mb')
  expect(geneCoverageNote(gene(5603, 3))).toBe('3 bp of 5.6 kb')
  expect(geneCoverageNote(gene(5603, 1000))).toBe('1 of 5.6 kb')
  expect(geneCoverageNote(gene(20_000_000, 19_000_000))).toBe('19 of 20 Mb')
  expect(geneCoverageNote(gene(1_380_350, 1_352_000))).toBe('1.35 of 1.38 Mb')
  expect(geneCoverageNote(gene(10, 9.75))).toBe('9 of 10 bp')
  expect(geneCoverageNote(gene(1_380_350, 1_360_000))).toBeUndefined()
})

// `pangenome/pggb_bubble_tier` labelled K12's IS5 node `oppA`: oppA's chip
// hangs under its pin on the backbone, which is the rank-1 row, where the IS5
// node lies, and oppA starts past the element.
// what a length's box must leave showing: each stroke 3 px either side of its
// line, as inkOf paints it, and each exon outline EXON_RIM_PX past that
const STROKE_HALF_PX = 3
const EXON_REACH_PX = STROKE_HALF_PX + EXON_RIM_PX

// every half px along a line, with how far along it lies
function samplesAlong(line: readonly NodeSegment[]) {
  const samples: { x: number; y: number; at: number }[] = []
  let walked = 0
  line.slice(1).forEach((b, k) => {
    const a = line[k]!
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const steps = Math.max(1, Math.ceil(length / 0.5))
    for (let i = 0; i <= steps; i++) {
      samples.push({
        x: a.x + ((b.x - a.x) * i) / steps,
        y: a.y + ((b.y - a.y) * i) / steps,
        at: walked + (length * i) / steps,
      })
    }
    walked += length
  })
  return { samples, walked }
}

const inBox = (
  p: { x: number; y: number },
  box: ReturnType<typeof chipBox>,
  by: number,
) =>
  p.x >= box.x0 - by &&
  p.x <= box.x1 + by &&
  p.y >= box.y0 - by &&
  p.y <= box.y1 + by

// the point halfway along a line
function middleOf(line: readonly NodeSegment[]) {
  const pieces = line.slice(1).map((b, k) => ({ a: line[k]!, b }))
  const lengths = pieces.map(({ a, b }) => Math.hypot(b.x - a.x, b.y - a.y))
  let left = lengths.reduce((sum, length) => sum + length, 0) / 2
  const k = lengths.findIndex(length => (left -= length) <= 0)
  const { a, b } = pieces[k]!
  const t = (lengths[k]! + left) / lengths[k]!
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}

// What each length placed breaks of its guarantee: its box covers the stroke
// of a node it does not name, its own or one whose middle lies within a line
// of its own's, or any exon outline; or its node does not run under it and on
// a line's height past it at both ends
function brokenLengths(
  sizes: GraphLabel[],
  positions: Record<string, NodeSegment[]>,
  exons: { nodeId: string; stretches: NodeSegment[][] }[],
) {
  return sizes.flatMap(label => {
    const box = chipBox(label)
    const own = middleOf(positions[label.node] ?? [])
    const names = (id: string) => {
      const middle = middleOf(positions[id] ?? [])
      return Math.hypot(middle.x - own.x, middle.y - own.y) < 16
    }
    const overNodes = Object.entries(positions)
      .filter(([id]) => !names(id))
      .filter(([, line]) =>
        samplesAlong(line).samples.some(p => inBox(p, box, STROKE_HALF_PX)),
      )
      .map(([id]) => `${label.text} covers ${id}`)
    const outlined = exons
      .filter(({ stretches }) =>
        stretches.some(stretch =>
          samplesAlong(stretch).samples.some(p => inBox(p, box, EXON_REACH_PX)),
        ),
      )
      .map(({ nodeId }) => `${label.text} covers an exon on ${nodeId}`)
    const { samples, walked } = samplesAlong(positions[label.node] ?? [])
    const under = samples.filter(p => inBox(p, box, 0))
    const first = under[0]?.at ?? 0
    const last = under.at(-1)?.at ?? walked
    const hides =
      under.length === 0 || first < 13 - 0.5 || walked - last < 13 - 0.5
        ? [`${label.text} hides ${label.node}`]
        : []
    return [...overNodes, ...outlined, ...hides]
  })
}

// a pin of a gene over `nodeIds` with these exons, named well off the pane
// unless `at` says where
function exonPin(
  exonsByNode: { nodeId: string; stretches: NodeSegment[][] }[],
  at: NodeSegment = { x: 4000, y: 4000 },
): GenePin {
  return {
    ...pin(at),
    exonsByNode: exonsByNode.map(e => ({ ...e, d: '' })),
    nodeIds: new Set(exonsByNode.map(e => e.nodeId)),
  }
}

// HPRC's C4 cut wrote "4.6 kb" over WHR1's exons and "20.7 kb" over
// CYP21A2's, and "3.6 kb" over a loop node drawn shorter than the words
test("a node's length moves along its node off its exons, and one drawn shorter than its length writes none", () => {
  const positions = {
    gene: [
      { x: 100, y: 200 },
      { x: 400, y: 200 },
    ],
    speck: [
      { x: 600, y: 200 },
      { x: 620, y: 200 },
    ],
  }
  const nodes = [
    onReference('gene', 0, 30_000),
    onReference('speck', 30_000, 3600),
  ]
  const exons = [
    {
      nodeId: 'gene',
      stretches: [
        [
          { x: 220, y: 200 },
          { x: 280, y: 200 },
        ],
      ],
    },
  ]
  const layout = (exonsOn: typeof exons) =>
    layoutLabels(
      source({
        nodePositions: positions,
        nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
        nodeById: nodesById(nodes),
        graph: {
          nodes,
          edges: [],
          paths: [{ name: 'GRCh38', nodeIds: ['gene', 'speck'] }],
        },
        drawnInk: inkOf(positions),
        genePins: [exonPin(exonsOn)],
      }),
    ).sizes
  const bare = layout([])
  expect(bare.map(l => [l.text, l.x, l.y])).toEqual([['30 kb', 250, 200]])
  const outlined = layout(exons)
  expect(outlined.map(l => [l.text, l.y])).toEqual([['30 kb', 200]])
  expect(outlined[0]!.x).not.toBe(250)
  expect(brokenLengths(bare, positions, [])).toEqual([])
  expect(brokenLengths(outlined, positions, exons)).toEqual([])
})

// a seeded stream of numbers in [0, 1)
function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// A drawing of a dozen nodes, some on the reference and some placeholders,
// each a line of up to three pieces anywhere on the pane, a third of them
// with an exon outlined along a stretch
function randomDrawing(random: () => number) {
  const positions: Record<string, NodeSegment[]> = {}
  const nodes: GraphNode[] = []
  const exons: { nodeId: string; stretches: NodeSegment[][] }[] = []
  for (let k = 0; k < 12; k++) {
    const id = `n${k}`
    const line = [{ x: 40 + random() * 720, y: 40 + random() * 320 }]
    const pieces = 1 + Math.floor(random() * 3)
    for (let i = 0; i < pieces; i++) {
      const from = line.at(-1)!
      const angle = random() * 2 * Math.PI
      const length = 10 + random() * 190
      line.push({
        x: from.x + Math.cos(angle) * length,
        y: from.y + Math.sin(angle) * length,
      })
    }
    positions[id] = line
    const bp = Math.round(500 + random() * 99_500)
    nodes.push(
      k < 4
        ? onReference(id, k * 100_000, bp)
        : k < 6
          ? { ...offReference(id, bp), placeholder: true }
          : offReference(id, bp),
    )
    if (random() < 1 / 3) {
      const piece = Math.floor(random() * pieces)
      const a = line[piece]!
      const b = line[piece + 1]!
      const t0 = random() * 0.7
      const t1 = t0 + 0.1 + random() * 0.2
      exons.push({
        nodeId: id,
        stretches: [
          [t0, t1].map(t => ({
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
          })),
        ],
      })
    }
  }
  return { positions, nodes, exons }
}

test("no length's box covers an exon outline or a node it does not name, and every length stands on its node, which runs on past it at both ends", () => {
  const random = seeded(20261120)
  const broken: string[] = []
  let along = 0
  for (let drawing = 0; drawing < 200; drawing++) {
    const { positions, nodes, exons } = randomDrawing(random)
    const { sizes } = layoutLabels(
      source({
        nodePositions: positions,
        nodeLengths: new Map(nodes.map(n => [n.id, n.length])),
        nodeById: nodesById(nodes),
        graph: {
          nodes,
          edges: [],
          paths: [
            { name: 'GRCh38', nodeIds: nodes.slice(0, 4).map(n => n.id) },
          ],
        },
        drawnInk: inkOf(positions),
        genePins: exons.length > 0 ? [exonPin(exons)] : [],
      }),
    )
    for (const fault of brokenLengths(sizes, positions, exons)) {
      broken.push(`drawing ${drawing}: ${fault}`)
    }
    along += sizes.length
  }
  expect(broken).toEqual([])
  expect(along).toBeGreaterThan(200)
})

test("a gene's name never covers a node the gene does not lie on, nor its own where an exon is outlined", () => {
  const at = { x: 300, y: 100 }
  const backbone = {
    bb: [
      { x: 0, y: 100 },
      { x: 800, y: 100 },
    ],
  }
  const free = layoutLabels(
    source({ genePins: [pin(at)], nodePositions: backbone }),
  )
  const pinY = free.genes[0]!.y
  const element = {
    is5: [
      { x: 250, y: pinY - 4 },
      { x: 350, y: pinY - 4 },
    ],
  }
  const layout = layoutLabels(
    source({
      genePins: [pin(at)],
      nodePositions: { ...backbone, ...element },
    }),
  )
  expect(layout.genes.map(l => l.text)).toEqual(['hemA'])
  expect(layout.genes[0]!.y).not.toBe(pinY)

  const own = layoutLabels(
    source({
      genePins: [{ ...pin(at), nodeIds: new Set(['bb', 'is5']) }],
      nodePositions: { ...backbone, ...element },
    }),
  )
  expect(own.genes.map(l => l.y)).toEqual([pinY])

  const outlined = layoutLabels(
    source({
      genePins: [
        {
          ...pin(at),
          nodeIds: new Set(['bb', 'is5']),
          exonsByNode: [exonOn('is5', 280, 320, pinY - 4)],
        },
      ],
      nodePositions: { ...backbone, ...element },
    }),
  )
  expect(outlined.genes.map(l => l.text)).toEqual(['hemA'])
  expect(outlined.genes[0]!.y).not.toBe(pinY)
})

// HPRC's KIV-2 cut lost its `LPA …` once the layout turned LPA's end node to
// run down from its pin. Every row under the pin, slid either way, crossed a
// SNP allele drawn beside that node, and placement never tried the free space above.
test("a gene's name goes above its pin when its node runs on under it", () => {
  const at = { x: 300, y: 100 }
  const nodePositions = {
    bb: [at, { x: 300, y: 300 }],
    snp: [
      { x: 304, y: 100 },
      { x: 304, y: 300 },
    ],
    alt: [
      { x: 296, y: 100 },
      { x: 296, y: 300 },
    ],
  }
  const [label] = layoutLabels(
    source({ genePins: [pin(at)], nodePositions }),
  ).genes
  expect(label!.y).toBeLessThan(at.y)
  expect(geneLeader(label!, at, 6)).toEqual({
    x1: label!.x,
    y1: label!.y + 4,
    x2: at.x,
    y2: at.y - 3,
  })
})

// GSTM1 under the reference clearance hung its alleles under the line, and
// GSTM2's name, stacking up from under its pin in the pane's lower half, sat
// on the reference line over its own exons
test("a gene's name whose spots below the line are taken goes above it, never over its exons", () => {
  const at = { x: 300, y: 300 }
  const alleles = Object.fromEntries(
    Array.from({ length: 41 }, (_, i) => [
      `al${i}`,
      [
        { x: 200 + i * 5, y: 313 },
        { x: 200 + i * 5, y: 340 },
      ],
    ]),
  )
  const nodePositions = {
    bb: [
      { x: 0, y: 300 },
      { x: 800, y: 300 },
    ],
    ...alleles,
  }
  const [label] = layoutLabels(
    source({
      genePins: [{ ...pin(at), exonsByNode: [exonOn('bb', 250, 350, 300)] }],
      nodePositions,
    }),
  ).genes
  expect(label!.text).toBe('hemA')
  expect(label!.y + LABEL_PAD).toBeLessThan(at.y - 3)
})

test("a gene's name with no free spot within its stack's reach is not drawn and is counted unnamed, highlighted or not, as a far leader would read as no gene's", () => {
  const at = { x: 300, y: 200 }
  const alleles = Object.fromEntries(
    Array.from({ length: 41 }, (_, i) => [
      `al${i}`,
      [
        { x: 200 + i * 5, y: 150 },
        { x: 200 + i * 5, y: 250 },
      ],
    ]),
  )
  const crowded = (pinnedGenes?: string[]) =>
    layoutLabels(
      source({
        genePins: [{ ...pin(at), exonsByNode: [exonOn('bb', 200, 400, 200)] }],
        nodePositions: {
          bb: [
            { x: 0, y: 200 },
            { x: 800, y: 200 },
          ],
          ...alleles,
        },
        highlighted: { genes: pinnedGenes },
      }),
    )
  const unpinned = crowded()
  expect(unpinned.genes).toEqual([])
  expect(unpinned.genesNamed).toEqual({ named: 0, of: 1, deeper: 0 })
  expect(crowded(['hemA']).genes).toEqual([])
})

// fly's Strn-Mlck threads said "2 of 3 genes named" in
// an uncrowded pane: the third gene's pin lay off the layout's end, past the
// pane, and no spot by the point the pane drew of it took its name
test('a gene the pane draws only past its pin, with no spot for its name, is not counted, and one it draws the pin of is', () => {
  const alleles = Object.fromEntries(
    Array.from({ length: 21 }, (_, i) => [
      `al${i}`,
      [
        { x: 700 + i * 5, y: 150 },
        { x: 700 + i * 5, y: 250 },
      ],
    ]),
  )
  const crowdedAt = (at: NodeSegment) =>
    layoutLabels(
      source({
        genePins: [{ ...pin(at), body: [{ nodeId: 'bb', from: 0.5, to: 1 }] }],
        nodePositions: {
          bb: [
            { x: 0, y: 200 },
            { x: 1000, y: 200 },
          ],
          ...alleles,
        },
      }),
    )
  const offPane = crowdedAt({ x: 900, y: 200 })
  expect(offPane.genes).toEqual([])
  expect(offPane.genesNamed).toEqual({ named: 0, of: 0, deeper: 0 })
  expect(crowdedAt({ x: 790, y: 200 }).genesNamed).toEqual({
    named: 0,
    of: 1,
    deeper: 0,
  })
})

// worm's glc-1 key kept a blank line under "exon" with every gene named, held
// for a count the labels might need; genesForDeeperZoom says before any name
// is placed whether the key needs that line
test('the genes only a deeper zoom names are known before any name is placed, and are none where every gene is named', () => {
  const nodePositions = {
    bb: [
      { x: 0, y: 100 },
      { x: 800, y: 100 },
    ],
  }
  const dense = source({
    genePins: Array.from({ length: 40 }, (_, i) => {
      const p = pin({ x: 20 + i * 10, y: 100 })
      return {
        ...p,
        gene: { ...p.gene, name: `gene${String(i).padStart(2, '0')}` },
      }
    }),
    nodePositions,
  })
  expect(genesForDeeperZoom(dense)).toBeGreaterThan(0)
  expect(genesForDeeperZoom(dense)).toBe(layoutLabels(dense).genesNamed!.deeper)
  const few = source({
    genePins: [pin({ x: 200, y: 100 }), pin({ x: 600, y: 100 })],
    nodePositions,
  })
  expect(genesForDeeperZoom(few)).toBe(0)
  expect(layoutLabels(few).genesNamed).toEqual({ named: 2, of: 2, deeper: 0 })
})

// The C. elegans tutorial's pha-1 sat on QX1211's thread where it leaves the
// other strains inside the gene: the thread runs through a folded site, and
// its ink lies off every node's line
const partingAt = { x: 300, y: 100 }
const partingPositions = {
  bb: [
    { x: 0, y: 100 },
    { x: 800, y: 100 },
  ],
  alt: [
    { x: 300, y: 100 },
    { x: 360, y: 100 },
  ],
}
const parting = [
  { x: 300, y: 104 },
  { x: 330, y: 126 },
  { x: 360, y: 104 },
]
const lane = (points: NodeSegment[], walk: number, thickness = 4) => ({
  points,
  mark: 'lane' as const,
  thickness,
  color: 0,
  walk,
})
const reference = (id: string, length: number, start = 0) => ({
  id,
  name: id,
  length,
  depth: 2,
  stable: { refName: 'chr1', start, rank: 0 },
})
const partingGraph = {
  nodes: [
    reference('bb', 1200),
    {
      ...reference('alt', 60, 300),
      stable: { refName: 'chr1', start: 300, rank: 1 },
    },
  ],
  paths: [],
  edges: [],
}
const partingInk: InkBatch = {
  nodeStrokes: [
    lane(partingPositions.bb, 0),
    lane(
      partingPositions.bb.map(p => ({ ...p, y: p.y + 4 })),
      1,
    ),
    lane(parting, 1),
  ],
  nodeStrokeRuns: new Map([
    ['bb', { start: 0, count: 2 }],
    ['alt', { start: 2, count: 1 }],
  ]),
  edgeCurves: [],
  edgeCurveRuns: new Map(),
}
const partingSource = (overrides: Partial<LabelLayoutSource> = {}) =>
  source({
    genePins: [pin(partingAt)],
    nodePositions: partingPositions,
    drawnInk: partingInk,
    graph: partingGraph,
    liftedWalks: ['ref', 'alt'],
    folded: new Set(['alt']),
    ...overrides,
  })

const geneChip = ({ text, x, y }: { text: string; x: number; y: number }) =>
  boxAt(x, y, labelWidth(text))

// whether a line of layout points, drawn `by` px each side and moved down
// `dy`, meets a box in screen px
const lineMeets = (
  line: NodeSegment[],
  box: ReturnType<typeof geneChip>,
  by: number,
  dy = 0,
) =>
  line
    .slice(1)
    .some((b, k) =>
      meetsBox(
        { x: line[k]!.x, y: line[k]!.y + dy },
        { x: b.x, y: b.y + dy },
        box,
        by,
      ),
    )

test("a gene's name keeps off every lifted walk's thread, and leads to its pin", () => {
  const [label] = layoutLabels(partingSource()).genes
  const chip = geneChip(label!)
  expect(label!.text).toBe('hemA')
  expect(partingInk.nodeStrokes.some(s => lineMeets(s.points, chip, 4))).toBe(
    false,
  )
  expect(geneLeader(label!, partingAt, 6)).toMatchObject({ x2: partingAt.x })
})

test("a gene's name on a pane with no spot clear of threads covers those running along its reference, not one parting from them", () => {
  const [label] = layoutLabels(
    partingSource({ canvasHeight: 44, translateY: -79 }),
  ).genes
  const chip = geneChip(label!)
  expect(label!.text).toBe('hemA')
  expect(lineMeets(parting, chip, 4, -79)).toBe(false)
  expect(lineMeets(partingPositions.bb, chip, 4, -79)).toBe(true)
})

// pggb's insH21 sat on the arch that skips it, which hid all of the
// arch but its ends; nothing was lifted, and only nodes and exons counted
test("a gene's name keeps off a skip's arch as off a node, and stands under its exon over a plain link", () => {
  const arch = {
    x0: 250,
    y0: 100,
    cx0: 270,
    cy0: 140,
    cx1: 330,
    cy1: 140,
    x1: 350,
    y1: 100,
  }
  const drawn = (skip: boolean): InkBatch => ({
    nodeStrokes: [
      {
        points: partingPositions.bb,
        mark: 'node',
        thickness: 3,
        color: 0,
      },
    ],
    nodeStrokeRuns: new Map([['bb', { start: 0, count: 1 }]]),
    edgeCurves: [
      {
        curves: [arch],
        mark: 'link',
        thickness: 1.5,
        color: 0,
        ...(skip && { skip, span: 100 }),
      },
    ],
    edgeCurveRuns: new Map([[0, { start: 0, count: 1 }]]),
  })
  const archLine = Array.from({ length: 33 }, (_, k) =>
    curvePointAt(arch, k / 32),
  )
  for (const skip of [true, false]) {
    const [label] = layoutLabels(
      source({
        genePins: [pin(partingAt)],
        nodePositions: { bb: partingPositions.bb },
        drawnInk: drawn(skip),
        graph: {
          nodes: [reference('bb', 1200)],
          paths: [],
          edges: [{ from: 'bb', to: 'bb' }],
        },
      }),
    ).genes
    expect(label!.text).toBe('hemA')
    expect(lineMeets(archLine, geneChip(label!), 1.5)).toBe(!skip)
    // over the reference where the arch is in the way, and straight either way
    expect(label!.y > 100).toBe(!skip)
    expect(label!.x).toBe(partingAt.x)
  }
})

// HPRC's HLA-DRB5 stacked straight over HLA-DRB4's name, every spot under the
// line taken by nodes, and its leader ran behind DRB4's chip, so it read as
// naming DRB4
test("a gene's name stands nowhere its leader would pass under another name, nor its chip over another's leader", () => {
  const line = (y: number, x0 = 0, x1 = 800) => [
    { x: x0, y },
    { x: x1, y },
  ]
  const nodePositions = {
    left: line(200, 0, 290),
    own: line(200, 290, 310),
    right: line(200, 310, 800),
    // nodes either side of the pins, so neither name slides beside the other
    westOfPin: [
      { x: 262, y: 120 },
      { x: 262, y: 197 },
    ],
    eastOfPin: [
      { x: 342, y: 120 },
      { x: 342, y: 197 },
    ],
    ...Object.fromEntries(
      Array.from({ length: 6 }, (_, k) => [`under${k}`, line(215 + 10 * k)]),
    ),
  }
  const named = (name: string, x: number, length: number) => {
    const p = pin({ x, y: 200 })
    return {
      ...p,
      nodeIds: new Set(['own']),
      gene: { ...p.gene, name, end: length },
    }
  }
  const { genes } = layoutLabels(
    source({
      genePins: [named('DRB4', 300, 2000), named('DRB5', 305, 1000)],
      nodePositions,
    }),
  )
  expect(genes[0]!.text).toBe('DRB4')
  const leaderOf = (g: (typeof genes)[number]) => {
    const { x1, y1, x2, y2 } = geneLeader(g, g.item.pin.at, 6)
    return [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ]
  }
  for (const a of genes) {
    for (const b of genes.filter(g => g !== a)) {
      expect(overlaps(geneChip(a), geneChip(b))).toBe(false)
      expect(lineMeets(leaderOf(a), geneChip(b), 0)).toBe(false)
    }
  }
})

// 300 genes 5 px apart on a bare reference line: names standing near their
// pins no longer spent the ration, and their leaders fanned across each other
test('a dense gene track on a bare line keeps its leaders from crossing each other', () => {
  const nodePositions = Object.fromEntries(
    Array.from({ length: 600 }, (_, i) => [
      `n${i}`,
      [
        { x: i * 2.5, y: 300 },
        { x: i * 2.5 + 2, y: 300 },
      ],
    ]),
  )
  const pins = Array.from({ length: 300 }, (_, k) => {
    const p = pin({ x: k * 5 + 2, y: 300 })
    return {
      ...p,
      nodeIds: new Set([`n${2 * k}`, `n${2 * k + 1}`]),
      gene: { ...p.gene, name: `g${k}` },
    }
  })
  const { genes } = layoutLabels(
    source({
      paneWidth: 1600,
      canvasHeight: 600,
      genePins: pins,
      nodePositions,
    }),
  )
  const leaders = genes.map(g => geneLeader(g, g.item.pin.at, 6))
  const side = (p: (typeof leaders)[number], x: number, y: number) =>
    (p.x2 - p.x1) * (y - p.y1) - (p.y2 - p.y1) * (x - p.x1)
  const crossed = leaders.flatMap((p, i) =>
    leaders
      .slice(i + 1)
      .filter(
        q =>
          side(p, q.x1, q.y1) * side(p, q.x2, q.y2) < 0 &&
          side(q, p.x1, p.y1) * side(q, p.x2, p.y2) < 0,
      ),
  )
  expect(genes.length).toBeGreaterThan(30)
  expect(crossed.length).toBeLessThanOrEqual(genes.length / 6)
})

// panbandage's LPA lost its name once a length's chip stood over its pin:
// every leader to the pin ended under that chip, and none was allowed
test("a gene's name stands where another name covers its pin, as any leader to the pin ends under it", () => {
  const at = { x: 300, y: 100 }
  const { bubbles, genes } = layoutLabels(
    source({
      genePins: [pin(at)],
      nodePositions: {
        bb: [
          { x: 0, y: 100 },
          { x: 800, y: 100 },
        ],
      },
      bubbleHalos: [halo({ x: 300, y: 104 + (6 * HALO_FACTOR) / 2 + 6 })],
      // on rows, a bubble's chip keeps its spot over the drawing
      drawnRowLabels: [{ y: 200, label: 'row' }],
    }),
  )
  const bubbleChip = boxAt(bubbles[0]!.x, bubbles[0]!.y, bubbles[0]!.w)
  expect(bubbleChip.y0 < at.y - 3 && bubbleChip.y1 > at.y + 3).toBe(true)
  expect(genes.map(g => g.text)).toEqual(['hemA'])
})

// Two bubbles of an array on a straight reference: the second chip stacked down
// onto the line, hiding the nodes it names
test("a force drawing's bubble chips stand clear of the reference line, above it or under", () => {
  const { bubbles } = layoutLabels(
    source({
      nodePositions: {
        bb: [
          { x: 0, y: 100 },
          { x: 800, y: 100 },
        ],
      },
      bubbleHalos: [halo({ x: 300, y: 100 }), halo({ x: 320, y: 100 })],
    }),
  )
  expect(bubbles).toHaveLength(2)
  for (const { x, y, w } of bubbles) {
    const { y0, y1 } = boxAt(x, y, w)
    expect(y1 <= 97 || y0 >= 103).toBe(true)
    expect(Math.abs(x - 300)).toBeLessThanOrEqual(80)
  }
})

// A dense gene track over a band of 39 lifted walks: every spot by a pin
// covers threads along the reference, so the names stand there, thinned as on
// a bare reference line, and none stands apart
test('a dense gene track over a wide band of threads names genes beside their pins, thinned, and none apart', () => {
  const lanes = Array.from({ length: 39 }, (_, k) =>
    lane(
      [
        { x: 0, y: 200 + 4 * (k - 19) },
        { x: 800, y: 200 + 4 * (k - 19) },
      ],
      k,
      2,
    ),
  )
  const pins = Array.from({ length: 80 }, (_, i) => {
    const p = pin({ x: 20 + i * 9.5, y: 200 })
    return {
      ...p,
      gene: { ...p.gene, name: `gene${String(i).padStart(2, '0')}` },
    }
  })
  const { genes } = layoutLabels(
    source({
      genePins: pins,
      nodePositions: {
        bb: [
          { x: 0, y: 200 },
          { x: 800, y: 200 },
        ],
      },
      drawnInk: {
        nodeStrokes: lanes,
        nodeStrokeRuns: new Map([['bb', { start: 0, count: lanes.length }]]),
        edgeCurves: [],
        edgeCurveRuns: new Map(),
      },
      graph: { nodes: [reference('bb', 1200)], paths: [], edges: [] },
      liftedWalks: lanes.map((_, k) => `w${k}`),
    }),
  )
  const standingApart = genes.filter(
    label =>
      Math.hypot(label.x - label.item.pin.at.x, label.y - label.item.pin.at.y) >
      80,
  )
  expect(genes.length).toBeGreaterThan(10)
  expect(standingApart).toEqual([])
  expect(genes.length).toBeLessThan(pins.length)
})

// 40 genes over 50 parallel nodes 7 px apart: every spot within reach of a
// pin lies on another node, where a name reads as that node's, so none is
// drawn, where once each stood on another node or far off on a leader
test('a gene track whose pins lie among other nodes on every side names none of them, and counts them all', () => {
  const nodePositions = Object.fromEntries(
    Array.from({ length: 50 }, (_, k) => [
      `n${k}`,
      [
        { x: 0, y: 20 + 7 * k },
        { x: 800, y: 20 + 7 * k },
      ],
    ]),
  )
  const pins = Array.from({ length: 40 }, (_, i) => {
    const p = pin({ x: 30 + i * 19, y: 20 + 7 * 25 })
    return {
      ...p,
      nodeIds: new Set(['n25']),
      gene: { ...p.gene, name: `gene${String(i).padStart(2, '0')}` },
    }
  })
  const { genes, genesNamed } = layoutLabels(
    source({ genePins: pins, nodePositions }),
  )
  expect(genes).toEqual([])
  expect(genesNamed).toEqual({ named: 0, of: 40, deeper: 0 })
})

// Lanes as GeometryBuilder offsets them: sb leaves the reference at v4, which
// dips under the gene's pin, and its lane there lies off every node's line
test("a gene's name keeps off lanes as the drawing builds them, the one parting under its pin too", () => {
  const graph = anchorGraph(
    gfaGraph(
      [
        'S\tv1\t*\tLN:i:400',
        'S\tv2\t*\tLN:i:400',
        'S\tv3\t*\tLN:i:400',
        'S\tv4\t*\tLN:i:300',
        'L\tv1\t+\tv2\t+\t0M',
        'L\tv2\t+\tv3\t+\t0M',
        'L\tv1\t+\tv4\t+\t0M',
        'L\tv4\t+\tv3\t+\t0M',
        'W\tref\t0\tchr\t0\t1200\t>v1>v2>v3',
        'W\tsa\t1\tc1\t0\t1200\t>v1>v2>v3',
        'W\tsb\t1\tc2\t0\t1100\t>v1>v4>v3',
      ].join('\n'),
    ),
    'ref',
  )
  const nodePositions = {
    'v1+': [
      { x: 0, y: 200 },
      { x: 300, y: 200 },
    ],
    'v2+': [
      { x: 300, y: 200 },
      { x: 500, y: 200 },
    ],
    'v3+': [
      { x: 500, y: 200 },
      { x: 800, y: 200 },
    ],
    'v4+': [
      { x: 300, y: 200 },
      { x: 400, y: 236 },
      { x: 500, y: 200 },
    ],
  }
  const walks = ['ref#0#chr', 'sa#1#c1', 'sb#1#c2']
  const spec = drawnSpec(graph, { walks: walks.map(name => ({ name })) })
  const highlight = walkLift(graph, spec)!
  const batch = buildGeometry({
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    highlight,
  })
  const refName = graph.nodes.find(n => n.id === 'v2+')!.stable!.refName
  const pins = pinsOn(
    graph,
    [
      {
        name: 'hemA',
        refName,
        start: 500,
        end: 700,
        strand: 1,
        exons: [],
      },
    ],
    nodePositions,
  )
  const [label] = layoutLabels(
    source({
      genePins: pins,
      nodePositions,
      graph,
      drawnInk: batch,
      liftedWalks: walks,
    }),
  ).genes
  const chip = geneChip(label!)
  expect(label!.text).toBe('hemA')
  expect(
    batch.nodeStrokes.some(
      s => s.walk !== undefined && lineMeets(s.points, chip, s.thickness),
    ),
  ).toBe(false)
})

// panbandage's E. coli example pinned some 350 names, each the others crowded
// out of its stack sent to the nearest free spot with a leader, and the graph
// went under them
test('a dense gene track names genes only beside their pins, as many as have room, and counts the rest', () => {
  const nodePositions = {
    bb: [
      { x: 0, y: 100 },
      { x: 800, y: 100 },
    ],
  }
  const pins = Array.from({ length: 40 }, (_, i) => {
    const p = pin({ x: 200 + i * 10, y: 100 })
    return {
      ...p,
      gene: { ...p.gene, name: `gene${String(i).padStart(2, '0')}` },
    }
  })
  const { genes, genesNamed } = layoutLabels(
    source({ genePins: pins, nodePositions }),
  )
  const reach = Math.hypot(
    labelWidth('gene00') / 2,
    6 + 18 + 2 * (11 + 2 * LABEL_PAD),
  )
  expect(genes.length).toBeGreaterThan(0)
  expect(genes.length).toBeLessThan(pins.length)
  expect(genesNamed).toMatchObject({ named: genes.length, of: pins.length })
  expect(genesNamed!.deeper).toBeGreaterThan(0)
  for (const label of genes) {
    const { x, y } = label.item.pin.at
    expect(Math.hypot(label.x - x, label.y - y)).toBeLessThanOrEqual(reach)
  }
})

test("names are ranked highlighted first, then by the exon bp the drawing holds, the gene's length, nearness to the cut's middle and its name, a whole-span exon counting none", () => {
  // a gene centred `off` bp from the cut's middle at 5000, its exons given
  // from its start
  const gene = (
    name: string,
    length: number,
    exons: [number, number][],
    { drawnShare = 1, off = 0 } = {},
  ) => {
    const p = pin({ x: 300, y: 100 })
    const start = 5000 + off - length / 2
    return {
      ...p,
      covered: drawnShare,
      gene: {
        ...p.gene,
        name,
        start,
        end: start + length,
        exons: exons.map(([a, b]) => ({ start: start + a, end: start + b })),
      },
    }
  }
  const pins = [
    gene('far', 4000, [[0, 3000]], { off: 3000 }),
    gene('nearby', 400, [[0, 10]], { off: 100 }),
    gene('unspliced', 9000, [[0, 9000]]),
    gene('short', 1000, [[0, 100]]),
    gene('b-tie', 2000, [[0, 300]]),
    gene('a-tie', 2000, [[0, 300]]),
    gene('half-drawn', 4000, [[0, 800]], { drawnShare: 0.5 }),
    gene('spliced', 4000, [
      [0, 200],
      [1000, 1400],
    ]),
    gene('searched', 500, [[0, 10]], { off: 4000 }),
    gene('middle-far', 1500, [[0, 50]], { off: 2000 }),
    gene('middle-near', 1500, [[0, 50]], { off: 10 }),
  ]
  const order = geneLabelCandidates(
    pins,
    p => p,
    6,
    () => false,
    () => 'none',
    { box: { x0: 0, x1: 800, y0: 0, y1: 400 }, positions: {} },
    [],
    {
      highlighted: g => g.name === 'searched',
      centre: refName => (refName === 'chr1' ? 5000 : undefined),
    },
  ).map(c => c.item.name)
  expect(order).toEqual([
    'searched',
    'far',
    'spliced',
    'half-drawn',
    'a-tie',
    'b-tie',
    'short',
    'middle-near',
    'middle-far',
    'nearby',
    'unspliced',
  ])
})

// A linear view's highlight over HLA-DRB5 names it however crowded its pin
test("a gene half or more under a host's highlighted region, or highlighted by name, is named first and whatever the crowd", () => {
  // a pane too narrow for the three names in full
  const at = { x: 60, y: 100 }
  const names = ['CFH', 'CFHR1', 'CFHR2']
  const pins = names.map((name, k) => ({
    ...pin(at),
    gene: { ...pin(at).gene, name, start: k * 100, end: k * 100 + 50 },
  }))
  const named = (highlighted?: Highlighted) =>
    layoutLabels(
      source({
        genePins: pins,
        paneWidth: 120,
        nodePositions: {
          bb: [
            { x: 0, y: 100 },
            { x: 800, y: 100 },
          ],
        },
        highlighted,
      }),
    ).genes.map(l => l.text)
  expect(named()).toEqual(['CFH +2'])
  expect(
    named({ regions: [{ refName: 'chr1', start: 200, end: 230 }] }),
  ).toEqual(['CFHR2 +2'])
  expect(named({ genes: ['CFHR1', 'CFHR2'] }).sort()).toEqual([
    'CFH, CFHR1',
    'CFHR2',
  ])
  expect(
    named({ regions: [{ refName: 'chr2', start: 200, end: 230 }] }),
  ).toEqual(['CFH +2'])
  expect(
    named({ regions: [{ refName: 'chr1', start: 200, end: 210 }] }),
  ).toEqual(['CFH +2'])
})

// Zooming in spreads the pins, and the ranking holds, so every name drawn
// stays drawn and only more are added
test('a gene track zoomed in keeps every name it drew, and only adds names', () => {
  const pins = Array.from({ length: 40 }, (_, i) => {
    const p = pin({ x: 200 + i * 10, y: 200 })
    return {
      ...p,
      gene: {
        ...p.gene,
        name: `gene${String(i).padStart(2, '0')}`,
        end: 1000 + ((i * 37) % 11) * 100,
        exons: [{ start: 0, end: 100 + ((i * 53) % 13) * 10 }],
      },
    }
  })
  const named = (scale: number) =>
    new Set(
      layoutLabels(
        source({
          genePins: pins,
          nodePositions: {
            bb: [
              { x: 0, y: 200 },
              { x: 800, y: 200 },
            ],
          },
          axisScale: { scaleX: scale, scaleY: scale },
          translateX: 400 - 400 * scale,
          translateY: 200 - 200 * scale,
        }),
      ).genes.map(g => g.text),
    )
  const onPane = (scale: number) => (name: string) => {
    const x = pins.find(p => p.gene.name === name)!.at.x
    const at = x * scale + 400 - 400 * scale
    // a name at the pane's edge moves in, and may take the place of one a
    // name's width from it
    return at > 80 && at < 720
  }
  const [near, nearer, nearest] = [named(1), named(2), named(4)]
  expect(near.size).toBeGreaterThan(0)
  expect([...near].filter(n => onPane(2)(n) && !nearer.has(n))).toEqual([])
  expect([...nearer].filter(n => onPane(4)(n) && !nearest.has(n))).toEqual([])
  expect(nearer.size).toBeGreaterThan(near.size)
})

// The plugin's CFH cut, 30 bp across a 1600 by 160 pane, pins CFH and CFHR1-4
// on one point at the pane's top. Five names on one point read as a pile, so
// they are one name, which no zoom would part, and a pane too narrow for it
// names the first ranked with a count of the rest, a highlighted one first
test('genes pinned on one point are one pile, each named in full, or the first ranked with a count of the rest where that fits nowhere', () => {
  const at = { x: 800, y: 10 }
  const nodePositions = {
    bb: [
      { x: 0, y: 10 },
      { x: 1600, y: 10 },
    ],
  }
  const names = ['CFH', 'CFHR1', 'CFHR2', 'CFHR3', 'CFHR4']
  const pins = names.map(name => ({
    ...pin(at),
    gene: { ...pin(at).gene, name },
  }))
  const onePoint = (pinnedGenes?: string[], paneWidth = 1600) =>
    layoutLabels(
      source({
        genePins: pins,
        nodePositions,
        paneWidth,
        translateX: paneWidth / 2 - at.x,
        canvasHeight: 160,
        highlighted: { genes: pinnedGenes },
      }),
    )
  const { genes, genesNamed } = onePoint()
  const whole = 'CFH, CFHR1, CFHR2, CFHR3, CFHR4'
  // the name a renderer sets in bold is the whole of it
  expect(genes.map(l => [l.text, l.item.name])).toEqual([[whole, whole]])
  expect(genesNamed).toEqual({ named: 5, of: 5, deeper: 0 })
  const narrow = onePoint(undefined, 180)
  expect(narrow.genes.map(l => [l.text, l.item.name])).toEqual([
    ['CFH +4', 'CFH'],
  ])
  expect(narrow.genesNamed).toEqual({ named: 5, of: 5, deeper: 0 })
  const searched = onePoint(['CFHR3'], 180)
  expect(searched.genes.map(l => l.text)).toEqual(['CFHR3 +4'])
  for (const label of searched.genes) {
    expect(geneLeader(label, { x: 90, y: 10 }, 6)).toMatchObject({ x2: 90 })
  }
})

// HPRC's chr7 at 10 Mb stood ACTB a chip's pads from RNF216, which their bold
// italic capitals fill, and a first-time reader took "ACTB RNF216" for one name
test('two names side by side in a row stand two characters apart, chip to chip, or in rows of their own', () => {
  const nodePositions = {
    bb: [
      { x: 0, y: 100 },
      { x: 800, y: 100 },
    ],
  }
  const named = (name: string, x: number) => ({
    ...pin({ x, y: 100 }),
    gene: { ...pin({ x, y: 100 }).gene, name },
  })
  for (const pinsApart of [24, 32, 40, 48]) {
    const { genes } = layoutLabels(
      source({
        genePins: [named('ACTB', 300), named('RNF216', 300 + pinsApart)],
        nodePositions,
      }),
    )
    expect(genes.map(l => l.text)).toEqual(['ACTB', 'RNF216'])
    const [a, b] = genes.map(l => boxAt(l.x, l.y, l.w))
    const oneRow = a!.y0 < b!.y1 && a!.y1 > b!.y0
    const chipsApart = Math.max(a!.x0, b!.x0) - Math.min(a!.x1, b!.x1)
    expect(oneRow ? chipsApart : Infinity).toBeGreaterThanOrEqual(
      2 * LABEL_CHAR_PX,
    )
  }
})

test("a gene's leader runs from the chip's top down to a pin above it, leaning where the chip slid", () => {
  expect(geneLeader({ x: 90, y: 130 }, { x: 100, y: 100 }, 6)).toEqual({
    x1: 90,
    y1: 117,
    x2: 100,
    y2: 103,
  })
})

// HLA-DRB5's leader at the MHC ran from its chip above the line down past its
// exon ring beside the pin, aimed at the off-reference node of DRB4 below it
test("a gene's leader ends on its exon outline, at the point nearest its chip", () => {
  const beside = exonPin([exonOn('drb5', 70, 90, 100)], { x: 100, y: 100 })
  const leaning = geneLeader(
    { x: 100, y: 70 },
    { x: 100, y: 100 },
    6,
    exonOutlinePieces(
      beside,
      p => p,
      () => 3,
    ),
  )
  expect(leaning).toMatchObject({ x2: 86, y2: 100 - 3 - EXON_RIM_PX })
  const screen = (p: { x: number; y: number }) => p
  const outlined = exonPin([exonOn('drb5', 80, 120, 100)], { x: 100, y: 100 })
  const outline = exonOutlinePieces(outlined, screen, () => 3)
  const leader = geneLeader({ x: 90, y: 130 }, { x: 100, y: 100 }, 6, outline)
  expect(leader).toEqual({ x1: 90, y1: 117, x2: 90, y2: 106 })
  expect(Math.hypot(leader.x2 - 90, leader.y2 - 100)).toBe(3 + EXON_RIM_PX)
  const above = geneLeader({ x: 140, y: 70 }, { x: 100, y: 100 }, 6, outline)
  expect(above).toMatchObject({ x2: 116, y2: 100 - 3 - EXON_RIM_PX })
  expect(
    exonOutlinePieces(outlined, screen, () => 3, undefined, new Set(['drb5'])),
  ).toEqual([])
})

// E. coli K12's mhpR and mhpA are 191 bp apart, and mhpR's name, slid right,
// had its leader end 10 px into mhpA's box
test("a gene's leader ends on its own box, not past its end on the next gene's", () => {
  const [mhpR, mhpA] = [
    [623, 658],
    [662, 766],
  ].map(([from, to]) =>
    exonPin([exonOn('bb', from!, to!, 100)], { x: (from! + to!) / 2, y: 100 }),
  )
  const box = (gene: GenePin) =>
    exonOutlinePieces(
      gene,
      p => p,
      () => 11,
    )
  for (const x of [600, 640, 692]) {
    const { x2, y2 } = geneLeader({ x, y: 70 }, mhpR!.at, 22, box(mhpR!))
    expect(x2).toBeGreaterThan(623)
    expect(x2).toBeLessThan(658)
    expect(y2).toBe(100 - 11 - EXON_RIM_PX)
    const [next] = box(mhpA!)
    expect(x2).toBeLessThan(next!.a.x)
  }
})

test("a gene's leader runs straight to a box of several pieces, over a joint of them too", () => {
  const outline = exonOutlinePieces(
    exonPin([exonOn('n1', 200, 250, 100), exonOn('n2', 252, 300, 100)], {
      x: 250,
      y: 100,
    }),
    p => p,
    () => 11,
  )
  for (const x of [240, 249, 253, 260]) {
    expect(geneLeader({ x, y: 70 }, { x: 250, y: 100 }, 22, outline).x2).toBe(x)
  }
})

test("a gene with no exon outline within a name's drop of its pin has its leader end at its pin's node", () => {
  const bare = exonPin([], { x: 100, y: 100 })
  const intronic = exonPin([exonOn('far', 140, 180, 100)], { x: 100, y: 100 })
  for (const unringed of [bare, intronic]) {
    expect(
      geneLeader(
        { x: 90, y: 130 },
        { x: 100, y: 100 },
        6,
        exonOutlinePieces(
          unringed,
          p => p,
          () => 3,
        ),
      ),
    ).toEqual({ x1: 90, y1: 117, x2: 100, y2: 103 })
  }
})

// AMY1C at the amylase locus sat a few px left of the key, which runs the
// pane's height there: every row under and over the pin reached into the key,
// and the name was dropped
test('a gene name next to the key slides clear of it rather than vanish', () => {
  const keyLeft = 800 - 2 * LEGEND_INSET_PX - 200
  const at = { x: keyLeft - 6, y: 100 }
  const nodePositions = { bb: [{ x: keyLeft - 60, y: 100 }, at] }
  const layout = layoutLabels(
    source({
      genePins: [pin(at)],
      nodePositions,
      legendSize: { width: 200, height: 400 },
    }),
  )
  const [label] = layout.genes
  expect(label).toBeDefined()
  expect(label!.x + label!.w / 2).toBeLessThanOrEqual(keyLeft)
  expect(geneLeader(label!, at, 6).x2).toBe(at.x)
})

// panbandage fits the drawing to the whole pane, so a pin can sit under the
// key's column, where every spot by it is reserved; rand-chr10-3 in the
// linear view pinned ANXA8 and FAM25G there, at the cut's end, and led both
// names under the key, FAM25G's across ANXA8's chip
test('a gene pinned under the key column is pinned where the pane shows it, and a gene the key hides is not named', () => {
  const keyLeft = 800 - 2 * LEGEND_INSET_PX - 200
  const at = { x: keyLeft + 100, y: 200 }
  const anxa8 = {
    ...pin(at),
    gene: { ...pin(at).gene, name: 'ANXA8', end: 2000 },
    body: [{ nodeId: 'bb', from: 0, to: 1 }],
  }
  const fam25g = {
    ...pin(at),
    gene: { ...pin(at).gene, name: 'FAM25G' },
    nodeIds: new Set(['end']),
    body: [{ nodeId: 'end', from: 0, to: 1 }],
  }
  const layout = layoutLabels(
    source({
      genePins: [anxa8, fam25g],
      nodePositions: {
        bb: [
          { x: keyLeft - 100, y: 200 },
          { x: keyLeft + 50, y: 200 },
        ],
        end: [
          { x: keyLeft + 50, y: 200 },
          { x: 780, y: 200 },
        ],
      },
      legendSize: { width: 200, height: 40 },
    }),
  )
  expect(layout.genes.map(l => [l.text, l.item.pin.at])).toEqual([
    ['ANXA8', { x: keyLeft, y: 200 }],
  ])
  const [label] = layout.genes
  expect(label!.x + label!.w / 2).toBeLessThanOrEqual(keyLeft)
})

// rand-chr18-1's view lies inside CELF4, whose middle is off the pane's
// left edge; its name was dropped
test('a gene whose pin is off the pane is named at the nearest point of it the pane shows', () => {
  const at = { x: -400, y: 200 }
  const celf4 = {
    ...pin(at),
    gene: { ...pin(at).gene, name: 'CELF4' },
    body: [{ nodeId: 'bb', from: 0, to: 1 }],
  }
  const layout = layoutLabels(
    source({
      genePins: [celf4],
      nodePositions: {
        bb: [
          { x: -700, y: 200 },
          { x: 300, y: 200 },
        ],
      },
    }),
  )
  expect(layout.genes.map(l => [l.text, l.item.pin.at])).toEqual([
    ['CELF4', { x: 0, y: 200 }],
  ])
})

// Pinned at the pane's left edge, rand-chr18-1's CELF4 read "CELF4 …", as
// did every gene pinned at an edge: a chip slid only whole steps of 8 px,
// short of the half of its width that brings it inside the pane
// chr22:42,115,000-42,140,000 at 17.5 bp a px: NDUFA6-DT, 42,089,000-42,125,460,
// has its middle left of the pane and two exons in it
test("a gene whose pin the pane does not show is named on an exon of its own it does show, not at the pane's edge", () => {
  const x = (bp: number) => (bp - 42_115_000) / 31.25
  const exon = (start: number, end: number, shared = false) => ({
    start,
    end,
    shared,
    at: { x: x((start + end) / 2), y: 200 },
    stretches: [
      [
        { x: x(start), y: 200 },
        { x: x(end), y: 200 },
      ],
    ],
  })
  const named = (drawnExons: NonNullable<GenePin['drawnExons']>) =>
    layoutLabels(
      source({
        genePins: [
          {
            ...pin({ x: x(42_107_230), y: 200 }),
            exonsByNode: drawnExons.map(e => ({
              nodeId: 'bb',
              d: '',
              stretches: e.stretches,
            })),
            drawnExons,
          },
        ],
        nodePositions: {
          bb: [
            { x: x(42_089_000), y: 200 },
            { x: 800, y: 200 },
          ],
        },
      }),
    ).genes[0]!.nearest!.x
  const out = exon(42_107_130, 42_107_330)
  const first = exon(42_124_030, 42_124_570)
  const last = exon(42_124_850, 42_125_460)
  expect(named([out, last, first])).toBeCloseTo(x(42_125_155))
  // the middle one of those in view, but by choice none another gene's is over
  const middle = exon(42_124_600, 42_124_700)
  expect(named([out, first, middle, last])).toBeCloseTo(x(42_124_650))
  expect(named([out, first, { ...middle, shared: true }, last])).toBeCloseTo(
    x(42_125_155),
  )
  // an exon the pane's edge runs through is named over the part in view
  expect(named([exon(42_111_875, 42_115_625)])).toBeCloseTo(10)
})

// chr1:25,290,000-25,294,000 lies in introns of RSRP1 and holds an exon of RHD
test('a gene with no exon of its own in view is not named beside the exon of another', () => {
  const rhd = {
    ...pin({ x: 300, y: 200 }),
    exonsByNode: [exonOn('bb', 280, 320, 200)],
  }
  const rsrp1 = {
    ...pin({ x: -900, y: 200 }),
    // the cut holds none of its exons either
    exonsByNode: [],
    body: [{ nodeId: 'bb', from: 0, to: 1 }],
    nodeIds: new Set(['bb']),
  }
  const names = (...genePins: GenePin[]) =>
    layoutLabels(
      source({
        genePins: genePins.map((p, i) => ({
          ...p,
          gene: {
            ...p.gene,
            name: ['RSRP1', 'RHD'][i]!,
            exons: [{ start: 0, end: 10 }],
          },
        })),
        nodePositions: {
          bb: [
            { x: -1000, y: 200 },
            { x: 800, y: 200 },
          ],
        },
      }),
    ).genes.map(g => g.text)
  expect(names(rsrp1, rhd)).toEqual(['RHD'])
  // alone in its intron it is named, as it says where the reader is
  expect(names(rsrp1)).toEqual(['RSRP1'])
})

test('a name pinned at the edge of the pane slides in clear of it, so it does not read as cut off', () => {
  const at = { x: 0, y: 200 }
  const celf4 = {
    ...pin(at),
    gene: { ...pin(at).gene, name: 'CELF4', end: 323_000 },
    exonsByNode: [exonOn('bb', 200, 210, 200)],
    covered: 71_800 / 323_000,
  }
  const [label] = layoutLabels(
    source({
      genePins: [celf4],
      nodePositions: {
        bb: [
          { x: 0, y: 200 },
          { x: 300, y: 200 },
        ],
      },
    }),
  ).genes
  expect(label?.text).toBe('CELF4')
  expect(label!.x - label!.w / 2).toBe(6)
})

test('a small variant stands as a tick above its nodes, with no chip', () => {
  const { bubbles, ticks } = layoutLabels(
    source({
      bubbleHalos: [
        halo({ x: 300, y: 200 }),
        halo({ x: 500, y: 200 }, true),
        halo({ x: 900, y: 200 }, true),
      ],
    }),
  )
  expect(bubbles.map(b => b.item.labelAt.x)).toEqual([300])
  expect(ticks.map(t => [t.x, t.y])).toEqual([[500, 200 - (6 * 3.4) / 2 - 2]])
})

test('bubble names on one spot stack, and a long one falls back to its kind', () => {
  const named = (label: string, x: number) => ({
    ...halo({ x, y: 200 }),
    label,
    members: label.length,
  })
  const { bubbles } = layoutLabels(
    source({
      bubbleHalos: [
        named('0 bp–22 kb superbubble, 1584 segments, 4 routes', 400),
        named('0 bp–11 kb superbubble, 1198 segments, 5 routes', 410),
        named('11–11 kb superbubble, 488 segments, 3 routes', 420),
      ],
    }),
  )
  expect(new Set(bubbles.map(b => b.y)).size).toBe(3)
  const tight = layoutLabels(
    source({
      paneWidth: 220,
      bubbleHalos: [
        named('0 bp–22 kb superbubble, 1584 segments, 4 routes', 110),
      ],
    }),
  )
  expect(tight.bubbles.map(b => b.text)).toEqual(['0 bp–22 kb superbubble'])
})

test('row labels past what an argument list holds lay out, the topmost row setting where bubble names go', () => {
  const rows = Array.from({ length: 200_000 }, (_, i) => ({
    label: `row ${i}`,
    y: 1000 + i,
  }))
  const layout = layoutLabels(
    source({
      drawnRowLabels: rows,
      bubbleHalos: [halo({ x: 300, y: 5000 })],
      canvasHeight: 2000,
    }),
  )
  expect(layout.bubbles.map(b => b.y)).toEqual(
    layoutLabels(
      source({
        drawnRowLabels: [rows[0]!],
        bubbleHalos: [halo({ x: 300, y: 5000 })],
        canvasHeight: 2000,
      }),
    ).bubbles.map(b => b.y),
  )
})

// A plain count, where vi.spyOn would keep every one of the hundreds of
// millions of calls a slow search makes
function withMapLookupsCounted<T>(run: () => T) {
  const get: (this: Map<unknown, unknown>, key: unknown) => unknown =
    // oxlint-disable-next-line typescript/unbound-method
    Map.prototype.get
  let lookups = 0
  // oxlint-disable-next-line no-extend-native
  Map.prototype.get = function (this: Map<unknown, unknown>, key: unknown) {
    lookups++
    return get.call(this, key)
  }
  try {
    const result = run()
    return { result, lookups }
  } finally {
    // oxlint-disable-next-line no-extend-native
    Map.prototype.get = get
  }
}

// HPRC's amylase cut under the force layout: 15,000 nodes a few layout units
// long along strands 10 px apart, fitted to a track at 0.02 px a unit, where
// no label by a node is clear of the next strand
test('the labels of a 15,000-node drawing fitted to a track lay out in under a million map lookups', () => {
  const kept = placeholders(Array.from({ length: 250 }, () => 3))
  const nodes = Array.from({ length: 15_000 }, (_, n) => {
    const strand = n % 10
    const step = Math.floor(n / 10)
    const x = 5000 + step * 40
    const y = 4000 + strand * 500 + 1000 * Math.sin(step / 200)
    return {
      id: step % 60 === 0 ? `p${(step / 60) * 10 + strand}` : `n${n}`,
      line: [
        { x, y },
        { x: x + 3, y },
      ],
    }
  })
  const genePins = Array.from({ length: 9 }, (_, g) => {
    const middle = nodes[(150 * g + 100) * 10 + 5]!
    return { ...pin(middle.line[0]!), nodeIds: new Set([middle.id]) }
  })
  const { result: layout, lookups } = withMapLookupsCounted(() =>
    layoutLabels(
      source({
        paneWidth: 1588,
        canvasHeight: 322,
        axisScale: { scaleX: 0.02, scaleY: 0.02 },
        translateX: 100,
        translateY: 20,
        legendSize: { width: 219, height: 290 },
        nodePositions: Object.fromEntries(nodes.map(n => [n.id, n.line])),
        nodeLengths: new Map(kept.map(n => [n.id, n.length])),
        nodeById: new Map(kept.map(n => [n.id, n])),
        genePins,
      }),
    ),
  )
  expect(layout.genesNamed).toEqual({
    named: layout.genes.length,
    of: 9,
    deeper: 0,
  })
  expect(layout.sizes).toEqual([])
  expect(layout.unlabelled?.count).toBe(250)
  expect(lookups).toBeLessThan(1_000_000)
})

// the rGFA segments track, a graph without walks, writes its reference's
// lengths as it always has
test("a graph without walks writes its reference nodes' lengths, and one with walks only the others'", () => {
  const nodes = [
    {
      id: 'r+',
      name: 'r',
      length: 539,
      depth: 1,
      stable: { refName: 'chr1', start: 0, rank: 0 },
    },
    {
      id: 'a+',
      name: 'a',
      length: 13,
      depth: 1,
      stable: { refName: 'HG1#1#c', start: 0, rank: 1 },
    },
  ]
  expect([...labelledNodeLengths({ nodes }).keys()]).toEqual(['r+', 'a+'])
  expect([
    ...labelledNodeLengths({
      nodes,
      paths: [{ name: 'HG1#1#c', nodeIds: ['a+'] }],
    }).keys(),
  ]).toEqual(['a+'])
})

const nodeName = (
  node: string,
  text: string,
  bp: number,
  spots: { x: number; y: number }[],
) => ({ node, text, bp, spots })

// pantubemap's toxoplasma gene map drew Kp's chip over J's name, their
// nodes' middles 2 px apart
test("a node's name with no free spot along its node stands beside its middle on a leader, clear of the longer node's name", () => {
  const { names } = layoutLabels(
    source({
      named: [
        nodeName('O', 'O', 100, [
          { x: 404, y: 203 },
          { x: 404, y: 190 },
          { x: 404, y: 216 },
        ]),
        nodeName('Kp', 'Kp', 500, [
          { x: 400, y: 200 },
          { x: 380, y: 200 },
          { x: 420, y: 200 },
        ]),
      ],
    }),
  )
  const [kp, o] = names
  expect(kp).toEqual({ node: 'Kp', text: 'Kp', x: 400, y: 200 })
  expect(o).toMatchObject({ node: 'O', text: 'O' })
  expect(overlaps(nameChipBox('O', o!), nameChipBox('Kp', kp!))).toBe(false)
  expect(Math.hypot(o!.x - 404, o!.y - 203)).toBeLessThan(60)
  expect(o!.leader).toMatchObject({ x2: 404 })
})

test("a node's name whose chip meets another's at its middle takes the next spot along its node", () => {
  const { names } = layoutLabels(
    source({
      named: [
        nodeName('A', 'A', 500, [
          { x: 400, y: 200 },
          { x: 400, y: 160 },
          { x: 400, y: 240 },
        ]),
        nodeName('B', 'B', 100, [
          { x: 410, y: 200 },
          { x: 410, y: 240 },
          { x: 410, y: 160 },
        ]),
      ],
    }),
  )
  expect(names).toEqual([
    { node: 'A', text: 'A', x: 400, y: 200 },
    { node: 'B', text: 'B', x: 410, y: 240 },
  ])
})

// whole HPRC chr8: the name of 8p23.1's rail lost its place to the lengths of
// reference nodes, none of which had room to be written
test("an inversion's rail is named where the reference nodes about it are longer in bp and too short on screen for their lengths", () => {
  const starts = [0, 40, 80, 100, 130]
  const lengths = [40, 40, 20, 30, 40]
  const id = (i: number) => `r${i}+`
  const nodes: GraphNode[] = starts.map((start, i) => ({
    id: id(i),
    name: `r${i}`,
    length: lengths[i]! * 1e6,
    depth: 1,
    stable: {
      refName: 'chr8',
      start: start * 1e6,
      rank: 0,
      strand: '+' as const,
    },
  }))
  const edges = [
    {
      from: id(1),
      to: id(2),
      fromStrand: '+' as const,
      toStrand: '-' as const,
    },
  ]
  const nodePositions = Object.fromEntries(
    starts.map((start, i) => [
      id(i),
      [
        { x: start, y: 100 },
        { x: start + lengths[i]!, y: 100 },
      ],
    ]),
  )
  const rail = { x0: 80, y0: 90, x1: 100, y1: 90 }
  const drawnInk = {
    nodeStrokes: [],
    edgeCurves: [
      {
        curves: [{ ...rail, cx0: 87, cy0: 90, cx1: 93, cy1: 90 }],
        mark: 'link',
        thickness: 1,
        color: 0,
        turn: true,
        turnArc: true,
      },
    ],
    edgeCurveRuns: new Map([[0, { start: 0, count: 1 }]]),
    nodeStrokeRuns: new Map(),
    arrows: [],
    arrowRuns: new Map(),
  } as unknown as LabelLayoutSource['drawnInk']
  const { sizes } = layoutLabels(
    source({
      graph: { nodes, edges, paths: undefined },
      nodeById: new Map(nodes.map(node => [node.id, node])),
      nodePositions,
      nodeLengths: new Map(nodes.map(node => [node.id, node.length])),
      drawnInk,
    }),
  )
  expect(sizes.map(size => size.text)).toContain('inversion')
})

test('a deletion that runs past the window writes what it skips where the host asks for that length alone', () => {
  const refNode = (i: number) => ({
    id: `r${i}+`,
    name: `r${i}`,
    length: 10_000,
    depth: 9,
    stable: { refName: 'chr', start: i * 10_000, rank: 0 },
  })
  const joined = (from: string, to: string) => ({
    from,
    to,
    fromStrand: '+' as const,
    toStrand: '+' as const,
  })
  const level = (from: number, to: number, y: number) => [
    { x: from, y },
    { x: to, y },
  ]
  const written = (given: Partial<LabelLayoutSource>) =>
    layoutLabels(
      source({
        graph: {
          nodes: [
            refNode(0),
            refNode(1),
            {
              id: 'skip+',
              name: 'skip',
              length: 0,
              depth: 2,
              replaces: { start: 10_000, end: 57_000 },
              continuesPastRead: 'end',
            },
          ],
          edges: [joined('r0+', 'r1+'), joined('r0+', 'skip+')],
        },
        nodePositions: {
          'r0+': level(100, 300, 200),
          'r1+': level(310, 700, 200),
          'skip+': level(320, 700, 160),
        },
        nodeLengths: new Map([['r1+', 10_000]]),
        ...given,
      }),
    ).sizes.map(label => label.text)
  expect(written({}).toSorted()).toEqual(['10 kb', 'skips 47 kb'])
  expect(written({ labelsNodeSizes: false })).toEqual([])
  expect(written({ labelsNodeSizes: false, labelsSkips: true })).toEqual([
    'skips 47 kb',
  ])
  expect(
    written({
      labelsNodeSizes: false,
      labelsSkips: true,
      labels: { lengths: { show: false } },
    }),
  ).toEqual([])
})
