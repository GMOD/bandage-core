import {
  GENERATOR,
  PROBES,
  cliDocBlocks,
} from '../../scripts/autogen/cliDoc.ts'
import { staleFiles } from '../../scripts/autogen/lib.ts'
import { specPaths } from '../grammar/read'

test('docs/cli.md shows bandage-figure as it is: run pnpm autogen where it does not', () => {
  expect(staleFiles(cliDocBlocks(), GENERATOR)).toEqual([])
})

test('every data key the reader accepts is asked of bandage-figure, but the three that name the graph', () => {
  const asked = [
    'data.url',
    'data.format',
    'data.region',
    ...PROBES.map(probe => probe.key),
  ]
  expect(
    specPaths()
      .map(p => p.path)
      .filter(path => path.startsWith('data.'))
      .filter(path => !asked.some(key => path.startsWith(key))),
  ).toEqual([])
})
