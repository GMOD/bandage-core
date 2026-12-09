// Every generated block in the repo's docs, in one run: `pnpm autogen` writes
// them, `pnpm autogen --check` names each stale one and writes nothing

import { runAutogen } from '@jbrowse/autogen'

runAutogen([
  {
    name: 'spec reference',
    argv: [
      'node',
      '--experimental-transform-types',
      '--no-warnings',
      '--import',
      '@jbrowse/autogen/register',
      'scripts/autogen/specDoc.ts',
    ],
  },
  {
    name: 'spec schema',
    argv: [
      'node',
      '--experimental-transform-types',
      '--no-warnings',
      '--import',
      '@jbrowse/autogen/register',
      'scripts/autogen/specSchema.ts',
    ],
  },
  {
    name: 'grammar fields',
    argv: [
      'node',
      '--experimental-transform-types',
      '--no-warnings',
      '--import',
      '@jbrowse/autogen/register',
      'scripts/autogen/grammarDoc.ts',
    ],
  },
  {
    name: 'api reference',
    argv: [
      'node',
      '--experimental-transform-types',
      '--no-warnings',
      '--import',
      '@jbrowse/autogen/register',
      'scripts/autogen/apiDoc.ts',
    ],
  },
  {
    name: 'cli reference',
    argv: [
      'node',
      '--experimental-transform-types',
      '--no-warnings',
      '--import',
      '@jbrowse/autogen/register',
      'scripts/autogen/cliDoc.ts',
    ],
  },
])
