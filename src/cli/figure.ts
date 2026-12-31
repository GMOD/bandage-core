/// <reference types="node" />

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { hollowWalks, readUnabridged } from '@gmod/gfa-tabix'
import { hollowNoteText } from '@gmod/gfa-tabix/text'

import { figureSvg } from '../figure'
import { figureScene } from '../figureScene'
import { backboneGenes } from '../genes/backboneGenes'
import { graphSpecOf } from '../grammar/read'
import { nodeTableFromText } from '../nodeTable'
import { specFigureInputs } from '../specFigure'
import {
  checkHonoured,
  cliFallbacks,
  fallbackWarnings,
  isUrl,
} from './graphData'
import { readFigureSource, tabixFile, text } from './readSource'

import type { GeneModel } from '../genes/genePins'
import type { GeneData, GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'

// bandage-figure: a pangenome graph figure from a graph spec
// (agent-docs/graph-grammar.md), as SVG, with no browser. The spec's `data`
// names the graph (a GFA file or url, or a window cut from a gbz-base
// database or a gfa-to-tabix walk file), its `genes.data` the genes to pin on
// its backbone, and the rest the layout, the walks to lift and how to facet
// them, so the figure can be made again from the spec alone; the SVG carries
// its spec and the version that drew it. A key the grammar does not have is
// refused with every problem named.
//
//   bandage-figure mapt.json -o mapt.svg

async function readGenes(
  genes: GeneData & { url: string },
  graph: Graph,
  resolve: (location: string) => string,
): Promise<GeneModel[]> {
  const file = resolve(genes.url)
  const read = await backboneGenes(graph, {
    ...(genes.index
      ? {
          indexed: tabixFile(file, resolve(genes.index)),
          format:
            genes.format?.type ??
            (/\.bed(\.gz)?$/i.test(genes.url) ? 'bed' : 'gff3'),
        }
      : { text: await text(file), format: genes.format?.type }),
    refNames: genes.contigs,
  })
  if (read.unbound) {
    const { names, contigs } = read.unbound
    const shown = names.slice(0, 4).join(', ')
    console.warn(
      `bandage-figure: no sequence in ${genes.url} names ${contigs.join(', ')}` +
        (names.length
          ? `; it has ${shown}${names.length > 4 ? ', …' : ''}`
          : '') +
        `. Give the file's name under genes.data.contigs, as { "chr6": "NC_000006.12" }`,
    )
  }
  return read.genes
}

async function renderSpec(spec: GraphSpec, base: string) {
  const resolve = (location: string) =>
    isUrl(location) ? location : path.resolve(base, location)
  const source = await readFigureSource(spec, base)
  const geneData = spec.genes?.data
  const nodeData = spec.data?.nodes
  const { graph, layout, options } = await specFigureInputs(
    source.source,
    source.name,
    spec,
    async laid =>
      spec.genes?.show !== false && geneData?.url
        ? readGenes({ ...geneData, url: geneData.url }, laid, resolve)
        : undefined,
    nodeData && nodeTableFromText(await text(resolve(nodeData.url))),
  )
  const abridged = 'abridged' in source ? source.abridged : undefined
  const figure = { ...options, abridged }
  const scene = figureScene(graph, layout, figure)
  for (const warning of fallbackWarnings(
    [...cliFallbacks(spec), ...scene.fallbacks],
    graph,
    source.name,
  )) {
    console.warn(`bandage-figure: ${warning}`)
  }
  if (abridged && hollowWalks(abridged).length > 0) {
    console.warn(`bandage-figure: ${hollowNoteText(abridged)}`)
  }
  return figureSvg(graph, layout, figure)
}

const USAGE =
  'usage: bandage-figure <spec.json> [-o figure.svg] [--unabridged auto|all|none|HG002,HG003#1]'

const stating = (spec: GraphSpec, unabridged: string | undefined) =>
  unabridged === undefined
    ? spec
    : {
        ...spec,
        data: { ...spec.data, unabridged: readUnabridged(unabridged) },
      }

function args() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        out: { type: 'string', short: 'o' },
        unabridged: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    })
  } catch (e) {
    console.error(`${e instanceof Error ? e.message : String(e)}\n${USAGE}`)
    return process.exit(2)
  }
}

async function main() {
  const { positionals, values } = args()
  if (values.help) {
    process.stdout.write(`${USAGE}\n`)
    return
  }
  const file = positionals[0]
  if (!file) {
    console.error(USAGE)
    process.exit(2)
  }
  const spec = stating(
    graphSpecOf(JSON.parse(await readFile(file, 'utf8'))),
    values.unabridged,
  )
  checkHonoured(spec)
  const svg = await renderSpec(spec, path.dirname(file))
  if (values.out) {
    await writeFile(values.out, svg)
  } else {
    process.stdout.write(svg)
  }
}

try {
  await main()
} catch (e) {
  console.error(`bandage-figure: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
}
