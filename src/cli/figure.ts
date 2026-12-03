/// <reference types="node" />

import { access, open, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { TabixIndexedFile } from '@gmod/tabix'

import { figureSvg } from '../figure'
import { laidOutGraph } from '../figureData'
import { figureScene } from '../figureScene'
import {
  cutGbzRegion,
  gbzLocations,
  haplotypeIndexBeside,
  openGbz,
  parseRegion,
} from '../gbzCut'
import { backboneGenes } from '../genes/backboneGenes'
import { graphSpecOf } from '../grammar/read'
import { genesOnRow, placeRowGenes } from '../layout/walkRowDraw'
import { filterSamples, walkRows } from '../layout/walkRows'
import { decodeText } from './decodeText'

import type { FigureOptions } from '../figure'
import type { GeneModel } from '../genes/genePins'
import type { GeneData, GraphData, GraphSpec } from '../grammar/spec'
import type { Graph } from '../types'
import type { ByteSource } from '@gmod/gbz-base'

// bandage-figure: a pangenome graph figure from a graph spec
// (agent-docs/graph-grammar.md), as SVG, with no browser. The spec's `data`
// names the graph (a GFA file or url, or a window cut from a gbz-base
// database), its `genes.data` the genes to pin on its backbone, and the rest
// the layout, the walks to lift and how to facet them, so the figure can be
// made again from the spec alone; the SVG carries its spec and the version
// that drew it. A key the grammar does not have is refused with every problem
// named.
//
//   bandage-figure mapt.json -o mapt.svg

const isUrl = (s: string) => /^https?:\/\//.test(s)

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
            genes.format ?? (/\.bed(\.gz)?$/i.test(genes.url) ? 'bed' : 'gff3'),
        }
      : { text: await text(file), format: genes.format }),
    refNames: genes.refnames,
  })
  if (read.unbound) {
    const { names, contigs } = read.unbound
    const shown = names.slice(0, 4).join(', ')
    console.warn(
      `bandage-figure: no sequence in ${genes.url} names ${contigs.join(', ')}` +
        (names.length
          ? `; it has ${shown}${names.length > 4 ? ', …' : ''}`
          : '') +
        `. Give the file's name under genes.data.refnames, as { "chr6": "NC_000006.12" }`,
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

const GBZ_DB = /\.gbz\.db$/i

// gbz where the format says so, or the url is a gbz-base database or `hprc`
const isGbz = (data: GraphData) =>
  data.format?.type === 'gbz' ||
  (data.format === undefined &&
    !!data.url &&
    (data.url === 'hprc' || GBZ_DB.test(data.url)))

async function readSource(spec: GraphSpec, base: string) {
  const resolve = (location: string) =>
    isUrl(location) ? location : path.resolve(base, location)
  const data = spec.data ?? {}
  const url = data.url
  if (!url) {
    throw new Error('a spec names its graph as data.url')
  }
  if (isGbz(data)) {
    const region = data.region
    if (!region) {
      throw new Error('a gbz graph is cut for a data.region')
    }
    const { db, index } = gbzLocations({ db: url, index: data.index })
    const indexLocation = index
      ? resolve(index)
      : await siblingIndex(resolve(db))
    const cut = await cutGbzRegion(
      await openGbz(
        byteSource(resolve(db)),
        indexLocation ? byteSource(indexLocation) : undefined,
      ),
      {
        region,
        referenceSample: data.reference,
        haplotypes: data.haplotypes ? [...data.haplotypes] : undefined,
        context: data.context,
        // the strip measures whole walks, which a cut only follows when asked
        snarls: data.snarls ?? (spec.rows?.show ? 'overlapping' : undefined),
      },
    )
    return {
      text: cut.text,
      name: `${cut.sample} ${region}`,
      region: parseRegion(region),
    }
  }
  return {
    text: await text(resolve(url)),
    name: path.basename(url),
    region: data.region ? parseRegion(data.region) : undefined,
  }
}

async function renderSpec(spec: GraphSpec, base: string) {
  const resolve = (location: string) =>
    isUrl(location) ? location : path.resolve(base, location)
  const source = await readSource(spec, base)
  const { graph, layout } = await laidOutGraph(source.text, source.name, spec)
  const compared =
    spec.rows?.ribbons?.show === true || spec.rows?.blocks?.show === true
  const bars = spec.rows?.show
    ? walkRows(
        graph,
        source.region,
        undefined,
        compared ? { visits: true } : {},
      )
    : undefined
  const stripRows = bars && {
    ...bars,
    rows: filterSamples(
      bars.rows,
      spec.data?.haplotypes ? [...spec.data.haplotypes] : undefined,
    ),
  }
  const geneData = spec.genes?.data
  const genes =
    spec.genes?.show !== false && geneData?.url
      ? await readGenes({ ...geneData, url: geneData.url }, graph, resolve)
      : undefined
  // a spec names only the backbone's genes, which box the reference row alone
  const reference = stripRows?.reference
  const rowGenes =
    reference && genes?.length
      ? placeRowGenes(
          [reference],
          new Map([[reference.name, genesOnRow(reference, genes)]]),
        )
      : undefined
  const options: FigureOptions = {
    spec,
    walkStrip: stripRows && {
      rows: stripRows,
      rowGenes,
      rowGeneGaps: rowGenes && {
        untracked: stripRows.rows.length,
        unread: 0,
      },
    },
    genes,
  }
  warnUnmatchedWalks(
    figureScene(graph, layout, options).unmatchedWalks,
    graph,
    source.name,
  )
  return figureSvg(graph, layout, options)
}

const USAGE = 'usage: bandage-figure <spec.json> [-o figure.svg]'

function args() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        out: { type: 'string', short: 'o' },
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
  const spec = graphSpecOf(JSON.parse(await readFile(file, 'utf8')))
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
