import { CUT_PRESETS, WalkFile } from '@gmod/gfa-tabix'

import { parseRegion } from '../gbzCut'
import { panSNSample } from '../pansn'

import type { GraphData } from '../grammar/spec'

export const isUrl = (s: string) => /^https?:\/\//.test(s)

// The format data.format names, or else the one its url does: a gbz-base
// database, `hprc`, or a walk file; any other url is GFA text
export function dataFormat({ format, url = '' }: GraphData) {
  return (
    format?.type ??
    (url === 'hprc' || /\.gbz\.db$/i.test(url)
      ? 'gbz'
      : /\.walks\.gz$/i.test(url)
        ? 'walks'
        : 'gfa')
  )
}

function walkFile(walks: string, index: string | undefined) {
  return new WalkFile(
    isUrl(walks)
      ? index
        ? { walksUrl: walks, idxUrl: index }
        : { walksUrl: walks }
      : index
        ? { walksPath: walks, idxPath: index }
        : { walksPath: walks },
  )
}

// A window of a gfa-to-tabix walk file, `<prefix>.walks.gz` with its `.idx`
// beside it or under `index`, cut as the spec's data asks
export async function readWalkFile(
  data: GraphData & { url: string; region: string },
  resolve: (location: string) => string,
) {
  const { refName, start, end } = parseRegion(data.region)
  const { tables, sample } = await walkFile(
    resolve(data.url),
    data.index === undefined ? undefined : resolve(data.index),
  ).getGraphForRange(refName, start, end, {
    ...CUT_PRESETS.figure,
    context: data.context ?? CUT_PRESETS.figure.context,
    referenceSample: data.reference && panSNSample(data.reference),
    haplotypes: data.haplotypes && [...data.haplotypes],
    expand: data.expand && [...data.expand],
    links: data.links,
    nodeLimit: data.limits?.nodes,
  })
  return { tables, name: `${sample} ${data.region}` }
}
