import { LABEL_DEFAULTS } from '../graphLabels'
import { FIGURE_WIDTH_PX } from '../layout/fitAssumptions'
import { COUNT_LANE_PX } from '../nodeWidths'
import { ENGINE_DEFAULTS } from '../pipeline'
import { FADED_ALPHA } from '../renderer/colorBits'
import { GRAPH_DEFAULTS, statedSpec, withDefaults } from './defaults'
import { readGraphSpec } from './read'
import { GRAPH_SPEC_SCHEMA } from './spec.ts'

test('the defaults read as a spec', () => {
  expect(readGraphSpec(GRAPH_DEFAULTS)).toEqual({ spec: GRAPH_DEFAULTS })
})

test('the defaults are what a figure drew when its spec said nothing', () => {
  expect(GRAPH_DEFAULTS.width).toBe(FIGURE_WIDTH_PX)
  expect(GRAPH_DEFAULTS.height).toBe(800)
  expect(GRAPH_DEFAULTS.layout).toEqual({
    mode: 'force',
    engine: ENGINE_DEFAULTS.engine,
    quality: ENGINE_DEFAULTS.quality,
    spread: ENGINE_DEFAULTS.spread,
    spacing: ENGINE_DEFAULTS.spacing,
    separation: ENGINE_DEFAULTS.separation,
    linear: ENGINE_DEFAULTS.linear,
  })
  expect(GRAPH_DEFAULTS.deletions.show).toBe(ENGINE_DEFAULTS.deletions)
  expect(GRAPH_DEFAULTS.nodes.encoding.strokeWidth.scale.range.at(-1)).toBe(6)
  expect(GRAPH_DEFAULTS.nodes.encoding.opacity.scale.range[0]).toBe(FADED_ALPHA)
  expect(GRAPH_DEFAULTS.labels).toEqual({
    lengths: { show: LABEL_DEFAULTS.nodeLengths },
    repeats: { show: false },
    shares: { show: false },
    carriers: { show: true },
    loops: { show: true },
  })
  expect(GRAPH_DEFAULTS.legend.compact).toBe(false)
  expect(GRAPH_DEFAULTS.legend.counts).toBe(true)
  expect(GRAPH_DEFAULTS.sites.small.show).toBe(false)
  expect(GRAPH_DEFAULTS.ends.show).toBe(true)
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

test('the stated-only writer carries a $schema the spec states and writes none of its own', () => {
  expect(statedSpec({})).toEqual({})
  expect(statedSpec({ $schema: GRAPH_SPEC_SCHEMA, width: 900 })).toEqual({
    $schema: GRAPH_SPEC_SCHEMA,
    width: 900,
  })
})

test('the stated-only writer keeps only what differs from the defaults', () => {
  expect(statedSpec(GRAPH_DEFAULTS)).toEqual({})
  expect(
    statedSpec(
      withDefaults({
        layout: { mode: 'anchored' },
        legend: { compact: true },
        nodes: { encoding: { color: { field: 'depth' } } },
      }),
    ),
  ).toEqual({
    layout: { mode: 'anchored' },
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

test("a channel stating neither a field nor a value keeps its default's field, its scale keys laid over the default's", () => {
  expect(
    withDefaults({
      nodes: { encoding: { strokeWidth: { scale: { range: [1, 10] } } } },
    }).nodes?.encoding?.strokeWidth,
  ).toEqual({ field: 'depth', scale: { type: 'linear', range: [1, 10] } })
  expect(
    withDefaults({
      threads: { encoding: { strokeWidth: { scale: { type: 'linear' } } } },
    }).threads?.encoding?.strokeWidth,
  ).toEqual({ field: 'count', scale: { type: 'linear' } })
  expect(
    withDefaults({
      nodes: { encoding: { opacity: { scale: { range: [0.6, 1] } } } },
    }).nodes?.encoding?.opacity,
  ).toEqual({ field: 'lifted', scale: { range: [0.6, 1] } })
  expect(
    withDefaults({
      sites: { encoding: { lightness: { legend: { title: 'short' } } } },
    }).sites?.encoding?.lightness,
  ).toEqual({ field: 'reaching', legend: { title: 'short' } })
  expect(
    withDefaults({ nodes: { encoding: { strokeWidth: {} } } }).nodes?.encoding
      ?.strokeWidth,
  ).toEqual(GRAPH_DEFAULTS.nodes.encoding.strokeWidth)
})

test("a channel stating a field or a value takes none of the default's scale, and one with no field by default is kept as stated", () => {
  expect(
    withDefaults({
      nodes: {
        encoding: { strokeWidth: { value: 4, scale: { range: [1, 10] } } },
      },
    }).nodes?.encoding?.strokeWidth,
  ).toEqual({ value: 4, scale: { range: [1, 10] } })
  expect(
    withDefaults({
      links: { encoding: { color: { scale: { scheme: 'length' } } } },
    }).links?.encoding?.color,
  ).toEqual({ scale: { scheme: 'length' } })
  expect(
    withDefaults({
      nodes: { encoding: { width: { scale: { type: 'identity' } } } },
    }).nodes?.encoding?.width,
  ).toEqual({ field: 'length', scale: { type: 'identity' } })
})

test('null turns off a channel that can be off, and the stated-only writer keeps it', () => {
  const off = {
    nodes: { encoding: { opacity: null } },
    sites: { encoding: { lightness: null } },
  }
  const full = withDefaults(off)
  expect(full.nodes?.encoding?.opacity).toBeNull()
  expect(full.sites?.encoding?.lightness).toBeNull()
  expect(full.sites?.encoding?.strokeWidth).toEqual({ field: 'haplotypes' })
  expect(statedSpec(full)).toEqual(off)
})
