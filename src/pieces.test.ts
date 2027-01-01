import { loadGraph } from './pipeline'
import { drawnSpec } from './renderer/specFixtures.fixture'
import { walkHighlight, walkLift } from './walkHighlight'
import { walkKey } from './walkKey'

// gbz-base hands a haplotype back as one W line per piece of its walk inside
// the cut: two where the walk leaves the cut's nodes and comes back (a private
// bubble at context 0 or snarls 'none', a copy in a duplication), and two where
// the haplotype is two paths of one contig. The view keys walks by
// `sample#haplotype#contig`, so every piece after the first has to survive
// each place that looks a walk up by name.

const seq = 'A'.repeat(1000)
const S = (...ids: number[]) => ids.map(id => `S\t${id}\t${seq}`)
const L = (...pairs: [number, number][]) =>
  pairs.map(([a, b]) => `L\t${a}\t+\t${b}\t+\t0M`)
const W = (name: string, start: number, end: number, steps: string) =>
  `W\t${name.replaceAll('#', '\t')}\t${start}\t${end}\t${steps}`
const gfa = (...lines: (string | string[])[]) => `${lines.flat().join('\n')}\n`
const nodeNames = (
  ids: Set<string>,
  graph: { nodes: { id: string; name: string }[] },
) =>
  graph.nodes
    .filter(n => ids.has(n.id))
    .map(n => n.name)
    .sort()

// HG002#1 leaves the cut between 2 and 4 through a node the cut does not hold
const leavesAndReturns = gfa(
  'H\tVN:Z:1.1\tRS:Z:GRCh38',
  S(1, 2, 3, 4, 5),
  L([1, 2], [2, 3], [3, 4], [4, 5]),
  W('GRCh38#0#chr1', 0, 5000, '>1>2>3>4>5'),
  W('HG002#1#chr1', 0, 2000, '>1>2'),
  W('HG002#1#chr1', 3000, 5000, '>4>5'),
)

test('a lifted walk holds every piece of its haplotype', () => {
  const graph = loadGraph(leavesAndReturns, 'cut', {
    referencePath: 'GRCh38#0#chr1',
  })
  const lift = walkHighlight(graph, 'HG002#1#chr1')!
  expect(nodeNames(lift.nodeIds, graph)).toEqual(['1', '2', '4', '5'])
  expect(lift.bp).toBe(4000)
})

test("a lifted walk's key states what all its pieces carry", () => {
  const graph = loadGraph(leavesAndReturns, 'cut', {
    referencePath: 'GRCh38#0#chr1',
  })
  const lift = walkLift(
    graph,
    drawnSpec(graph, { walks: [{ name: 'HG002#1#chr1' }] }),
  )!
  const key = walkKey(lift.walks[0]!)
  expect(key.gaps).toBe(', 1 kb out of view')
})

// GRCh38 chr1 in two fragments joined from two cuts, as gbzJoin writes them:
// the reference is two W lines, HG003 bridges the gap through node 3, and
// HG004 is two paths that meet at the gap
const twoFragments = gfa(
  'H\tVN:Z:1.1\tRS:Z:GRCh38',
  S(1, 2, 3, 4, 5),
  L([1, 2], [2, 3], [3, 4], [4, 5]),
  W('GRCh38#0#chr1', 0, 2000, '>1>2'),
  W('GRCh38#0#chr1', 3000, 5000, '>4>5'),
  W('HG003#1#chr1', 0, 5000, '>1>2>3>4>5'),
  W('HG004#1#chr1', 0, 2000, '>1>2'),
  W('HG004#1#chr1', 3000, 5000, '>4>5'),
)

test('the reference lifted over two fragments holds both', () => {
  const graph = loadGraph(twoFragments, 'cut', {
    referencePath: 'GRCh38#0#chr1',
  })
  const lift = walkHighlight(graph, 'GRCh38#0#chr1')!
  expect(nodeNames(lift.nodeIds, graph)).toEqual(['1', '2', '4', '5'])
})
