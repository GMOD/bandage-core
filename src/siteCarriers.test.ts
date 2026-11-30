import { fragmentRuns, ownRuns } from '@gmod/gfa-tabix'

import { hostedTables } from '../test_data/hosted/hostedTables'
import svaHG00642 from '../test_data/repeats/sva-HG00642-2.json'
import { sizeLabelCandidates } from './graphLabels'
import { loadGraph } from './pipeline'
import { outLineAlignments, repeatName } from './repeatName'
import {
  carriersBySite,
  chipCarrier,
  siteCarriers,
  siteChip,
  siteNameLines,
} from './siteCarriers'
import { foldThreads } from './threadFold'
import { foldThreadRuns } from './threadFoldRuns'

import type { OwnRows } from './siteCarriers'
import type { Graph, SiteCarrier } from './types'

const ATTACH_BP = 65_536

interface Row {
  name: string
  start: number
  bp: number
  leave: number
  rejoin: number
  missing?: number
}

const rowsOf = (rows: readonly Row[]): OwnRows => ({
  names: rows.map(row => row.name),
  hapStarts: Float64Array.from(rows, row => row.start),
  ownBp: Float64Array.from(rows, row => row.bp),
  missingBp: Float64Array.from(rows, row => row.missing ?? 0),
  leavePos: Float64Array.from(rows, row => row.leave),
  rejoinPos: Float64Array.from(rows, row => row.rejoin),
})

// at the plain site 100 three carriers of 300 and 310 bp, a 1 bp run, and a
// row with bp the file lacks; one carrier, taken against the reference, of
// the site 100 to 250; and one of the site 100 to 400
const ROWS = rowsOf([
  { name: 'B#1#c', start: 5000, bp: 300, leave: 100, rejoin: 100 },
  { name: 'A#2#c', start: 7000, bp: 300, leave: 100, rejoin: 100 },
  { name: 'C#1#c', start: 9000, bp: 310, leave: 100, rejoin: 100 },
  { name: 'D#1#c', start: 4000, bp: 1, leave: 100, rejoin: 100 },
  {
    name: 'E#1#c',
    start: 3000,
    bp: 305,
    leave: 100,
    rejoin: 100,
    missing: 20,
  },
  { name: 'F#1#c', start: 6000, bp: 700, leave: 250, rejoin: 100 },
  { name: 'G#1#c', start: 8000, bp: 700, leave: 100, rejoin: 400 },
])

const everyHub = () => true

const DRAWN = { start: 0, end: 1000 }

describe('a site’s carriers', () => {
  const bySite = carriersBySite(ROWS)

  test('are the rows of own sequence at its breakpoints of a length the node draws, none with bp the file lacks', () => {
    expect(
      siteCarriers(
        bySite,
        { leaves: 100, rejoins: 100 },
        { least: 300, most: 310 },
        DRAWN,
      ),
    ).toEqual([
      { path: 'B#1#c', start: 5000, bp: 300 },
      { path: 'A#2#c', start: 7000, bp: 300 },
      { path: 'C#1#c', start: 9000, bp: 310 },
    ])
  })

  test('hold a carrier taken against the reference, which leaves past where it rejoins, and none of a site that shares one breakpoint', () => {
    expect(
      siteCarriers(
        bySite,
        { leaves: 100, rejoins: 250 },
        { least: 700, most: 700 },
        DRAWN,
      ),
    ).toEqual([{ path: 'F#1#c', start: 6000, bp: 700 }])
    expect(
      siteCarriers(
        bySite,
        { leaves: 100, rejoins: 400 },
        { least: 700, most: 700 },
        DRAWN,
      ),
    ).toEqual([{ path: 'G#1#c', start: 8000, bp: 700 }])
  })

  test('are none where a breakpoint lies on or past an edge of the drawn reference', () => {
    const lengths = { least: 300, most: 310 }
    const site = { leaves: 100, rejoins: 100 }
    expect(
      siteCarriers(bySite, site, lengths, { start: 100, end: 1000 }),
    ).toEqual([])
    expect(siteCarriers(bySite, site, lengths, { start: 0, end: 100 })).toEqual(
      [],
    )
    expect(
      siteCarriers(bySite, site, lengths, { start: 99, end: 101 }),
    ).toHaveLength(3)
  })

  test('name the most carried length, first by path name, among carriers with an annotation and within the attach limit', () => {
    const carriers = siteCarriers(
      bySite,
      { leaves: 100, rejoins: 100 },
      { least: 300, most: 310 },
      DRAWN,
    )
    expect(chipCarrier(carriers, everyHub, ATTACH_BP)).toEqual({
      path: 'A#2#c',
      start: 7000,
      bp: 300,
    })
    expect(
      chipCarrier(carriers, haplotype => haplotype !== 'A#2', ATTACH_BP),
    ).toEqual({ path: 'B#1#c', start: 5000, bp: 300 })
    expect(chipCarrier(carriers, () => false, ATTACH_BP)).toBeUndefined()
    expect(chipCarrier(carriers, everyHub, 299)).toBeUndefined()
  })

  test('of two lengths carried as often, name the first carrier by path name', () => {
    const tied: SiteCarrier[] = [
      { path: 'Z#1#c', start: 0, bp: 900 },
      { path: 'M#1#c', start: 0, bp: 400 },
      { path: 'K#2#c', start: 0, bp: 900 },
      { path: 'L#1#c', start: 0, bp: 400 },
    ]
    expect(chipCarrier(tied, everyHub, ATTACH_BP)?.path).toBe('K#2#c')
    expect(
      chipCarrier(tied, haplotype => haplotype !== 'K#2', ATTACH_BP)?.path,
    ).toBe('L#1#c')
  })
})

describe('a named site’s words', () => {
  const carrier = { path: svaHG00642.path, start: svaHG00642.start, bp: 2921 }
  const name = repeatName(
    outLineAlignments(svaHG00642.features) ?? [],
    svaHG00642.start,
    svaHG00642.end,
  ) ?? { family: '', className: '', bp: 0, of: 0 }

  test('the chip is the family and the haplotype it was read in', () => {
    expect(siteChip(carrier, name)).toBe('SVA_F · HG00642#2')
  })

  test('the hover says the family and class, how much of the stretch it covers, where and in which assembly it was read, and that no other haplotype is named', () => {
    expect(siteNameLines(carrier, name, 'GCA_042028155.1')).toEqual([
      'RepeatMasker: SVA_F, Retroposon/SVA',
      "2,521 of HG00642#2's 2,921 bp",
      'HG00642#2#CM086618.1:26,051,785-26,054,705',
      'Assembly GCA_042028155.1',
      'Other haplotypes here are not named',
    ])
  })
})

describe('a named node’s label', () => {
  const along = (px: number, lengthSpan?: { least: number; most: number }) =>
    sizeLabelCandidates({
      nodePositions: {
        n: [
          { x: 50, y: 100 },
          { x: 50 + px, y: 100 },
        ],
      },
      nodeLengths: new Map([['n', 2921]]),
      nodeNames: new Map([['n', 'SVA_F · HG00642#2']]),
      nodeById: new Map([['n', { lengthSpan }]]),
      axis: { scaleX: 1, scaleY: 1 },
      translateX: 0,
      translateY: 0,
      width: 1000,
      height: 200,
    })[0]?.along.map(spot => spot.label.text)

  test('tries the chip along the node before the length', () => {
    const texts = along(400) ?? []
    expect(texts[0]).toBe('2.9 kb · SVA_F · HG00642#2')
    expect(texts).toContain('2.9 kb')
  })

  test('is the length where the chip does not fit along the node', () => {
    expect(new Set(along(100))).toEqual(new Set(['2.9 kb']))
  })

  test('keeps the range of a site whose carriers differ in length', () => {
    const texts = along(500, { least: 2634, most: 2921 }) ?? []
    expect(texts[0]).toBe('2.6–2.9 kb · SVA_F · HG00642#2')
    expect(texts).toContain('2.6–2.9 kb')
  })
})

// Cuts of the hosted HPRC walk file for eight haplotypes at HLA class II and
// chr2:90,391,794-90,397,920, folded from the cut and from its runs
describe.each(['hla-ii-default', 'sv-mul-1k-10k'])(
  'the hosted cut %s',
  fixture => {
    const { refName, tables } = hostedTables(fixture)
    const runs = fragmentRuns(tables, refName, [])
    const carriersOf = (graph: Graph) =>
      Object.fromEntries(
        graph.nodes.flatMap(node =>
          node.site
            ? [
                [
                  `${node.site.leaves}:${node.site.rejoins} ${node.lengthSpan?.least ?? node.length}-${node.lengthSpan?.most ?? node.length}`,
                  node.carriers,
                ],
              ]
            : [],
        ),
      )

    test.each([236, 1000])(
      'folded at %d bp, each site’s node holds the carriers of its lengths, the same from the cut and from its runs',
      bp => {
        const cut = foldThreads(loadGraph(tables, fixture), bp)
        const fromRuns = foldThreadRuns(runs, bp, {
          name: fixture,
          ownRuns: ownRuns(runs),
        })
        const sites = cut.folded ? carriersOf(cut.graph) : {}
        const held = Object.values(sites).filter(c => (c?.length ?? 0) > 0)
        expect(held.length).toBeGreaterThan(0)
        expect(fromRuns.folded ? carriersOf(fromRuns.graph) : {}).toEqual(sites)
        for (const node of cut.folded ? cut.graph.nodes : []) {
          const least = node.lengthSpan?.least ?? node.length
          const most = node.lengthSpan?.most ?? node.length
          expect(
            (node.carriers ?? []).filter(c => c.bp < least || c.bp > most),
          ).toEqual([])
        }
      },
    )
  },
)
