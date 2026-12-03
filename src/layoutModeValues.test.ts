import { LAYOUT_MODE_VALUES } from './layoutModeValues'
import { LAYOUT_MODES } from './layoutModes'

test('the layout mode values are the table’s, in its order', () => {
  expect(LAYOUT_MODES.map(mode => mode.value)).toEqual([...LAYOUT_MODE_VALUES])
})
