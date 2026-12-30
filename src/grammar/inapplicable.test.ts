import { figureSvg } from '../figure.ts'
import { laidOutGraph } from '../figureData.ts'
import { transformedGraph } from '../graphTransform.ts'
import { tubeMapLayout } from '../layout/tubeMapLayout.ts'
import { loadGraph } from '../pipeline.ts'
import { FALLBACK_KINDS } from './descriptions.ts'
import { resolveGraphSpec } from './resolve.ts'

import type { FallbackCode } from './fallbacks.ts'
import type { GraphSpec } from './spec.ts'

const GFA = [
  'S\ta\tACGTACGTAC',
  'S\tb\tAC',
  'S\tc\tGGGGGGGGGGGGGGGGGGGG',
  'S\td\tACGTACGTACGTACG',
  'S\tx\tTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  'L\ta\t+\tb\t+\t0M',
  'L\tb\t+\tc\t+\t0M',
  'L\tc\t+\td\t+\t0M',
  'L\ta\t+\tx\t+\t0M',
  'L\tx\t+\tc\t+\t0M',
  'L\ta\t+\tc\t+\t0M',
  'W\tREF\t0\tchr1\t0\t47\t>a>b>c>d',
  'W\tEUR1\t1\tctg1\t0\t75\t>a>x>c>d',
  'W\tEUR1\t2\tctg2\t0\t47\t>a>b>c>d',
  'W\tAFR1\t1\tctg3\t0\t45\t>a>c>d',
].join('\n')

const drawing = async (spec: GraphSpec) => {
  const { graph, layout } = await laidOutGraph(GFA, 'toy', spec)
  return {
    svg: figureSvg(graph, layout, { spec }).replace(
      /<metadata>.*?<\/metadata>/s,
      '',
    ),
    fallbacks: resolveGraphSpec(spec, graph).fallbacks,
  }
}

const ORDERED: GraphSpec = { layout: { mode: 'ordered' } }
const LIFTED: GraphSpec = {
  ...ORDERED,
  walks: [{ name: 'EUR1#1' }, { name: 'AFR1#1' }],
}
const byDepth = { field: 'depth' } as const

type Case = readonly [
  stated: GraphSpec,
  baseline: GraphSpec,
  path: string,
  code: FallbackCode,
]

const CASES: readonly Case[] = [
  [
    { ...ORDERED, tubes: { stat: 'route', arrows: { show: false } } },
    ORDERED,
    'tubes',
    'mode-inapplicable',
  ],
  [
    {
      ...ORDERED,
      nodes: { encoding: { width: { scale: { type: 'linear' } } } },
    },
    ORDERED,
    'nodes.encoding.width',
    'mode-inapplicable',
  ],
  [
    { layout: { mode: 'ordered', engine: 'stress' } },
    ORDERED,
    'layout.engine',
    'engine-inapplicable',
  ],
  [
    { layout: { mode: 'ordered', quality: 4 } },
    ORDERED,
    'layout.quality',
    'engine-inapplicable',
  ],
  [
    { layout: { mode: 'ordered', spread: 'wide' } },
    ORDERED,
    'layout.spread',
    'engine-inapplicable',
  ],
  [
    { layout: { mode: 'ordered', spacing: 3 } },
    ORDERED,
    'layout.spacing',
    'engine-inapplicable',
  ],
  [
    { layout: { mode: 'ordered', separation: 3 } },
    ORDERED,
    'layout.separation',
    'engine-inapplicable',
  ],
  [
    { layout: { engine: 'stress', quality: 4 } },
    { layout: { engine: 'stress' } },
    'layout.quality',
    'engine-inapplicable',
  ],
  [
    { ...ORDERED, sites: { ticks: { show: true } } },
    ORDERED,
    'sites.ticks.show',
    'needs-fold',
  ],
  [
    { ...ORDERED, sites: { encoding: { strokeWidth: { field: 'reaching' } } } },
    ORDERED,
    'sites.encoding',
    'needs-fold',
  ],
  [
    { ...LIFTED, threads: { encoding: { strokeWidth: { value: 3 } } } },
    LIFTED,
    'threads.encoding',
    'needs-fold',
  ],
  [
    {
      ...ORDERED,
      nodes: {
        encoding: { strokeWidth: { value: 3, scale: { range: [1, 9] } } },
      },
    },
    { ...ORDERED, nodes: { encoding: { strokeWidth: { value: 3 } } } },
    'nodes.encoding.strokeWidth.scale',
    'needs-field',
  ],
  [
    {
      layout: { mode: 'anchored' },
      transform: [{ type: 'fold', threshold: 20 }],
      threads: { encoding: { strokeWidth: { value: 20 } } },
    },
    {
      layout: { mode: 'anchored' },
      transform: [{ type: 'fold', threshold: 20 }],
    },
    'threads',
    'needs-walks',
  ],
  [
    { ...ORDERED, facet: { columns: 2 } },
    ORDERED,
    'facet.columns',
    'needs-field',
  ],
  [
    { ...ORDERED, facet: { sort: ['EUR1#1'] } },
    ORDERED,
    'facet.sort',
    'needs-field',
  ],
  [
    { ...ORDERED, facet: { field: 'walk' } },
    ORDERED,
    'facet.field',
    'needs-walks',
  ],
  [
    { ...ORDERED, walks: [{ name: 'EUR1#1' }], facet: { field: 'sample' } },
    { ...ORDERED, walks: [{ name: 'EUR1#1' }] },
    'facet.field',
    'needs-walks',
  ],
  [{ ...ORDERED, rows: { kept: ['EUR1'] } }, ORDERED, 'rows.kept', 'not-shown'],
  [{ ...ORDERED, rows: { sort: 'shared' } }, ORDERED, 'rows.sort', 'not-shown'],
  [
    { ...ORDERED, rows: { ribbons: { show: true } } },
    ORDERED,
    'rows.ribbons.show',
    'not-shown',
  ],
  [
    { ...ORDERED, rows: { blocks: { show: true } } },
    ORDERED,
    'rows.blocks.show',
    'not-shown',
  ],
  [
    {
      ...ORDERED,
      deletions: { show: false, encoding: { strokeWidth: { value: 9 } } },
    },
    { ...ORDERED, deletions: { show: false } },
    'deletions.encoding',
    'not-shown',
  ],
  [
    { ...ORDERED, legend: { show: false, compact: true } },
    { ...ORDERED, legend: { show: false } },
    'legend.compact',
    'not-shown',
  ],
  [
    { ...ORDERED, legend: { show: false, placement: 'overlay' } },
    { ...ORDERED, legend: { show: false } },
    'legend.placement',
    'not-shown',
  ],
  [
    {
      ...ORDERED,
      walks: [{ name: 'EUR1#1' }, { name: 'EUR1#1#ctg1' }],
    },
    { ...ORDERED, walks: [{ name: 'EUR1#1' }] },
    'walks[1].name',
    'walk-repeated',
  ],
  [
    {
      ...ORDERED,
      resolve: { scale: { color: 'shared' } },
      walks: [
        { name: 'EUR1#1' },
        { name: 'AFR1#1', encoding: { color: { value: '#00ff00' } } },
      ],
    },
    { ...LIFTED, resolve: { scale: { color: 'shared' } } },
    'walks[1].encoding.color',
    'color-shared',
  ],
  [
    {
      ...ORDERED,
      walks: [{ name: 'EUR1#1', passes: [{ pass: 0, name: 'copy A' }] }],
    },
    { ...ORDERED, walks: [{ name: 'EUR1#1' }] },
    'walks[0].passes',
    'needs-pass-color',
  ],
  [
    {
      ...ORDERED,
      nodes: {
        encoding: { color: { ...byDepth, scale: { unknown: '#000000' } } },
      },
    },
    { ...ORDERED, nodes: { encoding: { color: byDepth } } },
    'nodes.encoding.color.scale.unknown',
    'needs-ordinal-scale',
  ],
  [
    {
      ...ORDERED,
      links: {
        encoding: { strokeWidth: { ...byDepth, scale: { unknown: 9 } } },
      },
    },
    { ...ORDERED, links: { encoding: { strokeWidth: byDepth } } },
    'links.encoding.strokeWidth.scale.unknown',
    'needs-ordinal-scale',
  ],
]

const HIDDEN_AND_UNLIFTED: readonly Case[] = [
  [
    { ...ORDERED, threads: { mark: 'line' } },
    ORDERED,
    'threads',
    'needs-walks',
  ],
  [
    { ...ORDERED, threads: { reversed: 'step' } },
    ORDERED,
    'threads',
    'needs-walks',
  ],
  [
    { ...ORDERED, axis: { ticks: { show: false, interval: 5 } } },
    { ...ORDERED, axis: { ticks: { show: false } } },
    'axis.ticks.interval',
    'not-shown',
  ],
  [
    {
      ...ORDERED,
      genes: { show: false, encoding: { opacity: { value: 0.4 } } },
    },
    { ...ORDERED, genes: { show: false } },
    'genes.encoding',
    'not-shown',
  ],
  [
    { ...ORDERED, genes: { show: false, copies: 'reference' } },
    { ...ORDERED, genes: { show: false } },
    'genes.copies',
    'not-shown',
  ],
  [
    { ...LIFTED, facet: { field: 'sample', columns: 1 } },
    { ...LIFTED, facet: { field: 'sample' } },
    'facet.columns',
    'needs-field',
  ],
]

const MORE_CASES: readonly Case[] = [
  [
    {
      ...LIFTED,
      nodes: { encoding: { color: { ...byDepth, scale: { reverse: true } } } },
    },
    { ...LIFTED, nodes: { encoding: { color: byDepth } } },
    'nodes.encoding.color.scale',
    'lifted-over',
  ],
  [
    { ...ORDERED, resolve: { scale: { color: 'shared' } } },
    ORDERED,
    'resolve.scale.color',
    'needs-walks',
  ],
  [
    {
      ...ORDERED,
      nodes: {
        encoding: {
          color: { ...byDepth, scale: { type: 'ordinal', domainMid: 3 } },
        },
      },
    },
    {
      ...ORDERED,
      nodes: {
        encoding: { color: { ...byDepth, scale: { type: 'ordinal' } } },
      },
    },
    'nodes.encoding.color.scale.domainMid',
    'scale-unread',
  ],
  [
    {
      ...ORDERED,
      nodes: { encoding: { color: { ...byDepth, scale: { period: 3 } } } },
    },
    { ...ORDERED, nodes: { encoding: { color: byDepth } } },
    'nodes.encoding.color.scale.period',
    'scale-unread',
  ],
  [
    {
      ...ORDERED,
      nodes: {
        encoding: {
          color: {
            ...byDepth,
            scale: { scheme: 'rainbow', period: 3, reverse: true },
          },
        },
      },
    },
    {
      ...ORDERED,
      nodes: {
        encoding: {
          color: { ...byDepth, scale: { scheme: 'rainbow', period: 3 } },
        },
      },
    },
    'nodes.encoding.color.scale.reverse',
    'scale-unread',
  ],
  [
    {
      ...ORDERED,
      nodes: {
        encoding: {
          color: { ...byDepth, scale: { type: 'ordinal', unknown: '#000000' } },
        },
      },
    },
    {
      ...ORDERED,
      nodes: {
        encoding: { color: { ...byDepth, scale: { type: 'ordinal' } } },
      },
    },
    'nodes.encoding.color.scale.unknown',
    'needs-domain',
  ],
  [
    {
      ...ORDERED,
      links: {
        encoding: {
          strokeWidth: { ...byDepth, legend: { title: 'Taken by' } },
        },
      },
    },
    { ...ORDERED, links: { encoding: { strokeWidth: byDepth } } },
    'links.encoding.strokeWidth.legend',
    'key-shared',
  ],
]

test.each([...CASES, ...HIDDEN_AND_UNLIFTED, ...MORE_CASES])(
  '%j draws as %j does, and names %s as %s',
  async (stated, baseline, path, code) => {
    const drawn = await drawing(stated)
    expect(drawn.svg).toBe((await drawing(baseline)).svg)
    expect(drawn.fallbacks).toContainEqual(
      expect.objectContaining({ path, code, level: 'inapplicable' }),
    )
  },
)

test.each([
  [{ ...ORDERED, tubes: { arrows: { show: false } } }],
  [{ layout: { mode: 'ordered', linear: false } }],
  [{ ...ORDERED, rows: { ribbons: { show: false } } }],
  [{ ...LIFTED, facet: { field: 'walk', columns: 2 } }],
  [{ ...ORDERED, rows: { show: true, kept: ['EUR1'], sort: 'shared' } }],
  [{ layout: { engine: 'stress', spread: 'wide' } }],
  [
    {
      ...ORDERED,
      transform: [{ type: 'fold', threshold: 5 }],
      sites: { ticks: { show: true } },
    },
  ],
  [
    {
      ...ORDERED,
      nodes: {
        encoding: {
          color: {
            ...byDepth,
            scale: { type: 'ordinal', domain: [1], unknown: '#000000' },
          },
        },
      },
    },
  ],
] satisfies [GraphSpec][])(
  '%j names nothing inapplicable but a key that asks for what the drawing has no use for',
  async stated => {
    const inapplicable = (await drawing(stated)).fallbacks
      .filter(fallback => fallback.level === 'inapplicable')
      .map(fallback => fallback.path)
    expect(inapplicable).toEqual('tubes' in stated ? ['tubes'] : [])
  },
)

const tubeMap = (spec: GraphSpec) => {
  const graph = transformedGraph(loadGraph(GFA, 'toy'), spec)
  const { spec: resolved, fallbacks } = resolveGraphSpec(spec, graph)
  return {
    drawn: JSON.stringify(tubeMapLayout(graph, resolved)?.tubeMap),
    fallbacks,
  }
}

const TUBES: GraphSpec = { layout: { mode: 'tubemap' } }

test.each([
  [
    { ...TUBES, nodes: { encoding: { strokeWidth: { value: 3 } } } },
    'nodes.encoding.strokeWidth',
  ],
  [{ ...TUBES, paths: { show: true } }, 'paths.show'],
  [
    { ...TUBES, deletions: { encoding: { strokeWidth: { value: 3 } } } },
    'deletions',
  ],
] satisfies [GraphSpec, string][])(
  'a tube map of %j is the tube map without %s, which is named and no longer refused',
  (stated, path) => {
    const drawn = tubeMap(stated)
    expect(drawn.drawn).toBe(tubeMap(TUBES).drawn)
    expect(drawn.fallbacks).toContainEqual(
      expect.objectContaining({
        path,
        code: 'mode-inapplicable',
        level: 'inapplicable',
      }),
    )
  },
)

const ROUTES: GraphSpec = { ...TUBES, tubes: { stat: 'route' } }
const tubesOver = (encoding: object): GraphSpec => ({
  ...ROUTES,
  tubes: { stat: 'route', encoding },
})
const boxesOver = (width: object): GraphSpec => ({
  ...TUBES,
  nodes: { encoding: { width } },
})

test.each([
  [
    tubesOver({ strokeWidth: { scale: { type: 'log', range: [0, 9] } } }),
    tubesOver({ strokeWidth: { scale: { type: 'log' } } }),
    'tubes.encoding.strokeWidth.scale.range',
    'scale-unread',
  ],
  [
    tubesOver({ strokeWidth: { scale: { invalid: 9 } } }),
    ROUTES,
    'tubes.encoding.strokeWidth.scale.invalid',
    'scale-unread',
  ],
  [
    tubesOver({ strokeWidth: { value: 6, scale: { range: [0, 9] } } }),
    tubesOver({ strokeWidth: { value: 6 } }),
    'tubes.encoding.strokeWidth.scale',
    'needs-field',
  ],
  [
    boxesOver({ scale: { range: [0, 9] } }),
    TUBES,
    'nodes.encoding.width.scale.range',
    'scale-unread',
  ],
  [
    tubesOver({ color: { field: 'count', scale: { unknown: '#000000' } } }),
    tubesOver({ color: { field: 'count' } }),
    'tubes.encoding.color.scale.unknown',
    'needs-ordinal-scale',
  ],
  [
    tubesOver({ color: { field: 'sample', scale: { domainMax: 3 } } }),
    tubesOver({ color: { field: 'sample' } }),
    'tubes.encoding.color.scale.domainMax',
    'scale-unread',
  ],
  [
    tubesOver({ color: { field: 'sample', scale: { unknown: '#000000' } } }),
    tubesOver({ color: { field: 'sample' } }),
    'tubes.encoding.color.scale.unknown',
    'needs-domain',
  ],
] satisfies [GraphSpec, GraphSpec, string, FallbackCode][])(
  'a tube map of %j is the tube map of %j, and names %s as %s',
  (stated, baseline, path, code) => {
    const drawn = tubeMap(stated)
    expect(drawn.drawn).toBe(tubeMap(baseline).drawn)
    expect(drawn.fallbacks).toContainEqual(
      expect.objectContaining({ path, code, level: 'inapplicable' }),
    )
  },
)

test('a gene colour with no domain to deal its range over is named once and draws gold, and one whose colours stand without a domain is not', () => {
  const graph = loadGraph(GFA, 'toy')
  const named = (scale?: object) =>
    resolveGraphSpec(
      { genes: { encoding: { color: { field: 'gene_biotype', scale } } } },
      graph,
    )
      .fallbacks.filter(({ path }) => path.startsWith('genes.'))
      .map(({ path, code, drew }) => [path, code, drew])
  const gold = [['genes.encoding.color', 'needs-domain', 'gold outlines']]
  expect(named({ range: ['#111111', '#222222'] })).toEqual(gold)
  expect(named({ type: 'linear', domainMin: 0 })).toEqual(gold)
  expect(named({ domain: ['lncRNA'], range: ['#111111'] })).toEqual([])
  expect(named()).toEqual([])
})

test.each(['walkrows', 'tubemap', 'tubemapref'] as const)(
  'a gene colour is named under %s, which draws every gene in one, and not under a mode that draws it',
  mode => {
    const named = (spec: GraphSpec) =>
      resolveGraphSpec(spec, loadGraph(GFA, 'toy')).fallbacks.flatMap(
        ({ path, code }) => (path.startsWith('genes.') ? [[path, code]] : []),
      )
    const genes = { encoding: { color: { value: '#c00' } } }
    expect(named({ layout: { mode }, genes })).toEqual([
      ['genes.encoding.color', 'mode-inapplicable'],
    ])
    expect(named({ ...ORDERED, genes })).toEqual([])
  },
)

test("a channel of another mode's is named once, and not its scale again", () => {
  expect(
    tubeMap({
      ...TUBES,
      nodes: { encoding: { strokeWidth: { scale: { range: [1, 9] } } } },
    })
      .fallbacks.filter(f => f.level === 'inapplicable')
      .map(f => f.path),
  ).toEqual(['nodes.encoding.strokeWidth'])
})

test('a tube map names none of its own keys, an auto fold included, nor the walks and facet a host draws over it', () => {
  const { fallbacks } = tubeMap({
    ...TUBES,
    tubes: { stat: 'route' },
    nodes: { encoding: { width: { scale: { type: 'identity' } } } },
    transform: [{ type: 'fold', threshold: 5 }],
    walks: [{ name: 'EUR1#1' }],
    facet: { field: 'walk' },
  })
  expect(fallbacks.filter(f => f.level === 'inapplicable')).toEqual([])
  const auto = tubeMap({
    ...TUBES,
    transform: [{ type: 'fold', threshold: 'auto' }],
  })
  expect(auto.fallbacks.filter(f => f.level === 'inapplicable')).toEqual([])
  // nor does the key's text name an auto fold among those under a tube map
  expect(FALLBACK_KINDS['mode-inapplicable']).not.toMatch(/fold|`auto`/)
})

const FOLDED: GraphSpec = {
  ...ORDERED,
  transform: [{ type: 'fold', threshold: 500 }],
}

test('a lightness stated beside a band by reaching is named, since a stepped band pales nothing, and null or an unset lightness is not', () => {
  const named = (spec: GraphSpec) =>
    resolveGraphSpec(spec, transformedGraph(loadGraph(GFA, 'toy'), spec))
      .fallbacks.filter(f => f.code === 'needs-plain-band')
      .map(({ path, level, reason }) => [path, level, reason])
  const stepped = { strokeWidth: { field: 'reaching' } } as const
  expect(
    named({
      ...FOLDED,
      sites: {
        encoding: { ...stepped, lightness: { legend: { title: 'short' } } },
      },
    }),
  ).toEqual([
    [
      'sites.encoding.lightness',
      'inapplicable',
      "pales a band of one width past its shortest haplotypes, and sites.encoding.strokeWidth by 'reaching' steps the band down in width",
    ],
  ])
  expect(named({ ...FOLDED, sites: { encoding: stepped } })).toEqual([])
  expect(
    named({ ...FOLDED, sites: { encoding: { ...stepped, lightness: null } } }),
  ).toEqual([])
  expect(
    named({
      ...FOLDED,
      sites: { encoding: { lightness: { legend: { title: 'short' } } } },
    }),
  ).toEqual([])
})

test('under walkrows, where the rows are the drawing, no rows key is named for want of rows.show, and a row kept that no walk bears is', () => {
  const spec: GraphSpec = {
    layout: { mode: 'walkrows' },
    rows: {
      kept: ['EUR1', 'NOPE'],
      sort: 'shared',
      ribbons: { show: true },
      blocks: { show: true },
    },
  }
  const { fallbacks } = resolveGraphSpec(spec, loadGraph(GFA, 'toy'))
  expect(fallbacks.map(f => f.code)).not.toContain('not-shown')
  expect(
    fallbacks.filter(f => f.path.startsWith('rows')).map(f => [f.path, f.code]),
  ).toEqual([['rows.kept[1]', 'haplotype-unmatched']])
})

test('a scale over a channel that draws one value, stated or a default a host laid under it, says the channel has no field to map and names the value drawn', () => {
  const scale = { type: 'log' } as const
  const { fallbacks } = resolveGraphSpec(
    { nodes: { encoding: { strokeWidth: { value: 12, scale } } } },
    loadGraph(GFA, 'toy'),
  )
  expect(fallbacks.filter(f => f.code === 'needs-field')).toEqual([
    {
      path: 'nodes.encoding.strokeWidth.scale',
      code: 'needs-field',
      level: 'inapplicable',
      stated: scale,
      drew: { value: 12 },
      reason:
        'maps a field, and nodes.encoding.strokeWidth has none to map: it draws every mark at the one value 12',
    },
  ])
})

test('a key drawn as something else says what: a threshold scale with no cuts one class, a log scale over progress one colour, a mode that cannot lay the graph out force', () => {
  const walked = loadGraph(GFA, 'toy')
  const named = (spec: GraphSpec, graph = walked) =>
    resolveGraphSpec(spec, graph)
      .fallbacks.filter(f => f.drew !== null && f.level !== 'default')
      .map(({ path, code, level, drew }) => [path, code, level, drew])
  expect(
    named({
      nodes: {
        encoding: { color: { ...byDepth, scale: { type: 'threshold' } } },
      },
    }),
  ).toEqual([
    ['nodes.encoding.color.scale', 'needs-domain', 'inapplicable', 'one class'],
  ])
  expect(
    named({
      walks: [
        {
          name: 'EUR1#1',
          encoding: { color: { field: 'progress', scale: { type: 'log' } } },
        },
      ],
    }),
  ).toEqual([
    [
      'walks[0].encoding.color.scale',
      'log-from-zero',
      'unhonoured',
      'one colour',
    ],
  ])
  expect(
    named(
      { layout: { mode: 'anchored' } },
      loadGraph('S\ta\tACGT\nS\tb\tAC\nL\ta\t+\tb\t+\t0M', 'bare'),
    ),
  ).toEqual([['layout.mode', 'mode-unavailable', 'unhonoured', 'force']])
})
