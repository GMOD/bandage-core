// Before a release: a view inside a long skip says so, in the hosted coarse tiers, and a view inside anything else
// does not. Each way of LONG_BP or more from one place on the reference to another, a link or a route through any
// number of segments off the reference, is looked at 60 kb wide in its middle, where both its feet are out of view.
// Where a link joins those feet, the drawing must have a line over all of the view that says "skips". Where only ways
// with sequence of their own do, it must have no such line: a tier says of a segment off the reference neither whether
// it is sequence or a gap in an assembly, nor that any haplotype takes two of them one after the other. A change to
// where a drawing ends once lost every skip, and a later one drew 231 of these views' alleles as skips.
//
// The ways, and whether the read of a view holds them, are read off the file's rows and the reader's text by the code
// here, not by the package: a skip the package no longer reads fails the gate rather than leaving it.
//
// A gate that looks at nothing says nothing. A missing tier fails, as does one with no view to judge, and a way the
// reader did not return, which no drawing could show. Faults planted in the views that pass must fail too.
//
// Not covered: walks, which these tiers have none of. What a walk file's skips say is held by src/regionEdge.test.ts.
//
// It reads the tiers the inversions gate keeps, so run that first (`pnpm gate:inversions`).
//
// Usage: node scripts/skips-gate.mjs [--dist <a built dist>] [--tiers <a folder of tiers>]
import { readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { GfaTabixFile } from '@gmod/gfa-tabix'

const { values } = parseArgs({
  options: {
    dist: { type: 'string', default: 'dist' },
    tiers: { type: 'string', default: path.join(tmpdir(), 'inversions-gate') },
  },
})
const load = name =>
  import(pathToFileURL(path.resolve(values.dist, `${name}.js`)).href)
const { columnPick, foldedCut } = await load('foldedCut')
const { loadGraph } = await load('pipeline')

const TIERS = [
  'arabidopsis-tair10-mc',
  'bovine-arsucd12-minigraph',
  'dog-canfam4-mc',
  'fly-dm6-mc3',
  'hprc-v2.1-mc-grch38',
  'mouse-mm39-minigraph',
  'rice-agis1-mc',
  'tomato-microtom-minigraph',
]
// wider than the cut of a view, so that every way this long has a view inside it
const LONG_BP = 300_000
const VIEW_BP = 60_000
// the track's own cut: half as wide again at each side, folded under 10 px of a pane 1,400 px wide
const snapped = 2 ** (Math.ceil(Math.log2(VIEW_BP) * 2 - 1e-9) / 2)
const HALF_CUT_BP = 1.5 * snapped
const FOLD_BP = Math.round((10 * snapped) / 1400)

// whether the least a way between two feet carries makes it a skip: nothing, which only a link carries
const isSkip = ownBp => ownBp === 0

const flip = step => step.slice(0, -1) + (step.endsWith('+') ? '-' : '+')
const near = (a, b) => Math.abs(a - b) <= 1
const bothWays = (a, b) => [
  [a, b],
  [flip(b), flip(a)],
]

// The long ways of the file by the two bp they lie between: from each place the reference is left, the way with the
// least sequence of its own to each place it is come back to, through any number of segments off the reference. Every
// link is held in both directions, so the ways that read the reference forwards are all of them. The search has no
// bound but the reference, where it stops
function waysByFeet(rows) {
  const segments = new Map()
  const onward = new Map()
  for (const row of rows) {
    const c = row.split('\t')
    if (c[3] === 'L') {
      for (const [step, ref, start, end, rank] of [
        [c[4], c[6], c[7], c[8], c[9]],
        [c[5], c[10], c[11], c[12], c[13]],
      ]) {
        const onReference = rank === '0'
        const segment = { ref, start: +start, end: +end, onReference }
        segments.set(step.slice(0, -1), segment)
      }
      for (const [a, b] of bothWays(c[4], c[5])) {
        onward.set(a, (onward.get(a) ?? new Set()).add(b))
      }
    }
  }
  const at = step => segments.get(step.slice(0, -1))
  const forwards = step => step.endsWith('+') && at(step).onReference
  const pairs = []
  for (const from of [...onward.keys()].filter(forwards)) {
    const { ref, end: lo } = at(from)
    const least = new Map([[from, { steps: [from], ownBp: 0 }]])
    const queue = [from]
    for (const step of queue) {
      const { steps, ownBp } = least.get(step)
      for (const next of onward.get(step) ?? []) {
        const { start, end, onReference } = at(next)
        const bp = ownBp + (onReference ? 0 : end - start)
        if (bp < (least.get(next)?.ownBp ?? Infinity)) {
          least.set(next, { steps: [...steps, next], ownBp: bp })
          if (!onReference) {
            queue.push(next)
          }
        }
      }
    }
    for (const [to, way] of least) {
      const { ref: toRef, start: hi } = at(to)
      if (forwards(to) && toRef === ref && hi - lo >= LONG_BP) {
        const pair = pairs.find(
          p => p.ref === ref && near(p.lo, lo) && near(p.hi, hi),
        )
        if (pair) {
          pair.ways.push(way)
        } else {
          pairs.push({ ref, lo, hi, ways: [way] })
        }
      }
    }
  }
  return pairs
}

// whether the text the reader returned has every segment and link of a way
function holderOf(text) {
  const segments = new Set()
  const links = new Set()
  for (const line of text.split('\n')) {
    const c = line.split('\t')
    if (c[0] === 'S') {
      segments.add(c[1])
    } else if (c[0] === 'L') {
      for (const [a, b] of bothWays(c[1] + c[2], c[3] + c[4])) {
        links.add(`${a} ${b}`)
      }
    }
  }
  return ({ steps }) =>
    steps.every(
      (step, i) =>
        segments.has(step.slice(0, -1)) &&
        (i === 0 || links.has(`${steps[i - 1]} ${step}`)),
    )
}

const isLine = node => node.continuesPastRead === 'both' && node.length === 0
const saysSkips = (nodes, { lo, hi }) =>
  nodes.some(
    node =>
      isLine(node) &&
      node.replaces &&
      near(node.replaces.start, lo) &&
      near(node.replaces.end, hi),
  )

// the fault planted in a view that passed: the line gone where it must be, or one drawn where it must not
const plants = {
  'the line gone': { planted: 0, caught: 0 },
  'a line over an allele': { planted: 0, caught: 0 },
}
function plant(nodes, pair, must) {
  const replaces = { start: pair.lo, end: pair.hi }
  const line = { length: 0, continuesPastRead: 'both', replaces }
  const changed = must ? nodes.filter(node => !isLine(node)) : [...nodes, line]
  const count = plants[must ? 'the line gone' : 'a line over an allele']
  count.planted++
  count.caught += saysSkips(changed, pair) === must ? 0 : 1
}

const files = readdirSync(values.tiers).filter(name => name.endsWith('.gz'))
let failed = false
for (const tier of TIERS) {
  if (!files.some(name => name.startsWith(`${tier}-`))) {
    failed = true
    console.log(
      `FAIL ${tier}: no file in ${values.tiers}, run the inversions gate first`,
    )
  }
}
for (const name of files) {
  const rows = gunzipSync(readFileSync(path.join(values.tiers, name)))
    .toString()
    .trimEnd()
    .split('\n')
  const header = rows.filter(row => row.startsWith('#'))
  const body = rows
    .filter(row => !row.startsWith('#'))
    .map(row => {
      const [ref, start, end] = row.split('\t', 3)
      return { row, ref, start: +start, end: +end }
    })
  const file = new GfaTabixFile({
    graph: {
      getHeaderLines: () => Promise.resolve(header),
      getLines: (ref, start, end, { lineCallback }) => {
        for (const line of body) {
          if (line.ref === ref && line.start < end && line.end > start) {
            lineCallback(line.row)
          }
        }
        return Promise.resolve()
      },
    },
  })
  const faults = []
  const pairs = waysByFeet(body.map(({ row }) => row))
  // the views judged, and those that say "skips", by whether they must
  const must = { views: 0, said: 0 }
  const mustNot = { views: 0, said: 0 }
  for (const pair of pairs) {
    const feet = `${pair.ref}:${pair.lo}-${pair.hi}`
    const middle = (pair.lo + pair.hi) / 2
    const region = {
      start: Math.round(middle - HALF_CUT_BP),
      end: Math.round(middle + HALF_CUT_BP),
    }
    const text = await file.getGraphForRange(
      pair.ref,
      region.start,
      region.end,
      { hops: 1 },
    )
    if (pair.ways.every(holderOf(text))) {
      const { graph } = foldedCut(loadGraph(text, 'cut', {}), FOLD_BP, {
        region,
        threads: true,
        pick: columnPick(FOLD_BP),
        drawn: { ...region, viewBp: VIEW_BP },
      })
      const least = pair.ways.reduce(
        (bp, way) => Math.min(bp, way.ownBp),
        Infinity,
      )
      const skips = isSkip(least)
      const said = saysSkips(graph.nodes, pair)
      const count = skips ? must : mustNot
      count.views++
      count.said += said ? 1 : 0
      if (said === skips) {
        plant(graph.nodes, pair, skips)
      } else {
        faults.push(
          `${feet}, ${least} bp of its own, ${said ? 'says "skips" and must not' : 'must say "skips" and does not'}`,
        )
      }
    } else {
      faults.push(`${feet}, the read does not hold a way between them`)
    }
  }
  const judged = must.views + mustNot.views
  if (judged === 0) {
    faults.push('no view to judge')
  }
  failed ||= faults.length > 0
  console.log(
    `${faults.length > 0 ? 'FAIL' : 'ok'} ${name}: ${pairs.length} views inside a way of ${LONG_BP / 1000} kb or more, ${pairs.length - judged} the read does not hold, ${must.views} must say "skips" (${must.said} do), ${mustNot.views} must not (${mustNot.said} do)`,
  )
  for (const fault of faults) {
    console.log(`  ${fault}`)
  }
}
for (const [name, { planted, caught }] of Object.entries(plants)) {
  const good = planted > 0 && caught === planted
  failed ||= !good
  console.log(
    `${good ? 'ok' : 'FAIL'} planted, ${name}: caught in ${caught} of ${planted} views`,
  )
}
process.exitCode = failed ? 1 : 0
