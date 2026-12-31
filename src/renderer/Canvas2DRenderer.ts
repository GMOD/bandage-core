import { SKIP_DOT_GAP_PX } from '../grammar/channels'
import { curvePointAt, polylinePx } from '../util/geometry'
import { getDpr, syncCanvasSize } from './canvas'
import {
  FADED_ALPHA,
  abgrAlpha,
  abgrToCssRgba,
  brightenAbgr,
  inkOver,
  normalizedRgbToCssRgba,
  packAbgr,
} from './colorBits'
import { ARROW_NOTCH, LANE_HEAD_HALO_PX } from './laneHeads'
import { tipArms, tipStroke } from './looseEnds'
import { JOINT_GAP_PX } from './nodeJoints'
import { LINE_CASING_PX } from './walkLanes'

import type { NodeJoint } from './nodeJoints'
import type {
  Arrowhead,
  EdgeCurveBatch,
  LooseEnd,
  NodeStroke,
  RenderBatch,
  Renderer,
  Run,
  TransformUniform,
} from './types'

function sameFactors(
  a: ReadonlyMap<string, number>,
  b: ReadonlyMap<string, number>,
) {
  let same = a.size === b.size
  if (same && a !== b) {
    for (const [id, factor] of a) {
      same &&= b.get(id) === factor
    }
  }
  return same
}

/**
 * Draws `buildGeometry`'s shapes to a canvas, with `uploadGeometry`,
 * `updateTransform` and `render`
 *
 * Everything is drawn as a handful of paths, one per distinct (colour, weight),
 * rather than one path per thing. A drawing is mostly runs of one colour, and
 * Canvas2D's cost is per path verb and per fill or stroke, not per pixel: a
 * 15k-node graph mostly off the pane took 414 ms a frame as one fill per mesh
 * triangle and far less as batched strokes. With the whole graph in view it
 * still misses vsync, so jbrowse-plugin-graphgenomeviewer's ADR-047 moves
 * drawing on screen to a WebGL2 backend and keeps this renderer for SVG and as
 * the fallback (that repo's agent-docs/reference/GPU_RENDERING.md). Highlighted
 * things are drawn last, in their own paths, so they sit on top of what they
 * brighten. A link that skips reference sequence is drawn over the nodes it
 * skips, since its stroke is the only mark a deletion has, and so is a link
 * turning strand against the reference, whose ends lie under the nodes it joins
 * wherever the layout puts them together, and a link the nodes would hide, its
 * ends laid apart along them (linksAlongNodes); every other plain link lies
 * under them. What is off the lifted walks is painted that same way into one
 * layer of its own, under everything else, and laid down once at FADED_ALPHA.
 * On a raster canvas a weight is drawn to the nearest WEIGHT_STEP_PX, so nodes
 * widened by depth share a few dozen paths rather than one each: Chrome's GPU
 * canvas drew 50,000 nodes of distinct depths in 1,060 ms a frame as 46,000
 * strokes and in 590 ms as 68. A raster path is also stroked in pieces of
 * SUBPATHS_PER_STROKE, since Chrome stroked a 50,000-node graph's two paths in
 * 274 ms a frame and their 105 pieces in 201, and a subpath too short to see is
 * drawn once per DOT_CELL_PX however many land there. A vector context keeps
 * every weight as given and every subpath in one path.
 *
 * @category Drawing to a canvas
 */
export class Canvas2DRenderer implements Renderer {
  readonly canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  private transform: TransformUniform | null = null
  private batch: RenderBatch | null = null
  private nodeHighlights: ReadonlyMap<string, number> = new Map()
  private highlightedEdge: number | null = null
  private highlightFactor = 1
  private fit = 1
  private painted: PaintedGroups | null = null
  // the colour a cased line's casing takes and a translucent ink is laid over:
  // the clear colour where it is opaque, else white (RenderBatch.casedLines)
  private paper = WHITE
  private readonly raster: boolean
  private readonly weightOf: (thickness: number) => number

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Canvas 2D context not available')
    }
    this.canvas = canvas
    this.ctx = ctx
    this.raster = !isVector(ctx)
    this.weightOf = this.raster ? steppedWeight : exactWeight
  }

  setErrorHandler(_handler: (error: Error) => void) {}

  releaseOffscreenTargets() {
    releaseScratch()
  }

  // A host builds its transform at `getDpr()`. Where syncCanvasSize had to
  // shrink the ratio to stay under MAX_CANVAS_DIM_PX, `fit` shrinks the
  // transform to match, so the picture still fills the css box.
  resize(width: number, height: number) {
    this.fit = syncCanvasSize(this.canvas, width, height) / getDpr()
  }

  uploadGeometry(batch: RenderBatch) {
    this.batch = batch
    // A rebuild renumbers the strokes, so the old edge no longer addresses the
    // same run; the model re-applies the current hover against the new batch.
    this.highlightedEdge = null
    this.painted = null
  }

  // A host sets its highlights before every paint, mostly to what they
  // already are, which keeps the paint groups
  setNodeHighlights(factors: ReadonlyMap<string, number>) {
    if (!sameFactors(factors, this.nodeHighlights)) {
      this.painted = null
    }
    this.nodeHighlights = factors
  }

  setEdgeHighlight(edgeIndex: number | null, factor: number) {
    if (edgeIndex !== this.highlightedEdge || factor !== this.highlightFactor) {
      this.painted = null
    }
    this.highlightedEdge = edgeIndex
    this.highlightFactor = factor
  }

  updateTransform(transform: TransformUniform) {
    this.transform = transform
  }

  // An ink as it shows once over the paper, opaque. Laid down translucent, it
  // darkened wherever two strokes of it overlap: at each joint of a chain, whose
  // caps overlap, and all along a stretch SUBPATHS_PER_STROKE splits between two
  // strokes, where nodes at an opacity of 0.4 drew at 0.64
  private inkCss(color: number) {
    return abgrToCssRgba(inkOver(this.paper, color))
  }

  private fitted() {
    const t = this.transform
    const k = this.fit
    return !t || k === 1
      ? t
      : {
          ...t,
          scaleX: t.scaleX * k,
          scaleY: t.scaleY * k,
          translateX: t.translateX * k,
          translateY: t.translateY * k,
          dpr: t.dpr * k,
        }
  }

  render(clearColor: [number, number, number, number]) {
    const t = this.fitted()
    if (!t) {
      return
    }
    const ctx = this.ctx
    const { width, height } = ctx.canvas

    // a clear colour short of opaque leaves what is under the canvas showing
    if (clearColor[3] < 1) {
      ctx.clearRect(0, 0, width, height)
    }
    if (clearColor[3] > 0) {
      ctx.fillStyle = normalizedRgbToCssRgba(
        [clearColor[0], clearColor[1], clearColor[2]],
        clearColor[3],
      )
      ctx.fillRect(0, 0, width, height)
    }

    const batch = this.batch
    if (!batch) {
      return
    }
    const paper =
      clearColor[3] < 1
        ? WHITE
        : packAbgr(
            Math.round(clearColor[0] * 255),
            Math.round(clearColor[1] * 255),
            Math.round(clearColor[2] * 255),
            255,
          )
    if (paper !== this.paper) {
      this.paper = paper
      this.painted = null
    }
    const groups = this.paintedGroups(batch)
    this.inFadedLayer(fadedOf(groups), layer => {
      this.paintGroups(layer, [], t)
    })
    this.paintGroups(plainOf(groups), groups.halos, t)
  }

  private paintGroups(
    {
      links,
      nodes,
      lines,
      skips,
      liftedNodes,
      looseEnds,
      arrows,
      joints,
    }: PaintedLayer,
    halos: Arrowhead[],
    t: TransformUniform,
  ) {
    const ctx = this.ctx
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const group of links) {
      this.strokeCurves(group, t)
    }
    for (const group of nodes) {
      this.strokeNodes(group, t)
    }
    if (joints?.length) {
      this.cutJoints(joints, t)
    }
    for (const { links: overLinks, nodes: overNodes } of lines
      ? [lines.casings, lines]
      : []) {
      for (const group of overLinks) {
        this.strokeCurves(group, t)
      }
      for (const group of overNodes) {
        this.strokeNodes(group, t)
      }
    }
    for (const group of skips) {
      this.strokeCurves(group, t)
    }
    for (const group of liftedNodes) {
      this.strokeNodes(group, t)
    }
    this.strokeTips(looseEnds, t)
    this.haloArrows(halos, t)
    for (const { color, items } of arrows) {
      this.fillArrows(items, color, t)
    }
  }

  // Paints `layer` opaque and lays it down at FADED_ALPHA in one step: through
  // the context's own opacity group where it has one (svgCanvas), otherwise
  // through a scratch canvas the size of this one
  private inFadedLayer<T extends PaintedLayer>(
    layer: T,
    paint: (layer: T) => void,
  ) {
    const ctx = this.ctx
    const alpha = this.batch?.fadedAlpha ?? FADED_ALPHA
    if (isEmptyLayer(layer)) {
      return
    }
    if (hasOpacityGroups(ctx)) {
      ctx.beginOpacityGroup(alpha)
      paint(layer)
      ctx.endOpacityGroup()
    } else {
      const scratch = scratchContext(ctx.canvas.width, ctx.canvas.height)
      this.ctx = scratch
      try {
        paint(layer)
      } finally {
        this.ctx = ctx
      }
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.drawImage(scratch.canvas, 0, 0)
      ctx.restore()
    }
  }

  // Grouping depends on the batch and the highlights, not on the transform, so
  // a pan or zoom redraws from the groups it already has
  private paintedGroups(batch: RenderBatch) {
    if (this.painted) {
      return this.painted
    }
    const factor = this.highlightFactor
    const edgeRun = this.edgeRun(batch.edgeCurveRuns)
    const arrowRun = this.edgeRun(batch.arrowRuns)
    const lifted = this.liftedStrokes(batch)
    const weightOf = this.weightOf
    const edgePaint = (e: EdgeCurveBatch, i: number) => ({
      color: inRun(edgeRun, i) ? brightenAbgr(e.color, factor) : e.color,
      weight: weightOf(e.thickness),
      last: inRun(edgeRun, i),
      skip: overNodes(e),
      faded: e.faded === true,
    })
    const skipOrder = overNodesLongestFirst(batch.edgeCurves)
    // under threads.mark 'line', each walk's line, the links' and the
    // nodes', over a casing in the paper's colour, and every casing over
    // every node, so where a line runs on from a link into a node no casing
    // breaks it
    const cased = (s: NodeStroke | EdgeCurveBatch) =>
      batch.casedLines === true &&
      s.walk !== undefined &&
      s.mark === 'lane' &&
      s.faded !== true
    const paper = this.paper
    const casingOf = <T extends NodeStroke | EdgeCurveBatch>(items: T[]) =>
      groupByPaint(items, s => ({
        color: paper,
        weight: weightOf(s.thickness + LINE_CASING_PX),
        last: false,
      }))
    const nodePaint = (s: NodeStroke, i: number) => {
      const f = lifted.get(i)
      return {
        color: f === undefined ? s.color : brightenAbgr(s.color, f),
        weight: weightOf(s.thickness),
        last: f !== undefined,
        placeholder: s.placeholder === true,
        faded: s.faded === true,
      }
    }
    const nodeLines = indexed(batch.nodeStrokes).filter(
      ([s, i]) => cased(s) && !lifted.has(i),
    )
    const nodes = widestFirst(
      unindexed(
        groupByPaint(
          indexed(batch.nodeStrokes).filter(
            ([s, i]) => !cased(s) || lifted.has(i),
          ),
          ([s, i]) => nodePaint(s, i),
        ),
      ),
    )
    // a line along a link is a line, whether or not it lies over the nodes
    const linksOf = (keep: (e: EdgeCurveBatch) => boolean, over: boolean) =>
      unindexed(
        groupByPaint(
          indexed(batch.edgeCurves).filter(([e]) => keep(e)),
          ([e, i]) => edgePaint(e, i),
        ).filter(g => over || !g.skip),
      )
    const skipped = skipOrder.filter(i => !cased(batch.edgeCurves[i]!))
    return (this.painted = {
      links: linksOf(e => !cased(e), false),
      ...(batch.casedLines
        ? {
            lines: {
              casings: {
                links: casingOf(batch.edgeCurves.filter(cased)),
                nodes: casingOf(nodeLines.map(([s]) => s)),
              },
              links: linksOf(cased, true),
              nodes: unindexed(
                groupByPaint(nodeLines, ([s, i]) => nodePaint(s, i)),
              ),
            },
          }
        : {}),
      nodes: nodes.filter(g => !g.last),
      skips: paintRuns(
        skipped.map(i => batch.edgeCurves[i]!),
        (e, k) => edgePaint(e, skipped[k]!),
      ),
      liftedNodes: nodes.filter(g => g.last),
      looseEnds: batch.looseEnds ?? [],
      ...(batch.joints?.length ? { joints: batch.joints } : {}),
      halos: batch.arrows.filter(a => a.halo),
      arrows: groupByPaint(batch.arrows, (a, i) => ({
        color: inRun(arrowRun, i) ? brightenAbgr(a.color, factor) : a.color,
        weight: 0,
        last: inRun(arrowRun, i),
        faded: a.faded === true,
      })),
    })
  }

  // Only what the highlights lift, over a transparent clear, for a hover layer
  // stacked on a canvas that drew the batch without them: a pointer move then
  // repaints one node or edge rather than the whole drawing
  // `casing` outlines each lifted node under it, a hairline of `ink` a gap of
  // `paper` off it, so the outline reads as one however thin the node
  renderHighlights(casing?: { ink: number; paper: number }) {
    const ctx = this.ctx
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
    const batch = this.batch
    const t = this.fitted()
    if (!t || !batch) {
      return
    }
    const factor = this.highlightFactor
    const weightOf = this.weightOf
    const curves = runItems(batch.edgeCurves, this.edgeRun(batch.edgeCurveRuns))
    const lifted = [...this.liftedStrokes(batch)]
    if (casing !== undefined) {
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (const { color, past } of [
        { color: casing.ink, past: CASING_GAP_PX + CASING_LINE_PX },
        { color: casing.paper, past: CASING_GAP_PX },
      ]) {
        for (const group of groupByPaint(lifted, ([i]) => ({
          color,
          weight: weightOf(batch.nodeStrokes[i]!.thickness) + past,
          last: false,
        }))) {
          this.strokeNodes(
            {
              ...group,
              items: group.items.map(([i]) => batch.nodeStrokes[i]!),
            },
            t,
          )
        }
      }
    }
    const arrows = runItems(batch.arrows, this.edgeRun(batch.arrowRuns))
    const groups: PaintedLayer = {
      links: groupByPaint(curves, e => ({
        color: brightenAbgr(e.color, factor),
        weight: weightOf(e.thickness),
        last: false,
        faded: e.faded === true,
      })),
      nodes: [],
      skips: [],
      looseEnds: [],
      liftedNodes: widestFirst(
        groupByPaint(lifted, ([i, f]) => {
          const s = batch.nodeStrokes[i]!
          return {
            color: brightenAbgr(s.color, f),
            weight: weightOf(s.thickness),
            last: false,
            placeholder: s.placeholder === true,
            faded: s.faded === true,
          }
        }),
      ).map(g => ({
        ...g,
        items: g.items.map(([i]) => batch.nodeStrokes[i]!),
      })),
      arrows: groupByPaint(arrows, a => ({
        color: brightenAbgr(a.color, factor),
        weight: 0,
        last: false,
        faded: a.faded === true,
      })),
    }
    this.inFadedLayer(fadedOf(groups), layer => {
      this.paintGroups(layer, [], t)
    })
    this.paintGroups(plainOf(groups), [], t)
  }

  private edgeRun(runs: Map<number, Run>) {
    return this.highlightedEdge === null
      ? undefined
      : runs.get(this.highlightedEdge)
  }

  // stroke index -> brighten factor, for the nodes the model lifted
  private liftedStrokes(batch: RenderBatch) {
    const lifted = new Map<number, number>()
    for (const [nodeId, factor] of this.nodeHighlights) {
      const run = batch.nodeStrokeRuns.get(nodeId)
      if (run) {
        for (let i = run.start; i < run.start + run.count; i++) {
          lifted.set(i, factor)
        }
      }
    }
    return lifted
  }

  private strokeCurves(
    { items: all, color, weight }: Group<EdgeCurveBatch>,
    t: TransformUniform,
  ) {
    const items = all.filter(e => !e.dotted)
    if (abgrAlpha(color) === 0) {
      return
    }
    const ctx = this.ctx
    ctx.strokeStyle = this.inkCss(color)
    const dotted = all.filter(e => e.dotted)
    if (dotted.length > 0) {
      this.strokeDots(
        dotted.map(({ curves }) =>
          curves.flatMap(c =>
            Array.from({ length: DOT_CURVE_SAMPLES + 1 }, (_, i) =>
              curvePointAt(c, i / DOT_CURVE_SAMPLES),
            ),
          ),
        ),
        weight,
        t,
      )
    }
    if (items.length === 0) {
      return
    }
    // weight is the half-width in css px, so the stroke is twice it at the
    // device ratio the transform already carries
    ctx.lineWidth = weight * 2 * t.dpr
    const path = this.subpaths(t)
    for (const e of items) {
      const box = path.box()
      for (const c of e.curves) {
        box.add(c.x0, c.y0)
        box.add(c.cx0, c.cy0)
        box.add(c.cx1, c.cy1)
        box.add(c.x1, c.y1)
      }
      if (path.draws(box)) {
        const first = e.curves[0]!
        ctx.moveTo(
          first.x0 * t.scaleX + t.translateX,
          first.y0 * t.scaleY + t.translateY,
        )
        for (const c of e.curves) {
          ctx.bezierCurveTo(
            c.cx0 * t.scaleX + t.translateX,
            c.cy0 * t.scaleY + t.translateY,
            c.cx1 * t.scaleX + t.translateX,
            c.cy1 * t.scaleY + t.translateY,
            c.x1 * t.scaleX + t.translateX,
            c.y1 * t.scaleY + t.translateY,
          )
        }
      }
    }
    path.end()
  }

  // Lines as round dots, one on each end of a line and the rest evenly
  // between, in the group's ink. Each is a point with a round cap rather than a
  // dash of the context's, which svgCanvas has none of and which ends a line
  // part of the way to its foot
  private strokeDots(
    lines: readonly (readonly { x: number; y: number }[])[],
    weight: number,
    t: TransformUniform,
  ) {
    const ctx = this.ctx
    const dotPx = 2 * weight
    const reach = (dotPx / 2) * t.dpr
    ctx.lineWidth = dotPx * t.dpr
    let count = 0
    ctx.beginPath()
    for (const points of lines) {
      const line = points.map(p => this.placed(p, t))
      const long = polylinePx(line, 1, 1)
      const gaps = Math.max(
        1,
        Math.round(long / ((dotPx + SKIP_DOT_GAP_PX) * t.dpr)),
      )
      const step = long / gaps
      let dot = 0
      let along = 0
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1]!
        const b = line[i]!
        const piece = Math.hypot(b.x - a.x, b.y - a.y)
        const end = i === line.length - 1 ? long : along + piece
        // a skip far longer than the pane lays no dots outside it
        if (
          Math.max(a.x, b.x) < -reach ||
          Math.min(a.x, b.x) > ctx.canvas.width + reach
        ) {
          dot = Math.max(dot, Math.ceil(end / step))
        }
        for (; dot <= gaps && dot * step <= end; dot++) {
          const share = piece > 0 ? (dot * step - along) / piece : 0
          const x = a.x + (b.x - a.x) * share
          const y = a.y + (b.y - a.y) * share
          if (this.raster && count === SUBPATHS_PER_STROKE) {
            ctx.stroke()
            ctx.beginPath()
            count = 0
          }
          count++
          ctx.moveTo(x, y)
          ctx.lineTo(x + POINT_PX, y)
        }
        along = end
      }
    }
    ctx.stroke()
  }

  // A cut in the paper's colour across the nodes' ink where one reference
  // node meets the next, butt-ended so it stops at the ink's edge
  private cutJoints(joints: readonly NodeJoint[], t: TransformUniform) {
    const ctx = this.ctx
    ctx.strokeStyle = abgrToCssRgba(this.paper)
    ctx.lineWidth = JOINT_GAP_PX * t.dpr
    ctx.lineCap = 'butt'
    ctx.beginPath()
    for (const j of joints) {
      const x = j.x * t.scaleX + t.translateX
      const y = j.y * t.scaleY + t.translateY
      const h = j.halfWidth * t.dpr
      ctx.moveTo(x - j.nx * h, y - j.ny * h)
      ctx.lineTo(x + j.nx * h, y + j.ny * h)
    }
    ctx.stroke()
    ctx.lineCap = 'round'
  }

  private strokeNodes(group: Group<NodeStroke>, t: TransformUniform) {
    const { items, color, weight } = group
    if (abgrAlpha(color) === 0) {
      return
    }
    const ctx = this.ctx
    ctx.strokeStyle = this.inkCss(color)
    const dotted = items.filter(s => s.dotted)
    if (dotted.length > 0) {
      this.strokeDots(
        dotted.map(s => s.points),
        weight,
        t,
      )
      if (dotted.length < items.length) {
        this.strokeNodes({ ...group, items: items.filter(s => !s.dotted) }, t)
      }
      return
    }
    ctx.lineWidth = weight * 2 * t.dpr
    // a ramp's flat pieces of a node square-ended, so each meets the next in a
    // straight edge: round, each piece's cap lay over its neighbour's end in
    // its own colour, a bead at every step of the ramp. Square still covers
    // the wedge a butt end would leave where the node bends between pieces
    const pieces = items.filter(s => s.piece !== undefined)
    if (pieces.length > 0 && pieces.length < items.length) {
      this.strokeNodes({ ...group, items: pieces }, t)
      this.strokeNodes(
        { ...group, items: items.filter(s => s.piece === undefined) },
        t,
      )
      return
    }
    const cap = ctx.lineCap
    if (pieces.length > 0) {
      ctx.lineCap = 'square'
    }
    const path = this.subpaths(t)
    for (const s of items) {
      const box = path.box()
      for (const p of s.points) {
        box.add(p.x, p.y)
      }
      if (path.draws(box)) {
        const p0 = s.points[0]!
        ctx.moveTo(
          p0.x * t.scaleX + t.translateX,
          p0.y * t.scaleY + t.translateY,
        )
        for (let i = 1, l = s.points.length; i < l; i++) {
          const p = s.points[i]!
          ctx.lineTo(
            p.x * t.scaleX + t.translateX,
            p.y * t.scaleY + t.translateY,
          )
        }
        if (this.raster && box.isPoint()) {
          ctx.lineTo(
            p0.x * t.scaleX + t.translateX + POINT_PX,
            p0.y * t.scaleY + t.translateY,
          )
        }
      }
    }
    path.end()
    ctx.lineCap = cap
  }

  // One paint group's path as it is laid down: a raster one stroked every
  // SUBPATHS_PER_STROKE subpaths, and a dot drawn once per cell it lands in
  private subpaths(t: TransformUniform) {
    const ctx = this.ctx
    const raster = this.raster
    const dotCells = new Set<number>()
    const screenBox = new ScreenBox(t)
    let count = 0
    ctx.beginPath()
    return {
      box() {
        screenBox.empty()
        return screenBox
      },
      draws(box: ScreenBox) {
        const cell = raster ? box.dotCell() : undefined
        const fresh = cell === undefined || !dotCells.has(cell)
        if (fresh) {
          if (cell !== undefined) {
            dotCells.add(cell)
          }
          if (raster && count === SUBPATHS_PER_STROKE) {
            ctx.stroke()
            ctx.beginPath()
            count = 0
          }
          count++
        }
        return fresh
      },
      end() {
        ctx.stroke()
      },
    }
  }

  private placed(p: { x: number; y: number }, t: TransformUniform) {
    return {
      x: p.x * t.scaleX + t.translateX,
      y: p.y * t.scaleY + t.translateY,
    }
  }

  private strokeTips(ends: readonly LooseEnd[], t: TransformUniform) {
    const ctx = this.ctx
    for (const end of ends) {
      const halfWidth = this.weightOf(end.halfWidth)
      const arms = tipArms(
        this.placed(end.inward, t),
        this.placed(end.tip, t),
        halfWidth,
        t.dpr,
      )
      if (arms && abgrAlpha(end.color) > 0) {
        const [left, apex, right] = arms
        ctx.strokeStyle = this.inkCss(end.color)
        ctx.lineWidth = tipStroke(halfWidth) * t.dpr
        ctx.beginPath()
        ctx.moveTo(left.x, left.y)
        ctx.lineTo(apex.x, apex.y)
        ctx.lineTo(right.x, right.y)
        ctx.stroke()
      }
    }
  }

  private traceArrows(items: Arrowhead[], t: TransformUniform) {
    const ctx = this.ctx
    ctx.beginPath()
    for (const a of items) {
      const outline =
        a.chevronPx === undefined
          ? arrowheadOutline(a, t)
          : chevronOutline(a, a.chevronPx, t)
      outline.forEach((p, i) => {
        if (i === 0) {
          ctx.moveTo(p.x, p.y)
        } else {
          ctx.lineTo(p.x, p.y)
        }
      })
      ctx.closePath()
    }
  }

  private haloArrows(items: Arrowhead[], t: TransformUniform) {
    if (items.length > 0) {
      this.ctx.strokeStyle = 'rgba(255,255,255,1)'
      this.ctx.lineWidth = 2 * LANE_HEAD_HALO_PX * t.dpr
      this.traceArrows(items, t)
      this.ctx.stroke()
    }
  }

  private fillArrows(items: Arrowhead[], color: number, t: TransformUniform) {
    if (abgrAlpha(color) === 0) {
      return
    }
    this.ctx.fillStyle = this.inkCss(color)
    this.traceArrows(items, t)
    this.ctx.fill()
  }

  dispose() {
    this.batch = null
    this.nodeHighlights = new Map()
    this.highlightedEdge = null
    this.painted = null
    releaseScratch()
  }
}

// Tip, left barb, notch and right barb in backing-store px.
export function arrowheadOutline(a: Arrowhead, t: TransformUniform) {
  const ux = Math.cos(a.angle)
  const uy = Math.sin(a.angle)
  const tipX = a.x * t.scaleX + t.translateX
  const tipY = a.y * t.scaleY + t.translateY
  const length = a.length * t.dpr
  const halfWidth = a.halfWidth * t.dpr
  const backX = tipX - ux * length
  const backY = tipY - uy * length
  const notchBack = length * (1 - ARROW_NOTCH)
  return [
    { x: tipX, y: tipY },
    { x: backX - uy * halfWidth, y: backY + ux * halfWidth },
    { x: tipX - ux * notchBack, y: tipY - uy * notchBack },
    { x: backX + uy * halfWidth, y: backY - ux * halfWidth },
  ] as const
}

// An open chevron's outline in backing-store px: its tip, along one arm and
// back inside it, and the other arm, each `armPx` thick
export function chevronOutline(
  a: Arrowhead,
  armPx: number,
  t: TransformUniform,
) {
  const ux = Math.cos(a.angle)
  const uy = Math.sin(a.angle)
  // how far behind the tip the inside of the angle lies
  const inside = (armPx * Math.hypot(a.length, a.halfWidth)) / a.halfWidth
  const at = (back: number, side: number) => ({
    x: a.x * t.scaleX + t.translateX - (ux * back + uy * side) * t.dpr,
    y: a.y * t.scaleY + t.translateY - (uy * back - ux * side) * t.dpr,
  })
  return [
    at(0, 0),
    at(a.length, a.halfWidth),
    at(a.length + inside, a.halfWidth),
    at(inside, 0),
    at(a.length + inside, -a.halfWidth),
    at(a.length, -a.halfWidth),
  ]
}

// A raster weight's step, as a half-width in css px: a stroke draws within
// 1/8 px of its width at a device ratio of 1 and 1/4 px at 2. A weight under
// the step is drawn as given, so a hairline never thickens to it.
export const WEIGHT_STEP_PX = 1 / 8

// How many subpaths a raster stroke() takes
export const SUBPATHS_PER_STROKE = 1024

// A subpath inside DOT_PX either way on screen draws as little more than its
// round cap. Where another such subpath of its paint group already lies within
// the same DOT_CELL_PX cell, the two draw within a fraction of a pixel of each
// other, so it is left out.
export const DOT_PX = 1 / 4
export const DOT_CELL_PX = 1 / 8

// A canvas strokes nothing of a line whose points are all one, round caps or
// not, where SVG draws its dot, so a node of no length is drawn this long
const POINT_PX = 1 / 64

// how many pieces a curve is measured in for its dots
const DOT_CURVE_SAMPLES = 64

class ScreenBox {
  minX = Infinity
  minY = Infinity
  maxX = -Infinity
  maxY = -Infinity
  constructor(private readonly t: TransformUniform) {}

  empty() {
    this.minX = Infinity
    this.minY = Infinity
    this.maxX = -Infinity
    this.maxY = -Infinity
  }

  add(x: number, y: number) {
    const sx = x * this.t.scaleX + this.t.translateX
    const sy = y * this.t.scaleY + this.t.translateY
    this.minX = Math.min(this.minX, sx)
    this.maxX = Math.max(this.maxX, sx)
    this.minY = Math.min(this.minY, sy)
    this.maxY = Math.max(this.maxY, sy)
  }

  // Whether what it holds is one point as a canvas keeps it, in 32-bit floats
  isPoint() {
    return (
      Math.fround(this.minX) === Math.fround(this.maxX) &&
      Math.fround(this.minY) === Math.fround(this.maxY)
    )
  }

  dotCell() {
    return this.maxX - this.minX < DOT_PX && this.maxY - this.minY < DOT_PX
      ? Math.round((this.minX + this.maxX) / 2 / DOT_CELL_PX) * 2 ** 26 +
          Math.round((this.minY + this.maxY) / 2 / DOT_CELL_PX)
      : undefined
  }
}

function steppedWeight(thickness: number) {
  return thickness < WEIGHT_STEP_PX
    ? thickness
    : Math.round(thickness / WEIGHT_STEP_PX) * WEIGHT_STEP_PX
}

function exactWeight(thickness: number) {
  return thickness
}

function isVector(ctx: object) {
  return 'vector' in ctx && ctx.vector === true
}

function runItems<T>(items: T[], run: Run | undefined) {
  return run ? items.slice(run.start, run.start + run.count) : []
}

function inRun(run: Run | undefined, i: number) {
  return run !== undefined && i >= run.start && i < run.start + run.count
}

const WHITE = packAbgr(255, 255, 255, 255)

// items with their indexes, and groups of such pairs back to their items
const indexed = <T>(items: readonly T[]) =>
  items.map((item, i) => [item, i] as const)
const unindexed = <T>(groups: Group<readonly [T, number]>[]) =>
  groups.map(g => ({ ...g, items: g.items.map(([item]) => item) }))

// a lifted node's casing on each side of it, in css px: the gap, then the line
const CASING_GAP_PX = 1
const CASING_LINE_PX = 1

interface Paint {
  color: number
  weight: number
  // drawn after everything else, so a highlight lands on top of its neighbours
  last: boolean
  // drawn under every other node, so what is loaded lies over what is not
  placeholder?: boolean
  // a link drawn over the nodes rather than under them
  skip?: boolean
  // painted in the faded layer
  faded?: boolean
}

interface PaintedLayer {
  links: Group<EdgeCurveBatch>[]
  nodes: Group<NodeStroke>[]
  // under threads.mark 'line' (RenderBatch.casedLines): over the nodes, the
  // walks' lines' casings, then the lines
  lines?: {
    casings: { links: Group<EdgeCurveBatch>[]; nodes: Group<NodeStroke>[] }
    links: Group<EdgeCurveBatch>[]
    nodes: Group<NodeStroke>[]
  }
  skips: Group<EdgeCurveBatch>[]
  liftedNodes: Group<NodeStroke>[]
  looseEnds: LooseEnd[]
  arrows: Group<Arrowhead>[]
  // RenderBatch.joints, cut over the nodes and under the lines
  joints?: readonly NodeJoint[]
}

interface PaintedGroups extends PaintedLayer {
  halos: Arrowhead[]
}

interface Group<T> {
  color: number
  weight: number
  last: boolean
  placeholder: boolean
  skip: boolean
  faded: boolean
  items: T[]
}

function layerOf(groups: PaintedLayer, faded: boolean): PaintedLayer {
  const keep = <T>(g: Group<T>[]) => g.filter(x => x.faded === faded)
  return {
    links: keep(groups.links),
    nodes: keep(groups.nodes),
    ...(groups.lines && !faded ? { lines: groups.lines } : {}),
    ...(groups.joints && !faded ? { joints: groups.joints } : {}),
    skips: keep(groups.skips),
    liftedNodes: keep(groups.liftedNodes),
    looseEnds: groups.looseEnds.filter(end => (end.faded === true) === faded),
    arrows: keep(groups.arrows),
  }
}

const fadedOf = (groups: PaintedLayer) => layerOf(groups, true)
const plainOf = (groups: PaintedLayer) => layerOf(groups, false)

function isEmptyLayer({
  links,
  nodes,
  skips,
  liftedNodes,
  looseEnds,
  arrows,
  lines,
}: PaintedLayer) {
  return (
    links.length +
      nodes.length +
      (lines ? lines.links.length + lines.nodes.length : 0) +
      skips.length +
      liftedNodes.length +
      looseEnds.length +
      arrows.length ===
    0
  )
}

// A context that composites what is drawn between the two calls as one layer
// at an opacity, as SVG's <g opacity> does
interface OpacityGroups {
  beginOpacityGroup(opacity: number): void
  endOpacityGroup(): void
}

function hasOpacityGroups(ctx: object): ctx is OpacityGroups {
  return 'beginOpacityGroup' in ctx && 'endOpacityGroup' in ctx
}

// One scratch canvas for every renderer: a frame paints synchronously, so
// renderers never use it at the same time
let scratch: CanvasRenderingContext2D | undefined

function scratchContext(width: number, height: number) {
  const ctx =
    scratch ?? document.createElement('canvas').getContext('2d') ?? undefined
  if (!ctx) {
    throw new Error('Canvas 2D context not available')
  }
  scratch = ctx
  if (ctx.canvas.width !== width || ctx.canvas.height !== height) {
    ctx.canvas.width = width
    ctx.canvas.height = height
  } else {
    ctx.clearRect(0, 0, width, height)
  }
  return ctx
}

function releaseScratch() {
  if (scratch) {
    scratch.canvas.width = 0
    scratch.canvas.height = 0
    scratch = undefined
  }
}

// Items bucketed by what they are painted with, in first-seen order, with the
// `last` ones after the rest.
function groupByPaint<T>(
  items: T[],
  paintOf: (item: T, index: number) => Paint,
): Group<T>[] {
  const groups = new Map<string, Group<T>>()
  const deferred = new Map<string, Group<T>>()
  for (let i = 0, l = items.length; i < l; i++) {
    const item = items[i]!
    const {
      color,
      weight,
      last,
      placeholder = false,
      skip = false,
      faded = false,
    } = paintOf(item, i)
    const into = last ? deferred : groups
    const key = `${color}:${weight}:${placeholder}:${skip}:${faded}`
    const group = into.get(key)
    if (group) {
      group.items.push(item)
    } else {
      into.set(key, {
        color,
        weight,
        last,
        placeholder,
        skip,
        faded,
        items: [item],
      })
    }
  }
  return [...groups.values(), ...deferred.values()]
}

// Items in their own order, a group per run of one paint, with the `last`
// ones after the rest
function paintRuns<T>(
  items: T[],
  paintOf: (item: T, index: number) => Paint,
): Group<T>[] {
  const runs: Group<T>[] = []
  const deferred: Group<T>[] = []
  for (let i = 0, l = items.length; i < l; i++) {
    const item = items[i]!
    const {
      color,
      weight,
      last,
      placeholder = false,
      skip = false,
      faded = false,
    } = paintOf(item, i)
    const into = last ? deferred : runs
    const run = into.at(-1)
    if (
      run?.color === color &&
      run.weight === weight &&
      run.placeholder === placeholder &&
      run.skip === skip &&
      run.faded === faded
    ) {
      run.items.push(item)
    } else {
      into.push({
        color,
        weight,
        last,
        placeholder,
        skip,
        faded,
        items: [item],
      })
    }
  }
  return [...runs, ...deferred]
}

const overNodes = (e: EdgeCurveBatch) =>
  ((e.skip === true || e.turn === true) && !e.under) || e.along === true

function overNodesLongestFirst(edgeCurves: EdgeCurveBatch[]) {
  return edgeCurves
    .flatMap((e, i) => (overNodes(e) ? [i] : []))
    .toSorted((a, b) => (edgeCurves[b]!.span ?? 0) - (edgeCurves[a]!.span ?? 0))
}

function widestFirst<T>(groups: Group<T>[]) {
  return groups.toSorted(
    (a, b) =>
      Number(a.last) - Number(b.last) ||
      Number(b.placeholder) - Number(a.placeholder) ||
      b.weight - a.weight,
  )
}
