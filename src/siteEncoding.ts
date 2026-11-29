import type { NodeWidth } from './nodeWidths'
import type { Graph } from './types'

// How a collapsed site's band is drawn, stated as a grammar of graphics states
// an encoding: each channel names the field of the site's haplotypes it shows.
//
// - `thickness`: `reaching`, the haplotypes at least as long as each point
//   along the band, so it steps down to its longest length; or `haplotypes`,
//   all the site's haplotypes, one thickness laid at its longest group
// - `lightness`: `reaching`, pale past the shortest group of lengths, where
//   not every haplotype reaches
// - `ticks`: `lengths`, a tick at each length, or under a plain band at each
//   group of lengths short of its end
//
// Thickness and lightness are fold-time: they set the band's length and what
// a thread's hover says is not drawn. Ticks are draw-time, so buildGeometry's
// own statement of them overrides the fold's without folding again. A value
// this module does not know reads as unset, as in walkEncoding.ts:
//
//   { "site": { "thickness": { "field": "haplotypes" },
//               "lightness": { "field": "reaching" } } }

export interface SiteEncoding {
  thickness: { field: 'reaching' | 'haplotypes' }
  lightness?: { field: 'reaching' }
  ticks?: { field: 'lengths' }
}

export interface GraphEncoding {
  site?: SiteEncoding
}

// a band as thick at each point as the haplotypes at least that long
export const STEPPED_SITE: SiteEncoding = { thickness: { field: 'reaching' } }

// a band of one thickness, pale where not every haplotype reaches: what a
// band is where no thickness is stated
export const PLAIN_SITE: SiteEncoding = {
  thickness: { field: 'haplotypes' },
  lightness: { field: 'reaching' },
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const fieldOf = (channel: unknown) =>
  isRecord(channel) ? channel.field : undefined

// A stated site encoding as one this module draws: each channel it knows,
// and the plain band's thickness and lightness where no thickness is stated
// or known
export function siteEncodingOf(stated: unknown): SiteEncoding {
  const site = isRecord(stated) ? stated : {}
  const thickness = fieldOf(site.thickness)
  const ticks: Pick<SiteEncoding, 'ticks'> =
    fieldOf(site.ticks) === 'lengths' ? { ticks: { field: 'lengths' } } : {}
  return thickness === 'reaching' || thickness === 'haplotypes'
    ? {
        thickness: { field: thickness },
        ...(fieldOf(site.lightness) === 'reaching'
          ? { lightness: { field: 'reaching' } }
          : {}),
        ...ticks,
      }
    : { ...PLAIN_SITE, ...ticks }
}

// The site encoding without its draw-time channels: what a fold reads
export function foldedSiteEncoding(site: SiteEncoding): SiteEncoding {
  const { ticks: _ticks, ...folded } = site
  return folded
}

// The site encoding a drawing draws: the fold's, with `stated` ticks in
// place of the fold's where a drawing states a site encoding, and thickness
// by `reaching` drawn as the plain band where node width, as drawn, does not
// count haplotypes, since a step in thickness would then mean nothing
export function drawnSiteEncoding(
  graph: Pick<Graph, 'threadFold'>,
  nodeWidth: NodeWidth,
  stated?: GraphEncoding,
): SiteEncoding {
  const folded = siteEncodingOf(graph.threadFold?.encoding?.site)
  const ticks = stated?.site ? siteEncodingOf(stated.site).ticks : folded.ticks
  const counted =
    folded.thickness.field === 'haplotypes' || nodeWidth === 'walks'
  return {
    ...(counted ? foldedSiteEncoding(folded) : PLAIN_SITE),
    ...(ticks ? { ticks } : {}),
  }
}
