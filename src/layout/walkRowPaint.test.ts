import { serializeEl } from '../el'
import {
  COLORED_BLOCKS,
  blockFill,
  blockLetter,
  walkRowBlocksTree,
  paintWalkRowBlocks,
  paintWalkRowRibbons,
  walkRowRibbonsTree,
  walkRowShapes,
} from './walkRowPaint'

import type { El } from '../el'
import type { WalkRowBlock, WalkRowLink } from './walkRowLinks'
import type { WalkRowCanvas, WalkRowPlace } from './walkRowPaint'

const place: WalkRowPlace = {
  x: offset => 10 + offset / 2,
  rowCentre: row => 20 + row * 30,
  barPx: 12,
}

const links: WalkRowLink[] = [
  { row: 0, a0: 0, a1: 100, b0: 20, b1: 120 },
  { row: 1, a0: 200, a1: 300, b0: 300, b1: 200 },
]

const blocks: WalkRowBlock[] = [
  { row: 0, start: 0, bp: 60, block: 0 },
  { row: 1, start: 100, bp: 10, block: 4 },
]

const both = { ribbons: { show: true }, blocks: { show: true } }

function recorder() {
  const calls: { op: string; args: (string | number)[]; fill: string }[] = []
  const ctx: WalkRowCanvas = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    beginPath: () => {},
    closePath: () => {},
    moveTo: (x, y) => record('moveTo', [x, y]),
    lineTo: (x, y) => record('lineTo', [x, y]),
    fill: () => record('fill', []),
    fillRect: (x, y, w, h) => record('fillRect', [x, y, w, h]),
    strokeRect: (x, y, w, h) => record('strokeRect', [x, y, w, h]),
    fillText: (text, x, y) => record('fillText', [text, x, y]),
  }
  const record = (op: string, args: (string | number)[]) =>
    calls.push({
      op,
      args,
      fill: typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '',
    })
  return { ctx, calls }
}

const children = (tree: El) =>
  tree.children.flatMap(c => (typeof c === 'string' ? [] : [c]))

describe('walkRowShapes', () => {
  it('places a ribbon from the upper bar foot to the lower bar head', () => {
    const { ribbons } = walkRowShapes({ links }, place, both)
    expect(ribbons).toEqual([
      {
        rgb: '160, 196, 232',
        points: [
          { x: 10, y: 26 },
          { x: 60, y: 26 },
          { x: 70, y: 44 },
          { x: 20, y: 44 },
        ],
      },
      {
        rgb: '160, 140, 220',
        points: [
          { x: 110, y: 56 },
          { x: 160, y: 56 },
          { x: 110, y: 74 },
          { x: 160, y: 74 },
        ],
      },
    ])
  })

  it('boxes each block over its bar, lettered where it is wide enough', () => {
    const { blocks: shapes } = walkRowShapes({ blocks }, place, both)
    expect(shapes).toEqual([
      {
        x: 10,
        y: 14,
        width: 30,
        height: 12,
        fill: '#d4735e',
        letter: { text: 'A', x: 25, y: 20 },
      },
      {
        x: 60,
        y: 44,
        width: 5,
        height: 12,
        fill: '#e6e6e6',
        letter: undefined,
      },
    ])
  })

  it('hides letters on bars too thin for them', () => {
    const { blocks: shapes } = walkRowShapes(
      { blocks },
      { ...place, barPx: 8 },
      both,
    )
    expect(shapes.map(s => s.letter)).toEqual([undefined, undefined])
  })

  it('draws only the parts the rows spec shows', () => {
    expect(walkRowShapes({ links, blocks }, place)).toEqual({
      ribbons: [],
      blocks: [],
    })
    const shown = walkRowShapes({ links, blocks }, place, {
      blocks: { show: true },
    })
    expect(shown.ribbons).toEqual([])
    expect(shown.blocks).toHaveLength(2)
  })
})

describe('the canvas and the El tree', () => {
  it('fill the same ribbons', () => {
    const { ribbons } = walkRowShapes({ links }, place, both)
    const { ctx, calls } = recorder()
    paintWalkRowRibbons(ctx, ribbons)
    const painted = calls
      .filter(c => c.op === 'fill')
      .map((fill, i) => ({
        fill: fill.fill,
        points: calls
          .filter(c => c.op === 'moveTo' || c.op === 'lineTo')
          .slice(i * 4, i * 4 + 4)
          .map(c => c.args.join(','))
          .join(' '),
      }))
    const drawn = children(walkRowRibbonsTree(ribbons)).map(p => ({
      fill: `${String(p.attrs.fill).replace('rgb(', 'rgba(').replace(')', '')}, ${p.attrs['fill-opacity']})`,
      points: p.attrs.points,
    }))
    expect(drawn).toEqual(painted)
    expect(painted[1]!.fill).toBe('rgba(160, 140, 220, 0.55)')
  })

  it('draw the same boxes, edges and letters', () => {
    const { blocks: shapes } = walkRowShapes({ blocks }, place, both)
    const { ctx, calls } = recorder()
    paintWalkRowBlocks(ctx, shapes)
    const tree = walkRowBlocksTree(shapes)
    const rects = children(tree).filter(c => c.tag === 'rect')
    const edges = calls.filter(c => c.op === 'strokeRect')
    const fills = calls.filter(c => c.op === 'fillRect')
    expect(
      rects.map(r => [r.attrs.x, r.attrs.y, r.attrs.width, r.attrs.height]),
    ).toEqual(edges.map(c => c.args))
    expect(rects.map(r => r.attrs.fill)).toEqual(fills.map(c => c.fill))
    expect(rects.every(r => r.attrs.stroke === ctx.strokeStyle)).toBe(true)
    const texts = children(tree).filter(c => c.tag === 'text')
    expect(
      texts.map(t => [t.children[0], t.attrs.x, t.attrs.y, t.attrs.fill]),
    ).toEqual(
      calls.filter(c => c.op === 'fillText').map(c => [...c.args, c.fill]),
    )
    expect(ctx.font).toBe(
      `${texts[0]!.attrs['font-weight']} ${texts[0]!.attrs['font-size']}px ${texts[0]!.attrs['font-family']}`,
    )
    expect(serializeEl(tree)).toBe(
      '<g class="walk-row-blocks">' +
        '<rect x="10.5" y="14.5" width="29" height="11" fill="#d4735e" stroke="#555" stroke-width="1"></rect>' +
        '<text x="25" y="20" font-family="sans-serif" font-size="11" font-weight="bold" text-anchor="middle" dominant-baseline="central" fill="#111">A</text>' +
        '<rect x="60.5" y="44.5" width="4" height="11" fill="#e6e6e6" stroke="#555" stroke-width="1"></rect>' +
        '</g>',
    )
  })
})

describe('block keys', () => {
  it('colour the biggest blocks and letter every one', () => {
    expect(COLORED_BLOCKS).toBe(3)
    expect(blockFill(2)).toBe('#c98aa4')
    expect(blockFill(COLORED_BLOCKS)).toBe('#e6e6e6')
    expect([0, 25, 26, 27, 701, 702].map(blockLetter)).toEqual([
      'A',
      'Z',
      'AA',
      'AB',
      'ZZ',
      'AAA',
    ])
  })
})
