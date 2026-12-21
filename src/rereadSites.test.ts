import { gfaGraph } from './gfa/gfaTables'
import { rereadSites } from './rereadSites'

const seg = (id: string, sn: string, so: number, len: number, rank: number) =>
  `S\t${id}\t*\tLN:i:${len}\tSN:Z:${sn}\tSO:i:${so}\tSR:i:${rank}`
const link = (a: string, sa: string, b: string, sb: string) =>
  `L\t${a}\t${sa}\t${b}\t${sb}\t0M`

const REFERENCE = [
  seg('r1', 'ref#chr', 0, 1000, 0),
  seg('r2', 'ref#chr', 1000, 5, 0),
  seg('r3', 'ref#chr', 1005, 1000, 0),
  link('r1', '+', 'r2', '+'),
  link('r2', '+', 'r3', '+'),
]

// chr15:23.29 Mb on the HPRC fold10000 tier, small: one assembly's v, a and t
// leave the end of r1; a turns back into the end of r2, 5 bp of reference
// read backwards, and t rejoins its start; v reads either way into a. So a
// route reads a forward, back across r2 and through t and a backwards, and
// round through v into a forward again, as often as it likes
const TURN_CLOSED = [
  ...REFERENCE,
  seg('v', 'alt#chr', 0, 10, 1),
  seg('a', 'alt#chr', 10, 100, 1),
  seg('t', 'alt#chr', 110, 3, 1),
  link('r1', '+', 'v', '+'),
  link('v', '+', 'a', '+'),
  link('v', '-', 'a', '+'),
  link('a', '+', 'r2', '-'),
  link('a', '+', 't', '+'),
  link('t', '+', 'r2', '+'),
]

const graph = (lines: string[]) => gfaGraph(lines.join('\n'))
// by segment name, since the loader may store a segment reversed (`a-`)
const reread = (lines: string[]) => {
  const g = graph(lines)
  const name = new Map(g.nodes.map(node => [node.id, node.name]))
  return [...rereadSites(g).nodes].map(id => name.get(id) ?? id).sort()
}

test('a site a route can go round again is one it rereads: a copy of the reference beside it, and a turn back across the reference that a short inversion closes', () => {
  expect(
    reread([
      ...REFERENCE,
      seg('d', 'alt#chr', 0, 40, 1),
      link('r2', '+', 'd', '+'),
      link('d', '+', 'r2', '+'),
    ]),
  ).toEqual(['d'])
  expect(reread(TURN_CLOSED)).toEqual(['a', 't', 'v'])
})

test('the links a rereading site holds are those among its segments and the reference inside it', () => {
  const g = graph(TURN_CLOSED)
  const { edges } = rereadSites(g)
  const name = new Map(g.nodes.map(node => [node.id, node.name]))
  const joined = [...edges]
    .map(k =>
      [g.edges[k]!.from, g.edges[k]!.to]
        .map(id => name.get(id) ?? id)
        .sort()
        .join(' '),
    )
    .sort()
  // v joins a twice, read either way
  expect(joined).toEqual(['a r2', 'a t', 'a v', 'a v', 'r2 t'])
})

test('no route rereads a turn that cannot come back, a plain inversion, or a graph with walks', () => {
  // without v's turn into a, a reads back across r2 only to leave by the
  // start of r1 against the reference: no route goes on
  expect(
    reread(TURN_CLOSED.filter(line => line !== link('v', '-', 'a', '+'))),
  ).toEqual([])
  expect(
    reread([
      ...REFERENCE,
      seg('x', 'alt#chr', 0, 5, 1),
      link('r1', '+', 'x', '+'),
      link('r1', '+', 'x', '-'),
      link('x', '+', 'r3', '+'),
      link('x', '-', 'r3', '+'),
    ]),
  ).toEqual([])
  const walked = graph([...TURN_CLOSED, 'W\tref\t0\tchr\t0\t2005\t>r1>r2>r3'])
  expect(walked.paths?.length).toBeGreaterThan(0)
  expect(rereadSites(walked).nodes.size).toBe(0)
})
