// The plugin's one hooks module. Each later step adds its part here.
import type { Register } from 'claude-code'

import { band } from './band'
import { budget } from './budget'
import { route } from './route'

export const register: Register = on => {
  band(on)
  budget(on)
  route(on)
}
