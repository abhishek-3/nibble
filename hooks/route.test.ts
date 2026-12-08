import { test, expect } from 'claude-code/testing'
import type { On } from 'claude-code'

import { plan, readEstimate, readModel, WORKER } from './route'
import { switchedOn } from './testkit'

test('estimate and model are read from the spawn prompt', () => {
  expect(readEstimate('Fix it.\nEstimate: 20,000 tokens')).toBe(20000)
  expect(readEstimate('Estimate: 0 tokens')).toBeUndefined()
  expect(readEstimate('no numbers here')).toBeUndefined()
  expect(readModel('Model: claude-haiku-5-5\nEstimate: 5 tokens')).toBe('haiku')
  expect(readModel('The model: is fine')).toBeUndefined() // only a line that starts with Model:
})

test('the cheapest family no dearer than the session wins, startup cost included', () => {
  // No context reading: the flat price. Opus session, 20k of work, first guess 16k startup: haiku 36k beats opus 20k.
  const p = plan('Estimate: 20000 tokens', 'claude-opus-5-5', [])
  expect(p.family).toBe('haiku')
  expect(p.line).toBe('haiku worker: about <$0.01, $0.14 here')
})

test('when here is cheaper the worker still starts, and the line says so', () => {
  // 3k of work: the 16k startup outweighs the cheaper sonnet price.
  const p = plan('Model: sonnet\nEstimate: 3000 tokens', 'claude-opus-5-5', [])
  expect(p.family).toBe('sonnet') // the orchestrator's pick is kept
  expect(p.here! < p.there!).toBe(true)
  expect(p.line).toMatch(/^cheaper here: about \$0\.\d\d here, \$0\.\d\d as a sonnet worker$/)
})

// 4 requests, a sonnet worker from an opus session. Worker: 16k startup written once and read by the 3 later requests,
// plus new input written and output. Here: 4 x (context + growth) read, plus new input written and output at opus prices.
test('a long session (200k context) makes a 15k chunk cheaper as a worker', () => {
  const p = plan('Model: sonnet\nEstimate: 15000 tokens', 'claude-opus-5-5', [], 200_000)
  expect(p.there! < p.here!).toBe(true)
  expect(p.line).toBe('sonnet worker: about $0.11, $0.45 here')
})

test('a fresh session (20k context) keeps a 2k chunk here', () => {
  const p = plan('Model: sonnet\nEstimate: 2000 tokens', 'claude-opus-5-5', [], 20_000)
  expect(p.here! < p.there!).toBe(true)
  expect(p.line).toMatch(/^cheaper here: /)
})

test('no estimate or an unknown session model leaves the price out', () => {
  expect(plan('do it', 'claude-sonnet-5-5', [])).toEqual({ family: 'sonnet', line: 'no estimate' })
  expect(plan('Estimate: 10 tokens', 'gpt-4', []).family).toBeUndefined()
})

function engine(on: On, context?: number, worker: Record<string, unknown> = { id: 'w1', tokenCount: 75_000 }) {
  const data: Record<string, unknown> = {}
  const toasts: string[] = []
  const asked: (string | undefined)[] = []
  on('state.get', (_, e) => ({ value: { value: data['state:' + e.key], version: 1 } }))
  on('state.set', (_, e) => ((data['state:' + e.key] = (e as { value: unknown }).value), { value: { isSet: true, version: 2 } }))
  on('store.get', (_, e) => ({ value: data[e.key] }))
  on('store.set', (_, e) => ((data[e.key] = (e as { value: unknown }).value), { value: undefined }))
  on('ui.toast', (_, e) => (toasts.push(String((e as { text?: string }).text)), { value: undefined }))
  on('agent.spawn', (_, e) => (asked.push(e.model), { model: e.model ?? 'inherit', agentId: 'w1' }))
  on('session.repo', () => ({ value: null }))
  on('session.usage', () => {
    if (context === undefined) throw new Error('no usage')
    return { value: { startedAt: 0, context: { tokens: context, window: 1_000_000 }, rateLimits: [] } } as never
  })
  on('session.cwd', () => ({ value: '/p' }))
  on('fs.read', () => {
    throw new Error('ENOENT') // no rubric
  })
  on('agent.list', () => ({ value: [worker] }) as never)
  on('agent.report', (_, e) => ({ text: e.text }))
  return { data, toasts, models: asked }
}

const spawn = (prompt: string, subagentType = WORKER) =>
  ({ tool_use_id: 't1', prompt, description: 'd', subagentType, parentModel: 'claude-haiku-5-5', background: true, fork: false }) as never
const report = { agentId: 'w1', subagentType: WORKER, status: 'completed', text: 'Done.' } as never

test('a worker run is priced, warned, recorded and reported back', async ($, on) => {
  switchedOn(on)
  const { data, toasts, models } = engine(on)
  await $.agent.spawn(spawn('Estimate: 20000 tokens'))
  expect(models).toEqual(['haiku'])
  expect(toasts).toHaveLength(1) // a haiku session doing 20k here beats 36k as a worker
  const r = await $.agent.report(report)
  expect(r.text).toBe('Done.\n\n[nibble: estimate 20k, used 75k tokens; cheaper here: about <$0.01 here, <$0.01 as a haiku worker]')
  expect(data.costs).toEqual([{ family: 'haiku', tokens: 75_000, estimate: 20_000 }])
  expect(data['state:spent']).toEqual([
    { label: '1 worker cost more than doing it here', tokens: 0, note: '+$0.01', flag: true },
    { label: 'worker "d" (haiku)', tokens: 75_000, note: 'est. 20k' },
  ])
})

test("the session's context size from the engine prices the run", async ($, on) => {
  switchedOn(on)
  // Haiku session, 15k chunk: the flat price would warn, but 4 reads of a 400k context here cost more than a worker.
  const { toasts } = engine(on, 400_000)
  await $.agent.spawn(spawn('Estimate: 15000 tokens'))
  expect(toasts).toHaveLength(0)
  expect((await $.agent.report(report)).text).not.toContain('cheaper here') // the plan itself says the worker wins
})

test("the worker's real dollar cost, when the engine gives it, decides the receipt row", async ($, on) => {
  switchedOn(on)
  const { data } = engine(on, undefined, { id: 'w1', tokenCount: 75_000, cost: { usd: 0.5 } })
  await $.agent.spawn(spawn('Estimate: 20000 tokens'))
  await $.agent.report(report)
  expect((data['state:spent'] as { note?: string }[])[0]?.note).toMatch(/^\+\$0\.(49|50)$/)
})

test('other agent types pass through untouched', async ($, on) => {
  switchedOn(on)
  const { data, toasts, models } = engine(on)
  await $.agent.spawn(spawn('Estimate: 20000 tokens', 'Explore'))
  const r = await $.agent.report(report)
  expect(models).toEqual([undefined])
  expect(toasts).toHaveLength(0)
  expect(r.text).toBe('Done.')
  expect(data.costs).toBeUndefined()
})

test('a broken store never stops a worker', async ($, on) => {
  switchedOn(on)
  const asked: (string | undefined)[] = []
  on('store.get', () => {
    throw new Error('disk full')
  })
  on('agent.spawn', (_, e) => (asked.push(e.model), { model: e.model ?? 'inherit', agentId: 'w2' }))
  const r = await $.agent.spawn(spawn('Estimate: 20000 tokens'))
  expect(r.agentId).toBe('w2')
  expect(asked).toEqual([undefined])
})

test('a worker cannot call the app’s own tools, the main session can', async ($, on) => {
  switchedOn(on)
  on('tool.call', { tool: 'mcp__ccd_session__start_session' }, () => ({ result: 'started' }) as never)
  const call = { tool: 'mcp__ccd_session__start_session' } as never
  expect(((await $.tool.call({ tool: 'mcp__ccd_session__start_session', agentId: 'w1' } as never)) as { deny?: string }).deny).toMatch(/Nibble workers may not call/)
  expect((await $.tool.call(call)).result).toBe('started')
})

test('a worker cannot write into .nibble/, the main session and other paths are free', async ($, on) => {
  switchedOn(on)
  on('tool.call', { tool: 'Write' }, () => ({ result: 'written' }) as never)
  const w = (file_path: string, agentId?: string) => $.tool.call({ tool: 'Write', file_path, ...(agentId && { agentId }) } as never) as Promise<{ deny?: string; result?: unknown }>
  expect((await w('/p/.nibble/notes.md', 'w1')).deny).toMatch(/may not write to \.nibble/)
  expect((await w('C:\\p\\.nibble\\notes.md', 'w1')).deny).toMatch(/may not write to \.nibble/)
  expect((await w('/p/.NIBBLE/notes.md', 'w1')).deny).toMatch(/may not write to \.nibble/)
  expect((await w('/p/.nibble', 'w1')).deny).toMatch(/may not write to \.nibble/)
  expect((await w('/p/.nibble/notes.md')).result).toBe('written')
  expect((await w('/p/src/a.ts', 'w1')).result).toBe('written')
})

test("a worker's shell command may not name .nibble; the main session's may", async ($, on) => {
  switchedOn(on)
  on('tool.call', { tool: /^(Bash|PowerShell)$/ }, () => ({ result: { stdout: 'ran', stderr: '', interrupted: false } }) as never)
  const worker = (command: string, tool = 'Bash') => $.tool.call({ tool, command, agentId: 'w1' } as never)
  expect((await worker('echo x >> .nibble/notes.md')).deny).toMatch(/may not touch \.nibble/)
  expect((await worker('Set-Content .NIBBLE\rubric.md x', 'PowerShell')).deny).toMatch(/may not touch \.nibble/)
  for (const sneaky of ['x>.nibble/a', 'cat;.nibble/b', 'cp a $(pwd)/.nibble/c', 'tee <(.nibble/d)']) expect((await worker(sneaky)).deny).toMatch(/may not touch/)
  expect((await worker('cat src/nibble.ts')).deny).toBeUndefined()
  expect((await $.tool.call({ tool: 'Bash', command: 'cat .nibble/notes.md' } as never)).deny).toBeUndefined()
})
