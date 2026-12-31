import { hostedTables } from '../../test_data/hosted/hostedTables'
import { deletionDrawing, deletionEdges } from '../deletionEdges'
import { foldedCut } from '../foldedCut'
import { resolvedSpecOf } from '../grammar/resolve'
import { layoutEngine } from '../layoutEngines'
import { foldedUnderBp } from '../levelOfDetail'
import { forceLayout, loadGraph } from '../pipeline'
import { buildGeometry, hiddenUnderPx } from '../renderer/GeometryBuilder'
import { layoutGeometryInputs } from '../renderer/geometryInputs'

import type { Graph } from '../types'

// Windows of the hosted walk files in which a skip of the reference was once
// drawn as a plain link, or a small variant of an insertion was drawn: the cut
// read for each, the view it is drawn in, how many variants of insertions are
// left out of it, and the links bandage-core 43.0.0, which left out none, drew as
// skips and a layout without them did not
const WINDOWS = {
  asip: {
    cut: [23_889_484, 23_893_828],
    view: [23_891_200, 23_892_600],
    leftOut: 21,
    skips: [],
  },
  'rice-chr3-1896kb': {
    cut: [1_890_304, 1_902_592],
    view: [1_896_478, 1_900_465],
    leftOut: 0,
    skips: ['17197484 17197588'],
  },
  'mouse-chr13-66503kb': {
    cut: [66_496_367, 66_513_745],
    view: [66_503_150, 66_507_333],
    leftOut: 2,
    skips: ['130020293 130059218', '130059218 130020298'],
  },
  'dog-chr14-41021kb': {
    cut: [41_018_982, 41_027_670],
    view: [41_021_440, 41_024_264],
    leftOut: 0,
    skips: [
      '12286088 12286155',
      '12286096 12286111',
      '12286096 12286137',
      '12286097 12286099',
      '12286101 12286103',
      '12286132 12286134',
      '12286141 12286409',
      '12286275 12286300',
      '12286361 12286421',
    ],
  },
  'dog-chr11-10062kb': {
    cut: [10_057_728, 10_070_016],
    view: [10_062_837, 10_065_820],
    leftOut: 7,
    skips: ['5375449 5375445', '5375630 5375627'],
  },
  'arabidopsis-chr2-3946kb': {
    cut: [3_945_497, 3_949_842],
    view: [3_946_378, 3_947_740],
    leftOut: 495,
    skips: ['5279088 5279099'],
  },
  // 20 bp in place of 37, too short to dot until its own small variants are out
  'dog-chr36-15977kb': {
    cut: [15_975_318, 15_979_663],
    view: [15_977_318, 15_978_399],
    leftOut: 4,
    skips: [],
  },
  'tomato-chr1-86874kb': {
    cut: [86_873_088, 86_879_232],
    view: [86_874_542, 86_876_171],
    leftOut: 0,
    skips: ['1260726 1070435'],
  },
  'arabidopsis-hpa1': {
    cut: [3_242_418, 3_251_107],
    view: [3_246_399, 3_249_200],
    leftOut: 0,
    skips: ['15000610 15000719'],
  },
} as const
type Window = keyof typeof WINDOWS

const PANE = { width: 1388, height: 243 }
const SPEC = {
  transform: [{ type: 'fold', threshold: 'auto' }],
  layout: { mode: 'force', engine: 'stress' },
} as const

// The cut as a linear view of its window reads it: folded to a tenth of a px of
// the zoom step it is read at
function graphOf(name: Window): Graph {
  const { tables } = hostedTables(name)
  const { cut, view } = WINDOWS[name]
  const step = 2 ** (Math.ceil(Math.log2(view[1] - view[0]) * 2) / 2)
  return foldedCut(
    loadGraph(tables, 'cut'),
    Math.round((10 * step) / PANE.width),
    { region: { start: cut[0], end: cut[1] }, threads: true },
  ).graph
}

// The window laid out under the ruler of its view, without the small variants
// of insertions or, where `whole`, with them, and drawn
async function drawn(name: Window, graph: Graph, whole = false) {
  const { cut, view } = WINDOWS[name]
  const pxPerBp = PANE.width / (view[1] - view[0])
  const spec = resolvedSpecOf(SPEC, graph)
  const { result } = await forceLayout(
    graph,
    { layout: SPEC.layout },
    layoutEngine,
    {
      ...PANE,
      ruler: {
        refName: hostedTables(name).refName,
        start: cut[0],
        end: cut[1],
        pxPerBp: 2 ** (Math.round(2 * Math.log2(pxPerBp)) / 2),
        heightPx: PANE.height - 80,
        ...(whole
          ? {}
          : { hides: { px: hiddenUnderPx(spec, graph), pxPerBp } }),
      },
    },
  )
  const scale = pxPerBp / result.ruled!.unit
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      result,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    axis: { scaleX: scale, scaleY: scale },
  })
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))
  const linksWhere = (dotted: boolean) =>
    new Set(
      [...batch.edgeCurveRuns]
        .filter(
          ([, { start, count }]) =>
            count > 0 &&
            batch.edgeCurves
              .slice(start, start + count)
              .some(stroke => !!stroke.skip) === dotted,
        )
        .map(([i]) => {
          const { from, to } = graph.edges[i]!
          return `${names.get(from)} ${names.get(to)}`
        }),
    )
  return { result, batch, skips: linksWhere(true), plain: linksWhere(false) }
}

test.each(Object.keys(WINDOWS) as Window[])(
  'every skip of the reference in %s is drawn as one, whatever is left out of it',
  async name => {
    const graph = graphOf(name)
    const before = await drawn(name, graph, true)
    const { result, skips, plain } = await drawn(name, graph)
    expect(result.leftOut?.length ?? 0).toBe(WINDOWS[name].leftOut)
    expect([...skips]).toEqual(expect.arrayContaining([...WINDOWS[name].skips]))
    expect(before.skips.size).toBeGreaterThan(0)
    // and none is drawn that was none
    expect([...skips].filter(link => before.plain.has(link))).toEqual([])
    expect([...before.skips].filter(link => plain.has(link))).toEqual([])
  },
)

test('what is left out of ASIP is under the size its key says is hidden, and counted there', async () => {
  const graph = graphOf('asip')
  const whole = await drawn('asip', graph, true)
  const { result, batch } = await drawn('asip', graph)
  const under = foldedUnderBp(batch.collapsed!)
  expect(under).toBe(89)
  expect(result.leftOut!.every(({ bp }) => bp < under)).toBe(true)
  expect(batch.collapsed!.sites).toHaveLength(
    whole.batch.collapsed!.sites.length + 21,
  )
})
