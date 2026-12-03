import { FIGURE_DEFAULTS } from '../figureSettings'
import { COUNT_LANE_PX } from '../nodeWidths'
import { GRAPH_DEFAULTS, statedSpec, withDefaults } from './defaults'
import { readGraphSpec } from './read'

test('the defaults read as a spec', () => {
  expect(readGraphSpec(GRAPH_DEFAULTS)).toEqual({ spec: GRAPH_DEFAULTS })
})

test('the defaults are what a figure draws when its spec says nothing', () => {
  expect(GRAPH_DEFAULTS.width).toBe(FIGURE_DEFAULTS.width)
  expect(GRAPH_DEFAULTS.height).toBe(FIGURE_DEFAULTS.height)
  expect(GRAPH_DEFAULTS.layout).toEqual({
    mode: 'force',
    engine: FIGURE_DEFAULTS.engine,
    quality: FIGURE_DEFAULTS.quality,
    spread: FIGURE_DEFAULTS.bubbleSpread,
    spacing: FIGURE_DEFAULTS.spacing,
    separation: FIGURE_DEFAULTS.componentSeparation,
    linear: FIGURE_DEFAULTS.linearLayout,
  })
  expect(GRAPH_DEFAULTS.deletions.show).toBe(FIGURE_DEFAULTS.showDeletionEdges)
  expect(GRAPH_DEFAULTS.nodes.encoding.strokeWidth.scale.range.at(-1)).toBe(
    FIGURE_DEFAULTS.contigThickness,
  )
  expect(GRAPH_DEFAULTS.nodes.encoding.opacity.scale.range[0]).toBe(
    FIGURE_DEFAULTS.liftFade,
  )
  expect(GRAPH_DEFAULTS.labels).toEqual({
    lengths: { show: FIGURE_DEFAULTS.nodeLengths },
    shares: { show: FIGURE_DEFAULTS.nodeShares },
    loops: { show: FIGURE_DEFAULTS.loopLengths },
  })
  expect(GRAPH_DEFAULTS.legend.compact).toBe(FIGURE_DEFAULTS.compactKey)
  expect(GRAPH_DEFAULTS.legend.counts).toBe(FIGURE_DEFAULTS.keyCounts)
  expect(GRAPH_DEFAULTS.sites.small.show).toBe(
    FIGURE_DEFAULTS.smallSites === 'nodes',
  )
  expect(GRAPH_DEFAULTS.ends.show).toBe(FIGURE_DEFAULTS.lineEnds === 'tip')
  expect(COUNT_LANE_PX).toBe(9)
})

test('a stated part merges into the defaults key by key', () => {
  const spec = withDefaults({ legend: { compact: true } })
  expect(spec.legend).toEqual({ ...GRAPH_DEFAULTS.legend, compact: true })
  expect(spec.layout).toEqual(GRAPH_DEFAULTS.layout)
})

test("a stated channel replaces the default's whole, scale and all", () => {
  const spec = withDefaults({
    nodes: { encoding: { strokeWidth: { field: 'frequency' } } },
  })
  expect(spec.nodes?.encoding?.strokeWidth).toEqual({ field: 'frequency' })
  expect(spec.nodes?.encoding?.opacity).toEqual(
    GRAPH_DEFAULTS.nodes.encoding.opacity,
  )
})

test('the stated-only writer keeps only what differs from the defaults', () => {
  expect(statedSpec(GRAPH_DEFAULTS)).toEqual({})
  expect(
    statedSpec(
      withDefaults({
        layout: { mode: 'auto' },
        legend: { compact: true },
        nodes: { encoding: { color: { field: 'depth' } } },
      }),
    ),
  ).toEqual({
    layout: { mode: 'auto' },
    legend: { compact: true },
    nodes: { encoding: { color: { field: 'depth' } } },
  })
})

test('a channel differing in one member is written whole', () => {
  expect(
    statedSpec({
      nodes: {
        encoding: {
          strokeWidth: {
            field: 'depth',
            scale: { type: 'linear', range: [1, 8] },
          },
        },
      },
    }),
  ).toEqual({
    nodes: {
      encoding: {
        strokeWidth: {
          field: 'depth',
          scale: { type: 'linear', range: [1, 8] },
        },
      },
    },
  })
})
