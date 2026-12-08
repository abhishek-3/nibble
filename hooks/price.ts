// What one token costs on each model family. One table, so a price change is one edit.
// Source: Anthropic's published price list (platform.claude.com/docs/en/about-claude/pricing), 2026-12-07.
// Haiku uses the rate for prompts up to 100k tokens.

export type Family = 'fable' | 'opus' | 'sonnet' | 'haiku'

// US dollars per million tokens.
export const PRICE: Record<Family, { input: number; output: number }> = {
  fable: { input: 8, output: 40 },
  opus: { input: 4, output: 20 },
  sonnet: { input: 2, output: 10 },
  haiku: { input: 0.1, output: 0.5 },
}

// Prompt-cache prices as multiples of a family's input price (Anthropic's list, same source): a cache read
// costs 0.1x, a five-minute cache write 1.25x. Output is already in PRICE (5x input on every family).
export const CACHE_READ = 0.1
export const CACHE_WRITE = 1.25

// Agent work is mostly reading: assume this share of a chunk's tokens are input and the rest output.
// Limit: a guess, not measured; replace it with the real split from the Trace data once it records one.
export const INPUT_SHARE = 0.8

// "claude-opus-5-5", "opus", "Opus 5.5" -> 'opus'. Anything else: undefined.
export const familyOf = (model: string): Family | undefined =>
  /fable|opus|sonnet|haiku/.exec(model.toLowerCase())?.[0] as Family | undefined

// Dollars for `tokens` tokens of work on a family.
export const usd = (family: Family, tokens: number): number => {
  const p = PRICE[family]
  return (tokens * (INPUT_SHARE * p.input + (1 - INPUT_SHARE) * p.output)) / 1e6
}

// Families no dearer than `family` (itself included), cheapest first: the candidates for a worker.
export const notDearerThan = (family: Family): Family[] => {
  const rate = (f: Family) => PRICE[f].input * INPUT_SHARE + PRICE[f].output * (1 - INPUT_SHARE)
  return (Object.keys(PRICE) as Family[]).filter(f => rate(f) <= rate(family)).sort((a, b) => rate(a) - rate(b))
}

// Requests a chunk takes: measured 2026-12-08, a small chunk took 4-5 requests; one more per 8k tokens of
// estimate past 32k. A guess from a handful of worker transcripts; replace it once Trace records requests.
export const requestsFor = (estimate: number): number => Math.max(4, Math.ceil(estimate / 8_000))

// The chunk's own tokens: INPUT_SHARE new input (written to the cache once, then read back on later requests:
// on average half of it is in the context per request), the rest output. Same split on both sides.
const work = (f: Family, estimate: number) => {
  const p = PRICE[f]
  const input = estimate * INPUT_SHARE
  return { growth: input / 2, dollars: input * p.input * CACHE_WRITE + estimate * (1 - INPUT_SHARE) * p.output }
}

// Dollars to do the chunk in the session: every request cache-reads the session's whole current context.
export const hereUsd = (f: Family, context: number, estimate: number): number => {
  const w = work(f, estimate)
  return (requestsFor(estimate) * (context + w.growth) * PRICE[f].input * CACHE_READ + w.dollars) / 1e6
}

// Dollars as a worker: request 1 cache-writes its startup context, each later request cache-reads it.
export const workerUsd = (f: Family, startup: number, estimate: number): number => {
  const w = work(f, estimate)
  const p = PRICE[f].input
  const n = requestsFor(estimate)
  return (startup * p * CACHE_WRITE + ((n - 1) * startup + n * w.growth) * p * CACHE_READ + w.dollars) / 1e6
}
