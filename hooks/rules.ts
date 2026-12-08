// The always-on rules: one short block added to the system prompt. A rule stays only while an eval case scores higher with it.
import type { On } from 'claude-code'
import { isOn } from './gate'

export const RULES =
  'Nibble rules. Give one final answer, and check each claim about edge cases against the exact code first. ' +
  'Search, then read line ranges; never re-read an unchanged file.'

export function rules(on: On) {
  on('prompt.compose', async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const r = await next(e)
    return { sections: [...r.sections, { id: 'nibble:rules', text: RULES, scope: 'session' as const }] }
  }).catch(($, e, next) => next(e))
}
