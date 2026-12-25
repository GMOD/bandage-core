// Before a release: every long inversion in the hosted coarse tiers, drawn as the JBrowse graph track draws it, at
// each of its ends, in its middle and whole. 39.0.0 to 40.1.0 drew none that had an end past the window, 68 of 70
// ends on the human tier, and no test failed: a missing arrow looks like a plain line.
//
// Which reference is inverted is read off the file's rows by the code here, not by the package: two links, one that
// joins the ends of two reference segments and one that joins two starts, at the same two places to within 1 kb.
// Each view must have an arrow from the place the file gives to the place it gives, or to the end of the drawing where
// that is past the window, and say its length where part of it is not in view. A view of reference no link turns must
// have none.
//
// Usage: node scripts/inversions-gate.mjs [--dist <a built dist>] [--only <part of a tier's name>] [--list]
//          [--draw <folder>], which writes each view with a fault there as SVG
import { spawn } from 'node:child_process'
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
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
const LEAST_BP = 100_000
const SAME_PLACE_BP = 1000
const WINDOW_BP = 60_000
const PANE = { width: 1400, height: 300 }
const OFF_PX = 3
const PAST_PX = 40
// of a tier, the most inversions and the most plain windows drawn, spread evenly
const MOST_INVERSIONS = 40
const PLAIN_WINDOWS = 20

// Faults planted in what each passing view was seen to draw, which must turn it red: a gate no fault fails says nothing
const sayingLength = ({ arrows, labels }) =>
  arrows.length === 1 && labels.some(label => /\d/.test(label))
const PLANTS = {
  'its arrow gone': () => ({ arrows: [] }),
  'its start 10 px off': ({ arrows }) => ({
    arrows: arrows.map(a => ({ ...a, lo: a.lo + 10 })),
  }),
  'its end 10 px off': ({ arrows }) => ({
    arrows: arrows.map(a => ({ ...a, hi: a.hi - 10 })),
  }),
  'its name gone': () => ({ labels: [] }),
  'its length gone': seen =>
    sayingLength(seen) ? { labels: ['inversion'] } : undefined,
  'another length': seen =>
    sayingLength(seen) ? { labels: ['inversion, 30 kb'] } : undefined,
}
const PLAIN_PLANT = 'an arrow where the file turns nothing'

const { values } = parseArgs({
  options: {
    dist: { type: 'string', default: 'dist' },
    only: { type: 'string', default: '' },
    tier: { type: 'string' },
    list: { type: 'boolean', default: false },
    draw: { type: 'string', default: '' },
  },
})

if (values.tier) {
  console.log(JSON.stringify(await checkTier(values.tier)))
} else {
  const tiers = TIERS.filter(tier => tier.includes(values.only))
  const results = await inTurn(tiers, 4, tier => childFor(tier))
  let failed = tiers.length === 0
  for (const [i, result] of results.entries()) {
    const { views, plain, inversions, leftOut, faults } = result
    // a tier with nothing to look at has checked nothing
    const bad = faults.length > 0 || views + plain === 0
    failed ||= bad
    const more = leftOut > 0 ? ` (${leftOut} more not drawn)` : ''
    console.log(
      `${bad ? 'FAIL' : 'ok'} ${path.basename(tiers[i])}: ${inversions} inversions of 100 kb or more${more}, ${views} views, ${plain} views with none, ${faults.length} faults`,
    )
    for (const fault of values.list ? faults : faults.slice(0, 5)) {
      console.log(`  ${fault}`)
    }
  }
  for (const name of [...Object.keys(PLANTS), PLAIN_PLANT]) {
    const sum = key => results.reduce((n, r) => n + r.plants[name][key], 0)
    const [tried, missed] = [sum('tried'), sum('missed')]
    const caught = tried > 0 && missed === 0
    failed ||= !caught
    console.log(
      `${caught ? 'ok' : 'FAIL'} planted, ${name}: caught in ${tried - missed} of ${tried} views`,
    )
  }
  process.exitCode = failed ? 1 : 0
}

function childFor(tier) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        fileURLToPath(import.meta.url),
        '--tier',
        tier,
        '--dist',
        values.dist,
        '--draw',
        values.draw,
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
    writeFileSync(file, Buffer.from(await (await fetch(url)).arrayBuffer()))
  }
  return gunzipSync(readFileSync(file)).toString('utf8').trimEnd().split('\n')
}

// The reference each link of the file turns over, and by sequence the pairs that are one inversion
function invertedIn(rows) {
  const links = new Map()
  for (const row of rows) {
    const c = row.split('\t')
    if (c[3] !== 'L' || c[9] !== '0' || c[13] !== '0' || c[6] !== c[10]) {
      continue
    }
    const [a, b] = [c[4].at(-1), c[5].at(-1)]
    if (a === b) {
      continue
    }
    // a+ b- joins the two ends, a- b+ the two starts
    const joinsEnds = a === '+'
    const [x, y] = joinsEnds ? [+c[8], +c[12]] : [+c[7], +c[11]]
    links.set(`${c[4]} ${c[5]}`, {
      ref: c[6],
      joinsEnds,
      lo: Math.min(x, y),
      hi: Math.max(x, y),
    })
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
            Math.abs(starts.lo - ends.lo) <= SAME_PLACE_BP &&
            Math.abs(starts.hi - ends.hi) <= SAME_PLACE_BP &&
            Math.min(starts.hi, ends.hi) - Math.max(starts.lo, ends.lo) >=
              LEAST_BP,
        )
        .map(starts => ({
          ref: ends.ref,
          lo: [Math.min(ends.lo, starts.lo), Math.max(ends.lo, starts.lo)],
          hi: [Math.min(ends.hi, starts.hi), Math.max(ends.hi, starts.hi)],
        })),
    )
  const byPlace = new Map(
    pairs.map(p => [
      `${p.ref} ${Math.round(p.lo[0] / 2000)} ${Math.round(p.hi[0] / 2000)}`,
      p,
    ]),
  )
  return { links: all, inversions: [...byPlace.values()] }
}

function spread(items, most) {
  return items.length <= most
    ? items
    : Array.from(
        { length: most },
        (_, i) => items[Math.floor((i * items.length) / most)],
      )
}

async function checkTier(tier) {
  const load = name =>
    import(pathToFileURL(path.resolve(values.dist, `${name}.js`)).href)
  const { GfaTabixFile } = await import('@gmod/gfa-tabix')
  const { FOLD_PX, columnPick, foldedCut } = await load('foldedCut')
  const pipeline = await load('pipeline')
  const { layoutEngine } = await load('layoutEngines')
  const { figureScene } = await load('figureScene')
  const { figureSvg } = await load('figure')
  const trackFit = await load('trackFit')
  const { FIT_PADDING } = await load('layout/fitAssumptions')
  const { REFERENCE_STRIP_ZONE_PX } = await load('referenceStrip')

  const rows = await rowsOf(tier)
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

  // A window as the graph track draws it (jbrowse-plugin-graphgenomeviewer's LinearGraphDisplay): a cut half as wide
  // again at each side, folded under FOLD_PX px of the view
  const snapped = bp => 2 ** (Math.ceil(Math.log2(bp) * 2 - 1e-9) / 2)
  const draw = async (ref, at, span) => {
    const start = Math.max(0, Math.round(at - span / 2))
    const end = start + span
    const level = snapped(span) * 2
    const centre = Math.round((start + end) / level) * (level / 2)
    const region = {
      start: Math.max(0, Math.round(centre - 0.75 * level)),
      end: Math.round(centre + 0.75 * level),
    }
    const fold = Math.round((FOLD_PX * snapped(span)) / PANE.width)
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
      layout: { mode: 'force', engine: 'stress' },
      transform: [{ type: 'fold', threshold: 'auto' }],
      frame: 'view',
      ...PANE,
    }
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
    const { width, height } = PANE
    const scale = pipeline.referenceScale(
      profile,
      region,
      span,
      width,
      height,
      pad,
    )
    const v = pipeline.followTransform(
      profile,
      { start, end },
      scale,
      bounds,
      width,
      height,
      pad,
    )
    const view = {
      scaleX: v.scale,
      scaleY: v.scale,
      translateX: v.translateX,
      // the track's own place for it, which holds the window's reference in view
      translateY: trackFit.windowTranslateY({
        segments: trackFit.drawnSegments(graph, result),
        reference: trackFit.referenceSegments(profile),
        held: pipeline.referenceReach(profile, { start, end }),
        scale: v.scale,
        translateX: v.translateX,
        bounds,
        paneWidth: width,
        paneHeight: height,
        pads: { padTop: FIT_PADDING + REFERENCE_STRIP_ZONE_PX },
      }),
    }
    const onScreen = x => x * v.scale + v.translateX
    const geometry = figureScene(graph, result, { spec, view }).geometry(
      undefined,
      { scaleX: v.scale, scaleY: v.scale },
    )
    // each arrow's ends and height, the links of one inversion drawing it alike
    const arrows = [
      ...new Map(
        geometry.edgeCurves
          .filter(stroke => stroke.turnArc)
          .map(({ curves }) => {
            const [lo, hi] = [curves[0].x0, curves.at(-1).x1]
              .map(onScreen)
              .sort((a, b) => a - b)
            const arrow = { lo, hi, y: curves[0].y0 * v.scale }
            return [[lo, hi, arrow.y].map(Math.round).join(' '), arrow]
          }),
      ).values(),
    ]
    const reference = graph.nodes
      .filter(n => n.stable?.rank === 0 && n.stable.refName === ref)
      .map(n => ({
        start: n.stable.start,
        end: n.stable.start + n.length,
        x: result.nodePositions[n.id].map(p => onScreen(p.x)),
      }))
      .sort((a, b) => a.start - b.start)
    const svg = figureSvg(graph, result, {
      spec: { ...spec, legend: { show: false } },
      view,
    })
    const labels = [...svg.matchAll(/>(inversion[^<]*)</g)].map(m => m[1])
    return { region, arrows, reference, labels, svg }
  }

  const { links, inversions } = invertedIn(rows)
  const drawn = spread(inversions, MOST_INVERSIONS)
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
  for (const n of drawn) {
    const length = n.hi[0] - n.lo[1]
    const middle = (n.lo[0] + n.hi[0]) / 2
    for (const [where, at, span] of [
      ['at its start', n.lo[0], WINDOW_BP],
      ['at its end', n.hi[0], WINDOW_BP],
      ['in its middle', middle, WINDOW_BP],
      ['whole', middle, Math.round(length * 1.3)],
    ]) {
      views++
      const seen = await draw(n.ref, at, span)
      const fault = faultIn(n, seen)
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
            plant(name, faultIn(n, { ...seen, ...changed }) !== undefined)
          }
        }
      }
    }
  }

  // reference that no link of the file turns
  let plain = 0
  const refs = new Map()
  for (const { ref, end } of body) {
    refs.set(ref, Math.max(refs.get(ref) ?? 0, end))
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
  for (const { ref, at } of spread(windows, PLAIN_WINDOWS)) {
    plain++
    const seen = await draw(ref, at, WINDOW_BP)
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
    inversions: inversions.length,
    leftOut: inversions.length - drawn.length,
    views,
    plain,
    faults,
    plants,
  }
}

// What is wrong with a view of an inversion, or undefined
function faultIn(n, { region, arrows, reference, labels }) {
  const length = n.hi[0] - n.lo[1]
  const inWindow = bp => bp >= region.start && bp <= region.end
  // where the file's place is drawn: at the end of the segment that starts, or ends, there
  const drawnAt = ([first, last], side) =>
    reference
      .map(r =>
        side === 'start'
          ? { bp: r.start, x: r.x[0] }
          : { bp: r.end, x: r.x.at(-1) },
      )
      .filter(({ bp }) => bp >= first - 1 && bp <= last + 1)
      .map(({ x }) => x)
  // and for one past the window as far past the end of the drawing as a fit leaves room there, so that it runs on to
  // the pane's edge: one that stopped with the drawing was read as an inversion that ends there
  const xs = reference.flatMap(r => r.x)
  const los = inWindow(n.lo[0])
    ? drawnAt(n.lo, 'start')
    : [Math.min(...xs) - PAST_PX]
  const his = inWindow(n.hi[1])
    ? drawnAt(n.hi, 'end')
    : [Math.max(...xs) + PAST_PX]
  const reaches = (x, places) => places.some(p => Math.abs(x - p) <= OFF_PX)
  const arrow = arrows.find(a => reaches(a.lo, los) && reaches(a.hi, his))
  if (arrows.length === 0) {
    return 'no arrow'
  }
  if (!arrow) {
    const px = arrows.map(a => `${Math.round(a.lo)}-${Math.round(a.hi)}`)
    return `no arrow from ${los.map(Math.round)} to ${his.map(Math.round)} px, only ${px.join(', ')}`
  }
  if (labels.length === 0) {
    return 'an arrow with no name'
  }
  // of two that overlap each is named by the word alone, as either's length could be read of the other
  const allInView =
    arrow.lo >= 0 &&
    arrow.hi <= PANE.width &&
    inWindow(n.lo[0]) &&
    inWindow(n.hi[1])
  return overlapped(arrow, arrows) ||
    allInView ||
    labels.some(label => saysLength(label, length))
    ? undefined
    : `an arrow that does not say ${length} bp: ${labels.join('; ')}`
}

function overlapped(arrow, arrows) {
  return arrows.some(a => a !== arrow && a.lo < arrow.hi && a.hi > arrow.lo)
}

function plainFaultIn({ arrows, labels }) {
  return arrows.length > 0 || labels.length > 0
    ? `${arrows.length} arrows where the file turns nothing (${labels.join('; ')})`
    : undefined
}

function saysLength(label, bp) {
  const [, value, unit] = /, ([\d.]+) (bp|kb|Mb)/.exec(label) ?? []
  const per = { bp: 1, kb: 1e3, Mb: 1e6 }[unit]
  const step = value?.includes('.') ? 0.1 : 1
  // to the last figure written, and the kb by which the two links may differ
  return (
    per !== undefined &&
    Math.abs(value * per - bp) <= step * per + SAME_PLACE_BP
  )
}
