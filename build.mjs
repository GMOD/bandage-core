import { execFileSync } from 'node:child_process'
import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'

import { build } from 'esbuild'

rmSync('dist', { recursive: true, force: true })

const isModule = file =>
  file.endsWith('.ts') &&
  !file.endsWith('.d.ts') &&
  !/\.(test|bench|fixture)\.ts$/.test(file)

const modules = readdirSync('src', { recursive: true }).filter(isModule)

await build({
  entryPoints: modules.map(file => path.join('src', file)),
  bundle: true,
  format: 'esm',
  splitting: true,
  outdir: 'dist',
  outbase: 'src',
  chunkNames: 'chunks/[name]-[hash]',
  packages: 'external',
  logLevel: 'info',
})
for (const cli of [
  'dist/cli/figure.js',
  'dist/cli/fold.js',
  'dist/cli/haplotypes.js',
]) {
  writeFileSync(cli, `#!/usr/bin/env node\n${readFileSync(cli, 'utf8')}`)
}

execFileSync('tsc', ['-p', 'tsconfig.build.json'], { stdio: 'inherit' })

// The source imports extensionless or by `./file.ts`, as a bundler resolves
// them, and tsc copies that into the declarations. A consumer on
// node16/nodenext resolution cannot follow `./pipeline` or `./pipeline.ts`, so
// each relative specifier gets the `.js` (or `/index.js`) naming the
// declaration file beside it.
function withExtension(file, stated) {
  if (stated.endsWith('.js')) {
    return stated
  }
  const spec = stated.replace(/\.ts$/, '')
  const base = path.resolve(path.dirname(file), spec)
  if (existsSync(`${base}.d.ts`)) {
    return `${spec}.js`
  }
  if (existsSync(path.join(base, 'index.d.ts'))) {
    return `${spec}/index.js`
  }
  throw new Error(`${file}: cannot resolve ${stated}`)
}

for (const entry of readdirSync('dist/types', {
  recursive: true,
  withFileTypes: true,
})) {
  if (entry.isFile() && entry.name.endsWith('.d.ts')) {
    const file = path.join(entry.parentPath, entry.name)
    const text = readFileSync(file, 'utf8')
    const fixed = text.replaceAll(
      /(\bfrom\s+|\bimport\s*\(\s*)(['"])(\.\.?(?:\/[^'"]*)?)\2/g,
      (_, lead, quote, spec) =>
        `${lead}${quote}${withExtension(file, spec)}${quote}`,
    )
    if (fixed !== text) {
      writeFileSync(file, fixed)
    }
  }
}
