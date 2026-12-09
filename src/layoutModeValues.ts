// apart from layoutModes, so the grammar's tables load no layout
export const LAYOUT_MODE_VALUES = [
  'anchored',
  'samplerows',
  'walkrows',
  'ordered',
  'tubemap',
  'tubemapref',
  'force',
] as const

export type LayoutModeValue = (typeof LAYOUT_MODE_VALUES)[number]

export const ROWS_MODE: LayoutModeValue = 'walkrows'
