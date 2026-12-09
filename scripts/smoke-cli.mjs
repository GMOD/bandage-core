#!/usr/bin/env node
//
// Runs the built bandage-figure and bandage-fold on committed inputs, so a
// bundle that builds but fails as it loads or draws stops CI and a release.
//
//   pnpm build && pnpm smoke
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const work = mkdtempSync(path.join(tmpdir(), 'bandage-smoke-'))
const svg = path.join(work, 'figure.svg')
const gfa = path.join(work, 'folded.gfa')

const run = (cli, args) => {
  console.log(`node ${cli} ${args.join(' ')}`)
  return execFileSync('node', [cli, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

const failures = []
const expect = (ok, problem) => {
  if (!ok) {
    failures.push(problem)
  }
}

try {
  run('dist/cli/figure.js', ['figures/kiv2_walks.json', '-o', svg])
  const figure = readFileSync(svg, 'utf8')
  expect(figure.startsWith('<svg'), `${svg} does not start <svg`)
  expect(figure.trimEnd().endsWith('</svg>'), `${svg} does not end </svg>`)
  expect(figure.includes('<path'), `${svg} draws no path`)

  run('dist/cli/fold.js', [
    'figures/kiv2_walks.gfa.gz',
    '--below',
    '50',
    '-o',
    gfa,
  ])
  const lines = readFileSync(gfa, 'utf8').split('\n')
  expect(lines[0]?.startsWith('H\t'), `${gfa} has no header`)
  expect(
    lines.some(line => line.startsWith('S\t')),
    `${gfa} has no segment`,
  )
} catch (error) {
  failures.push(String(error.stderr || error.message))
} finally {
  rmSync(work, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`smoke test failed:\n${failures.join('\n')}`)
  process.exitCode = 1
} else {
  console.log('smoke test passed')
}
