import { test, expect, mock } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { order } from './crew'
import { switchedOn } from './testkit'

const PANE = { plugin: 'nibble', component: 'Pane', requestId: 'nibble-crew', props: {} } as const

const agent = (id: string, status: string, startTime: number, extra: Record<string, unknown> = {}) => ({
  id,
  description: `task ${id}`,
  label: id,
  type: 'nibble:worker',
  kind: 'local_agent',
  status,
  startTime,
  model: 'claude-haiku-5-5',
  effort: 'low',
  tokenCount: 12_000,
  tokenSamples: [1_000, 6_000, 12_000],
  cost: { usd: 0.02 },
  ...extra,
})

function world(on: Parameters<TestBody>[1], agents: unknown[]) {
  on('state.get', () => ({ value: { value: 3, version: 1 } }) as never)
  on('clock.now', () => ({ value: 100_000 }) as never)
  on('agent.list', () => ({ value: agents }) as never)
}

test('working agents come first, then the latest finished, eight at most', () => {
  const list = [agent('old', 'completed', 1), agent('busy', 'running', 2), agent('new', 'completed', 3)]
  expect((order(list as never) as typeof list).map(a => a.id)).toEqual(['busy', 'new', 'old'])
  expect(order(Array.from({ length: 12 }, (_, i) => agent(`a${i}`, 'completed', i)) as never)).toHaveLength(8)
})

test('the desktop pane shows totals, then Running and Finished cards with Nib, model, meta and a context bar', async ($, on) => {
  switchedOn(on)
  const usage = [{ input_tokens: 20_000, cache_read_input_tokens: 30_000, cache_creation_input_tokens: 0 }]
  world(on, [agent('w1', 'running', 40_000, { usage, contextWindowSize: 200_000 }), agent('w2', 'completed', 10_000, { model: 'claude-opus-5-5' }), { ...agent('main', 'running', 0), kind: 'in_process_teammate' }])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as never)
  for (const text of ['≈$0.04', '—', '1m 30s', 'Running · 1', 'Finished · 1', 'task w1', 'haiku 5.5', 'opus 5.5', 'ctx 25%  ·  12k tok  ·  $0.02  ·  1m 00s'])
    expect(await ui.find({ type: 'Text', text })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: 'task main' })).toBeUndefined() // only subagents
  const alts = (await ui.findAll({ type: 'Svg' })).map(s => String(s.props.alt))
  expect(alts).toContain('task w1: running')
  expect(alts).toContain('task w2: completed')
  expect(alts).toContain('context 25% full')
  await ui.unmount()
})

test('with no agents the pane shows a sleeping Nib; the terminal gets text Nibs', async ($, on) => {
  switchedOn(on)
  world(on, [])
  const empty = await $.ui.mount({ ...PANE, surface: 'desktop' } as never)
  expect(await empty.find({ type: 'Text', text: /No workers yet/ })).toBeTruthy()
  await empty.unmount()
})

test('the terminal pane draws a text Nib per agent and no SVG', async ($, on) => {
  switchedOn(on)
  world(on, [agent('w1', 'running', 40_000)])
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' } as never)
  expect(await ui.find({ type: 'Text', text: /\(•ᴗ•\)/ })).toBeTruthy()
  expect(await ui.findAll({ type: 'Svg' })).toHaveLength(0)
  await ui.unmount()
})

test('each subagent row in the agent list gets its Nib and model line; other rows pass through', async ($, on) => {
  switchedOn(on)
  const row = (a: Record<string, unknown>, surface: string) => ({ plugin: 'nibble', component: 'AgentRow', surface, props: { ...a, rowIds: [a.id], isHidden: false } }) as never
  const ui = await $.ui.mount(row(agent('w1', 'running', 0, { effort: 'high', model: 'claude-opus-5-5' }), 'desktop'))
  expect((await ui.findAll({ type: 'Svg' })).map(s => String(s.props.alt))).toEqual(['Nib: running'])
  expect(await ui.find({ type: 'Text', text: 'opus 5.5 · high effort  ·  12k tok' })).toBeTruthy()
  await ui.unmount()
  const term = await $.ui.mount(row(agent('w2', 'completed', 0), 'terminal'))
  expect(await term.find({ type: 'Text', text: /\(\^ᴗ\^\)/ })).toBeTruthy()
  await term.unmount()
})

test('each new batch of workers brings the Workers pane forward once', async ($, on) => {
  switchedOn(on)
  const opened: string[] = []
  let busy = true
  const clock = mock.clock(on)
  on('ui.open', (_, e) => (opened.push(String((e as { id?: string }).id)), { value: { isPlaced: true } }) as never)
  on('agent.list', () => ({ value: busy ? [agent('w1', 'running', 0)] : [] }) as never)
  on('state.get', () => ({ value: { value: 0, version: 1 } }) as never)
  on('state.set', () => ({ value: { isSet: true, version: 2 } }) as never)
  on('agent.spawn', () => ({ model: 'inherit', agentId: 'w' }) as never)
  const spawn = () => $.agent.spawn({ tool_use_id: 't', prompt: 'p', description: 'd', subagentType: 'Explore', background: true, fork: false } as never)
  await spawn()
  await spawn() // same batch: no second open
  expect(opened).toEqual(['nibble-crew'])
  busy = false
  await clock.advance(1000) // the beat sees nobody working and stops
  await spawn() // a new batch
  expect(opened).toEqual(['nibble-crew', 'nibble-crew'])
})

test('the pane shows what each priced worker saved against doing it here, and the total', async ($, on) => {
  switchedOn(on)
  const prices = { w1: { here: 0.47, there: 0.01, estimate: 3000 }, w2: { here: 0.05, there: 0.2 } }
  on('state.get', (_, e) => ({ value: { value: (e as { key: string }).key === 'priced' ? prices : 3, version: 1 } }) as never)
  on('clock.now', () => ({ value: 100_000 }) as never)
  on('agent.list', () => ({ value: [agent('w1', 'completed', 10_000, { cost: { usd: 0.01 } }), agent('w2', 'completed', 20_000, { cost: { usd: 0.15 } })] }) as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as never)
  for (const text of ['$0.36', 'est 3k  ·  $0.01 as worker  ·  $0.47 here  ·  saved $0.46', '$0.15 as worker  ·  $0.05 here  ·  cost $0.10 more'])
    expect(await ui.find({ type: 'Text', text })).toBeTruthy()
  await ui.unmount()
})

test('pane Nibs wear the matte tennis palette; the band keeps its own colours', async ($, on) => {
  switchedOn(on)
  world(on, [agent('w1', 'running', 40_000)])
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as never)
  const nib = (await ui.findAll({ type: 'Svg' })).map(s => String(s.props.source)).find(s => s.includes('<image'))
  expect(nib).toContain('id="m115b3b"') // haiku: Wimbledon green
  expect(nib).toContain('feComponentTransfer')
  await ui.unmount()
})
