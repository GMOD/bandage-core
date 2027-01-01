/// <reference types="node" />

import { access, open, readFile } from 'node:fs/promises'
import path from 'node:path'

import { TabixIndexedFile } from '@gmod/tabix'

import { foldedWalks, threadsFoldBp } from '../foldedWalks'
import {
  cutGbzRegion,
  gbzLocations,
  haplotypeIndexBeside,
  openGbz,
  parseRegion,
} from '../gbzCut'
import { decodeText } from './decodeText'
import {
  dataFormat,
  isUrl,
  readWalkFile,
  unabridgedRefusal,
  walkFile,
} from './graphData'

import type { GraphData, GraphSpec } from '../grammar/spec'
import type { ByteSource } from '@gmod/gbz-base'
import type { AbridgedCut } from '@gmod/gfa-tabix'

// The files and urls the commands read: a graph whole or a window of one, and
// text or an indexed file beside it

// a file or url read by range, which is all gbz-base asks of one
function byteSource(location: string): ByteSource {
  if (isUrl(location)) {
    return {
      async read(length, position) {
        const res = await fetchOk(location, {
          headers: { range: `bytes=${position}-${position + length - 1}` },
        })
        if (res.status !== 206) {
          throw new Error(
            `${location} ignored the Range request (HTTP ${res.status})`,
          )
        }
        return new Uint8Array(await res.arrayBuffer())
      },
    }
  }
  const handle = open(location)
  return {
    async read(length, position) {
      const buffer = new Uint8Array(length)
      const { bytesRead } = await (
        await handle
      ).read(buffer, 0, length, position)
      return buffer.subarray(0, bytesRead)
    },
  }
}

async function fetchOk(location: string, init?: RequestInit) {
  const res = await fetch(location, init)
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} reading ${location}`)
  }
  return res
}

export async function text(location: string) {
  const bytes = isUrl(location)
    ? new Uint8Array(await (await fetchOk(location)).arrayBuffer())
    : await readFile(location)
  return decodeText(bytes)
}

export function tabixFile(file: string, index: string) {
  const csi = index.endsWith('.csi')
  return new TabixIndexedFile(
    isUrl(file)
      ? { url: file, ...(csi ? { csiUrl: index } : { tbiUrl: index }) }
      : { path: file, ...(csi ? { csiPath: index } : { tbiPath: index }) },
  )
}

async function exists(location: string) {
  try {
    await (isUrl(location)
      ? fetchOk(location, { method: 'HEAD' })
      : access(location))
    return true
  } catch {
    return false
  }
}

// What `read` gives, or undefined where a file it reads is not there. A file
// that is there and cannot be read is an error
export async function readIfThere<T>(read: () => Promise<T>) {
  try {
    return await read()
  } catch (e) {
    if (e instanceof Error && /\bHTTP 404\b|\bENOENT\b/.test(e.message)) {
      return undefined
    }
    throw e
  }
}

// As the plugin's adapter does, a database with no index named takes the
// haplotype index beside it
async function siblingIndex(db: string) {
  const sibling = haplotypeIndexBeside(db)
  return sibling && (await exists(sibling)) ? sibling : undefined
}

const refuse = (message: string): never => {
  throw new Error(message)
}

function honoured(abridged: AbridgedCut, region: string) {
  const refusal = unabridgedRefusal(abridged, region)
  return refusal === undefined ? abridged : refuse(refusal)
}

// What bandage-figure draws. A spec that folds a walk file's walks to threads
// reads them as runs, as the JBrowse graph plugin and jb2hubs do. One that draws
// what runs lack, or a file that has none, reads the region's cut. A command has
// memory that a page has not, so it folds however many stretches the region holds
export async function readFigureSource(spec: GraphSpec, base: string) {
  const { data = {} } = spec
  const { url, region } = data
  const resolve = (location: string) =>
    isUrl(location) ? location : path.resolve(base, location)
  const read =
    url !== undefined && region !== undefined && dataFormat(data) === 'walks'
      ? await foldedWalks(
          walkFile(
            resolve(url),
            data.index === undefined ? undefined : resolve(data.index),
          ),
          { ...spec, data: { ...data, region } },
          { maxStretches: Infinity },
        )
      : undefined
  return read === undefined || region === undefined
    ? readSource(spec, base)
    : { ...read, abridged: honoured(read.abridged, region) }
}

function foldsToThreads(spec: GraphSpec, region: string) {
  const { start, end } = parseRegion(region)
  return threadsFoldBp(spec, end - start) !== undefined
}

export async function readSource(spec: GraphSpec, base: string) {
  const resolve = (location: string) =>
    isUrl(location) ? location : path.resolve(base, location)
  const data = spec.data ?? {}
  const url = data.url ?? refuse('a spec names its graph as data.url')
  const format = dataFormat(data)
  const cut = () => ({
    ...data,
    url,
    region: data.region ?? refuse(`a ${format} graph is cut for a data.region`),
  })
  return format === 'gfa'
    ? { source: await text(resolve(url)), name: path.basename(url) }
    : format === 'walks'
      ? readWalkFile(cut(), resolve, {
          contained: foldsToThreads(spec, cut().region),
        }).then(({ tables, name, abridged }) => ({
          source: tables,
          name,
          abridged: honoured(abridged, cut().region),
        }))
      : format === 'gbz'
        ? readGbz(spec, cut(), resolve)
        : refuse(`no command here reads a ${format} graph`)
}

async function readGbz(
  spec: GraphSpec,
  data: GraphData & { url: string; region: string },
  resolve: (location: string) => string,
) {
  const { db, index } = gbzLocations({ db: data.url, index: data.index })
  const indexLocation = index ? resolve(index) : await siblingIndex(resolve(db))
  const cut = await cutGbzRegion(
    await openGbz(
      byteSource(resolve(db)),
      indexLocation ? byteSource(indexLocation) : undefined,
    ),
    {
      region: data.region,
      referenceSample: data.reference,
      haplotypes: data.haplotypes ? [...data.haplotypes] : undefined,
      context: data.context,
      // the strip measures whole walks, which a cut only follows when asked
      snarls: data.snarls ?? (spec.rows?.show ? 'overlapping' : undefined),
      nodeLimit: data.limits?.nodes,
    },
  )
  return { source: cut.text, name: `${cut.sample} ${data.region}` }
}
