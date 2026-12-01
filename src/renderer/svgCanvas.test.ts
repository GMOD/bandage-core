import { Canvas2DRenderer } from './Canvas2DRenderer'
import { svgCanvas } from './svgCanvas'

function strokeOf(
  lineCap: string,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  const { canvas, markup } = svgCanvas(100, 100)
  const ctx = canvas.getContext('2d')!
  ctx.lineCap = lineCap as CanvasLineCap
  ctx.beginPath()
  draw(ctx)
  ctx.stroke()
  return /d="([^"]*)"/.exec(markup())![1]
}

// a chain of 1 bp nodes, each a curve a fraction of a pixel long
function chain(ctx: CanvasRenderingContext2D) {
  ctx.moveTo(10, 10)
  ctx.lineTo(40, 10)
  ctx.moveTo(50, 50)
  ctx.bezierCurveTo(50.02, 50, 50.03, 50, 50.04, 50)
  ctx.moveTo(50.04, 50)
  ctx.bezierCurveTo(50.06, 50, 50.07, 50, 50.08, 50)
  ctx.moveTo(70, 70)
  ctx.lineTo(70.2, 70)
}

test('a round-capped subpath under a pixel is one dot per cell, a longer one as drawn', () => {
  expect(strokeOf('round', chain)).toBe('M10 10L40 10M50 50h0M70.1 70h0')
})

test('a butt-capped subpath is written as drawn, however short', () => {
  expect(strokeOf('butt', chain)).toBe(
    'M10 10L40 10M50 50C50 50 50 50 50 50M50 50C50.1 50 50.1 50 50.1 50M70 70L70.2 70',
  )
})

test('a move with nothing drawn from it writes nothing as a dot', () => {
  expect(
    strokeOf('round', ctx => {
      ctx.moveTo(5, 5)
      ctx.moveTo(10, 10)
      ctx.lineTo(40, 10)
    }),
  ).toBe('M10 10L40 10')
})

test('a call given a coordinate that is not finite draws nothing, as on a canvas', () => {
  expect(
    strokeOf('butt', ctx => {
      ctx.moveTo(1, 1)
      ctx.lineTo(Number.NaN, 5)
      ctx.lineTo(9, 9)
      ctx.bezierCurveTo(9, Number.POSITIVE_INFINITY, 9, 9, 9, 9)
      ctx.moveTo(Number.NEGATIVE_INFINITY, 0)
      ctx.moveTo(2, 2)
      ctx.lineTo(8, 2)
    }),
  ).toBe('M1 1L9 9M2 2L8 2')
  const { canvas, markup } = svgCanvas(10, 10)
  canvas.getContext('2d')!.fillRect(0, 0, Number.NaN, 1)
  expect(markup()).toBe('')
})

test('a transparent clear drops what was drawn rather than throwing', () => {
  const { canvas, markup } = svgCanvas(100, 100)
  const renderer = new Canvas2DRenderer(canvas)
  renderer.updateTransform({
    scaleX: 1,
    scaleY: 1,
    translateX: 0,
    translateY: 0,
    dpr: 1,
  })
  renderer.render([1, 1, 1, 1])
  renderer.render([1, 1, 1, 0])
  expect(markup().match(/<rect/g)).toBeNull()
  renderer.renderHighlights()
  expect(markup()).toBe('')
})

test('opacity keeps three decimals, so a faint fill stays visible', () => {
  const { canvas, markup } = svgCanvas(10, 10)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'rgba(1, 2, 3, 0.851)'
  ctx.fillRect(0, 0, 1, 1)
  ctx.strokeStyle = 'rgba(1, 2, 3, 0.04)'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(5, 5)
  ctx.stroke()
  expect(markup()).toContain('fill-opacity="0.851"')
  expect(markup()).toContain('stroke-opacity="0.04"')
})
