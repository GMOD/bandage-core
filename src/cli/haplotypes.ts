/// <reference types="node" />

import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'

import { genesFromText } from '../genes/geneFiles'
import { panSNContig, panSNHaplotype, panSNSample } from '../pansn'
import { loadGraph } from '../pipeline'
import { genesOn } from '../structures/geneSpans'
import { haplotypeGenes } from '../structures/haplotypeGenes'
import { haplotypeStructuresSvg } from '../structures/haplotypeStructuresSvg'
import { haplotypeTable } from '../structures/haplotypeTable'
import { haplotypeStructures } from '../structures/structures'
import { dataFormat } from './graphData'
import { readIfThere, readSource, tabixFile, text } from './readSource'

import type { GeneModel } from '../genes/genePins'
import type { HaplotypeStructures, RegionSpan } from '../structures/structures'

// bandage-haplotypes: what the haplotypes of a region have, as a figure and as
// a table of a line per haplotype. The figure is haplotypeStructuresSvg's, and
// docs/drawing.md says how to read it:
//
//   bandage-haplotypes graph.walks.gz --region chr1:25,258,925-25,371,018 \
//     --genes GRCh38.genes.bed.gz \
//     --haplotype-genes '{sample}.{haplotype}.genes.bed.gz' \
//     -o rhd.svg --table rhd.tsv

const USAGE = `usage: bandage-haplotypes <graph.walks.gz | graph.gbz.db | graph.gfa[.gz]> [options]
  --region chr1:1000-2000  the region, which only a GFA file is read without
  --genes FILE             genes of the reference, as GFF3, GTF or BED
  --haplotype-genes FILE   genes of each haplotype on its own contigs, a file each,
                           with {sample} and {haplotype} for HG002 and 1 of HG002#1.
                           Each has a .csi or .tbi index beside it
  --below 1000             leave out differences of fewer bp
  --reference NAME         the reference's sample, or in a GFA file its path
  --title WORDS            words before the region
  -o, --out FILE           the figure, as SVG, on standard output without it
  --table FILE             a tab-separated line for each haplotype`

// How far either side of a haplotype's stretch its genes are read, so that one
// it has beside the region is not said to be gone
const BESIDE_BP = 2_000_000
const AT_ONCE = 24

// The genes that code for protein, where the file says which do. A pseudogene
// or a noncoding RNA beside them would be counted as they are, and its number is
// seldom the finding
function codingGenes(genes: GeneModel[]) {
  const coding = genes.filter(g => g.coding)
  return coding.length > 0 ? coding : genes
}

const isBed = (file: string) => /\.bed(\.gz)?$/i.test(file)

function fileOf(template: string, haplotype: string) {
  const [sample = '', number = ''] = haplotype.split('#')
  return template
    .replaceAll('{sample}', sample)
    .replaceAll('{haplotype}', number)
}

// A haplotype's genes on and beside its stretch, or undefined where it has no
// file. Any other failure to read stops the run, since the figure would say the
// haplotype has no annotation
async function genesBeside(file: string, span: RegionSpan) {
  for (const extension of ['csi', 'tbi']) {
    const lines = await readIfThere(async () => {
      const read: string[] = []
      const indexed = tabixFile(file, `${file}.${extension}`)
      const names = await indexed.getReferenceSequenceNames()
      const contig = names.find(
        name => panSNContig(name) === panSNContig(span.contig),
      )
      if (contig !== undefined) {
        await indexed.getLines(
          contig,
          Math.max(0, span.start - BESIDE_BP),
          span.end + BESIDE_BP,
          { lineCallback: line => read.push(line) },
        )
      }
      return read
    })
    if (lines) {
      return codingGenes(
        genesFromText(lines.join('\n'), isBed(file) ? 'bed' : undefined),
      )
    }
  }
  return undefined
}

async function ownGenes(
  { regionSpans }: HaplotypeStructures,
  template: string,
) {
  const found = new Map<string, GeneModel[]>()
  const waiting = [...regionSpans]
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let span = waiting.pop(); span; span = waiting.pop()) {
        const genes = await genesBeside(fileOf(template, span.haplotype), span)
        if (genes) {
          found.set(span.haplotype, genes)
        }
      }
    }),
  )
  if (found.size === 0) {
    const [first] = regionSpans
    throw new Error(
      `no haplotype has a gene file${first ? `: ${fileOf(template, first.haplotype)}, for one, is not there with an index` : ''}`,
    )
  }
  return found
}

function args() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        region: { type: 'string' },
        genes: { type: 'string' },
        'haplotype-genes': { type: 'string' },
        below: { type: 'string', default: '1000' },
        reference: { type: 'string' },
        title: { type: 'string' },
        out: { type: 'string', short: 'o' },
        table: { type: 'string' },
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
  const [url] = positionals
  const belowBp = Number(values.below)
  const template = values['haplotype-genes']
  if (!url || !(belowBp > 0)) {
    console.error(USAGE)
    process.exit(2)
  }
  if (template !== undefined && values.genes === undefined) {
    throw new Error(
      '--haplotype-genes needs --genes, which says what the reference has',
    )
  }
  const data = { url, region: values.region, reference: values.reference }
  const isWhole = dataFormat(data) === 'gfa'
  if (isWhole === (values.region !== undefined)) {
    throw new Error(
      isWhole
        ? '--region cuts a walk file or a gbz-base database, and a GFA file is read whole'
        : `--region is missing, and ${path.basename(url)} is read a region at a time`,
    )
  }
  const { source, name } = await readSource({ data }, process.cwd())
  const graph = loadGraph(source, name, {
    referencePath: typeof source === 'string' ? values.reference : undefined,
  })
  const structures = haplotypeStructures(graph, belowBp)
  if (!structures) {
    throw new Error(
      graph.paths?.length
        ? `${path.basename(url)} has no one walk of a reference here to compare the others with: --reference names it`
        : `${path.basename(url)} has no walks here, so nothing says what a haplotype has`,
    )
  }
  const genes = values.genes
    ? codingGenes(genesFromText(await text(values.genes)))
    : []
  if (values.genes && genesOn(genes, structures.refName).length === 0) {
    console.warn(
      `bandage-haplotypes: ${values.genes} has no gene on ${panSNContig(structures.refName)}, so none is drawn`,
    )
  }
  const own = template ? await ownGenes(structures, template) : undefined
  const annotated =
    own && haplotypeGenes(structures, genes, haplotype => own.get(haplotype))
  const svg = haplotypeStructuresSvg(structures, genes, {
    title: values.title,
    haplotypeGenes: annotated,
    reference: panSNHaplotype(structures.refName)
      ? panSNSample(structures.refName)
      : undefined,
  })
  if (values.table) {
    await writeFile(values.table, haplotypeTable(structures, genes, annotated))
  }
  if (values.out) {
    await writeFile(values.out, svg)
  } else {
    process.stdout.write(svg)
  }
}

try {
  await main()
} catch (e) {
  console.error(
    `bandage-haplotypes: ${e instanceof Error ? e.message : String(e)}`,
  )
  process.exit(1)
}
