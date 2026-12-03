// The layout modes by value, apart from the table that runs them, so the
// grammar's tables read them without loading every layout
export const LAYOUT_MODE_VALUES = [
  'auto',
  'samplerows',
  'walkrows',
  'ordered',
  'tubemap',
  'tubemapref',
  'force',
] as const

export type LayoutModeValue = (typeof LAYOUT_MODE_VALUES)[number]
