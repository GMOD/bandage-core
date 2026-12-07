import { layoutLabels } from './labelLayout'

// Forty long nodes on a small pane, none overlapping and no two of one length:
// every one fits a label, and each is written, as no ration of the pane's area
// holds one back
const nodePositions: Record<string, { x: number; y: number }[]> = {}
const nodeLengths = new Map<string, number>()
for (let i = 0; i < 40; i++) {
  const y = 10 + (i % 10) * 28
  const x = 10 + Math.floor(i / 10) * 120
  nodePositions[`n${i}`] = [
    { x, y },
    { x: x + 100, y },
  ]
  nodeLengths.set(`n${i}`, 1000 + i * 100)
}

function labelsOn(width: number, height: number) {
  return layoutLabels({
    paneWidth: width,
    canvasHeight: height,
    axisScale: { scaleX: 1, scaleY: 1 },
    translateX: 0,
    translateY: 0,
    contigThickness: 6,
    legendSize: { width: 0, height: 0 },
    drawnRowLabels: [],
    bubbleHalos: [],
    genePins: [],
    labelsNodeSizes: true,
    nodePositions,
    nodeLengths,
    nodeById: undefined,
    graph: undefined,
    drawnInk: undefined,
    alleleDeletions: [],
    positionsVersion: 0,
    folded: undefined,
  }).sizes
}

test('node labels are written on every node that holds one, biggest sequence first, with no ration of the pane', () => {
  const small = labelsOn(500, 300)
  expect(small).toHaveLength(40)
  expect(small[0]!.key).toBe('node:n39')
  expect(small.at(-1)!.key).toBe('node:n0')
})
