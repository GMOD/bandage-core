/// <reference types="node" />

import { access, open, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { hollowWalks, readUnabridged } from '@gmod/gfa-tabix'
import { hollowNoteText } from '@gmod/gfa-tabix/text'
import { TabixIndexedFile } from '@gmod/tabix'

import { figureSvg } from '../figure'
import { figureScene } from '../figureScene'
import {
  cutGbzRegion,
  gbzLocations,
  haplotypeIndexBeside,
  openGbz,
} from '../gbzCut'
import { backboneGenes } from '../genes/backboneGenes'
import { graphSpecOf } from '../grammar/read'
import { nodeTableFromText } from '../nodeTable'
import { specFigureInputs } from '../specFigure'
import { decodeText } from './decodeText'
import {
  checkHonoured,
  dataFormat,
  isUrl,
  readWalkFile,
  states,
  unabridgedRefusal,
} from './graphData'

import type { GeneModel } from '../genes/genePins'
import type { Fallback } from '../grammar/resolve'
import type { GeneData, GraphData, GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'
import type { ByteSource } from '@gmod/gbz-base'
import type { AbridgedCut } from '@gmod/gfa-tabix'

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

// a file or url read by range, which is all gbz-base asks of one
function byteSource(location: string): ByteSource {
  if (isUrl(location)) {
    return {
      async read(length, position) {
        const res = await fetchOk(location, {
          headers: { range: `bytes=${position}-${position + length - 1}` },
        })
        if (res.status !== 206) {
          throw new Error(
            `${location} ignored the Range request (HTTP ${res.status})`,
          )
        }
        return new Uint8Array(await res.arrayBuffer())
      },
    }
  }
  const handle = open(location)
  return {
    async read(length, position) {
      const buffer = new Uint8Array(length)
      const { bytesRead } = await (
        await handle
      ).read(buffer, 0, length, position)
      return buffer.subarray(0, bytesRead)
    },
  }
}

async function fetchOk(location: string, init?: RequestInit) {
  const res = await fetch(location, init)
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} reading ${location}`)
  }
  return res
}

async function text(location: string) {
  const bytes = isUrl(location)
    ? new Uint8Array(await (await fetchOk(location)).arrayBuffer())
    : await readFile(location)
  return decodeText(bytes)
}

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

function tabixFile(file: string, index: string) {
  const csi = index.endsWith('.csi')
  return new TabixIndexedFile(
    isUrl(file)
      ? { url: file, ...(csi ? { csiUrl: index } : { tbiUrl: index }) }
      : { path: file, ...(csi ? { csiPath: index } : { tbiPath: index }) },
  )
}

async function exists(location: string) {
  try {
    await (isUrl(location)
      ? fetchOk(location, { method: 'HEAD' })
      : access(location))
    return true
  } catch {
    return false
  }
}

// As the plugin's adapter does, a database with no index named takes the
// haplotype index beside it
async function siblingIndex(db: string) {
  const sibling = haplotypeIndexBeside(db)
  return sibling && (await exists(sibling)) ? sibling : undefined
}

function warnUnmatchedWalks(unmatched: string[], graph: Graph, name: string) {
  if (unmatched.length) {
    const names = [...new Set((graph.paths ?? []).map(p => p.name))]
    const shown = names.slice(0, 4).join(', ')
    console.warn(
      `bandage-figure: no walk in ${name} is named ${unmatched.join(', ')}` +
        (names.length
          ? `; it has ${shown}${names.length > 4 ? ', …' : ''}`
          : '; it has no walks'),
    )
  }
}

// Each fallback the resolver took on a key the spec states: one on a key left
// unset only names the default the graph took
function warnFallbacks(fallbacks: readonly Fallback[], spec: GraphSpec) {
  for (const { path: at, reason } of fallbacks.filter(f =>
    states(spec, f.path),
  )) {
    console.warn(`bandage-figure: ${at} ${reason}`)
  }
}

const refuse = (message: string): never => {
  throw new Error(message)
}

function honoured(abridged: AbridgedCut, region: string) {
  const refusal = unabridgedRefusal(abridged, region)
  return refusal === undefined ? abridged : refuse(refusal)
}

async function readSource(spec: GraphSpec, base: string) {
  const resolve = (location: string) =>
    isUrl(location) ? location : path.resolve(base, location)
  const data = spec.data ?? {}
  const url = data.url ?? refuse('a spec names its graph as data.url')
  const format = dataFormat(data)
  const cut = () => ({
    ...data,
    url,
    region: data.region ?? refuse(`a ${format} graph is cut for a data.region`),
  })
  return format === 'gfa'
    ? { source: await text(resolve(url)), name: path.basename(url) }
    : format === 'walks'
      ? readWalkFile(cut(), resolve).then(({ tables, name, abridged }) => ({
          source: tables,
          name,
          abridged: honoured(abridged, cut().region),
        }))
      : format === 'gbz'
        ? readGbz(spec, cut(), resolve)
        : refuse(`bandage-figure reads no ${format} graph`)
}

async function readGbz(
  spec: GraphSpec,
  data: GraphData & { url: string; region: string },
  resolve: (location: string) => string,
) {
  const { db, index } = gbzLocations({ db: data.url, index: data.index })
  const indexLocation = index ? resolve(index) : await siblingIndex(resolve(db))
  const cut = await cutGbzRegion(
    await openGbz(
      byteSource(resolve(db)),
      indexLocation ? byteSource(indexLocation) : undefined,
    ),
    {
      region: data.region,
      referenceSample: data.reference,
      haplotypes: data.haplotypes ? [...data.haplotypes] : undefined,
      context: data.context,
      // the strip measures whole walks, which a cut only follows when asked
      snarls: data.snarls ?? (spec.rows?.show ? 'overlapping' : undefined),
      nodeLimit: data.limits?.nodes,
    },
  )
  return { source: cut.text, name: `${cut.sample} ${data.region}` }
}

async function renderSpec(spec: GraphSpec, base: string) {
  const resolve = (location: string) =>
    isUrl(location) ? location : path.resolve(base, location)
  const source = await readSource(spec, base)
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
  warnFallbacks(scene.fallbacks, spec)
  warnUnmatchedWalks(scene.unmatchedWalks, graph, source.name)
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
