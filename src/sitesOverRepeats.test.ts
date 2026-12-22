import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

import { expect, test } from 'vitest'

import { isBackbone } from './anchoredNodes'
import { deletionEdges } from './deletionEdges'
import { referenceChanges } from './levelOfDetail'
import { referenceVisits } from './pathAnchoring'
import { loadGraph } from './pipeline'
import { pushAll } from './util/groups'
import { maxOf } from './util/minMax'

import type { AnchoredNode } from './anchoredNodes'
import type { Graph } from './types'

const read = (path: string) =>
  gunzipSync(
    readFileSync(new URL(`../test_data/${path}`, import.meta.url)),
  ).toString()

const strandOf = (id: string) => id.slice(-1)

// The least reference a step off `a` and back on `z` can skip going forwards,
// over every pair of the reference's visits to the two
function leastSkipped(
  visitsOf: ReturnType<typeof referenceVisits>,
  a: { node: AnchoredNode; strand: string },
  z: { node: AnchoredNode; strand: string },
) {
  let least = Infinity
  for (const from of visitsOf(a.node)) {
    for (const to of visitsOf(z.node)) {
      const along = a.strand === from.strand && z.strand === to.strand
      const against = a.strand !== from.strand && z.strand !== to.strand
      const bp = along
        ? to.start - from.start - a.node.length
        : against
          ? from.start - to.start - z.node.length
          : -1
      least = bp >= 0 ? Math.min(least, bp) : least
    }
  }
  return least
}

// By node off the reference, the most reference a walk through it skips where
// it leaves and comes back on at the visits nearest each other
function skippedByWalks(graph: Graph) {
  const byId = new Map(graph.nodes.map(n => [n.id, n]))
  const visitsOf = referenceVisits(graph)
  const skipped = new Map<string, number>()
  for (const { nodeIds } of graph.paths ?? []) {
    let left: { node: AnchoredNode; strand: string } | undefined
    let off: string[] = []
    for (const id of nodeIds) {
      const node = byId.get(id) ?? byId.get(`${id.slice(0, -1)}+`)!
      if (isBackbone(node)) {
        const back = { node, strand: strandOf(id) }
        const bp =
          left && off.length > 0 ? leastSkipped(visitsOf, left, back) : 0
        if (bp !== Infinity) {
          for (const inside of off) {
            skipped.set(inside, Math.max(bp, skipped.get(inside) ?? 0))
          }
        }
        left = back
        off = []
      } else {
        off.push(node.id)
      }
    }
  }
  return skipped
}

// Each site off the reference: the reference it is measured over, and the most
// a walk through it skips
function measured(graph: Graph) {
  const skipped = skippedByWalks(graph)
  const deletions = new Map(
    deletionEdges(graph).map(d => [d.edgeIndex, d.bypassed] as const),
  )
  return referenceChanges(graph, deletions)
    .filter(site => site.nodes.length > 0)
    .map(({ nodes, start, end }) => ({
      nodes,
      span: end - start,
      skipped: maxOf(nodes.map(id => skipped.get(id) ?? 0)),
    }))
}

const under = (sites: ReturnType<typeof measured>) =>
  sites.filter(({ span, skipped }) => span < skipped)

// odgi's test/LPA.gfa (MIT) without its bases: chm13 walks 23 KIV-2 copies of
// 5.5 kb through the same nodes
test("a site in LPA's KIV-2 repeat is measured in one copy, and no site under what a walk through it skips", () => {
  const sites = measured(
    loadGraph(read('repeats/odgi-LPA.gfa.gz'), 'LPA', {
      referencePath: 'chm13__LPA__tig00000001',
    }),
  )
  expect(sites.length).toBeGreaterThan(700)
  expect(under(sites)).toEqual([])
  expect(maxOf(sites.map(site => site.span))).toBeLessThan(100)
})

test("no site of C4's syng graph is measured under what a walk through it skips", () => {
  const sites = measured(
    loadGraph(read('syng/c4.syng.gfa.gz'), 'C4', {
      referencePath: 'GRCh38#0#chr6',
    }),
  )
  expect(sites.length).toBeGreaterThan(300)
  expect(under(sites)).toEqual([])
})

test('a site over repeat copies is never measured under what a walk through it skips, a lost copy included', () => {
  let seed = 5
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
  const pick = (n: number) => Math.floor(rand() * n)
  let lost = 0
  for (let t = 0; t < 400; t++) {
    const unit = ['p', 'q', 'r', 's'].slice(0, 2 + pick(3))
    const reference = ['a']
    for (let copy = 0; copy < 2 + pick(3); copy++) {
      pushAll(
        reference,
        unit.filter(() => rand() < 0.85),
      )
      reference.push(`u${copy}`)
    }
    reference.push('z')
    const walks = Array.from({ length: 1 + pick(4) }, () => {
      const i = pick(reference.length - 1)
      const j = i + 1 + pick(reference.length - i - 1)
      const x = rand() < 0.5 ? ['x'] : ['x', 'y']
      return [...reference.slice(0, i + 1), ...x, ...reference.slice(j)]
    })
    const bp = (name: string) =>
      name === 'x' || name === 'y' ? 1 : name.startsWith('u') ? 5000 : 100
    const all = [reference, ...walks]
    const length = (steps: string[]) =>
      steps.reduce((sum, step) => sum + bp(step), 0)
    const pairs = new Set(
      all.flatMap(steps => steps.slice(1).map((to, i) => `${steps[i]} ${to}`)),
    )
    const sites = measured(
      loadGraph(
        [
          'H\tVN:Z:1.1',
          ...[...new Set(all.flat())].map(n => `S\t${n}\t*\tLN:i:${bp(n)}`),
          ...[...pairs].map(pair => {
            const [from, to] = pair.split(' ')
            return `L\t${from}\t+\t${to}\t+\t0M`
          }),
          ...all.map(
            (steps, i) =>
              `W\t${i === 0 ? 'REF' : `S${i}`}\t0\tc\t0\t${length(steps)}\t${steps.map(s => `>${s}`).join('')}`,
          ),
        ].join('\n'),
        'g',
        { referencePath: 'REF#0#c' },
      ),
    )
    lost += sites.filter(site => site.skipped >= 5000).length
    expect(under(sites), `graph ${t}`).toEqual([])
  }
  expect(lost).toBeGreaterThan(20)
})
