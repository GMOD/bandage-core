// Before a release: long inversions in the hosted coarse tiers, drawn as the JBrowse graph track draws them, at each
// end, in the middle and whole, and again on the anchored layout, where x is bp. 39.0.0 to 40.1.0 drew no arrow for one
// with an end past the window, 68 of 70 ends on the human tier, and no test failed: it looks like a plain line.
//
// Which reference is inverted is read off the file's rows by the code here, not by the package: two links, one that
// joins the ends of two reference segments and one that joins two starts, over the same reference. An inversion whose
// two links are at the same places to within 1 kb must have an arrow, with a name, and its length unless it overlaps
// another. And every arrow in a view, whichever inversion it is of, must run between two places the file gives,
// point against the reference and stand under no length but its own. A view of reference no link turns has none.
//
// Under stress, where the file's place is on screen comes from where the package laid the segment that ends there, and
// one past the window is the end of the drawing. On the anchored layout it is the file's bp.
//
// Not covered: FMMM's loops, and graphs with walks.
//
// Usage: node scripts/inversions-gate.mjs [--dist <a built dist>] [--only <part of a tier's name>] [--list]
//          [--draw <folder>], which writes each view with a fault there as SVG
import { spawn } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

const HOST = 'https://jbrowse.org/demos/'
const TIERS = [
  'hprc/hprc-v2.1-mc-grch38',
  'fly_pangenome/fly-dm6-mc3',
  'arabidopsis_pangenome/arabidopsis-tair10-mc',
  'rice_pangenome/rice-agis1-mc',
  'dog_pangenome/dog-canfam4-mc',
  'mouse_pangenome/mouse-mm39-minigraph',
  'bovine_pangenome/bovine-arsucd12-minigraph',
  'tomato_pangenome/tomato-microtom-minigraph',
]
// every inversion of LONG_BP or more is drawn, and of those of LEAST_BP or more SOME_SHORT spread over the tier
const LONG_BP = 100_000
const LEAST_BP = 20_000
const SOME_SHORT = 16
const PLAIN_WINDOWS = 20
const SAME_PLACE_BP = 1000
const MOST_PIECES = 3
const WINDOW_BP = 60_000
const PANE = { width: 1400, height: 300 }
const OFF_PX = 3
// how far a run-out arrow goes on past the drawing, the room a fit leaves there
const PAST_PX = 40
// a shorter arrow is drawn this long about its middle
const SHORTEST_PX = 18
// how far over its arrow a name stands, and past an end of it
const NAME_RISE_PX = 18
const NAME_BESIDE_PX = 70
const LINE_PX = 14
const PARTS = 3

const { values } = parseArgs({
  options: {
    dist: { type: 'string', default: 'dist' },
    only: { type: 'string', default: '' },
    tier: { type: 'string' },
    part: { type: 'string', default: '0' },
    list: { type: 'boolean', default: false },
    draw: { type: 'string', default: '' },
  },
})

// Faults planted in what each passing view was seen to draw, which must turn it red: a gate no fault fails says
// nothing. One that does not apply to a view gives none
const PLANTS = {
  'its arrow gone': () => ({ arrows: [] }),
  // a twentieth of the pane, past the px two links of one inversion can lie apart
  'its start 70 px off': ({ arrows }) => ({
    arrows: arrows.map(a => ({ ...a, lo: a.lo + 70 })),
  }),
  'its end 70 px off': ({ arrows }) => ({
    arrows: arrows.map(a => ({ ...a, hi: a.hi - 70 })),
  }),
  'an arrow pointing the other way': ({ arrows }) => ({
    arrows: arrows.map((a, i) => (i === 0 ? { ...a, against: false } : a)),
  }),
  'a false arrow beside it': ({ arrows }) => ({
    arrows: [
      ...arrows,
      { ...arrows[0], lo: arrows[0].lo + 37, hi: arrows[0].hi + 53, y: -50 },
    ],
  }),
  'its name gone': ({ onBp }) => (onBp ? undefined : { labels: [] }),
  'its name far from it': ({ labels }) =>
    labels.length > 0
      ? { labels: labels.map(l => ({ ...l, y: l.y - 60 })) }
      : undefined,
  'its length gone': ({ arrows, labels, onBp }) =>
    !onBp && arrows.length === 1 && labels.some(l => /\d/.test(l.text))
      ? { labels: labels.map(l => ({ ...l, text: 'inversion' })) }
      : undefined,
  'another length': ({ labels }) =>
    labels.length > 0
      ? { labels: labels.map(l => ({ ...l, text: 'inversion, 13 kb' })) }
      : undefined,
}
const PLAIN_PLANT = 'an arrow where the file turns nothing'

if (values.tier) {
  console.log(JSON.stringify(await checkTier(values.tier, +values.part)))
} else {
  process.exitCode = (await runAll()) ? 0 : 1
}

async function runAll() {
  const tiers = TIERS.filter(tier => tier.includes(values.only))
  const jobs = tiers.flatMap(tier =>
    Array.from({ length: PARTS }, (_, part) => ({ tier, part })),
  )
  const atOnce = Math.min(
    6,
    Math.max(2, Math.floor(availableParallelism() / 2)),
  )
  const results = await inTurn(jobs, atOnce, childFor)
  let ok = tiers.length > 0
  for (const tier of tiers) {
    const parts = results.filter((_, i) => jobs[i].tier === tier)
    const sum = key => parts.reduce((n, r) => n + r[key], 0)
    const faults = parts.flatMap(r => r.faults)
    // a tier with nothing to look at has checked nothing
    const good = faults.length === 0 && sum('views') + sum('plain') > 0
    ok &&= good
    console.log(
      `${good ? 'ok' : 'FAIL'} ${path.basename(tier)}: ${sum('long')} inversions of 100 kb or more and ${sum('short')} of 20 kb or more, ${sum('views')} views, ${sum('plain')} with none, ${faults.length} faults`,
    )
    for (const fault of values.list ? faults : faults.slice(0, 5)) {
      console.log(`  ${fault}`)
    }
  }
  for (const name of [...Object.keys(PLANTS), PLAIN_PLANT]) {
    const sum = key => results.reduce((n, r) => n + r.plants[name][key], 0)
    const [tried, missed] = [sum('tried'), sum('missed')]
    // an end moved can land on another inversion's
    const caught = tried > 0 && missed <= tried / 100
    ok &&= caught
    console.log(
      `${caught ? 'ok' : 'FAIL'} planted, ${name}: caught in ${tried - missed} of ${tried} views`,
    )
  }
  return ok
}

function childFor({ tier, part }) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        fileURLToPath(import.meta.url),
        ...['--tier', tier, '--part', `${part}`],
        ...['--dist', values.dist, '--draw', values.draw],
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    )
    let out = ''
    child.stdout.on('data', data => {
      out += data
    })
    child.on('close', code => {
      if (code === 0) {
        resolve(JSON.parse(out))
      } else {
        reject(new Error(`${tier}: exit ${code}`))
      }
    })
  })
}

async function inTurn(items, atOnce, run) {
  const results = []
  let next = 0
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      while (next < items.length) {
        const i = next++
        results[i] = await run(items[i])
      }
    }),
  )
  return results
}

async function rowsOf(tier) {
  const url = `${HOST}${tier}.joined.fold10000.graph.bed.gz`
  const res = await fetch(url, { method: 'HEAD' })
  if (!res.ok) {
    throw new Error(`${url}: ${res.status}`)
  }
  // a file replaced under the same name is another file
  const mark = `${res.headers.get('etag') ?? res.headers.get('last-modified')}`
  const folder = path.join(tmpdir(), 'inversions-gate')
  const file = path.join(
    folder,
    `${path.basename(tier)}-${mark.replaceAll(/\W/g, '')}.bed.gz`,
  )
  if (!existsSync(file)) {
    mkdirSync(folder, { recursive: true })
    // a tier's parts start together, so none may read what another is still writing
    const partial = `${file}.${process.pid}`
    writeFileSync(partial, Buffer.from(await (await fetch(url)).arrayBuffer()))
    renameSync(partial, file)
  }
  return gunzipSync(readFileSync(file)).toString('utf8').trimEnd().split('\n')
}

// The reference each join of the file turns over, every two of them that could be one inversion, and those that are. A
// join is a link between two reference segments, or goes through up to MOST_PIECES segments off the reference, as at fly
// chr2L:9.85-17.61 Mb, where a small piece lies at each breakpoint
function invertedIn(rows) {
  const onReference = new Map()
  const next = new Map()
  const step = (from, to) => next.set(from, [...(next.get(from) ?? []), to])
  const flipped = at => `${at.slice(0, -1)}${at.endsWith('+') ? '-' : '+'}`
  for (const row of rows) {
    const c = row.split('\t')
    if (c[3] === 'L') {
      const ends = [
        [c[4], c[6], c[7], c[8], c[9]],
        [c[5], c[10], c[11], c[12], c[13]],
      ]
      for (const [at, ref, start, end, rank] of ends) {
        if (rank === '0') {
          onReference.set(at.slice(0, -1), { ref, start: +start, end: +end })
        }
      }
      // read from either end it is the same link
      step(c[4], c[5])
      step(flipped(c[5]), flipped(c[4]))
    }
  }
  const links = new Map()
  const direct = new Set()
  for (const from of next.keys()) {
    const a = onReference.get(from.slice(0, -1))
    let frontier = a ? [from] : []
    const seen = new Set()
    for (let pieces = 0; pieces <= MOST_PIECES; pieces++) {
      const reached = frontier.flatMap(at => next.get(at) ?? [])
      frontier = []
      for (const to of reached) {
        const b = onReference.get(to.slice(0, -1))
        if (!b && !seen.has(to)) {
          seen.add(to)
          frontier.push(to)
        }
        if (b?.ref === a.ref && to.at(-1) !== from.at(-1)) {
          // a+ b- joins the two ends, a- b+ the two starts
          const joinsEnds = from.endsWith('+')
          const [x, y] = joinsEnds ? [a.end, b.end] : [a.start, b.start]
          const link = {
            ref: a.ref,
            joinsEnds,
            lo: Math.min(x, y),
            hi: Math.max(x, y),
          }
          const key = Object.values(link).join(' ')
          links.set(key, link)
          if (pieces === 0) {
            direct.add(key)
          }
        }
      }
    }
  }
  const all = [...links.values()]
  const pairs = all
    .filter(l => l.joinsEnds)
    .flatMap(ends =>
      all
        .filter(
          starts =>
            !starts.joinsEnds &&
            starts.ref === ends.ref &&
            starts.lo < ends.hi &&
            ends.lo < starts.hi,
        )
        .map(starts => ({ ref: ends.ref, ends, starts })),
    )
  const byPlace = new Map(
    pairs
      .filter(
        ({ ends, starts }) =>
          [ends, starts].every(l => direct.has(Object.values(l).join(' '))) &&
          Math.abs(starts.lo - ends.lo) <= SAME_PLACE_BP &&
          Math.abs(starts.hi - ends.hi) <= SAME_PLACE_BP &&
          Math.min(starts.hi, ends.hi) - Math.max(starts.lo, ends.lo) >=
            LEAST_BP,
      )
      .map(({ ref, ends, starts }) => {
        const lo = [ends.lo, starts.lo].toSorted((a, b) => a - b)
        const hi = [ends.hi, starts.hi].toSorted((a, b) => a - b)
        return [
          `${ref} ${Math.round(lo[0] / 2000)} ${Math.round(hi[0] / 2000)}`,
          { ref, lo, hi, length: hi[0] - lo[1] },
        ]
      }),
  )
  return { links: all, pairs, inversions: [...byPlace.values()] }
}

function spread(items, most) {
  return items.length <= most
    ? items
    : Array.from(
        { length: most },
        (_, i) => items[Math.floor((i * items.length) / most)],
      )
}

async function drawerOf(rows) {
  const load = name =>
    import(pathToFileURL(path.resolve(values.dist, `${name}.js`)).href)
  const { GfaTabixFile } = await import('@gmod/gfa-tabix')
  const { FOLD_PX, columnPick, foldedCut } = await load('foldedCut')
  const pipeline = await load('pipeline')
  const { layoutEngine } = await load('layoutEngines')
  const { layoutModeByValue } = await load('layoutModes')
  const { figureScene } = await load('figureScene')
  const { figureSvg } = await load('figure')
  const { axisScaleOf } = await load('viewport')
  const trackFit = await load('trackFit')
  const { FIT_PADDING } = await load('layout/fitAssumptions')
  const { REFERENCE_STRIP_ZONE_PX } = await load('referenceStrip')
  const { width, height } = PANE

  const header = rows.filter(row => row.startsWith('#'))
  const body = rows
    .filter(row => !row.startsWith('#'))
    .map(row => {
      const [ref, start, end] = row.split('\t', 3)
      return { row, ref, start: +start, end: +end }
    })
  const file = new GfaTabixFile({
    graph: {
      getHeaderLines: async () => header,
      getLines: async (ref, start, end, { lineCallback }) => {
        for (const line of body) {
          if (line.ref === ref && line.start < end && line.end > start) {
            lineCallback(line.row)
          }
        }
      },
    },
  })

  // The stress layout as the track places it, which holds the window's reference in view
  const followed = async (graph, spec, region, shown) => {
    const { result } = await pipeline.forceLayout(
      graph,
      spec,
      layoutEngine,
      PANE,
    )
    const profile = pipeline.referenceProfile(graph, result.nodePositions)
    const bounds =
      pipeline.shownBounds(graph, result, region) ??
      pipeline.drawingBounds(result)
    const pad = { padLeft: 0, padRight: 0 }
    const span = shown.end - shown.start
    const { scale, translateX } = pipeline.followTransform(
      profile,
      shown,
      pipeline.referenceScale(profile, region, span, width, height, pad),
      bounds,
      width,
      height,
      pad,
    )
    const translateY = trackFit.windowTranslateY({
      segments: trackFit.drawnSegments(graph, result),
      reference: trackFit.referenceSegments(profile),
      held: pipeline.referenceReach(profile, shown),
      scale,
      translateX,
      bounds,
      paneWidth: width,
      paneHeight: height,
      pads: { padTop: FIT_PADDING + REFERENCE_STRIP_ZONE_PX },
    })
    return {
      result,
      view: { scaleX: scale, scaleY: scale, translateX, translateY },
    }
  }
  // and the anchored one as a figure fits it
  const fitted = (graph, region) => {
    const result = layoutModeByValue('anchored').run(graph, region)
    const fit = pipeline.fitTransform(
      pipeline.drawingBounds(result, {}),
      width,
      height,
      true,
    )
    const { translateX, translateY } = fit
    return {
      result,
      view: { ...axisScaleOf(fit.scale, true), translateX, translateY },
    }
  }

  // A window's cut as the graph track takes it (jbrowse-plugin-graphgenomeviewer's LinearGraphDisplay): half as wide
  // again at each side, folded under FOLD_PX px of the view
  const snapped = bp => 2 ** (Math.ceil(Math.log2(bp) * 2 - 1e-9) / 2)
  return async (ref, at, span, onBp) => {
    const start = Math.max(0, Math.round(at - span / 2))
    const end = start + span
    const level = snapped(span) * 2
    const centre = Math.round((start + end) / level) * (level / 2)
    const region = {
      start: Math.max(0, Math.round(centre - 0.75 * level)),
      end: Math.round(centre + 0.75 * level),
    }
    const fold = Math.round((FOLD_PX * snapped(span)) / width)
    const text = await file.getGraphForRange(ref, region.start, region.end, {
      hops: 1,
    })
    const { graph } = foldedCut(pipeline.loadGraph(text, 'cut', {}), fold, {
      region,
      threads: true,
      pick: columnPick(fold),
      drawn: { ...region, viewBp: span },
    })
    const spec = {
      layout: onBp ? { mode: 'anchored' } : { mode: 'force', engine: 'stress' },
      transform: [{ type: 'fold', threshold: 'auto' }],
      ...(onBp ? {} : { frame: 'view' }),
      ...PANE,
    }
    const { result, view } = onBp
      ? fitted(graph, region)
      : await followed(graph, spec, region, { start, end })
    const onX = x => x * view.scaleX + view.translateX
    const onY = y => y * view.scaleY + view.translateY
    const geometry = figureScene(graph, result, { spec, view }).geometry(
      undefined,
      { scaleX: view.scaleX, scaleY: view.scaleY },
    )
    // each arrow's ends, height and heads, the links of one inversion drawing one between them
    const arrows = new Map()
    for (const [edge, run] of geometry.edgeCurveRuns) {
      const rail = geometry.edgeCurves
        .slice(run.start, run.start + run.count)
        .find(stroke => stroke.turnArc)
      if (rail) {
        const { curves } = rail
        const [lo, hi] = [onX(curves[0].x0), onX(curves.at(-1).x1)].toSorted(
          (a, b) => a - b,
        )
        const y = onY(curves[0].y0)
        const key = [lo, hi, y].map(Math.round).join(' ')
        const heads = geometry.arrowRuns.get(edge)
        const angles = heads
          ? geometry.arrows
              .slice(heads.start, heads.start + heads.count)
              .map(({ angle }) => angle)
          : []
        const arrow = arrows.get(key) ?? { lo, hi, y, angles: [] }
        arrow.angles.push(...angles)
        arrows.set(key, arrow)
      }
    }
    const svg = figureSvg(graph, result, {
      spec: { ...spec, legend: { show: false } },
      view,
    })
    const reference = graph.nodes
      .filter(n => n.stable?.rank === 0 && n.stable.refName === ref)
      .map(n => ({
        start: n.stable.start,
        end: n.stable.start + n.length,
        x: result.nodePositions[n.id].map(p => onX(p.x)),
      }))
    const xs = reference.flatMap(r => r.x)
    const [first, last] = [Math.min(...xs), Math.max(...xs)]
    return {
      ref,
      region,
      onBp,
      svg,
      // where the reference that starts, or ends, at a place of the file is drawn
      placed: (bp, side) =>
        onBp
          ? [onX(bp)]
          : bp < region.start
            ? [first - PAST_PX]
            : bp > region.end
              ? [last + PAST_PX]
              : reference.flatMap(r =>
                  side === 'start'
                    ? Math.abs(r.start - bp) <= 1
                      ? [r.x[0]]
                      : []
                    : Math.abs(r.end - bp) <= 1
                      ? [r.x.at(-1)]
                      : [],
                ),
      arrows: [...arrows.values()].map(({ angles, ...arrow }) => ({
        ...arrow,
        // the reference runs to the right
        against: angles.length > 0 && angles.every(a => Math.cos(a) < 0),
      })),
      labels: [...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)]
        .map(([, at, words]) => ({
          text: words,
          x: +/\bx="([^"]*)"/.exec(at)?.[1],
          y: +/\by="([^"]*)"/.exec(at)?.[1],
        }))
        .map((label, i, all) => {
          // a name set on two lines is read as one, standing where its lower
          // line does: the same x, and the line under
          const under = all[i + 1]
          return label.text.startsWith('inversion') &&
            under &&
            Math.abs(under.x - label.x) < 0.1 &&
            under.y > label.y &&
            under.y - label.y <= LINE_PX
            ? { ...label, text: `${label.text}, ${under.text}`, y: under.y }
            : label
        })
        .filter(({ text: words }) => words.startsWith('inversion')),
    }
  }
}

async function checkTier(tier, part) {
  const rows = await rowsOf(tier)
  const draw = await drawerOf(rows)
  const { links, pairs, inversions } = invertedIn(rows)
  const mine = items => items.filter((_, i) => i % PARTS === part)
  const long = mine(inversions.filter(n => n.length >= LONG_BP))
  const short = mine(
    spread(
      inversions.filter(n => n.length < LONG_BP),
      SOME_SHORT,
    ),
  )
  const faults = []
  // by planted fault, the views it was planted in and those that passed all the same
  const plants = Object.fromEntries(
    [...Object.keys(PLANTS), PLAIN_PLANT].map(name => [
      name,
      { tried: 0, missed: 0 },
    ]),
  )
  const plant = (name, caught) => {
    plants[name].tried++
    plants[name].missed += caught ? 0 : 1
  }
  let views = 0
  for (const n of [...long, ...short]) {
    const middle = (n.lo[0] + n.hi[0]) / 2
    const whole = Math.round(n.length * 1.3)
    for (const [where, at, span, onBp] of [
      ['at its start', n.lo[0], WINDOW_BP, false],
      ['at its end', n.hi[0], WINDOW_BP, false],
      ['in its middle', middle, WINDOW_BP, false],
      ['whole', middle, whole, false],
      ['at its start, anchored', n.lo[0], WINDOW_BP, true],
      ['at its end, anchored', n.hi[0], WINDOW_BP, true],
      ['whole, anchored', middle, whole, true],
    ]) {
      views++
      const seen = await draw(n.ref, at, span, onBp)
      const fault = faultIn(n, pairs, seen)
      if (fault) {
        const name = `${n.ref}:${n.lo[0]}-${n.hi[1]} ${where}`
        faults.push(`${name}: ${fault}`)
        if (values.draw) {
          mkdirSync(values.draw, { recursive: true })
          writeFileSync(
            path.join(values.draw, `${name.replaceAll(/\W+/g, '-')}.svg`),
            seen.svg,
          )
        }
      } else {
        for (const [name, change] of Object.entries(PLANTS)) {
          const changed = change(seen)
          if (changed) {
            plant(
              name,
              faultIn(n, pairs, { ...seen, ...changed }) !== undefined,
            )
          }
        }
      }
    }
  }

  // reference that no link of the file turns
  let plain = 0
  const refs = new Map()
  for (const row of rows) {
    const [ref, , end] = row.split('\t', 3)
    if (!row.startsWith('#')) {
      refs.set(ref, Math.max(refs.get(ref) ?? 0, +end))
    }
  }
  const windows = [...refs]
    .filter(([, end]) => end > 40 * WINDOW_BP)
    .flatMap(([ref, end]) =>
      Array.from({ length: 200 }, (_, i) => ({
        ref,
        at: Math.round((end * (i + 0.5)) / 200),
      })),
    )
    .filter(({ ref, at }) =>
      links.every(
        l =>
          l.ref !== ref ||
          l.hi < at - 5 * WINDOW_BP ||
          l.lo > at + 5 * WINDOW_BP,
      ),
    )
  for (const { ref, at } of mine(spread(windows, PLAIN_WINDOWS))) {
    plain++
    const seen = await draw(ref, at, WINDOW_BP, false)
    const fault = plainFaultIn(seen)
    if (fault) {
      faults.push(`${ref}:${at}: ${fault}`)
    }
    plant(
      PLAIN_PLANT,
      plainFaultIn({ ...seen, arrows: [{ lo: 100, hi: 300, y: 50 }] }) !==
        undefined,
    )
  }
  return {
    long: long.length,
    short: short.length,
    views,
    plain,
    faults,
    plants,
  }
}

// What is wrong with a view of an inversion, or undefined
function faultIn(n, pairs, seen) {
  const { arrows, labels, placed, region, onBp } = seen
  // at one of some places of the file within SAME_PLACE_BP of each other, or between them
  const reaches = (x, places, side) => {
    const px = places.flatMap(bp => placed(bp, side))
    return (
      px.length > 0 &&
      x >= Math.min(...px) - OFF_PX &&
      x <= Math.max(...px) + OFF_PX
    )
  }
  const px = a => `${Math.round(a.lo)}-${Math.round(a.hi)} px`
  if (arrows.length === 0) {
    return 'no arrow'
  }
  const own = arrows.find(
    a => reaches(a.lo, n.lo, 'start') && reaches(a.hi, n.hi, 'end'),
  )
  if (!own) {
    const at = [n.lo, n.hi].map((places, i) =>
      places
        .flatMap(bp => placed(bp, i === 0 ? 'start' : 'end'))
        .map(Math.round),
    )
    return `no arrow from ${at[0]} to ${at[1]} px, only ${arrows.map(px).join(', ')}`
  }
  const lengthsOf = new Map()
  for (const arrow of arrows) {
    const lengths = lengthsUnder(arrow, pairs, seen, reaches)
    if (lengths.length === 0) {
      return `an arrow at ${px(arrow)} over no inversion of the file`
    }
    if (!arrow.against) {
      return `an arrow at ${px(arrow)} that does not point against the reference`
    }
    lengthsOf.set(arrow, lengths)
  }
  let named = false
  let sized = false
  for (const { text, x, y } of labels) {
    const under = arrows
      .filter(
        a =>
          a.y > y - 2 &&
          a.y - y <= NAME_RISE_PX &&
          x >= a.lo - NAME_BESIDE_PX &&
          x <= a.hi + NAME_BESIDE_PX,
      )
      .toSorted((a, b) => a.y - b.y)[0]
    if (!under) {
      return `"${text}" with no arrow under it`
    }
    const said = lengthIn(text)
    if (said && !lengthsOf.get(under).some(bp => isLength(said, bp))) {
      return `"${text}" over an arrow of ${lengthsOf.get(under).join(' or ')} bp`
    }
    named = true
    sized ||= under === own && said !== undefined
  }
  // a figure's top row may leave a name no room, which the track keeps room for
  if (onBp) {
    return undefined
  }
  if (!named) {
    return 'an arrow with no name'
  }
  // of two that overlap one may have no place where its length can only be read of it
  const overlapped = arrows.some(
    a => a !== own && a.lo < own.hi && a.hi > own.lo,
  )
  return overlapped || sized
    ? undefined
    : `an arrow that does not say ${n.length} bp: ${labels.map(l => l.text).join('; ')}`
}

// The lengths of the inversions of the file an arrow can be of: those that start where it starts and end where it ends.
// Two links of one inversion can lie apart, where its haplotypes also lack reference beside it, and which of their
// places it starts and ends at is then the package's to say
function lengthsUnder({ lo, hi }, pairs, { ref, placed }, reaches) {
  const least = SHORTEST_PX + OFF_PX
  return pairs
    .filter(p => p.ref === ref)
    .flatMap(({ ends, starts }) =>
      [starts.lo, ends.lo, starts.hi].flatMap(start =>
        [ends.hi, starts.hi, ends.lo]
          .filter(end => end > start)
          .flatMap(end => {
            const at =
              reaches(lo, samePlace(start, [starts.lo, ends.lo]), 'start') &&
              reaches(hi, samePlace(end, [starts.hi, ends.hi]), 'end')
            const about =
              hi - lo <= least &&
              placed(start, 'start').some(a =>
                placed(end, 'end').some(
                  b => b - a <= least && Math.abs(a + b - lo - hi) / 2 <= least,
                ),
              )
            return at || about ? [end - start] : []
          }),
      ),
    )
}

// a place, and those of the others that are the same but for a few bases
function samePlace(bp, others) {
  return [bp, ...others.filter(o => Math.abs(o - bp) <= SAME_PLACE_BP)]
}

function plainFaultIn({ arrows, labels }) {
  return arrows.length > 0 || labels.length > 0
    ? `${arrows.length} arrows where the file turns nothing (${labels.map(l => l.text).join('; ')})`
    : undefined
}

// The length a name gives, and by how much it was rounded
function lengthIn(text) {
  const [, value, unit] = /, ([\d.]+) (bp|kb|Mb)/.exec(text) ?? []
  const per = { bp: 1, kb: 1e3, Mb: 1e6 }[unit]
  return per === undefined
    ? undefined
    : { bp: value * per, step: (value.includes('.') ? 0.1 : 1) * per }
}

function isLength({ bp, step }, length) {
  return Math.abs(bp - length) <= step
}
