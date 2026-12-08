import { test, expect } from 'claude-code/testing'
import type { On } from 'claude-code'

import { bm25, chunk, rank, render, terms } from './recall'
import { switchedOn } from './testkit'

test('terms split camelCase and lowercase; chunks are 40 lines with 1-based ranges', () => {
  expect(terms('readFileSync(path)')).toEqual(['read', 'file', 'sync', 'path'])
  const lines = Array.from({ length: 95 }, (_, i) => `line ${i + 1}`).join('\n') + '\n'
  expect(chunk('a.ts', lines).map(c => [c.start, c.end])).toEqual([[1, 40], [41, 80], [81, 95]])
})

test('a chunk that holds the rare query word outranks one that holds a common one', () => {
  const docs = ['alpha beta gamma', 'alpha alpha alpha', 'delta epsilon alpha', 'zeta quasar alpha']
  const scores = bm25('quasar', docs)
  expect(scores[3]).toBeGreaterThan(0)
  expect(scores.slice(0, 3)).toEqual([0, 0, 0])
  const chunks = docs.map((text, i) => ({ path: `f${i}.ts`, start: 1, end: 1, text }))
  expect(rank('quasar alpha', chunks, 2)[0]?.chunk.path).toBe('f3.ts')
})

test('a shelved chunk is labelled stale-able and the output is capped', () => {
  const hit = { chunk: { path: '.nibble/shelf/abcd1234/s-abcd1234-3.txt', start: 1, end: 5, text: 'old output' }, score: 1.5 }
  expect(render([hit])).toBe('.nibble/shelf/abcd1234/s-abcd1234-3.txt:1-5 (1.50) [shelved output, may be stale; fetch("s-abcd1234-3") checks it]\nold output')
  const big = { chunk: { path: 'a.ts', start: 1, end: 40, text: 'x'.repeat(5_000) }, score: 1 }
  expect(render([big, big], 6_000).length).toBeLessThanOrEqual(6_000)
})

function world(on: On, files: Record<string, string>, tracked: string[], exitCode = 0) {
  on('session.repo', () => ({ value: { root: '/p', origin: null } }) as never)
  on('session.cwd', () => ({ value: '/p' }))
  on('session.id', () => ({ value: 'abcd1234-ffff' }))
  on('process.run', () => ({ value: { stdout: tracked.join('\0') + '\0', stderr: 'fatal: not a git repository', exitCode } }) as never)
  on('fs.list', (_, e) => {
    const dir = e.path.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')
    if (dir === '/p/.nibble/shelf/abcd1234') return { value: [{ name: 's-abcd1234-1.txt', kind: 'file', size: 1, isLink: false }] } as never
    return { value: [{ name: 'evil.ts', kind: 'file', size: 1, isLink: true }] } as never // a link in the repo folder
  })
  on('fs.read', (_, e) => {
    const t = files[e.path.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '')]
    if (t === undefined) throw new Error('ENOENT')
    return { value: t }
  })
}

test('recall finds code, skips links and non-source files, and reads this session’s shelf', async ($, on) => {
  switchedOn(on)
  world(on, { '/p/a.ts': 'export function parseInvoice() {}', '/p/notes.bin': 'parseInvoice', '/p/evil.ts': 'parseInvoice secret', '/p/.nibble/shelf/abcd1234/s-abcd1234-1.txt': 'parseInvoice output' }, ['a.ts', 'notes.bin', 'evil.ts'])
  const text = String((await $.tool.call({ tool: 'mcp__nibble__recall', query: 'parseInvoice' } as never)).result)
  expect(text).toContain('a.ts:1-1')
  expect(text).toContain('[shelved output')
  expect(text).not.toContain('notes.bin')
  expect(text).not.toContain('evil.ts')
})

test('outside a git repo it says so, and an empty query asks for words', async ($, on) => {
  switchedOn(on)
  world(on, {}, [], 128)
  expect(String((await $.tool.call({ tool: 'mcp__nibble__recall', query: 'x' } as never)).result)).toMatch(/recall failed: no file list to search .*recall needs a git repo/)
  expect(String((await $.tool.call({ tool: 'mcp__nibble__recall', query: '  ' } as never)).result)).toMatch(/Give a query/)
})
