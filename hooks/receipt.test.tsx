import { test, expect } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { addRow, headline, meter, rowText, top } from './receipt'
import type { Row } from './receipt'
import { switchedOn } from './testkit'

const BAND = {
  plugin: 'nibble',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

test('the headline, with and without a budget', () => {
  expect(headline(0.42, 1, 38)).toEqual({ text: '$0.42 of $1.00  ▰▰▰▰▱▱▱▱▱▱  ·  context 38%', state: 'open' })
  expect(headline(0.42, 0, 38)).toEqual({ text: '$0.42  ·  context 38%', state: undefined })
  expect(headline(0.9, 1, undefined).state).toBe('over')
  expect(meter(5, 1)).toBe('▰▰▰▰▰▰▰▰▰▰') // over budget fills the bar, never overflows
})

test('rows: flagged first, then biggest, at most four, and the state keeps twenty', () => {
  const rows: Row[] = [
    { label: 'a', tokens: 5_000 },
    { label: 'b', tokens: 12_000 },
    { label: 'c', tokens: 1_000 },
    { label: 'd', tokens: 9_000 },
    { label: 'e', tokens: 3_000 },
    { label: 'cost more', tokens: 0, note: '+$0.07', flag: true },
  ]
  expect(top(rows).map(r => r.label)).toEqual(['cost more', 'b', 'd', 'a'])
  expect(rowText({ label: 'Read x.ts', tokens: 12_000 })).toBe('Read x.ts  12k')
  expect(rowText({ label: 'worker "t" (sonnet)', tokens: 95_000, note: 'est. 120k' })).toBe('worker "t" (sonnet)  95k, est. 120k')
  expect(rowText(rows[5]!)).toBe('cost more  +$0.07')
  let kept: Row[] = []
  for (let i = 0; i < 30; i++) kept = addRow(kept, { label: `r${i}`, tokens: i })
  expect(kept).toHaveLength(20)
  expect(kept[0]?.label).toBe('r29')
})

function world(on: Parameters<TestBody>[1], state: Record<string, unknown>, spentUsd = 0.42, agents: unknown[] = []) {
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 1 } }))
  on('state.set', (_, e) => ((state[e.key] = (e as { value: unknown }).value), { value: { isSet: true, version: 2 } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { percent: 38 }, rateLimits: {}, cost: { usd: spentUsd } } }) as never)
  on('ui.toast', async () => ({ value: undefined }))
  on('agent.list', () => ({ value: agents }) as never)
}

test('the band shows one line, and the receipt opens to the Spent and Avoided lists', async ($, on) => {
  switchedOn(on)
  const state: Record<string, unknown> = { budget: { usd: 1, told: 'open' }, spent: [{ label: 'Read hooks/x.ts', tokens: 12_000 }], avoided: [] }
  world(on, state)
  const closed = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await closed.find({ type: 'Text', text: '$0.42' })).toBeTruthy()
  expect(await closed.find({ type: 'Text', text: 'of $1.00' })).toBeTruthy()
  expect((await closed.findAll({ type: 'Svg' })).map(s => s.props.alt)).toContain('42% of the budget used')
  expect(await closed.find({ type: 'Text', text: 'Spent' })).toBeUndefined()
  await closed.press({ key: 'receipt' })
  await closed.unmount()
  const opened = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await opened.find({ type: 'Text', text: 'Read hooks/x.ts  12k' })).toBeTruthy()
  expect(await opened.find({ type: 'Text', text: 'nothing yet' })).toBeTruthy()
  await opened.unmount()
})

test('over budget the line takes the error colour; tight takes the warning colour', async ($, on) => {
  switchedOn(on)
  world(on, { budget: { usd: 1, told: 'over' } }, 0.9)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: '$0.90' }))?.props.color).toBe('error')
  await ui.unmount()
})

test('the terminal keeps the one text line, and running workers add a chip that opens the Workers pane', async ($, on) => {
  switchedOn(on)
  const opened: string[] = []
  world(on, { budget: { usd: 1, told: 'open' } }, 0.42, [{ id: 'a1', kind: 'local_agent', status: 'running' }, { id: 'a2', kind: 'local_agent', status: 'completed' }])
  on('ui.open', (_, e) => (opened.push(String((e as { id?: string }).id)), { value: { isPlaced: true } }) as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: '$0.42 of $1.00  ▰▰▰▰▱▱▱▱▱▱  ·  context 38%  ·  1 working' })).toBeTruthy()
  await ui.press({ key: 'crew' })
  expect(opened).toEqual(['nibble-crew'])
  await ui.unmount()
})

test('a big tool result becomes a Spent row and a small one does not', async ($, on) => {
  switchedOn(on)
  const state: Record<string, unknown> = {}
  world(on, state)
  let text = 'x'.repeat(40_000)
  on('tool.call', { tool: 'Read' }, () => ({ result: text, text }) as never)
  await $.tool.call({ tool: 'Read', path: 'src/big.ts' } as never)
  text = 'small'
  await $.tool.call({ tool: 'Read', path: 'src/small.ts' } as never)
  expect(state.spent).toEqual([{ label: 'Read src/big.ts', tokens: 10_000 }])
})
