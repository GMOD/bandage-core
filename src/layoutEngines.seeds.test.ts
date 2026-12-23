import { gfaGraph } from './gfa/gfaTables'
import { layoutEngine } from './layoutEngines'
import { forceLayout } from './pipeline'

const drawn = vi.hoisted(() => ({ seeds: [] as number[] }))

// an FMMM whose first drawing crosses itself and whose second does not
vi.mock('@jbrowse/graph-fmmm-layout', () => ({
  fmmmLayout: ({
    graph,
    options,
  }: {
    graph: { nodes: { id: string }[] }
    options: { seed: number }
  }) => {
    drawn.seeds.push(options.seed)
    const slope = options.seed === 1 ? 1 : 0
    return Promise.resolve({
      nodePositions: Object.fromEntries(
        graph.nodes.map(({ id }, i) => [
          id,
          Array.from({ length: 11 }, (_, k) => ({
            x: 100 * k,
            y: 7 * i + slope * (i % 2 === 0 ? 1 : -1) * 100 * (k - 5),
          })),
        ]),
      ),
    })
  },
}))

test('the FMMM engine draws an anchored graph at another seed where the first crosses itself', async () => {
  const graph = gfaGraph(
    [
      'S\tr0\t*\tLN:i:100000\tSN:Z:chr1\tSO:i:0\tSR:i:0',
      'S\tr1\t*\tLN:i:100000\tSN:Z:chr1\tSO:i:100000\tSR:i:0',
      'S\tins\t*\tLN:i:90000\tSN:Z:alt\tSO:i:0\tSR:i:1',
      'L\tr0\t+\tr1\t+\t0M',
      'L\tr0\t+\tins\t+\t0M',
      'L\tins\t+\tr1\t+\t0M',
    ].join('\n'),
  )
  await forceLayout(
    graph,
    { layout: { mode: 'force', engine: 'fmmm' } },
    layoutEngine,
    { width: 1000, height: 400 },
  )
  expect(drawn.seeds).toEqual([1, 2])
})
