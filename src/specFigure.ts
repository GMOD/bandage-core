import { laidOutGraph } from './figureData'
import { figureRegion } from './figureScene'
import { genesOnRow, placeRowGenes } from './layout/walkRowDraw'
import { sharedRowOrder } from './layout/walkRowLinks'
import { filterSamples, walkRows } from './layout/walkRows'

import type { FigureOptions } from './figure'
import type { GeneModel } from './genes/genePins'
import type { GraphTables } from './gfa/graphTables'
import type { GraphSpec } from './grammar/spec'
import type { WalkRow } from './layout/walkRows'
import type { Graph } from './types'

// rows.kept's samples or sample#haplotypes in its order, `lifted` standing
// for the lifted walks' haplotypes, and else data.haplotypes'
function keptRows(spec: GraphSpec) {
  const kept = spec.rows?.kept ?? []
  const lifted = (spec.walks ?? []).map(walk =>
    walk.name.split('#').slice(0, 2).join('#'),
  )
  return kept.length > 0
    ? kept.flatMap(name => (name === 'lifted' ? lifted : [name]))
    : spec.data?.haplotypes && [...spec.data.haplotypes]
}

// rows.sort shared: each row under the one it shares the most sequence with
function sharedOrder<R extends WalkRow>(reference: R, rows: readonly R[]) {
  const all = [reference, ...rows]
  return sharedRowOrder(all).flatMap(i => (i > 0 ? [all[i]!] : []))
}

// What bandage-figure hands figureSvg for a spec once its graph and genes are
// read: the graph laid out as the spec asks, and the walk rows its rows.show
// draws in a strip under the drawing, the reference row boxing the genes
// `genesOf` reads for the laid-out graph
export async function specFigureInputs(
  source: string | GraphTables,
  name: string,
  spec: GraphSpec,
  genesOf: (graph: Graph) => Promise<GeneModel[] | undefined> = () =>
    Promise.resolve(undefined),
) {
  const { graph, layout } = await laidOutGraph(source, name, spec)
  const genes = await genesOf(graph)
  const rowSpec = spec.rows
  const compared =
    rowSpec?.ribbons?.show === true ||
    rowSpec?.blocks?.show === true ||
    rowSpec?.sort === 'shared'
  const bars = rowSpec?.show
    ? walkRows(
        graph,
        figureRegion(spec),
        undefined,
        compared ? { visits: true } : {},
      )
    : undefined
  const kept = bars && filterSamples(bars.rows, keptRows(spec))
  const stripRows = bars &&
    kept && {
      ...bars,
      rows:
        rowSpec?.sort === 'shared' ? sharedOrder(bars.reference, kept) : kept,
    }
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
  return { graph, layout, options }
}
