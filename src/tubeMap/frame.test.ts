import fs from 'fs'
import path from 'path'

import { gfaGraph } from '../gfa/gfaTables'
import { tubeMapLayout, tubeMapReferenceLayout } from '../layout/tubeMapLayout'
import { anchorGraph } from '../pathAnchoring'
import { fitTransform } from '../pipeline'
import { axisScaleOf } from '../viewport'
import { tubeMapFrame, tubeMapNodeAt } from './frame'

const PGGB = fs.readFileSync(
  path.join(__dirname, '../../test_data/ecoli_pggb_subgraph.gfa'),
  'utf8',
)

function pggb() {
  return anchorGraph(gfaGraph(PGGB), 'NCTC86#1#chr')
}

const view = {
  scaleX: 2,
  translateX: 10,
  scaleY: 1,
  translateY: 5,
  usableHeight: 10_000,
}

test('own axis: an affine map with the stack starting at translateY', () => {
  const drawing = tubeMapLayout(pggb())!.tubeMap!
  const frame = tubeMapFrame(drawing, view)
  expect(frame.x(100)).toBe(210)
  expect(frame.y(drawing.yOffset)).toBe(5)
  expect(frame.yScale).toBe(1)
})

test('own axis squeezes a stack taller than the pane', () => {
  const drawing = tubeMapLayout(pggb())!.tubeMap!
  const { minY, maxY } = drawing.layout.bounds
  const frame = tubeMapFrame(drawing, {
    ...view,
    usableHeight: (maxY - minY) / 2,
  })
  expect(frame.yScale).toBeCloseTo(0.5)
})

// a chain of SNP bubbles hundreds of columns long, two paths through it
function wideGraph(sites: number) {
  const lines: string[] = []
  const ref: string[] = []
  const alt: string[] = []
  for (let i = 0; i < sites; i++) {
    lines.push(`S\tf${i}\tACGTACGTAC`, `S\tr${i}\tA`, `S\ta${i}\tG`)
    lines.push(`L\tf${i}\t+\tr${i}\t+\t0M`, `L\tf${i}\t+\ta${i}\t+\t0M`)
    if (i > 0) {
      lines.push(
        `L\tr${i - 1}\t+\tf${i}\t+\t0M`,
        `L\ta${i - 1}\t+\tf${i}\t+\t0M`,
      )
    }
    ref.push(`f${i}+`, `r${i}+`)
    alt.push(`f${i}+`, `a${i}+`)
  }
  const length = sites * 11
  lines.push(
    `P\tref#1#chr:0-${length}\t${ref.join(',')}\t*`,
    `P\talt#1#chr:0-${length}\t${alt.join(',')}\t*`,
  )
  return anchorGraph(gfaGraph(lines.join('\n')), 'ref#1#chr')
}

test('a wide own-axis map fits x to the pane and keeps its tubes in px', () => {
  const layout = tubeMapLayout(wideGraph(500))!
  const drawing = layout.tubeMap!
  const { minX, maxX, minY, maxY } = drawing.layout.bounds
  const bounds = { minX, minY, w: maxX - minX, h: maxY - minY }
  const fit = fitTransform(bounds, 800, 600, layout.pixelRows ?? false)!
  expect(bounds.w * fit.scale).toBeLessThanOrEqual(800)
  expect(bounds.w * fit.scale).toBeGreaterThan(700)
  const axis = axisScaleOf(fit.scale, layout.pixelRows ?? false)
  const frame = tubeMapFrame(drawing, {
    ...axis,
    translateX: fit.translateX,
    translateY: fit.translateY,
    usableHeight: 600,
  })
  expect(frame.yScale).toBe(1)
})

test('reference axis squeezes a stack taller than the track', () => {
  const drawing = tubeMapReferenceLayout(pggb())!.tubeMap!
  const { minY, maxY } = drawing.layout.bounds
  const frame = tubeMapFrame(drawing, {
    ...view,
    usableHeight: (maxY - minY) / 4,
  })
  expect(frame.yScale).toBeCloseTo(0.25)
  expect(frame.y(maxY) - frame.y(minY)).toBeCloseTo((maxY - minY) / 4)
})

test('a point inside a box hits its node, and empty space none', () => {
  const drawing = tubeMapLayout(pggb())!.tubeMap!
  const frame = tubeMapFrame(drawing, view)
  const node = Object.values(drawing.layout.nodes).find(n => n.order >= 0)!
  const sx = frame.x(node.x + node.pixelWidth / 2)
  const sy = frame.y(node.y + node.contentHeight / 2)
  expect(tubeMapNodeAt(drawing, frame, sx, sy)).toBe(node.name)
  expect(tubeMapNodeAt(drawing, frame, -1e6, -1e6)).toBeNull()
})

test("a point on a box's edge hits its node, where the box is as far outside its tubes as the layout draws it: further where nodes are a base per character", () => {
  const pads = (['log', 'identity'] as const).map(type => {
    const drawing = tubeMapLayout(pggb(), {
      nodes: { encoding: { width: { scale: { type } } } },
    })!.tubeMap!
    const frame = tubeMapFrame(drawing, view)
    // the top node of its column, with nothing over it
    const node = Object.values(drawing.layout.nodes)
      .filter(n => n.order >= 0)
      .reduce((top, n) => (n.y < top.y ? n : top))
    const sx = frame.x(node.x + node.pixelWidth / 2)
    const at = (px: number) =>
      tubeMapNodeAt(drawing, frame, sx, frame.y(node.y - px))
    expect(at(node.pad - 0.5)).toBe(node.name)
    expect(at(node.pad + 0.5)).toBeNull()
    return node.pad
  })
  expect(pads[1]).toBeGreaterThan(pads[0]!)
})
