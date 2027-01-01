import { BUBBLE_HALO_COLOR } from './bubbles/bubbleLabel'
import { inkRangeY, inkUnderBox } from './drawnInk'
import { escapeAttr, serializeEl } from './el'
import {
  FACET_GAP_PX,
  FACET_PAD_PX,
  FACET_TITLE_PX,
  facetGrid,
} from './facetGrid'
import { figureFit, figureScene, shownGenes } from './figureScene'
import {
  exonCuts,
  exonOutlineStyle,
  exonOutlineTree,
  exonStretches,
  outlinedCopies,
} from './genes/exonOutline'
import { geneColors } from './genes/geneColor'
import { genePins } from './genes/genePins'
import { siteGenePins } from './genes/siteGenes'
import { GRAPH_DEFAULTS } from './grammar/defaults'
import { graphSpecOf } from './grammar/read'
import { drawnMarks, graphKey, walkKeyEntry } from './graphKey'
import {
  formatBp,
  labelledNodeLengths,
  labelledHaplotypes,
  writesHaplotypes,
} from './graphLabels'
import { HALO_FACTOR, HALO_OPACITY, TICK_PX, TICK_WIDTH } from './halo'
import { LEGEND_INSET_PX, keyCornerBox } from './keyColumn'
import {
  GENE_LABEL_STYLE,
  exonOutlinePieces,
  geneLeader,
  layoutLabels,
} from './labelLayout'
import { FIT_PADDING } from './layout/fitAssumptions'
import { liftedRowInks } from './layout/rowInks'
import {
  walkRowsKey,
  walkRowsKeyTree,
  walkRowsTree,
} from './layout/walkRowDraw'
import { walkRowLabels } from './layout/walkRowLayout'
import {
  partLinks,
  ribbonsKeyed,
  walkRowPartTrees,
} from './layout/walkRowPaint'
import {
  specWalkStrip,
  stripGeneGaps,
  walkStripFrame,
  walkStripLabelsTree,
} from './layout/walkStrip'
import { foldedUnderBp, nodesNotDrawn } from './levelOfDetail'
import {
  NODE_NAME_INK,
  NODE_NAME_PX,
  nameChipBox,
  nodeNames,
} from './nodeNames'
import { LABEL_CHAR_PX, LABEL_PAD, LABEL_PX } from './overlayLabels'
import { PASS_BAR_HEIGHT, passBarTree, passBars } from './passBar'
import { passLabelCandidates, passLeader } from './passLabels'
import { keyReferenceName } from './reference'
import { TICK_FONT_PX, TICK_HALO_PX, TICK_INK } from './referenceTicks'
import { Canvas2DRenderer, arrowheadOutline } from './renderer/Canvas2DRenderer'
import { abgrAlpha, abgrHex } from './renderer/colorBits'
import { batchInk } from './renderer/graphPaint'
import { isMotifSwatch, keyMotif, motifSvg } from './renderer/keyMotifs'
import {
  LANE_HEAD_HALO_PX,
  LANE_HEAD_LENGTH,
  LANE_HEAD_MIN_PX,
  laneHeadInk,
} from './renderer/laneHeads'
import { svgCanvas } from './renderer/svgCanvas'
import { THREAD_PX } from './renderer/walkLanes'
import { shownWalkLabels } from './shownWalk'
import { drawTubeMap, tubeMapPicture } from './tubeMap/draw'
import { tubeMapFrame } from './tubeMap/frame'
import { svgPath } from './util/geometry'
import { pushAll } from './util/groups'
import { version } from './version'
import { axisScaleOf, padded, viewportOf } from './viewport'
import { liftedLabelsOf } from './walkLabels'

import type { KeyedAbridged } from './abridgedKey'
import type { GeneModel, GenePin } from './genes/genePins'
import type { SiteGene } from './genes/siteGenes'
import type { GraphSpec } from './grammar/spec'
import type { GraphKeyEntry, GraphKeySection, GraphKeySwatch } from './graphKey'
import type { LabelLayout } from './labelLayout'
import type {
  GeneGaps,
  RowGene,
  RowPitch,
  WalkRowsWithCalls,
} from './layout/walkRowDraw'
import type { WalkRows } from './layout/walkRows'
import type { Box } from './overlayLabels'
import type { Bounds } from './pipeline'
import type { ReferenceTick } from './referenceTicks'
import type { RenderBatch } from './renderer/types'
import type { Graph, LayoutResult } from './types'
import type { AxisScale } from './util/geometry'
import type { WalkLift } from './walkHighlight'

// A graph drawn to a standalone SVG, the way the plugin and panbandage draw it
// on screen: the same geometry through the same renderer, the genes on its
// backbone, the lifted walks' keys and, faceted, a panel per walk or a row per
// sample. It reads no DOM, so a script can make the figure from a spec and make
// it again; the SVG names the version that drew it and the spec it drew.

export interface FigureOptions {
  // the graph spec (agent-docs/graph-grammar.md), read through readGraphSpec
  // and resolved on the graph: a key the grammar does not have throws with
  // every problem the reader found
  spec?: GraphSpec
  // the transform a host shows its drawing at, layout units to px of the
  // spec's `width` x `height` pane: the figure draws at it, the drawing cut
  // at the pane's edges as the host cuts it, and keys what that pane shows,
  // where it would otherwise fit the whole drawing. View state beside the
  // spec, not grammar. Facet panels fit their own
  view?: {
    scaleX: number
    scaleY: number
    translateX: number
    translateY: number
  }
  // genes on the backbone's refNames (featuresOnBackbone), outlined on the
  // nodes that carry their exons and named under them, as the host read
  // them from the spec's genes.data
  genes?: GeneModel[]
  // the genes some haplotypes have on their own sequence off the reference, by
  // the node of its site (siteGenes), already cut to genes.data.names: a site
  // may name C4 what the names list as C4A
  siteGenes?: ReadonlyMap<string, readonly SiteGene[]>
  // the walk rows a host draws, after its repeat pick and sample filter, for a
  // walk-rows layout; the figure draws their bars, readouts and key in place
  // of nodes
  walkRows?: WalkRowsWithCalls
  // the pitch the walk rows draw at, the layout's own unless a view packed
  // them denser to fit
  walkRowPitch?: RowPitch
  // each row's genes as offsets along its bar, and the rows read none
  rowGenes?: Map<string, RowGene[]>
  rowGeneGaps?: GeneGaps
  // what the rows' boxes are, singular, for the key: 'gene' unless named
  rowAnnotation?: string
  // the walk rows a host read for the spec's rows.show, in a strip under a
  // layout that draws nodes, with their genes. Unset, a figure that draws
  // nodes reads the strip rows.show asks for off the graph itself, unless it
  // draws a host's pane at its `view`, whose strip is the host's to hand
  walkStrip?: {
    rows: WalkRows
    rowGenes?: Map<string, RowGene[]>
    rowGeneGaps?: GeneGaps
  }
  // the graph before the spec's `transform`, as laidOutGraph returns it, which
  // the strip is read off: a graph folded to threads holds a path per thread,
  // each without the sites the fold hid. Unset, the strip is read off the
  // graph drawn
  whole?: Graph
  abridged?: KeyedAbridged
}

const FONT = 'font-family="Helvetica, Arial, sans-serif" font-size="11"'
const BAR_PX = 48
const SWATCH_PX = 18
const SWATCH_LANE_PX = 8
const KEY_GAP_PX = 16
const KEY_LINE_PX = 16
const KEY_TALL_PX = 32
const KEY_UNDER_PX = 15
const STRIP_KEY_PX = 22
const ROW_NAME_X = 6
const GENE_INK = '#1c1c22'
const SIZE_PX = 10
const SIZE_INK = '#18181c'
const SCALE_BAR_PX = 120
const SCALE_BAR_INSET_PX = 8
const OVERLAY_KEY_PAD_PX = 4
// the least between the pane's edge and ink that runs past the nodes, an
// arch's or a rail's
const INK_EDGE_PX = 4
// a drawing shown at a host's view holds what lies this many panes round it
const VIEW_PAD_PANES = 0.5

// px over and under the pads a fit gives a drawing's nodes, for ink past them
interface Past {
  top: number
  bottom: number
}
const NO_PAST: Past = { top: 0, bottom: 0 }
const samePast = (a: Past, b: Past) => a.top === b.top && a.bottom === b.bottom

// the longest of 1, 2 or 5 times a power of ten that `bp` holds
function scaleBarBp(bp: number) {
  const power = 10 ** Math.floor(Math.log10(Math.max(bp, 1)))
  return ([5, 2, 1].find(n => n * power <= bp) ?? 1) * power
}

const inkAttrs = (attr: 'fill' | 'stroke', ink: number) => {
  const alpha = abgrAlpha(ink)
  return `${attr}="${abgrHex(ink)}"${alpha < 255 ? ` ${attr}-opacity="${+(alpha / 255).toFixed(3)}"` : ''}`
}

const swatchPx = (swatch: GraphKeySwatch | undefined) =>
  !swatch
    ? 0
    : swatch.kind === 'scale' ||
        swatch.kind === 'width' ||
        swatch.kind === 'wedge'
      ? BAR_PX
      : isMotifSwatch(swatch)
        ? Math.max(SWATCH_PX, keyMotif(swatch).width)
        : SWATCH_PX

function headsSwatchSvg(ink: number, haloed: boolean, against = false) {
  const width = haloed ? LANE_HEAD_MIN_PX : SWATCH_LANE_PX
  const length = width * LANE_HEAD_LENGTH
  const tips = haloed ? [length, SWATCH_PX] : [SWATCH_PX - 1]
  const d = tips
    // heads that point back along the line stand where the others do, turned
    .map(x => (against ? x - length : x))
    .map(x => {
      const [tip, left, notch, right] = arrowheadOutline(
        {
          x,
          y: 9,
          angle: against ? Math.PI : 0,
          length,
          halfWidth: width / 2,
          color: ink,
        },
        { scaleX: 1, scaleY: 1, translateX: 0, translateY: 0, dpr: 1 },
      )
      return `M${[tip, left, notch, right].map(p => `${+p.x.toFixed(1)},${+p.y.toFixed(1)}`).join('L')}Z`
    })
    .join('')
  return [
    `<line y1="9" y2="9" x2="${SWATCH_PX}" ${inkAttrs('stroke', ink)} stroke-width="${haloed ? THREAD_PX : SWATCH_LANE_PX}"/>`,
    haloed
      ? `<path d="${d}" fill="none" stroke="#ffffff" stroke-width="${2 * LANE_HEAD_HALO_PX}" stroke-linejoin="round"/>`
      : '',
    `<path d="${d}" fill="${abgrHex(laneHeadInk(ink, !haloed))}"/>`,
  ].join('')
}

// One key's swatch, drawn about the line 9 px down
function swatchSvg(swatch: GraphKeySwatch, id: string) {
  switch (swatch.kind) {
    case 'scale':
      return `<linearGradient id="${id}">${swatch.stops
        .map(
          s =>
            `<stop offset="${+s.offset.toFixed(4)}" stop-color="${abgrHex(s.ink)}"/>`,
        )
        .join(
          '',
        )}</linearGradient><rect y="5" width="${BAR_PX}" height="8" rx="2" fill="url(#${id})"/>`
    case 'swatch':
      return `<rect y="5" width="${SWATCH_PX}" height="8" rx="2" ${inkAttrs('fill', swatch.ink)}/>`
    case 'chip':
      return `<rect x="4" y="4" width="10" height="10" rx="2" ${inkAttrs('fill', swatch.ink)}${swatch.rim === undefined ? '' : ` ${inkAttrs('stroke', swatch.rim)} stroke-width="1"`}/>`
    case 'width':
      return (
        swatch.solid === undefined
          ? [{ x: 0, width: BAR_PX, ink: swatch.ink }]
          : [
              { x: 0, width: BAR_PX / 2, ink: swatch.solid },
              { x: BAR_PX / 2, width: BAR_PX / 2, ink: swatch.ink },
            ]
      )
        .map(
          ({ x, width, ink }) =>
            `<rect${x ? ` x="${x}"` : ''} y="${9 - swatch.px / 2}" width="${width}" height="${swatch.px}" ${inkAttrs('fill', ink)}/>`,
        )
        .join('')
    case 'wedge': {
      const base = 9 + swatch.toPx / 2
      return `<path d="M0,${base}H${BAR_PX}v${-swatch.toPx}L0,${base - swatch.fromPx}Z" ${inkAttrs('fill', swatch.ink)}/>`
    }
    case 'hollow':
      return `<rect x="1" y="5" width="${SWATCH_PX - 2}" height="8" rx="4" ${inkAttrs('fill', swatch.ink)} ${inkAttrs('stroke', swatch.rim)} stroke-width="${swatch.rimPx}"/>`
    case 'line':
      return `<line y1="9" y2="9" x1="5" x2="${SWATCH_PX - 5}" ${inkAttrs('stroke', swatch.ink)} stroke-width="1.5"/>`
    case 'skip':
    case 'turn':
    case 'lineEnd':
    case 'tube':
      return `<g transform="translate(0 9)">${motifSvg(keyMotif(swatch))}</g>`
    case 'outline':
      return `<rect x="1" y="4" width="${SWATCH_PX - 2}" height="10" ${swatch.fill === undefined ? 'fill="none"' : inkAttrs('fill', swatch.fill)} ${inkAttrs('stroke', swatch.ink)} stroke-width="2"/>`
    case 'halo':
      return `<line y1="9" y2="9" x1="5" x2="13" ${inkAttrs('stroke', swatch.ink)} stroke-opacity="0.35" stroke-width="8" stroke-linecap="round"/>`
    case 'threads':
      return [6, 9, 12]
        .map(
          ly =>
            `<line y1="${ly}" y2="${ly}" x2="${SWATCH_PX}" ${inkAttrs('stroke', swatch.ink)} stroke-width="${THREAD_PX}"/>`,
        )
        .join('')
    case 'heads':
      return headsSwatchSvg(swatch.ink, swatch.haloed, swatch.against)
  }
}

// A key entry at (x, y): its swatch, its bold name and words beside it, and
// the stretch its scale runs over on the line below. Returns its markup and
// about how wide and tall it is.
function entrySvg(entry: GraphKeyEntry, id: string): KeyAt {
  const bar = swatchPx(entry.swatch)
  const at = bar > 0 ? bar + 5 : 0
  const strong = entry.strong ?? ''
  const width = Math.max(
    at + (strong.length + entry.text.length) * LABEL_CHAR_PX,
    (entry.under?.length ?? 0) * LABEL_CHAR_PX,
  )
  return (x, y) => ({
    width,
    height: entry.under ? KEY_TALL_PX : KEY_LINE_PX,
    ...(entry.under ? { under: entry.under.length * LABEL_CHAR_PX } : {}),
    ...(entry.key === 'breaks' ? { fills: true } : {}),
    markup: `<g transform="translate(${x} ${y})" ${FONT}>${entry.swatch ? swatchSvg(entry.swatch, id) : ''}<text${at > 0 ? ` x="${at}"` : ''} y="13">${strong ? `<tspan font-weight="bold">${escapeAttr(strong)}</tspan>` : ''}${escapeAttr(entry.text)}</text>${
      entry.under ? `<text y="28">${escapeAttr(entry.under)}</text>` : ''
    }</g>`,
  })
}

// A section's heading, where its entries are counts that read only under it
function headingSvg(text: string): KeyAt {
  return (x, y) => ({
    width: text.length * LABEL_CHAR_PX,
    height: KEY_LINE_PX,
    markup: `<g transform="translate(${x} ${y})" ${FONT}><text y="13" font-weight="bold">${escapeAttr(text)}</text></g>`,
  })
}

const HEADED = new Set(['Thickness', 'Node thickness', 'Link thickness'])

// A heading and the first entry under it as one key, so no line ends between
function headed(heading: KeyAt, first: KeyAt): KeyAt {
  return (x, y) => {
    const head = heading(x, y)
    const entry = first(x + head.width + KEY_GAP_PX, y)
    return {
      width: head.width + KEY_GAP_PX + entry.width,
      height: Math.max(head.height, entry.height),
      markup: head.markup + entry.markup,
    }
  }
}

function graphKeySvg(sections: GraphKeySection[], idPrefix: string) {
  return sections.flatMap(({ id, group, entries, newLine }) =>
    entries
      .map((entry, i) => entrySvg(entry, `${idPrefix}-${id}-${i}`))
      .map((key, i) =>
        i === 0 && group && HEADED.has(group)
          ? headed(headingSvg(group), key)
          : key,
      )
      .map((key, i) => (newLine && i === 0 ? onNewLine(key) : key)),
  )
}

function onNewLine(key: KeyAt) {
  return (x: number, y: number) => ({ ...key(x, y), newLine: true })
}

// the key over the drawing's top left on a pale backing, `top` px down
const overlaid = (key: ReturnType<typeof keyLines>, top: number, left = 0) =>
  key.markup.length > 0
    ? `<g transform="translate(${left} ${top})"><rect width="${key.width + 2 * OVERLAY_KEY_PAD_PX}" height="${key.height + 2 * OVERLAY_KEY_PAD_PX}" fill="#fff" fill-opacity="0.85"/><g transform="translate(${OVERLAY_KEY_PAD_PX} ${OVERLAY_KEY_PAD_PX})">${key.markup.join('')}</g></g>`
    : ''

const NO_KEY = { markup: [], height: 0, width: 0 }

const overlaidSize = (key: ReturnType<typeof keyLines>) => ({
  width: key.width + 2 * OVERLAY_KEY_PAD_PX,
  height: key.height + 2 * OVERLAY_KEY_PAD_PX,
})

// legend.placement 'corner': the key over the drawing in keyCornerBox's
// corner, clear of its ink, else at its top right
function cornered(
  key: ReturnType<typeof keyLines>,
  under: ((box: Box) => boolean) | undefined,
  width: number,
  height: number,
  top: number,
) {
  const size = overlaidSize(key)
  const box = under
    ? keyCornerBox(
        { paneWidth: width, canvasHeight: height, legendSize: size },
        under,
      )
    : undefined
  return box
    ? overlaid(key, top + box.y0, box.x0)
    : overlaid(key, top, width - LEGEND_INSET_PX - size.width)
}

type KeyAt = (
  x: number,
  y: number,
) => {
  width: number
  height: number
  markup: string
  newLine?: boolean
  // how wide the line under it is, which leaves the rest of that line blank
  under?: number
  // whether it goes in such a blank where one has room
  fills?: boolean
}

// Keys one after another along a line, a new line where the next would run
// past the figure's right edge. What says why haplotypes break off goes beside
// the stretch a scale runs over, on a line above, where it takes no room from the
// drawing: at rice chr6:15.39-15.43 Mb a line more of key left the drawing 20 px
// less, and the inversion there lost its name
function keyLines(keys: readonly KeyAt[], width: number) {
  const markup: string[] = []
  const blanks: { x: number; y: number }[] = []
  let under: number | undefined
  let x = 6
  let y = 2
  let line = 0
  let widest = 0
  for (const key of keys) {
    const size = key(0, 0)
    const blank = size.fills && blanks.find(b => b.x + size.width <= width - 6)
    if (blank) {
      markup.push(key(blank.x, blank.y).markup)
      widest = Math.max(widest, blank.x + size.width)
      blank.x += size.width + KEY_GAP_PX
      continue
    }
    if (x > 6 && (size.newLine || x + size.width > width - 6)) {
      if (under !== undefined) {
        blanks.push({ x: under + KEY_GAP_PX, y: y + KEY_UNDER_PX })
      }
      under = undefined
      x = 6
      y += line + 4
      line = 0
    }
    if (size.under !== undefined) {
      under = x + size.under
    }
    markup.push(key(x, y).markup)
    widest = Math.max(widest, x + size.width)
    x += size.width + KEY_GAP_PX
    line = Math.max(line, size.height)
  }
  return { markup, height: y + line, width: widest }
}

// `d`, a path of absolute M and L commands in layout units, in screen px
function screenPath(
  d: string,
  t: { scaleX: number; scaleY: number; translateX: number; translateY: number },
) {
  return d.replaceAll(
    /([ML])(-?[\d.e-]+),(-?[\d.e-]+)/g,
    (_, cmd: string, x: string, y: string) =>
      `${cmd}${+(Number(x) * t.scaleX + t.translateX).toFixed(1)},${+(Number(y) * t.scaleY + t.translateY).toFixed(1)}`,
  )
}

function bubbleChip(x: number, y: number, w: number, text: string) {
  return `<rect x="${x - w / 2}" y="${y - LABEL_PX - LABEL_PAD + 2}" width="${w}" height="${LABEL_PX + LABEL_PAD * 2 - 2}" rx="3" fill="#fff" fill-opacity="0.85" stroke="${BUBBLE_HALO_COLOR}"/><text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${LABEL_PX}" fill="${BUBBLE_HALO_COLOR}" text-anchor="middle">${escapeAttr(text)}</text>`
}

function chip(x: number, y: number, w: number, name: string, note: string) {
  return `<rect x="${x - w / 2}" y="${y - LABEL_PX - LABEL_PAD + 2}" width="${w}" height="${LABEL_PX + LABEL_PAD * 2 - 2}" rx="3" fill="${GENE_LABEL_STYLE.backing}" fill-opacity="${GENE_LABEL_STYLE.backingOpacity}"/><text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${LABEL_PX}" fill="${GENE_INK}" text-anchor="middle"><tspan font-style="italic" font-weight="600">${escapeAttr(name)}</tspan>${note ? escapeAttr(note) : ''}</text>`
}

// a node's length on a pale backing, as the plugin's exported SVG writes it
// a reference coordinate's tick and its label, in grey over a white halo
function referenceTickMarkup({ x1, y1, x2, y2, x, y, text }: ReferenceTick) {
  const line = `x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke-linecap="round"`
  return [
    `<line ${line} stroke="#fff" stroke-width="3"/>`,
    `<line ${line} stroke="${TICK_INK}" stroke-width="1"/>`,
    `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${TICK_FONT_PX}" fill="${TICK_INK}" text-anchor="middle" stroke="#fff" stroke-width="${TICK_HALO_PX}" stroke-linejoin="round" paint-order="stroke">${escapeAttr(text)}</text>`,
  ].join('')
}

function sizeChip(x: number, y: number, text: string, ink = SIZE_INK) {
  const w = text.length * SIZE_PX * 0.56 + 6
  return `<rect x="${x - w / 2}" y="${y - SIZE_PX * 0.65}" width="${w}" height="${SIZE_PX * 1.3}" rx="3" fill="#fff" fill-opacity="0.8"/><text x="${x}" y="${y + SIZE_PX * 0.35}" font-family="Helvetica, Arial, sans-serif" font-size="${SIZE_PX}" fill="${ink}" text-anchor="middle">${escapeAttr(text)}</text>`
}

// a node's name on a white backing, centred on the node
function nameChip(x: number, y: number, text: string) {
  const { x0, y0, x1, y1 } = nameChipBox(text, { x, y })
  return `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="3" fill="#fff" fill-opacity="0.85"/><text x="${x}" y="${y + NODE_NAME_PX * 0.35}" font-family="Helvetica, Arial, sans-serif" font-size="${NODE_NAME_PX}" font-weight="bold" fill="${NODE_NAME_INK}" text-anchor="middle">${escapeAttr(text)}</text>`
}

// The key's height sets the pane the drawing has, whose fit decides which
// skips are long on screen, which the key lists: settled once the key leaves
// the drawing the pane it was laid out in
function settled<P, T>(
  paneUnder: (header: number) => P,
  samePane: (a: P, b: P) => boolean,
  laid: (pane: P) => { drawn: T; header: number },
) {
  let pane = paneUnder(0)
  let out = laid(pane)
  for (let i = 0; i < 3 && !samePane(pane, paneUnder(out.header)); i++) {
    pane = paneUnder(out.header)
    out = laid(pane)
  }
  return out
}

/**
 * An SVG file of the drawing, with highlighted haplotypes, a panel per
 * haplotype, genes, a key and, under a layout that draws nodes, the walk rows
 * the spec's `rows.show` asks for, read off the graph, or off `whole` where the
 * graph is a `transform`'s, unless a host hands its own as `walkStrip`
 *
 * @category Figures
 */
export function figureSvg(
  graph: Graph,
  layout: LayoutResult,
  o: FigureOptions = {},
) {
  const stated = graphSpecOf(o.spec ?? {})
  const width = stated.width ?? GRAPH_DEFAULTS.width
  const room = stated.height ?? GRAPH_DEFAULTS.height
  const rows = o.walkRows
  const rowLabels = walkRowLabels(rows, layout, o.walkRowPitch)
  const nameGutter = rowLabels.reduce(
    (most, { label }) =>
      Math.max(most, 2 * ROW_NAME_X + label.length * LABEL_CHAR_PX),
    FIT_PADDING,
  )
  const {
    spec,
    region,
    paint,
    bounds,
    rowLinks,
    rowShifts,
    nodeById,
    walkNames,
    lift,
    stripedPaths,
    halos,
    laneReach,
    fittedHeight,
    facet,
    facets,
    labelOf,
    referenceName,
    walkReference,
    geometry,
  } = figureScene(graph, layout, o, {
    widthPx: width - nameGutter - FIT_PADDING,
  })
  const rowsReference = keyReferenceName(graph, region, referenceName)
  const contigThickness = paint.thickness
  const pixelRows = layout.pixelRows ?? false
  const rampInterval = paint.positionDomain
  const genesShown = spec.genes?.show !== false
  const rowGenes = genesShown ? o.rowGenes : undefined
  const genes = shownGenes(o.genes, spec)
  const drawsNodes = !rows && !layout.tubeMap
  const tubePicture = layout.tubeMap && tubeMapPicture(layout.tubeMap)
  const strip =
    o.walkStrip ??
    (drawsNodes && !o.view
      ? specWalkStrip(o.whole ?? graph, spec, region, genes)
      : undefined)
  const stripGenes = genesShown ? strip?.rowGenes : undefined
  const sites = genesShown ? o.siteGenes : undefined
  const pins: GenePin[] =
    (genes.length || sites?.size) && !layout.tubeMap && !rows
      ? outlinedCopies(
          [
            ...genePins(graph, genes, layout.nodePositions, layout.stranded),
            ...(sites
              ? siteGenePins(
                  graph.nodes,
                  sites,
                  layout.nodePositions,
                  spec.labels?.carriers?.show,
                )
              : []),
          ],
          spec.genes?.copies,
        )
      : []
  const outlineStyle = exonOutlineStyle(spec.genes)
  const colors = geneColors(spec, !!lift || !!facets)
  const legend = spec.legend
  const keyShown = legend?.show !== false
  const keyCorner = legend?.placement === 'corner'
  const keyOver = legend?.placement === 'overlay' || keyCorner
  const nodeLengths = labelledNodeLengths(graph, spec.labels)
  const nodeHaplotypes = labelledHaplotypes(graph, spec.labels)
  let masks = 0

  // What of each exon is outlined over a view, and the ink it clears
  function exonsOf(
    highlight: WalkLift | undefined,
    t: AxisScale & { translateX: number; translateY: number },
    batch: RenderBatch,
  ) {
    const drawnInk = batchInk(
      graph,
      nodeById,
      spec,
      highlight,
      batch,
      layout.nodePositions,
      t,
    )
    const notDrawn = nodesNotDrawn(batch)
    const stretches = exonStretches(
      pins,
      drawnInk.halfWidthPx,
      highlight,
      d => screenPath(d, t),
      notDrawn,
      t,
      outlineStyle.linePx,
    )
    return { drawnInk, notDrawn, stretches }
  }

  // Exons outlined round their stretch of each node, clear of its ink, the
  // genes named under their pins and the nodes' lengths, placed as the canvas
  // hosts place them; a row layout names its rows
  function overlays(
    highlight: WalkLift | undefined,
    t: {
      scaleX: number
      scaleY: number
      translateX: number
      translateY: number
    },
    labels: LabelLayout,
    w: number,
    h: number,
    batch: Pick<
      RenderBatch,
      | 'collapsed'
      | 'laneOnly'
      | 'casedLines'
      | 'nodeStrokes'
      | 'nodeStrokeRuns'
      | 'edgeCurves'
      | 'raised'
    >,
    exonsDrawn: ReturnType<typeof exonsOf>,
  ) {
    const out: string[] = halos
      .filter(halo => !halo.whole && !halo.tick)
      .map(
        halo =>
          `<path d="${screenPath(halo.path, t)}" fill="none" stroke="${BUBBLE_HALO_COLOR}" stroke-opacity="${HALO_OPACITY}" stroke-width="${contigThickness * HALO_FACTOR}" stroke-linecap="round" stroke-linejoin="round"/>`,
      )
    const { drawnInk, notDrawn, stretches } = exonsDrawn
    const outlines = exonOutlineTree(stretches, {
      id: `exons${masks++}`,
      width: w,
      height: h,
      ...outlineStyle,
      colors,
      cuts: exonCuts(
        batch,
        stretches,
        t,
        d => screenPath(d, t),
        outlineStyle.linePx,
      ),
    })
    if (outlines) {
      out.push(serializeEl(outlines))
    }
    const screen = (p: { x: number; y: number }) => ({
      x: p.x * t.scaleX + t.translateX,
      y: p.y * t.scaleY + t.translateY,
    })
    for (const { item, x, y, w: cw, text } of labels.genes) {
      const { pin, name } = item
      const { x1, y1, x2, y2 } = geneLeader(
        { x, y },
        screen(pin.at),
        contigThickness,
        outlines &&
          exonOutlinePieces(
            pin,
            screen,
            drawnInk.halfWidthPx,
            highlight,
            notDrawn,
          ),
      )
      out.push(
        `<line x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}" stroke="${GENE_INK}" stroke-width="0.8" stroke-opacity="0.6"/>`,
        chip(x, y, cw, name, text.slice(name.length)),
      )
    }
    for (const { item, x, y, w: cw, text } of labels.passes) {
      const leader = passLeader({ x, y }, item.at)
      const passInk = abgrHex(item.ink)
      out.push(
        `<line x1="${leader.x1}" x2="${leader.x2}" y1="${leader.y1}" y2="${leader.y2}" stroke="${passInk}" stroke-width="1"/>`,
        `<circle cx="${item.at.x}" cy="${item.at.y}" r="2" fill="${passInk}"/>`,
        `<rect x="${x - cw / 2}" y="${y - LABEL_PX - LABEL_PAD + 2}" width="${cw}" height="${LABEL_PX + LABEL_PAD * 2 - 2}" rx="3" fill="#fff" fill-opacity="0.9" stroke="${passInk}"/>`,
        `<text x="${x}" y="${y}" ${FONT} font-weight="bold" fill="${passInk}" text-anchor="middle">${escapeAttr(text)}</text>`,
      )
    }
    for (const tick of labels.referenceTicks ?? []) {
      out.push(referenceTickMarkup(tick))
    }
    for (const { x, y, w: cw, text } of labels.bubbles) {
      out.push(bubbleChip(x, y, cw, text))
    }
    for (const { x, y } of labels.ticks) {
      out.push(
        `<rect x="${x - TICK_WIDTH / 2}" y="${y - TICK_PX}" width="${TICK_WIDTH}" height="${TICK_PX}" rx="${TICK_WIDTH / 2}" fill="${BUBBLE_HALO_COLOR}"/>`,
      )
    }
    for (const { points, width: px, color } of labels.edgeTips ?? []) {
      out.push(
        `<path d="${svgPath([...points])}" fill="none" stroke="${abgrHex(color)}" stroke-width="${px}" stroke-linecap="round" stroke-linejoin="round"/>`,
      )
    }
    for (const label of labels.sizes) {
      out.push(
        sizeChip(
          label.x,
          label.y,
          label.text,
          label.color === undefined ? SIZE_INK : abgrHex(label.color),
        ),
      )
    }
    for (const { item, x, y, w: cw, text, leader } of labels.loopNames) {
      const ink = item.color === undefined ? SIZE_INK : abgrHex(item.color)
      const line = leader?.(x, y)
      out.push(
        line
          ? `<line x1="${line.x1}" x2="${line.x2}" y1="${line.y1}" y2="${line.y2}" stroke="${ink}" stroke-width="0.8"/>`
          : '',
        `<rect x="${x - cw / 2}" y="${y - LABEL_PX - LABEL_PAD + 2}" width="${cw}" height="${LABEL_PX + LABEL_PAD * 2 - 2}" rx="3" fill="#fff" fill-opacity="0.85"/>`,
        `<text x="${x}" y="${y}" ${FONT} fill="${ink}" text-anchor="middle">${escapeAttr(text)}</text>`,
      )
    }
    for (const { x, y, text, leader } of labels.names) {
      out.push(
        leader
          ? `<line x1="${leader.x1}" x2="${leader.x2}" y1="${leader.y1}" y2="${leader.y2}" stroke="${NODE_NAME_INK}" stroke-width="0.8" stroke-opacity="0.6"/>`
          : '',
        nameChip(x, y, text),
      )
    }
    if (rows) {
      const frame = {
        ...t,
        width: w,
        height: h,
        ...o.walkRowPitch,
        shifts: rowShifts,
      }
      const parts = walkRowPartTrees(rows, frame, spec.rows, rowLinks)
      out.push(
        parts.ribbons ? serializeEl(parts.ribbons) : '',
        serializeEl(
          walkRowsTree(rows, frame, {
            ramp: rampInterval,
            rowGenes,
            comparing: rowLinks !== undefined,
          }),
        ),
        parts.blocks ? serializeEl(parts.blocks) : '',
      )
    }
    if (spec.axis?.show && layout.referenceAxis) {
      const bp = scaleBarBp(SCALE_BAR_PX / t.scaleX)
      const y = h - SCALE_BAR_INSET_PX
      const x2 = w - SCALE_BAR_INSET_PX
      const x1 = x2 - bp * t.scaleX
      out.push(
        `<path d="M${x1} ${y - 4}V${y}H${x2}V${y - 4}" fill="none" stroke="${SIZE_INK}"/>`,
        `<text x="${x2}" y="${y - 7}" ${FONT} text-anchor="end">${escapeAttr(`${formatBp(bp)} of ${referenceName ?? 'the reference'}`)}</text>`,
      )
    }
    for (const { label, y } of rowLabels) {
      const sy = y * t.scaleY + t.translateY
      if (sy >= 0 && sy <= h) {
        out.push(
          `<rect x="${ROW_NAME_X - 2}" y="${sy - 7}" width="${label.length * LABEL_CHAR_PX + 4}" height="14" fill="#fff" fill-opacity="0.85"/>`,
          `<text x="${ROW_NAME_X}" y="${sy + 4}" ${FONT} stroke="#fff" stroke-width="3" paint-order="stroke">${escapeAttr(label)}</text>`,
        )
      }
    }
    return out.join('')
  }

  const padY = facets ? FACET_PAD_PX : FIT_PADDING + laneReach
  const fitIn = (w: number, h: number, past: Past) =>
    figureFit(bounds, w, h, pixelRows, {
      ...(facets
        ? { padLeft: FACET_PAD_PX, padRight: FACET_PAD_PX }
        : { padLeft: nameGutter }),
      padTop: padY + past.top,
      padBottom: padY + past.bottom,
    })

  // The pane `paneOf` gives a drawing, and how far past its nodes' pads it
  // holds their ink. The fit is of the nodes, and an arch over a level
  // reference, a rail or a band of lanes runs past them by px the scale does
  // not set. Where a pane would cut it off the pads grow to hold it, and a
  // drawing that already fits keeps its place. A pane too short for both keeps
  // room for its nodes, up to half of it, and cuts the arches
  function paneHolding<P extends { width: number; height: number }>(
    highlights: readonly (WalkLift | undefined)[],
    paneOf: (past: Past) => P,
  ) {
    let past = NO_PAST
    let pane = paneOf(past)
    const tries = drawsNodes ? 3 : 0
    for (let i = 0; i < tries; i++) {
      const { scale, translateY } = fitIn(pane.width, pane.height, past)
      const axis = axisScaleOf(scale, pixelRows)
      const ink = highlights
        .map(highlight => inkRangeY(geometry(highlight, axis), axis))
        .reduce((a, b) => ({
          min: Math.min(a.min, b.min),
          max: Math.max(a.max, b.max),
        }))
      if (ink.min + translateY >= 0 && ink.max + translateY <= pane.height) {
        break
      }
      const least = bounds.minY * axis.scaleY
      const top = Math.max(0, least - ink.min + INK_EDGE_PX - padY)
      const bottom = Math.max(
        0,
        ink.max - least - bounds.h * axis.scaleY + INK_EDGE_PX - padY,
      )
      const heldIn = ({ height: h }: P) => {
        const inside = Math.max(0, h - 2 * padY)
        const nodes = Math.max(1, Math.min(bounds.h * axis.scaleY, inside / 2))
        const most = Math.max(0, inside - nodes)
        const share = Math.min(1, most / (top + bottom || 1))
        return { top: top * share, bottom: bottom * share }
      }
      past = heldIn(paneOf({ top, bottom }))
      pane = paneOf(past)
    }
    return { pane, past }
  }

  // The drawing at a w by h pane: the batch for `highlight` at `frame`, else
  // at its fit
  function view(
    highlight: WalkLift | undefined,
    w: number,
    h: number,
    past: Past,
    frame?: FigureOptions['view'],
  ) {
    const fit = frame
      ? {
          scale: frame.scaleX,
          translateX: frame.translateX,
          translateY: frame.translateY,
        }
      : fitIn(w, h, past)
    const axis = frame
      ? { scaleX: frame.scaleX, scaleY: frame.scaleY, pixelRows }
      : axisScaleOf(fit.scale, pixelRows)
    const batch = geometry(
      highlight,
      axis,
      frame && padded(viewportOf(fit, axis, w, h), VIEW_PAD_PANES),
    )
    const t = {
      scaleX: axis.scaleX,
      scaleY: axis.scaleY,
      translateX: fit.translateX,
      translateY: fit.translateY,
    }
    return {
      highlight,
      batch,
      t,
      exonsDrawn: exonsOf(highlight, t, batch),
      labels: layoutLabels({
        paneWidth: w,
        canvasHeight: h,
        axisScale: axis,
        translateX: fit.translateX,
        translateY: fit.translateY,
        contigThickness,
        legendSize: { width: 0, height: 0 },
        drawnRowLabels: rowLabels,
        bubbleHalos: halos,
        genePins: pins,
        liftedWalks: highlight?.walks.map(walk => walk.name),
        liftedLabels: liftedLabelsOf(highlight?.walks),
        nodePositions: layout.nodePositions,
        labelsNodeSizes: !layout.tubeMap && (!highlight || !!graph.threadFold),
        nodeLengths,
        labels: spec.labels,
        nodeHaplotypes: nodeHaplotypes.nodes,
        linkHaplotypes: nodeHaplotypes.links,
        named:
          rows || layout.tubeMap
            ? []
            : nodeNames(
                graph,
                layout.nodePositions,
                spec.labels,
                nodesNotDrawn(batch),
              ),
        nodeById,
        graph,
        drawnInk: batch,
        alleleDeletions: layout.alleleDeletions ?? [],
        positionsVersion: 0,
        folded: batch.collapsed?.nodes,
        ...(batch.collapsed
          ? { foldedUnderBp: foldedUnderBp(batch.collapsed) }
          : {}),
        skipAlleles: batch.collapsed?.skipAlleles,
        nodeColor: spec.nodes?.encoding?.color,
        axis: rows || layout.tubeMap ? undefined : spec.axis,
        tickRegion: region,
        passLabels: facets
          ? []
          : passLabelCandidates(batch, highlight, t, {
              width: w,
              height: h,
            }),
      }),
    }
  }

  function drawing(
    v: ReturnType<typeof view> | undefined,
    w: number,
    h: number,
  ) {
    if (!v) {
      return ''
    }
    const { canvas, markup } = svgCanvas(w, h)
    if (layout.tubeMap && tubePicture) {
      drawTubeMap(canvas.getContext('2d')!, tubePicture, {
        ...tubeMapFrame(layout.tubeMap, {
          ...v.t,
          usableHeight: h - FIT_PADDING * 2,
        }),
        width: w,
      })
    } else {
      const renderer = new Canvas2DRenderer(canvas)
      renderer.uploadGeometry(v.batch)
      renderer.updateTransform({ ...v.t, dpr: 1 })
      renderer.render([1, 1, 1, 1])
    }
    return (
      markup() +
      overlays(v.highlight, v.t, v.labels, w, h, v.batch, v.exonsDrawn)
    )
  }

  // The graph's key and the walk rows' entries for the drawing `views` hold,
  // laid in lines
  const keyed = (
    views: ReturnType<typeof view>[],
    labels?: Pick<LabelLayout, 'unlabelled' | 'genesNamed'>,
    shown?: Bounds,
  ) => (keyShown ? keyLines(keyFor(views, labels, shown), width) : NO_KEY)

  const keyFor = (
    views: ReturnType<typeof view>[],
    labels?: Pick<LabelLayout, 'unlabelled' | 'genesNamed'>,
    shown?: Bounds,
  ) => {
    const keys = graphKeySvg(
      graphKey(graph, layout, {
        region,
        referenceName,
        spec,
        lift,
        panels: facets?.panels,
        walkLabel: labelOf,
        haplotypesDrawn: writesHaplotypes(views.flatMap(v => v.labels.sizes))
          ? nodeHaplotypes.of
          : 0,
        compact: !!spec.legend?.compact,
        counts: spec.legend?.counts !== false,
        drawsNodes: !rows && !layout.tubeMap,
        marks: drawnMarks(
          views.map(v => v.batch),
          shown,
        ),
        genePins: pins,
        exons: views.flatMap(v => v.exonsDrawn.stretches),
        geneColors: colors,
        halos,
        unlabelled: labels?.unlabelled,
        genesNamed: labels?.genesNamed,
        abridged: o.abridged,
        medium: 'print',
      }),
      'key',
    )
    stripedPaths.forEach(({ label, ink }, i) => {
      keys.push(
        entrySvg(
          { key: `path-${i}`, text: label, swatch: { kind: 'swatch', ink } },
          `path-key-${i}`,
        ),
      )
    })
    if (rows) {
      walkRowsKey(rows, {
        referenceName: rowsReference,
        ramp: rampInterval,
        genes: rowGenes?.size ? o.rowGeneGaps : undefined,
        annotation: o.rowAnnotation,
        comparing: rowLinks && {},
        ribbons: ribbonsKeyed(rowLinks, spec.rows),
        aligned: rowShifts?.some(shift => shift !== 0),
        abridged: o.abridged,
        medium: 'print',
      }).forEach((entry, i) => {
        keys.push((x, y) => {
          const key = walkRowsKeyTree([entry], x, y, `rows-key-${i}`)
          return {
            width: key.width - KEY_GAP_PX,
            height: KEY_LINE_PX,
            markup: serializeEl(key.tree),
          }
        })
      })
    }
    return keys
  }

  const parts: string[] = []
  let height: number
  if (facets) {
    const { panels, place } = facets
    const gridAt = (header: number) =>
      paneHolding(panels, past =>
        facetGrid({
          count: place.count,
          bounds,
          pixelRows,
          width,
          room: room - header,
          columns: place.columns ?? facet.columns,
          past: past.top + past.bottom,
        }),
      )
    const { drawn: laidOut, header } = settled(
      gridAt,
      (a, b) =>
        a.pane.columns === b.pane.columns &&
        a.pane.width === b.pane.width &&
        a.pane.height === b.pane.height &&
        samePast(a.past, b.past),
      ({ pane: grid, past }) => {
        const views = panels.map(panel =>
          view(panel, grid.width, grid.height, past),
        )
        const key = keyed(views)
        return {
          drawn: { views, key, grid },
          header:
            key.markup.length > 0 && !keyOver ? key.height + FACET_GAP_PX : 0,
        }
      },
    )
    const { grid, key } = laidOut
    if (!keyOver) {
      pushAll(parts, key.markup)
    }
    panels.forEach((panel, i) => {
      const cell = place.cells[i]!
      const x = (cell % grid.columns) * (grid.width + FACET_GAP_PX)
      const y =
        header +
        Math.floor(cell / grid.columns) *
          (grid.height + FACET_TITLE_PX + FACET_GAP_PX)
      const walk = panel.walks[0]!
      parts.push(
        entrySvg(
          walkKeyEntry(walk, labelOf(walk.name), walkReference, 'print'),
          `key${i}`,
        )(x + 6, y + 2).markup,
        `<svg x="${x}" y="${y + FACET_TITLE_PX}" width="${grid.width}" height="${grid.height}">${drawing(laidOut.views[i], grid.width, grid.height)}</svg>`,
      )
    })
    if (keyOver) {
      parts.push(
        keyCorner
          ? cornered(key, undefined, width, 0, FACET_TITLE_PX)
          : overlaid(key, FACET_TITLE_PX),
      )
    }
    height = header + grid.total
  } else {
    const frame = o.view
    const paneAt = (header: number) =>
      frame
        ? { pane: { width, height: room }, past: NO_PAST }
        : paneHolding([lift], past => ({
            width,
            height: fittedHeight(width, room - header, past.top + past.bottom),
          }))
    const { drawn: laidOut, header } = settled(
      paneAt,
      (a, b) => a.pane.height === b.pane.height && samePast(a.past, b.past),
      ({ pane: { height: h }, past }) => {
        const v = view(lift, width, h, past, frame)
        const key = keyed(
          [v],
          v.labels,
          frame ? viewportOf(v.t, v.t, width, h) : undefined,
        )
        return {
          drawn: { v, key, h },
          header:
            key.markup.length > 0 && !keyOver
              ? Math.max(FACET_TITLE_PX, key.height)
              : 0,
        }
      },
    )
    const { v, key, h } = laidOut
    if (!keyOver) {
      pushAll(parts, key.markup)
    }
    parts.push(
      `<svg y="${header}" width="${width}" height="${h}">${drawing(v, width, h)}</svg>`,
    )
    if (keyOver) {
      const ink = keyCorner
        ? inkUnderBox(v.batch, { ...v.t, width, height: h })
        : undefined
      parts.push(
        ink
          ? cornered(key, box => ink(box, () => false), width, h, 0)
          : overlaid(key, 0),
      )
    }
    height = header + h
  }
  const bars = facets
    ? []
    : passBars(lift, strip && drawsNodes ? strip.rows : undefined)
  const shown = shownWalkLabels(lift?.walks ?? [], labelOf)
  for (const bar of bars) {
    parts.push(
      `<svg y="${height}" width="${width}" height="${PASS_BAR_HEIGHT}">${serializeEl(
        passBarTree(bar, shown.get(bar.walk) ?? labelOf(bar.walk), width),
      )}</svg>`,
    )
    height += PASS_BAR_HEIGHT
  }
  if (strip && drawsNodes) {
    const frame = walkStripFrame(strip.rows, { width })
    const inks = liftedRowInks(
      facets
        ? facets.panels.map(panel => panel.walks[0]!)
        : (lift?.walks ?? []),
    )
    const stripRows = { ...spec.rows, align: undefined }
    const stripLinks = partLinks(strip.rows, stripRows)
    const key = walkRowsKeyTree(
      walkRowsKey(strip.rows, {
        referenceName: rowsReference,
        inks,
        ramp: rampInterval,
        genes: stripGeneGaps(frame, stripGenes, strip.rowGeneGaps),
        annotation: o.rowAnnotation,
        markUnloaded: true,
        pitch: frame,
        comparing: stripLinks && {},
        ribbons: ribbonsKeyed(stripLinks, stripRows),
        abridged: o.abridged,
        medium: 'print',
      }),
      6,
      height + frame.height,
      'strip-key',
    )
    const stripParts = walkRowPartTrees(
      strip.rows,
      frame,
      stripRows,
      stripLinks,
    )
    parts.push(
      `<line x1="0" x2="${width}" y1="${height + 0.5}" y2="${height + 0.5}" stroke="#ddd"/>`,
      `<svg y="${height}" width="${width}" height="${frame.height}">${
        stripParts.ribbons ? serializeEl(stripParts.ribbons) : ''
      }${serializeEl(
        walkRowsTree(strip.rows, frame, {
          inks,
          ramp: rampInterval,
          rowGenes: stripGenes,
          idPrefix: 'strip',
          markUnloaded: true,
        }),
      )}${stripParts.blocks ? serializeEl(stripParts.blocks) : ''}${serializeEl(
        walkStripLabelsTree(strip.rows, frame, new Set(walkNames)),
      )}</svg>`,
      keyShown ? serializeEl(key.tree) : '',
    )
    height += frame.height + (keyShown ? STRIP_KEY_PX : 0)
  }
  const metadata = JSON.stringify({
    generator: `@jbrowse/bandage-core@${version}`,
    ...(o.spec === undefined ? {} : { spec: o.spec }),
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><metadata>${escapeAttr(metadata)}</metadata><rect width="${width}" height="${height}" fill="#fff"/>${parts.join('')}</svg>\n`
}
