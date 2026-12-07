// docs/api.md's tables, from the TSDoc of every export tagged @category, under
// the heading it names

import { execFileSync } from 'node:child_process'

import { sourceHeader, writeBlocks } from '@jbrowse/autogen'
import { apiTables } from '@jbrowse/autogen/api-tables'

export const GENERATOR = 'scripts/autogen/apiDoc.ts'
const FILE = 'docs/api.md'

const CATEGORIES = [
  'Loading a graph',
  'Layouts',
  'Drawing to a canvas',
  'The graph spec',
  'Figures',
  'Haplotypes',
  'Genes and variants',
]

const sourceFiles = () =>
  execFileSync('git', ['ls-files', 'src/*.ts'], { encoding: 'utf8' })
    .split('\n')
    .filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts'))

export function apiDocBlocks() {
  const header = sourceHeader({
    what: 'the TSDoc of each export tagged `@category`',
    path: 'src',
    url: 'https://github.com/GMOD/bandage-core/tree/main/src',
  })
  return apiTables({
    index: 'src/index.ts',
    files: sourceFiles(),
    categories: CATEGORIES,
  }).map(({ category, table }, i) => ({
    file: FILE,
    name: category,
    content: i === 0 ? `${header}\n\n${table}` : table,
  }))
}

if (import.meta.main) {
  writeBlocks(apiDocBlocks(), GENERATOR)
}
