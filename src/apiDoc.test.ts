import { readFileSync } from 'node:fs'

import * as core from './index'

const MODULES = /\((?:`[\w/]+`(?:, )?)+\)$/

const spans = (text: string) =>
  [...text.matchAll(/`([^`]+)`/g)].map(([, span = '']) => span)

const named = readFileSync('docs/api.md', 'utf8')
  .split('\n')
  .filter(line => line.startsWith('| `'))
  .map(line => line.split('|')[1]?.trim() ?? '')
  .flatMap(cell => {
    const modules = MODULES.exec(cell)?.[0] ?? ''
    return spans(cell.slice(0, cell.length - modules.length)).map(span => ({
      name: /^\w+/.exec(span)?.[0] ?? span,
      modules: spans(modules),
    }))
  })

const exportedBy = (module: string, name: string) =>
  new RegExp(`export (?:async )?(?:const|function|class) ${name}\\b`).test(
    readFileSync(`src/${module}.ts`, 'utf8'),
  )

test('every export docs/api.md names comes from the index, or from the module its row names', () => {
  expect(named.length).toBeGreaterThan(40)
  expect(
    named
      .filter(({ name, modules }) =>
        modules.length === 0
          ? !(name in core)
          : !modules.some(module => exportedBy(module, name)),
      )
      .map(({ name }) => name),
  ).toEqual([])
})
