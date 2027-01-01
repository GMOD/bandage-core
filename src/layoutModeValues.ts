// apart from layoutModes, so the grammar's tables load no layout
export const LAYOUT_MODE_VALUES = [
  'anchored',
  'samplerows',
  'ordered',
  'tubemap',
  'tubemapref',
  'force',
] as const

export type LayoutModeValue = (typeof LAYOUT_MODE_VALUES)[number]
