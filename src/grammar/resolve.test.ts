import { readFileSync } from 'node:fs'

import { transformedGraph } from '../graphTransform'
import { MIN_WALKS_PX, THREAD_CONTIG_THICKNESS } from '../nodeWidths'
import { loadGraph } from '../pipeline'
import { maxOf } from '../util/minMax'
import { LINK_PX, NODE_PX, nodeThickness, widthAt } from './channels'
import { readGraphSpec } from './read'
import {
  OFF_REFERENCE_COLOR,
  resolveGraphSpec,
  walkLayerOf,
  walkSpecOf,
} from './resolve'
import { UNIFORM_COLOR, compileColorScale, compileWidthScale } from './scale'

import type { Graph } from '../types'
import type { WalkLayer } from '../walkEncoding'
import type { GraphSpec, ResolvedGraphSpec, WalkSpec } from './spec'

const hbb = loadGraph(readFileSync('test_data/hprc_hbb.gfa', 'utf8'), 'hbb', {
  referencePath: 'GRCh38',
})

const unanchored: Graph = {
  name: 'plain',
  nodes: [
    { id: 'a+', name: 'a', length: 10, depth: 2 },
    { id: 'b+', name: 'b', length: 20, depth: 4 },
  ],
  edges: [{ from: 'a+', to: 'b+' }],
}

const withPlaceholder: Graph = {
  ...hbb,
  nodes: [
    ...hbb.nodes,
    { id: 'p+', name: 'p', length: 100, depth: 0, placeholder: true },
  ],
}

const resolved = (spec: GraphSpec, graph: Graph) =>
  resolveGraphSpec(spec, graph)

test('an unset colour is by position on an anchored graph, named', () => {
  const { spec, fallbacks } = resolved({}, hbb)
  expect(spec.nodes?.encoding?.color).toMatchObject({
    field: 'position',
    scale: { type: 'linear', scheme: 'rainbow', invalid: OFF_REFERENCE_COLOR },
  })
  expect(fallbacks.map(f => f.path)).toContain('nodes.encoding.color')
})

test('an unset colour is one colour on a graph with no anchor', () => {
  expect(resolved({}, unanchored).spec.nodes?.encoding?.color).toEqual({
    value: UNIFORM_COLOR,
  })
})

test('a position domain is the region the cut was made for', () => {
  const { spec } = resolved(
    { data: { region: 'chr11:5,225,000-5,229,000' } },
    hbb,
  )
  expect(spec.nodes?.encoding?.color?.scale).toMatchObject({
    domainMin: 5225000,
    domainMax: 5229000,
  })
})

test('a stated domain stays as stated', () => {
  const { spec } = resolved(
    {
      nodes: {
        encoding: {
          color: { field: 'position', scale: { domainMin: 1, domainMax: 2 } },
        },
      },
    },
    hbb,
  )
  expect(spec.nodes?.encoding?.color?.scale).toMatchObject({
    domainMin: 1,
    domainMax: 2,
  })
})

const zeroDepth: Graph = {
  name: 'unwalked',
  nodes: [
    { id: 'a+', name: 'a', length: 10, depth: 0 },
    { id: 'b+', name: 'b', length: 20, depth: 3 },
    { id: 'c+', name: 'c', length: 30, depth: 12 },
  ],
  edges: [
    { from: 'a+', to: 'b+' },
    { from: 'b+', to: 'c+' },
  ],
}

const LINKS_BY_WALKS: GraphSpec = {
  links: {
    encoding: { strokeWidth: { field: 'depth', scale: { type: 'linear' } } },
  },
}

test("a log scale's measured domain starts at the least value above zero, where it started at 0 and every width was NaN", () => {
  const byLog = { field: 'depth', scale: { type: 'log' } } as const
  const { spec } = resolved(
    {
      nodes: {
        encoding: { color: byLog, strokeWidth: byLog, opacity: byLog },
      },
      links: {
        encoding: {
          color: { field: 'skipped', scale: { type: 'log' } },
          strokeWidth: { field: 'skipped', scale: { type: 'log' } },
          opacity: { field: 'skipped', scale: { type: 'log' } },
        },
      },
      deletions: { encoding: { strokeWidth: byLog } },
    },
    zeroDepth,
  )
  const nodes = spec.nodes?.encoding
  const links = spec.links?.encoding
  expect(nodes?.color?.scale).toMatchObject({ domainMin: 3, domainMax: 12 })
  expect(nodes?.strokeWidth?.scale).toMatchObject({ domainMin: 3 })
  expect(nodes?.opacity?.scale).toMatchObject({ domainMin: 3 })
  for (const scale of [
    links?.color?.scale,
    links?.strokeWidth?.scale,
    links?.opacity?.scale,
    spec.deletions?.encoding?.strokeWidth?.scale,
  ]) {
    expect(scale?.domainMin).toBeGreaterThan(0)
  }
  const px = compileWidthScale(nodes?.strokeWidth?.scale)
  expect([0, 3, 12].map(depth => px(depth))).toEqual([0.5, MIN_WALKS_PX, 6])
  const linkColor = compileColorScale(links?.color?.scale)
  expect(Number.isFinite(linkColor(0))).toBe(true)
})

test('a log scale keeps the domain it states', () => {
  const { spec } = resolved(
    {
      nodes: {
        encoding: {
          strokeWidth: {
            field: 'depth',
            scale: { type: 'log', domainMin: 2, domainMax: 50 },
          },
        },
      },
    },
    zeroDepth,
  )
  expect(spec.nodes?.encoding?.strokeWidth?.scale).toMatchObject({
    domainMin: 2,
    domainMax: 50,
  })
})

test('widths by walks in a graph without walks are by depth, named', () => {
  const { spec, fallbacks } = resolved(LINKS_BY_WALKS, unanchored)
  expect(spec.nodes?.encoding?.strokeWidth?.scale?.type).toBe('sqrt')
  expect(spec.links?.encoding?.strokeWidth).toEqual({ value: LINK_PX })
  expect(fallbacks.map(f => f.path)).toEqual([
    'nodes.encoding.color',
    'nodes.encoding.strokeWidth',
    'links.encoding.strokeWidth',
  ])
})

test('a thread width stating a scale alone is by count, on that scale', () => {
  const fold: GraphSpec = { transform: [{ type: 'fold', threshold: 1000 }] }
  const folded = transformedGraph(hbb, fold)
  const threads = (
    strokeWidth: NonNullable<
      NonNullable<GraphSpec['threads']>['encoding']
    >['strokeWidth'],
  ) =>
    resolved({ ...fold, threads: { encoding: { strokeWidth } } }, folded).spec
      .threads?.encoding?.strokeWidth
  expect(threads({ scale: { type: 'linear', range: [2, 30] } })).toEqual(
    threads({ field: 'count', scale: { type: 'linear', range: [2, 30] } }),
  )
  expect(threads({ value: 4 })).toEqual({ value: 4 })
})

test('a spec folding walks to threads draws its nodes up to 7 px where it states no width, folded or zoomed in past the fold, and a refused fold 6 px', () => {
  const fold: GraphSpec = { transform: [{ type: 'fold', threshold: 1000 }] }
  const folded = transformedGraph(hbb, fold)
  expect(folded.threadFold).toBeDefined()
  expect(THREAD_CONTIG_THICKNESS).toBe(7)
  const range = (spec: GraphSpec, graph: Graph) =>
    resolved(spec, graph).spec.nodes?.encoding?.strokeWidth?.scale?.range
  expect(range(fold, folded)).toEqual([MIN_WALKS_PX, THREAD_CONTIG_THICKNESS])
  expect(range({}, hbb)).toEqual([MIN_WALKS_PX, NODE_PX])
  expect(range(fold, hbb)).toEqual([MIN_WALKS_PX, THREAD_CONTIG_THICKNESS])
  const tagged = { ...hbb, depthStated: true }
  expect(range(fold, tagged)).toEqual(range({}, tagged))
  expect(range(fold, { ...hbb, foldRefusal: 'it carries reads' })).toEqual([
    MIN_WALKS_PX,
    NODE_PX,
  ])
  expect(
    range(
      {
        ...fold,
        nodes: {
          encoding: {
            strokeWidth: { field: 'depth', scale: { type: 'linear' } },
          },
        },
      },
      folded,
    ),
  ).toEqual([MIN_WALKS_PX, NODE_PX])
  expect(
    resolved(fold, unanchored).spec.nodes?.encoding?.strokeWidth?.scale?.type,
  ).toBe('sqrt')
})

test('widths are one width where placeholders hide passes, named', () => {
  const { spec, fallbacks } = resolved(LINKS_BY_WALKS, withPlaceholder)
  expect(spec.nodes?.encoding?.strokeWidth).toEqual({ value: 6 })
  expect(spec.links?.encoding?.strokeWidth).toEqual({ value: LINK_PX })
  expect(fallbacks.map(f => f.reason)).toContain(
    'one width: some haplotypes are length only here',
  )
})

test('every link is one width by default, half a node of one haplotype, and a scale of its own for links is then named as doing nothing', () => {
  const { spec, fallbacks } = resolved(
    { resolve: { scale: { strokeWidth: 'independent' } } },
    hbb,
  )
  expect(spec.links?.encoding?.strokeWidth).toEqual({ value: LINK_PX })
  expect(LINK_PX).toBe(MIN_WALKS_PX / 2)
  expect(
    fallbacks
      .filter(f => f.level === 'inapplicable')
      .map(({ path, code }) => [path, code]),
  ).toEqual([['resolve.scale.strokeWidth', 'needs-field']])
})

test('links by walks share the nodes’ width scale unless resolve keeps them apart', () => {
  const shared = resolved(LINKS_BY_WALKS, hbb).spec
  expect(shared.links?.encoding?.strokeWidth?.scale).toEqual(
    shared.nodes?.encoding?.strokeWidth?.scale,
  )
  const apart = resolved(
    {
      ...LINKS_BY_WALKS,
      resolve: { scale: { strokeWidth: 'independent' } },
    },
    hbb,
  ).spec
  expect(apart.links?.encoding?.strokeWidth?.scale?.domainMax).toBe(
    Math.max(1, maxOf(hbb.edges.map(e => e.pathIds?.length ?? 0))),
  )
})

test('sites widened by reaching are one width where nodes count no haplotypes', () => {
  const { spec, fallbacks } = resolved(
    {
      nodes: { encoding: { strokeWidth: { value: 4 } } },
      sites: { encoding: { strokeWidth: { field: 'reaching' } } },
    },
    hbb,
  )
  expect(spec.sites?.encoding?.strokeWidth).toEqual({ field: 'haplotypes' })
  expect(fallbacks.map(f => f.path)).toContain('sites.encoding.strokeWidth')
})

test("a tube map's nodes are boxes, as long as their width says", () => {
  const { spec } = resolved({ layout: { mode: 'tubemap' } }, hbb)
  expect(spec.nodes?.encoding?.strokeWidth).toBeUndefined()
  expect(spec.nodes?.encoding?.width).toEqual({
    field: 'length',
    scale: { type: 'log' },
  })
})

test('one walk alone shades along itself, walks together take a family each', () => {
  const [reference, a, b] = hbb.paths!.map(p => p.name)
  const alone = resolved({ walks: [{ name: a! }] }, hbb).spec.walks
  expect(alone?.[0]?.encoding?.color).toEqual({
    field: 'progress',
    scale: {
      domainMin: 0,
      domainMax: 1,
      type: 'linear',
      scheme: { name: 'blue', extent: [0, 1] },
    },
  })
  const together = resolved(
    { walks: [{ name: a! }, { name: b! }, { name: reference! }] },
    hbb,
  ).spec.walks
  expect(
    together?.map(w => {
      const scheme = w.encoding?.color?.scale?.scheme
      return typeof scheme === 'object' ? scheme.name : scheme
    }),
  ).toEqual(['blue', 'red', 'grey'])
  expect(together?.map(w => w.encoding?.color?.field)).toEqual([
    'walk',
    'walk',
    'walk',
  ])
})

test('a walk stating its own colour keeps it', () => {
  const [, a] = hbb.paths!.map(p => p.name)
  expect(
    resolved(
      { walks: [{ name: a!, encoding: { color: { value: '#2a9fd0' } } }] },
      hbb,
    ).spec.walks?.[0]?.encoding?.color,
  ).toEqual({ value: '#2a9fd0' })
})

test('a walk the graph does not hold is left as stated', () => {
  expect(
    resolved({ walks: [{ name: 'nowhere#1#x' }] }, hbb).spec.walks,
  ).toEqual([{ name: 'nowhere#1#x' }])
})

const walkSpecs: WalkSpec[] = [
  { name: 'GRCh38#0#chr6' },
  {
    name: 'HG00133#1#CM090050.1',
    encoding: { color: { field: 'progress', scale: { scheme: 'purple' } } },
  },
  // a host's round trip to layers keeps every key of the scale and the key's
  // title, where it kept the scheme alone
  {
    name: 'HG00097#1#CM089969.1',
    encoding: {
      color: {
        field: 'progress',
        scale: {
          scheme: 'orange',
          domainMin: 0.25,
          domainMax: 0.75,
          reverse: true,
          invalid: '#e66101',
        },
        legend: { title: 'along HG00097' },
      },
    },
  },
  { name: 'a', encoding: { color: { field: 'position' } } },
  { name: 'b', encoding: { color: { field: 'pass' } } },
  { name: 'c', encoding: { color: { value: '#d62728' } } },
  {
    name: 'd',
    passes: [
      { start: 1, end: 9, name: 'first' },
      { start: 9, end: 20, name: 'second' },
    ],
  },
  { name: 'e', passes: [{ start: 1, end: 9 }] },
  {
    name: 'f',
    passes: [
      { pass: 0, name: 'first' },
      { pass: 2, name: 'third' },
    ],
  },
]

test.each(walkSpecs.map(walk => [walk.name, walk] as const))(
  '- walks[] %s reads, and comes back from its walk layer as it was',
  (_name, walk) => {
    expect(readGraphSpec({ walks: [walk] }).problems).toBeUndefined()
    expect(walkSpecOf(walkLayerOf(walk))).toEqual(walk)
  },
)

test('a walk layer maps reference to position, and its scheme under scale', () => {
  const layer: WalkLayer = {
    walk: 'w',
    color: { field: 'reference', scheme: 'blue' },
    passes: [{ start: 0, end: 5 }],
    passNames: ['one'],
  }
  expect(walkSpecOf(layer)).toEqual({
    name: 'w',
    encoding: { color: { field: 'position', scale: { scheme: 'blue' } } },
    passes: [{ start: 0, end: 5, name: 'one' }],
  })
  expect(walkLayerOf(walkSpecOf(layer))).toEqual(layer)
})

test("a walk named by a PanSN prefix at a '#' takes the one walk it begins, and a prefix several walks begin, or none, is left as stated and named", () => {
  const full = hbb.paths!.find(p => p.name.startsWith('HG00097#'))!.name
  for (const name of ['HG00097#1', 'HG00097']) {
    const { spec, fallbacks } = resolved({ walks: [{ name }] }, hbb)
    expect(spec.walks?.[0]?.name).toBe(full)
    expect(fallbacks.map(f => f.path)).not.toContain('walks[0].name')
  }
  expect(
    resolved({ walks: [{ name: 'HG0009' }] }, hbb).spec.walks?.[0]?.name,
  ).toBe('HG0009')
  const twice = loadGraph(
    ['S\ta\tA', 'W\ts\t1\tc\t0\t1\t>a', 'W\ts\t2\tc\t0\t1\t>a'].join('\n'),
    'twice',
  )
  const { spec, fallbacks } = resolved(
    { walks: [{ name: 's#1' }, { name: 's' }, { name: 't' }] },
    twice,
  )
  expect(spec.walks?.map(w => w.name)).toEqual(['s#1#c', 's', 't'])
  expect(fallbacks.filter(f => f.path.startsWith('walks'))).toEqual([
    {
      path: 'walks[1].name',
      code: 'walk-ambiguous',
      level: 'unhonoured',
      stated: 's',
      drew: null,
      reason: 'begins 2 walks, s#1#c, s#2#c: none lifted; name one in full',
    },
    {
      path: 'walks[2].name',
      code: 'walk-unmatched',
      level: 'unhonoured',
      stated: 't',
      drew: null,
      reason: 'names no walk in the graph: not lifted',
    },
  ])
})

test('a colour stating only a scale is unset, by position on an anchored graph over the domain it states, and one colour on a graph with no anchor', () => {
  const scale = { domainMin: 5225500, domainMax: 5226000 }
  const { spec, fallbacks } = resolved(
    { nodes: { encoding: { color: { scale } } } },
    hbb,
  )
  expect(spec.nodes?.encoding?.color).toMatchObject({
    field: 'position',
    scale: { ...scale, type: 'linear', scheme: 'rainbow' },
  })
  expect(fallbacks.map(f => f.path)).toContain('nodes.encoding.color')
  expect(
    resolved({ nodes: { encoding: { color: { scale } } } }, unanchored).spec
      .nodes?.encoding?.color,
  ).toEqual({ value: UNIFORM_COLOR })
})

test.each([
  { field: 'frequency' },
  { field: 'depth', scale: { type: 'sqrt' } },
  { field: 'depth', scale: { type: 'linear' } },
  { field: 'length' },
] as const)(
  'a width by $field stated at a thickness runs over the range the resolver gives it there, and reads that thickness back',
  channel => {
    const stated = widthAt(channel, NODE_PX)
    expect(
      resolved({ nodes: { encoding: { strokeWidth: channel } } }, hbb).spec
        .nodes?.encoding?.strokeWidth?.scale?.range,
    ).toEqual(stated.scale?.range)
    expect(nodeThickness(widthAt(channel, 9))).toBeCloseTo(9)
    expect(widthAt({}, 9)).toEqual({ value: 9 })
  },
)

test('paths shown are coloured only where a drawing can tell them apart: past MAX_PATH_COLORS, or with none, the resolver turns paths.show off and names why', () => {
  const few: Graph = {
    ...unanchored,
    paths: [{ name: 'p', nodeIds: ['a+', 'b+'] }],
  }
  expect(resolved({ paths: { show: true } }, few).spec.paths).toEqual({
    show: true,
  })
  const crowded: Graph = {
    ...unanchored,
    paths: Array.from({ length: 20 }, (_, i) => ({
      name: `p${i}`,
      nodeIds: ['a+', 'b+'],
    })),
  }
  const many = resolved({ paths: { show: true } }, crowded)
  expect(many.spec.paths).toEqual({ show: false })
  expect(many.fallbacks).toContainEqual({
    path: 'paths.show',
    code: 'paths-uncoloured',
    level: 'unhonoured',
    stated: true,
    drew: false,
    reason: '20 paths are past the 16 colours a drawing can tell apart',
  })
  const none = resolved({ paths: { show: true } }, unanchored)
  expect(none.spec.paths).toEqual({ show: false })
})

test("a lifted walk's stated scale type, domain and scheme extent, and its legend, outlast the colour the resolver fills", () => {
  const [, walk] =
    resolved(
      {
        walks: [
          { name: 'GRCh38#0#chr11' },
          {
            name: 'HG00097#1',
            encoding: {
              color: {
                field: 'progress',
                scale: {
                  type: 'log',
                  domainMax: 0.5,
                  scheme: { name: 'red', extent: [0.1, 0.4] },
                },
                legend: { title: 'Along HG00097' },
              },
            },
          },
        ],
      },
      hbb,
    ).spec.walks ?? []
  expect(walk?.encoding?.color).toMatchObject({
    scale: {
      type: 'log',
      domainMax: 0.5,
      scheme: { name: 'red', extent: [0.1, 0.4] },
    },
    legend: { title: 'Along HG00097' },
  })
})

// a 5 kb insertion h takes for b, on a graph placed by SN tags or by its walks
const anchoredBy = (tags: boolean) =>
  [
    `S\ta\t*\tLN:i:100${tags ? '\tSN:Z:ref#0#chr1\tSO:i:0\tSR:i:0' : ''}`,
    `S\tb\t*\tLN:i:200${tags ? '\tSN:Z:ref#0#chr1\tSO:i:100\tSR:i:0' : ''}`,
    `S\tc\t*\tLN:i:300${tags ? '\tSN:Z:ref#0#chr1\tSO:i:300\tSR:i:0' : ''}`,
    `S\tx\t*\tLN:i:5000${tags ? '\tSN:Z:h#1#ctg\tSO:i:100\tSR:i:1' : ''}`,
    'L\ta\t+\tb\t+\t0M',
    'L\tb\t+\tc\t+\t0M',
    'L\ta\t+\tx\t+\t0M',
    'L\tx\t+\tc\t+\t0M',
    'W\tref\t0\tchr1\t0\t600\t>a>b>c',
    'W\th\t1\tctg\t0\t5400\t>a>x>c',
  ].join('\n')

const anchorFallbacks = (tags: boolean, spec: GraphSpec) =>
  resolved(
    spec,
    loadGraph(anchoredBy(tags), 'anchored', {
      referencePath: spec.data?.reference,
    }),
  ).fallbacks.filter(
    fallback =>
      fallback.path === 'data.reference' || fallback.path === 'layout.along',
  )

test('a reference or a layout walk the graph is not drawn along is named, with the walk it is', () => {
  expect(
    anchorFallbacks(false, {
      data: { reference: 'nobody' },
      layout: { along: 'noone' },
    }),
  ).toEqual([
    {
      path: 'data.reference',
      code: 'walk-unmatched',
      level: 'unhonoured',
      stated: 'nobody',
      drew: 'ref#0#chr1',
      reason: 'names no walk in the graph: drawn along ref#0#chr1',
    },
    {
      path: 'layout.along',
      code: 'walk-unmatched',
      level: 'unhonoured',
      stated: 'noone',
      drew: 'ref#0#chr1',
      reason: 'names no walk in the graph: laid out along ref#0#chr1',
    },
  ])
  expect(
    anchorFallbacks(true, {
      data: { reference: 'h#1#ctg' },
      layout: { along: 'h' },
    }),
  ).toMatchObject([
    {
      path: 'data.reference',
      code: 'anchored-by-tags',
      level: 'unhonoured',
      stated: 'h#1#ctg',
      drew: 'ref#0#chr1',
      reason:
        "is not the walk the graph's SN tags place its segments on: drawn along ref#0#chr1",
    },
    {
      path: 'layout.along',
      code: 'anchored-by-tags',
      level: 'unhonoured',
      stated: 'h',
      drew: 'ref#0#chr1',
      reason:
        "is not the walk the graph's SN tags place its segments on: laid out along ref#0#chr1",
    },
  ])
})

test.each([
  [false, { data: { reference: 'h' }, layout: { along: 'ref#0#chr1' } }],
  [false, { data: { reference: 'h#1#ctg' }, layout: { along: 'h' } }],
  [true, { data: { reference: 'ref' }, layout: { along: 'ref#0' } }],
  [true, { data: { reference: 'GRCh38' } }],
])(
  'a reference and a layout walk the graph lies along, and an assembly named for a graph placed by its tags, are not (tags %s, %j)',
  (tags, spec) => {
    expect(anchorFallbacks(tags, spec)).toEqual([])
  },
)

test("a node width stating only a scale keeps depth and widens: the walks' widths over the range it states, where every node drew at the range's top", () => {
  const stated = resolved(
    { nodes: { encoding: { strokeWidth: { scale: { range: [1, 10] } } } } },
    hbb,
  )
  const unset = resolved({}, hbb)
  expect(stated.spec.nodes?.encoding?.strokeWidth).toEqual({
    ...unset.spec.nodes?.encoding?.strokeWidth,
    scale: {
      ...unset.spec.nodes?.encoding?.strokeWidth?.scale,
      range: [1, 10],
    },
  })
  expect(stated.spec.nodes?.encoding?.strokeWidth?.field).toBe('depth')
  const widthOf = (spec: ResolvedGraphSpec) =>
    compileWidthScale(spec.nodes?.encoding?.strokeWidth?.scale)
  const most = maxOf(hbb.nodes.map(node => node.depth))
  expect(widthOf(unset.spec)(most)).toBe(6)
  expect(widthOf(stated.spec)(most)).toBe(10)
  expect(widthOf(stated.spec)(1)).toBeLessThan(widthOf(stated.spec)(most))
  expect(stated.fallbacks.filter(f => f.level !== 'default')).toEqual([])
})

test("a node opacity and a thread width stating only a scale keep their default's field, and a link width stating one is by the walks that take it", () => {
  const { spec } = resolved(
    {
      links: { encoding: { strokeWidth: { scale: { range: [1, 3] } } } },
      nodes: { encoding: { opacity: { scale: { range: [0.6, 1] } } } },
      threads: { encoding: { strokeWidth: { scale: { range: [4, 8] } } } },
    },
    hbb,
  )
  expect(spec.links?.encoding?.strokeWidth).toMatchObject({
    field: 'depth',
    scale: { type: 'linear', range: [1, 3] },
  })
  expect(spec.nodes?.encoding?.opacity).toMatchObject({
    field: 'lifted',
    scale: { range: [0.6, 1] },
  })
  expect(spec.threads?.encoding?.strokeWidth).toMatchObject({
    field: 'count',
    scale: { type: 'log', range: [4, 8] },
  })
})

test('a scale on a channel that maps no field is named: one with no field unset, one stating a value, and a node colour on a graph with no anchor', () => {
  const scale = { domainMin: 0, domainMax: 9 }
  const { fallbacks } = resolved(
    {
      links: { encoding: { color: { scale: { scheme: 'length' } } } },
      deletions: { encoding: { strokeWidth: { scale: { range: [2, 5] } } } },
      nodes: {
        encoding: {
          color: { scale },
          strokeWidth: { value: 4, scale: { range: [1, 10] } },
        },
      },
    },
    unanchored,
  )
  expect(
    fallbacks
      .filter(f => f.code === 'needs-field')
      .map(({ path, level, reason, drew }) => [path, level, reason, drew]),
  ).toEqual([
    [
      'nodes.encoding.strokeWidth.scale',
      'inapplicable',
      'maps a field, and nodes.encoding.strokeWidth has none to map: it draws every mark at the one value 4',
      { value: 4 },
    ],
    [
      'nodes.encoding.color.scale',
      'inapplicable',
      'maps a field, and nodes.encoding.color has none to map: it draws every mark at the one value "#3498db"',
      { value: '#3498db' },
    ],
    ...['links.encoding.color', 'deletions.encoding.strokeWidth'].map(
      channel => [
        `${channel}.scale`,
        'inapplicable',
        `maps a field, and ${channel} has none to map: none is stated and none is its default`,
        null,
      ],
    ),
  ])
  expect(
    resolved({ nodes: { encoding: { color: { scale } } } }, hbb).fallbacks.map(
      f => f.code,
    ),
  ).not.toContain('needs-field')
})

test('a node opacity of null fades nothing, a lift included, and stays null as resolved', () => {
  const lifted = { walks: [{ name: hbb.paths![1]!.name }] }
  expect(resolved(lifted, hbb).spec.nodes?.encoding?.opacity).toMatchObject({
    field: 'lifted',
    scale: { range: [0.3, 1] },
  })
  const off = resolved(
    { ...lifted, nodes: { encoding: { opacity: null } } },
    hbb,
  )
  expect(off.spec.nodes?.encoding?.opacity).toBeNull()
  expect(off.fallbacks.filter(f => f.level !== 'default')).toEqual([])
})

test('a spec colours 300,000 nodes by a field', () => {
  const nodes = Array.from({ length: 300_000 }, (_, i) => ({
    id: `${i}+`,
    name: `${i}`,
    length: 1,
    depth: i,
  }))
  const many: Graph = { name: 'many', nodes, edges: [] }
  expect(
    resolved({ nodes: { encoding: { color: { field: 'depth' } } } }, many).spec
      .nodes?.encoding?.color,
  ).toMatchObject({ field: 'depth' })
})
