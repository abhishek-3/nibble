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
