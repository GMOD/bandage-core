// Before a release: a view inside a long skip says so, in the hosted coarse tiers. Every skip of LONG_BP or more, plain
// or with some sequence of its own, looked at 60 kb wide in its middle, where both its feet are out of view, has to be
// in the graph drawn: as a line over all of it that says what it skips, or as the allele it is. A change to where a
// drawing ends once lost every one that carries sequence, 11 of 11 on the human tier, and no test failed.
//
// It reads the tiers the inversions gate keeps, so run that first (`pnpm gate:inversions`).
//
// Usage: node scripts/skips-gate.mjs [--dist <a built dist>]
import { readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

import { GfaTabixFile } from '@gmod/gfa-tabix'

const { values } = parseArgs({
  options: { dist: { type: 'string', default: 'dist' } },
})
const load = name =>
  import(pathToFileURL(path.resolve(values.dist, `${name}.js`)).href)
const { columnPick, foldedCut } = await load('foldedCut')
const { loadGraph } = await load('pipeline')

const TIERS = path.join(tmpdir(), 'inversions-gate')
const LONG_BP = 300_000
const VIEW_BP = 60_000
// the track's own cut: half as wide again at each side, folded under 10 px of a pane 1,400 px wide
const snapped = 2 ** (Math.ceil(Math.log2(VIEW_BP) * 2 - 1e-9) / 2)
const HALF_CUT_BP = 1.5 * snapped
const FOLD_BP = Math.round((10 * snapped) / 1400)

const flip = step => step.slice(0, -1) + (step.endsWith('+') ? '-' : '+')

// each skip of the file, by the two bp it lies between, read off its links and not by the package
function skipsOf(rows) {
  const reference = new Map()
  const own = new Map()
  const into = new Map()
  const onward = new Map()
  const add = (map, key, value) => {
    map.set(key, (map.get(key) ?? new Set()).add(value))
  }
  for (const row of rows) {
    const c = row.split('\t')
    if (c[3] === 'L') {
      for (const [step, ref, start, end, rank] of [
        [c[4], c[6], c[7], c[8], c[9]],
        [c[5], c[10], c[11], c[12], c[13]],
      ]) {
        ;(rank === '0' ? reference : own).set(step.slice(0, -1), {
          ref,
          start: +start,
          end: +end,
        })
      }
      for (const [a, b] of [
        [c[4], c[5]],
        [flip(c[5]), flip(c[4])],
      ]) {
        add(onward, a, b)
        add(into, b, a)
      }
    }
  }
  const skips = new Map()
  const between = (a, b, name) => {
    const p = reference.get(a.slice(0, -1))
    const q = reference.get(b.slice(0, -1))
    if (p && q && p.ref === q.ref && a.at(-1) === b.at(-1)) {
      const [lo, hi] = a.endsWith('+') ? [p.end, q.start] : [q.end, p.start]
      if (hi - lo >= LONG_BP) {
        skips.set(`${p.ref}:${lo}-${hi} ${name}`, { ref: p.ref, lo, hi, name })
      }
    }
  }
  for (const [a, next] of onward) {
    for (const b of next) {
      between(a, b, '')
    }
  }
  for (const [name, { start, end }] of own) {
    for (const a of into.get(`${name}+`) ?? []) {
      for (const b of onward.get(`${name}+`) ?? []) {
        const p = reference.get(a.slice(0, -1))
        const q = reference.get(b.slice(0, -1))
        const over =
          p && q ? Math.max(p.start, q.start) - Math.min(p.end, q.end) : 0
        if (end - start < over / 2) {
          between(a, b, name)
        }
      }
    }
  }
  return [...skips.values()]
}

const near = (a, b) => Math.abs(a - b) <= 1

// whether a graph states the skip: a node open at both ends, the allele, or a link between its two feet
function states(graph, { ref, lo, hi, name }) {
  const at = new Map(graph.nodes.map(node => [node.id, node]))
  const meets = id => {
    const node = at.get(id)
    if (node?.stable?.rank !== 0 || node.stable.refName !== ref) {
      return false
    }
    const { start, length } = node.unclipped ?? {
      start: node.stable.start,
      length: node.length,
    }
    return [start, start + length].some(bp => near(bp, lo) || near(bp, hi))
  }
  return (
    graph.nodes.some(
      ({ continuesPastRead, replaces }) =>
        continuesPastRead === 'both' &&
        replaces &&
        near(replaces.start, lo) &&
        near(replaces.end, hi),
    ) ||
    (name
      ? graph.nodes.some(node => node.name === name)
      : graph.edges.some(edge => meets(edge.from) && meets(edge.to)))
  )
}

const files = readdirSync(TIERS).filter(name => name.endsWith('.gz'))
let failed = files.length === 0
if (failed) {
  console.error(`no tiers in ${TIERS}: run the inversions gate first`)
}
for (const name of files) {
  const rows = gunzipSync(readFileSync(path.join(TIERS, name)))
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
  const missing = []
  let looked = 0
  for (const skip of skipsOf(body.map(({ row }) => row))) {
    const middle = (skip.lo + skip.hi) / 2
    const region = {
      start: Math.round(middle - HALF_CUT_BP),
      end: Math.round(middle + HALF_CUT_BP),
    }
    const text = await file.getGraphForRange(
      skip.ref,
      region.start,
      region.end,
      { hops: 1 },
    )
    const read = loadGraph(text, 'cut', {})
    if (region.start > skip.lo && region.end < skip.hi && states(read, skip)) {
      looked++
      const { graph } = foldedCut(read, FOLD_BP, {
        region,
        threads: true,
        pick: columnPick(FOLD_BP),
        drawn: { ...region, viewBp: VIEW_BP },
      })
      if (!states(graph, skip)) {
        missing.push(`${skip.ref}:${skip.lo}-${skip.hi} ${skip.name}`)
      }
    }
  }
  failed ||= missing.length > 0
  console.log(
    `${missing.length > 0 ? 'FAIL' : 'ok'} ${name}: ${looked} views inside a skip of ${LONG_BP / 1000} kb or more, ${missing.length} say nothing of it`,
  )
  for (const skip of missing.slice(0, 5)) {
    console.log(`  ${skip}`)
  }
}
process.exitCode = failed ? 1 : 0
