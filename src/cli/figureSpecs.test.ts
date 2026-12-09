import { readFileSync, readdirSync } from 'node:fs'

import { graphSpecOf } from '../grammar/read'
import { checkHonoured, cliFallbacks } from './graphData'

const specs = readdirSync('figures').filter(file => file.endsWith('.json'))

test.each(specs)(
  'figures/%s is a spec the reader accepts and bandage-figure honours whole, with no key left out',
  file => {
    const spec = graphSpecOf(
      JSON.parse(readFileSync(`figures/${file}`, 'utf8')),
    )
    expect(() => {
      checkHonoured(spec)
    }).not.toThrow()
    expect(cliFallbacks(spec)).toEqual([])
  },
)
