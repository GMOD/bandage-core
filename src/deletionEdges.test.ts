import { readFileSync } from 'fs'
import { join } from 'path'

import {
  closableLinks,
  deletionDrawing,
  deletionEdges,
  deletionHoverText,
  deletionKey,
} from './deletionEdges'
import { parseGFA } from './gfa-core/index'
import { convertGFAToGraph } from './gfa/gfaConverter'
import { anchorGraph } from './pathAnchoring'
import { canonicalEdgeOrder } from './util/canonicalOrder'
import { computeEdgeCurves, curvePointAt } from './util/geometry'

import type { Graph } from './types'

// isotropic: one scale for both axes, which is every layout but the row ones
const iso = (scale = 1) => ({ scaleX: scale, scaleY: scale })

function graphOf(gfa: string) {
  return convertGFAToGraph(parseGFA(gfa))
}

// Two backbone segments that abut, plus one that resumes 6,000 bp later: only
// the second link is a deletion, and it is worth exactly the gap.
const RGFA =
  'H\tVN:Z:1.0\n' +
  'S\t1\tACGTACGTAC\tSN:Z:GRCh38#0#chr6\tSO:i:1000\tSR:i:0\n' +
  'S\t2\tACGTACGTAC\tSN:Z:GRCh38#0#chr6\tSO:i:1010\tSR:i:0\n' +
  'S\t3\tACGTACGTAC\tSN:Z:GRCh38#0#chr6\tSO:i:7020\tSR:i:0\n' +
  'S\t4\tTTTT\tSN:Z:HG02717#1#chr6\tSO:i:9000\tSR:i:1\n' +
  'L\t1\t+\t2\t+\t0M\n' +
  'L\t2\t+\t3\t+\t0M\n' +
  'L\t2\t+\t4\t+\t0M\n' +
  'L\t4\t+\t3\t+\t0M\n'

test('a backbone link that skips reference is a deletion of the gap', () => {
  const found = deletionEdges(graphOf(RGFA))
  expect(found).toHaveLength(1)
  expect(found[0]).toMatchObject({
    refName: 'GRCh38#0#chr6',
    start: 1020,
    end: 7020,
    bp: 6000,
  })
})

test("a link a collapsed repeat's second copy walks is no deletion", () => {
  // the reference walks 1 and 2 twice, 4 only in its second copy, and the
  // first visits of 1 and 4 lie 30 bp apart; 0 -> 3 still skips 65 bp
  const lengths = [100, 10, 20, 100, 5]
  const gfa = [
    ...lengths.map((n, id) => `S\t${id}\t${'A'.repeat(n)}`),
    'P\tref#0#chr\t0+,1+,2+,1+,4+,2+,3+\t*',
    'P\ta#1#c\t0+,3+\t*',
    ...['0 1', '1 2', '2 1', '1 4', '4 2', '2 3', '0 3'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
  ].join('\n')
  const found = deletionEdges(anchorGraph(graphOf(gfa), 'ref'))
  expect(found.map(d => [d.from, d.to, d.bp])).toEqual([['0+', '3+', 65]])
})

test('a link from one copy of a collapsed repeat to the next is no deletion', () => {
  // the reference walks 1 and 2 in both copies, 5 and 6 only in the first and 7
  // and 8 only in the second; a haplotype going from 5 to 8 changes copy where
  // they differ, 40 bp apart, a copy's length. 1 -> 2 still skips 5 and 6
  const lengths = [100, 10, 20, 100, 0, 5, 5, 5, 5]
  const links = ['0 1', '1 5', '5 6', '6 2', '2 1', '1 7', '7 8', '8 2', '2 3']
  const gfa = [
    ...lengths.flatMap((n, id) => (n ? [`S\t${id}\t${'A'.repeat(n)}`] : [])),
    'P\tref#0#chr\t0+,1+,5+,6+,2+,1+,7+,8+,2+,3+\t*',
    'P\ta#1#c\t0+,1+,5+,8+,2+,1+,7+,8+,2+,3+\t*',
    'P\tb#1#c\t0+,1+,2+,3+\t*',
    ...[...links, '5 8', '1 2'].map(pair => {
      const [from, to] = pair.split(' ')
      return `L\t${from}\t+\t${to}\t+\t0M`
    }),
  ].join('\n')
  const found = deletionEdges(anchorGraph(graphOf(gfa), 'ref'))
  expect(found.map(d => [d.from, d.to, d.bp])).toEqual([['1+', '2+', 10]])
})

test('a link the reference walks at an inverted copy is no deletion', () => {
  // the reference reads 1 and 2 forwards in the first copy, with 5 between,
  // and backwards in the second, where 2- -> 1- is the link 1+ -> 2+
  const lengths = [100, 10, 20, 100, 0, 5, 0, 0, 0, 50]
  const gfa = [
    ...lengths.flatMap((n, id) => (n ? [`S\t${id}\t${'A'.repeat(n)}`] : [])),
    'P\tref#0#chr\t0+,1+,5+,2+,9+,2-,1-,3+\t*',
    'P\ta#1#c\t0+,1+,2+,9+\t*',
    ...[
      '0 + 1 +',
      '1 + 5 +',
      '5 + 2 +',
      '2 + 9 +',
      '9 + 2 -',
      '1 + 2 +',
      '1 - 3 +',
    ].map(link => {
      const [from, fromStrand, to, toStrand] = link.split(' ')
      return `L\t${from}\t${fromStrand}\t${to}\t${toStrand}\t0M`
    }),
  ].join('\n')
  const found = deletionEdges(anchorGraph(graphOf(gfa), 'ref'))
  expect(found).toEqual([])
})

test.each([false, true])(
  'only a link joining the facing sides skips, however it is written (reference reversed: %s)',
  reversed => {
    // 1 and 2 face each other across 5; of the four ways to join a side of 1
    // to a side of 2, written either way round, only 1's right to 2's left
    // skips, whichever way the reference reads them
    const flip = (s: string) => (s === '+' ? '-' : '+')
    const steps = ['0+', '1+', '5+', '2+', '3+']
    const ref = reversed
      ? [...steps].reverse().map(t => `${t.slice(0, -1)}${flip(t.slice(-1))}`)
      : steps
    const joins = [
      ['+', '+', true],
      ['+', '-', false],
      ['-', '+', false],
      ['-', '-', false],
    ] as const
    for (const [fromStrand, toStrand, skips] of joins) {
      for (const link of [
        ['1', fromStrand, '2', toStrand],
        ['2', flip(toStrand), '1', flip(fromStrand)],
      ]) {
        const gfa = [
          ...[100, 10, 20, 100, 0, 5].flatMap((n, id) =>
            n ? [`S\t${id}\t${'A'.repeat(n)}`] : [],
          ),
          `P\tref#0#chr\t${ref.join(',')}\t*`,
          `L\t${link.join('\t')}\t0M`,
        ].join('\n')
        const found = deletionEdges(anchorGraph(graphOf(gfa), 'ref'))
        expect(
          found.map(d => d.bp),
          link.join(' '),
        ).toEqual(skips ? [5] : [])
      }
    }
  },
)

test('adjacent backbone segments are not a deletion', () => {
  // 1 -> 2 abut exactly; a zero gap must not light up, or every link on the
  // backbone would draw as an event
  expect(deletionEdges(graphOf(RGFA)).map(d => d.bp)).not.toContain(0)
})

test('an allele detour is not a deletion, at either end', () => {
  // 2 -> 4 and 4 -> 3 both touch a rank-1 node, which has coordinates on
  // another assembly entirely: a gap computed across them would be meaningless
  const byId = new Map(graphOf(RGFA).nodes.map(n => [n.id, n]))
  const edges = graphOf(RGFA).edges
  for (const { edgeIndex } of deletionEdges(graphOf(RGFA))) {
    const e = edges[edgeIndex]!
    expect(byId.get(e.from)!.stable!.rank).toBe(0)
    expect(byId.get(e.to)!.stable!.rank).toBe(0)
  }
})

// A link joins the END of its first segment, read the way it states, to the
// START of its second. So `L 2 + 3 +` written from the other strand is
// `L 3 - 2 -`, both segments reversed, and minigraph writes links that way.
test('a link stated from the other strand still measures the gap forwards', () => {
  const mirrored = RGFA.replace('L\t2\t+\t3\t+\t0M', 'L\t3\t-\t2\t-\t0M')
  expect(deletionEdges(graphOf(mirrored))[0]).toMatchObject({
    start: 1020,
    end: 7020,
    bp: 6000,
  })
})

// `L 3 + 2 +` is not that link. It leaves the end of 3 and arrives at the start
// of 2: sequence read again, a tandem duplication, which skips nothing. Told
// apart by coordinates alone it was a 6 kb deletion, and with deletion edges
// hidden, the default, the link was not drawn at all.
test('a link back along the reference is a duplication, not a deletion', () => {
  const back = RGFA.replace('L\t2\t+\t3\t+\t0M', 'L\t3\t+\t2\t+\t0M')
  expect(deletionEdges(graphOf(back))).toEqual([])
})

// `L 2 + 3 -` arrives at the END of 3: an inversion junction.
test('a link into the far side of a segment is an inversion, not a deletion', () => {
  const inverted = RGFA.replace('L\t2\t+\t3\t+\t0M', 'L\t2\t+\t3\t-\t0M')
  expect(deletionEdges(graphOf(inverted))).toEqual([])
})

// A graph built without the strands, by hand or by an older snapshot, reads the
// way it always has.
test('a link that states no strands is judged by its coordinates', () => {
  const graph = graphOf(RGFA)
  const bare = {
    ...graph,
    edges: graph.edges.map(({ from, to }) => ({ from, to })),
  }
  expect(deletionEdges(bare)).toHaveLength(1)
})

test('an unanchored graph has no deletions rather than throwing', () => {
  const plain = 'H\tVN:Z:1.0\nS\t1\tACGT\nS\t2\tGGCC\nL\t1\t+\t2\t+\t0M\n'
  expect(deletionEdges(graphOf(plain))).toEqual([])
})

// The real four-strain minigraph slice, so the classification is exercised
// against a graph nobody wrote for this test.
test('finds deletions on the E. coli rGFA slice', () => {
  const gfa = readFileSync(
    join(__dirname, '../test_data/ecoli_rgfa_slice.gfa'),
    'utf8',
  )
  const found = deletionEdges(graphOf(gfa))
  expect(found.length).toBeGreaterThan(0)
  for (const d of found) {
    expect(d.bp).toBeGreaterThan(0)
    expect(d.end).toBeGreaterThan(d.start)
  }
})

test('names the backbone the deletion skips', () => {
  // segment 2 ends at 1020 and 3 starts at 7020, so nothing lies between them
  // here; add one that does and it must be reported
  const withMiddle = RGFA.replace(
    'S\t3\tACGTACGTAC\tSN:Z:GRCh38#0#chr6\tSO:i:7020\tSR:i:0\n',
    'S\t5\tACGTACGTAC\tSN:Z:GRCh38#0#chr6\tSO:i:3000\tSR:i:0\n' +
      'S\t3\tACGTACGTAC\tSN:Z:GRCh38#0#chr6\tSO:i:7020\tSR:i:0\n',
  )
  const [deletion] = deletionEdges(graphOf(withMiddle))
  // both orientations of the bypassed segment, which is what the layout keys by
  expect(deletion!.bypassed.map(id => id.replace(/[+-]$/, ''))).toContain('5')
})

// The arc has to bow without detaching: a deletion is drawn as an alternative
// route to the backbone it skips, so its endpoints stay on the two nodes it
// joins while its middle leaves the straight line between them.
test('a bulge moves the curve off the chord but not its endpoints', () => {
  const from = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]
  const to = [
    { x: 110, y: 0 },
    { x: 210, y: 0 },
  ]
  // where the layout put the reference this deletion skips: off the chord, which
  // is the force-directed case
  const bypassed = [
    { x: 105, y: -60 },
    { x: 105, y: -160 },
  ]
  const flat = computeEdgeCurves(from, to, false, iso())[0]!
  const bowed = computeEdgeCurves(from, to, false, iso(), bypassed)[0]!
  expect([bowed.x0, bowed.y0, bowed.x1, bowed.y1]).toEqual([
    flat.x0,
    flat.y0,
    flat.x1,
    flat.y1,
  ])
  expect(Math.abs(bowed.cy0)).toBeGreaterThan(Math.abs(flat.cy0) + 10)
})

// The amylase 94.2 kb arc: the bow used to take a hardcoded side, so whether it
// landed on the reference it names or ballooned into the empty half of the
// drawing was down to which way the simulation happened to throw that run. On
// that figure the run reached 739 units one way off a 16-unit chord and the arc
// bowed 719 the other -- a loop enclosing nothing, beside the thing it meant.
test('the arc bows to the side the bypassed reference is on', () => {
  const from = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]
  const to = [
    { x: 110, y: 0 },
    { x: 210, y: 0 },
  ]
  const at = (y: number) =>
    computeEdgeCurves(from, to, false, iso(), [
      { x: 105, y },
      { x: 145, y },
    ])[0]!
  // the chord runs along y = 0, so the control points' sign is the side taken
  expect(Math.sign(at(-200).cy0)).toBe(-1)
  expect(Math.sign(at(200).cy0)).toBe(1)
})

// ...and it clears that run rather than cutting through it, which is the other
// half of reading as a route around something.
test('the arc reaches past the reference it bows around', () => {
  const from = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]
  const to = [
    { x: 110, y: 0 },
    { x: 210, y: 0 },
  ]
  const curves = computeEdgeCurves(from, to, false, iso(), [
    { x: 105, y: 300 },
    { x: 145, y: 300 },
  ])
  expect(curvePointAt(curves[0]!, 0.5).y).toBeGreaterThan(300)
})

test('with deletion edges off, a drawing still draws one nothing else bridges', () => {
  const graph = graphOf(RGFA)
  const deletions = deletionEdges(graph)
  const [deletion] = deletions
  expect(deletionDrawing(graph, deletions, false).hidden).toEqual(
    new Set([deletion!.edgeIndex]),
  )
  expect(deletionDrawing(graph, deletions, false).shown).toEqual([])
  expect(deletionDrawing(graph, deletions).shown).toEqual(deletions)
  expect(deletionDrawing(graph, deletions, false)).toBe(
    deletionDrawing(graph, deletions, false),
  )

  const bridged = graphOf(
    RGFA.split('\n')
      .filter(l => !l.includes('\t4\t'))
      .join('\n'),
  )
  const kept = deletionEdges(bridged)
  expect(deletionDrawing(bridged, kept, false).hidden.size).toBe(0)
  expect(deletionDrawing(bridged, kept, false).shown).toEqual(kept)
})

// The cut lost the reference's link from 2 to 3, so either deletion alone
// joins the two halves and only one can be left out: the same one whatever
// order the L lines came in
test('with deletion edges off, which of two bridging deletions is drawn does not hang on the order of the L lines', () => {
  const lines = [
    'S\t1\t*\tLN:i:10\tSN:Z:GRCh38#0#chr6\tSO:i:0\tSR:i:0',
    'S\t2\t*\tLN:i:10\tSN:Z:GRCh38#0#chr6\tSO:i:10\tSR:i:0',
    'S\t3\t*\tLN:i:10\tSN:Z:GRCh38#0#chr6\tSO:i:20\tSR:i:0',
    'S\t4\t*\tLN:i:10\tSN:Z:GRCh38#0#chr6\tSO:i:30\tSR:i:0',
    'L\t1\t+\t2\t+\t0M',
    'L\t3\t+\t4\t+\t0M',
    'L\t1\t+\t3\t+\t0M',
    'L\t2\t+\t4\t+\t0M',
  ]
  const drawn = (gfa: string[]) => {
    const graph = graphOf(gfa.join('\n'))
    return deletionDrawing(graph, deletionEdges(graph), false).shown.map(
      d => `${d.from}>${d.to}`,
    )
  }
  expect(drawn(lines)).toHaveLength(1)
  expect(drawn(lines.toReversed())).toEqual(drawn(lines))
})

// The closable links by search: in the canonical order, a candidate whose ends
// the links not left out and the candidates kept so far already join
function closableBySearch(graph: Graph, candidates: number[]) {
  const linked = new Map<string, string[]>()
  const link = (a: string, b: string) => {
    linked.set(a, [...(linked.get(a) ?? []), b])
    linked.set(b, [...(linked.get(b) ?? []), a])
  }
  const joined = (a: string, b: string) => {
    const seen = new Set([a])
    const stack = [a]
    while (stack.length > 0) {
      for (const next of linked.get(stack.pop()!) ?? []) {
        if (!seen.has(next)) {
          seen.add(next)
          stack.push(next)
        }
      }
    }
    return seen.has(b)
  }
  graph.edges.forEach((e, ei) => {
    if (!candidates.includes(ei)) {
      link(e.from, e.to)
    }
  })
  const closable = new Set<number>()
  for (const { from, to, ei } of canonicalEdgeOrder(
    candidates.map(c => ({ ...graph.edges[c]!, ei: c })),
  )) {
    if (joined(from, to)) {
      closable.add(ei)
    } else {
      link(from, to)
    }
  }
  return closable
}

test('the closable links are the candidates a search finds already joined', () => {
  let seed = 5
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const pick = (n: number) => Math.floor(rand() * n)
  for (let t = 0; t < 300; t++) {
    const n = 1 + pick(30)
    const nodes = Array.from({ length: n }, (_, i) => ({
      id: `n${i}+`,
      name: `n${i}`,
      length: 10,
      depth: 1,
    }))
    const edges = Array.from({ length: pick(2 * n) }, () => ({
      from: nodes[pick(n)]!.id,
      to: nodes[pick(n)]!.id,
    }))
    const graph: Graph = { name: 'g', nodes, edges }
    const candidates = edges.map((_, i) => i).filter(() => rand() < 0.4)
    expect(closableLinks(graph, candidates)).toEqual(
      closableBySearch(graph, candidates),
    )
  }
})

test("a skip's hover names it in the key's words, with its bp where it has them", () => {
  expect(deletionKey('GRCh38 chr5')).toBe('deletion from GRCh38 chr5')
  expect(deletionHoverText('1,839 bp', 'GRCh38 chr5')).toBe(
    'deletion of 1,839 bp from GRCh38 chr5',
  )
  expect(deletionHoverText(undefined, 'GRCh38 chr5')).toBe(
    'deletion from GRCh38 chr5',
  )
  expect(deletionHoverText('50 bp')).toBe(
    'deletion of 50 bp from the reference',
  )
})
