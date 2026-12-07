import { expect, test } from 'claude-code/testing'

import { addRun, FIRST_GUESS, loadRuns, saveRun, startupCost } from './cost'
import type { Run } from './cost'
import { familyOf, notDearerThan, PRICE, usd } from './price'

const run = (family: Run['family'], tokens: number, estimate: number): Run => ({ family, tokens, estimate })

test('family comes from any spelling of a model', () => {
  expect(familyOf('claude-opus-5-5')).toBe('opus')
  expect(familyOf('Sonnet 5.5')).toBe('sonnet')
  expect(familyOf('gpt-4')).toBeUndefined()
})

test('usd prices a chunk by the family, cheaper families cost less', () => {
  // 1M tokens, 80% input and 20% output: sonnet 0.8 * $2 + 0.2 * $10 = $3.60
  expect(Math.abs(usd('sonnet', 1e6) - 3.6)).toBeLessThan(1e-9)
  expect(usd('haiku', 1e6)).toBeLessThan(usd('sonnet', 1e6))
  expect(usd('sonnet', 1e6)).toBeLessThan(usd('opus', 1e6))
  expect(usd('opus', 1e6)).toBeLessThan(usd('fable', 1e6))
  expect(PRICE.fable.output).toBeGreaterThan(PRICE.fable.input)
})

test('candidates are the families no dearer than the session model, cheapest first', () => {
  expect(notDearerThan('opus')).toEqual(['haiku', 'sonnet', 'opus'])
  expect(notDearerThan('haiku')).toEqual(['haiku'])
})

test('startup cost is the first guess until a family has three runs, then its median', () => {
  expect(startupCost([], 'sonnet')).toBe(FIRST_GUESS)
  const two = [run('sonnet', 90_000, 40_000), run('sonnet', 80_000, 30_000)]
  expect(startupCost(two, 'sonnet')).toBe(FIRST_GUESS)
  const three = [...two, run('sonnet', 120_000, 20_000)] // overheads 50k, 50k, 100k
  expect(startupCost(three, 'sonnet')).toBe(50_000)
  expect(startupCost(three, 'haiku')).toBe(FIRST_GUESS) // another family's runs do not count
})

test('a run that used less than its estimate never gives a negative startup cost', () => {
  const runs = [run('haiku', 1_000, 5_000), run('haiku', 2_000, 5_000), run('haiku', 3_000, 5_000)]
  expect(startupCost(runs, 'haiku')).toBe(0)
})

test('only the newest 50 runs of a family are kept', () => {
  let runs: Run[] = []
  for (let i = 0; i < 52; i++) runs = addRun(runs, run('opus', 1000 + i, 0))
  runs = addRun(runs, run('haiku', 5, 0))
  expect(runs.filter(r => r.family === 'opus')).toHaveLength(50)
  expect(runs.find(r => r.family === 'opus')?.tokens).toBe(1002) // the two oldest went
  expect(runs.filter(r => r.family === 'haiku')).toHaveLength(1)
})

test('runs survive in the plugin store and bad entries are ignored', async () => {
  const data: Record<string, unknown> = { costs: [{ nonsense: true }, run('sonnet', 100, 10)] }
  const store = { get: async (k: string) => data[k], set: async (k: string, v: unknown) => void (data[k] = v) }
  expect(await loadRuns(store)).toEqual([run('sonnet', 100, 10)])
  await saveRun(store, run('haiku', 200, 50))
  expect((data.costs as Run[]).map(r => r.family)).toEqual(['sonnet', 'haiku'])
})
