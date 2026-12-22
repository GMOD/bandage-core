import fs from 'fs'
import path from 'path'

import { gfaGraph } from '../gfa/gfaTables'
import { tubeMapLayout } from '../layout/tubeMapLayout'
import { anchorGraph } from '../pathAnchoring'
import { referenceBoxes, rulerBoxes, tubeX } from './axis'
import { tubeMapGeneRows, tubeMapGenes } from './genes'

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
