import { readFileSync } from 'node:fs'

import { fragmentRuns } from '@gmod/gfa-tabix'

import { hostedRuns, hostedTables } from '../test_data/hosted/hostedTables'
import { linkPasses } from './nodeWidths'
import { loadGraph } from './pipeline'
import { foldThreads } from './threadFold'
import { foldThreadRuns } from './threadFoldRuns'

import type { Graph } from './types'

const THRESHOLDS = [50, 236, 1000, 5000]

// chr18:20,767,157: the carriers of a 2,040 bp insertion rejoin past 168 bp
// of the reference they skip
const SKIPPING = `S\ta\t*\tLN:i:1000
S\tb\t*\tLN:i:168
S\tc\t*\tLN:i:1000
S\tx\t*\tLN:i:2040
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\ta\t+\tx\t+\t0M
L\tx\t+\tc\t+\t0M
W\tref\t0\tchr\t0\t2168\t>a>b>c
W\th1\t1\tchr\t0\t4040\t>a>x>c
W\th2\t1\tchr\t0\t4040\t>a>x>c
W\th3\t1\tchr\t0\t2168\t>a>b>c`

// an insertion that skips two stretches of the reference, b and c, which
// other walks' insertions beside them make nodes of their own
const TWO_SKIPPED = `S\ta\t*\tLN:i:100
S\tb\t*\tLN:i:10
S\tc\t*\tLN:i:10
S\td\t*\tLN:i:100
S\tx\t*\tLN:i:200
S\ty\t*\tLN:i:60
S\tz\t*\tLN:i:60
L\ta\t+\tb\t+\t0M
L\tb\t+\tc\t+\t0M
L\tc\t+\td\t+\t0M
L\ta\t+\tx\t+\t0M
L\tx\t+\td\t+\t0M
L\tb\t+\ty\t+\t0M
L\ty\t+\tc\t+\t0M
L\tc\t+\tz\t+\t0M
L\tz\t+\td\t+\t0M
W\tref\t0\tchr\t0\t220\t>a>b>c>d
W\th1\t1\tchr\t0\t400\t>a>x>d
W\th2\t1\tchr\t0\t280\t>a>b>y>c>d
W\th3\t1\tchr\t0\t280\t>a>b>c>z>d`

const texts: [string, string, string | undefined][] = [
  ['skipping', SKIPPING, 'ref#0#chr'],
  ['two skipped', TWO_SKIPPED, 'ref#0#chr'],
  ...[
    'hprc_hbb.gfa',
    'hprc_gap571.gfa',
    'ecoli_pggb_subgraph.gfa',
    'pggb_chrY_palindrome.gfa',
    'cactus/cactus_240_280.gfa',
    'walks8/blocks.R.gfa',
    'walks8/clip.REF.gfa',
    'walks8/drawnedge.R.gfa',
    'walks8/follow.GRCh38.gfa',
    'walks8/interleaved.R.gfa',
    'walks8/orient.GRCh38.gfa',
    'walks8/records.GRCh38.gfa',
    'walks8/rejoin.GRCh38.gfa',
    'walks8/revisit.GRCh38.gfa',
    'walks8/skip.GRCh38.gfa',
    'walks8/strand.R.gfa',
  ].map((file): [string, string, undefined] => [
    file,
    readFileSync(`test_data/${file}`, 'utf8'),
    undefined,
  ]),
]

const HOSTED = [
  'hla-ii-default',
  'hla-ii-expanded',
  'sv-mul-1k-10k',
  'chr16-segdup',
]

type Fold = ReturnType<typeof foldThreads> | ReturnType<typeof foldThreadRuns>

const unwalked = (graph: Graph) =>
  graph.edges
    .filter(edge => linkPasses(edge) === 0)
    .map(edge => `${edge.from} ${edge.fromStrand} ${edge.to} ${edge.toStrand}`)

test.each(THRESHOLDS)(
  'no link of a fold at %d bp is walked by no haplotype at both its ends, in any fixture, cut or runs',
  threshold => {
    const folds: [string, Fold][] = [
      ...texts.map(([name, text, referencePath]): [string, Fold] => [
        name,
        foldThreads(
          loadGraph(text, name, referencePath ? { referencePath } : {}),
          threshold,
        ),
      ]),
      ...HOSTED.flatMap((name): [string, Fold][] => {
        const { refName, tables } = hostedTables(name)
        return [
          [`${name} cut`, foldThreads(loadGraph(tables, name), threshold)],
          [
            `${name} runs`,
            foldThreadRuns(
              name === 'chr16-segdup'
                ? hostedRuns(name)
                : fragmentRuns(tables, refName, []),
              threshold,
              { name },
            ),
          ],
        ]
      }),
    ]
    const read = folds.flatMap(([name, fold]) =>
      fold.folded ? [{ name, links: unwalked(fold.graph) }] : [],
    )
    expect(read.length).toBeGreaterThan(10)
    expect(read.filter(({ links }) => links.length > 0)).toEqual([])
  },
  // folds every fixture, cut and runs: some 15 s a threshold on a loaded box
  120_000,
)
