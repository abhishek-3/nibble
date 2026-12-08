import { test, expect } from 'claude-code/testing'
import type { On } from 'claude-code'

import { ADVICE, parseUsd, stateOf } from './budget'
import { switchedOn } from './testkit'

test('states by share spent: open under 50%, tight to 85%, over above', () => {
  expect(stateOf(4.99, 10)).toBe('open')
  expect(stateOf(5, 10)).toBe('tight')
  expect(stateOf(8.5, 10)).toBe('tight')
  expect(stateOf(8.51, 10)).toBe('over')
  expect(stateOf(20, 10)).toBe('over')
})

test('amounts parse, off clears, junk is rejected', () => {
  expect(parseUsd('5')).toBe(5)
  expect(parseUsd(' $2.50 ')).toBe(2.5)
  expect(parseUsd('off')).toBe(0)
  expect(parseUsd('')).toBe(0)
  expect(parseUsd('-3')).toBeUndefined()
  expect(parseUsd('five')).toBeUndefined()
})

function engine(on: On, spent: { usd: number }, broken = false) {
  const data: Record<string, unknown> = {}
  let version = 0
  on('state.get', (_, e) => {
    if (broken) throw new Error('boom')
    return { value: { value: data[e.key], version } }
  })
  on('state.set', (_, e) => ((data[e.key] = (e as { value: unknown }).value), ++version, { value: { isSet: true, version } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: {}, cost: { usd: spent.usd } } }) as never)
  const seen: (readonly string[] | undefined)[] = []
  on('prompt.submit', (_, e) => (seen.push(e.context), { text: e.text }))
  on('skill.prompt', (_, e) => ({ text: e.text }))
  return { data, seen }
}

const say = async ($: { skill: { prompt: (e: never) => Promise<{ text: string }> } }, args: string) =>
  (await $.skill.prompt({ skill: 'budget', pluginName: 'nibble', text: `NIBBLE_BUDGET_ARGS: ${args}`, frontmatter: {}, source: 'plugin' } as never)).text.replace('Reply with exactly this line and nothing else: ', '')
const prompt = { text: 'hi', wait: false, origin: { kind: 'composer' } } as never

test('no budget: prompts pass untouched', async ($, on) => {
  switchedOn(on)
  const { seen } = engine(on, { usd: 100 })
  await $.prompt.submit(prompt)
  expect(seen).toEqual([undefined])
})

test('a state change adds one advice line, once, and a later change adds the next', async ($, on) => {
  switchedOn(on)
  const spent = { usd: 1 }
  const { data, seen } = engine(on, spent)
  await say($ as never, '10')
  await $.prompt.submit(prompt) // 10% spent: open, nothing to say
  spent.usd = 6
  await $.prompt.submit(prompt) // tight
  await $.prompt.submit(prompt) // still tight: no repeat
  spent.usd = 9
  await $.prompt.submit(prompt) // over
  expect(seen).toEqual([undefined, [ADVICE.tight], undefined, [ADVICE.over]])
  expect(data.budget).toEqual({ usd: 10, told: 'over' })
})

test('the command shows, sets and clears the budget, and rejects junk', async ($, on) => {
  switchedOn(on)
  engine(on, { usd: 1.5 })
  expect((await say($ as never, ''))).toBe('No budget set. $1.50 spent. Set one with /nibble:budget <usd>.')
  expect((await say($ as never, '5'))).toBe('Budget set to $5.00. $1.50 spent so far.')
  expect((await say($ as never, ''))).toBe('Budget $5.00: $1.50 spent (30%), open.')
  expect((await say($ as never, 'lots'))).toContain('Not a dollar amount')
  expect((await say($ as never, 'off'))).toBe('Budget cleared.')
})

test('a prompt still goes through when the budget cannot be read', async ($, on) => {
  switchedOn(on)
  const { seen } = engine(on, { usd: 1 }, true)
  await $.prompt.submit(prompt)
  expect(seen).toEqual([undefined])
})
