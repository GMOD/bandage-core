import { polylineSlice } from '../layout/mergeRuns'
import { mixAbgr, packAbgr } from './colorBits'

import type { NodeSegment, SiteGroup, SiteLength } from '../types'
import type { NodeStroke } from './types'

interface Point {
  x: number
  y: number
}

const PAPER = packAbgr(255, 255, 255, 255)
// how far a band's pale stretch is mixed from its ink toward the paper
export const PALE_MIX = 0.6

export const paleInk = (ink: number) => mixAbgr(ink, PAPER, PALE_MIX)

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

interface BandLine {
  // the bp the node's polyline stands for
  longest: number
  segments: NodeSegment[]
  yToX: number
  color: number
}

export interface SiteInk extends BandLine {
  // each length the band's haplotypes have, in order
  lengths: readonly SiteLength[]
  // full width in css px of a stretch that this many haplotypes walk
  widthOf: (haplotypes: number) => number
}

export interface PlainSiteInk extends BandLine {
  groups: readonly SiteGroup[]
  // full width in css px of the band
  width: number
}

const drawn = (points: readonly Point[], yToX: number) =>
  points.map(p => ({ x: p.x, y: p.y * yToX }))

const undrawn = (points: readonly Point[], yToX: number) =>
  points.map(p => ({ x: p.x, y: p.y / yToX }))

/**
 * A collapsed site as one band along its node's polyline, laid at the site's
 * longest length: at each point as thick as the haplotypes at least that
 * many bp long
 */
export function siteStrokes({
  lengths,
  longest,
  segments,
  yToX,
  color,
  widthOf,
}: SiteInk): NodeStroke[] {
  const line = drawn(segments, yToX)
  return line.length < 2 || longest <= 0
    ? []
    : siteSteps(lengths).map((step): NodeStroke => ({
        points: undrawn(
          polylineSlice(line, step.from / longest, step.to / longest),
          yToX,
        ),
        thickness: widthOf(step.haplotypes) / 2,
        color,
        band: true,
        step: step.haplotypes,
      }))
}

/**
 * A collapsed site as one band of its whole width along its node's polyline,
 * laid at its longest group's length: solid to its shortest group's length,
 * which every haplotype has to within the threshold, and paler past it where
 * it has several groups
 */
export function plainSiteStrokes({
  groups,
  longest,
  segments,
  yToX,
  color,
  width,
}: PlainSiteInk): NodeStroke[] {
  const line = drawn(segments, yToX)
  const solid =
    groups.length > 1
      ? Math.min(1, Math.max(0, groups[0]!.length / longest))
      : 1
  const stretch = (from: number, to: number, pale: boolean): NodeStroke => ({
    points: undrawn(polylineSlice(line, from, to), yToX),
    thickness: width / 2,
    color: pale ? paleInk(color) : color,
    band: true,
    ...(pale ? { pale } : {}),
  })
  return line.length < 2 || longest <= 0
    ? []
    : [
        ...(solid > 0 ? [stretch(0, solid, false)] : []),
        ...(solid < 1 ? [stretch(solid, 1, true)] : []),
      ]
}
