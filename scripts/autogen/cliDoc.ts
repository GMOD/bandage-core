// docs/cli.md's generated blocks: the example spec as figures/ holds it, what
// bandage-figure does with each `data` key for each kind of graph, asked of
// its own checks (cliRefusals, cliFallbacks), and the host's keys it draws
// without (HOST_ONLY)

import { readFileSync } from 'node:fs'

import {
  HOST_ONLY,
  cliFallbacks,
  cliRefusals,
} from '../../src/cli/graphData.ts'
import {
  code,
  markdownTable,
  sourceHeader,
  writeBlocks,
} from '@jbrowse/autogen'

import type { GraphData, GraphSpec } from '../../src/grammar/spec.ts'

export const GENERATOR = 'scripts/autogen/cliDoc.ts'
const FILE = 'docs/cli.md'
const EXAMPLE = 'figures/kiv2_walks.json'
const SOURCE = {
  path: 'src/cli/graphData.ts',
  url: 'https://github.com/GMOD/bandage-core/blob/main/src/cli/graphData.ts',
}

const REGION = 'chr1:0-1000'

const SOURCES: readonly (readonly [string, GraphData])[] = [
  ['GFA file', { url: 'graph.gfa.gz' }],
  ['gbz-base database', { url: 'graph.gbz.db', region: REGION }],
  ['walk file', { url: 'graph.walks.gz', region: REGION }],
]

interface Probe {
  key: string
  spec: (data: GraphData) => GraphSpec
  relaxed?: { spec: (data: GraphData) => GraphSpec; cell: string }
}

const stating =
  (more: GraphData) =>
  (data: GraphData): GraphSpec => ({ data: { ...data, ...more } })

// One spec per `data` key that states it alone, and for a key refused only
// under a condition, the spec that meets the condition and what the cell says
export const PROBES: readonly Probe[] = [
  { key: 'data.reference', spec: stating({ reference: 'GRCh38' }) },
  { key: 'data.frequencies', spec: stating({ frequencies: { s1: 0.5 } }) },
  { key: 'data.index', spec: stating({ index: 'graph.idx' }) },
  { key: 'data.context', spec: stating({ context: 0 }) },
  { key: 'data.hops', spec: stating({ hops: 1 }) },
  {
    key: 'data.haplotypes',
    spec: stating({ haplotypes: ['HG002'] }),
    relaxed: {
      spec: data => ({
        data: { ...data, haplotypes: ['HG002'] },
        rows: { show: true },
      }),
      cell: 'used for the walk rows alone, so not used without `rows.show`',
    },
  },
  { key: 'data.snarls', spec: stating({ snarls: 'contained' }) },
  { key: 'data.links', spec: stating({ links: 'walked' }) },
  { key: 'data.unabridged', spec: stating({ unabridged: ['HG002#1#chr1'] }) },
  { key: 'data.limits.nodes', spec: stating({ limits: { nodes: 1 } }) },
  {
    key: 'data.limits.bp',
    spec: stating({ limits: { bp: 1 } }),
    relaxed: {
      spec: stating({ limits: { bp: 1000 } }),
      cell: 'a longer region refused',
    },
  },
  { key: 'data.resolution', spec: stating({ resolution: 'coarse' }) },
  { key: 'data.samples', spec: stating({ samples: { url: 'samples.tsv' } }) },
  { key: 'data.nodes', spec: stating({ nodes: { url: 'nodes.tsv' } }) },
]

const refuses = (spec: GraphSpec) => cliRefusals(spec).length > 0

const leavesOut = (spec: GraphSpec) => cliFallbacks(spec).length > 0

function cellOf({ spec, relaxed }: Probe, data: GraphData) {
  const stated = spec(data)
  const eased = relaxed?.spec(data)
  const outcome = refuses(stated)
    ? { cell: 'refused', easedToo: eased && refuses(eased) }
    : leavesOut(stated)
      ? { cell: 'not used', easedToo: eased && leavesOut(eased) }
      : { cell: 'used', easedToo: true }
  return relaxed && outcome.easedToo === false ? relaxed.cell : outcome.cell
}

function dataBlock() {
  const rows = PROBES.map(probe => ({
    key: probe.key,
    cells: SOURCES.map(([, data]) => cellOf(probe, data)),
  }))
  const alike = [...Map.groupBy(rows, row => row.cells.join('|')).values()]
  return [
    sourceHeader({ what: "bandage-figure's own checks", ...SOURCE }),
    markdownTable(
      ['Key', ...SOURCES.map(([name]) => name)],
      alike.map(group => [
        group.map(row => code(row.key)).join(', '),
        ...(group[0]?.cells ?? []),
      ]),
    ),
  ].join('\n\n')
}

const hostBlock = () =>
  markdownTable(
    ['Key', 'What it is'],
    HOST_ONLY.map(([key, why]) => [code(key), why]),
  )

const exampleBlock = () =>
  ['```json', readFileSync(EXAMPLE, 'utf8').trim(), '```'].join('\n')

export function cliDocBlocks() {
  return [
    { file: FILE, name: 'example spec', content: exampleBlock() },
    { file: FILE, name: 'data keys', content: dataBlock() },
    { file: FILE, name: 'host keys', content: hostBlock() },
  ]
}

if (import.meta.main) {
  writeBlocks(cliDocBlocks(), GENERATOR)
}
