import { departureTable } from '../gfa/departures'
import { loadGraph } from '../pipeline'
import { copyLines } from './copyNumbers'
import {
  geneEffect,
  genesTogether,
  insertedText,
  keepsGenes,
  unsettledGenes,
} from './geneEffect'
import { haplotypeGenes } from './haplotypeGenes'
import {
  haplotypeStructuresSvg,
  structureVariantText,
} from './haplotypeStructuresSvg'
import { haplotypeStructures, netBp, widerRegion } from './structures'

import type { GeneModel } from '../genes/genePins'
import type { Departure } from '../gfa/departures'
import type { PathEnd } from '../gfa/walkRuns'
import type { HaplotypeGenes } from './haplotypeGenes'
import type { StructureVariant } from './structures'

const BP = 4000

// Walks over segments of 4 kb or as `lengths` has them, the first the
// reference, each a haplotype of its own or a contig and start of one as `named`
// has it
function graphOf(
  walks: readonly string[],
  lengths: Record<string, number> = {},
  named: readonly (readonly [name: string, start: number])[] = [],
) {
  const steps = walks.map(walk => walk.match(/[<>]\w/g)!)
  const ids = [...new Set(steps.flat().map(step => step[1]!))]
  const lengthOf = (id: string) => lengths[id] ?? BP
  const links = new Set(
    steps.flatMap(walk =>
      walk.slice(1).map((step, i) => {
        const said = (s: string) => `${s[1]}\t${s.startsWith('>') ? '+' : '-'}`
        return `L\t${said(walk[i]!)}\t${said(step)}\t0M`
      }),
    ),
  )
  const gfa = [
    'H\tVN:Z:1.1',
    ...ids.map(id => `S\t${id}\t*\tLN:i:${lengthOf(id)}`),
    ...links,
    ...steps.map((walk, i) => {
      const bp = walk.reduce((sum, step) => sum + lengthOf(step[1]!), 0)
      const [name, start] = named[i] ?? [i === 0 ? 'REF' : `S${i}`, 0]
      return `W\t${name}\t0\tchr1\t${start}\t${start + bp}\t${walk.join('')}`
    }),
  ].join('\n')
  return loadGraph(gfa, 'toy', { referencePath: 'REF#0#chr1' })
}
const structuresOf = (
  walks: readonly string[],
  lengths?: Record<string, number>,
  named?: Parameters<typeof graphOf>[2],
) => haplotypeStructures(graphOf(walks, lengths, named), 1000)!

const words = (s: ReturnType<typeof structuresOf>) =>
  s.variants.map(v => `${v.kind} ${v.start}-${v.end} ${v.haplotypes}`)

const REF = '>a>b>c>d>e>f'

test('each variant once with who carries it, and each combination once', () => {
  const s = structuresOf([
    REF,
    REF,
    '>a>d>e>f',
    '>a>d>e>f',
    '>a>b>c>d>x>e>f',
    '>a>d>x>e>f',
    '>a>b<d<c>e>f',
  ])
  expect(words(s)).toEqual([
    'deletion 4000-12000 3',
    'insertion 16000-16000 2',
    'inversion 8000-16000 1',
  ])
  expect(s.combinations.map(r => [r.haplotypes, r.variantIndexes])).toEqual([
    [2, [0]],
    [1, []],
    [1, [1]],
    [1, [2]],
    [1, [0, 1]],
  ])
})

test('the reference is not one of the haplotypes counted', () => {
  expect(structuresOf([REF, REF, '>a>d>e>f']).haplotypes).toBe(2)
})

test('a stretch deleted with another put in its place is not a deletion', () => {
  const s = structuresOf([REF, '>a>d>e>f', '>a>x>y>d>e>f'])
  expect(words(s).sort()).toEqual([
    'deletion 4000-12000 1',
    'replacement 4000-12000 1',
  ])
})

test('the figure says of how many others make up for a variant', () => {
  const said = (walks: readonly string[], lengths?: Record<string, number>) =>
    drawnText(structuresOf([REF, ...walks], lengths))
      .replaceAll(/<[^>]*>/g, ' ')
      .replaceAll(/[ \u00A0]+/g, ' ')
  const both = said(['>a>c>d>e>f', '>a>c>d>e>x>f', '>a>b>c>d>e>x>f'])
  expect(
    both.match(/length cancelled out by other variants in 1 of 2 /g),
  ).toHaveLength(2)
  expect(said(['>a>c>d>e>x>f', '>a>c>d>e>x>f'])).toContain(
    'length cancelled out by other variants in all 2 ',
  )
  // and not where they leave it longer, as 54 kb with GSTT1 and 37 kb less do
  expect(said(['>a>c>d>e>f', '>a>c>d>e>x>f'], { x: 6000 })).not.toContain(
    'cancelled',
  )
})

test('two variants that look the same are lettered, and said what tells them apart', () => {
  const said = (walks: readonly string[], lengths?: Record<string, number>) =>
    drawnText(structuresOf([REF, ...walks], lengths))
      .replaceAll(/<[^>]*>/g, ' ')
      .replaceAll(/[ \u00A0]+/g, ' ')
  // 12 kb each, with b or none of the reference's in it
  const two = said(['>a>b>c>d>x>b>y>e>f', '>a>b>c>d>x>z>y>e>f'])
  expect(two).toContain('+12 kb (A)')
  expect(two).toContain('+12 kb (B)')
  expect(two).toMatch(
    /insertion, 12 kb \([AB]\) 4 kb of it aligned to REF in this graph (?!,)/,
  )
  expect(two).toMatch(
    /insertion, 12 kb \([AB]\) none of it aligned to REF in this graph/,
  )
  // or another stretch of it, as long
  const stretches = said(['>a>b>c>d>x>b>e>f', '>a>b>c>d>x>c>e>f'])
  expect(stretches).toContain(
    '4 kb of it aligned to REF in this graph, at chr1:4,001',
  )
  expect(stretches).toContain(
    '4 kb of it aligned to REF in this graph, at chr1:8,001',
  )
  // or a place too near to see
  const far = { a: 600_000, b: 1500, f: 600_000 }
  expect(said(['>a>x>b>c>d>e>f', '>a>b>x>c>d>e>f'], far)).toMatch(
    /\(A\) goes in at chr1:600,001.*\(B\) goes in at chr1:601,501/,
  )
  // and not one alone, nor two of other lengths or places
  expect(said(['>a>b>c>d>x>e>f', '>a>b>c>d>x>e>f'])).not.toContain('(A)')
  expect(said(['>a>b>c>d>x>e>f', '>a>b>c>d>x>y>e>f'])).not.toContain('(A)')
  expect(said(['>a>b>c>d>x>e>f', '>a>b>c>d>e>x>f'])).not.toContain('(A)')
})

test('a haplotype that stops inside the region is in no count', () => {
  const s = structuresOf([REF, REF, '>a>d>e>f', '>a>d>e'])
  expect(s.haplotypes).toBe(2)
  expect(words(s)).toEqual(['deletion 4000-12000 1'])
  expect(s.combinations.map(r => r.haplotypes)).toEqual([1, 1])
  expect(s.notCounted.map(n => n.haplotypeName)).toEqual(['S3#0'])
  expect(
    drawnText(s)
      .replaceAll(/<[^>]*>+/g, ' ')
      .replaceAll(/ +/g, ' '),
  ).toContain(
    '1 haplotype left out of every count: its contig breaks off, leaves without crossing, comes back, or has sequence this graph lacks in place of the region.',
  )
})

test('a graph with no reference walk has none', () => {
  const graph = loadGraph('S\ta\t*\tLN:i:10', 'toy', {})
  expect(haplotypeStructures(graph, 1000)).toBeUndefined()
})

test('a repeat is a duplication, with its length', () => {
  const s = structuresOf([REF, '>a>b>c>b>c>d>e>f'])
  expect(s.variants).toMatchObject([
    {
      kind: 'duplication',
      insertedBp: 8000,
      copiedFrom: [{ start: 4000, end: 12_000 }],
    },
  ])
  const drawn = haplotypeStructuresSvg(s, [gene('G', 5000, 11_000)])
  expect(drawn).toContain('duplication, 8 kb')
  expect(drawn).toContain('repeats G')
})

test('a repeat beside a deletion is not deleted with it', () => {
  const s = structuresOf([REF, REF, '>a>b>c>b>c>e>f', '>a>b>c>b>c>e>x>f'])
  expect(words(s)).toEqual([
    'replacement 12000-16000 2',
    'insertion 20000-20000 1',
  ])
  const drawn = haplotypeStructuresSvg(s, [gene('G', 5000, 11_000)])
  expect(drawn).toContain('4 kb replaced by 8 kb')
  expect(drawn).toContain('holds G')
  expect(drawn).toContain('>extra G<')
  expect(drawn).not.toContain('removes')
})

test('two stretches changed over are not lost', () => {
  const s = structuresOf([REF, '>a>d>e>b>c>f'])
  const drawn = haplotypeStructuresSvg(s, [gene('G', 5000, 11_000)])
  expect(drawn).toContain('removes G, which some have elsewhere')
  expect(drawn).toContain('same length')
  expect(drawn).not.toContain('no G')
})

test('insertions at one place are told apart by their lengths', () => {
  const s = structuresOf([REF, '>a>x>b>c>d>e>f', '>a>y>b>c>d>e>f'], {
    y: 60_000,
  })
  expect(s.variants.map(v => [v.insertedBp, v.haplotypes])).toEqual([
    [4000, 1],
    [60_000, 1],
  ])
})

test('deletions a stretch is kept between stay apart', () => {
  const s = structuresOf([REF, '>a>c>e>f'], { c: 900 })
  expect(words(s)).toEqual(['deletion 4000-8000 1', 'deletion 8900-12900 1'])
})

test('a deletion the graph breaks up with a few shared bases is one', () => {
  const s = structuresOf([REF, '>a>c>e>f'], { c: 20 })
  expect(words(s)).toEqual(['deletion 4000-12020 1'])
  expect(s.variants[0]!.deletedBp).toBe(8000)
})

test('a base changed in what is kept between does not part a replacement', () => {
  const s = structuresOf([REF, '>a>c>v>e>x>f'], { c: 10, d: 1, v: 1, e: 10 })
  expect(words(s)).toEqual(['replacement 4000-8021 1'])
  expect(s.variants[0]).toMatchObject({ insertedBp: 4001, deletedBp: 4001 })
})

// a reproducible stream of whole numbers under `n`
function numbers(seed: number) {
  let state = seed
  return (n: number) => {
    state = (state * 48_271) % 2_147_483_647
    return state % n
  }
}
const turned = (walk: string) =>
  walk
    .match(/[<>]\w/g)!
    .reverse()
    .map(step => `${step.startsWith('>') ? '<' : '>'}${step[1]}`)
    .join('')

test('what a row says of its length is the length of each haplotype on it', () => {
  const under = numbers(7)
  const middle = 'bcdefg'.split('')
  const lengths = Object.fromEntries(
    'abcdefghwxyz'.split('').map((id, i) => [id, 1000 * (1 + ((i * 5) % 9))]),
  )
  const mutated = () => {
    const out: string[] = []
    for (let i = 0; i < middle.length; i++) {
      const one = `>${middle[i]}`
      const two = middle[i + 1] ? `>${middle[i + 1]}` : ''
      const change = under(9)
      i += change === 2 || change === 3 ? 1 : 0
      out.push(
        change === 0
          ? ''
          : change === 1
            ? one + one
            : change === 2
              ? two + one
              : change === 3
                ? turned(one + two)
                : change === 4
                  ? `>${'wxyz'[under(4)]}${one}`
                  : change === 5
                    ? one + turned(one)
                    : change === 6 && two
                      ? one
                      : one,
      )
    }
    return `>a${out.join('')}>h`
  }
  const bpOf = (walk: string) =>
    walk.match(/\w/g)!.reduce((sum, id) => sum + lengths[id]!, 0)
  const ref = '>a>b>c>d>e>f>g>h'
  for (let round = 0; round < 60; round++) {
    const walks = Array.from({ length: 6 }, mutated)
    const stored = walks.map(walk => (under(2) ? walk : turned(walk)))
    const s = structuresOf([ref, ...stored], lengths)
    expect(s.notCounted.map(n => n.haplotypeName)).toEqual([])
    expect(s.combinations.flatMap(row => row.haplotypeNames).sort()).toEqual(
      walks.map((_, i) => `S${i + 1}#0`),
    )
    for (const row of s.combinations) {
      const net = row.variantIndexes.reduce(
        (sum, i) => sum + netBp(s.variants[i]!),
        0,
      )
      for (const name of row.haplotypeNames) {
        const walk = walks[Number(name[1]) - 1]!
        expect([walk, net]).toEqual([walk, bpOf(walk) - bpOf(ref)])
        expect(row.variantIndexes.length === 0).toBe(walk === ref)
      }
    }
    // and nothing depends on the order they are read in
    const other = structuresOf([ref, ...stored.toReversed()], lengths)
    expect(words(other).sort()).toEqual(words(s).sort())
  }
})

test('lengths put in close together are each written clear of the others', () => {
  const s = structuresOf([REF, '>a>x>b>y>c>d>e>f', '>a>x>b>c>d>e>f'], {
    b: 1000,
  })
  const drawn = drawnText(s)
  const boxes = [
    ...drawn.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>\+4 kb</g),
  ].map(([, x, y]) => ({ x: Number(x), y: Number(y) }))
  expect(boxes.length).toBeGreaterThan(3)
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      expect(Math.abs(a.x - b.x) > 30 || Math.abs(a.y - b.y) >= 12).toBe(true)
    }
  }
})

test('the words beside a row stay inside the figure, counts unbroken', () => {
  const many = Array.from({ length: 3 }, (_, i) =>
    gene(`LONGNAME${i}`, 4100 + i * 2000, 5900 + i * 2000),
  )
  const drawn = haplotypeStructuresSvg(
    structuresOf([REF, '>a>e>f', '>a>e>x>f']),
    many,
  )
  const beside = [...drawn.matchAll(/<text x="724"[^>]*>([^<]*)</g)].map(
    ([, said]) => said!,
  )
  expect(beside.join(' ')).toContain('LONGNAME2')
  expect(beside.filter(said => said.length > 41)).toEqual([])
  expect(beside.some(said => /^\d+$|of$/.test(said))).toBe(false)
})

test('all of the haplotypes are 100%, not the >99% of nearly all', () => {
  const drawn = drawnText(structuresOf([REF, REF, REF]))
  expect(drawn).toContain('2 of 2')
  expect(drawn).toContain('>100%<')
})

const drawnText = (s: ReturnType<typeof structuresOf>) =>
  haplotypeStructuresSvg(s, [], { reference: 'REF' })

test('one table where no haplotype has two variants, and two where one has', () => {
  const one = drawnText(structuresOf([REF, REF, '>a>d>e>f', '>a>b>c>d>x>e>f']))
  expect(one).not.toContain('Variants')
  expect(one).toContain('deletion, 8 kb')
  expect(one).toContain('as REF')
  const two = drawnText(structuresOf([REF, '>a>d>e>f', '>a>d>x>e>f']))
  expect(two).toContain('Variants')
  expect(two).toContain('8 kb shorter')
  expect(two).toContain('4 kb shorter')
})

const gene = (name: string, start: number, end: number): GeneModel => ({
  name,
  refName: 'chr1',
  start,
  end,
  strand: 1,
  exons: [
    { start, end: start + 100 },
    { start: end - 100, end },
  ],
})
const pair = [gene('A', 2000, 8000), gene('B', 12_000, 18_000)]
const variant = (
  kind: StructureVariant['kind'],
  start: number,
  end: number,
  more: Partial<StructureVariant> = {},
): StructureVariant => ({
  kind,
  start,
  end,
  insertedBp: 0,
  deletedBp: end - start,
  missingBp: 0,
  haplotypes: 1,
  haplotypeNames: [],
  deletedSpans: end > start ? [{ start, end }] : [],
  copiedFrom: [],
  contigSpans: [],
  ...more,
})
const ALONE = { alone: true, elsewhere: [] }

test.each([
  ['deletion', 1000, 9000, 'removes A'],
  ['deletion', 1000, 5000, 'removes part of A'],
  ['deletion', 2500, 4000, 'in an intron of A'],
  ['deletion', 2500, 9000, 'removes part of A'],
  ['deletion', 5000, 15_000, 'one gene fewer: joins A to B'],
  ['deletion', 1000, 13_000, 'removes A and part of B'],
  ['deletion', 1000, 19_000, 'removes A and B'],
  ['inversion', 1000, 13_000, 'turns round A, ends inside B'],
  ['deletion', 9000, 11_000, undefined],
  // its last 150 bp are nearer the gene's end than breakpoints are told apart
  ['deletion', 7850, 11_000, undefined],
] as const)('a %s of %i-%i %s', (kind, start, end, said) => {
  expect(geneEffect(variant(kind, start, end), pair, ALONE)).toBe(said)
})

test('says each gene a variant meets by what it does to that one', () => {
  const big = {
    ...gene('BIG', 0, 100_000),
    exons: [
      { start: 0, end: 500 },
      { start: 40_000, end: 40_500 },
    ],
  }
  const nested = gene('NESTED', 10_000, 13_000)
  const effect = (
    v: StructureVariant,
    ...genes: Parameters<typeof geneEffect>[1]
  ) => geneEffect(v, genes, ALONE)
  expect(effect(variant('deletion', 9000, 20_000), big, nested)).toBe(
    'removes NESTED, in an intron of BIG',
  )
  expect(effect(variant('deletion', 40_200, 45_000), big)).toBe(
    'removes part of 1 of the 2 exons of BIG',
  )
  // a gene shorter than breakpoints of a long deletion are told apart by
  expect(
    effect(variant('deletion', 0, 100_000), gene('SMALL', 50_000, 50_900)),
  ).toBe('removes SMALL')
  const put = { insertedBp: 5000, deletedBp: 0 }
  expect(
    effect(
      variant('insertion', 40_200, 40_200, put),
      big,
      gene('OTHER', 30_000, 60_000),
    ),
  ).toBe('in an exon of BIG, in an intron of OTHER')
  // most of one is what it codes, as the rows count it
  const last = { ...big, coding: [{ start: 40_000, end: 40_500 }] }
  expect(effect(variant('deletion', 30_000, 130_000), last)).toBe(
    'removes most of the coding sequence of BIG',
  )
  // or past the end of what it codes, but not where it takes that out
  const coded = (start: number, end: number) => ({
    ...big,
    coding: [{ start, end }],
  })
  const into = variant('insertion', 40_200, 40_200, put)
  expect(effect(into, coded(100, 40_100))).toBe(
    'in an exon of BIG, outside its coding sequence',
  )
  expect(effect(into, coded(40_300, 40_400))).toBe(
    'in an exon of BIG, outside its coding sequence',
  )
  expect(effect(into, coded(100, 40_400))).toBe('in an exon of BIG')
  expect(
    effect(variant('insertion', 39_900, 40_450, put), coded(40_000, 40_400)),
  ).toBe('in an exon of BIG')
  const reversed = variant('inversion', 40_200, 130_000)
  expect(
    effect(reversed, coded(100, 40_100), gene('IN', 110_000, 120_000)),
  ).toBe('turns round IN, ends inside BIG, outside its coding sequence')
  expect(effect(reversed, coded(100, 40_400))).toBe('ends inside BIG')
  // one that takes out an exon as it goes in
  expect(effect(variant('insertion', 39_800, 40_600, put), big)).toBe(
    'in an exon of BIG',
  )
})

test('a deletion joining two genes is one gene fewer only where nothing is put in', () => {
  const joins = variant('deletion', 5000, 15_000)
  const putIn = variant('insertion', 3000, 3000, {
    insertedBp: 10_000,
    deletedBp: 0,
  })
  expect(geneEffect(joins, pair, { alone: false, elsewhere: [] })).toBe(
    'joins A to B',
  )
  const together = (...variants: StructureVariant[]) =>
    genesTogether(
      {
        haplotypes: ['S1#0'],
        variants,
        region: { start: 0, end: 20_000 },
      },
      pair,
    )
  expect(together(joins)).toBe('one gene fewer: A joined to B')
  expect(together(joins, putIn)).toBe('')
  expect(together(joins, variant('deletion', 18_500, 19_500))).toBe(
    'one gene fewer: A joined to B',
  )
  // nor is it one fewer where the deletion runs on past the region
  expect(
    genesTogether(
      {
        haplotypes: ['S1#0'],
        variants: [joins],
        region: { start: 0, end: 14_000 },
      },
      pair,
    ),
  ).toBe('A joined to B')
  // or where another lies between the two
  const between = [...pair, gene('C', 9000, 11_000)]
  expect(
    genesTogether(
      {
        haplotypes: ['S1#0'],
        variants: [joins],
        region: { start: 0, end: 20_000 },
      },
      between,
    ),
  ).toBe('A joined to B, no C')
})

test('the figure says one gene fewer of the haplotypes that are, not of the deletion', () => {
  const drawn = (...walks: string[]) =>
    haplotypeStructuresSvg(structuresOf([REF, ...walks]), [
      gene('A', 1000, 7000),
      gene('B', 9000, 15_000),
    ])
  const alone = drawn('>a>d>e>f', '>a>b>c>d>x>e>f')
  expect(alone).toContain('one gene fewer: joins A to B')
  const some = drawn('>a>d>e>f', '>a>d>e>x>y>f')
  expect(some).not.toContain('one gene fewer: joins')
  expect(some).toContain('>joins A to B<')
  expect(some).toContain('one gene fewer: A joined to B')
})

test('a gene few of the carriers have in new sequence is not said to be missing', () => {
  const held = [
    { names: ['NEW'], haplotypes: 5, outOf: 100, copies: [1, 1, 1, 1, 1] },
  ]
  expect(insertedText({ whole: held, partial: [] })).toBe(
    'new sequence annotated with NEW in 5 of 100',
  )
  const runsOn = [{ names: ['A'], haplotypes: 90, outOf: 100 }]
  expect(insertedText({ whole: held, partial: runsOn })).toBe(
    'new sequence annotated with part of A in 90 of 100',
  )
  expect(insertedText({ whole: [], partial: [] })).toBe(
    'no exon of a named gene in the new sequence',
  )
})

describe('the genes in new sequence', () => {
  // S1 and S2 have x in place of b and c, S2's contig stored back to front
  const structures = structuresOf([REF, '>a>x>d>e>f', '<f<e<d<x<a'])
  const at = (start: number, end: number) => [gene('NEW', start, end)]
  const newSequence = (
    s: typeof structures,
    genesOf: Parameters<typeof haplotypeGenes>[2],
  ) => haplotypeGenes(s, [], genesOf).insertedGenes

  test('are found whichever way the contig is stored', () => {
    expect(structures.variants).toHaveLength(1)
    const [found] = newSequence(structures, haplotype =>
      haplotype === 'S1#0' ? at(4500, 7500) : at(12_500, 15_500),
    )
    expect(found).toEqual({
      whole: [{ names: ['NEW'], haplotypes: 2, outOf: 2, copies: [1, 1] }],
      partial: [],
    })
    expect(insertedText(found!)).toBe('new sequence holds NEW')
  })

  test('are apart from one that only runs on into it, which may be no new copy', () => {
    const [found] = newSequence(structures, haplotype =>
      haplotype === 'S1#0' ? at(2000, 6000) : undefined,
    )
    expect(found).toEqual({
      whole: [],
      partial: [{ names: ['NEW'], haplotypes: 1, outOf: 1 }],
    })
    expect(insertedText(found!)).toBe('new sequence holds part of NEW')
  })

  test('are found past reference sequence the haplotype has again there', () => {
    const s = structuresOf([REF, '>a>b>x>b>y>c>d>e>f'])
    const [found] = newSequence(s, () => at(16_500, 19_500))
    expect(s.variants).toHaveLength(1)
    expect(found!.whole).toEqual([
      { names: ['NEW'], haplotypes: 1, outOf: 1, copies: [1] },
    ])
  })

  test('are not those of another contig', () => {
    const { insertedGenes: found, byHaplotype } = haplotypeGenes(
      structures,
      [],
      () => at(4500, 7500).map(g => ({ ...g, refName: 'chr2' })),
    )
    expect(found[0]!.whole).toEqual([])
    expect(byHaplotype.get('S1#0')).toMatchObject({
      counts: new Map(),
      outsideRegion: new Set(['NEW']),
    })
  })

  const covering = [gene('OLD', 5000, 11_000)]
  const [replaced] = structures.variants
  // what the new sequence of S1 and of S2 is annotated with
  const annotated = (...names: string[]) =>
    haplotypeGenes(structures, covering, haplotype => {
      const name = names[haplotype === 'S1#0' ? 0 : 1]
      const [start, end] =
        haplotype === 'S1#0' ? [4500, 7500] : [12_500, 15_500]
      return name === undefined ? [] : [gene(name, start, end)]
    })
  const together = (genes?: HaplotypeGenes) =>
    genesTogether(
      {
        haplotypes: ['S1#0', 'S2#0'],
        variants: [replaced!],
        region: structures,
        haplotypeGenes: genes,
      },
      covering,
    )
  const keeps = ({ insertedGenes: [found] }: HaplotypeGenes) =>
    keepsGenes(replaced!, covering, found!)

  test('a gene covered and put back is neither lost nor extra', () => {
    expect(together(annotated('OLD', 'OLD'))).toBe('still has OLD')
    expect(together(annotated('NEW', 'NEW'))).toBe('no OLD, has NEW')
    expect(keeps(annotated('OLD', 'OLD'))).toBe(
      'still has OLD, in the new sequence',
    )
    expect(keeps(annotated('NEW', 'NEW'))).toBeUndefined()
    // nor where there is more in it than was covered
    const [held] = annotated('OLD', 'OLD').insertedGenes[0]!.whole
    const more = { ...held!, names: ['NEAR'] }
    expect(
      keepsGenes(structures.variants[0]!, covering, {
        whole: [held!, more],
        partial: [],
      }),
    ).toBeUndefined()
  })

  test('a gene only some have annotated there is not said to be gone from the rest', () => {
    const some = annotated('OLD')
    expect(together(some)).toBe('still has OLD (unclear in 1 haplotype)')
    expect(together(annotated('NEW'))).toBe(
      'no OLD, has NEW (unclear in 1 haplotype)',
    )
    expect(keeps(some)).toBeUndefined()
    expect(insertedText(some.insertedGenes[0]!)).toBe(
      'new sequence annotated with OLD in 1 of 2',
    )
  })

  test('a gene under new sequence nobody has annotated is not said to be lost', () => {
    expect(together()).toBe('')
  })

  test('each of several that some carriers have is named', () => {
    const held = ['A', 'B', 'C', 'D', 'E', 'F'].map((name, i) => ({
      names: [name],
      haplotypes: 9 - i,
      outOf: 10,
      copies: Array.from({ length: 9 - i }, () => 1),
    }))
    expect(insertedText({ whole: held.slice(0, 3), partial: [] })).toBe(
      'new sequence annotated with A in 9 of 10, B in 8, C in 7',
    )
    expect(insertedText({ whole: held, partial: [] })).toBe(
      'new sequence annotated with A in 9 of 10, B in 8, C in 7, D in 6, 2 more genes in fewer',
    )
  })

  test('are counted where near copies share names', () => {
    const held = (names: string[], copies: number[], outOf = copies.length) => [
      { names, haplotypes: copies.length, outOf, copies },
    ]
    const said = (...whole: ReturnType<typeof held>[]) =>
      insertedText({ whole: whole.flat(), partial: [] })
    expect(said(held(['A', 'B'], [2, 2]))).toBe('new sequence holds 2 A/B')
    expect(said(held(['A', 'B'], [1, 1]))).toBe('new sequence holds one A/B')
    expect(said(held(['A', 'B'], [1, 2]))).toBe('new sequence holds 1 or 2 A/B')
    // what nearly all have, where one has a copy missed
    expect(
      said(held(['A', 'B'], [1, ...Array.from({ length: 19 }, () => 2)])),
    ).toBe('new sequence annotated with 2 A/B in 19 of 20')
    expect(said(held(['A'], [1, 1]), held(['C'], [1], 2))).toBe(
      'new sequence holds A, and is annotated with C in 1 of 2',
    )
  })

  test('go by name where nearly all carriers have the same ones, else by group', () => {
    // G1 goes by the name of G2 in S1, so that they are counted together
    const near = [gene('G1', 5000, 7500), gene('G2', 13_000, 15_500)]
    const walks = Array.from({ length: 4 }, () => '>a>b>c>d>x>e>f')
    const whole = (nameOf: (haplotype: string) => string) =>
      haplotypeGenes(structuresOf([REF, ...walks]), near, haplotype => [
        gene(haplotype === 'S1#0' ? 'G2' : 'G1', 5000, 7500),
        gene('G2', 13_000, 15_500),
        gene(nameOf(haplotype), 16_500, 19_000),
      ]).insertedGenes[0]!.whole.map(({ names, copies }) => [names, copies])
    expect(whole(() => 'G2')).toEqual([[['G2'], [1, 1, 1, 1]]])
    expect(whole(name => (name === 'S2#0' ? 'G1' : 'G2'))).toEqual([
      [
        ['G1', 'G2'],
        [1, 1, 1, 1],
      ],
    ])
  })
})

describe('what a row says of genes, by the annotations of its haplotypes', () => {
  // two near copies, and a deletion that by where it lies takes the first
  const near = [gene('G1', 5000, 7500), gene('G2', 13_000, 15_500)]
  const drawn = (
    walks: string[],
    genesOf: (haplotype: string) => GeneModel[] | undefined,
    genes = near,
  ) => {
    const s = structuresOf([REF, ...walks])
    return haplotypeStructuresSvg(s, genes, {
      haplotypeGenes: haplotypeGenes(s, genes, genesOf),
    })
      .replaceAll(/<text[^>]*>/g, '|')
      .replaceAll(/<[^>]*>/g, '')
      .replaceAll('\u00A0', ' ')
      .replaceAll('|', ' ')
  }

  test('are theirs where a deletion lies over another of two near copies', () => {
    const said = drawn(['>a>c>d>e>f', '>a>c>d>e>x>f'], () => [
      gene('G1', 9000, 11_500),
    ])
    // which of the two is left cannot be told by its name
    expect(said).toContain('removes 1 of the 2 G1/G2 ')
    expect(said).toContain('one fewer G1/G2')
    expect(said).not.toMatch(/removes G1|no G/)
    // and where the deletion is its haplotypes' only row
    const one = drawn(['>a>c>d>e>f'], () => [gene('G1', 9000, 11_500)])
    expect(one).toContain('removes 1 of the 2 G1/G2 ')
  })

  test('are not gone where their contigs have them past the region', () => {
    // S1 and S2 lack b, and have the gene there on past their 20 and 24 kb
    const said = drawn(['>a>c>d>e>f', '>a>c>d>e>x>f'], haplotype => [
      gene('G2', 9000, 11_500),
      ...(haplotype === 'S1#0' ? [gene('G1', 90_000, 92_500)] : []),
    ])
    // that the annotation of S2 has a gene only where G1 is leaves its number open
    expect(said).toContain(
      '1 of 1 still has G1, elsewhere (unclear in 1 haplotype)',
    )
    expect(said).toContain('no G1 here, but 1 of 1 has it elsewhere')
    expect(said).not.toContain('no G1,')
  })

  test('are still theirs, not removed, where most have them past the region', () => {
    const said = drawn(['>a>c>d>e>f', '>a>c>d>e>f'], () => [
      gene('G2', 9000, 11_500),
      gene('G1', 90_000, 92_500),
    ])
    expect(said).toContain('2 of 2 still have G1, elsewhere')
    expect(said).not.toMatch(/removes|no G1/)
    // and not where what is there is only a part of it
    const part = { ...gene('G1', 90_000, 92_500) }
    expect(
      drawn(['>a>c>d>e>f', '>a>c>d>e>f'], () => [
        gene('G2', 9000, 11_500),
        { ...part, exons: part.exons.slice(1) },
      ]),
    ).toContain('removes G1 ')
  })

  test('are cut short by a deletion that leaves a part annotated', () => {
    // b is gone, and with it the first of the two exons
    const cut = gene('G', 7000, 11_000)
    const said = (exons: GeneModel['exons']) =>
      drawn(['>a>c>d>e>f'], () => [{ ...gene('G', 4000, 7000), exons }], [cut])
    expect(said([{ start: 6900, end: 7000 }])).toContain('removes part of G ')
    expect(
      said([
        { start: 4000, end: 4100 },
        { start: 6900, end: 7000 },
      ]),
    ).toContain(
      'removes part of G, but 1 of 1 still has its whole coding sequence',
    )

    // and is whole where what is gone of it does not code
    const coding = [{ start: 10_900, end: 11_000 }]
    expect(
      drawn(
        ['>a>c>d>e>f'],
        () => [
          {
            ...gene('G', 4000, 7000),
            exons: [{ start: 6900, end: 7000 }],
            coding: [{ start: 6900, end: 7000 }],
          },
        ],
        [{ ...cut, coding }],
      ),
    ).toContain(
      'removes part of G, but 1 of 1 still has its whole coding sequence',
    )
  })

  test('are not lost where a variant lies in an intron of one not annotated', () => {
    const long = {
      ...gene('LONG', 5000, 19_000),
      exons: [
        { start: 5000, end: 5200 },
        { start: 18_900, end: 19_000 },
      ],
    }
    const none = (walks: string[], genes: GeneModel[]) =>
      drawn(walks, () => [], genes)
    // c and d, or x between them, are in its one intron
    expect(
      none(['>a>b>d>e>f', '>a>b>d>x>e>f', '>a>b>c>x>d>e>f'], [long]),
    ).not.toContain('no LONG')
    // b has its first exon
    expect(none(['>a>c>d>e>f', '>a>c>d>x>e>f'], [long])).toContain('no LONG')
    // nor where an inversion lies in it or ends in it
    for (const walks of [
      ['>a>b<d<c>e>f', '>a>b<d<c>x>e>f'],
      ['>a>b>c<e<d>f', '>a>b>c<e<d>x>f'],
    ]) {
      expect(none(walks, [long])).not.toContain('no LONG')
    }
    // and is there still, longer, with a repeat of its exon longer
    const wide = { ...long, exons: [{ start: 5000, end: 19_000 }] }
    expect(none(['>a>b>c>x>d>e>f', '>a>b>c>x>d>e>y>f'], [wide])).not.toContain(
      'no LONG',
    )
  })

  test('are not gained where one goes by another name with an exon of it new', () => {
    // G1, with x put in inside it and an exon of it there, called G9
    const one = [gene('G1', 5000, 11_500)]
    const renamed = {
      ...gene('G9', 5000, 15_500),
      exons: [
        { start: 5000, end: 5100 },
        { start: 9000, end: 9100 },
        { start: 15_400, end: 15_500 },
      ],
    }
    const walks = ['>a>b>x>c>d>e>f', '>a>b>x>c>d>e>y>f']
    const said = drawn(walks, () => [renamed], one)
    expect(said).toContain('new sequence holds part of G9')
    expect(said).not.toMatch(/has G9|extra G|no G1|fewer/)
    // and as many as are more in all, G2 going by the name of G1
    const repeated = drawn(['>a>b>c>d>x>e>f', '>a>b>c>d>x>e>y>f'], () => [
      gene('G1', 5000, 7500),
      gene('G1', 13_000, 15_500),
      gene('G1', 16_500, 19_000),
    ])
    expect(repeated).toContain(' extra G1/G2')
    expect(repeated).not.toContain('2 extra G1')
  })

  test('are not another on the other strand that lies over them', () => {
    // CUT loses its start with b, and its end lies over WHOLE, not annotated
    const cut = {
      ...gene('CUT', 6000, 10_000),
      coding: [{ start: 6000, end: 6100 }],
    }
    const whole = { ...gene('WHOLE', 9000, 11_500), strand: -1 }
    const genes = [cut, whole]
    const left = (start: number, end: number, strand: number) => ({
      ...gene('CUT', start, end),
      strand,
    })
    const walks = ['>a>c>d>e>f', '>a>c>d>e>x>f']
    expect(drawn(walks, () => [left(4900, 6500, 1)], genes)).not.toContain(
      'no WHOLE',
    )
    // whichever way its contig is stored, the first of these 20 kb long
    const back = ['<f<e<d<c<a', '>a>c>d>e>x>f']
    const stored = (haplotype: string) =>
      haplotype === 'S1#0'
        ? [left(20_000 - 6500, 20_000 - 4900, -1)]
        : [left(4900, 6500, 1)]
    expect(drawn(back, stored, genes)).not.toContain('no WHOLE')
    // and is, by CUT's name, where that is on its own strand
    expect(drawn(walks, () => [left(5000, 7500, -1)], genes)).toContain(
      'one fewer CUT/WHOLE',
    )
  })

  test('are gained where the annotation has the new copy and misses the old', () => {
    // G1 is in x, and in b, which nothing changes and nothing is annotated in
    const walks = ['>a>b>x>c>d>e>f', '>a>b>x>c>d>e>y>f']
    const said = drawn(walks, () => [gene('G1', 8500, 11_000)])
    expect(said).toContain('extra G1')
    expect(said).not.toMatch(/no G|extra G2/)
    // nor is one with a part gone there all the same
    const cut = {
      ...gene('CUT', 5000, 8040),
      coding: [{ start: 7990, end: 8040 }],
    }
    expect(drawn(['>a>b>d>e>f', '>a>b>d>e>x>f'], () => [], [cut])).toContain(
      'no CUT',
    )
  })

  test('are named where new sequence holds a part and nothing says how many', () => {
    // x and y go in inside G1, whose one annotated copy ends in x
    const inside = [gene('G1', 5000, 11_000)]
    const walks = ['>a>b>x>c>d>e>f', '>a>b>x>c>d>e>y>f', '>a>b>x>c>d>f']
    const said = drawn(walks, () => [gene('G1', 5000, 11_900)], inside)
    const [, rows] = /Haplotypes(.*)Variants/.exec(said)!
    expect(rows).toContain('4 kb longer new sequence holds part of G1')
    expect(rows).not.toMatch(/extra G1|same length new sequence/)
    expect(rows).toContain('same length')
    // but not one all in it, which is more only where it is said to be extra
    const swapped = drawn(
      ['>a>x>y>c>d>e>f', '>a>x>y>c>d>e>w>f'],
      () => [gene('G1', 4500, 7500)],
      [gene('G1', 5000, 7500)],
    )
    const [, swaps] = /Haplotypes(.*)Variants/.exec(swapped)!
    expect(swaps).toContain('4 kb longer')
    expect(swaps).not.toMatch(/extra|part of G1/)
  })

  test('are not gained where the reference has a hole in its annotation', () => {
    // UNSAID is in e, which nothing changes, and x is put in before it
    const walks = ['>a>b>c>d>x>e>f', '>a>b>c>d>x>e>y>f']
    const unsaid = gene('UNSAID', 20_500, 23_500)
    expect(drawn(walks, () => [...near, unsaid])).not.toContain('UNSAID')
  })

  test('are not gained from what is put in past the region', () => {
    const s = haplotypeStructures(
      {
        ...graphOf([REF, REF, '>x'], {}, [
          ['REF', 0],
          ['S1', 0],
          ['S2', 600],
        ]),
        departures: departureTable([
          {
            name: 'S2#0#chr1',
            hapStart: 500,
            ownBp: 4200,
            missingBp: 0,
            leavePos: -3000,
            leaveReversed: false,
            leavePasses: 1,
            rejoinPos: 30_000,
            rejoinReversed: false,
            rejoinPasses: 1,
            fromSteps: true,
          },
        ]),
      },
      1000,
    )!
    const { byHaplotype, insertedGenes } = haplotypeGenes(s, near, () => [
      gene('NEXT', 1000, 4000),
    ])
    expect(insertedGenes[0]!.whole.map(({ names }) => names)).toEqual([
      ['NEXT'],
    ])
    // G1 and G2 are gone, and nothing says that NEXT is more than is usual there
    expect(byHaplotype.get('S2#0')!.groups).toEqual([
      { copies: 0, changed: ['G1'] },
      { copies: 0, changed: ['G2'] },
      { copies: undefined, changed: [] },
    ])
  })

  test('are not lost where half of what they code is there', () => {
    // b has 100 of the 300 bp, and c 200
    const wide = {
      ...gene('WIDE', 5000, 11_000),
      coding: [
        { start: 5000, end: 5100 },
        { start: 9000, end: 9200 },
      ],
    }
    const walks = ['>a>c>d>e>f', '>a>c>d>e>x>f']
    expect(drawn(walks, () => [], [wide])).not.toContain('no WIDE')
    const most = [
      { start: 5000, end: 5200 },
      { start: 9000, end: 9100 },
    ]
    expect(drawn(walks, () => [], [{ ...wide, coding: most }])).toContain(
      'no WIDE',
    )
  })

  test('are neither lost nor gained where a stretch as long put in has none said', () => {
    // b and G1 are gone, and x is as long as G1
    const walks = ['>a>c>d>x>e>f', '>a>c>d>x>e>y>f']
    const g2 = gene('G2', 9000, 11_500)
    expect(drawn(walks, () => [g2])).not.toMatch(/no G1|fewer/)
    // it is said where something else is annotated in it
    const other = gene('OTHER', 12_500, 15_500)
    const said = drawn(['>a>c>d>x>e>f', '>a>c>d>x>e>f>a'], () => [g2, other])
    expect(said).toContain('no G1')
    expect(said).toContain('has OTHER')
  })

  test('are gone where one they share a name with runs on past the region', () => {
    // G1 goes by the name of EDGE in S1, and is gone from S2 with b
    const genes = [near[0]!, gene('EDGE', 21_000, 23_600)].map((g, i) =>
      i === 1 ? { ...g, end: 25_000 } : g,
    )
    const said = drawn(
      ['>a>b>c>d>x>e>f', '>a>c>d>e>f', '>a>c>d>x>e>f'],
      haplotype => (haplotype === 'S1#0' ? [gene('EDGE', 5000, 7500)] : []),
      genes,
    )
    expect(said).toContain('4 kb shorter no G1')
  })

  test('are named where every other of their group has its own name', () => {
    // G1 is gone, and the G2 left goes by its name in S3 alone
    const said = drawn(['>a>c>d>e>f', '>a>c>d>f', '>a>c>d>f'], haplotype => [
      gene(haplotype === 'S3#0' ? 'G1' : 'G2', 9000, 11_500),
    ])
    expect(said).toContain('4 kb shorter no G1')
    // and not where the haplotypes of a row do not agree
    expect(said).toContain('8 kb shorter one fewer G1/G2')
  })

  test('are counted once where a pair of them faces both ways', () => {
    // b and c are turned round, and G2 with them, not annotated there
    const facing = [near[0]!, { ...gene('G2', 9000, 11_500), strand: -1 }]
    const s = structuresOf([REF, '>a<c<b>d>e>f', '>a<c<b>d>x>e>f'])
    const { byHaplotype } = haplotypeGenes(s, facing, () => [
      { ...gene('G1', 8500, 11_000), strand: -1 },
      { ...gene('G2', 4500, 7000), strand: 1 },
    ])
    expect(byHaplotype.get('S1#0')!.groups.map(g => g.copies)).toEqual([1, 1])
  })

  test('are extra and not new where the reference has one elsewhere', () => {
    const walks = ['>a>b>c>d>x>e>f', '>a>b>c>d>x>e>y>f']
    const put = () => [...near, gene('G5', 16_500, 19_500)]
    expect(drawn(walks, put)).toContain('has G5')
    const far = { ...gene('G5', 5000, 8000), refName: 'chr9' }
    expect(drawn(walks, put, [...near, far])).toContain('extra G5')
  })

  // G1 again `n` times from `at`
  const again = (n: number, at = 16_100) =>
    Array.from({ length: n }, (_, i) =>
      gene('G1', at + 1300 * i, at + 1200 + 1300 * i),
    )

  test('are as many more as others with the variant have, or not known', () => {
    const said = drawn(
      ['>a>b>c>d>x>e>f', '>a>b>c>d>x>e>f', '>a>b>c>d>x>e>y>f'],
      haplotype => [...near, ...again(haplotype === 'S2#0' ? 2 : 1)],
    )
    expect(said).toContain('2 extra G1 (unclear in 1 haplotype)')
    // a stretch is none of a gene's if one in ten or fewer have it there
    const few = drawn(
      Array.from({ length: 10 }, () => '>a>b>c>d>x>e>f'),
      haplotype => [...near, ...again(haplotype === 'S1#0' ? 2 : 1)],
    )
    expect(few).not.toContain('unclear')
    expect(few).toContain('new sequence holds G1')
  })

  describe('missed where most others have them on the same nodes', () => {
    // x is put in between d and e, and holds a G1 at 16.1 kb
    const walk = '>a>b>c>d>x>e>f'
    const copiesOf = (
      walks: string[],
      genesOf: (haplotype: string) => GeneModel[],
    ) => {
      const s = structuresOf([REF, ...walks])
      const { byHaplotype } = haplotypeGenes(s, near, genesOf)
      return [...byHaplotype.values()].map(own => own.groups[0]!.copies)
    }

    test('are counted, as what the new sequence holds, and not said to be annotated', () => {
      const missing = (haplotype: string) =>
        haplotype === 'S1#0' ? near : [...near, ...again(1)]
      expect(copiesOf([walk, walk, walk], missing)).toEqual([2, 2, 2])
      const said = drawn([walk, walk, '>a>b>c>d>x>e>y>f'], missing)
      expect(said).toContain('4 kb longer extra G1')
      expect(said).toContain('new sequence holds G1')
      expect(said).not.toContain('annotated with')
    })

    test('are not known where half of them or fewer have them', () => {
      const half = (haplotype: string) =>
        haplotype === 'S1#0' ? near : [...near, ...again(1)]
      expect(copiesOf([walk, walk], half)).toEqual([undefined, 2])
    })

    test('are not known where the sequence is another as long', () => {
      const missing = (haplotype: string) =>
        haplotype === 'S1#0' ? near : [...near, ...again(1)]
      expect(copiesOf([walk.replace('x', 'y'), walk, walk], missing)).toEqual([
        undefined,
        2,
        2,
      ])
    })

    test('are where the contig has them, whichever way it is stored', () => {
      // S3's contig is 28 kb back to front, so that G1 is at 28 - 17.3 kb
      const back = '<f<e<x<d<c<b<a'
      const backward = [...near, ...again(1)].map(g => ({
        ...gene(g.name, 28_000 - g.end, 28_000 - g.start),
        strand: -1,
      }))
      const genesOf = (missing: string) => (haplotype: string) => {
        const own = haplotype === 'S3#0' ? backward : [...near, ...again(1)]
        return haplotype === missing
          ? own.filter((_, i) => i !== own.length - 1)
          : own
      }
      const walks = [walk, walk, back]
      expect(copiesOf(walks, genesOf('S1#0'))).toEqual([2, 2, 2])
      expect(copiesOf(walks, genesOf('S3#0'))).toEqual([2, 2, 2])
    })

    test('are not known where the haplotype has a node of it twice', () => {
      const missing = (haplotype: string) =>
        haplotype === 'S1#0' ? near : [...near, ...again(1)]
      const twice = '>a>b>c>d>x>x>e>f'
      expect(copiesOf([twice, walk, walk], missing)[0]).toBeUndefined()
    })
  })

  test('are counted once where one place is annotated twice', () => {
    // the second a kb longer
    const s = structuresOf([REF, '>a>b>c>d>x>e>f'], { x: 8000 })
    const alike = near.map(g => ({ ...g, name: 'G1' }))
    const { byHaplotype, groups } = haplotypeGenes(s, alike, () => [
      ...alike,
      ...again(1),
      gene('G1', 16_100, 18_300),
    ])
    expect(groups).toEqual([{ names: ['G1'], referenceCopies: 2 }])
    expect(byHaplotype.get('S1#0')!.groups[0]!.copies).toBe(3)
  })

  test('are settled by length where each faces against the one before it', () => {
    // G1 every 8 kb, and x as long, with one in S1 and two annotated in S2
    const facing = [5000, 13_000, 21_000].map((start, i) => ({
      ...gene('G1', start, start + 2000),
      strand: i === 1 ? -1 : 1,
    }))
    const walk = '>a>b>c>d>x>e>f'
    const s = structuresOf([REF, walk, walk], { x: 8000 })
    const { byHaplotype } = haplotypeGenes(s, facing, haplotype => [
      ...facing.slice(0, 2),
      gene('G1', 17_000, 19_000),
      ...(haplotype === 'S2#0' ? [gene('G1', 20_500, 22_500)] : []),
      gene('G1', 29_000, 31_000),
    ])
    expect(byHaplotype.get('S1#0')!.groups[0]!.copies).toBe(4)
  })

  // haplotypes S0 and on that have so many more of three G1 each, or not known
  const gaining = (gained: readonly (number | undefined)[]) => {
    const names = gained.map((_, i) => `S${i}#0`)
    const known: HaplotypeGenes = {
      groups: [{ names: ['G1'], referenceCopies: 3 }],
      insertedGenes: [],
      byHaplotype: new Map(
        gained.map((n, i) => [
          names[i]!,
          {
            groups: [{ copies: n === undefined ? n : 3 + n, changed: [] }],
            counts: new Map<string, number>(),
            truncatedCounts: new Map<string, number>(),
            insertedPartial: new Set<string>(),
            outsideRegion: new Set<string>(),
          },
        ]),
      ),
    }
    return { names, known }
  }
  const unknown = (n: number) => Array.from({ length: n }, () => undefined)

  test('are said with their number where only some of a row have them', () => {
    const s = structuresOf([REF, '>a>b>c>d>x>e>f'])
    const said = (gained: (number | undefined)[]) => {
      const { names, known } = gaining(gained)
      return genesTogether(
        {
          haplotypes: names,
          variants: s.variants,
          region: s,
          haplotypeGenes: known,
        },
        near,
      )
    }
    expect(said([2, 2])).toBe('2 extra G1')
    expect(said([1, 2])).toBe('1 or 2 extra G1')
    expect(said([2, 0])).toBe('2 extra G1 in 1 of 2')
    expect(said([-1, 0])).toBe('one fewer G1 in 1 of 2')
    expect(said([-2, -2])).toBe('2 fewer G1')
    expect(said([1, 0, undefined])).toBe(
      'extra G1 in 1 of 2 (unclear in 1 haplotype)',
    )
    // and not where that is a tenth or fewer of them
    expect(said([1, ...unknown(8)])).toBe('extra G1 (unclear in 8 haplotypes)')
    expect(said([1, ...unknown(9)])).toBe('')
  })

  test('are named with the most settled first, and two of a large group', () => {
    const s = structuresOf([REF, '>a>b>c>d>x>e>f'])
    const { names, known } = gaining([1, 1, undefined])
    const own = [...known.byHaplotype.values()].map(genes => ({
      ...genes,
      groups: [...genes.groups, { copies: 6, changed: [] }],
    }))
    const said = genesTogether(
      {
        haplotypes: names,
        variants: s.variants,
        region: s,
        haplotypeGenes: {
          ...known,
          groups: [
            ...known.groups,
            { names: ['H1', 'H2', 'H3', 'H4', 'H5'], referenceCopies: 5 },
          ],
          byHaplotype: new Map(names.map((name, i) => [name, own[i]!])),
        },
      },
      near,
    )
    expect(said).toBe('extra H1/H2/others, extra G1 (unclear in 1 haplotype)')
  })

  test('are said to be unclear where nothing else is said of a row', () => {
    // x holds a G1 by neither's annotation, and the repeat's length is another
    const twice = [near[0]!, gene('G1', 13_000, 15_500)]
    const walks = ['>a>b>c>d>x>e>f', '>a>b>c>d>x>e>y>f']
    expect(drawn(walks, () => twice, twice)).toContain(
      '4 kb longer number of G1 unclear',
    )
    // which a note explains there alone
    const note = 'A number is unclear where'
    expect(drawn(walks, () => twice, twice)).toContain(note)
    expect(drawn(walks, () => near)).not.toContain(note)
    // and not where that is so of half of them or fewer
    const said = (gained: (number | undefined)[]) => {
      const { names, known } = gaining(gained)
      return unsettledGenes(names, known, false)
    }
    expect(said([0, ...unknown(2)])).toBe('number of G1 unclear')
    expect(said([0, 0, ...unknown(2)])).toBe('')
    // and of a longer one after what its new sequence holds part of
    const { names, known } = gaining(unknown(2))
    const holding = (name: string) =>
      unsettledGenes(
        names,
        {
          ...known,
          byHaplotype: new Map(
            [...known.byHaplotype].map(([haplotype, genes]) => [
              haplotype,
              { ...genes, insertedPartial: new Set([name]) },
            ]),
          ),
        },
        true,
      )
    expect(holding('H')).toBe(
      'new sequence holds part of H, number of G1 unclear',
    )
    expect(holding('G1')).toBe('new sequence holds part of G1')
  })

  test('are said to be unclear beside those that are not', () => {
    // e and H are gone, and x goes in inside G1, whose one annotated copy ends
    // in it, with room for the start of another
    const genes = [gene('G1', 6000, 10_000), gene('H', 17_000, 19_500)]
    expect(
      drawn(['>a>b>x>c>d>f'], () => [gene('G1', 6000, 10_000)], genes),
    ).toContain(
      'same length overall 4 kb missing, 4 kb extra no H, number of G1 unclear',
    )
    // and not where that is so of half of a row or fewer
    const said = (unsettled: number) => {
      const { names, known } = gaining([1, 1, 1, 1])
      return genesTogether(
        {
          haplotypes: names,
          variants: structuresOf([REF, '>a>b>c>d>x>e>f']).variants,
          region: { start: 0, end: 24_000 },
          haplotypeGenes: {
            ...known,
            groups: [
              ...known.groups,
              { names: ['H1', 'H2'], referenceCopies: 2 },
            ],
            byHaplotype: new Map(
              [...known.byHaplotype].map(([name, own], i) => [
                name,
                {
                  ...own,
                  groups: [
                    ...own.groups,
                    { copies: i < unsettled ? undefined : 2, changed: [] },
                  ],
                },
              ]),
            ),
          },
        },
        near,
      )
    }
    expect(said(3)).toBe('extra G1, number of H1/H2 unclear')
    expect(said(2)).toBe('extra G1')
  })

  test('are at their place past differences too small to be a variant', () => {
    // 900 bp put in 3 times before G2, which is annotated where that leaves it
    const s = structuresOf(
      [REF, '>a>x>b>y>c>z>d>e>f', '>a>x>b>y>c>z>d>e>w>f'],
      {
        x: 900,
        y: 900,
        z: 900,
      },
    )
    const moved = near.map((g, i) =>
      gene(
        g.name,
        g.start + 900 * (i + 1) + (i > 0 ? 900 : 0),
        g.end + 900 * (i + 1) + (i > 0 ? 900 : 0),
      ),
    )
    const { byHaplotype, groups } = haplotypeGenes(s, near, () => moved)
    expect(groups.map(g => g.names)).toEqual([['G1'], ['G2']])
    expect(byHaplotype.get('S1#0')!.groups.map(g => g.copies)).toEqual([1, 1])
    // and in an inversion with a change inside it
    const back = structuresOf([REF, '<f<e<d<x<c<b<a'], { x: 2000 })
    expect(back.regionSpans[0]!.kept).toEqual([
      {
        start: 0,
        end: 12_000,
        contigStart: 14_000,
        contigEnd: 26_000,
        reversed: true,
      },
      {
        start: 12_000,
        end: 24_000,
        contigStart: 0,
        contigEnd: 12_000,
        reversed: true,
      },
    ])
  })

  test('are not lost where another has been put in and has its name', () => {
    // b is gone and x is in after d, both called G2, as G1 was one of
    const said = drawn(['>a>c>d>x>e>f', '>a>c>d>x>e>y>f'], () => [
      gene('G2', 9000, 11_500),
      gene('G2', 12_500, 15_000),
    ])
    expect(said).toContain('no G1')
    // and where G2's own place has G1's name, one of each is there
    expect(
      drawn(['>a>c>d>x>e>f', '>a>c>d>x>e>y>f'], () => [
        gene('G1', 9000, 11_500),
        gene('G1', 12_500, 15_000),
      ]),
    ).not.toContain('no G2')
  })

  test('are of the chromosome the region is on', () => {
    const other = { ...gene('OTHER', 5000, 7500), refName: 'chr2' }
    const full = { ...near[0]!, refName: 'REF#0#chr1' }
    const said = drawn(['>a>c>d>e>f', '>a>c>d>e>x>f'], () => [], [other, full])
    expect(said).toContain('no G1')
    expect(said).not.toContain('OTHER')
  })

  test('are not lost to a hole in an annotation', () => {
    // nothing touches G2, and S1 has no annotation of it
    const said = drawn(['>a>c>d>e>f', '>a>c>d>e>x>f'], haplotype =>
      haplotype === 'S1#0' ? [] : [gene('G2', 9000, 11_500)],
    )
    expect(said).toContain('no G1')
    expect(said).not.toContain('G2 in')
    expect(said).not.toContain('no G1 or G2')
  })

  test('are theirs where each of three near copies has the name of the next', () => {
    const three = [...near, gene('G3', 21_000, 23_500)]
    // b is gone and G1 with it, and what is left is called G1 and G2
    const said = drawn(
      ['>a>c>d>e>f', '>a>c>d>e>x>f'],
      haplotype => [
        gene('G1', 9000, 11_500),
        haplotype === 'S1#0'
          ? gene('G2', 17_000, 19_500)
          : gene('G2', 21_000, 23_500),
      ],
      three,
    )
    expect(said).toContain('removes 1 of the 3 G1/G2/G3 ')
    expect(said).toContain('one fewer G1/G2/G3')
    expect(said).not.toContain('no G')
  })

  test('are not gained where one of two near copies has the name of the other', () => {
    const misnamed = [gene('G1', 5000, 7500), gene('G1', 13_000, 15_500)]
    const said = drawn(['>a>b>c>d>e>x>f', '>a>b>c>d>y>e>x>f'], () => misnamed)
    expect(said).not.toMatch(/extra G1|no G2/)
    // and are where the new sequence has one
    expect(
      drawn(['>a>b>c>d>e>x>f', '>a>b>c>d>y>e>x>f'], () => [
        ...near,
        gene('G1', 20_500, 23_000),
      ]),
    ).toContain('extra G1')
  })

  test('are how many more where all have as many', () => {
    const said = drawn(['>a>b>b>b>c>d>e>f', '>a>b>b>b>c>d>e>x>f'], () => [
      gene('G1', 5000, 7500),
      gene('G1', 9000, 11_500),
      gene('G1', 13_000, 15_500),
      gene('G2', 21_000, 23_500),
    ])
    expect(said).toContain('2 extra G1')
  })

  test('say that a gene a deletion takes an end of is annotated all the same', () => {
    const s = haplotypeStructures(
      {
        ...graphOf([REF, REF]),
        departures: departureTable([
          {
            name: 'S2#0#chr1',
            hapStart: 500,
            ownBp: 0,
            missingBp: 0,
            leavePos: -3000,
            leaveReversed: false,
            leavePasses: 1,
            rejoinPos: 30_000,
            rejoinReversed: false,
            rejoinPasses: 1,
            fromSteps: true,
          },
        ]),
      },
      1000,
    )!
    const genes = [gene('G', 28_000, 40_000)]
    const annotated = haplotypeGenes(s, genes, () => genes)
    const [deletion] = s.variants
    expect(deletion).toMatchObject({ start: -3000, end: 30_000 })
    const said = haplotypeStructuresSvg({ ...s, end: 29_000 }, genes, {
      haplotypeGenes: annotated,
    })
    expect(said).toContain('removes part of G, but')
  })

  test('leave out a gene that runs on past the region', () => {
    // one in the reference, across the edge, and all of a copy in x
    const said = drawn(
      ['>a>c>d>x>e>f', '>a>c>d>x>e>f'],
      () => [gene('EDGE', 12_500, 15_500), gene('NEW', 12_500, 15_500)],
      [gene('EDGE', 21_000, 30_000)],
    )
    expect(said).toContain('has NEW')
    expect(said).not.toContain('has NEW and EDGE')
    expect(said).not.toContain('has EDGE')
  })
})

describe('how many of a gene a haplotype has', () => {
  // by the names counted together, for one walk with `own` annotated
  const copiesIn = (
    walk: string,
    genes: GeneModel[],
    own: GeneModel[],
    lengths?: Record<string, number>,
  ) => {
    const s = structuresOf([REF, walk], lengths)
    const { groups, byHaplotype } = haplotypeGenes(s, genes, () => own)
    return Object.fromEntries(
      groups.map(({ names }, i) => [
        names.join('/'),
        byHaplotype.get('S1#0')!.groups[i]!.copies,
      ]),
    )
  }
  const facing = (g: GeneModel, strand: number) => ({ ...g, strand })
  const g1 = gene('G', 5000, 7500)

  test('is not told by one on the other strand, which is another gene', () => {
    const over = facing(gene('OTHER', 5000, 7500), -1)
    expect(copiesIn('>a>b>c>d>f', [g1], [over])).toEqual({ G: 1 })
  })

  test('is not told by one that lies in an intron of it', () => {
    const big = gene('BIG', 5000, 15_000)
    const small = gene('SMALL', 9000, 11_000)
    expect(copiesIn('>a>b>c>d>f', [big, small], [small])).toEqual({
      BIG: 1,
      SMALL: 1,
    })
  })

  test('is told by the part of it that is most of it', () => {
    // the first 1 kb of it as it was, and 4 kb turned round
    const turnedRound = facing(gene('G', 7000, 12_000), -1)
    expect(
      copiesIn(
        '>a>b<c>d>x>e>f',
        [gene('G', 7000, 12_000)],
        [turnedRound, gene('G', 16_100, 19_900)],
      ),
    ).toEqual({ G: 2 })
    // whose name there is one of its own
    const other = { ...turnedRound, name: 'H' }
    expect(
      copiesIn('>a>b<c>d>e>f', [gene('G', 7000, 12_000)], [other]),
    ).toEqual({ 'G/H': 1 })
  })

  test('is no fewer than its walk lacks', () => {
    // b is gone, and with e a third of what the last of them codes
    const last = {
      ...gene('G1', 17_000, 22_000),
      coding: [
        { start: 17_000, end: 17_100 },
        { start: 21_000, end: 21_200 },
      ],
    }
    const genes = [gene('G1', 5000, 7500), gene('G2', 13_000, 15_500), last]
    expect(copiesIn('>a>c>d>f', genes, [gene('G1', 9000, 11_500)])).toEqual({
      'G1/G2': 2,
    })
  })

  test('is not known where more are annotated than its walk can have', () => {
    const genes = [gene('G', 5000, 7500), gene('G', 13_000, 15_500)]
    const three = [500, 5000, 9000].map(at => gene('G', at, at + 2500))
    expect(copiesIn('>a>c>d>e>f', genes, three)).toEqual({ G: undefined })
  })

  test('is not known where one more can be from past the region', () => {
    const genes = [
      gene('G1', 5000, 7500),
      facing(gene('EDGE', 21_000, 26_000), -1),
    ]
    const own = [gene('EDGE', 5000, 7500), gene('G1', 8500, 11_000)]
    expect(copiesIn('>a>b>x>c>d>e>f', genes, own)).toEqual({
      'G1/EDGE': undefined,
    })
  })

  test('is known in a repeat only where the length is that of as many', () => {
    // the reference has two, 8 kb apart
    const genes = [gene('G', 5000, 7500), gene('G', 13_000, 15_500)]
    const put = (bp: number) =>
      copiesIn(
        '>a>b>x>c>d>e>f',
        genes,
        [5000, 8100, 13_000 + bp].map(at => gene('G', at, at + 2500)),
        { x: bp },
      )
    expect(put(8000)).toEqual({ G: 3 })
    expect(put(3000)).toEqual({ G: undefined })
    // however many have what is put in with none annotated in it
    const walks = Array.from({ length: 12 }, () => '>a>b>x>c>d>e>f')
    const { byHaplotype } = haplotypeGenes(
      structuresOf([REF, ...walks], { x: 8000 }),
      genes,
      () => [gene('G', 5000, 7500), gene('G', 21_000, 23_500)],
    )
    expect(byHaplotype.get('S1#0')!.groups[0]!.copies).toBeUndefined()
    // two that face each other are no repeat to go by
    const opposed = [gene('G', 5000, 7500), facing(gene('G', 9000, 11_500), -1)]
    expect(
      copiesIn(
        '>a>b>x>c>d>e>f',
        opposed,
        [g1, gene('G', 8100, 10_600), facing(gene('G', 17_000, 19_500), -1)],
        { x: 8000 },
      ),
    ).toEqual({ G: 3 })
  })

  test('is counted with others that a hundredth or more give its name', () => {
    // G2 goes by the name of G1 in one haplotype of `n`
    const other = gene('G2', 13_000, 15_500)
    const groupsOf = (n: number, genes: GeneModel[]) =>
      haplotypeGenes(
        structuresOf([REF, ...Array.from({ length: n }, () => REF)]),
        genes,
        haplotype => [
          g1,
          gene(haplotype === 'S1#0' ? 'G' : 'G2', 13_000, 15_500),
        ],
      ).groups.map(({ names }) => names.join('/'))
    const shorter = { ...other, coding: [{ start: 13_000, end: 13_050 }] }
    expect(groupsOf(99, [g1, shorter])).toEqual(['G/G2'])
    expect(groupsOf(100, [g1, shorter])).toEqual(['G', 'G2'])
    // or that code for as many bases, which near copies do
    expect(groupsOf(100, [g1, other])).toEqual(['G/G2'])
  })

  test('is not one more by a slip in the name of another', () => {
    // x is put in inside OTHER, which one haplotype in 100 calls G
    const other = gene('OTHER', 9000, 15_500)
    const own = (name: string) => ({
      ...gene(name, 9000, 19_500),
      exons: [
        { start: 9000, end: 9100 },
        { start: 13_000, end: 13_100 },
        { start: 19_400, end: 19_500 },
      ],
    })
    const s = structuresOf([
      REF,
      ...Array.from({ length: 101 }, () => '>a>b>c>x>d>e>f'),
    ])
    const { groups, byHaplotype } = haplotypeGenes(s, [other], haplotype => [
      own(haplotype === 'S1#0' ? 'G' : 'OTHER'),
    ])
    expect(groups.map(({ names }) => names)).toEqual([['OTHER'], ['G']])
    const [there, slip] = byHaplotype.get('S1#0')!.groups
    expect(there!.copies).not.toBe(0)
    expect(slip!.copies).toBe(0)
  })

  test('is not told by what lies between the parts of it an inversion takes apart', () => {
    // LONG runs from b into c, which is turned round with d and e
    const long = gene('LONG', 6000, 9500)
    const within = gene('WITHIN', 12_000, 16_000)
    const s = structuresOf([REF, '>a>b<e<d<c>f'])
    const { groups } = haplotypeGenes(s, [long, within], () => [
      gene('LONG', 6000, 8000),
      facing(gene('WITHIN', 12_000, 16_000), -1),
    ])
    expect(groups.map(({ names }) => names.join('/'))).toEqual([
      'LONG',
      'WITHIN',
    ])
    // nor by one on the end of it that is turned round beside the rest
    const linkedIn = (
      walk: string,
      genes: GeneModel[],
      own: GeneModel[],
    ): string[] =>
      haplotypeGenes(structuresOf([REF, walk]), genes, () => own).groups.map(
        ({ names }) => names.join('/'),
      )
    const beside = gene('BESIDE', 8300, 11_800)
    expect(linkedIn('>a>b<c>d>e>f', [long, beside], [beside])).toEqual([
      'LONG',
      'BESIDE',
    ])
    // nor by one put in between
    const between = gene('BETWEEN', 8500, 15_500)
    expect(linkedIn('>a>b>x>y>c>d>e>f', [long, between], [between])).toEqual([
      'LONG',
      'BETWEEN',
    ])
  })

  test('is not known where new sequence as long as it has nothing annotated', () => {
    const own = [g1, gene('G', 8200, 10_700)]
    expect(copiesIn('>a>b>x>c>d>e>f', [g1], own)).toEqual({ G: 2 })
    expect(copiesIn('>a>b>x>c>y>d>e>f', [g1], own)).toEqual({ G: undefined })
    // or goes in further from either G than it is long
    expect(copiesIn('>a>b>x>c>d>y>e>f', [g1], own)).toEqual({ G: 2 })
    expect(copiesIn('>a>b>x>c>d>y>e>f', [g1], own, { y: 8000 })).toEqual({
      G: undefined,
    })
    // but for sequence that ten have and none has one annotated in, unless it is
    // the gene's own again
    const unsaid = (n: number, walk: string) => {
      const s = structuresOf([
        REF,
        '>a>b>z>c>d>e>f',
        ...Array.from({ length: n }, () => walk),
      ])
      const { groups, byHaplotype } = haplotypeGenes(s, [g1], haplotype =>
        haplotype === 'S1#0' ? own : [g1],
      )
      expect(groups).toHaveLength(1)
      return byHaplotype.get('S2#0')!.groups[0]!.copies
    }
    expect(unsaid(9, '>a>b>c>y>d>e>f')).toBeUndefined()
    expect(unsaid(10, '>a>b>c>y>d>e>f')).toBe(1)
    expect(unsaid(1, '>a>b>c>d>y>e>f')).toBe(1)
    expect(unsaid(10, '>a>b>c>d>b>e>f')).toBeUndefined()
    // and one it lacks where the others have it may be anywhere
    expect(unsaid(1, '>a>c>d>y>e>f')).toBeUndefined()
  })

  test('is not one more where sequence put in inside it leaves it in far parts', () => {
    // the end of LONG is 8 kb on from the rest, and a copy is whole there
    const long = gene('LONG', 6000, 9500)
    const own = gene('LONG', 14_000, 17_500)
    expect(copiesIn('>a>b>x>y>c>d>e>f', [long], [own])).toEqual({
      LONG: undefined,
    })
    // and is where all of it is at its place, and not annotated
    const second = gene('LONG', 8300, 11_800)
    // and one more of a repeat, which the length bears out
    const next = gene('LONG', 14_000, 17_500)
    const after = gene('LONG', 22_000, 25_500)
    expect(copiesIn('>a>b>x>y>c>d>e>f', [long, next], [own, after])).toEqual({
      LONG: 3,
    })
    const whole = gene('LONG', 4100, 7600)
    expect(copiesIn('>a>b>x>y>c>d>e>f', [whole], [second])).toEqual({
      LONG: 2,
    })
  })

  test('is not told by a piece of one, but where the length says so', () => {
    // G codes 200 bp, and x and y have some of that annotated
    const pieceOf = (start: number, bp: number) => ({
      ...gene('G', start, start + bp),
      exons: [{ start, end: start + bp }],
    })
    const piece = pieceOf(17_000, 90)
    const walk = '>a>b>c>d>x>y>e>f'
    expect(copiesIn(walk, [g1], [g1, piece])).toEqual({ G: undefined })
    expect(copiesIn(walk, [g1], [g1, pieceOf(17_000, 110)])).toEqual({ G: 2 })
    // the walk has all of it, or little, where a piece is annotated at its place
    const second = gene('G', 17_000, 19_500)
    expect(copiesIn(walk, [g1], [pieceOf(5000, 90), second])).toEqual({ G: 2 })
    const over = {
      ...gene('G', 3900, 7500),
      exons: [
        { start: 3900, end: 3980 },
        { start: 7300, end: 7500 },
      ],
    }
    expect(copiesIn('>a>c>d>e>f', [over], [pieceOf(3900, 80)])).toEqual({
      G: 0,
    })
    // a repeat every 8 kb, and 8 kb more
    const twice = [g1, gene('G', 13_000, 15_500)]
    expect(copiesIn(walk, twice, [...twice, piece])).toEqual({ G: 3 })
    // the new sequence holds a part of it, not the gene
    const s = structuresOf([REF, walk])
    const { insertedGenes, byHaplotype } = haplotypeGenes(s, [g1], () => [
      g1,
      piece,
    ])
    expect(insertedGenes).toEqual([
      { whole: [], partial: [{ names: ['G'], haplotypes: 1, outOf: 1 }] },
    ])
    expect(byHaplotype.get('S1#0')!.insertedPartial).toEqual(new Set(['G']))
  })

  describe('where one runs on out of new sequence that goes in in it', () => {
    // x goes in 3 kb into G, which is 6 kb long
    const long = gene('G', 5000, 11_000)
    const into = gene('G', 5000, 10_900)
    const walk = '>a>b>x>c>d>e>f'
    // of the haplotypes of these annotations, in the order of the first of each
    const copiesOfAll = (
      own: GeneModel[][],
      lengths: Record<string, number>,
      each = walk,
    ) => {
      const s = structuresOf([REF, ...own.map(() => each)], lengths)
      const { byHaplotype } = haplotypeGenes(
        s,
        [long],
        name => own[Number(name.slice(1, -2)) - 1],
      )
      return own.map(
        (_, i) => byHaplotype.get(`S${i + 1}#0`)!.groups[0]!.copies,
      )
    }

    test('is not known where that has room for the rest of another', () => {
      expect(copiesOfAll([[into]], { x: 8000 })).toEqual([undefined])
    })

    test('is one where that is too short to, or lies inside the gene', () => {
      expect(copiesOfAll([[into]], { x: 4000 })).toEqual([1])
      expect(copiesOfAll([[gene('G', 5000, 19_000)]], { x: 8000 })).toEqual([1])
    })

    test('is what nearly all of ten or more with it have annotated', () => {
      const other = gene('G', 13_000, 19_000)
      const one = (n: number) => Array.from({ length: n }, () => [into])
      expect(copiesOfAll(one(10), { x: 8000 })).toEqual(
        Array.from({ length: 10 }, () => 1),
      )
      expect(copiesOfAll(one(9), { x: 8000 })).toEqual(
        Array.from({ length: 9 }, () => undefined),
      )
      // and of the few that have another it is not known
      expect(copiesOfAll([...one(19), [into, other]], { x: 8000 })).toEqual([
        ...Array.from({ length: 19 }, () => 1),
        undefined,
      ])
      // nor of any where a good many have
      expect(
        copiesOfAll([...one(8), [into, other], [into, other]], { x: 8000 }),
      ).toEqual([...Array.from({ length: 8 }, () => undefined), 2, 2])
    })
  })

  test('is not known where its walk goes through it again and no annotation has it', () => {
    const own = gene('G', 5000, 11_000)
    expect(copiesIn('>a>b>c>b>c>d>e>f', [own], [own])).toEqual({ G: undefined })
    expect(
      copiesIn('>a>b>c>b>c>d>e>f', [own], [own, gene('G', 13_000, 19_000)]),
    ).toEqual({ G: 2 })
  })

  test('is not one by what is left of it, or a piece beside it', () => {
    // b is gone, and with it most of what G codes
    const g = { ...gene('G', 5000, 9000) }
    const part = (start: number, end: number, bp: number): GeneModel => ({
      ...gene('G', start, end),
      coding: [{ start, end: start + bp }],
    })
    const whole = { ...g, coding: [{ start: 5000, end: 9000 }] }
    expect(copiesIn('>a>c>d>e>f', [whole], [part(4000, 6500, 2400)])).toEqual({
      G: 0,
    })
    // of two, the first is gone but for a piece annotated past the second
    const two = [gene('G', 5000, 7500), gene('G', 13_000, 15_500)]
    expect(
      copiesIn('>a>c>d>e>f', two, [
        gene('G', 9000, 11_500),
        {
          ...gene('G', 14_000, 14_100),
          exons: [{ start: 14_000, end: 14_020 }],
        },
      ]),
    ).toEqual({ G: 1 })
  })
})

describe('a contig that is not in the region once from side to side', () => {
  // the ends a cut states of a contig that leaves for `pos` with `ownBp` between
  const end = (
    kind: PathEnd['kind'],
    pos = Number.NaN,
    ownBp = Number.NaN,
  ) => ({
    kind,
    pos,
    ownBp,
    reversed: false,
    missingBp: 0,
  })
  const withEnds = (
    graph: ReturnType<typeof graphOf>,
    ends: Record<number, [before: PathEnd, after: PathEnd]>,
  ) => ({
    ...graph,
    paths: graph.paths!.map((path, i) => {
      const [before, after] = ends[i] ?? []
      return before && after
        ? { ...path, ends: { refName: 'REF#0#chr1', before, after } }
        : path
    }),
  })

  test('is not counted where it comes back to it after crossing it', () => {
    // the whole of the reference, then its last node again 10 Mb on
    const again = structuresOf([REF, REF, REF, '>f'], {}, [
      ['REF', 0],
      ['S1', 0],
      ['S2', 0],
      ['S2', 10_000_000],
    ])
    expect(again.haplotypes).toBe(1)
    expect(again.variants).toEqual([])
    expect(again.notCounted.map(n => n.haplotypeName)).toEqual(['S2#0'])
  })

  const broken = graphOf([REF, '>a>b', '>e>f'], {}, [
    ['REF', 0],
    ['S1', 0],
    ['S1', 58_000],
  ])

  test('is where it goes straight on with sequence the graph lacks', () => {
    const s = haplotypeStructures(
      withEnds(broken, {
        1: [end('edge'), end('elsewhere', 16_000, 50_000)],
        2: [end('elsewhere', 8000, 50_000), end('edge')],
      }),
      1000,
    )!
    expect(s.variants).toMatchObject([
      { insertedBp: 50_000, deletedBp: 8000, missingBp: 50_000 },
    ])
  })

  test('is not where it is on the reference elsewhere in between', () => {
    const s = haplotypeStructures(
      withEnds(broken, {
        1: [end('edge'), end('elsewhere', 900_000, 10)],
        2: [end('elsewhere', 930_000, 20), end('edge')],
      }),
      1000,
    )!
    expect(s.haplotypes).toBe(0)
    expect(s.notCounted.map(n => n.haplotypeName)).toEqual(['S1#0'])
  })

  test('is where it goes on over it and back outside', () => {
    // as contigs do from one side of 8p23.1 to the other
    const over = (hapStart: number, leavePos: number, rejoinPos: number) => ({
      name: 'S1#0#chr1',
      hapStart,
      ownBp: 0,
      missingBp: 0,
      leavePos,
      leaveReversed: false,
      leavePasses: 1,
      rejoinPos,
      rejoinReversed: false,
      rejoinPasses: 1,
      fromSteps: true,
    })
    const there = over(-90_000, -5000, 90_000)
    const back = over(-50_000, 95_000, -9000)
    for (const jumps of [[there, back], [there]]) {
      const s = haplotypeStructures(
        { ...graphOf([REF, REF]), departures: departureTable(jumps) },
        1000,
      )!
      expect([s.haplotypes, s.variants, s.notCounted]).toEqual([1, [], []])
    }
  })

  test('is turned round where it switches strand over it on its way in and out', () => {
    const over = (hapStart: number, leavePos: number, rejoinPos: number) => ({
      name: 'S2#0#chr1',
      hapStart,
      ownBp: 0,
      missingBp: 0,
      leavePos,
      leaveReversed: hapStart > 0,
      leavePasses: 1,
      rejoinPos,
      rejoinReversed: hapStart < 0,
      rejoinPasses: 1,
      fromSteps: true,
    })
    const s = haplotypeStructures(
      {
        ...graphOf([REF, REF, turned(REF), turned('>a>d>e>f')]),
        departures: departureTable([
          over(-10, -5000, 90_000),
          over(24_010, -4000, 91_000),
        ]),
      },
      1000,
    )!
    // S3's contig is only stored back to front
    expect(words(s).sort()).toEqual([
      'deletion 4000-12000 1',
      'inversion -4000-90000 1',
    ])
    const drawn = drawnText(s)
    expect(drawn).toContain('all of the region turned round')
    expect(drawn).toContain('runs on past the region')
  })

  test('is not turned round where only what lies beside it is', () => {
    // past the region, back over it to the other strand, and over it again
    const over = (
      hapStart: number,
      [leavePos, leaveReversed]: [number, boolean],
      [rejoinPos, rejoinReversed]: [number, boolean],
    ) => ({
      name: 'S1#0#chr1',
      hapStart,
      ownBp: 0,
      missingBp: 0,
      leavePos,
      leaveReversed,
      leavePasses: 1,
      rejoinPos,
      rejoinReversed,
      rejoinPasses: 1,
      fromSteps: true,
    })
    const s = haplotypeStructures(
      {
        ...graphOf([REF, REF]),
        departures: departureTable([
          over(50_000, [90_000, false], [-9000, false]),
          over(90_000, [-9500, true], [95_000, false]),
        ]),
      },
      1000,
    )!
    expect([s.haplotypes, s.variants]).toEqual([1, []])
  })

  test('is turned round where it breaks off in the part that is', () => {
    // one jump to the other strand, 90 kb over the region, `before` bp along the
    // contig, whose pass is `at`
    const switched = (before: number, at: number) =>
      haplotypeStructures(
        {
          ...graphOf([REF, turned(REF)], {}, [
            ['REF', 0],
            ['S1', at],
          ]),
          departures: departureTable([
            {
              name: 'S1#0#chr1',
              hapStart: before,
              ownBp: 0,
              missingBp: 0,
              leavePos: -5000,
              leaveReversed: at < before,
              leavePasses: 1,
              rejoinPos: 85_000,
              rejoinReversed: at > before,
              rejoinPasses: 1,
              fromSteps: true,
            },
          ]),
        },
        1000,
      )!.variants.length
    // the region in what comes before the jump, which fits what it spans or not
    expect(switched(60_000, 20_000)).toBe(1)
    expect(switched(600_000, 560_000)).toBe(0)
    // and in what comes after
    expect(switched(600_000, 620_000)).toBe(1)
    expect(switched(60_000, 90_000)).toBe(0)
  })

  test('makes no difference where it is in it for less than the threshold', () => {
    const s = structuresOf([REF, REF, '>c'], { c: 900 }, [
      ['REF', 0],
      ['S1', 0],
      ['S1', 10_000_000],
    ])
    expect([s.haplotypes, s.notCounted]).toEqual([1, []])
  })
})

describe('a haplotype with no step on the reference here', () => {
  const across: Departure = {
    name: 'S2#0#chr1',
    hapStart: 500,
    ownBp: 0,
    missingBp: 0,
    leavePos: -3000,
    leaveReversed: false,
    leavePasses: 1,
    rejoinPos: 30_000,
    rejoinReversed: false,
    rejoinPasses: 1,
    fromSteps: true,
  }
  const withDepartures = (departures: Departure[]) =>
    haplotypeStructures(
      { ...graphOf([REF, REF]), departures: departureTable(departures) },
      1000,
    )!

  test('lacks all of the region where its contig skips it, either way round', () => {
    const s = withDepartures([
      across,
      {
        ...across,
        name: 'S3#0#chr1',
        leavePos: 30_000,
        rejoinPos: -3000,
        leaveReversed: true,
        rejoinReversed: true,
      },
    ])
    expect(s.haplotypes).toBe(3)
    expect(words(s)).toEqual(['deletion -3000-30000 2'])
    expect(s.combinations.map(r => r.haplotypeNames)).toEqual([
      ['S2#0', 'S3#0'],
      ['S1#0'],
    ])
    const drawn = haplotypeStructuresSvg(s, [gene('G', 5000, 11_000)], {
      reference: 'REF',
    })
    expect(drawn).toContain('deletion, 33 kb')
    expect(drawn).toContain('removes G')
    expect(drawn).toContain('runs on past the region')
  })

  test('is not said to lack it where its contig comes back over it', () => {
    const switches = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        ...across,
        hapStart: 100_000 * (i + 1),
        leaveReversed: i % 2 === 0,
        rejoinReversed: i % 2 === 1,
      }))
    // two are the ends of an inversion the region lies in
    expect(withDepartures([across, ...switches(2)]).notCounted).toEqual([])
    expect(withDepartures([across, ...switches(4)]).notCounted).toMatchObject([
      { haplotypeName: 'S2#0' },
    ])
    const back = { ...across, leavePos: 30_000, rejoinPos: -3000 }
    expect(withDepartures([across, back]).notCounted).toMatchObject([
      { haplotypeName: 'S2#0' },
    ])
  })

  test('is not said to lack it where what it has instead is not in the graph', () => {
    // an inversion the graph did not align looks the same
    const s = withDepartures([{ ...across, ownBp: 50_000 }])
    expect(s.variants).toEqual([])
    expect(s.notCounted).toEqual([
      { haplotypeName: 'S2#0', because: 'unaligned' },
    ])
    expect(drawnText(s)).toContain(
      '1 cannot be followed across the region, as the graph lacks what they have in place of the region.',
    )
    // and not where that is far shorter than the 33 kb it skips
    const kinds = (ownBp: number) =>
      withDepartures([{ ...across, ownBp }]).variants.map(v => v.kind)
    expect(kinds(6)).toEqual(['deletion'])
    expect(kinds(8000)).toEqual(['replacement'])
    expect(kinds(8500)).toEqual([])
    // or not most of what it has there
    const partly = {
      ...graphOf([REF, REF, '>x'], { x: 9500 }, [
        ['REF', 0],
        ['S1', 0],
        ['S2', 600],
      ]),
      departures: departureTable([{ ...across, ownBp: 18_100 }]),
    }
    expect(haplotypeStructures(partly, 1000)!.variants).toMatchObject([
      { kind: 'replacement', insertedBp: 18_100, missingBp: 8600 },
    ])
    // nor under the threshold, however short what it skips is
    const bp = { a: 100, b: 100, c: 100, d: 100, e: 100, f: 100 }
    const short = {
      ...graphOf([REF, REF], bp),
      departures: departureTable([
        { ...across, leavePos: -50, rejoinPos: 650, ownBp: 900 },
      ]),
    }
    expect(haplotypeStructures(short, 1000)).toMatchObject({
      haplotypes: 2,
      notCounted: [],
    })
  })

  test('is not said to lack it where it has some of what it skips elsewhere', () => {
    const out = {
      ...across,
      hapStart: 90_000,
      leavePos: 29_000,
      rejoinPos: -2000,
      rejoinReversed: true,
    }
    expect(withDepartures([across, out]).notCounted).toEqual([
      { haplotypeName: 'S2#0' },
    ])
    // and is where that is past what it skips
    expect(
      withDepartures([
        across,
        { ...out, leavePos: 40_000, rejoinPos: -4000 },
        {
          ...out,
          hapStart: 100_000,
          leavePos: 41_000,
          leaveReversed: true,
          rejoinPos: -5000,
          rejoinReversed: false,
        },
      ]).haplotypes,
    ).toBe(2)
  })

  test('is named where nothing says that it crosses it', () => {
    const s = withDepartures([{ ...across, rejoinPos: 9000 }])
    expect(s.haplotypes).toBe(1)
    expect(s.notCounted.map(n => n.haplotypeName)).toEqual(['S2#0'])
  })

  test('has in place of it what its own records hold', () => {
    const graph = graphOf([REF, REF, '>x'], {}, [
      ['REF', 0],
      ['S1', 0],
      ['S2', 600],
    ])
    const s = haplotypeStructures(
      { ...graph, departures: departureTable([{ ...across, ownBp: 4200 }]) },
      1000,
    )!
    expect(s.variants).toMatchObject([
      { kind: 'replacement', insertedBp: 4200, missingBp: 200 },
    ])
  })
})

test('what lies in an inversion is drawn over it', () => {
  // the gap and its dashes after the block, whichever the variants begin with
  const s = structuresOf([REF, '>a<e<d<b>f', '>a>b>d>e>f', '>a>b>d>e>f'])
  expect(words(s).sort()).toEqual([
    'deletion 8000-12000 3',
    'inversion 4000-20000 1',
  ])
  const [, rows] = />Haplotypes<(.*)>Variants</.exec(drawnText(s))!
  expect(rows!.lastIndexOf('stroke-dasharray')).toBeGreaterThan(
    rows!.lastIndexOf('stroke-width="1.3"'),
  )
  expect(rows).toContain('stroke-width="1.3"')
})

test('two like insertions of one haplotype are both counted', () => {
  const s = structuresOf([REF, '>a>x>b>c>d>e>f', '>a>x>b>y>c>d>e>f'], {
    b: 900,
    x: 4000,
    y: 3500,
  })
  expect(s.variants.map(v => [v.insertedBp, v.haplotypes])).toEqual([
    [4000, 2],
    [3500, 1],
  ])
})

test('a change is one with the nearest variant it is like, not the first', () => {
  // x and y are within the threshold of each other, and z of y alone
  const lengths = { x: 4000, y: 4900, z: 5800 }
  const put = (id: string) => `>a>${id}>b>c>d>e>f`
  const s = structuresOf(
    [REF, ...['x', 'x', 'x', 'y', 'y', 'z'].map(put)],
    lengths,
  )
  expect(s.variants.map(v => [v.insertedBp, v.haplotypes])).toEqual([
    [4000, 3 + 2],
    [5800, 1],
  ])
  // y's are nearer to z's, where those are 5.4 kb
  const near = structuresOf([REF, ...['x', 'x', 'x', 'y', 'y', 'z'].map(put)], {
    ...lengths,
    z: 5400,
  })
  expect(near.variants.map(v => [v.insertedBp, v.haplotypes])).toEqual([
    [4000, 3],
    [5400, 3],
  ])
})

test('says how many are left out where an inversion ends', () => {
  const s = haplotypeStructures(
    {
      ...graphOf([REF, REF, REF, '>a>b']),
      departures: departureTable([
        {
          name: 'S3#0#chr1',
          hapStart: 8000,
          ownBp: 0,
          missingBp: 0,
          leavePos: 8000,
          leaveReversed: false,
          leavePasses: 1,
          rejoinPos: 90_000,
          rejoinReversed: true,
          rejoinPasses: 1,
          fromSteps: true,
        },
      ]),
    },
    1000,
  )!
  expect(s.notCounted).toEqual([
    { haplotypeName: 'S3#0', because: 'inversionEnd' },
  ])
  expect(drawnText(s)).toContain(
    '1 cannot be followed across the region, as an inversion ends inside it (a wider region may count them).',
  )
})

test('does not blame an inversion that lies around the region', () => {
  const s = haplotypeStructures(
    {
      ...graphOf([REF, REF, '>a>b']),
      departures: departureTable([
        {
          name: 'S2#0#chr1',
          hapStart: 80_000,
          ownBp: 0,
          missingBp: 0,
          leavePos: -5000,
          leaveReversed: false,
          leavePasses: 1,
          rejoinPos: 90_000,
          rejoinReversed: true,
          rejoinPasses: 1,
          fromSteps: true,
        },
      ]),
    },
    1000,
  )!
  expect(s.notCounted).toEqual([{ haplotypeName: 'S2#0' }])
})

test('names who has each variant', () => {
  const s = structuresOf([REF, REF, '>a>d>e>f', '>a>d>e>x>f'])
  expect(
    s.variants.map(v => [structureVariantText(v), v.haplotypeNames]),
  ).toEqual([
    ['deletion, 8 kb', ['S2#0', 'S3#0']],
    ['insertion, 4 kb', ['S3#0']],
  ])
})

test('says at the top how many haplotypes cannot be followed', () => {
  expect(drawnText(structuresOf([REF, REF, '>a>b']))).toContain(
    '1 of the 2 haplotypes this graph has here, against REF. Differences',
  )
  expect(drawnText(structuresOf([REF, REF]))).toContain(
    '1 haplotype, against REF. ',
  )
})

test('has no rows where fewer haplotypes can be followed than cannot', () => {
  const s = structuresOf([REF, '>a>d>e>f', '>a>b', '>a>b>c'])
  const drawn = haplotypeStructuresSvg(s, [gene('G', 5000, 11_000)])
  expect(drawn).toContain(
    'No summary: of the 3 haplotypes this graph has here, 2 cannot be followed across the region.',
  )
  expect(drawn).toContain('G →')
  expect(drawn).toContain('2 haplotypes cannot be followed: their contigs')
  expect(drawn).not.toMatch(/deletion|Haplotypes|1 of 1|missing/)
})

test('the haplotypes come before the variants they are made of', () => {
  const drawn = drawnText(structuresOf([REF, '>a>d>e>f', '>a>d>x>e>f']))
  expect(drawn.indexOf('>Haplotypes<')).toBeGreaterThan(0)
  expect(drawn.indexOf('>Variants<')).toBeGreaterThan(
    drawn.indexOf('>Haplotypes<'),
  )
})

test('a base read forward in the middle of an inversion does not part it', () => {
  const s = structuresOf([REF, '>a<d>c<b>e>f'], { c: 1 })
  expect(words(s)).toEqual(['inversion 4000-12001 1'])
})

test('two repeats of one length at one place are two where what they repeat is not', () => {
  const walks = ['>a>b>c>b>d>e>f', '>a>b>c>c>d>e>f']
  const copied = (s: ReturnType<typeof structuresOf>) =>
    s.variants.map(v => v.copiedFrom.map(({ start }) => start).join()).sort()
  expect(copied(structuresOf([REF, ...walks]))).toEqual(['4000', '8000'])
  expect(copied(structuresOf([REF, ...walks.toReversed()]))).toEqual([
    '4000',
    '8000',
  ])
})

test('a gene kept between the halves of a deletion is not removed', () => {
  const s = structuresOf([REF, '>a>c>e>f'], { b: 5000, c: 900, d: 5000 })
  expect(words(s)).toEqual(['deletion 4000-14900 1'])
  const small = gene('SMALL', 9050, 9850)
  expect(geneEffect(s.variants[0]!, [small], ALONE)).toBeUndefined()
  expect(
    geneEffect(s.variants[0]!, [small, gene('G', 5000, 8000)], ALONE),
  ).toBe('removes G')
})

test('an insertion says which small gene it is in place of', () => {
  const put = variant('insertion', 40_000, 40_900, { insertedBp: 2000 })
  expect(geneEffect(put, [gene('SMALL', 40_050, 40_850)], ALONE)).toBe(
    'in place of SMALL',
  )
})

test('a figure too narrow for its words is drawn all the same', () => {
  const s = structuresOf([REF, '>a>x>b>y>c>d>e>f', '>a>x>b>c>d>e>f'])
  const drawn = haplotypeStructuresSvg(
    s,
    [gene('A_LONG_GENE_NAME', 0, 24_000)],
    {
      width: 100,
    },
  )
  expect(drawn).toContain('width="640"')
})

describe('how many copies the haplotypes have, at the top of the figure', () => {
  const linesOf = (
    walks: readonly string[],
    genes: readonly GeneModel[],
    genesOf?: (haplotype: string) => GeneModel[],
    lengths?: Record<string, number>,
  ) => {
    const s = structuresOf([REF, ...walks], lengths)
    return copyLines(
      s,
      genes,
      genesOf && haplotypeGenes(s, genes, genesOf),
      'REF',
    ).map(({ name, text }) => `${name}: ${text}`)
  }
  const near = [gene('G1', 5000, 7500), gene('G2', 13_000, 15_500)]
  const without = '>a>c>d>e>f'

  test('says how many have each number, the fewest first', () => {
    expect(linesOf([REF, REF, without], near, () => [])).toEqual([
      'G1: REF has 1. Of 3 haplotypes, 1 has none, 2 have 1',
    ])
    // and nothing of a gene all have as many of
    expect(linesOf([REF, '>a>b>c>d>x>e>f'], near, () => near)).toEqual([])
  })

  test('says it once of genes that go together', () => {
    const beside = [near[0]!, gene('G3', 7600, 7900), near[1]!]
    expect(linesOf([REF, without], beside, () => [])).toEqual([
      'G1 and G3, each: REF has 1. Of 2 haplotypes, 1 has none, 1 has 1',
    ])
  })

  test('says where those with none have it past the region', () => {
    const [line] = linesOf([REF, without], near, haplotype =>
      haplotype === 'S2#0' ? [gene('G1', 90_000, 92_500)] : [],
    )
    expect(line).toBe(
      'G1: REF has 1. Of 2 haplotypes, 1 has none here, though 1 of those has it elsewhere, 1 has 1',
    )
  })

  test('names the group where others have another of it in its place', () => {
    // OTHER is where G1 is in S1 and S2, and S3 has neither
    const [line] = linesOf([REF, REF, without], near, haplotype =>
      haplotype === 'S3#0' ? [] : [gene('OTHER', 5000, 7500)],
    )
    expect(line).toBe(
      'G1/OTHER: REF has 1. Of 3 haplotypes, 1 has none, 2 have 1',
    )
  })

  test('is not where the haplotypes cannot be followed', () => {
    const s = structuresOf([REF, without, '>a>b', '>a>b'])
    const drawn = haplotypeStructuresSvg(s, near, {
      haplotypeGenes: haplotypeGenes(s, near, () => []),
    })
    expect(drawn).toContain('No summary')
    expect(drawn).not.toContain('Copies')
  })

  describe('of a repeat inside a gene', () => {
    // G has an exon in c and one in d, and a 2 kb repeat goes in after d
    const long: GeneModel = {
      ...gene('G', 1000, 23_000),
      exons: [
        { start: 1000, end: 1100 },
        { start: 9000, end: 9100 },
        { start: 22_900, end: 23_000 },
      ],
    }
    const lengths = { u: 2000, v: 4000, w: 6000, y: 8000 }
    const put = ['u', 'v', 'w', 'y'].map(id => `>a>b>c>d>${id}>e>f`)

    test('says its length, and how many more or fewer they have', () => {
      expect(
        linesOf(
          [REF, without, '>a>b>d>e>f', ...put],
          [long],
          undefined,
          lengths,
        ),
      ).toEqual([
        'G: a repeat of 2 kb inside it, of which there are 2 fewer to 4 more than in REF, and 2 fewer to 2 more in the middle half of the 7 haplotypes',
      ])
    })

    test('is none where no exon goes with it, or lengths are not whole numbers of one', () => {
      expect(linesOf([REF, ...put], [long], undefined, lengths)).toEqual([])
      expect(
        linesOf([REF, '>a>b>d>e>f', ...put], [long], undefined, {
          u: 2700,
          v: 3300,
          w: 7900,
          y: 11_300,
        }),
      ).toEqual([])
    })
  })
})

describe('the samples', () => {
  const near = [gene('G1', 5000, 7500), gene('G2', 13_000, 15_500)]
  const without = '>a>c>d>e>f'
  // the haplotypes of each sample, in the order of the walks
  const structuresFor = (walks: readonly string[], names: readonly string[]) =>
    haplotypeStructures(
      loadGraph(
        [
          'H\tVN:Z:1.1',
          ...['a', 'b', 'c', 'd', 'e', 'f', 'x'].map(
            id => `S\t${id}\t*\tLN:i:${BP}`,
          ),
          ...[REF, ...walks].map((walk, i) => {
            const [sample, haplotype] = ['REF#0', ...names][i]!.split('#')
            return `W\t${sample}\t${haplotype}\tchr1\t0\t${(BP * walk.length) / 2}\t${walk}`
          }),
        ].join('\n'),
        'toy',
        { referencePath: 'REF#0#chr1' },
      ),
      1000,
    )!
  const samplesOf = (
    walks: readonly string[],
    names: readonly string[],
    genesOf: (name: string) => GeneModel[] | undefined = () => [],
  ) => {
    const s = structuresFor(walks, names)
    return copyLines(s, near, haplotypeGenes(s, near, genesOf), 'REF').map(
      ({ samples }) => samples,
    )
  }

  test('have what both their haplotypes have', () => {
    expect(
      samplesOf(
        [without, without, REF, without, REF, REF],
        ['A#1', 'A#2', 'B#1', 'B#2', 'C#1', 'C#2'],
      ),
    ).toEqual([
      'Of 3 samples with both haplotypes here, added together, 1 has none, 1 has 1, 1 has 2',
    ])
    expect(
      samplesOf([without, REF, REF, REF], ['A#1', 'A#2', 'A#3', 'A#4']),
    ).toEqual(['Of 1 sample with all haplotypes here, added together, 1 has 3'])
  })

  test('are those with every haplotype counted and annotated', () => {
    // B has one, C one whose contig stops, and D one with no annotation
    expect(
      samplesOf(
        [without, REF, without, without, '>a>b', without, REF],
        ['A#1', 'A#2', 'B#1', 'C#1', 'C#2', 'D#1', 'D#2'],
        name => (name === 'D#2' ? undefined : []),
      ),
    ).toEqual([
      'Of 1 sample with both haplotypes here, added together, 1 has 1',
    ])
    expect(samplesOf([without, REF], ['A#1', 'B#1'])).toEqual([undefined])
  })

  test('are not said to have none where they have it past the region', () => {
    expect(
      samplesOf([without, REF], ['A#1', 'A#2'], () => [
        gene('G1', 90_000, 92_500),
      ]),
    ).toEqual([undefined])
  })

  test('of a row are in its title, and under its number where they are few', () => {
    const drawn = drawnText(
      structuresFor(
        [without, without, without, '>a>b>c>d>x>e>f'],
        ['A#1', 'A#2', 'B#0', 'C#1'],
      ),
    )
    expect(drawn).toContain('<title>A#1, A#2, B</title>3 of 4')
    expect(drawn).toContain('<title>C#1</title>1 of 4')
    expect(drawn).toContain('>C#1</text>')
    expect(drawn).not.toContain('>A#1</text>')
  })
})

test('a row is as much longer or shorter as what is drawn of it adds up to', () => {
  // 900 bp in place of the 8 kb, which is too little to draw
  const said = drawnText(
    structuresOf([REF, '>a>d>e>f', '>a>s>d>e>x>f'], { s: 900 }),
  )
    .replaceAll(/<[^>]*>/g, ' ')
    .replaceAll(/[ \u00A0]+/g, ' ')
  expect(said).toContain('8 kb shorter')
  expect(said).toContain('4 kb shorter')
  expect(said).not.toContain('4.9 kb')
  expect(said).not.toContain('3.1 kb')
})

test('a row whose variants cancel out says what is missing and extra', () => {
  // S2 has only the deletion, for the rows to be of combinations
  const s = structuresOf([REF, '>a>c>d>e>x>f', '>a>c>d>e>f', '>a>b<d<c>e>f'])
  const drawn = drawnText(s).replaceAll(/<[^>]*>/g, '|')
  expect(drawn).toMatch(/same length overall\|+4 kb missing, 4 kb extra/)
  expect(drawn).toMatch(/same length overall\|+8 kb turned round/)
  expect(drawn).toMatch(/4 kb shorter\|+[^|]*(?<!missing)\|/)
})

test('several genes a deletion takes out that go on by name are said together', () => {
  const s = structuresOf([REF, '>a>d>e>f'])
  const genes = [gene('G1', 4500, 5500), gene('G2', 8500, 9500)]
  const effect = (here: readonly number[]) =>
    geneEffect(s.variants[0]!, genes, {
      alone: true,
      elsewhere: [],
      stillHave: ({ name }) => ({
        here: { name, haplotypes: here[name === 'G1' ? 0 : 1]!, outOf: 10 },
        elsewhere: { name, haplotypes: 0, outOf: 10 },
        unclear: 0,
        isGone: false,
      }),
    })
  expect(effect([9, 8])).toBe(
    'removes G1 and G2, but 9 of 10 still have another G1, 8 have another G2',
  )
  expect(effect([9, 9])).toBe(
    'removes G1 and G2, but 9 of 10 still have another G1 and another G2',
  )
  expect(effect([9, 0])).toBe(
    'removes G1 and G2, but 9 of 10 still have another G1',
  )
})

test('genes a replacement covers that all go on having are said together', () => {
  const s = structuresOf([REF, '>a>x>y>e>f'])
  const genes = [gene('G1', 4500, 5500), gene('G2', 14_500, 17_500)]
  const effect = (here: readonly number[], outOf = 10) =>
    geneEffect(s.variants[0]!, genes, {
      alone: true,
      elsewhere: [],
      stillHave: ({ name }) => ({
        here: { name, haplotypes: here[name === 'G1' ? 0 : 1]!, outOf },
        elsewhere: { name, haplotypes: 0, outOf },
        unclear: 0,
        isGone: false,
      }),
    })
  expect(s.variants[0]!.kind).toBe('replacement')
  expect(effect([10, 10])).toBe(
    'replaces G1 and part of G2, but all 10 still have both whole',
  )
  expect(effect([8, 0])).toBe(
    'replaces G1 and part of G2, but 8 of 10 still have G1',
  )
  expect(effect([1, 0], 1)).toBe(
    'replaces G1 and part of G2, but 1 of 1 still has G1',
  )
})

test('a gene known to be gone from a stretch replaced is removed, not replaced', () => {
  const s = structuresOf([REF, '>a>x>y>e>f'])
  const genes = [
    gene('LOST', 4500, 5500),
    gene('KEPT', 6000, 7000),
    gene('AWAY', 7200, 7900),
  ]
  const effect = (unclear: number) =>
    geneEffect(s.variants[0]!, genes, {
      alone: true,
      elsewhere: [],
      stillHave: ({ name }) => ({
        here: { name, haplotypes: name === 'KEPT' ? 10 : 0, outOf: 10 },
        elsewhere: { name, haplotypes: name === 'AWAY' ? 3 : 0, outOf: 10 },
        unclear,
        isGone: unclear === 0 && name !== 'KEPT',
      }),
    })
  expect(effect(0)).toBe(
    'removes LOST, replaces KEPT, but all 10 still have it, removes AWAY, which 3 of 10 have elsewhere',
  )
  // and not where that is not known of most
  expect(effect(20)).toContain('replaces LOST and KEPT')
  expect(effect(20)).toContain('the number of LOST is unclear in 20 of 30')
})

test('words beside a row are wrapped by how wide the names in them are', () => {
  const s = structuresOf([REF, '>a>c>d>e>f'])
  const longest = (name: string) =>
    haplotypeStructuresSvg(s, [gene(name, 5000, 7500)])
      .matchAll(/<text x="724"[^>]*>([^<]*)</g)
      .reduce((most, [, line]) => Math.max(most, line!.length), 0)
  const name = (letter: string) => `${letter.repeat(14)} ${letter.repeat(16)}`
  expect(longest(name('a'))).toBeGreaterThan(longest(name('M')))
})

test('a figure with a duplication and an insertion says how they differ', () => {
  const said = 'A duplication is'
  const both = drawnText(
    structuresOf([REF, '>a>b>c>b>c>d>e>f', '>a>b>c>d>x>e>f']),
  )
  expect(both).toContain(said)
  expect(drawnText(structuresOf([REF, '>a>b>c>b>c>d>e>f']))).not.toContain(said)
})

describe('the wider region', () => {
  const s = structuresOf([REF, REF, '>a>d>e>f'])
  const past = (kind: StructureVariant['kind'], start: number, end: number) =>
    widerRegion({ ...s, variants: [{ ...s.variants[0]!, kind, start, end }] })

  test('holds what runs on past this one, on the side it does', () => {
    expect(widerRegion(s)).toBeUndefined()
    expect(past('deletion', -5000, 9000)).toEqual({ start: 0, end: s.end })
    expect(past('deletion', 9000, 30_000)).toEqual({ start: 0, end: 31_000 })
  })

  test('is not for what few have, or an inversion of all of it', () => {
    expect(past('inversion', -5_000_000, 5_000_000)).toBeUndefined()
    expect(past('inversion', 9000, 30_000)).toBeDefined()
    expect(
      widerRegion({
        ...s,
        haplotypes: 100,
        variants: [{ ...s.variants[0]!, start: -5000 }],
      }),
    ).toBeUndefined()
  })
})

describe('a gene is counted as one, once, or not at all', () => {
  const figure = (
    walks: readonly string[],
    genes: readonly GeneModel[],
    genesOf: (haplotype: string) => readonly GeneModel[],
  ) => {
    const s = structuresOf([REF, ...walks])
    const known = haplotypeGenes(s, genes, genesOf)
    const names = known.groups[0]!.names
    return {
      copies: [...known.byHaplotype.values()].map(own => own.groups[0]!.copies),
      names,
      drawn: haplotypeStructuresSvg(s, genes, {
        reference: 'REF',
        haplotypeGenes: known,
      }).replaceAll(/<title>.*?<\/title>|<[^>]+>/gs, ' '),
    }
  }

  test('where the reference has it twice at one place, as two gene ids of one name', () => {
    const two = [gene('G', 4500, 7500), gene('G', 4550, 7500)]
    const { copies, drawn } = figure(
      [REF, '>a>c>d>e>f', '>a>c>d>e>f'],
      two,
      name => (name === 'S1#0' ? two : []),
    )
    expect(copies).toEqual([1, 0, 0])
    expect(drawn).toContain('REF has 1. Of 3 haplotypes, 2 have none, 1 has 1')
    expect(drawn).toContain('removes G')
    expect(drawn).not.toContain('G and G')
  })

  test('not where it is walked twice in one stretch put in, and annotated there once', () => {
    const at = (start: number) => gene('G', start + 500, start + 3500)
    const walks = [REF, '>a>b>c>c>c>d>e>f', '>a>b>c>c>c>d>e>f']
    const once = [at(8000), at(12_000)]
    const copiesWith = (annotated: readonly GeneModel[]) =>
      figure(walks, [at(8000)], name =>
        name === 'S1#0' ? [at(8000)] : annotated,
      ).copies
    expect(copiesWith(once)).toEqual([1, undefined, undefined])
    expect(copiesWith([...once, at(16_000)])).toEqual([1, 3, 3])
  })

  test('not where four in ten of those with the same new sequence have it annotated', () => {
    const { copies, names } = figure(
      [
        ...Array.from({ length: 4 }, () => '>a>x>b>c>d>e>f'),
        ...Array.from({ length: 6 }, () => '>a>b>c>d>x>e>f'),
      ],
      [],
      name => (Number(name.slice(1, -2)) <= 4 ? [gene('N', 4500, 7500)] : []),
    )
    expect(names).toEqual(['N'])
    expect(copies).toEqual([
      ...Array.from({ length: 4 }, () => 1),
      ...Array.from({ length: 6 }, () => undefined),
    ])
  })

  test('by its whole span where a file has no exons for it, so 100 bp kept is not the gene', () => {
    const bare = { ...gene('G', 3900, 7500), exons: [] }
    const { copies, drawn } = figure(
      ['>a>c>d>e>f', '>a>c>d>e>f'],
      [bare],
      () => [],
    )
    expect(copies).toEqual([0, 0])
    expect(drawn).toContain('removes G')
    expect(drawn).not.toContain('still have')
  })
})
