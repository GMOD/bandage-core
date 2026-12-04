#!/usr/bin/env node
//
// Renders every Graphviz source in img/ to the SVG beside it, with `dot`
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'

for (const source of readdirSync('img').filter(f => f.endsWith('.dot'))) {
  const out = `img/${source.replace(/\.dot$/, '.svg')}`
  execFileSync('dot', ['-Tsvg', `img/${source}`, '-o', out], {
    stdio: 'inherit',
  })
  console.log(`wrote ${out}`)
}
