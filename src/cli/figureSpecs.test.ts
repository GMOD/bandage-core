import { readFileSync, readdirSync } from 'node:fs'

import { graphSpecOf } from '../grammar/read'
import { checkHonoured } from './graphData'

const specs = readdirSync('figures').filter(file => file.endsWith('.json'))

test.each(specs)(
  'figures/%s is a spec the reader accepts and bandage-figure honours',
  file => {
    const spec = graphSpecOf(
      JSON.parse(readFileSync(`figures/${file}`, 'utf8')),
    )
    expect(() => {
      checkHonoured(spec)
    }).not.toThrow()
  },
)
