import { resolveGraphSpec } from './grammar/resolve'
import { LAYOUT_MODES } from './layoutModes'
import { loadGraph } from './pipeline'

const rgfa = (second: string) =>
  loadGraph(
    [
      'S\ta\tACGT\tSN:Z:chr1\tSO:i:0\tSR:i:0',
      'S\tb\tACGT\tSN:Z:chr1\tSO:i:4\tSR:i:0',
      `S\tc\tAC\tSN:Z:${second}\tSO:i:8\tSR:i:0`,
      `S\td\tACGT\tSN:Z:${second}\tSO:i:10\tSR:i:0`,
      'S\tx\tA\tSN:Z:alt\tSO:i:0\tSR:i:1',
      'L\ta\t+\tb\t+\t0M',
      'L\ta\t+\tx\t+\t0M',
      'L\tx\t+\tb\t+\t0M',
      'L\tb\t+\tc\t+\t0M',
      'L\tc\t+\td\t+\t0M',
      'P\tref\ta+,b+,c+,d+\t*',
      'P\talt\ta+,x+,b+,c+,d+\t*',
    ].join('\n'),
    second,
  )

const ALONG_THE_REFERENCE = [
  'anchored',
  'samplerows',
  'walkrows',
  'ordered',
  'tubemapref',
]

// chr1 and chr2 each count their bp from 0, so a layout with x in reference
// bp drew one contig over the other
test('a graph whose reference lies on two contigs has no layout along the reference, and falls through to force', () => {
  const laidOut = (graph: ReturnType<typeof rgfa>) =>
    LAYOUT_MODES.filter(mode => ALONG_THE_REFERENCE.includes(mode.value)).map(
      mode => [
        mode.value,
        mode.available(graph),
        !!mode.run(graph, undefined, {}),
      ],
    )
  expect(laidOut(rgfa('chr1'))).toEqual(
    ALONG_THE_REFERENCE.map(mode => [mode, true, true]),
  )
  expect(laidOut(rgfa('chr2'))).toEqual(
    ALONG_THE_REFERENCE.map(mode => [mode, false, false]),
  )
  expect(
    resolveGraphSpec({ layout: { mode: 'anchored' } }, rgfa('chr2'))
      .fallbacks.filter(f => f.code === 'mode-unavailable')
      .map(({ reason, drew }) => [reason, drew]),
  ).toEqual([
    [
      'cannot lay out this graph, whose reference lies on 2 contigs: laid out by force',
      'force',
    ],
  ])
})
