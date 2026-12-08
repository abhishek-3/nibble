import { test, expect } from 'claude-code/testing'

import { RULES } from './rules'
import { switchedOn } from './testkit'

test('the rules are one block under 60 words and name both eval-backed rules', () => {
  expect(RULES.split(/\s+/).length).toBeLessThan(60)
  expect(RULES).toContain('check each claim about edge cases against the exact code')
  expect(RULES).toContain('never re-read an unchanged file')
})

test('the rules join the system prompt after what is already there', async ($, on) => {
  switchedOn(on)
  on('prompt.compose', () => ({ sections: [{ id: 'base', text: 'base', scope: 'session' }] }) as never)
  const r = await $.prompt.compose({ model: 'claude-opus-5-5', promptModel: 'claude-opus-5-5', surfaces: ['terminal'], outputStyle: null, tools: [], traits: [], sections: [] } as never)
  expect(r.sections.map(s => s.id)).toEqual(['base', 'nibble:rules'])
  expect(r.sections[1]?.text).toBe(RULES)
})
