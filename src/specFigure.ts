import { laidOutGraph } from './figureData'

import type { FigureOptions } from './figure'
import type { FoldedWalks } from './foldedWalks'
import type { GeneModel } from './genes/genePins'
import type { GraphTables } from './gfa/graphTables'
import type { GraphSpec } from './grammar/spec'
import type { NodeTable } from './nodeTable'
import type { Graph } from './types'

/**
 * What bandage-figure hands `figureSvg`: the graph laid out, its nodes joined
 * to `nodeTable`, data.nodes read, and the genes `genesOf` reads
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
  const { graph, layout } = await laidOutGraph(source, name, spec, nodeTable)
  const genes = await genesOf(graph)
  const options: FigureOptions = {
    spec,
    genes,
  }
  return { graph, layout, options }
}
