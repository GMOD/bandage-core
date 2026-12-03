import { describe, test } from 'vitest'

import { parseGFA } from '../gfa-core/index'
import { convertGFAToGraph } from '../gfa/gfaConverter'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { drawnSpec } from './specFixtures.fixture'

import type { NodeSegment } from '../types'

function liftedChain(nodes: number, walks: number, repeating: boolean) {
  const lines: string[] = []
  const nodePositions: Record<string, NodeSegment[]> = {}
  for (let i = 0; i < nodes; i++) {
    lines.push(`S\tn${i}\tACGTACGTAC`)
    if (i) {
      lines.push(`L\tn${i - 1}\t+\tn${i}\t+\t0M`)
    }
    nodePositions[`n${i}+`] = [0, 1, 2].map(k => ({
      x: i * 30 + k * 10,
      y: 200 * Math.sin(i * 0.05 + k * 0.01),
    }))
  }
  for (let i = 10; i < nodes; i += 50) {
    lines.push(`L\tn${i}\t+\tn${i - 10}\t+\t0M`)
  }
  const chain = Array.from({ length: nodes }, (_, i) => `>n${i}`)
  const looped = chain.flatMap((step, i) =>
    i % 50 === 10 ? [step, ...chain.slice(i - 10, i + 1)] : [step],
  )
  for (let w = 0; w < walks; w++) {
    const steps = repeating && w === 1 ? looped : chain
    lines.push(`W\tw${w}\t1\tchr\t0\t${nodes * 10}\t${steps.join('')}`)
  }
  const graph = convertGFAToGraph(parseGFA(lines.join('\n')))
  const spec = drawnSpec(graph, {
    nodes: { encoding: { strokeWidth: { value: 5 } } },
    links: { encoding: { strokeWidth: { value: 2 } } },
    walks: Array.from({ length: walks }, (_, w) => ({ name: `w${w}#1#chr` })),
  })
  return {
    axis: { scaleX: 1, scaleY: 1 },
    nodePositions,
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    drawPaths: false,
    highlight: walkLift(graph, spec),
  }
}

describe('lifted walks on a 20k-node chain', () => {
  for (const [walks, repeating] of [
    [2, false],
    [20, false],
    [2, true],
    [20, true],
  ] as const) {
    const name = `${walks} walks${repeating ? ', one repeating' : ''}`
    const options = liftedChain(20_000, walks, repeating)
    let zoom = 1
    test(
      name,
      async ({ bench }) => {
        await bench(name, () => {
          zoom = zoom === 1 ? 1 + 1e-9 : 1
          buildGeometry({ ...options, axis: { scaleX: zoom, scaleY: zoom } })
        }).run({ time: 0, iterations: 5, warmupIterations: 1 })
      },
      120_000,
    )
  }
})
