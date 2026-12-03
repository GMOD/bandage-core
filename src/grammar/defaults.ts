import { FIGURE_WIDTH_PX } from '../layout/fitAssumptions'
import { MIN_WALKS_PX } from '../nodeWidths'
import { ENGINE_DEFAULTS } from '../pipeline'
import { FADED_ALPHA } from '../renderer/colorBits'
import { DEFAULT_TRACK_FIT } from '../trackFit'
import { readGraphSpec } from './read'

import type { Problem } from './read'
import type { GraphSpec } from './spec'

export const NODE_PX = 6
export const LINK_PX = 2
export const GROW_MAX_HEIGHT = 800

export const GRAPH_DEFAULTS = {
  width: FIGURE_WIDTH_PX,
  height: 800,
  heightMode: DEFAULT_TRACK_FIT,
  growMaxHeight: GROW_MAX_HEIGHT,
  transform: [],
  layout: {
    mode: 'force',
    engine: ENGINE_DEFAULTS.engine,
    quality: 2,
    spread: ENGINE_DEFAULTS.bubbleSpread,
    spacing: ENGINE_DEFAULTS.spacing,
    separation: ENGINE_DEFAULTS.componentSeparation,
    linear: ENGINE_DEFAULTS.linearLayout,
  },
  resolve: { scale: { strokeWidth: 'shared', color: 'independent' } },
  nodes: {
    encoding: {
      strokeWidth: {
        field: 'depth',
        scale: { type: 'linear', range: [MIN_WALKS_PX, NODE_PX] },
      },
      opacity: { field: 'lifted', scale: { range: [FADED_ALPHA, 1] } },
    },
  },
  links: {
    show: true,
    encoding: {
      strokeWidth: {
        field: 'depth',
        scale: { type: 'linear', range: [MIN_WALKS_PX, NODE_PX] },
      },
    },
  },
  deletions: { show: ENGINE_DEFAULTS.showDeletionEdges },
  bubbles: { show: false },
  paths: { show: false },
  ends: { show: true },
  strip: { show: true },
  axis: { show: false },
  genes: { show: true },
  repeats: { show: true },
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
  tubes: { stat: 'identity' },
  rows: { show: false, ribbons: { show: false }, blocks: { show: false } },
  labels: {
    lengths: { show: true },
    shares: { show: false },
    loops: { show: true },
  },
  legend: { show: true, placement: 'column', compact: false, counts: true },
  hover: 'nodes',
  frame: 'cut',
  extent: 'fetched',
} as const satisfies GraphSpec

type Plain = Readonly<Record<string, unknown>>

const isPlain = (value: unknown): value is Plain =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// what is stated or defaulted whole: a channel, a walk, a list
const isWhole = (path: readonly string[]) =>
  path.at(-2) === 'encoding' || path.at(-1) === 'data'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

function merged(stated: unknown, defaults: unknown, path: string[]): unknown {
  return stated === undefined
    ? defaults
    : isPlain(stated) && isPlain(defaults) && !isWhole(path)
      ? Object.fromEntries(
          [...new Set([...Object.keys(defaults), ...Object.keys(stated)])].map(
            key => [key, merged(stated[key], defaults[key], [...path, key])],
          ),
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

// The spec with every key it leaves unset at its default. A channel, a part's
// `data` and a list are stated whole, so a channel stated with a field of its
// own takes none of the default channel's scale.
export function withDefaults(spec: GraphSpec) {
  return checked(merged(spec, GRAPH_DEFAULTS, []))
}

// The spec as written down: only what differs from the defaults, so a link
// stays short and reads as what was changed, and a setting left alone cannot
// drift from core's own default for it
export function statedSpec(spec: GraphSpec) {
  return checked(differs(spec, GRAPH_DEFAULTS, []) ?? {})
}

function refused(problems: readonly Problem[]): never {
  throw new Error(problems.map(p => `${p.path}: ${p.message}`).join('; '))
}

function checked(value: unknown) {
  const { spec, problems = [] } = readGraphSpec(value)
  return spec ?? refused(problems)
}
