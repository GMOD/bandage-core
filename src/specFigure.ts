import { laidOutGraph } from './figureData'
import { figureRegion, shownGenes } from './figureScene'
import { genesOnRow, placeRowGenes } from './layout/walkRowDraw'
import { sharedRowOrder } from './layout/walkRowLinks'
import { filterSamples, walkRows } from './layout/walkRows'

import type { FigureOptions } from './figure'
import type { GeneModel } from './genes/genePins'
import type { GraphTables } from './gfa/graphTables'
import type { GraphSpec } from './grammar/spec'
import type { WalkRow } from './layout/walkRows'
import type { NodeTable } from './nodeTable'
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

/**
 * What bandage-figure hands `figureSvg`: the laid-out graph and the strip's
 * walk rows, kept and sorted as `rows` says
 *
 * What bandage-figure hands figureSvg for a spec: the graph laid out, its nodes
 * joined to `nodeTable`, data.nodes read, and the walk rows rows.show draws
 * under it, the reference row boxing the genes `genesOf` reads
 *
 * @category Figures
 */
export async function specFigureInputs(
  source: string | GraphTables,
  name: string,
  spec: GraphSpec,
  genesOf: (graph: Graph) => Promise<GeneModel[] | undefined> = () =>
    Promise.resolve(undefined),
  nodeTable?: NodeTable,
) {
  const { graph, layout } = await laidOutGraph(source, name, spec, nodeTable)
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
  const shown = shownGenes(genes, spec)
  const rowGenes =
    reference && shown.length
      ? placeRowGenes(
          [reference],
          new Map([[reference.name, genesOnRow(reference, shown)]]),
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
