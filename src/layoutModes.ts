import { hasOneContigBackbone, isOffReference } from './anchoredNodes'
import { anchoredLayout } from './layout/anchoredLayout'
import { levelOpenSkips, withoutOpenSkips } from './layout/openSkips'
import { orderedLayout } from './layout/orderedLayout'
import { sampleRowLayout } from './layout/sampleRowLayout'
import {
  hasTubeMapBackbone,
  hasTubeMapPaths,
  tubeMapLayout,
  tubeMapReferenceLayout,
} from './layout/tubeMapLayout'
import { walkRowLayout } from './layout/walkRowLayout'

import type { SampleTable } from './grammar/fields'
import type { ResolvedGraphSpec } from './grammar/spec'
import type { LayoutModeValue } from './layoutModeValues'
import type { Graph, LayoutResult } from './types'

// What a host hands a mode beside the graph and its region: `keepRows` is the
// sample rows on screen, which only the sample-row layout reads
// (LayoutResult.sampleRows); `spec` is the resolved spec and `samples` the
// sample table read for data.samples, which only the tube maps read
export interface LayoutModeInputs {
  keepRows?: readonly string[]
  spec?: ResolvedGraphSpec
  samples?: SampleTable
}

// The force layout's menu label. jbrowse-components' check-menu-labels scans
// this src/ for string literals, so a documented **Layout → …** path is held
// to what the dropdown renders.
export const FORCE_LAYOUT_LABEL = 'Force-directed layout'

// One table drives the persisted enum, the toolbar dropdown, and the dispatch in
// the model, so adding a layout is one entry rather than several edits that can
// disagree.
//
// `run` returning undefined means "this mode can't draw this graph" and hands
// off to the remote Bandage FMMM engine. 'anchored' uses it when a GFA has no
// rank-0 backbone — neither declared in rGFA tags nor derivable from P/W lines
// (pathAnchoring.ts) — and 'force' is simply the mode that always takes it.
export interface LayoutMode {
  value: LayoutModeValue
  label: string
  description: string
  // `region` is the interval the cut was made for, absent for a whole-file
  // import. The reference-anchored modes scale their rows and their allele
  // floor against it rather than against the backbone they were handed, which
  // a long-range allele's far anchor stretches well past the window
  // (referenceSpan).
  run: (
    graph: Graph,
    region?: { start: number; end: number },
    inputs?: LayoutModeInputs,
  ) => LayoutResult | undefined
  // whether this mode can draw this graph at all; the dropdown greys out the
  // rest rather than hiding them, so the reason a mode is unavailable stays
  // visible instead of the menu silently changing shape between graphs
  available: (graph: Graph) => boolean
  // whether a cut for this mode carries a window-width margin each side, to
  // pan over before the next cut. A mode that draws a picture of the window
  // — force, ordered, and walk rows, whose bars are lengths through it — is
  // cut to the window alone.
  cutMargins: boolean
  // whether this mode measures each haplotype's walk whole, so a GBZ cut
  // follows every snarl that leaves the window rather than breaking a walk
  // where it leaves the window's snarls: at a duplication array the lighter
  // cut hands one walk back in pieces
  wholeWalks: boolean
  // whether `run` draws this graph itself, as opposed to handing off to the
  // engine. Not the same question as `available` and not derivable from it:
  // 'force' is available for every graph and draws none of them itself. The two
  // coincide for the anchored modes, which is stated by sharing the predicate
  // rather than by restating it.
  drawsLocally: (graph: Graph) => boolean
  // whether the canvas draws this mode's nodes, which genes, bubble halos,
  // deletion arcs, the reference strip, facet panels and an SVG figure sit
  // on. A tube map and walk rows draw a picture of their own over it.
  drawsNodes: boolean
}

const hasBackbone = hasOneContigBackbone
const hasWalks = (graph: Graph) =>
  hasBackbone(graph) && (graph.paths?.length ?? 0) > 1
const hasAlleles = (graph: Graph) =>
  hasBackbone(graph) && graph.nodes.some(isOffReference)

// A layout on one straight reference row, with the deletions that run past the
// window drawn over it
function withOpenSkips(
  graph: Graph,
  run: (graph: Graph) => LayoutResult | undefined,
) {
  const placed = withoutOpenSkips(graph).graph
  const layout = run(placed)
  return layout && placed !== graph
    ? {
        ...layout,
        nodePositions: {
          ...layout.nodePositions,
          ...levelOpenSkips(graph, layout.nodePositions),
        },
      }
    : layout
}

/**
 * Every layout, with its label: `anchored`, `ordered`, `samplerows`,
 * `walkrows`, `tubemap`, `tubemapref` and `force`
 *
 * `satisfies` rather than a `: LayoutMode[]` annotation: the annotation widened
 * every `value` to string, which collapsed LayoutModeValue to string and left
 * the persisted enum unable to state which values it accepts.
 *
 * @category Layouts
 */
export const LAYOUT_MODES = [
  {
    value: 'anchored',
    label: 'Anchored',
    description:
      'x is reference bp, one row per stable rank. Needs rGFA tags or a reference path, on one contig.',
    run: (graph, region) =>
      hasBackbone(graph)
        ? withOpenSkips(graph, placed => anchoredLayout(placed, region))
        : undefined,
    cutMargins: true,
    wholeWalks: false,
    available: hasBackbone,
    drawsLocally: hasBackbone,
    drawsNodes: true,
  },
  {
    value: 'samplerows',
    label: 'Sample rows',
    description:
      'x is reference bp, one row per contributing assembly. Needs rGFA tags or a reference path, on one contig.',
    run: (graph, region, inputs?) =>
      hasAlleles(graph)
        ? sampleRowLayout(graph, region, inputs?.keepRows)
        : undefined,
    cutMargins: true,
    wholeWalks: false,
    available: hasAlleles,
    drawsLocally: hasAlleles,
    drawsNodes: true,
  },
  {
    value: 'walkrows',
    label: 'Haplotype rows',
    description:
      "One bar per haplotype along its own bp, so a repeat expansion reads as a longer bar, with that haplotype's own genes boxed where they are known. Ribbons can join each bar to the next where the two haplotypes share a path. Needs a reference on one contig and two or more walks.",
    run: (graph, region) =>
      hasWalks(graph) ? walkRowLayout(graph, region) : undefined,
    cutMargins: false,
    wholeWalks: true,
    available: hasWalks,
    drawsLocally: hasWalks,
    drawsNodes: false,
  },
  {
    value: 'ordered',
    label: 'Ordered',
    description:
      'x is reference order, not bp: every node gets room, bubbles read as lenses. Needs rGFA tags or a reference path, on one contig.',
    run: graph =>
      hasBackbone(graph) ? withOpenSkips(graph, orderedLayout) : undefined,
    cutMargins: false,
    wholeWalks: false,
    available: hasBackbone,
    drawsLocally: hasBackbone,
    drawsNodes: true,
  },
  {
    value: 'tubemap',
    label: 'Tube map',
    description:
      'sequenceTubeMap: every path a coloured tube through boxed nodes, columns in node order and node widths log-scaled. Needs P or W lines.',
    run: (graph, _region?, inputs?) =>
      tubeMapLayout(graph, inputs?.spec, inputs),
    cutMargins: false,
    wholeWalks: false,
    available: hasTubeMapPaths,
    drawsLocally: hasTubeMapPaths,
    drawsNodes: false,
  },
  {
    value: 'tubemapref',
    label: 'Tube map on reference',
    description:
      'The tube map with each column at the reference bp it covers, so the tubes line up with the tracks around them. Needs P or W lines and a reference path on one contig.',
    run: (graph, _region?, inputs?) =>
      hasTubeMapBackbone(graph)
        ? tubeMapReferenceLayout(graph, inputs?.spec, inputs)
        : undefined,
    cutMargins: true,
    wholeWalks: false,
    available: hasTubeMapBackbone,
    drawsLocally: hasTubeMapBackbone,
    drawsNodes: false,
  },
  {
    value: 'force',
    label: FORCE_LAYOUT_LABEL,
    description: 'OGDF FMMM (wasm) or stress, whichever engine is chosen.',
    run: () => undefined,
    cutMargins: false,
    wholeWalks: false,
    available: () => true,
    drawsLocally: () => false,
    drawsNodes: true,
  },
] as const satisfies readonly LayoutMode[]

export { LAYOUT_MODE_VALUES } from './layoutModeValues'
export type { LayoutModeValue } from './layoutModeValues'

// Whether the drawing a mode produces for a graph comes from the FMMM engine.
// The settings that only the engine reads — layout quality, bubble spread —
// are shown against this, so a control that cannot do anything to the drawing
// on screen says so instead of appearing to work.
export function modeUsesLayoutEngine(value: string, graph: Graph) {
  return !layoutModeByValue(value).drawsLocally(graph)
}

/**
 * The layout along the reference a mode names. Its `run(graph, region)` gives
 * the layout, or `undefined` when that layout cannot draw the graph
 *
 * @category Layouts
 */
export function layoutModeByValue(value: string) {
  // An unknown value can only come from a snapshot written by a build that had
  // a mode this one doesn't. It falls back to 'anchored' rather than to the model's
  // own default of 'force', because 'anchored' declines any graph it cannot draw and
  // hands off to force anyway, so this is the fallback that covers both.
  return LAYOUT_MODES.find(m => m.value === value) ?? LAYOUT_MODES[0]
}
