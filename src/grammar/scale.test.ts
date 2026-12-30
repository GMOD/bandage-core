import { readFileSync } from 'node:fs'

import { countLaneWidthPx, linkPasses, mostPasses } from '../nodeWidths'
import { loadGraph } from '../pipeline'
import {
  NO_VALUE_COLOR,
  encodedColor,
  resolveEncoding,
  splitFamilies,
} from '../walkEncoding'
import {
  LINK_ACCESSORS,
  NODE_ACCESSORS,
  fieldContext,
  nodeValue,
} from './fields'
import {
  LINK_WIDTH_PRESETS,
  NODE_COLOR_PRESETS,
  NODE_WIDTH_PRESETS,
} from './presets'
import { resolveGraphSpec } from './resolve'
import {
  computeColorSchemeRange,
  computeReferenceRamp,
  drawnEdgeWidth,
  drawnNodeWidth,
  getNodeColor,
  linkWidthPx,
  nodeWidthPx,
  resolveColorScheme,
  shareLaneWidthPx,
  widthNorm,
} from './retiredPainters.fixture'
import {
  compileColorScale,
  compileUnitScale,
  compileWidthScale,
  cssAbgr,
} from './scale'

import type { Graph } from '../types'
import type { ColorScheme, NodeWidth } from './retiredPainters.fixture'
import type {
  ColorChannel,
  ColorScale,
  GraphSpec,
  NodeColumn,
  NumberChannel,
  Scheme,
} from './spec'

const graphs = [
  ['hprc_hbb.gfa', 'GRCh38'],
  ['ecoli_rgfa_slice.gfa', undefined],
  ['hprc_gap571.gfa', 'GRCh38'],
] as const

const loaded = graphs.map(([file, referencePath]) => ({
  file,
  graph: loadGraph(readFileSync(`test_data/${file}`, 'utf8'), file, {
    referencePath,
  }),
}))

const OLD_SCHEMES: Readonly<Record<string, ColorScheme>> = {
  auto: 'auto',
  uniform: 'uniform',
  random: 'random',
  rainbow: 'rainbow',
  depth: 'depth',
  length: 'node-length',
  rank: 'stable-rank',
  position: 'reference-position',
  grey: 'grey',
}

const resolved = (spec: GraphSpec, graph: Graph) =>
  resolveGraphSpec(spec, graph).spec

function painter(channel: ColorChannel<NodeColumn> | undefined, graph: Graph) {
  const context = fieldContext(graph)
  const colorOf = compileColorScale(channel?.scale)
  const field = channel?.field
  const value = cssAbgr(channel?.value ?? '')
  return (node: Graph['nodes'][number]) =>
    field === undefined ? value : colorOf(nodeValue(node, field, context))
}

describe.each(loaded)('node colours on $file', ({ graph }) => {
  test.each(NODE_COLOR_PRESETS.map(p => [p.value, p.channel] as const))(
    '- %s paints every node as getNodeColor does',
    (value, channel) => {
      for (const region of [
        undefined,
        { start: 5225000, end: 5229000 },
      ] as const) {
        const spec: GraphSpec = {
          ...(region
            ? { data: { region: `chr:${region.start}-${region.end}` } }
            : {}),
          nodes: { encoding: channel ? { color: channel } : {} },
        }
        const paint = painter(
          resolved(spec, graph).nodes?.encoding?.color,
          graph,
        )
        const range = computeColorSchemeRange(
          graph,
          computeReferenceRamp(graph, region),
        )
        const scheme = resolveColorScheme(OLD_SCHEMES[value]!, graph)
        graph.nodes.forEach((node, i) => {
          expect(paint(node)).toBe(getNodeColor(node, i, scheme, range))
        })
      }
    },
  )
})

const OLD_WIDTHS: Readonly<Record<string, NodeWidth>> = {
  walks: 'walks',
  depth: 'depth',
  frequency: 'frequency',
  uniform: 'uniform',
}

function widthOf(channel: NumberChannel | undefined) {
  const px = compileWidthScale(channel?.scale)
  return (value: number | string | undefined) =>
    channel?.field === undefined ? channel?.value : px(value)
}

describe.each(loaded)('node and link widths on $file', ({ graph }) => {
  test.each(NODE_WIDTH_PRESETS.map(p => [p.value, p.channel] as const))(
    '- %s draws every node and link as nodeWidthPx and linkWidthPx do',
    (value, channel) => {
      const spec = resolved(
        { nodes: { encoding: { strokeWidth: channel } } },
        graph,
      )
      const context = fieldContext(graph)
      const nodePx = widthOf(spec.nodes?.encoding?.strokeWidth)
      const nodeChannel = spec.nodes?.encoding?.strokeWidth
      const drawn = drawnNodeWidth(graph, OLD_WIDTHS[value]!)
      const norm = widthNorm(graph, drawn)
      for (const node of graph.nodes) {
        const field = nodeChannel?.field
        const today = nodeWidthPx(node, 6, drawn, norm)
        const grammar = nodePx(
          field === undefined
            ? undefined
            : NODE_ACCESSORS[field](node, context),
        )
        expect(grammar).toBeCloseTo(
          node.depth === 0 && drawn === 'depth' ? 0.5 : today,
          9,
        )
      }
      const linkChannel = spec.links?.encoding?.strokeWidth
      const linkPx = widthOf(linkChannel)
      const edgeWidth = drawnEdgeWidth(graph, 'walks')
      const perPass = 6 / mostPasses(graph, drawn === 'walks')
      graph.edges.forEach((edge, i) => {
        const field = linkChannel?.field
        expect(
          linkPx(
            field === undefined
              ? undefined
              : LINK_ACCESSORS[field](edge, i, context),
          ),
        ).toBeCloseTo(linkWidthPx(linkPasses(edge), perPass, edgeWidth, 2), 9)
      })
    },
  )
})

test('a uniform link width draws every link at its value', () => {
  const { graph } = loaded[0]!
  const spec = resolved(
    {
      links: {
        encoding: { strokeWidth: LINK_WIDTH_PRESETS[0]!.channel },
      },
    },
    graph,
  )
  expect(spec.links?.encoding?.strokeWidth).toEqual({ value: 2 })
})

function foldedTo(haplotypes: number): Graph {
  return {
    name: 'folded',
    nodes: [],
    edges: [],
    threadFold: {
      belowBp: 50,
      haplotypes,
      walks: haplotypes,
      stepless: 0,
      departing: [],
    },
  }
}

test.each([1, 2, 137, 464])(
  'a thread of a fold of %i haplotypes is as wide by log or share as today',
  haplotypes => {
    const graph = foldedTo(haplotypes)
    const log = resolved({}, graph).threads?.encoding?.strokeWidth
    const share = resolved(
      {
        threads: {
          encoding: {
            strokeWidth: { field: 'count', scale: { type: 'linear' } },
          },
        },
      },
      graph,
    ).threads?.encoding?.strokeWidth
    const logPx = compileWidthScale(log?.scale)
    const sharePx = compileWidthScale(share?.scale)
    for (let count = 1; count <= haplotypes; count++) {
      expect(logPx(count)).toBeCloseTo(countLaneWidthPx(count), 9)
      expect(sharePx(count)).toBeCloseTo(shareLaneWidthPx(count, haplotypes), 9)
    }
  },
)

const walkNames = loaded[0]!.graph.paths!.map(path => path.name)

describe.each([1, 2, 5, 9])('%i walks lifted together', count => {
  const graph = loaded[0]!.graph
  const ramp = computeReferenceRamp(graph, undefined)
  const steps = Array.from({ length: 41 }, (_, i) => i / 40)
  test.each(['progress', 'walk', 'position', 'pass'] as const)(
    '- by %s, each lane paints as encodedColor does',
    field => {
      const names = walkNames.slice(0, count)
      const spec = resolved(
        {
          walks: names.map(name => ({
            name,
            encoding: { color: { field } },
          })),
        },
        graph,
      )
      const reference = (name: string) => name.startsWith('GRCh38')
      const order = names.toSorted(
        (a, b) => Number(reference(b)) - Number(reference(a)),
      )
      let picked = 0
      const encodings = splitFamilies(
        order.map(name =>
          resolveEncoding(
            {
              walk: name,
              color: { field: field === 'position' ? 'reference' : field },
            },
            reference(name),
            reference(name) ? 0 : picked++,
            count === 1,
          ),
        ),
      )
      order.forEach((name, i) => {
        const channel = spec.walks?.find(w => w.name === name)?.encoding?.color
        const colorOf = compileColorScale(channel?.scale)
        const { domainMin = 0, domainMax = 1 } = channel?.scale ?? {}
        for (const t of steps) {
          const position = domainMin + t * (domainMax - domainMin)
          const value =
            field === 'position'
              ? position
              : field === 'pass'
                ? 1
                : field === 'walk'
                  ? name
                  : t
          const at =
            field === 'position' ? (position - ramp.start) / ramp.span : t
          expect(colorOf(value)).toBe(encodedColor(encodings[i]!, at))
        }
      })
    },
  )
})

test('a lane by position paints a node off the reference charcoal', () => {
  const graph = loaded[0]!.graph
  const spec = resolved(
    {
      walks: [
        { name: walkNames[1]!, encoding: { color: { field: 'position' } } },
      ],
    },
    graph,
  )
  const colorOf = compileColorScale(spec.walks?.[0]?.encoding?.color?.scale)
  expect(colorOf(undefined)).toBe(NO_VALUE_COLOR)
})

test('opacity by lifted fades what no lifted walk takes', () => {
  const opacity = compileUnitScale({
    domainMin: 0,
    domainMax: 1,
    range: [0.3, 1],
  })
  expect(opacity(0)).toBe(0.3)
  expect(opacity(1)).toBe(1)
})

describe('a colour as a spec writes it', () => {
  test.each([
    ['#f00', '#ff0000'],
    ['#f008', '#ff000088'],
    ['rgb(255, 0, 0)', '#ff0000'],
    ['rgb(100%, 0%, 0%)', '#ff0000'],
    ['rgb(300, -5, 0)', '#ff0000'],
    ['rgba(255, 0, 0, 0.5)', '#ff000080'],
    ['rgb(255 0 0 / 50%)', '#ff000080'],
    ['rgba(255, 0, 0, 7)', '#ff0000'],
    ['hsl(0, 100%, 50%)', '#ff0000'],
    ['hsl(360deg 100% 50%)', '#ff0000'],
    ['hsl(-120, 100%, 50%)', '#0000ff'],
    ['hsl(0, 150%, 50%)', '#ff0000'],
  ])('- %s reads as %s', (css, hex) => {
    expect(cssAbgr(css)).toBe(cssAbgr(hex))
  })

  test.each([
    'red',
    '#ff00f',
    'rgb(12abc, 3, 4)',
    'rgb(100%, 0, 0)',
    'rgb(1, 2)',
    'rgb(1, 2, 3, 4, 5)',
    'hsl(0.5turn 50% 50%)',
    'hsl(120, 50, 50)',
    'hsl(120, 50%, 50%, 10deg)',
  ])('- %s is no colour', css => {
    expect(cssAbgr(css)).toBeUndefined()
  })
})

describe('compiled scales', () => {
  test('an ordinal scale deals its range by domain, then by arrival', () => {
    const colorOf = compileColorScale({
      type: 'ordinal',
      domain: ['b'],
      range: ['#ff0000', '#00ff00'],
    })
    expect(colorOf('b')).toBe(cssAbgr('#ff0000'))
    expect(colorOf('a')).toBe(cssAbgr('#00ff00'))
  })

  test('a value an ordinal domain leaves out paints unknown', () => {
    const colorOf = compileColorScale({
      type: 'ordinal',
      domain: ['b'],
      range: ['#ff0000'],
      unknown: '#0000ff',
    })
    expect(colorOf('a')).toBe(cssAbgr('#0000ff'))
  })

  test('a value the field has none for paints invalid', () => {
    const colorOf = compileColorScale({ invalid: '#333333' })
    expect(colorOf(undefined)).toBe(cssAbgr('#333333'))
  })

  test('a threshold scale paints each interval its cuts make', () => {
    const colorOf = compileColorScale({
      type: 'threshold',
      domain: [10, 20],
      range: ['#000000', '#808080', '#ffffff'],
    })
    expect([5, 10, 25].map(colorOf)).toEqual(
      ['#000000', '#808080', '#ffffff'].map(cssAbgr),
    )
  })

  test('an identity scale paints each value as the colour it names', () => {
    expect(compileColorScale({ type: 'identity' })('rgb(1, 2, 3)')).toBe(
      cssAbgr('#010203'),
    )
  })

  test('reverse turns a ramp round, and domainMid marks its middle', () => {
    const plain = compileColorScale({ domainMin: 0, domainMax: 10 })
    const reversed = compileColorScale({
      domainMin: 0,
      domainMax: 10,
      reverse: true,
    })
    const mid = compileColorScale({ domainMin: 0, domainMax: 10, domainMid: 2 })
    expect(reversed(0)).toBe(plain(10))
    expect(mid(2)).toBe(plain(5))
  })

  test('a rainbow with a period paints a value alike over any domain', () => {
    const turning = (domainMin: number, domainMax: number) =>
      compileColorScale({
        scheme: 'rainbow',
        period: 300,
        domainMin,
        domainMax,
      })
    const here = turning(0, 1000)
    const over = turning(700, 1700)
    const values = [700, 899, 900, 1000]
    expect(values.map(here)).toEqual(values.map(over))
    expect(here(950)).toBe(here(50))
    expect(here(900)).toBe(cssAbgr('hsl(100, 70%, 50%)'))
    expect(here(750)).toBe(cssAbgr('hsl(280, 70%, 50%)'))
  })

  const ramps: readonly ColorScale[] = [
    { type: 'linear', domainMin: 0, domainMax: 10 },
    { type: 'log', domainMin: 1, domainMax: 10 },
    { type: 'sqrt', domainMin: 0, domainMax: 10 },
    { type: 'ordinal', domain: [0, 5, 10] },
    { type: 'threshold', domain: [3, 6] },
  ]
  const schemes: readonly Scheme[] = ['depth', 'rank', 'random', 'blue']

  test.each(ramps)(
    'a stated range wins over a scheme on a $type scale',
    scale => {
      const range = ['#ff0000', '#00ff00', '#0000ff']
      const ranged = compileColorScale({ ...scale, range })
      for (const scheme of schemes) {
        const both = compileColorScale({ ...scale, range, scheme })
        expect([0, 1, 5, 10].map(both)).toEqual([0, 1, 5, 10].map(ranged))
      }
    },
  )

  test('a width scale draws zero as a hairline beneath its range', () => {
    const px = compileWidthScale({ domainMin: 0, domainMax: 4, range: [1, 8] })
    expect([0, 1, 2, 4, 8].map(px)).toEqual([0.5, 2, 4, 8, 8])
    const unclamped = compileWidthScale({
      domainMin: 0,
      domainMax: 4,
      range: [1, 8],
      clamp: false,
    })
    expect(unclamped(8)).toBe(16)
  })
})

test('a log width over a domain that starts at zero is a width for every value, where each was NaN', () => {
  const px = compileWidthScale({
    type: 'log',
    domainMin: 0,
    domainMax: 4,
    range: [1, 6],
  })
  const widths = [1, 2, 3, 4].map(depth => px(depth))
  expect(widths.every(width => Number.isFinite(width))).toBe(true)
  expect(widths).toEqual(widths.toSorted((a, b) => a - b))
  expect(widths.at(-1)).toBe(6)
  expect(px(0)).toBeLessThanOrEqual(1)
})

test('a log opacity leaves a value of zero at the bottom of its range, clamped or not', () => {
  const scale = {
    type: 'log',
    domainMin: 1,
    domainMax: 100,
    range: [0.2, 1],
  } as const
  expect(compileUnitScale(scale)(0)).toBe(0.2)
  expect(compileUnitScale({ ...scale, clamp: false })(0)).toBe(0.2)
})

test('a width range stated wide to thin draws the least value widest, where every value drew the wide end', () => {
  const px = compileWidthScale({ domainMin: 0, domainMax: 4, range: [6, 1] })
  const turned = compileWidthScale({
    domainMin: 0,
    domainMax: 4,
    range: [1, 6],
    reverse: true,
  })
  const widths = [1, 2, 3, 4].map(depth => px(depth))
  expect(widths).toEqual([1, 2, 3, 4].map(depth => turned(depth)))
  expect(widths).toEqual([4.5, 3, 1.5, 1])
})

test('a colour scale paints a value whatever its domain: a log scale from zero, and a linear one over names, threw in the gradient', () => {
  const fromZero = compileColorScale({
    type: 'log',
    domainMin: 0,
    domainMax: 1000,
    scheme: 'length',
  })
  expect(fromZero(0)).toBe(fromZero(1))
  expect(fromZero(-5)).toBe(fromZero(1))
  expect(fromZero(1000)).not.toBe(fromZero(1))
  const overNames = compileColorScale({ type: 'linear', domain: ['a', 'b'] })
  expect(overNames(3)).toBe(overNames(7))
})

test('a random scale paints a value outside its stated domain in unknown, as an ordinal scale does', () => {
  const random = compileColorScale({
    type: 'ordinal',
    scheme: 'random',
    domain: ['a', 'b'],
    unknown: '#000000',
  })
  expect(random('c')).toBe(cssAbgr('#000000'))
  expect(random('a')).not.toBe(cssAbgr('#000000'))
  expect(
    compileColorScale({ scheme: 'random', unknown: '#000000' })('c'),
  ).not.toBe(cssAbgr('#000000'))
})
