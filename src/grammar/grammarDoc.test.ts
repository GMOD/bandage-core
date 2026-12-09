import { readFileSync, readdirSync } from 'node:fs'

import { staleFiles } from '@jbrowse/autogen'

import {
  GENERATOR,
  grammarDocBlocks,
} from '../../scripts/autogen/grammarDoc.ts'

test('agent-docs/graph-grammar.md shows the fields, tables and marks as they are: run pnpm autogen where it does not', async () => {
  expect(staleFiles(await grammarDocBlocks(), GENERATOR)).toEqual([])
})

test('agent-docs/graph-grammar.md names every module under src/grammar', () => {
  const doc = readFileSync('agent-docs/graph-grammar.md', 'utf8')
  const modules = readdirSync('src/grammar').filter(
    file => file.endsWith('.ts') && !/\.(test|fixture)\.ts$/.test(file),
  )
  expect(modules.filter(file => !doc.includes(`\`${file}\``))).toEqual([])
})
