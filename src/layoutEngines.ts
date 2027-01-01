import { fmmmLayout } from '@jbrowse/graph-fmmm-layout'
import { stressLayout } from '@jbrowse/graph-stress-layout'

import { fewestCrossings } from './layout/fewestCrossings'
import { readAlongReference } from './layout/referenceReading'
import { twoScaleLayout } from './layout/twoScale'

import type { EngineRequest, LayoutEngine } from './pipeline'

export const LAYOUT_ENGINES = [
  {
    value: 'fmmm',
    label: 'FMMM (Bandage-style)',
    description:
      "Bandage's force-directed layout: OGDF's fast multipole multilevel method, compiled to wasm.",
  },
  {
    value: 'stress',
    label: 'Stress layout',
    description:
      'Plain JS: the reference drawn straight and each variant placed against it, an allele as a lens, a repeat loop as a ring, a skip as an arch; stress by stochastic gradient descent for components with no reference.',
  },
] as const

export type LayoutEngineKind = (typeof LAYOUT_ENGINES)[number]['value']

export const LAYOUT_ENGINE_VALUES = LAYOUT_ENGINES.map(e => e.value)

export function isLayoutEngineKind(value: unknown): value is LayoutEngineKind {
  return LAYOUT_ENGINE_VALUES.some(v => v === value)
}

function stressAlongReference(request: EngineRequest) {
  const read = readAlongReference(request)
  const result = stressLayout(read.request)
  return { ...result, nodePositions: read.turnedBack(result.nodePositions) }
}

// FMMM, but for a graph anchored to a reference, whose pieces too small for it
// to shape the stress placement hangs on the curve it draws
async function fmmmAlongReference(request: EngineRequest) {
  const { fitWidth } = request.options
  if (fitWidth === undefined) {
    return fmmmLayout(request)
  }
  const read = readAlongReference(request)
  const nodePositions = await twoScaleLayout(
    read.request,
    fitWidth,
    r =>
      fewestCrossings(
        r,
        async seeded => (await fmmmLayout(seeded)).nodePositions,
      ),
    r => stressLayout(r).nodePositions,
  )
  return { nodePositions: read.turnedBack(nodePositions) }
}

// Runs whichever engine a request names: the Bandage wasm module, or the stress layout. What a worker or a CLI hands `forceLayout`.
export const layoutEngine: LayoutEngine = async request => {
  const start = performance.now()
  const result =
    request.options.engine === 'stress'
      ? stressAlongReference(request)
      : await fmmmAlongReference(request)
  return { result, duration: performance.now() - start }
}
