import { pathOrigin } from '../pathAnchoring'
import { groupBy, pushTo } from '../util/groups'
import { weakMemo } from '../util/weakMemo'
import { boxX, referenceBoxes } from './axis'
import { PLAY_PX, crowdedAlphas } from './crowding'
import { lastAtMost } from './fold'

import type { TubeMapDrawing } from '../layout/tubeMapLayout'
import type { Graph } from '../types'
import type { ReferenceBox } from './axis'
import type { TubeMapFrame } from './draw'
import type { Deviation } from './fold'

// A folded variant on the tube of the walk that carries it, in tube
// coordinates. Placed by bp through the box that holds it, since tubemap-core
// may merge the folded nodes again and a box can stand for several.
interface DeviationMark {
  x0: number
  x1: number
  y: number
  height: number
}

// The box holding `bp` that this walk passes through; an insertion on a
// boundary between two boxes sits on whichever the walk visits
function boxAt(
  boxes: readonly ReferenceBox[],
  bp: number,
  visited: Map<number, number>,
) {
  const lo = lastAtMost(boxes, box => box.bp0, bp)
  return [boxes[lo], boxes[lo - 1]].find(
    box => box && visited.has(box.index) && box.bp0 <= bp && bp <= box.bp1,
  )
}

// A bundled path carries the variants of every walk it stands for; boxAt keeps
// those its own boxes hold
function deviationsByPath(graph: Graph, deviations: Map<string, Deviation[]>) {
  const byWalk = new Map<string, Deviation[]>()
  for (const [name, devs] of deviations) {
    for (const d of devs) {
      pushTo(byWalk, pathOrigin(name).name, d)
    }
  }
  const byPath = new Map<string, Deviation[]>()
  for (const path of graph.paths ?? []) {
    if (path.members) {
      const union = new Map<string, Deviation>()
      for (const d of path.members.flatMap(m => byWalk.get(m) ?? [])) {
        union.set(`${d.start}-${d.end}`, d)
      }
      byPath.set(path.name, [...union.values()])
    } else {
      byPath.set(path.name, deviations.get(path.name) ?? [])
    }
  }
  return byPath
}

export function deviationMarks(
  drawing: Pick<TubeMapDrawing, 'graph' | 'layout'>,
  deviations: Map<string, Deviation[]>,
) {
  const { graph, layout } = drawing
  const boxes = [...referenceBoxes(drawing).values()]
    .flat()
    .filter(box => !box.again)
    .sort((a, b) => a.bp0 - b.bp0)
  const byPath = deviationsByPath(graph, deviations)
  const marks: DeviationMark[] = []
  for (const track of layout.tracks) {
    const devs = track.name ? byPath.get(track.name) : undefined
    if (devs?.length) {
      // a walk that loops through a box twice marks its first pass
      const visited = new Map<number, number>()
      for (const segment of track.path) {
        if (
          segment.node !== null &&
          segment.y !== undefined &&
          !visited.has(segment.node)
        ) {
          visited.set(segment.node, segment.y)
        }
      }
      for (const d of devs) {
        const box = boxAt(boxes, d.start, visited)
        if (box) {
          marks.push({
            x0: boxX(box, d.start),
            x1: boxX(box, d.end),
            y: visited.get(box.index)!,
            height: track.width,
          })
        }
      }
    }
  }
  return marks
}

// Dark on light and light on dark, since the tubes themselves carry every hue
export function deviationInk(darkMode?: boolean, alpha = darkMode ? 0.9 : 0.8) {
  return darkMode ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`
}

const TICK_PX = 1
// A variant this wide is seen at this opacity, whatever is beside it
const WIDE_PX = 8
const WIDE_ALPHA = 0.35
// opacities apart, as one path fills all the ticks of each
const ALPHA_STEP = 0.05

const tubeMemo = weakMemo<readonly DeviationMark[], DeviationMark[][]>()

// The marks of each tube, left to right
function marksByTube(marks: readonly DeviationMark[]) {
  return tubeMemo(marks, [], () =>
    [...groupBy(marks, m => m.y).values()].map(tube =>
      tube.sort((a, b) => a.x0 - b.x0),
    ),
  )
}

interface Tick {
  mark: DeviationMark
  left: number
  right: number
  px: number
  ink: number
}

// One tube's ticks. One lying within a px of the tick before it adds nothing
// to see and is left out.
function ticksOf(tube: readonly DeviationMark[], x: TubeMapFrame['x']) {
  const ticks: Tick[] = []
  let last: Tick | undefined
  for (const mark of tube) {
    const left = x(mark.x0)
    const right = Math.max(x(mark.x1), left + TICK_PX)
    if (
      !last ||
      left >= last.left + TICK_PX - PLAY_PX ||
      right > last.right + TICK_PX + PLAY_PX
    ) {
      // a wide variant crowds its neighbours no more than a tick does
      last = { mark, left, right, px: left, ink: Math.min(right - left, 2) }
      ticks.push(last)
    }
  }
  return ticks
}

// A tick is `full` where it stands clear and faint in a crowd. The wider the
// variant the less either counts, since a block of ink is seen at less
function tickAlpha(widthPx: number, full: number, crowded: number) {
  const wide = Math.max(
    0,
    Math.min(1, (widthPx - TICK_PX) / (WIDE_PX - TICK_PX)),
  )
  return wide * WIDE_ALPHA + (1 - wide) * Math.min(full, crowded)
}

// Up to a step, less the play rounding in a pan needs to keep to one
const stepped = (alpha: number) =>
  Math.round(Math.ceil(alpha / ALPHA_STEP - PLAY_PX) * ALPHA_STEP * 100) / 100

// A tick at least a px wide across the tube, fainter where they crowd: at 80%
// black each, a haplotype's SNPs over the HLA genes made a black bar
export function drawDeviationMarks(
  ctx: CanvasRenderingContext2D,
  marks: readonly DeviationMark[],
  { x, y, width, darkMode }: TubeMapFrame,
) {
  const full = darkMode ? 0.9 : 0.8
  const byAlpha = new Map<number, Tick[]>()
  for (const tube of marksByTube(marks)) {
    const ticks = ticksOf(tube, x)
    const crowded = crowdedAlphas(ticks)
    ticks.forEach((tick, i) => {
      if (tick.right >= 0 && tick.left <= width) {
        const alpha = tickAlpha(tick.right - tick.left, full, crowded[i]!)
        pushTo(byAlpha, stepped(alpha), tick)
      }
    })
  }
  for (const [alpha, ticks] of byAlpha) {
    ctx.fillStyle = deviationInk(darkMode, alpha)
    ctx.beginPath()
    for (const { mark, left, right } of ticks) {
      const top = y(mark.y)
      ctx.rect(left, top, right - left, y(mark.y + mark.height) - top)
    }
    ctx.fill()
  }
}
