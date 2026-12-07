// The plugin's one hooks module. Each later step adds its part here.
import type { Register } from 'claude-code'

import { band } from './band'
import { budget, startBudget } from './budget'
import { route } from './route'
import { shelf, startShelf } from './shelf'

export const register: Register = on => {
  // One session.start for every part: the engine refuses a second unmatched hook on one event.
  on('session.start', async ($, e, next) => {
    await startBudget($).catch(() => undefined)
    await startShelf($).catch(() => undefined)
    return next(e)
  })
  band(on)
  budget(on)
  route(on)
  shelf(on)
}
