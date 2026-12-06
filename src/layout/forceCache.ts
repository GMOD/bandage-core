import { engineKey, finishForce, forceRun } from '../pipeline'
import { shownWalksKey } from './laneRoom'

import type { EngineSettings, ForceRun, LayoutEngine } from '../pipeline'
import type { Graph, LayoutResult } from '../types'
import type { FitSize } from './fitAssumptions'
import type { ShownWalks } from './laneRoom'

// Force layouts by graph, settings and fit, so moving between two settings, or
// leaving a slow layout for a local one and coming back, picks the drawing up
// rather than running the engine again.
//
// Entries are the live position objects rather than copies, which a node drag
// mutates in place, so a layout comes back arranged the way it was left.
//
// Weak on the graph so nothing has to invalidate it: a graph is rebuilt by
// every load and dropped when the view clears, and its layouts go with it.
//
// The engine's run is filed without the walks shown, and each set of walks
// shown takes its own finish of it, so lifting a walk never runs the engine.

// Enough to hold the settings a comparison moves between; past that the one
// asked for longest ago goes, since a big graph's positions are megabytes.
const DEFAULT_SIZE = 4

export interface ForceLayoutCache {
  // The layout for these settings at this fit with these walks shown
  // (forceLayout's): the run in flight or already done where there is one,
  // else a new run of the engine. A run that throws leaves nothing behind.
  layout(
    graph: Graph,
    settings: EngineSettings,
    engine: LayoutEngine,
    fit?: FitSize,
    shown?: ShownWalks,
  ): Promise<{ result: LayoutResult; duration: number }>
  // The layout for these settings at this fit with these walks shown where
  // one has finished, for a caller that can draw this frame rather than await
  ready(
    graph: Graph,
    settings: EngineSettings,
    fit?: FitSize,
    shown?: ShownWalks,
  ): LayoutResult | undefined
  // Re-anchoring builds a new Graph with the same ids, lengths and edges. The
  // layouts follow it: a layout is filed under engineKey, which carries the
  // reference path that the rest of what the engine reads comes from.
  inherit(from: Graph, to: Graph): void
}

interface Entry {
  run: Promise<ForceRun>
  done?: ForceRun
  finished: Map<string, { result: LayoutResult; duration: number }>
  // the promise handed out for each set of walks shown, the same one to every
  // caller, so a host can tell a run it already holds
  handed: Map<string, Promise<{ result: LayoutResult; duration: number }>>
}

// the run finished with these walks shown, the same objects each time asked
function finished(entry: Entry, run: ForceRun, shown?: ShownWalks) {
  const key = shownWalksKey(shown)
  const hit = entry.finished.get(key)
  const done = hit ?? finishForce(run, shown)
  if (!hit) {
    entry.finished.set(key, done)
  }
  return done
}

function handedOut(entry: Entry, shown?: ShownWalks) {
  const key = shownWalksKey(shown)
  const hit = entry.handed.get(key)
  const promise = hit ?? entry.run.then(run => finished(entry, run, shown))
  if (!hit) {
    entry.handed.set(key, promise)
  }
  return promise
}

export function createForceLayoutCache(size = DEFAULT_SIZE): ForceLayoutCache {
  const caches = new WeakMap<Graph, Map<string, Entry>>()
  const cacheOf = (graph: Graph) => {
    let cache = caches.get(graph)
    if (!cache) {
      cache = new Map()
      caches.set(graph, cache)
    }
    return cache
  }
  const used = (cache: Map<string, Entry>, key: string) => {
    const entry = cache.get(key)
    if (entry) {
      cache.delete(key)
      cache.set(key, entry)
    }
    return entry
  }
  return {
    layout(graph, settings, engine, fit, shown) {
      const cache = cacheOf(graph)
      const key = engineKey(graph, settings, fit)
      const hit = used(cache, key)
      if (hit) {
        return handedOut(hit, shown)
      }
      if (cache.size >= size) {
        cache.delete(cache.keys().next().value!)
      }
      const started = performance.now()
      // Filed under the key read BEFORE the run: the settings that produce
      // this drawing are not necessarily the ones in hand when it lands, and
      // filing it under those would serve it up as a layout it is not.
      const entry: Entry = {
        run: forceRun(graph, settings, engine, fit).then(r => {
          const run = {
            ...r,
            duration: r.duration || performance.now() - started,
          }
          entry.done = run
          return run
        }),
        finished: new Map(),
        handed: new Map(),
      }
      entry.run.catch(() => {
        if (cache.get(key) === entry) {
          cache.delete(key)
        }
      })
      cache.set(key, entry)
      return handedOut(entry, shown)
    },
    ready(graph, settings, fit, shown) {
      const cache = caches.get(graph)
      const entry = cache && used(cache, engineKey(graph, settings, fit))
      return entry?.done && finished(entry, entry.done, shown).result
    },
    inherit(from, to) {
      const cache = caches.get(from)
      if (cache && from !== to) {
        caches.set(to, cache)
      }
    },
  }
}
