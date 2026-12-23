import { gfaFigureData } from './figureData'

const CIRCLE = `S\ta\t*\tLN:i:300
S\tb\t*\tLN:i:300
S\tc\t*\tLN:i:300
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tc\t+\ta\t+\t0M
P\tring\ta+,b+,c+\t*`

const laneLinks = async (gfa: string, walk: string) => {
  const d = await gfaFigureData(gfa, 'circle', {
    walks: [{ name: walk }],
    labels: { lengths: { show: false } },
  })
  return new Set(
    d.edges.mark.flatMap((mark, i) =>
      mark === 'lane' ? [`${d.edges.from[i]}>${d.edges.to[i]}`] : [],
    ),
  )
}

test('a whole walk whose last step links to its first is a circle, and its lane takes that closing link', async () => {
  expect(await laneLinks(CIRCLE, 'ring')).toEqual(
    new Set(['a+>b+', 'b+>c+', 'c+>a+']),
  )
})

test('a walk whose ends no link joins draws no closing link', async () => {
  const open = CIRCLE.replace('L\tc\t+\ta\t+\t0M\n', '')
  expect(await laneLinks(open, 'ring')).toEqual(new Set(['a+>b+', 'b+>c+']))
})

test('a walk that starts partway along its contig is no circle, though a link joins its ends', async () => {
  const part = CIRCLE.replace(
    'P\tring\ta+,b+,c+\t*',
    'W\tring\t0\tchr\t300\t1200\t>a>b>c',
  )
  expect(await laneLinks(part, 'ring#0#chr')).toEqual(
    new Set(['a+>b+', 'b+>c+']),
  )
})

test('a circle read backwards takes its closing link the way it reads it', async () => {
  // the first walk reads a forward, so the ring reads every node against it
  const backwards = CIRCLE.replace(
    'P\tring\ta+,b+,c+',
    'P\tfirst\ta+\t*\nP\tring\tc-,b-,a-',
  )
  expect(await laneLinks(backwards, 'ring')).toEqual(
    new Set(['a+>b+', 'b+>c+', 'c+>a+']),
  )
})

test('a circle that passes a node twice, drawn a thread per pass, takes its closing link', async () => {
  const twice = `S\ta\t*\tLN:i:300
S\tb\t*\tLN:i:300
S\tc\t*\tLN:i:300
L\ta\t+\tb\t+\t0M
L\tb\t+\ta\t+\t0M
L\ta\t+\tc\t+\t0M
L\tc\t+\ta\t+\t0M
P\tring\ta+,b+,a+,c+\t*`
  const d = await gfaFigureData(twice, 'circle', {
    walks: [{ name: 'ring', encoding: { color: { field: 'pass' } } }],
  })
  const closing = d.edges.mark.filter(
    (mark, i) =>
      mark === 'lane' && d.edges.from[i] === 'c+' && d.edges.to[i] === 'a+',
  )
  expect(closing.length).toBeGreaterThan(0)
})
