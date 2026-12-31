import { laidOutGraph } from './figureData'
import { figureRegion, shownGenes } from './figureScene'
import { specWalkStrip } from './layout/walkStrip'

import type { FigureOptions } from './figure'
import type { FoldedWalks } from './foldedWalks'
import type { GeneModel } from './genes/genePins'
import type { GraphTables } from './gfa/graphTables'
import type { GraphSpec } from './grammar/spec'
import type { NodeTable } from './nodeTable'
import type { Graph } from './types'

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
  source: string | GraphTables | FoldedWalks,
  name: string,
  spec: GraphSpec,
  genesOf: (graph: Graph) => Promise<GeneModel[] | undefined> = () =>
    Promise.resolve(undefined),
  nodeTable?: NodeTable,
) {
  const { graph, whole, layout } = await laidOutGraph(
    source,
    name,
    spec,
    nodeTable,
  )
  const genes = await genesOf(graph)
  const options: FigureOptions = {
    spec,
    walkStrip: specWalkStrip(
      whole,
      spec,
      figureRegion(spec),
      shownGenes(genes, spec),
    ),
    genes,
    whole,
  }
  return { graph, layout, options }
}
