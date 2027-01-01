import { EXON_LINE_PX } from '../genes/exonOutline'
import { FIGURE_WIDTH_PX } from '../layout/fitAssumptions'
import { MIN_WALKS_PX } from '../nodeWidths'
import { ENGINE_DEFAULTS } from '../pipeline'
import { FADED_ALPHA } from '../renderer/colorBits'
import { DEFAULT_TRACK_FIT } from '../trackFit'
import { LINK_PX, NODE_PX } from './channels'
import { graphSpecOf } from './read'

import type { GraphSpec } from './spec'

export const GROW_MAX_HEIGHT = 800

/**
 * The value every unset key of a spec takes, but for one the graph decides, as
 * `layoutEngineOf` does `layout.engine` and `haplotypesShown` `labels.haplotypes.show`
 *
 * @category The graph spec
 */
export const GRAPH_DEFAULTS = {
  width: FIGURE_WIDTH_PX,
  height: 800,
  heightMode: DEFAULT_TRACK_FIT,
  growMaxHeight: GROW_MAX_HEIGHT,
  transform: [],
  layout: {
    mode: 'force',
    quality: ENGINE_DEFAULTS.quality,
    spread: ENGINE_DEFAULTS.spread,
    spacing: ENGINE_DEFAULTS.spacing,
    separation: ENGINE_DEFAULTS.separation,
    linear: ENGINE_DEFAULTS.linear,
  },
  resolve: { scale: { strokeWidth: 'shared', color: 'independent' } },
  nodes: {
    encoding: {
      strokeWidth: {
        field: 'depth',
        scale: { type: 'linear', range: [MIN_WALKS_PX, NODE_PX] },
      },
      width: { field: 'length', scale: { type: 'log' } },
      opacity: { field: 'lifted', scale: { range: [FADED_ALPHA, 1] } },
    },
  },
  links: {
    show: true,
    arrows: { show: true, every: false },
    encoding: { strokeWidth: { value: LINK_PX } },
  },
  deletions: { show: ENGINE_DEFAULTS.deletions },
  bubbles: { show: false },
  paths: { show: false },
  ends: { show: true },
  strip: { show: true, collapsed: false, walks: { show: true } },
  axis: { show: false },
  genes: {
    show: true,
    copies: 'all',
    encoding: {
      strokeWidth: { value: EXON_LINE_PX },
      opacity: { value: 1 },
    },
  },
  sites: {
    small: { show: false },
    encoding: {
      strokeWidth: { field: 'haplotypes' },
      lightness: { field: 'reaching' },
    },
    ticks: { show: false },
  },
  threads: {
    encoding: { strokeWidth: { field: 'count', scale: { type: 'log' } } },
  },
  tubes: {
    stat: 'identity',
    arrows: { show: true },
    encoding: { strokeWidth: { field: 'count', scale: { type: 'linear' } } },
  },
  rows: { show: false, ribbons: { show: false }, blocks: { show: false } },
  labels: {
    lengths: { show: true },
    repeats: { show: false },
    carriers: { show: true },
    loops: { show: true },
  },
  legend: { show: true, placement: 'column', compact: false, counts: true },
  hover: 'nodes',
  frame: 'cut',
  extent: 'fetched',
} as const satisfies GraphSpec

type Plain = Readonly<Record<string, unknown>>

// What a channel maps where a spec states a scale for it and no field, its own
// default being one value, which a scale has nothing to do with
const SCALED: Readonly<Record<string, Plain>> = {
  'links.encoding.strokeWidth': {
    field: 'depth',
    scale: { type: 'linear', range: [MIN_WALKS_PX, NODE_PX] },
  },
}

const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isChannel = (path: readonly string[]) => path.at(-2) === 'encoding'

// what is stated or defaulted whole: a channel, a walk, a list
const isWhole = (path: readonly string[]) =>
  isChannel(path) || path.at(-1) === 'data'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const mapsAField = (channel: Plain) =>
  channel.field !== undefined || channel.value !== undefined

const membersOf = (value: unknown) => (isPlain(value) ? value : {})

const scaleOver = (stated: Plain, defaults: Plain) =>
  stated.scale === undefined && defaults.scale === undefined
    ? {}
    : { scale: { ...membersOf(defaults.scale), ...membersOf(stated.scale) } }

const overDefault = (stated: Plain, defaults: Plain) => ({
  ...defaults,
  ...stated,
  ...scaleOver(stated, defaults),
})

function merged(stated: unknown, defaults: unknown, path: string[]): unknown {
  return stated === undefined
    ? defaults
    : isPlain(stated) && isPlain(defaults) && !isWhole(path)
      ? Object.fromEntries(
          [...new Set([...Object.keys(defaults), ...Object.keys(stated)])].map(
            key => [key, merged(stated[key], defaults[key], [...path, key])],
          ),
        )
      : isPlain(stated) &&
          isPlain(defaults) &&
          isChannel(path) &&
          !mapsAField(stated) &&
          mapsAField(defaults)
        ? overDefault(
            stated,
            (stated.scale === undefined ? undefined : SCALED[path.join('.')]) ??
              defaults,
          )
        : stated
}

function differs(stated: unknown, defaults: unknown, path: string[]): unknown {
  const entries =
    isPlain(stated) && isPlain(defaults) && !isWhole(path)
      ? Object.entries(stated).flatMap(([key, value]) => {
          const out = differs(value, defaults[key], [...path, key])
          return out === undefined ? [] : [[key, out] as const]
        })
      : []
  return stated === undefined || same(stated, defaults)
    ? undefined
    : isPlain(stated) && isPlain(defaults) && !isWhole(path)
      ? entries.length > 0
        ? Object.fromEntries(entries)
        : undefined
      : stated
}

// A part's `data`, a list and a channel stating a field or a value are stated
// whole; a channel stating neither keeps its default's field, its scale keys
// laid over the default's, and one whose default is a value takes SCALED's
export function withDefaults(spec: GraphSpec) {
  return graphSpecOf(merged(spec, GRAPH_DEFAULTS, []))
}

/**
 * The spec as written down: only what differs from `GRAPH_DEFAULTS`
 *
 * @category The graph spec
 */
export function statedSpec(spec: GraphSpec) {
  return graphSpecOf(differs(spec, GRAPH_DEFAULTS, []) ?? {})
}
