import { expect, test } from 'vitest'

import { figureData, laidOutGraph } from './figureData'
import { nodeTableFromText } from './nodeTable'

import type { GraphSpec } from './grammar/spec'

const seq = (names: string[], bp: number) =>
  names.map(name => `S\t${name}\t*\tLN:i:${bp}`)

const links = (pairs: string[]) =>
  [...new Set(pairs)].map(pair => {
    const [a, b] = pair.split('>')
    return `L\t${a}\t+\t${b}\t+\t0M`
  })

const walk = (
  sample: string,
  haplotype: number,
  contig: string,
  steps: string[],
  bp: Record<string, number>,
  start = 0,
) => {
  const length = steps.reduce((sum, step) => sum + (bp[step] ?? 0), 0)
  return `W\t${sample}\t${haplotype}\t${contig}\t${start}\t${start + length}\t${steps.map(s => `>${s}`).join('')}`
}

const drawn = async (gfa: string[], spec: GraphSpec = {}, table?: string) => {
  const { graph, layout } = await laidOutGraph(
    gfa.join('\n'),
    'g',
    spec,
    table === undefined ? undefined : nodeTableFromText(table),
  )
  return { graph, data: figureData(graph, layout, { spec }) }
}

const keyText = ({ meta }: { meta: { graphKey: { text: unknown[] } } }) =>
  meta.graphKey.text.map(String)

// a reference that walks r twice, 50 kb of b between its two visits
const REPEAT = { a: 20_000, r: 1000, b: 50_000, c: 20_000, d: 20_000 }
const repeatGraph = (sampleSteps: string[]) => {
  const reference = ['a', 'r', 'b', 'r', 'c', 'd']
  const steps = [reference, sampleSteps].flatMap(s =>
    s.slice(1).map((to, i) => `${s[i]}>${to}`),
  )
  return [
    'H\tVN:Z:1.1',
    ...Object.entries(REPEAT).map(([name, bp]) => `S\t${name}\t*\tLN:i:${bp}`),
    ...links(steps),
    walk('REF', 0, 'chr1', reference, REPEAT),
    walk('S1', 1, 'c', sampleSteps, REPEAT),
  ]
}

test('a skip past a node the reference walks twice is labelled with the bp it skips from the visit it leaves', async () => {
  const { data } = await drawn(repeatGraph(['a', 'r', 'b', 'r', 'd']))
  const labels = data.labels.text.map(String)
  expect(labels.filter(text => text !== '')).toEqual(['skips 20 kb'])
})

test('a deletion onto a node the reference walks twice is drawn at its own size, and not hidden as a small variant', async () => {
  const bp = { a: 200_000, r: 1000, c: 8000, b: 500_000, d: 200_000, x: 100 }
  const reference = ['a', 'r', 'c', 'b', 'r', 'd']
  for (const sample of [
    ['a', 'r', 'c', 'r', 'd'],
    ['a', 'r', 'c', 'x', 'r', 'd'],
  ]) {
    const steps = [reference, sample].flatMap(s =>
      s.slice(1).map((to, i) => `${s[i]}>${to}`),
    )
    const { data } = await drawn([
      'H\tVN:Z:1.1',
      ...Object.entries(bp).map(([name, n]) => `S\t${name}\t*\tLN:i:${n}`),
      ...links(steps),
      walk('REF', 0, 'chr1', reference, bp),
      walk('S1', 1, 'c', sample, bp),
    ])
    expect(keyText(data).filter(text => text.includes('hidden'))).toEqual([])
  }
})

const insertion = (haplotypes: [string, string]) => {
  const [first, second] = haplotypes
  return [
    'H\tVN:Z:1.0',
    ...seq(['s1', 's2', 's3', 's4'], 1000),
    'S\tins\t*\tLN:i:600',
    ...links(['s1>s2', 's2>s3', 's3>s4', 's2>ins', 'ins>s3']),
    'P\tREF#0#chr1\ts1+,s2+,s3+,s4+\t*',
    `P\tS#${first}#ctgA\ts1+,s2+,ins+,s3+,s4+\t*`,
    `P\tS#${first}#ctgB\ts1+,s2+,ins+,s3+,s4+\t*`,
    `P\tS#${second}#ctgC\ts1+,s2+,s3+,s4+\t*`,
  ]
}

test('a fold counts a haplotype on two contigs once, whether PanSN names it by a number or a word', async () => {
  const spec: GraphSpec = {
    transform: [{ type: 'fold', threshold: 100 }],
    labels: { haplotypes: { show: true } },
  }
  for (const names of [
    ['1', '2'],
    ['mat', 'pat'],
  ] as [string, string][]) {
    const { data } = await drawn(insertion(names), spec)
    expect(data.labels.text.map(String).join(' ')).toContain(', 1 hap.')
    expect(keyText(data).join(' ')).not.toContain('4 haplotypes')
  }
})

test('a reference in two walk records is drawn whole and unfolded, and the refusal is named', async () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f']
  const bp = { ...Object.fromEntries(names.map(n => [n, 5000])), ins: 3000 }
  const { data, graph } = await drawn(
    [
      'H\tVN:Z:1.1',
      ...seq(names, 5000),
      'S\tins\t*\tLN:i:3000',
      ...links(['a>b', 'b>c', 'c>d', 'd>e', 'e>f', 'd>ins', 'ins>e']),
      walk('REF', 0, 'chr1', ['a', 'b', 'c'], bp),
      walk('REF', 0, 'chr1', ['d', 'e', 'f'], bp, 15_000),
      walk('S1', 1, 'ctg', ['a', 'b', 'c', 'd', 'ins', 'e', 'f'], bp),
    ],
    { transform: [{ type: 'fold', threshold: 1000 }] },
  )
  expect(graph.nodes.map(n => n.name).toSorted()).toEqual([
    'a',
    'b',
    'c',
    'd',
    'e',
    'f',
    'ins',
  ])
  expect(data.fallbacks.map(f => f.reason).join(' ')).toContain(
    'the reference is in 2 walk records here',
  )
})

// x and y, 300 bp each, one after the other between s1 and s3, either side of
// s2's 500 kb, on an anchored tier's cut folded at 10 kb
const chained = (more: string[]) => {
  const at = (name: string, sn: string, so: number, sr: number, bp: number) =>
    `S\t${name}\t*\tLN:i:${bp}\tSN:Z:${sn}\tSO:i:${so}\tSR:i:${sr}`
  return drawn(
    [
      'H\tVN:Z:1.0\twb:i:1',
      at('s1', 'chr1', 0, 0, 100_000),
      at('s2', 'chr1', 100_000, 0, 500_000),
      at('s3', 'chr1', 600_000, 0, 100_000),
      at('x', 'HG1#1#c', 0, 1, 300),
      at('y', 'HG2#1#c', 0, 2, 300),
      ...links(['s1>s2', 's2>s3', 's1>x', 'x>y', 'y>s3', ...more]),
    ],
    { transform: [{ type: 'fold', threshold: 10_000 }] },
  )
}

test('a 500 kb deletion through two short alleles is drawn, and nothing is hidden', async () => {
  const { data, graph } = await chained([])
  expect(graph.nodes.map(n => n.name).toSorted()).toEqual([
    's1',
    's2',
    's3',
    'x',
    'y',
  ])
  expect(keyText(data).filter(text => text.includes('hidden'))).toEqual([])
})

test('the hidden line holds the reference a hidden site spans, though each of its alleles is short', async () => {
  // x and y also land beside s2, so each one's shortest ways back make a small
  // insertion, and the fold hides the site
  const { data, graph } = await chained(['x>s2', 's2>y'])
  expect(graph.nodes.map(n => n.name)).toEqual(['s1'])
  const hidden = keyText(data).filter(text => text.includes('hidden'))
  expect(hidden).toEqual(['1 variant under 510 kb hidden'])
})

test('figure data names a lifted thread by the walk picked on it, in its keys, panels and lanes, and by its label where the spec gives one', async () => {
  const bp = { s1: 4000, s2: 4000, s3: 4000, s4: 4000, ins: 5000, v1: 40 }
  const gfa = [
    'H\tVN:Z:1.1',
    ...Object.entries(bp).map(([name, n]) => `S\t${name}\t*\tLN:i:${n}`),
    ...links(['s1>s2', 's2>s3', 's3>s4', 's2>ins', 'ins>s3', 's1>v1', 'v1>s2']),
    walk('REF', 0, 'chr1', ['s1', 's2', 's3', 's4'], bp),
    walk('HGA', 1, 'ctgA', ['s1', 's2', 'ins', 's3', 's4'], bp),
    walk('HGB', 2, 'ctgB', ['s1', 'v1', 's2', 'ins', 's3', 's4'], bp),
    walk('HGC', 1, 'ctgC', ['s1', 'v1', 's2', 's3', 's4'], bp),
  ]
  const spec: GraphSpec = {
    walks: [{ name: 'HGB' }, { name: 'HGC' }],
    transform: [{ type: 'fold', threshold: 100 }],
  }
  const { data } = await drawn(gfa, { ...spec, facet: { field: 'walk' } })
  expect(data.panels.panel).toEqual(['HGB#2', 'HGC#1'])
  expect(data.keys.walk).toEqual(['HGB#2', 'HGC#1'])
  expect(data.keys.name).toEqual(['HGB#2#ctgB', 'HGC#1#ctgC'])
  expect(new Set(data.nodes.walk.filter(name => name !== null))).toEqual(
    new Set(data.keys.name),
  )
  const labelled = await drawn(gfa, {
    ...spec,
    walks: [{ name: 'HGB', label: 'patient' }],
  })
  expect(labelled.data.keys.walk).toEqual(['patient'])
  expect(labelled.data.meta.graphKey.strong).toContain('patient')
})

const pair = [
  'H\tVN:Z:1.0',
  ...seq(['a', 'b', 'c'], 1000),
  ...links(['a>b', 'b>c', 'a>c']),
  'P\tR#0#chr1\ta+,b+,c+\t*',
  'P\tS#1#x\ta+,c+\t*',
  'P\tT#1#x\ta+,b+,c+\t*',
]

test("a lifted walk's key is in the colours its lane is drawn in, whatever scale the spec states", async () => {
  const lanes = async (...walks: NonNullable<GraphSpec['walks']>) => {
    const { data } = await drawn(pair, { walks })
    return data.keys.name.map((name, i) => ({
      key: String(data.keys.stops[i]).split(','),
      drawn: [
        ...new Set(
          data.nodes.color.filter((_, k) => data.nodes.walk[k] === name),
        ),
      ],
    }))
  }
  const flat = (name: string, ink: string) => ({
    name,
    encoding: {
      color: { field: 'walk' as const, scale: { range: [ink, ink] } },
    },
  })
  for (const { key, drawn: inks } of await lanes(
    flat('S#1', '#ff0000'),
    flat('T#1', '#0000ff'),
  )) {
    expect(key).toEqual(inks)
  }
  const ramp = (reverse: boolean) =>
    lanes({
      name: 'T#1',
      encoding: {
        color: { field: 'progress', scale: { scheme: 'blue', reverse } },
      },
    })
  const [forwards] = await ramp(false)
  const [backwards] = await ramp(true)
  expect(backwards!.key).toEqual(forwards!.key.toReversed())
})

test('a node table column of numbers is read as numbers over its own range, one of text or codes as text, and an empty cell as no value', async () => {
  const scored = (rows: string) =>
    drawn(
      pair,
      {
        data: { nodes: { url: 'scores.tsv' } },
        nodes: { encoding: { color: { field: 'score' } } },
      },
      `node\tscore\n${rows}\n`,
    )
  const { data } = await scored('a\t2\nb\t10\nc\t')
  expect(data.nodeInfo).toMatchObject({ score: [2, 10, null] })
  expect(data.meta.spec.nodes?.encoding?.color?.scale).toMatchObject({
    type: 'linear',
    domainMin: 2,
    domainMax: 10,
  })
  for (const rows of ['a\t2\nb\tten\nc\t9', 'a\t007\nb\t010\nc\t9']) {
    const text = await scored(rows)
    expect(text.data.meta.spec.nodes?.encoding?.color?.scale?.type).toBe(
      'ordinal',
    )
  }
})

test('links have a thickness row of their own where one count draws another width than on a node', async () => {
  const rows = async (spec: GraphSpec) => {
    const { data } = await drawn(pair, spec)
    const { group, key } = data.meta.graphKey
    return key.flatMap((k, i) =>
      k === 'width' || k === 'link-width' ? [`${group[i]}: ${k}`] : [],
    )
  }
  const byWalks = {
    encoding: {
      strokeWidth: { field: 'depth', scale: { type: 'linear', range: [1, 6] } },
    },
  } satisfies GraphSpec['links']
  // links are one width by default, and only nodes have a row
  expect(await rows({})).toEqual(['Node thickness: width'])
  expect(
    await rows({ links: { encoding: { strokeWidth: { scale: {} } } } }),
  ).toEqual(['Thickness: width'])
  expect(
    await rows({
      links: byWalks,
      nodes: { encoding: { strokeWidth: { scale: { range: [1, 12] } } } },
    }),
  ).toEqual(['Node thickness: width', 'Link thickness: link-width'])
})

test("the position ramp runs over one contig, the region's or the longest, and another contig's nodes are off it", async () => {
  const at = (name: string, sn: string, so: number) =>
    `S\t${name}\t*\tLN:i:1000\tSN:Z:${sn}\tSO:i:${so}\tSR:i:0`
  const gfa = [
    'H\tVN:Z:1.0',
    at('a1', 'chr1', 0),
    at('a2', 'chr1', 1000),
    at('b1', 'chr2', 0),
    at('b2', 'chr2', 1000),
    at('b3', 'chr2', 2000),
    ...links(['a1>a2', 'b1>b2', 'b2>b3', 'a1>b2']),
  ]
  for (const [spec, contig, on] of [
    [{}, 'chr2', ['b1+', 'b2+', 'b3+']],
    [
      { data: { region: 'chr1:1-2000' }, frame: 'drawing' },
      'chr1',
      ['a1+', 'a2+'],
    ],
  ] as [GraphSpec, string, string[]][]) {
    const { data } = await drawn(gfa, spec)
    const placed = new Set(
      data.nodes.node.filter((_, i) => data.nodes.position[i] !== null),
    )
    expect([...placed].map(String).toSorted()).toEqual(on)
    const text = keyText(data)
    expect(text).toContain(`position on ${contig}`)
    expect(text).toContain(`off ${contig}'s path`)
  }
})

test('a site with several links onto a node the reference walks twice is measured at the visits they take', async () => {
  const bp = {
    a: 200_000,
    r: 1000,
    c: 8000,
    b: 500_000,
    d: 200_000,
    x: 100,
    y: 100,
  }
  const { data } = await drawn([
    'H\tVN:Z:1.1',
    ...Object.entries(bp).map(([name, n]) => `S\t${name}\t*\tLN:i:${n}`),
    ...links(['a>r', 'r>c', 'c>b', 'b>r', 'r>d', 'c>x', 'x>r', 'x>y', 'y>r']),
    walk('REF', 0, 'chr1', ['a', 'r', 'c', 'b', 'r', 'd'], bp),
    walk('S1', 1, 'c', ['a', 'r', 'c', 'x', 'r', 'd'], bp),
    walk('S2', 1, 'c', ['a', 'r', 'c', 'x', 'y', 'r', 'd'], bp),
  ])
  expect(keyText(data).filter(text => text.includes('hidden'))).toEqual([])
})

test('a reference record far from the window steps a repeat drawn in it, and refuses no fold', async () => {
  const names = ['a', 'b', 'c']
  const bp = { a: 20_000, b: 20_000, c: 20_000, ins: 4000 }
  const { data } = await drawn(
    [
      'H\tVN:Z:1.1',
      ...seq(names, 20_000),
      'S\tins\t*\tLN:i:4000',
      ...links(['a>b', 'b>c', 'b>ins', 'ins>c']),
      walk('REF', 0, 'chr1', names, bp),
      walk('REF', 0, 'chr1', ['ins'], bp, 8_000_000),
      walk('S1', 1, 'x', ['a', 'b', 'ins', 'c'], bp),
    ],
    { transform: [{ type: 'fold', threshold: 1000 }] },
  )
  expect(data.fallbacks.map(f => f.code)).not.toContain('fold-nothing')
})

test('a contig named by an alias takes the position ramp, and the key names the contig it runs over', async () => {
  const at = (name: string, sn: string, so: number) =>
    `S\t${name}\t*\tLN:i:1000\tSN:Z:${sn}\tSO:i:${so}\tSR:i:0`
  const gfa = [
    'H\tVN:Z:1.0',
    at('a1', 'chr1', 0),
    at('a2', 'chr1', 1000),
    at('b1', 'chr2', 5000),
    at('b2', 'chr2', 6000),
    at('b3', 'chr2', 7000),
    ...links(['a1>a2', 'b1>b2', 'b2>b3', 'a1>b2']),
  ]
  for (const region of ['1:1-2000', 'CHR1:1-2000', 'NC_000001.11:1-2000']) {
    const { data } = await drawn(gfa, { data: { region }, frame: 'drawing' })
    expect(keyText(data)).toContain('position on chr1')
  }
})

test('the classes an ordinal scale names are a column’s cells as the table writes them, and long ids stay names', async () => {
  const colored = (
    rows: string,
    scale: NonNullable<
      NonNullable<NonNullable<GraphSpec['nodes']>['encoding']>['color']
    >['scale'],
  ) =>
    drawn(
      pair,
      {
        data: { nodes: { url: 'n.tsv' } },
        nodes: { encoding: { color: { field: 'grp', scale } } },
      },
      `node\tgrp\n${rows}\n`,
    )
  const range = ['#ff0000', '#00ff00', '#0000ff']
  const inks = ({ data }: Awaited<ReturnType<typeof colored>>) =>
    ['a+', 'b+', 'c+'].map(id => data.nodes.color[data.nodes.node.indexOf(id)])
  const cells = 'a\t1.0\nb\t2.0\nc\t9.0'
  const stated = { domain: ['1.0', '2.0', '9.0'], range }
  expect(inks(await colored(cells, { type: 'ordinal', ...stated }))).toEqual(
    range,
  )
  expect(inks(await colored(cells, stated))).toEqual(range)
  const ids = ['10000000000000001', '10000000000000003', '10000000000000005']
  const { data } = await colored(`a\t${ids[0]}\nb\t${ids[1]}\nc\t${ids[2]}`, {})
  expect(data.nodeInfo).toMatchObject({ grp: ids })
})

test('two lifted walks of one label stay apart in the tables that join on it', async () => {
  const { data } = await drawn(pair, {
    walks: [
      { name: 'S#1', label: 'patient' },
      { name: 'T#1', label: 'patient' },
    ],
  })
  expect(data.keys.walk).toEqual(['patient', 'patient (2)'])
})

test("a progress lane's bar is the walk from start to end whatever stretch its scale spans, and a position lane's threshold bar holds every class drawn", async () => {
  const lane = async (
    color: NonNullable<
      NonNullable<NonNullable<GraphSpec['walks']>[number]['encoding']>['color']
    >,
  ) => {
    const { data } = await drawn(pair, {
      walks: [{ name: 'T#1', encoding: { color } }],
    })
    return {
      key: String(data.keys.stops[0]).split(','),
      drawn: new Set(
        data.nodes.color.filter((_, i) => data.nodes.walk[i] !== null),
      ),
    }
  }
  const range = ['#ff0000', '#0000ff']
  const { key } = await lane({
    field: 'progress',
    scale: { range, domainMin: 0.25, domainMax: 0.5 },
  })
  expect([key[0], key[1], key[3], key[6]]).toEqual([
    '#ff0000',
    '#ff0000',
    '#0000ff',
    '#0000ff',
  ])
  const cut = await lane({
    field: 'position',
    scale: {
      type: 'threshold',
      domain: [1000, 2000],
      range: ['#ff0000', '#00ff00', '#0000ff'],
    },
  })
  expect(new Set(cut.key)).toEqual(cut.drawn)
})

test('the position ramp runs from the start of the reference drawn to its end, over one node or several', async () => {
  const at = (name: string, start: number, bp: number) =>
    `S\t${name}\t*\tLN:i:${bp}\tSN:Z:chr1\tSO:i:${start}\tSR:i:0`
  const one = await drawn(['H\tVN:Z:1.0', at('s1', 0, 700_000)])
  expect(one.data.meta.graphKey.under[0]).toBe('0-700 kb (700 kb)')
  const several = await drawn([
    'H\tVN:Z:1.0',
    at('s1', 0, 5_000_000),
    at('s2', 5_000_000, 2_000_000),
    at('s3', 7_000_000, 3_000_000),
    ...links(['s1>s2', 's2>s3']),
  ])
  expect(several.data.meta.graphKey.under[0]).toBe('0-10 Mb (10 Mb)')
})
