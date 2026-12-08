import { test, expect } from 'claude-code/testing'
import type { On, SessionMessage } from 'claude-code'

import { clamp, hash, plan, stub, window } from './shelf'
import { switchedOn } from './testkit'

const body = (n: number, word = 'line') => Array.from({ length: n }, (_, i) => `${word} ${i + 1} of the file, padded to make it long enough`).join('\n')
const prompt = (text: string): SessionMessage => ({ role: 'user', text, toolUses: [], handle: `h-${text}` })
const use = (id: string, tool: string, input: Record<string, unknown>): SessionMessage => ({
  role: 'assistant',
  text: '',
  toolUses: [{ tool_use_id: id, tool, input }],
  handle: `h-${id}`,
})
const result = (id: string, text: string, isError = false): SessionMessage => ({
  role: 'user',
  text: '',
  toolUses: [],
  toolResults: [{ tool_use_id: id, text, isError }],
  handle: `h-r-${id}`,
})

// One big Read, one small Bash, one failed Bash, then three prompts: the old ones are shelved.
const transcript = (big = body(200)): SessionMessage[] => [
  prompt('look at a.ts'),
  use('t1', 'Read', { file_path: '/p/a.ts' }),
  result('t1', big),
  use('t2', 'Bash', { command: 'ls' }),
  result('t2', 'a.ts b.ts'),
  use('t3', 'Bash', { command: 'npm test' }),
  result('t3', body(200, 'FAIL'), true),
  prompt('second'),
  prompt('third'),
  prompt('fourth'),
]

test('stub keeps the first and last 10 lines and names the id', () => {
  const s = stub(body(30), 's-abcd1234-1', 'Read', '/p/a.ts', 900)
  const lines = s.split('\n')
  expect(lines[0]).toBe('line 1 of the file, padded to make it long enough')
  expect(lines[10]).toBe('…')
  expect(lines[20]).toBe('line 30 of the file, padded to make it long enough')
  expect(lines[21]).toBe('[shelved s-abcd1234-1 · Read /p/a.ts · 900 tok · fetch("s-abcd1234-1") for all of it]')
})

test('only big, old, successful results are shelved, and changed messages lose their handle', () => {
  const p = plan(transcript(), 'abcd1234', 0, new Set(), new Map([['/p/a.ts', 42]]))
  expect(p.worth).toBe(true)
  expect(p.shelved.map(s => [s.id, s.tool, s.target, s.file, s.hash])).toEqual([['s-abcd1234-1', 'Read', '/p/a.ts', '/p/a.ts', 42]])
  expect(p.messages[2]?.handle).toBeUndefined()
  expect(p.messages[2]?.toolResults?.[0]?.text).toContain('fetch("s-abcd1234-1")')
  expect(p.messages[4]?.handle).toBe('h-r-t2') // small: untouched
  expect(p.messages[6]?.handle).toBe('h-r-t3') // failed: never cut
})

test('results newer than three prompts stay, and a small saving shelves nothing', () => {
  const recent = transcript().slice(0, 8) // only two prompts after the read
  expect(plan(recent, 'abcd1234', 0, new Set(), new Map()).shelved).toHaveLength(0)
  // A body only just over the limit saves less than 15% of a transcript padded with a long prompt.
  const padded = [prompt('x'.repeat(20_000)), ...transcript(body(30))]
  expect(plan(padded, 'abcd1234', 0, new Set(), new Map()).worth).toBe(false)
})

test('a result that looks like it holds a key is never shelved', () => {
  // Fake keys, built from parts so secret scanners do not flag this file.
  const fakes = ['OPENAI_API_KEY=' + 'sk-' + 'abcdefghijklmnopqrstuvwxyz123456', 'AIza' + 'x'.repeat(35), 'hf_' + 'y'.repeat(32), 'github_pat_' + 'z'.repeat(64)]
  for (const key of fakes)
    expect(plan(transcript(`${body(100)}\n${key}`), 'abcd1234', 0, new Set(), new Map()).shelved).toHaveLength(0)
})

test('a read followed by an edit of that file is marked stale', () => {
  const ms = transcript()
  ms.splice(3, 0, use('e1', 'Edit', { file_path: '/p/a.ts' }))
  expect(plan(ms, 'abcd1234', 0, new Set(), new Map()).shelved[0]?.stale).toBe(true)
})

test('window gives the lines around the first match', () => {
  const w = window(body(100), 'line 50 ')
  expect(w?.split('\n')).toHaveLength(40)
  expect(w).toContain('line 50 of')
  expect(window(body(5), 'nope')).toBeUndefined()
  expect(hash('a')).not.toBe(hash('b'))
})

function world(on: On, files: Record<string, string>) {
  const norm = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
  on('session.id', () => ({ value: 'abcd1234-5678' }))
  on('session.repo', () => ({ value: { root: '/p', origin: null } }) as never)
  on('session.cwd', () => ({ value: '/p' }))
  on('clock.now', () => ({ value: 1000 }) as never)
  on('fs.read', (_, e) => {
    const t = files[norm(e.path)]
    if (t === undefined) throw new Error('ENOENT')
    return { value: t }
  })
  on('fs.write', (_, e) => ((files[norm(e.path)] = e.text), { value: undefined }) as never)
  const state: Record<string, unknown> = {}
  on('state.get', (_, e) => ({ value: { value: state[e.key], version: 0 } }) as never)
  on('state.set', (_, e) => ((state[e.key] = (e as { value: unknown }).value), { value: { isSet: true, version: 1 } }) as never)
  on('session.compact', () => ({ messages: [{ role: 'user', text: 'engine summary', toolUses: [] }] }))
}

test('compaction shelves to disk, and fetch gets it back exact, then around a match', async ($, on) => {
  switchedOn(on)
  const files: Record<string, string> = { '/p/a.ts': 'source v1' }
  world(on, files)
  const big = body(200)
  const r = await $.session.compact({ trigger: 'manual', messages: transcript(big) })
  expect(r.messages?.[2]?.toolResults?.[0]?.text).toContain('[shelved s-abcd1234-1')
  expect(files['/p/.nibble/shelf/abcd1234/s-abcd1234-1.txt']).toBe(big)
  expect(files['/p/.nibble/shelf/.gitignore']).toBe('*\n')
  const got = await $.tool.call({ tool: 'mcp__nibble__fetch', id: 's-abcd1234-1' } as never)
  expect(got.result).toBe(big)
  const part = String((await $.tool.call({ tool: 'mcp__nibble__fetch', id: 's-abcd1234-1', around: 'line 100 ' } as never)).result)
  expect(part.split('\n')).toHaveLength(40)
  expect(String((await $.tool.call({ tool: 'mcp__nibble__fetch', id: 's-abcd1234-9' } as never)).result)).toMatch(/expired: run the tool again/)
})

test('a file changed since it was read comes back marked out of date', async ($, on) => {
  switchedOn(on)
  const files: Record<string, string> = { '/p/a.ts': 'source v1' }
  world(on, files)
  on('tool.call', { tool: 'Read' }, () => ({ result: 'x', text: 'x' }) as never)
  await $.tool.call({ tool: 'Read', file_path: '/p/a.ts' } as never)
  await $.session.compact({ trigger: 'manual', messages: transcript() })
  files['/p/a.ts'] = 'source v2'
  expect(String((await $.tool.call({ tool: 'mcp__nibble__fetch', id: 's-abcd1234-1' } as never)).result)).toMatch(/^OUT OF DATE: read the file again\./)
})

test('a recent transcript is left to the engine', async ($, on) => {
  switchedOn(on)
  world(on, {})
  const r = await $.session.compact({ trigger: 'manual', messages: transcript().slice(0, 8) })
  expect(r.messages?.[0]?.text).toBe('engine summary')
})

test('clamp keeps whole lines at both ends of a long output, and leaves a short one', () => {
  expect(clamp(body(10))).toBeUndefined()
  const long = body(1000)
  const cut = clamp(long)!
  expect(cut.head.startsWith('line 1 of')).toBe(true)
  expect(cut.tail.endsWith('line 1000 of the file, padded to make it long enough')).toBe(true)
  expect(long.startsWith(cut.head + '\n')).toBe(true)
  expect(long.endsWith('\n' + cut.tail)).toBe(true)
  expect(cut.head.length + cut.tail.length).toBeLessThan(12_001)
})

test('a long command output is cut, shelved whole and fetched back exact; a failed one is left', async ($, on) => {
  switchedOn(on)
  const disk: Record<string, string> = {}
  world(on, disk)
  const long = body(1000)
  let fail = false
  on('tool.call', { tool: 'Bash' }, () => ({ result: { stdout: long, stderr: '', interrupted: false }, isError: fail }) as never)
  const r = await $.tool.call({ tool: 'Bash', command: 'cat big.log' } as never)
  const out = String((r.result as { stdout: string }).stdout)
  expect(out).toContain('shelved as s-abcd1234-1')
  expect(out.length).toBeLessThan(long.length / 3)
  expect(disk['/p/.nibble/shelf/abcd1234/s-abcd1234-1.txt']).toBe(long)
  expect((await $.tool.call({ tool: 'mcp__nibble__fetch', id: 's-abcd1234-1' } as never)).result).toBe(long)
  fail = true
  expect(((await $.tool.call({ tool: 'Bash', command: 'cat big.log' } as never)).result as { stdout: string }).stdout).toBe(long)
})
