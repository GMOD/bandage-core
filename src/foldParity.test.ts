// @vitest-environment node
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

import { foldVariants } from './foldVariants'
import { writeRgfa } from './gfa/writeRgfa'
import { loadGraph } from './pipeline'

// gfa-to-tabix's `fold` ports foldVariants, and its CI holds the port to a
// pinned bandage-core. These hold foldVariants to the gfa-to-tabix release
// .github/actions/gfa-to-tabix pins, so a change to one fold the other lacks
// fails here.

const BINARY = process.env.GFA_TO_TABIX ?? 'gfa-to-tabix'
const probe = spawnSync(BINARY, ['--version'], { encoding: 'utf8' })
const FOUND = probe.status === 0 ? probe.stdout.trim() : undefined
const PINNED = `gfa-to-tabix ${
  /VERSION: v(\S+)/.exec(
    readFileSync(
      path.join(__dirname, '../.github/actions/gfa-to-tabix/action.yml'),
      'utf8',
    ),
  )?.[1]
}`
const VERSION = FOUND === PINNED ? FOUND : undefined

const THRESHOLDS = [5, 50, 500, 5000]
const GRAPHS = 300

type Strand = '+' | '-'

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Segment {
  name: string
  sequence: string
  start: number
  length: number
  rank: number
}

// Rank 0 backbones with deletions, inversions, back links and self-links
// across them, and alleles of a few segments each on other sequences and
// ranks, hung between backbone or allele segments either way round or onto a
// neighbour's far side, some beside a twin of equal lengths so that ties come
// up, with every link written in either of its two spellings. Untangled, every
// allele hangs off a backbone and no stray link joins two alleles.
function randomRgfa(seed: number, tag = '', tangled = true) {
  const rand = mulberry32(seed)
  const int = (lo: number, hi: number) =>
    lo + Math.floor(rand() * (hi - lo + 1))
  const pick = <T>(items: T[]) => items[int(0, items.length - 1)]!
  const chance = (p: number) => rand() < p
  const length = () =>
    chance(0.15) ? int(1, 8000) : Math.max(1, pick(THRESHOLDS) + int(-2, 2))
  const lengths = (count: number) => Array.from({ length: count }, length)

  const ids = Array.from({ length: 200 }, (_, i) => i + 1)
  shuffle(ids, int)
  const segments: Segment[] = []
  const chains: Segment[][] = []
  const links: string[] = []
  const flip = (s: Strand): Strand => (s === '+' ? '-' : '+')
  const addLink = (a: Segment, sa: Strand, b: Segment, sb: Strand) => {
    links.push(
      chance(0.5)
        ? `L\t${a.name}\t${sa}\t${b.name}\t${sb}\t0M`
        : `L\t${b.name}\t${flip(sb)}\t${a.name}\t${flip(sa)}\t0M`,
    )
  }
  const chain = (sequence: string, rank: number, sizes: number[]) => {
    let start = rank === 0 ? 0 : int(0, 3) * 10_000
    const chainSegments = sizes.map(size => {
      const seg = {
        name: `${tag}s${ids[segments.length]}`,
        sequence: `${tag}${sequence}`,
        start,
        length: size,
        rank,
      }
      start += size
      segments.push(seg)
      return seg
    })
    for (let i = 1; i < chainSegments.length; i++) {
      addLink(chainSegments[i - 1]!, '+', chainSegments[i]!, '+')
    }
    chains.push(chainSegments)
    return chainSegments
  }

  const backbones = Array.from({ length: int(1, 2) }, (_, k) =>
    chain(
      chance(0.7) ? `ref#chr${k + 1}` : `chr${k + 1}`,
      0,
      lengths(int(3, 9)),
    ),
  )
  for (const backbone of backbones) {
    for (let d = int(0, 2); d > 0; d--) {
      const i = int(0, backbone.length - 3)
      const j = int(i + 2, backbone.length - 1)
      addLink(backbone[i]!, '+', backbone[j]!, chance(0.85) ? '+' : '-')
    }
    for (let n = int(0, 3); n > 0; n--) {
      const i = int(1, backbone.length - 2)
      const j = Math.min(backbone.length - 2, i + int(0, 2))
      const [prev, first, last, next] = [i - 1, i, j, j + 1].map(
        k => backbone[k]!,
      )
      switch (int(0, 3)) {
        case 0:
          addLink(prev!, '+', last!, '-')
          addLink(first!, '-', next!, '+')
          break
        case 1:
          addLink(last!, '+', first!, '+')
          break
        case 2:
          addLink(first!, '+', first!, chance(0.5) ? '+' : '-')
          break
        default: {
          const allele = chain(`asm${int(1, 4)}#chr`, int(1, 3), lengths(2))
          addLink(prev!, '+', allele[0]!, '+')
          addLink(allele[1]!, '+', next!, '-')
        }
      }
    }
  }

  for (let n = int(2, 9); n > 0; n--) {
    const host = !tangled || chance(0.6) ? pick(backbones) : pick(chains)
    const i = int(0, host.length - 1)
    const left = host[i]!
    const right =
      tangled && chance(0.1)
        ? pick(segments)
        : host[Math.min(host.length - 1, i + int(0, 3))]!
    const reversed = chance(0.3)
    const sizes = lengths(int(1, 4))
    for (let copies = chance(0.3) ? 2 : 1; copies > 0; copies--) {
      const allele = chain(`asm${int(1, 4)}#chr`, int(1, 3), sizes)
      const [first, last] = [allele[0]!, allele.at(-1)!]
      if (!chance(0.08)) {
        addLink(left, '+', reversed ? last : first, reversed ? '-' : '+')
      }
      if (!chance(0.08)) {
        addLink(reversed ? first : last, reversed ? '-' : '+', right, '+')
      }
      if (tangled && allele.length > 2 && chance(0.2)) {
        addLink(allele[1]!, '+', pick(segments), chance(0.5) ? '+' : '-')
      }
    }
  }

  for (let n = tangled ? int(0, 2) : 0; n > 0; n--) {
    const a = pick(segments)
    addLink(a, chance(0.5) ? '+' : '-', chance(0.1) ? a : pick(segments), '+')
  }
  if (chance(0.1)) {
    links.push(pick(links))
  }

  const sLines = segments.map(
    s =>
      `S\t${s.name}\t*\tLN:i:${s.length}\tSN:Z:${s.sequence}\tSO:i:${s.start}\tSR:i:${s.rank}`,
  )
  shuffle(sLines, int)
  shuffle(links, int)
  return [...sLines, ...links]
}

function shuffle<T>(items: T[], int: (lo: number, hi: number) => number) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = int(0, i)
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
}

// The reference the path GFAs name, which gfa-to-tabix asks for once a GFA's
// paths name more than one assembly
const REFERENCE = 'ref'

function bandageFold(gfa: string, below: number) {
  const graph = loadGraph(gfa, 'parity.gfa', { referencePath: REFERENCE })
  return writeRgfa(foldVariants({ ...graph, paths: undefined }, below))
}

function run(args: string[], stdin: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(BINARY, args, { stdio: ['pipe', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk: string) => (stderr += chunk))
    child.on('error', reject)
    child.on('close', code => {
      if (code === 0) {
        resolve()
      } else {
        reject(
          new Error(`${BINARY} ${args.join(' ')} exited ${code}: ${stderr}`),
        )
      }
    })
    child.stdin.end(stdin)
  })
}

const flipped = (side: string) =>
  `${side.slice(0, -1)}${side.endsWith('+') ? '-' : '+'}`

// A link row in the one of its two spellings that sorts first: bandage-core
// states a link as it reads along the reference, gfa-to-tabix's fold as the
// file did, and `L a + b +` is `L b - a -`
function oneSpelling(row: string) {
  const cols = row.split('\t')
  const [kind, from = '', to = ''] = cols.slice(3, 6)
  const turned = [flipped(to), flipped(from)]
  return kind === 'L' && turned.join('\t') < `${from}\t${to}`
    ? [
        ...cols.slice(0, 4),
        ...turned,
        ...cols.slice(10),
        ...cols.slice(6, 10),
      ].join('\t')
    : row
}

function rows(prefix: string) {
  const [header = '', ...body] = new TextDecoder()
    .decode(gunzipSync(readFileSync(`${prefix}.graph.bed.gz`)))
    .split('\n')
  return [header, ...body.map(oneSpelling).sort()].join('\n')
}

// The rows `gfa-to-tabix -` files bandage-fold's output under, and the rows
// `gfa-to-tabix fold` writes for the same graph
async function bothFolds(gfa: string, below: number, dir: string, tag: string) {
  const js = path.join(dir, `${tag}.js`)
  const rs = path.join(dir, `${tag}.rs`)
  await Promise.all([
    run(['-', '--layout', 'contig', '-o', js], bandageFold(gfa, below)),
    run(
      [
        'fold',
        '-',
        '--below',
        `${below}`,
        ...(/^P\t/m.test(gfa) ? ['--reference', REFERENCE] : []),
        '--layout',
        'contig',
        '-o',
        rs,
      ],
      gfa,
    ),
  ])
  return { js: rows(js), rs: rows(rs) }
}

function segment(
  name: string,
  sequence: string,
  start: number,
  length: number,
  rank: number,
) {
  return `S\t${name}\t*\tLN:i:${length}\tSN:Z:${sequence}\tSO:i:${start}\tSR:i:${rank}`
}

function link(a: string, sa: Strand, b: string, sb: Strand) {
  return `L\t${a}\t${sa}\t${b}\t${sb}\t0M`
}

const gfa = (lines: string[]) => [...lines, ''].join('\n')

// One graph per behaviour that took care to port, so a failure names it.
// Each folds at 1000 bp.
const GOLDEN = {
  // a 6 kb allele hung reversed between r2 and r3, its own links and the
  // backbone's written on the minus strand: the merged runs' links must land
  // on the merged segments' outer ends
  'reverse-strand links': gfa([
    segment('r1', 'ref#chr', 0, 1000, 0),
    segment('r2', 'ref#chr', 1000, 1000, 0),
    segment('r3', 'ref#chr', 2000, 1000, 0),
    segment('r4', 'ref#chr', 3000, 1000, 0),
    segment('x1', 'a#chr', 0, 3000, 1),
    segment('x2', 'a#chr', 3000, 3000, 1),
    link('r2', '-', 'r1', '-'),
    link('r2', '+', 'r3', '+'),
    link('r4', '-', 'r3', '-'),
    link('r2', '+', 'x2', '-'),
    link('x2', '-', 'x1', '-'),
    link('x1', '-', 'r3', '+'),
  ]),
  // r1>x>y>r4 skips 2 kb through two 10 bp alleles, y's stand-in z making a
  // second route between the same two places
  'a large route through small alleles': gfa([
    segment('r1', 'ref#chr', 0, 1000, 0),
    segment('r2', 'ref#chr', 1000, 1000, 0),
    segment('r3', 'ref#chr', 2000, 1000, 0),
    segment('r4', 'ref#chr', 3000, 1000, 0),
    segment('x', 'a#chr', 0, 10, 1),
    segment('y', 'b#chr', 0, 10, 2),
    segment('z', 'c#chr', 0, 10, 2),
    link('r1', '+', 'r2', '+'),
    link('r2', '+', 'r3', '+'),
    link('r3', '+', 'r4', '+'),
    link('r1', '+', 'x', '+'),
    link('x', '+', 'y', '+'),
    link('y', '+', 'r4', '+'),
    link('x', '+', 'z', '+'),
    link('z', '+', 'r4', '+'),
  ]),
  // a 4 kb allele whose second segment a kept link leaves: it merges into
  // two runs, and the backbone either side of it into one each
  'run merging': gfa([
    segment('r1', 'ref#chr', 0, 1000, 0),
    segment('r2', 'ref#chr', 1000, 1000, 0),
    segment('r3', 'ref#chr', 2000, 1000, 0),
    segment('r4', 'ref#chr', 3000, 1000, 0),
    segment('a1', 'a#chr', 0, 1000, 1),
    segment('a2', 'a#chr', 1000, 1000, 1),
    segment('a3', 'a#chr', 2000, 1000, 1),
    segment('a4', 'a#chr', 3000, 1000, 1),
    segment('small', 'b#chr', 0, 10, 1),
    link('r1', '+', 'r2', '+'),
    link('r2', '+', 'r3', '+'),
    link('r3', '+', 'r4', '+'),
    link('r1', '+', 'a1', '+'),
    link('a1', '+', 'a2', '+'),
    link('a2', '+', 'a3', '+'),
    link('a3', '+', 'a4', '+'),
    link('a4', '+', 'r4', '+'),
    link('a2', '+', 'r4', '+'),
    link('r2', '+', 'small', '+'),
    link('small', '+', 'r3', '+'),
  ]),
  // big's ends each have two equally near ways back to the backbone; the
  // fold keeps the lower id, s10 over s9, though s9 comes first
  'ties to the lowest id': gfa([
    segment('r1', 'ref#chr', 0, 1000, 0),
    segment('r2', 'ref#chr', 1000, 1000, 0),
    segment('s9', 'p#chr', 0, 10, 1),
    segment('s10', 'q#chr', 0, 10, 1),
    segment('m', 'u#chr', 0, 5, 2),
    segment('t9', 'v#chr', 0, 10, 1),
    segment('t10', 'w#chr', 0, 10, 1),
    segment('big', 'x#chr', 0, 5000, 3),
    link('r1', '+', 'r2', '+'),
    link('r1', '+', 't9', '+'),
    link('r1', '+', 't10', '+'),
    link('t9', '+', 'm', '+'),
    link('t10', '+', 'm', '+'),
    link('m', '+', 'big', '+'),
    link('big', '+', 's9', '+'),
    link('big', '+', 's10', '+'),
    link('s9', '+', 'r2', '+'),
    link('s10', '+', 'r2', '+'),
  ]),
  // big's ends lead only into l1 and l2, whose way back runs through big;
  // y, linked into big's last segment, is kept as its way to the backbone
  'ends that loop back into the allele': gfa([
    segment('r1', 'ref#chr', 0, 1000, 0),
    segment('r2', 'ref#chr', 1000, 1000, 0),
    segment('r3', 'ref#chr', 2000, 1000, 0),
    segment('l1', 'p#chr', 0, 50, 1),
    segment('l2', 'p#chr', 50, 50, 1),
    segment('x1', 'x#chr', 0, 400, 2),
    segment('x2', 'x#chr', 400, 400, 2),
    segment('x3', 'x#chr', 800, 400, 2),
    segment('y', 'q#chr', 0, 100, 1),
    link('r1', '+', 'r2', '+'),
    link('r2', '+', 'r3', '+'),
    link('l1', '+', 'l2', '+'),
    link('l1', '+', 'x1', '+'),
    link('x1', '+', 'x2', '+'),
    link('x2', '+', 'x3', '+'),
    link('x3', '+', 'l2', '+'),
    link('r2', '+', 'y', '+'),
    link('y', '+', 'x3', '+'),
  ]),
  // a path GFA whose reference reads b reversed: b reads forward after the
  // flip, joined to a and c, and the 5 kb detour through x stays
  'a reference step read reversed': gfa([
    'S\ta\t*\tLN:i:1000',
    'S\tb\t*\tLN:i:100',
    'S\tc\t*\tLN:i:1000',
    'S\tx\t*\tLN:i:5000',
    link('a', '+', 'b', '-'),
    link('b', '-', 'c', '+'),
    link('a', '+', 'x', '+'),
    link('x', '+', 'c', '+'),
    'P\tref\ta+,b-,c+\t*',
    'P\talt\ta+,x+,c+\t*',
  ]),
  // a path GFA whose other path reads its allele reversed, in place of 2 kb
  // of reference: y and x merge into one 600 bp allele
  'an allele step read reversed': gfa([
    'S\ta\t*\tLN:i:1000',
    'S\tb\t*\tLN:i:2000',
    'S\tc\t*\tLN:i:1000',
    'S\tx\t*\tLN:i:300',
    'S\ty\t*\tLN:i:300',
    link('a', '+', 'b', '+'),
    link('b', '+', 'c', '+'),
    link('a', '+', 'y', '-'),
    link('y', '-', 'x', '-'),
    link('x', '-', 'c', '+'),
    'P\tref\ta+,b+,c+\t*',
    'P\talt\ta+,y-,x-,c+\t*',
  ]),
  // the smallest of randomRgfa's graphs gfa-to-tabix 4.0.0 folded apart from
  // foldVariants: its fold wrote a link stated twice as two rows, where both
  // folds now keep its first statement only
  'a link stated twice': gfa([
    segment('r1', 'ref#chr', 0, 1000, 0),
    link('r1', '+', 'r1', '+'),
    link('r1', '+', 'r1', '+'),
  ]),
}

// A node's id carries the strand of the first link naming its segment, so a
// tie broken on ids would keep `p` or `p,1` by how the big-p link is spelled.
// Both folds break it on the name and keep `p` either way.
const tieBySpelling = (bigToP: string) =>
  gfa([
    segment('r1', 'ref#chr', 0, 1000, 0),
    segment('r2', 'ref#chr', 1000, 1000, 0),
    segment('p', 'p#chr', 0, 10, 1),
    segment('p,1', 'q#chr', 0, 10, 1),
    segment('big', 'x#chr', 0, 5000, 2),
    link('r1', '+', 'r2', '+'),
    link('r1', '+', 'big', '+'),
    bigToP,
    link('big', '+', 'p,1', '+'),
    link('p', '+', 'r2', '+'),
    link('p,1', '+', 'r2', '+'),
  ])
const TIE_BY_SPELLING = tieBySpelling(link('p', '-', 'big', '-'))

test('a tie does not turn on how a link is spelled', () => {
  for (const bigToP of [
    link('big', '+', 'p', '+'),
    link('p', '-', 'big', '-'),
  ]) {
    expect(bandageFold(tieBySpelling(bigToP), 1000)).toMatch(/^S\tp\t/m)
  }
})

describe('golden folds', () => {
  test.each(Object.entries(GOLDEN))('%s', (_, graph) => {
    expect(bandageFold(graph, 1000)).toMatchSnapshot()
  })
})

// Untangled, since where a way back to the backbone runs through other alleles
// the second fold can keep a different part of a small one, a known gap
test(`${GRAPHS} random rGFA graphs folded twice fold as once at the larger size`, () => {
  const failures: string[] = []
  for (let seed = 0; seed < GRAPHS; seed++) {
    const text = gfa(randomRgfa(seed, '', false))
    const graph = { ...loadGraph(text, 'twice.gfa'), paths: undefined }
    THRESHOLDS.forEach((small, k) => {
      for (const large of THRESHOLDS.slice(k + 1)) {
        const once = writeRgfa(foldVariants(graph, large))
        const twice = writeRgfa(foldVariants(foldVariants(graph, small), large))
        if (twice !== once) {
          failures.push(
            `randomRgfa(${seed}) folded at ${small} then ${large} bp\n${text}\n${lineDiff(once, twice)}`,
          )
        }
      }
    })
  }
  expect(failures.slice(0, 3).join('\n\n')).toBe('')
})

const where = 'GFA_TO_TABIX or PATH'

test.runIf([process.env.CI, process.env.GFA_TO_TABIX].some(Boolean))(
  `${PINNED}, the release CI pins, runs from ${where} under CI or a set GFA_TO_TABIX`,
  () => {
    expect(FOUND).toBe(PINNED)
  },
)

describe.skipIf(!VERSION)(
  VERSION
    ? `foldVariants matches ${VERSION} fold`
    : `foldVariants against gfa-to-tabix: skipped, ${FOUND ?? 'none'} on ${where} where CI pins ${PINNED}`,
  () => {
    let dir: string
    beforeAll(() => {
      dir = mkdtempSync(path.join(tmpdir(), 'fold-parity-'))
    })
    afterAll(() => {
      rmSync(dir, { recursive: true, force: true })
    })

    test.each(Object.entries(GOLDEN))('%s', async (name, graph) => {
      const { js, rs } = await bothFolds(
        graph,
        1000,
        dir,
        name.replace(/\W/g, '_'),
      )
      expect(rs).toEqual(js)
    })

    test('a tie does not turn on how a link is spelled', async () => {
      const { js, rs } = await bothFolds(TIE_BY_SPELLING, 1000, dir, 'spelling')
      expect(rs).toEqual(js)
    })

    test(`${GRAPHS} random rGFA graphs at ${THRESHOLDS.join(', ')} bp`, async () => {
      const seeds = Array.from({ length: GRAPHS }, (_, seed) => seed)
      const all = gfa(seeds.flatMap(seed => randomRgfa(seed, `g${seed}_`)))
      const failures = await Promise.all(
        THRESHOLDS.map(async below => {
          const batch = await bothFolds(all, below, dir, `all-${below}`).catch(
            (e: unknown) => String(e),
          )
          if (typeof batch !== 'string' && sameRows(batch)) {
            return []
          }
          const seedFailures = await failingSeeds(seeds, below, dir)
          return seedFailures.length > 0
            ? seedFailures
            : [
                `all ${GRAPHS} graphs in one file folded at ${below} bp, though each alone matches\n${typeof batch === 'string' ? batch : rowDiff(batch).split('\n').slice(0, 20).join('\n')}`,
              ]
        }),
      )
      expect(failures.flat().slice(0, 3).join('\n\n')).toBe('')
    })
  },
)

const sameRows = ({ js, rs }: { js: string; rs: string }) => js === rs

// Each graph on its own, which only a failed batch pays for
async function failingSeeds(seeds: number[], below: number, dir: string) {
  const failures: string[] = []
  for (const seed of seeds) {
    const graph = gfa(randomRgfa(seed))
    const folds = await bothFolds(graph, below, dir, `${seed}-${below}`).catch(
      (e: unknown) => String(e),
    )
    if (typeof folds === 'string' || !sameRows(folds)) {
      failures.push(
        `randomRgfa(${seed}) folded at ${below} bp\n${graph}\n${typeof folds === 'string' ? folds : rowDiff(folds)}`,
      )
    }
  }
  return failures
}

function rowDiff({ js, rs }: { js: string; rs: string }) {
  const a = js.split('\n')
  const b = rs.split('\n')
  return [
    ...unmatched(a, b).map(row => `bandage-fold only: ${row}`),
    ...unmatched(b, a).map(row => `gfa-to-tabix fold only: ${row}`),
  ].join('\n')
}

function lineDiff(once: string, twice: string) {
  const a = once.split('\n')
  const b = twice.split('\n')
  return [
    ...unmatched(a, b).map(row => `once only: ${row}`),
    ...unmatched(b, a).map(row => `twice only: ${row}`),
  ].join('\n')
}

// The lines of one side the other lacks, a line there n times matching n here
function unmatched(lines: string[], others: string[]) {
  const left = new Map<string, number>()
  for (const line of others) {
    left.set(line, (left.get(line) ?? 0) + 1)
  }
  return lines.filter(line => {
    const count = left.get(line) ?? 0
    left.set(line, count - 1)
    return count <= 0
  })
}
