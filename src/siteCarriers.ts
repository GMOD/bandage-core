import { groupDigits } from './graphLabels'
import { regionLabel } from './hoverText'
import { panSNHaplotype } from './pansn'

import type { DepartureTable } from './gfa/graphTables'
import type { RepeatName } from './repeatName'
import type { SiteCarrier } from './types'

/**
 * Where each walk's own sequence off the reference lies on its contig and
 * where it leaves and rejoins the reference, in the columns of a cut's
 * departure table: the cut's own, or @gmod/gfa-tabix's `ownRuns` of a
 * window's runs
 */
export type OwnRows = Pick<
  DepartureTable,
  'names' | 'hapStarts' | 'ownBp' | 'missingBp' | 'leavePos' | 'rejoinPos'
> &
  Partial<Pick<DepartureTable, 'leaveReversed' | 'rejoinReversed'>>

const siteKey = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`

// The rows of own sequence the read holds whole, by the reference positions
// they leave and rejoin at, lower first
export function carriersBySite(rows: OwnRows) {
  const bySite = new Map<string, SiteCarrier[]>()
  rows.names.forEach((path, k) => {
    const bp = rows.ownBp[k]!
    if (rows.missingBp[k] === 0 && bp > 0) {
      const key = siteKey(rows.leavePos[k]!, rows.rejoinPos[k]!)
      const held = bySite.get(key) ?? []
      held.push({
        path,
        start: rows.hapStarts[k]!,
        bp,
        ...(rows.leaveReversed?.[k] && rows.rejoinReversed?.[k]
          ? { reversed: true as const }
          : {}),
      })
      bySite.set(key, held)
    }
  })
  return bySite
}

// The carriers of a site whose own sequence is of a length the node drawn
// there stands for; none where a breakpoint lies on or past an edge of the
// drawn reference, where a cut and its runs need not state the same rows
export const siteCarriers = (
  bySite: ReadonlyMap<string, readonly SiteCarrier[]>,
  site: { leaves: number; rejoins: number },
  lengths: { least: number; most: number },
  drawn: { start: number; end: number },
) =>
  site.leaves > drawn.start && site.rejoins < drawn.end
    ? (bySite.get(siteKey(site.leaves, site.rejoins)) ?? []).filter(
        carrier => carrier.bp >= lengths.least && carrier.bp <= lengths.most,
      )
    : []

const haplotypeOfPath = (path: string) => panSNHaplotype(path) ?? path

/**
 * The carrier a site's name is read from: of those whose haplotype has an
 * annotation and whose own sequence is at most `maxBp`, one of the length
 * most of them carry, the first by path name
 */
export function chipCarrier(
  carriers: readonly SiteCarrier[],
  hasHub: (haplotype: string) => boolean,
  maxBp: number,
) {
  const eligible = carriers.filter(
    carrier => carrier.bp <= maxBp && hasHub(haplotypeOfPath(carrier.path)),
  )
  const carrying = new Map<number, number>()
  for (const { bp } of eligible) {
    carrying.set(bp, (carrying.get(bp) ?? 0) + 1)
  }
  return [...eligible].sort(
    (a, b) =>
      carrying.get(b.bp)! - carrying.get(a.bp)! ||
      (a.path < b.path ? -1 : a.path > b.path ? 1 : 0),
  )[0]
}

/**
 * A named site's chip: the family and the haplotype it was read in, written
 * after the length the site's label states, which a range of carriers keeps
 */
export const siteChip = (carrier: SiteCarrier, name: RepeatName) =>
  `${name.family} · ${haplotypeOfPath(carrier.path)}`

/** What a named site's hover says of the name and where it was read */
export const siteNameLines = (
  carrier: SiteCarrier,
  name: RepeatName,
  assembly: string,
) => [
  `RepeatMasker: ${name.family}, ${name.className}`,
  `${groupDigits(name.bp)} of ${haplotypeOfPath(carrier.path)}'s ${groupDigits(name.of)} bp`,
  regionLabel({
    refName: carrier.path,
    start: carrier.start,
    end: carrier.start + carrier.bp,
  }),
  `Assembly ${assembly}`,
  'Other haplotypes here are not named',
]
