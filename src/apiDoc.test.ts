import { readFileSync } from 'node:fs'

import { staleFiles } from '@jbrowse/autogen'

import { GENERATOR, apiDocBlocks } from '../scripts/autogen/apiDoc.ts'
import * as core from './index'

test('docs/api.md shows each tagged export as its TSDoc says: run pnpm autogen where it does not', () => {
  expect(staleFiles(apiDocBlocks(), GENERATOR)).toEqual([])
})

test("every name the README's example imports from the package is one the index exports", () => {
  const [, names = ''] =
    /import \{([^}]+)\} from '@jbrowse\/bandage-core'/.exec(
      readFileSync('README.md', 'utf8'),
    ) ?? []
  const imported = names
    .split(',')
    .map(name => name.trim())
    .filter(Boolean)
  expect(imported.length).toBeGreaterThan(0)
  expect(imported.filter(name => !(name in core))).toEqual([])
})
