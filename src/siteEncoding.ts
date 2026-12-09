import { isDepthLinear } from './grammar/channels'

import type { GraphSpec, ResolvedGraphSpec } from './grammar/spec'
import type { Graph } from './types'

// How a collapsed site's band is drawn, as the grammar's `sites.encoding`
// states it: each channel names the field of the site's haplotypes it shows.
//
// - `strokeWidth`: `reaching`, the haplotypes at least as long as each point
//   along the band, so it steps down to its longest length; or `haplotypes`,
//   all the site's haplotypes, one width laid at its longest group
// - `lightness`: `reaching`, pale past the shortest group of lengths, where
//   not every haplotype reaches
//
// Width and lightness are fold-time: they set the band's length and what a
// thread's hover says is not drawn. Ticks, `sites.ticks.show`, are draw-time.

export type SiteEncoding = NonNullable<
  NonNullable<GraphSpec['sites']>['encoding']
>

// a band as wide at each point as the haplotypes at least that long
export const STEPPED_SITE: SiteEncoding = { strokeWidth: { field: 'reaching' } }

// a band of one width, pale where not every haplotype reaches: what a band
// is where no width is stated
export const PLAIN_SITE: SiteEncoding = {
  strokeWidth: { field: 'haplotypes' },
  lightness: { field: 'reaching' },
}

// A stated site encoding as a fold draws it, each channel its own: the
// width's field, by haplotypes unset, and the lightness, by reaching unless
// stated null
export function siteEncodingOf(stated: SiteEncoding | undefined): SiteEncoding {
  return {
    strokeWidth: {
      field: stated?.strokeWidth?.field ?? PLAIN_SITE.strokeWidth?.field,
    },
    lightness: stated?.lightness === null ? null : PLAIN_SITE.lightness,
  }
}

// The site encoding a drawing draws: the fold's, with ticks where the spec
// shows them, and a width by `reaching` drawn as the plain band where node
// width, as resolved, does not count haplotypes, since a step in width would
// then mean nothing
export function drawnSiteEncoding(
  graph: Pick<Graph, 'threadFold'>,
  spec: ResolvedGraphSpec,
) {
  const folded = siteEncodingOf(graph.threadFold?.encoding)
  const counted =
    folded.strokeWidth?.field === 'haplotypes' ||
    isDepthLinear(spec.nodes?.encoding?.strokeWidth)
  return {
    ...folded,
    ...(counted ? {} : { strokeWidth: PLAIN_SITE.strokeWidth }),
    ticks: !!spec.sites?.ticks?.show,
  }
}

export type DrawnSite = ReturnType<typeof drawnSiteEncoding>
