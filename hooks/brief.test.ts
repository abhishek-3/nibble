import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { briefText, byDepth, defs, mapText, notesTail } from './brief'

test('top-level definitions are found per language, in order, without duplicates', () => {
  expect(defs('a.ts', ['export function parse() {}', '  function inner() {}', 'export default class Invoice {}', 'export const MAX = 3', 'type Row = {}', 'function parse() {}'].join('\n'))).toEqual(['parse', 'Invoice', 'MAX', 'Row'])
  expect(defs('a.py', 'def load():\n    def inner():\nclass Store:\nasync def run():')).toEqual(['load', 'Store', 'run'])
  expect(defs('a.go', 'func Open() {}\nfunc (s *Store) Close() {}\ntype Store struct {}')).toEqual(['Open', 'Close', 'Store'])
  expect(defs('a.rs', 'pub fn open() {}\npub(crate) struct Store {}\nenum Mode {}\ntrait Run {}')).toEqual(['open', 'Store', 'Mode', 'Run'])
  expect(defs('a.rb', 'module Billing\nclass Invoice\ndef total')).toEqual(['Billing', 'Invoice', 'total'])
  expect(defs('a.txt', 'def nothing')).toEqual([])
  expect(defs('a.ts', Array.from({ length: 30 }, (_, i) => `function f${i}() {}`).join('\n'))).toHaveLength(12)
})

test('the map lists shallow paths first and stops at the cap', () => {
  expect(['src/deep/x.ts', 'a.ts', 'src/b.ts'].sort(byDepth)).toEqual(['a.ts', 'src/b.ts', 'src/deep/x.ts'])
  const entries = [['a.ts', ['one', 'two']], ['empty.ts', []], ['b.ts', ['three']]] as const
  expect(mapText(entries)).toBe('a.ts: one, two\nb.ts: three')
  expect(mapText(entries, 20)).toBe('a.ts: one, two')
})

test('notes keep their newest 4,000 characters, and the brief says what each part is', () => {
  expect(notesTail('x'.repeat(5_000))).toHaveLength(4_001)
  expect(notesTail('x'.repeat(5_000)).startsWith('…')).toBe(true)
  expect(briefText('api in src/api.ts', 'a.ts: one')).toBe(
    'Notes from the orchestrator (.nibble/notes.md; reuse them, do not rediscover them):\napi in src/api.ts\n\nRepo map (top-level definitions per file):\na.ts: one\n\nEnd your report with NOTES: lines (new facts only).',
  )
  expect(briefText('', '')).toBe('End your report with NOTES: lines (new facts only).')
})

function world(on: On, files: Record<string, string>, tracked: string[]) {
  const seen: string[] = []
  on('session.repo', () => ({ value: { root: '/p', origin: null } }) as never)
  on('session.cwd', () => ({ value: '/p' }))
  on('process.run', () => ({ value: { stdout: tracked.join('\0') + '\0', stderr: '', exitCode: 0 } }) as never)
  on('fs.read', (_, e) => {
    const t = files[e.path.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')]
    if (t === undefined) throw new Error('ENOENT')
    return { value: t }
  })
  on('store.get', () => ({ value: undefined }))
  on('state.get', () => ({ value: { value: undefined, version: 0 } }))
  on('state.set', () => ({ value: { isSet: true, version: 1 } }))
  on('ui.toast', () => ({ value: undefined }))
  on('agent.spawn', (_, e) => (seen.push(e.prompt), { model: e.model ?? 'inherit', agentId: 'w1' }))
  return seen
}

test('a worker prompt starts with the notes and the repo map', async ($, on) => {
  const seen = world(on, { '/p/.nibble/notes.md': 'db is sqlite', '/p/src/a.ts': 'export function parse() {}', '/p/README.md': 'def not_code' }, ['src/a.ts', 'README.md'])
  await $.agent.spawn({ tool_use_id: 't', prompt: 'Fix the parser.', description: 'd', subagentType: 'nibble:worker', parentModel: 'claude-opus-5-5', background: true, fork: false } as never)
  const prompt = seen[0]!
  expect(prompt).toContain('db is sqlite')
  expect(prompt).toContain('src/a.ts: parse')
  expect(prompt).not.toContain('README')
  expect(prompt.endsWith('Fix the parser.')).toBe(true)
})
