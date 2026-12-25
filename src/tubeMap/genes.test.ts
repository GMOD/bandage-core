import fs from 'fs'
import path from 'path'

import { gfaGraph } from '../gfa/gfaTables'
import { tubeMapLayout } from '../layout/tubeMapLayout'
import { anchorGraph } from '../pathAnchoring'
import { referenceBoxes, rulerBoxes, tubeX } from './axis'
import { drawTubeMapGenes, tubeMapGeneRows, tubeMapGenes } from './genes'

import type { GeneModel } from '../genes/genePins'
import type { ReferenceBoxes } from './axis'
import type { TubeMapGene } from './genes'

const GFA = fs.readFileSync(
  path.join(__dirname, '../../test_data/cactus/cactus_240_280.gfa'),
  'utf8',
)

function cactus() {
  const graph = anchorGraph(gfaGraph(GFA), 'ref')
  const byRefName = referenceBoxes(tubeMapLayout(graph)!.tubeMap!)
  return { byRefName, boxes: rulerBoxes(byRefName)! }
}

function gene(fields: Partial<GeneModel>): GeneModel {
  return {
    name: 'G',
    refName: 'ref',
    start: 0,
    end: 0,
    strand: 1,
    exons: [],
    ...fields,
  }
}

test('the reference boxes run left to right in bp and tube x', () => {
  const { boxes } = cactus()
  expect(boxes.length).toBeGreaterThan(10)
  for (let i = 1; i < boxes.length; i++) {
    expect(boxes[i]!.bp0).toBe(boxes[i - 1]!.bp1)
    expect(boxes[i]!.x0).toBeGreaterThanOrEqual(boxes[i - 1]!.x1)
  }
})

test('a bp maps into the box that holds it, linearly', () => {
  const { boxes } = cactus()
  const box = boxes.reduce((a, b) => (b.bp1 - b.bp0 > a.bp1 - a.bp0 ? b : a))
  const mid = (box.bp0 + box.bp1) / 2
  expect(tubeX(boxes, box.bp0)).toBe(box.x0)
  expect(tubeX(boxes, mid)).toBeCloseTo((box.x0 + box.x1) / 2)
  expect(tubeX(boxes, -10)).toBe(boxes[0]!.x0)
})

test('a gene takes its span and exons in tube x, clipped to the cut', () => {
  const { byRefName, boxes } = cactus()
  const end = boxes.at(-1)!.bp1
  const [g] = tubeMapGenes(byRefName, [
    gene({
      start: 20,
      end: end + 500,
      exons: [
        { start: 20, end: 40 },
        { start: end + 100, end: end + 200 },
      ],
    }),
  ])
  expect(g!.x0).toBe(tubeX(boxes, 20))
  expect(g!.x1).toBe(boxes.at(-1)!.x1)
  expect(g!.exons).toEqual([{ x0: tubeX(boxes, 20), x1: tubeX(boxes, 40) }])
})

// a reference whose walk takes b twice, the second time as `again` says
function repeated(again: string) {
  const steps = ['a+', 'b+', 'c+', again, 'd+']
  const links = steps
    .slice(1)
    .map((to, i) => [steps[i]!, to].map(s => `${s[0]}\t${s[1]}`).join('\t'))
  const lines = [
    ...['a', 'b', 'c', 'd'].map(id => `S\t${id}\t*\tLN:i:1000`),
    ...links.map(l => `L\t${l}\t0M`),
    `P\tref\t${steps.join(',')}\t*`,
    'L\ta\t+\td\t+\t0M',
    'P\talt\ta+,d+\t*',
  ]
  const graph = anchorGraph(gfaGraph(`${lines.join('\n')}\n`), 'ref')
  const drawing = tubeMapLayout(graph)!.tubeMap!
  const { layout } = drawing
  const at = (id: string, share: number) => {
    const { x, pixelWidth } = layout.nodes[layout.nodeMap.get(`${id}+`)!]!
    return x + share * pixelWidth
  }
  return { byRefName: referenceBoxes(drawing), at }
}

test("a gene on the reference's second pass over a node is on that node's box", () => {
  const { byRefName, at } = repeated('b+')
  const [first, second, across] = tubeMapGenes(byRefName, [
    gene({ start: 1100, end: 1900 }),
    gene({ start: 3100, end: 3900, exons: [{ start: 3100, end: 3500 }] }),
    gene({ start: 2500, end: 3500 }),
  ])
  expect(first!.x0).toBeCloseTo(at('b', 0.1))
  expect(second!.x0).toBeCloseTo(at('b', 0.1))
  expect(second!.x1).toBeCloseTo(at('b', 0.9))
  expect(second!.exons[0]!.x1).toBeCloseTo(at('b', 0.5))
  // from c back to b, so it lies over both
  expect(across!.x0).toBeCloseTo(at('b', 0))
  expect(across!.x1).toBeCloseTo(at('c', 1))
  expect(rulerBoxes(byRefName)!.map(b => b.bp0)).toEqual([0, 1000, 2000, 4000])
})

test('a gene on a pass that reads the node backwards runs right to left', () => {
  const { byRefName, at } = repeated('b-')
  const [g] = tubeMapGenes(byRefName, [gene({ start: 3000, end: 3250 })])
  expect(g!.x0).toBeCloseTo(at('b', 0.75))
  expect(g!.x1).toBeCloseTo(at('b', 1))
  expect(g!.reversed).toBe(true)
})

test('genes off the cut or on another contig are left out', () => {
  const { byRefName, boxes } = cactus()
  const end = boxes.at(-1)!.bp1
  expect(
    tubeMapGenes(byRefName, [
      gene({ start: end + 1, end: end + 10 }),
      gene({ refName: 'other', start: 0, end: 10 }),
    ]),
  ).toEqual([])
})

test('a gene takes the refName it equals, and a bare contig none', () => {
  const boxes = cactus().byRefName.get('ref')!
  const one = new Map([['GRCh38#0#chr6', boxes]])
  const two = new Map([...one, ['CHM13#0#chr6', boxes]])
  const lands = (refName: string, reference: ReferenceBoxes) =>
    tubeMapGenes(reference, [gene({ refName, end: 10 })]).length
  expect(lands('GRCh38#0#chr6', one)).toBe(1)
  expect(lands('chr6', one)).toBe(0)
  expect(lands('CHM13#0#chr6', one)).toBe(0)
  expect(lands('chr6', two)).toBe(0)
  expect(lands('CHM13#0#chr6', two)).toBe(1)
})

test('a span on a box boundary stays off the curves either side', () => {
  const { boxes } = cactus()
  const [a, b] = boxes
  expect(tubeX(boxes, a!.bp1)).toBe(b!.x0)
  expect(tubeX(boxes, a!.bp1, true)).toBe(a!.x1)
})

function span(x0: number, x1: number): TubeMapGene {
  return { gene: gene({}), x0, x1, exons: [] }
}

test('the genes need as many rows as overlap at one point, up to four', () => {
  expect(tubeMapGeneRows([])).toBe(0)
  expect(tubeMapGeneRows([span(0, 10), span(10, 20)])).toBe(1)
  expect(tubeMapGeneRows([span(0, 100), span(20, 30), span(25, 60)])).toBe(3)
  expect(tubeMapGeneRows(Array.from({ length: 6 }, () => span(0, 10)))).toBe(4)
})

interface Name {
  text: string
  x0: number
  x1: number
}

const CHAR_PX = 6

// Genes at `spans` drawn in one row, `pan` px along: the names written and how many lines
function drawnNames(spans: Record<string, [number, number]>, pan = 0) {
  const names: Name[] = []
  let lines = 0
  const ctx = {
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {
      lines++
    },
    fillRect: () => {},
    measureText: (text: string) => ({ width: text.length * CHAR_PX }),
    fillText: (text: string, x: number) => {
      const half = (text.length * CHAR_PX) / 2
      names.push({ text, x0: x - half, x1: x + half })
    },
  } as unknown as CanvasRenderingContext2D
  const genes = Object.entries(spans).map(([name, [x0, x1]]) => ({
    gene: gene({ name, strand: 0 }),
    x0,
    x1,
    exons: [],
  }))
  drawTubeMapGenes(
    ctx,
    genes,
    { x: x => x + pan, y: y => y, yScale: 1, width: 1200 },
    38,
  )
  return { names: names.toSorted((a, b) => a.x0 - b.x0), lines }
}

const apart = (names: readonly Name[]) =>
  names.every((name, i) => i === 0 || name.x0 > names[i - 1]!.x1)

// the amylase genes as a merged box of 57 kb draws them, on a log width
test('names of genes closer than their names slide apart, each still at its gene', () => {
  const { names, lines } = drawnNames({
    AMY2A: [213, 290],
    AMY1A: [294, 296],
    AMY1B: [299, 302],
    AMYP1: [302, 447],
  })
  expect(lines).toBe(4)
  expect(names.map(({ text }) => text)).toEqual([
    'AMY2A',
    'AMY1A',
    'AMY1B',
    'AMYP1',
  ])
  expect(apart(names)).toBe(true)
})

test('a name with no room at its gene is left out and the gene still drawn', () => {
  const { names, lines } = drawnNames(
    Object.fromEntries(
      Array.from({ length: 12 }, (_, i) => [
        `GENE${i}`,
        [500 + 3 * i, 502 + 3 * i],
      ]),
    ),
  )
  expect(lines).toBe(12)
  expect(names.length).toBeGreaterThan(0)
  expect(names.length).toBeLessThan(12)
  expect(apart(names)).toBe(true)
})

test('a name with room stays over the middle of its gene', () => {
  const { names } = drawnNames({ A: [100, 200], B: [300, 320] })
  expect(names.map(({ x0, x1 }) => (x0 + x1) / 2)).toEqual([150, 310])
})

test('a pane of thousands of genes places only the names that fit, at little cost each', () => {
  const spans = Object.fromEntries(
    Array.from({ length: 5000 }, (_, i) => [
      `G${i}`,
      [(i * 1200) / 5000, ((i + 0.9) * 1200) / 5000] as [number, number],
    ]),
  )
  const start = performance.now()
  const { names, lines } = drawnNames(spans)
  const took = performance.now() - start
  expect(lines).toBe(5000)
  expect(apart(names)).toBe(true)
  // the row holds about 36 names of 30 px, 8 px apart
  expect(names.length).toBeGreaterThan(25)
  // under 0.5 s on a busy machine, where placing the whole row again for each
  // name left out took 10 s
  expect(took).toBeLessThan(4000)
})

test('a pan changes no name in a crowded row of genes of one length', () => {
  const namesAt = (pan: number) =>
    drawnNames(
      Object.fromEntries(
        Array.from({ length: 100 }, (_, i) => [
          `G${i}`,
          [300 + 5 * i, 304 + 5 * i],
        ]),
      ),
      pan,
    ).names.map(({ text }) => text)
  const still = namesAt(0)
  expect(still.length).toBeLessThan(100)
  for (let pan = 0.37; pan < 100; pan += 0.37) {
    expect(namesAt(pan)).toEqual(still)
  }
})

test('the names of genes at the edge of the pane are whole', () => {
  const { names } = drawnNames({
    'ATP6V1G2-DDX39B': [-900, 12],
    LTA: [14, 20],
    TNF: [22, 30],
    NOTCH4: [1195, 2000],
  })
  expect(names.map(({ text }) => text)).toEqual(['ATP6V1G2-DDX39B', 'NOTCH4'])
  for (const { x0, x1 } of names) {
    expect(x0).toBeGreaterThanOrEqual(0)
    expect(x1).toBeLessThanOrEqual(1200)
  }
})
