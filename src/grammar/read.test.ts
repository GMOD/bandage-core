import { readGraphSpec, requirementOf, specPaths } from './read'
import {
  GRAPH_SPEC_SCHEMA,
  LAYOUT_TABLES,
  LINK_COLOR_FIELDS,
  LINK_FIELDS,
  LINK_NUMBER_FIELDS,
  NODE_COLOR_FIELDS,
  NODE_FIELDS,
  NODE_NUMBER_FIELDS,
  NODE_WIDTH_FIELDS,
  unabridgedOf,
} from './spec'

const shape = {
  width: 1600,
  height: 800,
  data: {
    url: 'https://example.org/hprc.GRCh38.walks.gz',
    format: { type: 'walks' },
    region: 'chr6:160,614,798-160,647,758',
    reference: 'GRCh38#0#chr6',
    haplotypes: ['HG00097', 'HG00133#2'],
    unabridged: ['HG00133#2#CM090050.1'],
    context: 2000,
    hops: 2,
    links: 'walked',
    resolution: 'coarse',
    frequencies: { s12: 0.4 },
    samples: { url: 'https://example.org/samples.tsv' },
    limits: { nodes: 20000, bp: 5000000 },
  },
  transform: [
    {
      type: 'fold',
      threshold: 'auto',
      sites: [{ leaves: 160620100, rejoins: 160631900 }],
    },
    { type: 'merge' },
    { type: 'unstrand' },
  ],
  layout: {
    mode: 'force',
    engine: 'fmmm',
    quality: 2,
    spread: 'auto',
    spacing: 1,
    separation: 1,
    along: 'GRCh38#0#chr6',
    linear: false,
  },
  resolve: { scale: { strokeWidth: 'shared', color: 'independent' } },
  nodes: {
    encoding: {
      color: {
        field: 'position',
        scale: {
          scheme: 'rainbow',
          domainMin: 160614798,
          domainMax: 160647758,
          invalid: '#333333',
        },
      },
      strokeWidth: { field: 'depth', scale: { type: 'linear', range: [1, 6] } },
      opacity: { field: 'lifted', scale: { range: [0.3, 1] } },
    },
  },
  links: {
    show: true,
    encoding: {
      color: { field: 'skipped' },
      strokeWidth: { field: 'depth' },
      opacity: { field: 'depth' },
    },
  },
  deletions: { show: true, encoding: { strokeWidth: { value: 4 } } },
  bubbles: { show: false },
  paths: { show: false },
  ends: { show: true },
  strip: { show: true },
  axis: { show: true },
  genes: {
    show: true,
    data: { url: 'genes.gff3.gz', index: 'genes.gff3.gz.tbi', names: ['LPA'] },
  },
  repeats: { data: { track: 'rmsk' }, key: 'KIV-2' },
  sites: {
    small: { show: false },
    encoding: {
      strokeWidth: { field: 'reaching' },
      lightness: { field: 'reaching' },
    },
    ticks: { show: true },
  },
  threads: {
    encoding: { strokeWidth: { field: 'count', scale: { type: 'log' } } },
  },
  tubes: {
    stat: 'route',
    sort: 'route',
    encoding: {
      color: { field: 'superpopulation' },
      strokeWidth: { field: 'count' },
    },
  },
  walks: [
    { name: 'GRCh38#0#chr6' },
    {
      name: 'HG00133#1#CM090050.1',
      encoding: {
        color: { field: 'progress', scale: { scheme: 'purple' } },
      },
    },
  ],
  rows: {
    show: true,
    kept: ['HG00097'],
    sort: 'shared',
    ribbons: { show: false },
    blocks: { show: false },
  },
  labels: {
    lengths: { show: true },
    repeats: { show: true },
    haplotypes: { show: false },
    loops: { show: true },
    reference: { field: 'assembly' },
  },
  facet: { field: 'walk', columns: 2, sort: ['GRCh38#0#chr6'] },
  legend: { show: true, placement: 'column', compact: false, counts: true },
  hover: 'nodes',
  frame: 'cut',
  extent: 'fetched',
}

const problemsOf = (value: unknown) => readGraphSpec(value).problems ?? []

test("the note's whole shape reads as it is written", () => {
  expect(readGraphSpec(shape)).toEqual({ spec: shape })
})

test('an empty spec reads, every key taking its default', () => {
  expect(readGraphSpec({})).toEqual({ spec: {} })
})

test('a spec that is no object is refused', () => {
  expect(problemsOf('force')).toEqual([
    { path: '', message: 'takes an object, not "force"' },
  ])
})

test('a key the grammar does not have is refused, never read as unset', () => {
  expect(problemsOf({ nodes: { encoding: { colour: {} } } })).toEqual([
    {
      path: 'nodes.encoding.colour',
      message:
        'is no key here: nodes.encoding takes color, strokeWidth, width, opacity',
    },
  ])
})

test('a value outside its table is refused', () => {
  expect(problemsOf({ layout: { mode: 'circle' } })[0]?.path).toBe(
    'layout.mode',
  )
  expect(problemsOf({ hover: 'all' })[0]?.path).toBe('hover')
  expect(
    problemsOf({ nodes: { encoding: { color: { field: 'colour' } } } })[0]
      ?.path,
  ).toBe('nodes.encoding.color.field')
  expect(
    problemsOf({
      nodes: { encoding: { color: { scale: { scheme: 'viridis' } } } },
    })[0]?.path,
  ).toBe('nodes.encoding.color.scale.scheme')
})

test.each([
  [{ colorScheme: 'rainbow' }, 'colorScheme'],
  [{ lineEnds: 'stop' }, 'lineEnds'],
  [{ gfa: 'a.gfa' }, 'gfa'],
  [{ haps: ['HG00097'] }, 'haps'],
  [{ tubeMapRoutes: 'bundled' }, 'tubeMapRoutes'],
  [{ showPerf: true }, 'showPerf'],
  [{ genes: { file: 'g.gff' } }, 'genes.file'],
  [{ walks: [{ walk: 'GRCh38' }] }, 'walks[0].walk'],
  [{ nodes: { encoding: { size: {} } } }, 'nodes.encoding.size'],
  [{ repeats: { show: true } }, 'repeats.show'],
  [{ repeats: { names: ['L1'] } }, 'repeats.names'],
])('- an old spelling, %j, is an unknown key like any other', (spec, path) => {
  const [problem] = problemsOf(spec)
  expect(problem?.path).toBe(path)
  expect(problem?.message).toMatch(/^is no key here/)
})

test.each([
  [{ layout: 'force' }, 'layout'],
  [{ facet: 'walk' }, 'facet'],
  [{ walks: ['GRCh38'] }, 'walks[0]'],
  [{ frame: { scaleX: 1 } }, 'frame'],
  [
    { walks: [{ name: 'a', encoding: { color: { field: 'reference' } } }] },
    'walks[0].encoding.color.field',
  ],
  [
    { nodes: { encoding: { color: { scale: { scheme: 'stable-rank' } } } } },
    'nodes.encoding.color.scale.scheme',
  ],
])('- an old value, %j, is refused as outside its table', (spec, path) => {
  const [problem] = problemsOf(spec)
  expect(problem?.path).toBe(path)
  expect(problem?.message).toMatch(/^takes /)
})

test("a frame is GGV's view or cut, or core's drawing", () => {
  for (const frame of ['view', 'cut', 'drawing'] as const) {
    expect(problemsOf({ frame })).toEqual([])
  }
  expect(problemsOf({ frame: 'fit' })[0]?.path).toBe('frame')
})

test('genes name their hubs as a list', () => {
  expect(
    problemsOf({ genes: { data: { hubs: ['a/hub.txt', 'b/hub.txt'] } } }),
  ).toEqual([])
})

test('links take no mark, since every link is drawn one way', () => {
  expect(problemsOf({ links: { mark: { interpolate: 'arc' } } })).toEqual([
    {
      path: 'links.mark',
      message: 'is no key here: links takes show, arrows, encoding',
    },
  ])
})

test('a channel holds a field or a value, never both', () => {
  expect(
    problemsOf({
      nodes: { encoding: { color: { field: 'depth', value: '#ffffff' } } },
    })[0]?.path,
  ).toBe('nodes.encoding.color')
})

test('transform steps run once each, in the order unroll, fold, merge, unstrand', () => {
  expect(
    problemsOf({
      transform: [{ type: 'merge' }, { type: 'fold', threshold: 50 }],
    }),
  ).toEqual([
    {
      path: 'transform[1]',
      message: 'runs once, in the order unroll, fold, merge, unstrand',
    },
  ])
  expect(problemsOf({ transform: [{ type: 'fold' }] })[0]?.path).toBe(
    'transform[0].threshold',
  )
})

test('a step of a type the grammar does not have is told every type it has, fold among them, and nothing of the keys beside it', () => {
  expect(problemsOf({ transform: [{ type: 'folds', threshold: 5 }] })).toEqual([
    {
      path: 'transform[0].type',
      message:
        'takes one of "unroll", "fold", "merge", "unstrand", not "folds"',
    },
  ])
  expect(problemsOf({ transform: [{ type: 'merges' }] })).toEqual([
    {
      path: 'transform[0].type',
      message:
        'takes one of "unroll", "fold", "merge", "unstrand", not "merges"',
    },
  ])
  expect(problemsOf({ transform: [{ threshold: 5 }] })).toContainEqual({
    path: 'transform[0].type',
    message: 'is required',
  })
})

test('a fold is told its threshold takes "auto" or a number, and its sites "open" or a list, whichever it got wrong', () => {
  const foldOf = (step: object) => ({ transform: [{ type: 'fold', ...step }] })
  for (const threshold of ['Auto', -5, true]) {
    expect(problemsOf(foldOf({ threshold }))).toEqual([
      {
        path: 'transform[0].threshold',
        message: `takes "auto" or a number of 0 or more, not ${JSON.stringify(threshold)}`,
      },
    ])
  }
  expect(problemsOf(foldOf({ threshold: 'auto' }))).toEqual([])
  expect(problemsOf(foldOf({ threshold: 0 }))).toEqual([])
  expect(problemsOf(foldOf({ threshold: 5, sites: 'opened' }))).toEqual([
    {
      path: 'transform[0].sites',
      message: 'takes "open" or a list of { leaves, rejoins }, not "opened"',
    },
  ])
  expect(
    problemsOf(foldOf({ threshold: 5, sites: [{ leaves: 1 }] }))[0]?.path,
  ).toBe('transform[0].sites[0].rejoins')
})

test('a node colour or label field the grammar does not have is not offered lifted, which each refuses: lifted is drawn as node opacity alone', () => {
  const offered =
    'takes one of node, order, depth, haplotypes, length, rank, position, frequency, walk, sample, haplotype, or a column of data.nodes'
  expect(
    problemsOf({ nodes: { encoding: { color: { field: 'gc' } } } }),
  ).toEqual([{ path: 'nodes.encoding.color.field', message: offered }])
  expect(problemsOf({ labels: { nodes: { field: 'gc' } } })).toEqual([
    { path: 'labels.nodes.field', message: offered },
  ])
  expect(problemsOf({ labels: { nodes: { field: 'lifted' } } })).toEqual([
    {
      path: 'labels.nodes.field',
      message:
        'is drawn only as nodes.encoding.opacity: under a lift the lifted nodes and links draw as their walks, and the rest fade by it',
    },
  ])
})

test('a facet or tube field outside the row fields needs a sample table', () => {
  expect(problemsOf({ facet: { field: 'superpopulation' } })[0]?.path).toBe(
    'facet.field',
  )
  expect(
    problemsOf({
      data: { samples: { url: 's.tsv' } },
      facet: { field: 'superpopulation' },
    }),
  ).toEqual([])
})

test.each([
  ['nodes.encoding.color'],
  ['nodes.encoding.strokeWidth'],
  ['links.encoding.color'],
  ['links.encoding.strokeWidth'],
  ['links.encoding.opacity'],
])('%s is not drawn by lifted, so the field is refused', path => {
  const [part, , channel] = path.split('.')
  expect(
    problemsOf({ [part!]: { encoding: { [channel!]: { field: 'lifted' } } } }),
  ).toEqual([
    {
      path: `${path}.field`,
      message:
        'is drawn only as nodes.encoding.opacity: under a lift the lifted nodes and links draw as their walks, and the rest fade by it',
    },
  ])
  expect(
    problemsOf({ nodes: { encoding: { opacity: { field: 'lifted' } } } }),
  ).toEqual([])
})

test("a deletion's width is a channel of its own, by depth or skipped bp", () => {
  expect(
    problemsOf({
      deletions: { encoding: { strokeWidth: { field: 'skipped' } } },
    }),
  ).toEqual([])
  expect(
    problemsOf({
      deletions: { encoding: { strokeWidth: { field: 'from' } } },
    })[0]?.path,
  ).toBe('deletions.encoding.strokeWidth.field')
})

test('every problem in a spec is listed, not only the first', () => {
  expect(
    problemsOf({ colorScheme: 'rainbow', nodeWidth: 'walks', hover: 'all' }),
  ).toHaveLength(3)
})

test('a problem at one key hides none between the keys that did read: a misspelt key, a wrong value and a missing one each stand beside a field and a domain the grammar does not take', () => {
  const paths = (value: unknown) => problemsOf(value).map(p => p.path)
  expect(
    paths({
      transform: [{ type: 'fold', threshold: 'Auto' }],
      nodes: { encoding: { color: { field: 'gc' } } },
      links: {
        encoding: {
          color: { field: 'depth', scale: { type: 'linear', domain: ['a'] } },
        },
      },
    }),
  ).toEqual([
    'transform[0].threshold',
    'nodes.encoding.color.field',
    'links.encoding.color.scale.domain',
  ])
  expect(
    paths({
      nodes: {
        encoding: { color: { field: 'gc' }, strokeWidth: { value: -1 } },
      },
      layuot: { mode: 'anchored' },
      walks: [{}],
      facet: { field: 'population' },
    }),
  ).toEqual([
    'nodes.encoding.strokeWidth.value',
    'layuot',
    'walks[0].name',
    'facet.field',
    'nodes.encoding.color.field',
  ])
  expect(
    paths({
      transform: [{ type: 'merge' }, { type: 'fold' }],
      labels: { nodes: { field: 'gc' } },
    }),
  ).toEqual(['transform[1].threshold', 'labels.nodes.field'])
  expect(paths('force')).toEqual([''])
})

test("a walk's passes are spans or numbers from 0, each with its name, never both and no number twice", () => {
  const passes = (list: unknown[]) =>
    problemsOf({ walks: [{ name: 'w', passes: list }] })
  expect(
    passes([
      { pass: 0, name: 'first' },
      { pass: 2, name: 'third' },
    ]),
  ).toEqual([])
  expect(
    passes([
      { start: 0, end: 5, name: 'one' },
      { start: 5, end: 9 },
    ]),
  ).toEqual([])
  expect(
    passes([
      { pass: 0, name: 'first' },
      { start: 5, end: 9 },
    ]),
  ).toEqual([
    {
      path: 'walks[0].passes',
      message:
        'takes passes as spans, { start, end, name }, or by number, { pass, name }, not both',
    },
  ])
  expect(
    passes([
      { pass: 1, name: 'a' },
      { pass: 1, name: 'b' },
    ]),
  ).toEqual([{ path: 'walks[0].passes', message: 'names a pass twice' }])
  expect(passes([{ pass: 1 }]).map(p => p.path)).toEqual([
    'walks[0].passes[0].name',
  ])
  expect(passes([{ pass: 1.5, name: 'a' }]).map(p => p.path)).toEqual([
    'walks[0].passes[0].pass',
  ])
})

test("a graph's format is GFA, a gfa-to-tabix walk file or node and link index, or a gbz-base database", () => {
  for (const type of ['gfa', 'walks', 'tabix', 'gbz']) {
    expect(problemsOf({ data: { format: { type } } })).toEqual([])
  }
  expect(problemsOf({ data: { format: { type: 'segments' } } })[0]?.path).toBe(
    'data.format.type',
  )
})

test('data.context is a whole number of bp, 0 or more', () => {
  for (const context of [0, 1000]) {
    expect(problemsOf({ data: { context } })).toEqual([])
  }
  for (const context of [-1, 2.5, '2', null]) {
    expect(problemsOf({ data: { context } })).toEqual([
      {
        path: 'data.context',
        message: `takes a whole number of 0 or more, not ${JSON.stringify(context)}`,
      },
    ])
  }
})

test('data.hops is a whole number of link hops, 0 or more, beside data.context in bp', () => {
  for (const hops of [0, 3]) {
    expect(problemsOf({ data: { context: 1000, hops } })).toEqual([])
  }
  for (const hops of [-1, 1.5, '2', null]) {
    expect(problemsOf({ data: { hops } })).toEqual([
      {
        path: 'data.hops',
        message: `takes a whole number of 0 or more, not ${JSON.stringify(hops)}`,
      },
    ])
  }
})

test('labels.repeats turns the names over repeats on and off', () => {
  expect(problemsOf({ labels: { repeats: { show: false } } })).toEqual([])
  expect(problemsOf({ labels: { repeats: false } })[0]?.path).toBe(
    'labels.repeats',
  )
})

test('an opacity is a share of full ink, from 0 to 1, for nodes and links alike', () => {
  for (const part of ['nodes', 'links']) {
    expect(
      problemsOf({ [part]: { encoding: { opacity: { value: 0.3 } } } }),
    ).toEqual([])
    expect(
      problemsOf({ [part]: { encoding: { opacity: { value: 1.5 } } } })[0]
        ?.path,
    ).toBe(`${part}.encoding.opacity.value`)
    expect(
      problemsOf({
        [part]: {
          encoding: { opacity: { field: 'depth', scale: { range: [0.2, 2] } } },
        },
      })[0]?.path,
    ).toBe(`${part}.encoding.opacity.scale.range[1]`)
  }
})

test("a linear, log, sqrt or threshold scale's domain is numbers, stated or taken from its field, and only an ordinal scale's names values", () => {
  const colorBy = (field: string, scale: object) => ({
    nodes: { encoding: { color: { field, scale } } },
  })
  for (const type of ['linear', 'log', 'sqrt', 'threshold']) {
    expect(problemsOf(colorBy('depth', { type, domain: ['a', 'b'] }))).toEqual([
      {
        path: 'nodes.encoding.color.scale.domain',
        message: `takes numbers under a ${type} scale, not ["a","b"]: only an ordinal scale's domain names values`,
      },
    ])
    expect(problemsOf(colorBy('depth', { type, domain: [2, 4] }))).toEqual([])
  }
  expect(
    problemsOf(colorBy('depth', { domain: ['a', 'b'] })).map(p => p.path),
  ).toEqual(['nodes.encoding.color.scale.domain'])
  expect(problemsOf(colorBy('node', { domain: ['a', 'b'] }))).toEqual([])
  expect(
    problemsOf({
      data: { nodes: { url: 'nodes.tsv' } },
      ...colorBy('class', { domain: ['flank', 'repeat'] }),
    }),
  ).toEqual([])
  expect(
    problemsOf(colorBy('depth', { type: 'ordinal', domain: ['a', 'b'] })),
  ).toEqual([])
  expect(
    problemsOf({
      links: {
        encoding: {
          color: { field: 'depth', scale: { domain: ['low', 'high'] } },
          strokeWidth: { field: 'depth', scale: { domain: ['low', 'high'] } },
        },
      },
    }).map(p => p.path),
  ).toEqual([
    'links.encoding.color.scale.domain',
    'links.encoding.strokeWidth.scale.domain',
  ])
  expect(
    problemsOf({
      links: {
        encoding: { color: { field: 'from', scale: { domain: ['a'] } } },
      },
    }),
  ).toEqual([])
})

test("a log scale's stated domain lies above zero", () => {
  const widthOver = (scale: object) => ({
    nodes: { encoding: { strokeWidth: { field: 'depth', scale } } },
  })
  expect(problemsOf(widthOver({ type: 'log', domainMin: 0 }))).toEqual([
    {
      path: 'nodes.encoding.strokeWidth.scale.domainMin',
      message: 'takes a number above 0 under a log scale, not 0',
    },
  ])
  expect(
    problemsOf(
      widthOver({ type: 'log', domainMin: -1, domainMid: 0, domainMax: 0 }),
    ).map(p => p.path),
  ).toEqual([
    'nodes.encoding.strokeWidth.scale.domainMin',
    'nodes.encoding.strokeWidth.scale.domainMid',
    'nodes.encoding.strokeWidth.scale.domainMax',
  ])
  expect(problemsOf(widthOver({ type: 'log', domain: [0, 100] }))).toEqual([
    {
      path: 'nodes.encoding.strokeWidth.scale.domain',
      message: 'takes numbers above 0 under a log scale, not [0,100]',
    },
  ])
  expect(
    problemsOf(widthOver({ type: 'log', domainMin: 1, domainMax: 100 })),
  ).toEqual([])
  expect(problemsOf(widthOver({ type: 'linear', domainMin: 0 }))).toEqual([])
})

test("specPaths lists every path the reader accepts, from the reader's own guards, with its table's values and the keys that must stand beside it", () => {
  const paths = new Map(specPaths().map(p => [p.path, p]))
  expect(paths.get('layout.mode')?.values).toEqual([...LAYOUT_TABLES.mode])
  expect(paths.get('walks[].name')?.required).toEqual([['walks[].name']])
  expect(paths.get('walks[].passes[].name')?.required).toEqual([
    ['walks[].name', 'walks[].passes[].pass', 'walks[].passes[].name'],
    ['walks[].name', 'walks[].passes[].start', 'walks[].passes[].end'],
  ])
  expect(paths.get('nodes.encoding.opacity.value')?.leaf).toBe('number')
  expect(paths.get('rows.kept')?.leaf).toBe('list')
  expect(paths.has('transform[].sites[].leaves')).toBe(true)
  expect(paths.has('nodes')).toBe(false)
})

test('a facet splits by walk or sample, or by a sample table column, and haplotype is no facet a figure draws', () => {
  expect(problemsOf({ facet: { field: 'sample' } })).toEqual([])
  expect(problemsOf({ facet: { field: 'haplotype' } })[0]?.path).toBe(
    'facet.field',
  )
})

test.each([
  [
    { sites: { encoding: { strokeWidth: { value: 3 } } } },
    'sites.encoding.strokeWidth.value',
  ],
  [
    { sites: { encoding: { strokeWidth: { legend: { title: 'Band' } } } } },
    'sites.encoding.strokeWidth.legend',
  ],
  [
    { sites: { encoding: { lightness: { scale: { range: [0, 1] } } } } },
    'sites.encoding.lightness.scale',
  ],
  [
    {
      threads: { encoding: { strokeWidth: { legend: { title: 'Threads' } } } },
    },
    'threads.encoding.strokeWidth.legend',
  ],
  [
    { threads: { encoding: { strokeWidth: { scale: { domainMax: 9 } } } } },
    'threads.encoding.strokeWidth.scale.domainMax',
  ],
  [
    {
      links: {
        encoding: { strokeWidth: { field: 'depth', scale: { invalid: 1 } } },
      },
    },
    'links.encoding.strokeWidth.scale.invalid',
  ],
  [
    { deletions: { encoding: { strokeWidth: { scale: { invalid: 1 } } } } },
    'deletions.encoding.strokeWidth.scale.invalid',
  ],
  [
    {
      links: {
        encoding: {
          color: { field: 'depth', scale: { invalid: '#ff0000' } },
        },
      },
    },
    'links.encoding.color.scale.invalid',
  ],
  [
    { tubes: { encoding: { color: { scale: { names: ['a'] } } } } },
    'tubes.encoding.color.scale.names',
  ],
])('- %j is refused: nothing draws %s', (spec, path) => {
  expect(problemsOf(spec)[0]?.path).toBe(path)
})

test.each([
  [
    { threads: { encoding: { strokeWidth: { scale: { type: 'sqrt' } } } } },
    'threads.encoding.strokeWidth.scale.type',
  ],
  [
    { walks: [{ name: 'a', encoding: { color: { field: 'lane' } } }] },
    'walks[0].encoding.color.field',
  ],
  [
    { walks: [{ name: 'a', encoding: { color: { field: 'slot' } } }] },
    'walks[0].encoding.color.field',
  ],
  [
    {
      walks: [
        { name: 'a', encoding: { color: { scale: { scheme: 'depth' } } } },
      ],
    },
    'walks[0].encoding.color.scale.scheme',
  ],
  [
    {
      walks: [
        {
          name: 'a',
          encoding: { color: { scale: { scheme: { name: 'wheel' } } } },
        },
      ],
    },
    'walks[0].encoding.color.scale.scheme.name',
  ],
  [
    {
      walks: [
        {
          name: 'a',
          encoding: {
            color: { field: 'progress', scale: { scheme: 'rainbow' } },
          },
        },
      ],
    },
    'walks[0].encoding.color.scale.scheme',
  ],
])('- %j is refused: %s takes only values that draw apart', (spec, path) => {
  expect(problemsOf(spec)[0]?.path).toBe(path)
})

test('a walk takes the rainbow beside field position', () => {
  expect(
    problemsOf({
      walks: [
        {
          name: 'a',
          encoding: {
            color: { field: 'position', scale: { scheme: 'rainbow' } },
          },
        },
      ],
    }),
  ).toEqual([])
})

test("genes read a format as data.format does, and name the source's contigs under contigs", () => {
  expect(
    problemsOf({
      genes: {
        data: {
          url: 'genes.bed',
          format: { type: 'bed' },
          contigs: { chr6: 'NC_000006.12' },
        },
      },
    }),
  ).toEqual([])
  expect(problemsOf({ genes: { data: { format: 'bed' } } })[0]?.path).toBe(
    'genes.data.format',
  )
  for (const type of ['gff3', 'gtf', 'bed']) {
    expect(problemsOf({ genes: { data: { format: { type } } } })).toEqual([])
  }
  expect(
    problemsOf({ genes: { data: { format: { type: 'gff' } } } })[0]?.message,
  ).toBe('takes one of "gff3", "gtf", "bed", not "gff"')
  expect(
    problemsOf({ genes: { data: { refnames: { chr6: 'NC_000006.12' } } } })[0]
      ?.path,
  ).toBe('genes.data.refnames')
})

test('unabridgedOf gives a walk-file reader what data.unabridged states, and "auto" where it states nothing', () => {
  expect(unabridgedOf({})).toBe('auto')
  expect(unabridgedOf({ unabridged: [] })).toBe('auto')
  expect(unabridgedOf({ unabridged: 'all' })).toBe('all')
  expect(unabridgedOf({ unabridged: 'none' })).toBe('none')
  expect(unabridgedOf({ unabridged: ['HG002', 'auto'] })).toEqual([
    'HG002',
    'auto',
  ])
  expect(unabridgedOf({ unabridged: { only: ['HG002'] } })).toEqual({
    only: ['HG002'],
  })
})

test('data.unabridged takes "auto", "all", "none", a list of names or { only }, and says so of anything else', () => {
  const problems = (unabridged: unknown) =>
    problemsOf({ data: { unabridged } }).map(p => `${p.path} ${p.message}`)
  const REFUSAL =
    'data.unabridged takes "auto", "all", "none", a list of names or { "only": a list of names }, not'
  expect(problems('auto')).toEqual([])
  expect(problems('all')).toEqual([])
  expect(problems('none')).toEqual([])
  expect(problems(['HG002', 'HG00733#1'])).toEqual([])
  expect(problems({ only: ['HG002'] })).toEqual([])
  expect(problems({ only: [] })).toEqual([])
  expect(problems(true)).toEqual([`${REFUSAL} true`])
  expect(problems(false)).toEqual([`${REFUSAL} false`])
  expect(problems('HG002')).toEqual([`${REFUSAL} "HG002"`])
  expect(problems(3)).toEqual([`${REFUSAL} 3`])
  expect(problems({})).toEqual(['data.unabridged.only is required'])
  expect(problems({ only: 'HG002' })).toEqual([
    'data.unabridged.only takes a list, not "HG002"',
  ])
  expect(problems({ only: ['HG002'], also: 1 })).toEqual([
    'data.unabridged.also is no key here: data.unabridged takes only',
  ])
})

test('threads.minWidth, a floor beside the scale, is refused naming rangeMin, the thin end of the range', () => {
  expect(problemsOf({ threads: { minWidth: 3 } })).toEqual([
    {
      path: 'threads.minWidth',
      message:
        'is no key here: threads takes reversed, mark, encoding; it is threads.encoding.strokeWidth.scale.rangeMin now',
    },
  ])
  expect(
    problemsOf({
      threads: {
        encoding: { strokeWidth: { scale: { type: 'linear', rangeMin: 3 } } },
      },
    }),
  ).toEqual([])
})

test('a region ends past its start', () => {
  expect(problemsOf({ data: { region: 'chr6:5-10' } })).toEqual([])
  expect(
    ['chr6:10-5', 'chr6:5-5'].flatMap(region =>
      problemsOf({ data: { region } }).map(p => p.path),
    ),
  ).toEqual(['data.region', 'data.region'])
})

test('amounts under a linear, log or sqrt scale are its two ends, and an ordinal or threshold scale maps to as many as it has values', () => {
  const widthOver = (scale: unknown) =>
    problemsOf({
      nodes: { encoding: { strokeWidth: { field: 'depth', scale } } },
    }).map(p => p.path)
  expect(widthOver({ range: [1, 9] })).toEqual([])
  expect(widthOver({ range: [1, 5, 9] })).toEqual([
    'nodes.encoding.strokeWidth.scale.range',
  ])
  expect(widthOver({ type: 'sqrt', range: [4] })).toEqual([
    'nodes.encoding.strokeWidth.scale.range',
  ])
  expect(widthOver({ type: 'ordinal', range: [1, 5, 9] })).toEqual([])
  expect(
    widthOver({ type: 'threshold', domain: [2, 4], range: [1, 5, 9] }),
  ).toEqual([])
  expect(
    problemsOf({
      threads: { encoding: { strokeWidth: { scale: { range: [1, 2, 3] } } } },
    }).map(p => p.path),
  ).toEqual(['threads.encoding.strokeWidth.scale.range'])
  expect(widthOver({ range: [] })).toEqual([
    'nodes.encoding.strokeWidth.scale.range',
  ])
  for (const range of [[8], [1, 5], [9, 5], [0, 5, 9]]) {
    expect(
      problemsOf({
        tubes: { encoding: { strokeWidth: { scale: { range } } } },
      }),
    ).toEqual([
      {
        path: 'tubes.encoding.strokeWidth.scale.range',
        message: `takes 0 then a number of 0 or more, not ${JSON.stringify(range)}`,
      },
    ])
  }
  expect(
    problemsOf({
      nodes: {
        encoding: { width: { scale: { type: 'linear', domain: [0, 0] } } },
      },
    }).map(p => p.path),
  ).toEqual(['nodes.encoding.width.scale.domain'])
  expect(
    problemsOf({
      nodes: {
        encoding: {
          color: {
            field: 'depth',
            scale: { range: ['#000000', '#888888', '#ffffff'] },
          },
        },
      },
    }),
  ).toEqual([])
})

test('a key is required wherever its part is stated, or only in the one shape of its part that takes it', () => {
  const need = new Map(specPaths().map(p => [p.path, requirementOf(p)]))
  expect(need.get('walks[].name')).toBe('always')
  expect(need.get('transform[].type')).toBe('always')
  expect(need.get('transform[].threshold')).toBe('in one shape')
  expect(need.get('transform[].sites')).toBe('never')
  expect(need.get('transform[].sites[].leaves')).toBe('always')
  expect(need.get('walks[].passes[].name')).toBe('in one shape')
  expect(need.get('walks[].passes[].start')).toBe('in one shape')
  expect(need.get('data.unabridged.only')).toBe('always')
})

test('a spec names its JSON Schema as $schema, for an editor to check it against, and the reader carries the string whatever it names', () => {
  expect(GRAPH_SPEC_SCHEMA).toBe(
    'https://raw.githubusercontent.com/GMOD/bandage-core/main/docs/graph-spec.schema.json',
  )
  for (const $schema of [
    GRAPH_SPEC_SCHEMA,
    './graph-spec.schema.json',
    'https://example.org/my-own.schema.json',
  ]) {
    expect(readGraphSpec({ $schema, width: 900 })).toEqual({
      spec: { $schema, width: 900 },
    })
  }
  expect(readGraphSpec({ $schema: 1 }).problems).toEqual([
    { path: '$schema', message: 'takes a string, not 1' },
  ])
})

test('the anchored layout is layout.mode anchored, and auto, which named it, is refused with the name it has now', () => {
  expect(LAYOUT_TABLES.mode).toContain('anchored')
  expect(readGraphSpec({ layout: { mode: 'anchored' } }).spec).toEqual({
    layout: { mode: 'anchored' },
  })
  expect(readGraphSpec({ layout: { mode: 'auto' } }).problems).toEqual([
    {
      path: 'layout.mode',
      message:
        'takes one of "anchored", "samplerows", "walkrows", "ordered", "tubemap", "tubemapref", "force", not "auto": the anchored layout, which "auto" named, is "anchored"',
    },
  ])
  expect(readGraphSpec({ layout: { mode: 'radial' } }).problems).toEqual([
    {
      path: 'layout.mode',
      message:
        'takes one of "anchored", "samplerows", "walkrows", "ordered", "tubemap", "tubemapref", "force", not "radial"',
    },
  ])
})

test('null turns off the two channels that can be off, a node opacity and a site lightness, and is no channel anywhere else', () => {
  const off = {
    nodes: { encoding: { opacity: null } },
    sites: { encoding: { lightness: null } },
  }
  expect(readGraphSpec(off)).toEqual({ spec: off })
  expect(
    readGraphSpec({
      nodes: { encoding: { strokeWidth: null, color: null } },
      links: { encoding: { opacity: null } },
      sites: { encoding: { strokeWidth: null } },
    }).problems,
  ).toEqual([
    {
      path: 'nodes.encoding.strokeWidth',
      message: 'takes an object, not null',
    },
    { path: 'nodes.encoding.color', message: 'takes an object, not null' },
    { path: 'links.encoding.opacity', message: 'takes an object, not null' },
    {
      path: 'sites.encoding.strokeWidth',
      message: 'takes an object, not null',
    },
  ])
  expect(specPaths().filter(p => p.leaf === 'off')).toMatchObject([
    { path: 'nodes.encoding.opacity' },
    { path: 'sites.encoding.lightness' },
  ])
})

test("each channel's field table is the fields the reader takes there, and lifted, a column of the node and link tables, is in the node opacity's alone", () => {
  const taken = (path: string) => specPaths().find(p => p.path === path)?.values
  expect(taken('nodes.encoding.strokeWidth.field')).toEqual(NODE_WIDTH_FIELDS)
  expect(taken('nodes.encoding.opacity.field')).toEqual(NODE_NUMBER_FIELDS)
  expect(taken('links.encoding.color.field')).toEqual(LINK_COLOR_FIELDS)
  expect(taken('links.encoding.strokeWidth.field')).toEqual(LINK_NUMBER_FIELDS)
  expect(taken('links.encoding.opacity.field')).toEqual(LINK_NUMBER_FIELDS)
  expect(NODE_FIELDS).toContain('lifted')
  expect(LINK_FIELDS).toContain('lifted')
  expect(
    [
      NODE_COLOR_FIELDS,
      NODE_WIDTH_FIELDS,
      NODE_NUMBER_FIELDS,
      LINK_COLOR_FIELDS,
      LINK_NUMBER_FIELDS,
    ].map(fields => fields.some(field => field === 'lifted')),
  ).toEqual([false, false, true, false, false])
})
