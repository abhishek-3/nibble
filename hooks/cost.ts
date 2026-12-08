// What a worker costs before it does any work, learned from this machine's past runs.
import type { Family } from './price'

// The two calls of the engine's `$.store` this file uses, so a test can pass a plain object.
export type Store = { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<unknown> }

export type Run = { family: Family; tokens: number; estimate: number } // tokens the run used, tokens we guessed for its work

// Measured 2026-12-08 from worker transcripts: ~55k cache-written on request 1, ~21k more on request 2.
// limit: learned from run tokens minus estimate (below). AgentInfo.usage sums a run's requests per model, so the
// first request's cache write is not readable; learn from it if the engine ever lists requests one by one.
export const FIRST_GUESS = 16_000
export const MIN_RUNS = 3 // runs of one family before its own median replaces the first guess
const KEEP = 50 // newest runs kept per family

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

// Tokens a worker of this family spends before its own work: run tokens minus the work we estimated.
export const startupCost = (runs: readonly Run[], family: Family): number => {
  const mine = runs.filter(r => r.family === family)
  if (mine.length < MIN_RUNS) return FIRST_GUESS
  return Math.max(0, Math.round(median(mine.map(r => r.tokens - r.estimate))))
}

// Adds a run, keeping the newest KEEP per family.
export const addRun = (runs: readonly Run[], run: Run): Run[] => {
  const same = runs.filter(r => r.family === run.family)
  const drop = same.length >= KEEP ? same[0] : undefined
  const next = drop ? runs.filter(r => r !== drop) : [...runs]
  return [...next, run]
}

const KEY = 'costs'

export async function loadRuns(store: Store): Promise<Run[]> {
  const v = await store.get(KEY)
  return Array.isArray(v) ? (v as Run[]).filter(r => r && typeof r.tokens === 'number' && typeof r.estimate === 'number') : []
}

export async function saveRun(store: Store, run: Run): Promise<void> {
  await store.set(KEY, addRun(await loadRuns(store), run))
}
