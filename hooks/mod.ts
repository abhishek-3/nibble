// The plugin's one hooks module. Nibble is off in a session until /nibble:go switches it on (gate.ts).
import type { EngineInterface, Register as Plugin } from 'claude-code'

import { band } from './band'
import { crew } from './crew'
import { budget, startBudget } from './budget'
import { homeOf, isOn, switchOn } from './gate'
import { recallTool, startRecall } from './recall'
import { route } from './route'
import { settingsText } from './settings'
import { rules } from './rules'
import { shelf, startShelf } from './shelf'
import { traceHooks } from './trace'

// Registers the command and tools, and writes the settings the guards script reads.
async function start($: EngineInterface, config: unknown) {
  await startBudget($).catch(() => undefined)
  await startShelf($).catch(() => undefined)
  await startRecall($).catch(() => undefined)
  await $.fs.write(`${await homeOf($)}/nibble/settings.json`, settingsText(config as Record<string, unknown>)).catch(() => undefined)
}

export const register: Plugin = (on, config) => {
  // One session.start for every part: the engine refuses a second unmatched hook on one event.
  // A resumed session that was already on comes back on.
  on('session.start', async ($, started, next) => {
    if (await isOn($).catch(() => false)) await start($, config)
    return next(started)
  })

  // /nibble:go switches Nibble on for the rest of this session.
  on('skill.prompt', { skill: /(^|:)go$/ }, async ($, e, next) => {
    if (e.pluginName === 'nibble' && !(await isOn($).catch(() => false))) {
      // Never half on: start only once the flag is written, so the hooks and the guards agree.
      if (await switchOn($).then(() => true, () => false)) await start($, config)
      else $.ui.toast('nibble: could not switch on (flag file not written)')
    }
    return next(e)
  })

  // Only the person switches Nibble on: a typed /nibble:go never goes through the Skill tool, the model's own call does.
  on('tool.call', { tool: 'Skill' }, async ($, e, next) => {
    const skill = String((e as unknown as { skill?: unknown }).skill ?? '')
    if (/^\/?nibble:go$/.test(skill) && !(await isOn($).catch(() => false))) return { deny: 'Nibble is off in this session. Only the user can switch it on, by typing /nibble:go.' }
    return next(e)
  })

  // Each hook below checks isOn first and passes the event on untouched while Nibble is off.
  band(on)
  crew(on)
  budget(on)
  recallTool(on)
  rules(on)
  route(on)
  shelf(on)
  traceHooks(on)
}
