import { staleFiles } from '../../scripts/autogen/lib.ts'
import { GENERATOR, specDocBlocks } from '../../scripts/autogen/specDoc.ts'

test('docs/spec.md shows the reader as it is: run pnpm autogen where it does not', () => {
  expect(staleFiles(specDocBlocks(), GENERATOR)).toEqual([])
})
