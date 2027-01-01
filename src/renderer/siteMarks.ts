import { polylinePointAt, polylineSlice } from '../layout/mergeRuns'
import { minOf } from '../util/minMax'
import { PAPER, mixAbgr, packAbgr } from './colorBits'

import type { GraphNode, NodeSegment, SiteGroup, SiteLength } from '../types'
import type { NodeStroke } from './types'

interface Point {
  x: number
  y: number
}

// how far a band's pale stretch is mixed from its ink toward the paper
export const PALE_MIX = 0.6

export const paleInk = (ink: number) => mixAbgr(ink, PAPER, PALE_MIX)

// a tick across a band or a lane at one length
export const SITE_TICK_COLOR = packAbgr(24, 24, 28, 255)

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

// Ticks across a band where they are asked for: the world units a css px is,
// so a tick reaches a fixed way past the band at any zoom
export interface BandTicks {
  worldPerScreenPx: number
}

interface BandLine {
  // the bp the node's polyline stands for
  longest: number
  segments: NodeSegment[]
  yToX: number
  color: number
  ticks?: BandTicks
}

export interface SiteInk extends BandLine {
  // each length the band's haplotypes have, in order
  lengths: readonly SiteLength[]
  // full width in css px of a stretch that this many haplotypes walk
  widthOf: (haplotypes: number) => number
}

export interface PlainSiteInk extends BandLine {
  groups: readonly SiteGroup[]
  // the bp of own sequence the haplotype with the least has where it has most
  shared: number
  // full width in css px of the band
  width: number
  // pale past the shortest group where the band has several
  lightness: boolean
}

export interface TickAt {
  // where along the line, 0 to 1
  at: number
  // the length it marks
  length: number
}

const drawn = (points: readonly Point[], yToX: number) =>
  points.map(p => ({ x: p.x, y: p.y * yToX }))

const undrawn = (points: readonly Point[], yToX: number) =>
  points.map(p => ({ x: p.x, y: p.y / yToX }))

/**
 * Ticks across a polyline of world points, each `reach` world units to
 * either side of it at its place along it; `group` where each marks a group
 * of lengths within the fold's threshold of it
 */
export function crossTicks(
  points: readonly Point[],
  ticks: readonly TickAt[],
  reach: number,
  yToX: number,
  group: boolean,
): NodeStroke[] {
  const line = drawn(points, yToX)
  return line.length < 2
    ? []
    : ticks.map(({ at, length }): NodeStroke => {
        const centre = polylinePointAt(line, at)
        const before = polylinePointAt(line, Math.max(0, at - 0.001))
        const after = polylinePointAt(line, Math.min(1, at + 0.001))
        const dx = after.x - before.x
        const dy = after.y - before.y
        const norm = Math.hypot(dx, dy) || 1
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
          mark: 'tick',
          thickness: 0.75,
          color: SITE_TICK_COLOR,
          tick: length,
          ...(group ? { group } : {}),
        }
      })
}

/**
 * A collapsed site as one band along its node's polyline, laid at the site's
 * longest length: at each point as thick as the haplotypes at least that
 * many bp long, and with `ticks` a tick across it at each length a haplotype
 * has
 */
export function siteStrokes({
  lengths,
  longest,
  segments,
  yToX,
  color,
  widthOf,
  ticks,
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
          mark: 'site',
          thickness: widthOf(step.haplotypes) / 2,
          color,
          band: true,
          step: step.haplotypes,
        })),
        ...(ticks
          ? crossTicks(
              segments,
              lengths.map(({ length }) => ({
                at: Math.min(1, length / longest),
                length,
              })),
              (widest / 2 + 2) * ticks.worldPerScreenPx,
              yToX,
              false,
            )
          : []),
      ]
}

// the least of the most own bp each haplotype through a band has there
export const sharedLength = ({
  alleleLengths = [],
}: Pick<GraphNode, 'alleleLengths'>) =>
  minOf(alleleLengths.flatMap(l => (l.longest > 0 ? [l.length] : [])))

/**
 * A collapsed site as one band of its whole width along its node's polyline,
 * laid at its longest group's length: solid to the length of the group
 * `shared` falls in, which every haplotype has to within the threshold, and
 * with `lightness` paler past it where a longer group follows; with `ticks`, a
 * tick at each group short of its end. A haplotype that passes the site twice
 * can have a short length and a long one, and has all of the band
 */
export function plainSiteStrokes({
  groups,
  shared,
  longest,
  segments,
  yToX,
  color,
  width,
  lightness,
  ticks,
}: PlainSiteInk): NodeStroke[] {
  const line = drawn(segments, yToX)
  const common = groups.findIndex(group => group.maxLength >= shared)
  const solid =
    lightness && common >= 0 && common < groups.length - 1
      ? Math.min(1, Math.max(0, groups[common]!.length / longest))
      : 1
  const stretch = (from: number, to: number, pale: boolean): NodeStroke => ({
    points: undrawn(polylineSlice(line, from, to), yToX),
    mark: 'site',
    thickness: width / 2,
    color: pale ? paleInk(color) : color,
    band: true,
    ...(pale ? { pale: color } : {}),
  })
  return line.length < 2 || longest <= 0
    ? []
    : [
        ...(solid > 0 ? [stretch(0, solid, false)] : []),
        ...(solid < 1 ? [stretch(solid, 1, true)] : []),
        ...(ticks
          ? crossTicks(
              segments,
              groups
                .filter(group => group.length < longest)
                .map(({ length }) => ({ at: length / longest, length })),
              (width / 2 + 2) * ticks.worldPerScreenPx,
              yToX,
              true,
            )
          : []),
      ]
}
