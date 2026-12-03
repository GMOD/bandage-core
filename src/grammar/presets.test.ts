import {
  LANE_COLOR_PRESETS,
  NODE_COLOR_PRESETS,
  NODE_WIDTH_PRESETS,
  presetOf,
} from './presets'
import { readGraphSpec } from './read'

test('every colour and width menu entry the flat settings had has a preset', () => {
  expect(NODE_COLOR_PRESETS.map(p => p.label)).toEqual([
    'Auto',
    'Uniform',
    'Random',
    'Rainbow',
    'Depth',
    'Node length',
    'Stable rank',
    'Reference position',
    'Grey',
  ])
  expect(NODE_WIDTH_PRESETS.map(p => p.label)).toEqual([
    'By walks',
    'By depth',
    'By frequency',
    'Uniform',
  ])
})

test('every preset reads as a spec', () => {
  for (const { channel } of NODE_COLOR_PRESETS) {
    expect(
      readGraphSpec({ nodes: { encoding: { color: channel } } }).problems,
    ).toBeUndefined()
  }
  for (const { channel } of NODE_WIDTH_PRESETS) {
    expect(
      readGraphSpec({ nodes: { encoding: { strokeWidth: channel } } }).problems,
    ).toBeUndefined()
  }
})

test('each preset finds itself', () => {
  for (const preset of NODE_COLOR_PRESETS) {
    expect(presetOf(NODE_COLOR_PRESETS, preset.channel)).toBe(preset)
  }
  for (const preset of NODE_WIDTH_PRESETS) {
    expect(presetOf(NODE_WIDTH_PRESETS, preset.channel)).toBe(preset)
  }
  for (const preset of LANE_COLOR_PRESETS) {
    expect(presetOf(LANE_COLOR_PRESETS, preset.channel)).toBe(preset)
  }
})

test('a channel the dropdown did not write finds the preset it draws as', () => {
  expect(
    presetOf(NODE_COLOR_PRESETS, {
      field: 'position',
      scale: { domainMin: 1, domainMax: 9 },
    })?.value,
  ).toBe('position')
  expect(presetOf(NODE_COLOR_PRESETS, { field: 'order' })?.value).toBe(
    'rainbow',
  )
  expect(
    presetOf(NODE_WIDTH_PRESETS, {
      field: 'depth',
      scale: { range: [1, 9] },
    })?.value,
  ).toBe('walks')
  expect(presetOf(NODE_WIDTH_PRESETS, { value: 9 })?.value).toBe('uniform')
})

test('a channel no preset states finds none', () => {
  expect(presetOf(NODE_COLOR_PRESETS, { value: '#ff0000' })).toBeUndefined()
  expect(
    presetOf(NODE_COLOR_PRESETS, {
      field: 'depth',
      scale: { scheme: 'blue' },
    }),
  ).toBeUndefined()
})
