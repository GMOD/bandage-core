import { hostedTables } from '../test_data/hosted/hostedTables'
import { laidOutGraph } from './figureData'
import { figureScene } from './figureScene'
import { layoutLabels } from './labelLayout'
import { maxOf, minOf } from './util/minMax'

import type { LabelLayoutSource } from './labelLayout'

// HPRC release 2 at RHD, chr1:25,255,001-25,345,000, laid out level for a pane
// 1,440 px wide: HG00099#1 skips 25,265,418-25,335,744, and HG01884#1 reads from
// 25,329,028 on past the read backwards. The pane is tall enough to hold the top
// of the 70.3 kb arch drawn at three times the width
const spec = {
  data: { region: 'GRCh38#0#chr1:25255000-25345000' },
  width: 1440,
}
const PANE = { paneWidth: 1440, canvasHeight: 1200 }

async function rhd(pxPerBp: number, lifted: readonly string[] = []) {
  const drawn = { ...spec, walks: lifted.map(name => ({ name })) }
  const { graph, layout } = await laidOutGraph(
    hostedTables('rhd-edge').tables,
    'rhd',
    drawn,
  )
  const xs = Object.values(layout.nodePositions).flatMap(l => l.map(p => p.x))
  const scale = (pxPerBp * 92_164) / (maxOf(xs) - minOf(xs))
  const axisScale = { scaleX: scale, scaleY: scale }
  const scene = figureScene(graph, layout, { spec: drawn })
  const batch = scene.geometry(scene.lift, axisScale)
  const xAt = (id: string, end: boolean) =>
    layout.nodePositions[id]!.at(end ? -1 : 0)!.x
  const foot = (bp: number) =>
    xAt(
      graph.nodes.find(n => n.stable?.start === bp && !n.stable.rank)!.id,
      false,
    )
  const at = (translateX: number) => {
    const source: LabelLayoutSource = {
      ...PANE,
      axisScale,
      translateX,
      translateY: 900,
      contigThickness: scene.paint.thickness,
      legendSize: { width: 0, height: 0 },
      drawnRowLabels: [],
      bubbleHalos: [],
      genePins: [],
      nodePositions: layout.nodePositions,
      labelsNodeSizes: lifted.length === 0,
      labelsSkips: true,
      nodeLengths: new Map(),
      nodeById: scene.nodeById,
      graph,
      drawnInk: batch,
      alleleDeletions: [],
      positionsVersion: 0,
      folded: batch.collapsed?.nodes,
    }
    const { sizes, edgeTips = [] } = layoutLabels(source)
    return {
      skip: sizes.find(l => l.text.endsWith('70.3 kb')),
      turn: sizes.find(l => l.text.startsWith('inversion')),
      turnLines: sizes
        .filter(l => l.key.startsWith('inversion'))
        .map(({ text, x, y }) => ({ text, x, y })),
      tips: edgeTips.map(tip => tip.points[1]),
      tipColors: edgeTips.map(tip => tip.color),
      feet: [25_265_418, 25_335_744].map(bp => foot(bp) * scale + translateX),
      turned: foot(25_329_028) * scale + translateX,
    }
  }
  return { at, skipAt: foot(25_265_418) * scale }
}

test('a skip whose foot is out of the pane has a tip at the edge and says all it skips, over the part in view', async () => {
  const { at, skipAt } = await rhd(1440 / 92_164)
  // whole on the pane it is an arch with its length alone
  const whole = at(0)
  expect(whole.skip?.text).toBe('70.3 kb')
  expect(whole.tips).toEqual([])
  // its left foot 300 px out of it
  const cut = at(-skipAt - 300)
  expect(cut.feet[0]).toBeCloseTo(-300)
  expect(cut.skip?.text).toBe('skips 70.3 kb')
  expect(cut.skip!.x).toBeCloseTo(cut.feet[1]! / 2, -1)
  expect(cut.tips).toHaveLength(1)
  expect(cut.tips[0]!.x).toBeLessThan(5)
})

test('with haplotypes lifted a skip says as much, its tip in the ink of the lane that takes it, or faded where none does', async () => {
  const [plain, taken, faded] = await Promise.all(
    [[], ['HG00099#1#JBHDWO010000005.1'], ['HG01884#1#CM086402.1']].map(
      async lifted => {
        const { at, skipAt } = await rhd(1440 / 92_164, lifted)
        expect(at(0).skip?.text).toBe('70.3 kb')
        const cut = at(-skipAt - 300)
        expect(cut.skip?.text).toBe('skips 70.3 kb')
        expect(cut.skip!.x).toBeCloseTo(cut.feet[1]! / 2, -1)
        expect(cut.tipColors).toHaveLength(1)
        return cut.tipColors[0]!
      },
    ),
  )
  const opacity = (color: number) => color >>> 24
  expect(taken).not.toBe(plain)
  expect(opacity(taken!)).toBe(255)
  expect(opacity(faded!)).toBeLessThan(opacity(plain!))
})

test('one that passes both sides of the pane has a tip at each, and its length between', async () => {
  const { at, skipAt } = await rhd((3 * 1440) / 92_164)
  const { skip, tips, feet } = at(-skipAt - 800)
  expect(feet[0]).toBeLessThan(0)
  expect(feet[1]).toBeGreaterThan(1440)
  expect(skip).toMatchObject({ text: 'skips 70.3 kb' })
  expect(skip!.x).toBeCloseTo(720)
  expect(tips.map(tip => Math.round(tip.x / 1440))).toEqual([0, 1])
})

test('nothing flickers or jumps as the view pans: a length and a tip move no more than the arch does', async () => {
  const { at, skipAt } = await rhd(1440 / 92_164)
  const steps = (points: readonly ({ x: number; y: number } | undefined)[]) =>
    points.slice(1).map((p, i) => {
      const before = points[i]!
      return Math.hypot(p!.x - before.x, p!.y - before.y)
    })
  // a px at a time as the left foot leaves, and as the arch grows shorter than
  // its length and the last of it leaves
  for (const [first, last] of [
    [-40, 120],
    [860, 1100],
  ] as const) {
    const frames = Array.from({ length: last - first }, (_, px) =>
      at(-skipAt - first - px),
    )
    const leaving = frames.map(({ tips }) => tips.length > 0)
    const [from, to] = [leaving.indexOf(true), leaving.lastIndexOf(true)]
    expect(from).toBeGreaterThanOrEqual(0)
    expect(leaving.slice(from, to + 1)).not.toContain(false)
    const seen = frames.slice(from, to + 1)
    expect(new Set(seen.map(({ skip }) => skip?.text))).toEqual(
      new Set(['skips 70.3 kb']),
    )
    expect(maxOf(steps(seen.map(({ skip }) => skip)))).toBeLessThan(4)
    expect(maxOf(steps(seen.map(({ tips }) => tips[0])))).toBeLessThan(4)
  }
})

test("an inversion's name stands over the part of its arrow in view", async () => {
  const { at } = await rhd(1440 / 92_164)
  const { turned } = at(0)
  // the arrow runs from 25,329,028 to the pane's edge
  for (const past of [0, 40, 80]) {
    const shift = 1440 - 260 - turned + past
    const { turn } = at(shift)
    const half = (turn!.text.length * 5.7 + 9) / 2
    expect(turn!.x - half).toBeGreaterThanOrEqual(turned + shift)
    expect(turn!.x + half).toBeLessThanOrEqual(1440)
  }
})

test("an inversion's count goes on a second line where the arrow in view has no room for it on the first", async () => {
  const { at } = await rhd(1440 / 92_164)
  const { turned } = at(0)
  const shown = (px: number) => at(1440 - px - turned).turnLines
  expect(shown(220).map(l => l.text)).toEqual(['inversion, 1 hap.'])
  const lines = shown(180)
  expect(lines.map(l => l.text)).toEqual(['inversion', '1 hap.'])
  expect(lines[0]!.x).toBe(lines[1]!.x)
  expect(lines[0]!.y).toBeLessThan(lines[1]!.y)
})
