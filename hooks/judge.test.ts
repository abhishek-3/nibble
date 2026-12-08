import { test, expect } from 'claude-code/testing'
import type { On } from 'claude-code'

import { criteriaFor, judgeFor, parseVerdict, summary } from './judge'
import { switchedOn } from './testkit'

const RUBRIC = ['# Rubric', '## all', '- No keys in code', '## api client', '- Retries on 429', '## docs', '- README updated'].join('\n')

test('rubric sections, judge choice and verdict checks', () => {
  expect(criteriaFor(RUBRIC, 'Write the API client')).toEqual(['No keys in code', 'Retries on 429'])
  expect(criteriaFor(RUBRIC, '')).toEqual(['No keys in code'])
  expect(judgeFor('sonnet')).toEqual({ model: 'opus', effort: 'low' })
  expect(judgeFor('haiku').model).toBe('sonnet')
  expect(judgeFor(undefined).model).toBe('sonnet')
  const lying = JSON.stringify({ verdict: 'pass', criteria: [{ criterion: 'a', pass: true, evidence: 'x' }] })
  expect(parseVerdict(lying, ['a', 'b'])?.verdict).toBe('fail') // it never scored b
  expect(parseVerdict('not json', ['a'])).toBeUndefined()
  expect(summary({ verdict: 'pass', criteria: [{ criterion: 'a', pass: true, evidence: 'x' }] }, 'sonnet')).toBe('[nibble judge · sonnet: PASS 1/1]')
})

function world(on: On, rubric: string | undefined, answer: unknown) {
  const asked: { model: string; prompt: string }[] = []
  on('session.repo', () => ({ value: { root: '/proj', origin: null } }) as never)
  on('session.cwd', () => ({ value: '/parent' }))
  on('process.run', () => ({ value: { stdout: 'diff --git a/api.ts b/api.ts\n+retry(429)', stderr: '', exitCode: 0 } }) as never)
  on('fs.read', (_, e) => {
    if (rubric !== undefined && e.path.replace(/\\/g, '/').endsWith('/proj/.nibble/rubric.md')) return { value: rubric }
    throw new Error('ENOENT')
  })
  on('model.complete', (_, e) => {
    asked.push({ model: e.model, prompt: e.prompt })
    return { value: answer } as never
  })
  on('store.get', async () => ({ value: undefined }))
  on('store.set', async () => ({ value: undefined }))
  on('state.get', () => ({ value: { value: undefined, version: 0 } }))
  on('state.set', () => ({ value: { isSet: true, version: 1 } }))
  on('ui.toast', async () => ({ value: undefined }))
  on('agent.spawn', (_, e) => ({ model: e.model ?? 'inherit', agentId: 'w1' }))
  on('agent.report', (_, e) => ({ text: e.text }))
  return asked
}

const spawn = { tool_use_id: 't', prompt: 'Estimate: 20000 tokens', description: 'API client', subagentType: 'nibble:worker', parentModel: 'claude-opus-5-5', background: true, fork: false } as never
const report = { agentId: 'w1', subagentType: 'nibble:worker', status: 'completed', text: 'Added retries.' } as never

test('a failed check by another family reaches the report', async ($, on) => {
  switchedOn(on)
  const verdict = { verdict: 'fail', criteria: [{ criterion: 'No keys in code', pass: true, evidence: 'none' }, { criterion: 'Retries on 429', pass: false, evidence: 'no backoff' }], fix: 'Add backoff.' }
  const asked = world(on, RUBRIC, { isAnswered: true, text: JSON.stringify(verdict), model: 'sonnet', usage: { input_tokens: 1, output_tokens: 1 } })
  await $.agent.spawn(spawn) // an Opus session with 20k of work starts a haiku worker
  const r = await $.agent.report(report)
  expect(asked).toHaveLength(1)
  expect(asked[0]?.model).toBe('sonnet')
  expect(asked[0]?.prompt).toContain('2. Retries on 429')
  expect(asked[0]?.prompt).not.toContain('README updated')
  expect(asked[0]?.prompt).toContain('+retry(429)')
  expect(r.text).toContain('[nibble judge · sonnet: FAIL 1/2]\n✗ Retries on 429: no backoff\nFix: Add backoff.')
})

test('no rubric means no judge call', async ($, on) => {
  switchedOn(on)
  const asked = world(on, undefined, { isAnswered: false, reason: 'api-error', status: 400 })
  await $.agent.spawn(spawn)
  expect((await $.agent.report(report)).text).not.toContain('judge')
  expect(asked).toHaveLength(0)
})

test('a call that fails says there is no verdict, with the status', async ($, on) => {
  switchedOn(on)
  world(on, RUBRIC, { isAnswered: false, reason: 'api-error', status: 400 })
  await $.agent.spawn(spawn)
  expect((await $.agent.report(report)).text).toContain('[nibble judge · sonnet: no verdict (api-error 400); check this work yourself.]')
})
