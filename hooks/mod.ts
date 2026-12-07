// The plugin's one hooks module. Each later step adds its part here.
import type { Register as Plugin } from 'claude-code'

import { band } from './band'
import { crew } from './crew'
import { budget, startBudget } from './budget'
import { recallTool, startRecall } from './recall'
import { route } from './route'
import { settingsText } from './settings'
import { rules } from './rules'
import { shelf, startShelf } from './shelf'
import { traceHooks } from './trace'

export const register: Plugin =(on, config) => {
  // One session.start for every part: the engine refuses a second unmatched hook on one event.
  on('session.start', async ($, started, next) => {
    await startBudget($).catch(() => undefined)
    await startShelf($).catch(() => undefined)
    await startRecall($).catch(() => undefined)
    try {
      const home = (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${(await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE')) ?? ''}/.claude`
      await $.fs.write(`${home}/nibble/settings.json`, settingsText(config as Record<string, unknown>))
    } catch {
      // the guards script then uses its default
    }
    return next(started)
  })
  band(on)
  crew(on)
  budget(on)
  recallTool(on)
  rules(on)
  route(on)
  shelf(on)
  traceHooks(on)
}
