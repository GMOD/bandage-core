import { polylinePointAt, polylineSlice } from '../layout/mergeRuns'

import type { NodeSegment, SiteLength } from '../types'
import type { NodeStroke } from './types'

interface Point {
  x: number
  y: number
}

// Where a collapsed site's band steps: from its start to its shortest length
// every carrying haplotype, and past each length those at least as long as the
// next, each stretch in bp from the site's start
export function siteSteps(lengths: readonly SiteLength[]) {
  let carried = lengths.reduce((sum, { longest }) => sum + longest, 0)
  let from = 0
  return lengths.flatMap(({ length, longest }) => {
    const step = { from, to: length, haplotypes: carried }
    carried -= longest
    from = length
    return step.to > step.from && step.haplotypes > 0 ? [step] : []
  })
}

export interface SiteInk {
  // each length the band's haplotypes have, in order
  lengths: readonly SiteLength[]
  // the bp the node's polyline stands for: the site's longest length
  longest: number
  segments: NodeSegment[]
  yToX: number
  worldPerScreenPx: number
  color: number
  // full width in css px of a stretch that this many haplotypes walk
  widthOf: (haplotypes: number) => number
  tickColor: number
}

const drawn = (points: readonly Point[], yToX: number) =>
  points.map(p => ({ x: p.x, y: p.y * yToX }))

const undrawn = (points: readonly Point[], yToX: number) =>
  points.map(p => ({ x: p.x, y: p.y / yToX }))

/**
 * A collapsed site as one band along its node's polyline, laid at the site's
 * longest length: at each point as thick as the haplotypes at least that
 * many bp long, and a tick across it at each length a haplotype has
 */
export function siteStrokes({
  lengths,
  longest,
  segments,
  yToX,
  worldPerScreenPx,
  color,
  widthOf,
  tickColor,
}: SiteInk): NodeStroke[] {
  const line = drawn(segments, yToX)
  const steps = siteSteps(lengths)
  const widest = steps.reduce(
    (most, step) => Math.max(most, widthOf(step.haplotypes)),
    0,
  )
  return line.length < 2 || longest <= 0
    ? []
    : [
        ...steps.map((step): NodeStroke => ({
          points: undrawn(
            polylineSlice(line, step.from / longest, step.to / longest),
            yToX,
          ),
          thickness: widthOf(step.haplotypes) / 2,
          color,
          step: step.haplotypes,
        })),
        ...lengths.map(({ length }): NodeStroke => {
          const at = Math.min(1, length / longest)
          const centre = polylinePointAt(line, at)
          const before = polylinePointAt(line, Math.max(0, at - 0.001))
          const after = polylinePointAt(line, Math.min(1, at + 0.001))
          const dx = after.x - before.x
          const dy = after.y - before.y
          const norm = Math.hypot(dx, dy) || 1
          const reach = (widest / 2 + 2) * worldPerScreenPx
          const nx = (-dy / norm) * reach
          const ny = (dx / norm) * reach
          return {
            points: undrawn(
              [
                { x: centre.x - nx, y: centre.y - ny },
                { x: centre.x + nx, y: centre.y + ny },
              ],
              yToX,
            ),
            thickness: 0.75,
            color: tickColor,
            tick: length,
          }
        }),
      ]
}
