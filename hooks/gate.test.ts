import { test, expect } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

// Before /nibble:go Nibble is off: its hooks pass every event on untouched.
function offWorld(on: Parameters<TestBody>[1]) {
  on('env.get', () => ({ value: undefined }) as never)
  on('session.id', () => ({ value: 'never-switched-on' }) as never)
  on('fs.read', () => {
    throw new Error('ENOENT') // no flag file
  })
}

test('off by default: no rules join the system prompt', async ($, on) => {
  offWorld(on)
  on('prompt.compose', () => ({ sections: [{ id: 'base', text: 'b', scope: 'session' }] }) as never)
  const r = (await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['terminal'], outputStyle: null, tools: [], traits: [], sections: [] } as never)) as unknown as { sections: { id: string }[] }
  expect(r.sections.map(s => s.id)).toEqual(['base'])
})

test('off by default: the band draws nothing of its own', async ($, on) => {
  offWorld(on)
  const ui = await $.ui.mount({ plugin: 'nibble', component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false } } as never).catch(() => undefined)
  expect(ui ? await ui.find({ type: 'Text', text: /\$\d/ }) : undefined).toBeUndefined()
  await ui?.unmount()
})

test('off by default: the model cannot switch Nibble on through the Skill tool; other skills run', async ($, on) => {
  offWorld(on)
  on('tool.call', { tool: 'Skill' }, () => ({ result: 'ran' }) as never)
  const call = (skill: string) => $.tool.call({ tool: 'Skill', skill } as never) as Promise<{ deny?: string; result?: unknown }>
  expect((await call('nibble:go')).deny).toMatch(/Only the user can switch it on/)
  expect((await call('commit')).result).toBe('ran')
})

test('off by default: fetch and recall answer that Nibble is off', async ($, on) => {
  offWorld(on)
  for (const tool of ['mcp__nibble__fetch', 'mcp__nibble__recall'])
    expect(String((await $.tool.call({ tool, id: 'x', query: 'y' } as never)).result)).toMatch(/off in this session/)
})
