import { staleFiles } from '@jbrowse/autogen'

import {
  GENERATOR,
  grammarDocBlocks,
} from '../../scripts/autogen/grammarDoc.ts'

test('agent-docs/graph-grammar.md shows the fields and tables as they are: run pnpm autogen where it does not', async () => {
  expect(staleFiles(await grammarDocBlocks(), GENERATOR)).toEqual([])
})
