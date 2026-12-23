import { expect, test } from 'vitest'

import { isBackbone } from '../anchoredNodes'
import { deletionDrawing, deletionEdges } from '../deletionEdges'
import { stepUndrawn } from '../figureScene'
import { gfaGraph } from '../gfa/gfaTables'
import { drawnMarks } from '../graphKey'
import { layoutModeByValue } from '../layoutModes'
import { anchorGraph } from '../pathAnchoring'
import { drawingBounds, fitTransform } from '../pipeline'
import { axisScaleOf } from '../viewport'
import { walkLift } from '../walkHighlight'
import { buildGeometry } from './GeometryBuilder'
import { layoutGeometryInputs } from './geometryInputs'
import { stepOver } from './inversionSteps'
import { drawnWindow } from './inversionWindows.fixture'
import { drawnSpec } from './specFixtures.fixture'

// Each window's inversion as the walk file's departures give it, in GRCh38 bp,
// and how many lit threads read it backwards; none at the replacement
const WINDOWS: [string, [number, number] | undefined, number][] = [
  ['flna', [154347245, 154384868], 1],
  ['rhd', [25329028, 25362422], 1],
  ['gstt1', [23969581, 23971741], 1],
  // its lane changes places with the reference's along the inversion
  ['gstt1-gene', [23969581, 23971741], 1],
  ['chr16-20.50', [20501377, 20522346], 1],
  ['chrX-101.61', [101602193, 101611599], 1],
  ['chr21-40.03', [40028842, 40033181], 2],
  ['chr12-86.85', [86847815, 86857791], 2],
  ['gstt1-replaced', undefined, 0],
]
const INVERTED = WINDOWS.flatMap(([name, span, threads]) =>
  span ? [[name, span, threads] as const] : [],
)

interface Point {
  x: number
  y: number
}
type Drawn = ReturnType<typeof drawnWindow>

const least = (xs: readonly number[]) =>
  xs.reduce((a, b) => Math.min(a, b), Infinity)
const most = (xs: readonly number[]) =>
  xs.reduce((a, b) => Math.max(a, b), -Infinity)

const STEP = { reversed: 'step' } as const

function toSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t =
    len > 0
      ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
      : 0
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t)
}

// every lit thread's stroke in px, with its node
function lanes({ batch, scale }: Drawn) {
  return [...batch.nodeStrokeRuns].flatMap(([id, { start, count }]) =>
    batch.nodeStrokes.slice(start, start + count).flatMap(s =>
      s.mark === 'lane' && s.walk !== undefined
        ? [
            {
              id,
              walk: s.walk,
              stepped: s.stepped === true,
              halfWidth: s.thickness,
              points: s.points.map(p => ({ x: p.x * scale, y: p.y * scale })),
            },
          ]
        : [],
    ),
  )
}

// px along the screen a reference position is drawn at, read off the nodes
// the reference's own line is laid on
function referenceAxis({ graph, batch, scale }: Drawn) {
  const starts = new Map<number, number>()
  const ends = new Map<number, number>()
  for (const node of graph.nodes) {
    const run = batch.nodeStrokeRuns.get(node.id)
    if (isBackbone(node) && run) {
      const xs = batch.nodeStrokes
        .slice(run.start, run.start + run.count)
        .filter(s => !s.stepped)
        .flatMap(s => s.points.map(p => p.x * scale))
      starts.set(node.stable.start, least(xs))
      ends.set(node.stable.start + node.length, most(xs))
    }
  }
  return { starts, ends }
}

test.each(INVERTED)(
  '%s: one step for each thread reading the inversion backwards, as long as the inversion is drawn',
  (name, [start, end], threads) => {
    const drawn = drawnWindow(name, STEP)
    const { starts, ends } = referenceAxis(drawn)
    const stepped = lanes(drawn).filter(l => l.stepped)
    const walks = [...new Set(stepped.map(l => l.walk))]
    expect(walks).toHaveLength(threads)
    const spans = walks.map(walk => {
      const xs = stepped
        .filter(l => l.walk === walk)
        .flatMap(l => l.points.map(p => p.x))
      return [least(xs), most(xs)] as const
    })
    for (const [low, high] of spans) {
      expect(low).toBeGreaterThan(starts.get(start)! - 1)
      expect(Math.abs(high - ends.get(end)!)).toBeLessThan(1)
    }
    // a second thread may read only part of it backwards (chr12:86.85)
    expect(spans.some(([low]) => Math.abs(low - starts.get(start)!) < 1)).toBe(
      true,
    )
  },
)

test.each(INVERTED)(
  '%s: the thread leaves the band at the inversion’s first base and is back at its last, on its own lane',
  name => {
    const drawn = drawnWindow(name, STEP)
    const plain = lanes(drawnWindow(name, { ...STEP, reversed: 'heads' }))
    const stepped = lanes(drawn).filter(l => l.stepped)
    for (const walk of new Set(stepped.map(l => l.walk))) {
      const own = stepped.filter(l => l.walk === walk).flatMap(l => l.points)
      const ids = new Set(stepped.filter(l => l.walk === walk).map(l => l.id))
      const lane = plain
        .filter(l => l.walk === walk && ids.has(l.id))
        .flatMap(l => l.points)
      // the step reaches each end of the run along the band, and stands on
      // the lane there, except at an end the walk itself starts or stops at,
      // where it stops at its top: at least one end is a foot
      const feet = [least, most].map(pick => {
        const x = pick(lane.map(p => p.x))
        const onLane = lane.find(p => p.x === x)!
        expect(least(own.map(p => Math.abs(p.x - onLane.x)))).toBeLessThan(1)
        return (
          least(own.map(p => Math.hypot(p.x - onLane.x, p.y - onLane.y))) < 1
        )
      })
      expect(feet.some(Boolean)).toBe(true)
    }
  },
)

test.each(INVERTED)(
  '%s: every head lies on its own thread and points the way its walk reads there',
  name => {
    const drawn = drawnWindow(name, STEP)
    const strokes = lanes(drawn)
    const heads = drawn.batch.arrows.filter(a => a.walk !== undefined)
    expect(heads.length).toBeGreaterThan(0)
    expect(heads.every(a => a.step)).toBe(true)
    const wrong = heads.flatMap(head => {
      const middle = {
        x: head.x * drawn.scale - (Math.cos(head.angle) * head.length) / 2,
        y: head.y * drawn.scale - (Math.sin(head.angle) * head.length) / 2,
      }
      const under = strokes.filter(
        s =>
          s.walk === head.walk &&
          s.points.some(
            (p, k) => k > 0 && toSegment(middle, s.points[k - 1]!, p) < 0.5,
          ),
      )
      // these layouts draw every node left to right, so a walk reading it as
      // drawn runs right
      const right = under.map(
        s =>
          drawn.walks[head.walk!]!.backwards.get(s.id)?.includes(true) !== true,
      )
      const points = Math.cos(head.angle) > 0
      return under.length > 0 && right.every(r => r === points)
        ? []
        : [{ walk: head.walk, ...middle, under: under.map(s => s.id) }]
    })
    expect(wrong).toEqual([])
    // each step carries one
    const steps = new Set(strokes.filter(s => s.stepped).map(s => s.walk))
    for (const walk of steps) {
      expect(heads.some(h => h.walk === walk && Math.cos(h.angle) < 0)).toBe(
        true,
      )
    }
  },
)

test.each(INVERTED)(
  '%s: a step touches no other thread but where it leaves the band, and no two heads touch',
  name => {
    const drawn = drawnWindow(name, STEP)
    const strokes = lanes(drawn)
    const stepped = strokes.filter(s => s.stepped)
    // where a walk's step reaches along the screen
    const reachOf = (walk: number) => {
      const xs = stepped
        .filter(s => s.walk === walk)
        .flatMap(s => s.points.map(p => p.x))
      return [least(xs), most(xs)] as const
    }
    // another thread through the same inversion steps beside this one, as the
    // two lie side by side along the band, and is no thread it must keep off
    const beside = (a: number, b: number) =>
      reachOf(a).every((x, k) => Math.abs(x - reachOf(b)[k]!) <= 4)
    const hits = stepped.flatMap(step => {
      const others = strokes.filter(
        s => s.walk !== step.walk && !(s.stepped && beside(s.walk, step.walk)),
      )
      // its points farthest off the band its own thread lies on, the step's
      // top: a step over another's stands on straight sides, so a stepped
      // stroke may begin at its top
      const band = strokes.find(s => !s.stepped && s.walk === step.walk)!
        .points[0]!.y
      const far = most(step.points.map(p => Math.abs(p.y - band)))
      return step.points
        .filter(p => Math.abs(p.y - band) === far)
        .filter(p =>
          others.some(o =>
            o.points.some(
              (q, k) =>
                k > 0 &&
                toSegment(p, o.points[k - 1]!, q) <
                  step.halfWidth + o.halfWidth,
            ),
          ),
        )
    })
    expect(hits).toEqual([])
    const middles = drawn.batch.arrows
      .filter(a => a.step)
      .map(a => ({
        x: a.x * drawn.scale - (Math.cos(a.angle) * a.length) / 2,
        y: a.y * drawn.scale - (Math.sin(a.angle) * a.length) / 2,
      }))
    middles.forEach((p, i) => {
      for (const q of middles.slice(i + 1)) {
        expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(8)
      }
    })
  },
)

test('a window whose lit row holds no inversion draws no step and no head', () => {
  const { batch } = drawnWindow('gstt1-replaced', STEP)
  expect(batch.nodeStrokes.some(s => s.stepped)).toBe(false)
  expect(batch.arrows.some(a => a.walk !== undefined)).toBe(false)
})

test('under FMMM, which bends the reference, step draws no step and keeps the heads on the lane that reads backwards', () => {
  const { batch } = drawnWindow('flna-fmmm', STEP)
  expect(batch.nodeStrokes.some(s => s.stepped)).toBe(false)
  expect(batch.arrows.some(a => a.walk !== undefined && a.against)).toBe(true)
  expect(JSON.stringify(batch)).toBe(
    JSON.stringify(
      drawnWindow('flna-fmmm', { ...STEP, reversed: 'heads' }).batch,
    ),
  )
})

test('unset, threads.reversed is step under stress and heads under FMMM', () => {
  const same = (name: string, reversed: 'step' | 'heads') => {
    const { batch } = drawnWindow(name, {})
    expect(JSON.stringify(batch)).toBe(
      JSON.stringify(drawnWindow(name, { reversed }).batch),
    )
    return batch
  }
  expect(same('flna', 'step').nodeStrokes.some(s => s.stepped)).toBe(true)
  const bent = same('flna-fmmm', 'heads')
  expect(bent.nodeStrokes.some(s => s.stepped)).toBe(false)
  expect(bent.arrows.some(a => a.against)).toBe(true)
})

// The reference reads a to f, each 400 bp; x is off it. `walks` are lit after
// the reference
function toy(...walks: string[]) {
  const names = ['a', 'b', 'c', 'd', 'e', 'f']
  const links = new Set<string>()
  for (const walk of ['>a>b>c>d>e>f', ...walks]) {
    const steps = [...walk.matchAll(/([<>])(\w)/g)].map(
      ([, way, id]) => `${id}\t${way === '>' ? '+' : '-'}`,
    )
    for (let i = 1; i < steps.length; i++) {
      links.add(`L\t${steps[i - 1]}\t${steps[i]}\t0M`)
    }
  }
  const graph = anchorGraph(
    gfaGraph(
      [
        ...names.map(
          (n, i) =>
            `S\t${n}\t*\tLN:i:400\tSN:Z:ref#0#chr\tSO:i:${i * 400}\tSR:i:0`,
        ),
        'S\tx\t*\tLN:i:400',
        ...links,
        'W\tref\t0\tchr\t0\t2400\t>a>b>c>d>e>f',
        ...walks.map((w, i) => `W\th${i + 1}\t1\tchr\t0\t2400\t${w}`),
      ].join('\n'),
    ),
    'ref',
  )
  const layout = layoutModeByValue('ordered').run(graph, undefined)!
  const fit = fitTransform(drawingBounds(layout, {}), 900, 300, false)!
  const spec = drawnSpec(graph, {
    layout: { mode: 'ordered' },
    threads: { reversed: 'step' },
    walks: ['ref#0', ...walks.map((_, i) => `h${i + 1}#1`)].map(name => ({
      name,
    })),
  })
  const batch = buildGeometry({
    ...layoutGeometryInputs(
      layout,
      deletionDrawing(graph, deletionEdges(graph), true),
    ),
    graph,
    nodeById: new Map(graph.nodes.map(n => [n.id, n])),
    spec,
    highlight: walkLift(graph, spec),
    axis: axisScaleOf(fit.scale, false),
  })
  const nameOf = new Map(graph.nodes.map(n => [n.id, n.name]))
  return {
    batch,
    spec,
    // the walks that step, by lane
    stepped: new Set(batch.nodeStrokes.filter(s => s.stepped).map(s => s.walk)),
    // the nodes lane 1 draws over
    lane: [...batch.nodeStrokeRuns]
      .filter(([, { start, count }]) =>
        batch.nodeStrokes.slice(start, start + count).some(s => s.walk === 1),
      )
      .map(([id]) => nameOf.get(id)!)
      .toSorted(),
    // the links lane 1 draws, by the nodes they join
    links: [...batch.edgeCurveRuns]
      .filter(([, { start, count }]) =>
        batch.edgeCurves.slice(start, start + count).some(c => c.walk === 1),
      )
      .map(([ei]) => {
        const edge = graph.edges[ei]!
        return [nameOf.get(edge.from)!, nameOf.get(edge.to)!]
          .toSorted()
          .join('')
      }),
  }
}

test('a plain inversion draws no link along its step', () => {
  const { stepped, links } = toy('>a<d<c<b>e>f')
  expect(stepped).toEqual(new Set([1]))
  expect(new Set(links)).toEqual(new Set(['ef']))
})

test('a node walked twice beside the inversion draws no link along the step', () => {
  const { stepped, links } = toy('>a>a<d<c<b>e>e>f')
  expect(stepped).toEqual(new Set([1]))
  expect(links).not.toContain('ad')
  expect(links).not.toContain('be')
})

test('a thread is absent over reference deleted at the inversion’s edge', () => {
  const { stepped, links, lane } = toy('>a<c<b>e>f')
  expect(stepped).toEqual(new Set([1]))
  expect(new Set(links)).toEqual(new Set(['ef']))
  expect(lane).toEqual(['a', 'b', 'c', 'e', 'f'])
})

test('an insertion at the inversion’s edge keeps the link to it', () => {
  const { stepped, links } = toy('>a>x<d<c<b>e>f')
  expect(stepped).toEqual(new Set([1]))
  expect(links).toContain('dx')
})

test('an inversion with a deletion inside gets no step, which would draw over it', () => {
  expect(toy('>a<d<b>e>f').stepped).toEqual(new Set())
})

test('an inversion filling most of the window steps, and a contig lying the other way round does not', () => {
  expect(toy('>a<e<d<c<b>f').stepped).toEqual(new Set([1]))
  expect(toy('<f<e<d<c<b<a').stepped).toEqual(new Set())
})

test.each(['<f<e<d<c<b<a', '>a<d<b>e>f'])(
  'a lit thread %s reads backwards where no step is drawn, so its lane there keeps its heads',
  walk => {
    const { batch, spec, stepped } = toy(walk)
    expect(stepped).toEqual(new Set())
    expect(batch.arrows.some(a => a.walk === 1 && a.against)).toBe(true)
    // and the key keeps its row for them
    expect(drawnMarks([batch]).headsAgainst).toBe(true)
    // and a fallback names it
    expect(stepUndrawn(spec, [batch], []).map(f => f.code)).toEqual([
      'step-undrawn',
    ])
  },
)

test('a step drawn for every run read backwards names no fallback', () => {
  const { batch, spec, stepped } = toy('>a<d<c<b>e>f')
  expect(stepped).toEqual(new Set([1]))
  expect(stepUndrawn(spec, [batch], [])).toEqual([])
})

test('three threads with the same inversion each step, none over another', () => {
  const inverted = '>a<d<c<b>e>f'
  const { batch, stepped } = toy(inverted, inverted, inverted)
  expect(stepped).toEqual(new Set([1, 2, 3]))
  const tops = [1, 2, 3].map(walk => {
    const ys = batch.nodeStrokes
      .filter(s => s.stepped && s.walk === walk)
      .flatMap(s => s.points.map(p => p.y))
    const middle = batch.nodeStrokes
      .filter(s => !s.stepped && s.walk === 0)
      .flatMap(s => s.points.map(p => p.y))[0]!
    return ys.reduce(
      (far, y) => (Math.abs(y - middle) > Math.abs(far - middle) ? y : far),
      middle,
    )
  })
  expect(new Set(tops.map(y => Math.round(y * 1000))).size).toBe(3)
})

test('a step lies along its nodes where its lane ends on the other side of the band', () => {
  const step = stepOver(
    [
      {
        lane: 0,
        id: 'n',
        back: false,
        halfWidth: 1.5,
        points: [
          { x: 0, y: 1.5 },
          { x: 5, y: 1.5 },
          { x: 5.5, y: -1.5 },
          { x: 10.5, y: -1.5 },
        ],
        centre: [
          { x: 0, y: 0 },
          { x: 10.5, y: 0 },
        ],
      },
    ],
    [],
    [],
    [],
  )!
  expect(step.way).toEqual({ x: 1, y: 0 })
  expect(step.top[0].y).toBe(step.top[1].y)
  expect(step.top.map(p => p.x)).toEqual([0, 10.5])
  expect(step.ends).toEqual([
    { x: 0, y: 1.5 },
    { x: 10.5, y: -1.5 },
  ])
})

test.each(['flna', 'chrX-101.61', 'rhd'])(
  '%s: with heads, a lit thread reads the inverted stretch along the band and does not ride the lane, which is drawn behind it as its links’ own mark',
  name => {
    const { batch, scale } = drawnWindow(name, { reversed: 'heads' })
    const lane = batch.edgeCurves.filter(e => e.turnArc)
    expect(lane.length).toBeGreaterThan(0)
    expect(lane.every(e => e.walk === undefined && e.faded)).toBe(true)
    // the lit lanes of the links that turn lie within a few px of the band
    // their ends stand on, where the lane's top stands 17 px off it
    const threads = batch.edgeCurves.filter(e => e.turn && e.walk !== undefined)
    expect(threads.length).toBeGreaterThan(0)
    for (const { curves } of threads) {
      const ys = curves.flatMap(c => [c.y0, c.cy0, c.cy1, c.y1])
      expect((most(ys) - least(ys)) * scale).toBeLessThan(10)
    }
  },
)

test.each(['flna', 'chrX-101.61', 'rhd'])(
  '%s: under step the lane is not drawn, the step standing for it',
  name => {
    const { batch } = drawnWindow(name, STEP)
    expect(batch.nodeStrokes.some(s => s.stepped)).toBe(true)
    expect(batch.edgeCurves.some(e => e.turnArc)).toBe(false)
  },
)

test('a run nested in a longer run steps under the longer step, both over the band, as brackets nest', () => {
  const drawn = drawnWindow('chr12-86.85', STEP)
  const stepped = lanes(drawn).filter(s => s.stepped)
  const band = lanes(drawn).find(s => !s.stepped)!.points[0]!.y
  // screen y grows down: every step point is on the band or over it
  const tops = new Map<number, number>()
  for (const { walk, points } of stepped) {
    for (const p of points) {
      expect(p.y).toBeLessThanOrEqual(band + 8)
      tops.set(walk, Math.min(tops.get(walk) ?? Infinity, p.y))
    }
  }
  const reach = (walk: number) => {
    const xs = stepped
      .filter(s => s.walk === walk)
      .flatMap(s => s.points.map(p => p.x))
    return most(xs) - least(xs)
  }
  const [inner, outer] = [...tops.keys()].sort((a, b) => reach(a) - reach(b))
  expect(reach(outer!)).toBeGreaterThan(2 * reach(inner!))
  expect(tops.get(outer!)!).toBeLessThan(tops.get(inner!)! - 8)
})

test('two threads through one inversion step together, side by side as they lie along the band, and not a level apart', () => {
  const drawn = drawnWindow('chr21-40.03', STEP)
  const stepped = lanes(drawn).filter(s => s.stepped)
  const band = lanes(drawn).find(s => !s.stepped)!.points[0]!.y
  const walks = [...new Set(stepped.map(s => s.walk))]
  expect(walks).toHaveLength(2)
  const of = (walk: number) => {
    const own = stepped.filter(s => s.walk === walk)
    const points = own.flatMap(s => s.points)
    return {
      top: least(points.map(p => p.y)),
      left: least(points.map(p => p.x)),
      right: most(points.map(p => p.x)),
      halfWidth: own[0]!.halfWidth,
    }
  }
  const [a, b] = walks.map(of)
  expect(Math.abs(a!.left - b!.left)).toBeLessThanOrEqual(4)
  expect(Math.abs(a!.right - b!.right)).toBeLessThanOrEqual(4)
  // both over the band, their lines a hair apart
  expect(a!.top).toBeLessThan(band)
  expect(b!.top).toBeLessThan(band)
  const apart = Math.abs(a!.top - b!.top) - a!.halfWidth - b!.halfWidth
  expect(apart).toBeGreaterThan(0)
  expect(apart).toBeLessThan(4)
})

test('two threads through one inversion keep in their step the order they lie in along the band', () => {
  const drawn = drawnWindow('chr21-40.03', STEP)
  const all = lanes(drawn)
  const walks = [...new Set(all.filter(s => s.stepped).map(s => s.walk))]
  const bandY = (walk: number) =>
    all.find(s => !s.stepped && s.walk === walk)!.points[0]!.y
  const topY = (walk: number) =>
    least(
      all
        .filter(s => s.stepped && s.walk === walk)
        .flatMap(s => s.points.map(p => p.y)),
    )
  const [upper, lower] = walks.toSorted((a, b) => bandY(a) - bandY(b))
  expect(bandY(upper!)).toBeLessThan(bandY(lower!))
  expect(topY(upper!)).toBeLessThan(topY(lower!))
})

test('a step over a run its walk ends in stops at its top, with no side back down to the band', () => {
  const drawn = drawnWindow('chr12-86.85', STEP)
  const all = lanes(drawn)
  const stepped = all.filter(s => s.stepped)
  const reach = (walk: number) => {
    const xs = stepped
      .filter(s => s.walk === walk)
      .flatMap(s => s.points.map(p => p.x))
    return most(xs) - least(xs)
  }
  const [inner, outer] = [...new Set(stepped.map(s => s.walk))].toSorted(
    (a, b) => reach(a) - reach(b),
  )
  const band = (walk: number) =>
    all.find(s => !s.stepped && s.walk === walk)!.points[0]!.y
  // how many of a walk's step points stand on its own lane along the band
  const feet = (walk: number) =>
    stepped
      .filter(s => s.walk === walk)
      .flatMap(s => s.points)
      .filter(p => Math.abs(p.y - band(walk)) < 0.5).length
  // the walk that reads the whole stretch leaves the band and returns to it;
  // the one that ends in it only leaves
  expect(feet(outer!)).toBe(2)
  expect(feet(inner!)).toBe(1)
})
