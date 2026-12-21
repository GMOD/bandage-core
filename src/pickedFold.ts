import type { Graph } from './types'

// Whether a cut's fold also kept the largest site in each column of the
// reference (foldedCut's `pick`), as a coarse cut's does. Only on such a cut
// does the layout draw kept sites larger than their scale (keptPlan), so only
// there are they never collapsed: any other cut a fold sized draws its sites
// to scale, and collapses those too small to see
export const isPicked = (graph: Graph) =>
  graph.variantFold?.columnBp !== undefined
