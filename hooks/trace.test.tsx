import { test, expect } from 'claude-code/testing'

import { biggest, keyOf, record, STALE_DAYS, tally } from './trace'
import type { Trace } from './trace'
import { switchedOn } from './testkit'

const DAY = 86_400_000

test('a call is keyed by file, command, pattern or connector', () => {
  expect(keyOf('Read', { file_path: '/p/src/api.ts' })).toBe('src/api.ts')
  expect(keyOf('Bash', { command: 'npm test --silent' })).toBe('npm test')
  expect(keyOf('Grep', { pattern: 'parseInvoice' })).toBe('Grep parseInvoice')
  expect(keyOf('mcp__github__get_issue', {})).toBe('mcp github')
})

test('record adds calls and tokens to the tool, the key and the agent, and trims a long key list', () => {
  let t: Trace = { byTool: {}, byKey: {}, byAgent: {}, unused: [], trackedDays: 0 }
  t = record(t, 'Read', 'src/a.ts', 'main', 100)
  t = record(t, 'Read', 'src/a.ts', 'worker w1', 50)
  expect(t.byTool.Read).toEqual({ calls: 2, tokens: 150 })
  expect(t.byKey['src/a.ts']).toEqual({ calls: 2, tokens: 150 })
  expect(t.byAgent['worker w1']).toEqual({ calls: 1, tokens: 50 })
  for (let i = 0; i < 200; i++) t = record(t, 'Read', `f${i}`, 'main', i)
  expect(Object.keys(t.byKey).length).toBeLessThanOrEqual(151)
  expect(biggest(t.byKey, 1)[0]?.[0]).toBe('f199')
  expect(t.byKey['f0']).toBeUndefined() // the smallest rows went
})

test('a connector idle for 14 days is listed, a called one is not, and tracking days count up', () => {
  const t0 = 1_000_000
  let u = tally({}, ['mcp github', 'mcp notion'], [], t0)
  expect(u.unused).toEqual([])
  u = tally(u.usage, ['mcp github', 'mcp notion'], ['mcp github'], t0 + STALE_DAYS * DAY)
  expect(u.unused).toEqual(['mcp notion'])
  expect(u.trackedDays).toBe(STALE_DAYS)
})

test('the pane lists the biggest tools and files; with no calls it says so', async ($, on) => {
  switchedOn(on)
  const state: Record<string, unknown> = {}
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 1 } }))
  on('state.set', (_, e) => ((state[e.key] = (e as { value: unknown }).value), { value: { isSet: true, version: 2 } }))
  on('tool.call', { tool: 'Read' }, () => ({ result: 'x', text: 'x'.repeat(8_000) }) as never)
  const PANE = { plugin: 'nibble', component: 'Pane', requestId: 'nibble-trace', props: {} } as never
  const empty = await $.ui.mount({ ...(PANE as object), surface: 'desktop' } as never)
  expect(await empty.find({ type: 'Text', text: /No tool calls yet/ })).toBeTruthy()
  await empty.unmount()
  await $.tool.call({ tool: 'Read', file_path: '/p/src/api.ts' } as never)
  const ui = await $.ui.mount({ ...(PANE as object), surface: 'desktop' } as never)
  expect(await ui.find({ type: 'Text', text: /src\/api\.ts\s+1 calls\s+2k tokens/ })).toBeTruthy()
  await ui.unmount()
})
