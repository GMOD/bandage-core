import { figureSvg } from './figure'
import { laidOutGraph } from './figureData'
import { LABEL_CHAR_PX } from './overlayLabels'
import { maxOf, minOf } from './util/minMax'

import type { GraphSpec } from './grammar/spec'

// `count` deletions nested one in the next over a reference of 1 kb nodes
function nested(count: number, walks = false) {
  const nodes = Array.from({ length: 2 * count + 2 }, (_, i) => i)
  const steps = (kept: number[]) => kept.map(i => `s${i}+`).join(',')
  return [
    ...nodes.map(
      i => `S\ts${i}\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:${i * 1000}\tSR:i:0`,
    ),
    ...nodes.slice(1).map(i => `L\ts${i - 1}\t+\ts${i}\t+\t0M`),
    ...Array.from(
      { length: count },
      (_, d) => `L\ts${d}\t+\ts${nodes.length - 1 - d}\t+\t0M`,
    ),
    ...(walks
      ? [
          `P\tref#0#chr1\t${steps(nodes)}\t*`,
          ...Array.from(
            { length: count },
            (_, d) =>
              `P\th${d}#1#c\t${steps(nodes.filter(i => i <= d || i >= nodes.length - 1 - d))}\t*`,
          ),
        ]
      : []),
  ].join('\n')
}

const drawnSvg = async (gfa: string, spec: GraphSpec, view?: View) => {
  const { graph, layout } = await laidOutGraph(gfa, 'g', spec)
  return figureSvg(graph, layout, { spec, view })
}

interface View {
  scaleX: number
  scaleY: number
  translateX: number
  translateY: number
}

const EACH_SITE: GraphSpec = {
  width: 1000,
  height: 600,
  layout: { mode: 'anchored' },
  sites: { small: { show: true } },
}

// How high or low each arch of dots a pane draws reaches: a run of dots, each a
// few px from the last, from the foot it leaves to the foot it comes back on. A
// link too short to be more than a dot is a run of one
function archApexes(inside: string) {
  const dots = Array.from(
    inside.matchAll(/M([-\d.]+) ([-\d.]+)h0/g),
    ([, x, y]) => ({ x: Number(x), y: Number(y) }),
  )
  const starts = dots.flatMap(({ x, y }, i) => {
    const last = dots[i - 1]
    return last && Math.hypot(x - last.x, y - last.y) < 8 ? [] : [i]
  })
  return starts.flatMap((from, k) => {
    const run = dots.slice(from, starts[k + 1]).map(dot => dot.y)
    const foot = run[0]!
    return run.length > 1
      ? [
          run.reduce((a, b) =>
            Math.abs(b - foot) > Math.abs(a - foot) ? b : a,
          ),
        ]
      : []
  })
}

// each pane of the drawing, how tall it is and the lowest and highest its
// arches reach in it
const panesOf = (svg: string) =>
  Array.from(
    svg.matchAll(/<svg [^>]*height="([\d.]+)">(.*?)<\/svg>/gs),
    ([, height, inside]) => {
      const apexes = archApexes(inside!)
      return {
        height: Number(height),
        top: minOf(apexes),
        bottom: maxOf(apexes),
      }
    },
  )

test.each([16, 30])(
  'a pane is tall enough for %i deletions nested over a level reference',
  async count => {
    const [pane] = panesOf(await drawnSvg(nested(count), EACH_SITE))
    expect(pane!.top).toBeGreaterThanOrEqual(0)
    expect(pane!.bottom).toBeLessThanOrEqual(pane!.height)
    // and holds arches as high as one level each makes them
    expect(pane!.bottom - pane!.top).toBeGreaterThan(5 * (count - 3))
  },
)

test('a drawing whose arches fit keeps the least pane', async () => {
  const [pane] = panesOf(await drawnSvg(nested(3), EACH_SITE))
  expect(pane!.height).toBe(160)
})

test("facet panels hold their arches, the drawing still as wide as its panel's fit", async () => {
  const svg = await drawnSvg(nested(8, true), {
    ...EACH_SITE,
    walks: [0, 1, 2].map(d => ({ name: `h${d}#1#c` })),
    facet: { field: 'walk' },
  })
  const panes = panesOf(svg)
  expect(panes).toHaveLength(3)
  for (const { height, top, bottom } of panes) {
    expect(top).toBeGreaterThanOrEqual(0)
    expect(bottom).toBeLessThanOrEqual(height)
  }
  const xs = Array.from(svg.matchAll(/M([-\d.]+) /g), ([, x]) => Number(x))
  expect(minOf(xs)).toBeGreaterThanOrEqual(0)
  expect(maxOf(xs)).toBeLessThanOrEqual(1000)
})

// a panel too short for its arches cuts them, and keeps its nodes' scale
test.each([
  [6, 600],
  [6, 400],
  [3, 300],
  [4, 200],
])(
  '%i facet panels in %i px keep the reference as wide as its fit',
  async (count, height) => {
    const svg = await drawnSvg(nested(6, true), {
      ...EACH_SITE,
      height,
      walks: Array.from({ length: count }, (_, d) => ({ name: `h${d}#1#c` })),
      facet: { field: 'walk' },
    })
    const xs = Array.from(svg.matchAll(/M([-\d.]+) /g), ([, x]) => Number(x))
    expect(minOf(xs)).toBeGreaterThanOrEqual(0)
    expect(maxOf(xs)).toBeLessThanOrEqual(1000)
    expect(maxOf(xs) - minOf(xs)).toBeGreaterThan(700)
  },
)

test('a figure at a view writes what lies in and near its pane, not the whole graph, under the same key', async () => {
  const count = 400
  const chain = [
    ...Array.from(
      { length: count },
      (_, i) => `S\ts${i}\t*\tLN:i:1000\tSN:Z:chr1\tSO:i:${i * 1000}\tSR:i:0`,
    ),
    ...Array.from(
      { length: count - 1 },
      (_, i) => `L\ts${i}\t+\ts${i + 1}\t+\t0M`,
    ),
  ].join('\n')
  // 10 kb of the 400 kb in view
  const svg = await drawnSvg(chain, EACH_SITE, {
    scaleX: 0.1,
    scaleY: 1,
    translateX: -20000,
    translateY: 300,
  })
  const xs = Array.from(svg.matchAll(/M([-\d.]+) [-\d.]+L/g), ([, x]) =>
    Number(x),
  )
  expect(xs.some(x => x >= 0 && x <= 1000)).toBe(true)
  expect(minOf(xs)).toBeGreaterThan(-1000)
  expect(maxOf(xs)).toBeLessThan(2000)
})

test('a heading of the key stands on the line of its first entry, however wide the figure', async () => {
  const gfa = nested(3, true)
  for (let width = 300; width <= 900; width += 50) {
    const svg = await drawnSvg(gfa, {
      ...EACH_SITE,
      width,
      walks: [{ name: 'h0#1#c' }],
    })
    const heading =
      /<g transform="translate\(([\d.]+) ([\d.]+)\)"[^>]*><text y="13" font-weight="bold">Node thickness<\/text><\/g><g transform="translate\(([\d.]+) ([\d.]+)\)"/.exec(
        svg,
      )
    expect(heading).not.toBeNull()
    const [, x, y, nextX, nextY] = heading!.map(Number)
    expect(nextY).toBe(y)
    expect(nextX).toBeGreaterThan(x! + 'Node thickness'.length * LABEL_CHAR_PX)
  }
})

// eight threads through a repeat, whose band is several nodes wide
test('exon outlines end flat where their exons do, on a band of threads and where they are a node wide', async () => {
  const unit = ['u', 'v']
  const walk = (passes: number) =>
    ['a', ...Array.from({ length: passes }, () => unit).flat(), 'b']
      .map(id => `${id}+`)
      .join(',')
  const gfa = [
    ...['a', 'u', 'v', 'b'].map(id => `S\t${id}\t*\tLN:i:1000`),
    'L\ta\t+\tu\t+\t0M',
    'L\tu\t+\tv\t+\t0M',
    'L\tv\t+\tu\t+\t0M',
    'L\tv\t+\tb\t+\t0M',
    `P\tref#0#chr1\t${walk(1)}\t*`,
    `P\talt#1#c\t${walk(8)}\t*`,
  ].join('\n')
  const spec: GraphSpec = { ...EACH_SITE, layout: { mode: 'force' } }
  const { graph, layout } = await laidOutGraph(gfa, 'g', spec)
  const caps = (walks: GraphSpec['walks']) =>
    /<mask[^>]*>.*?stroke-linecap="(\w+)"/s.exec(
      figureSvg(graph, layout, {
        spec: { ...spec, walks },
        genes: [
          {
            name: 'G',
            refName: 'ref#0#chr1',
            start: 1100,
            end: 1900,
            strand: 1,
            exons: [{ start: 1200, end: 1500 }],
          },
        ],
      }),
    )?.[1]
  expect(caps([{ name: 'ref#0#chr1' }])).toBe('butt')
  expect(caps([{ name: 'ref#0#chr1' }, { name: 'alt#1#c' }])).toBe('butt')
})
