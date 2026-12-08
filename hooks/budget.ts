// A budget the user sets. Nibble only warns: the model gets one advice line when the state changes.
import type { EngineInterface, On } from 'claude-code'
import { isOn } from './gate'

export type State = 'open' | 'tight' | 'over'

// usd 0 means no budget. `told` is the last state the model was told about.
export type Budget = { usd: number; told: State }

const ref = { plugin: 'nibble', key: 'budget' } as const
const NONE: Budget = { usd: 0, told: 'open' }

export const ADVICE: Record<State, string | undefined> = {
  open: undefined,
  tight: 'Budget 50% used: answer in fewer words, read line ranges only, start no worker.',
  over: 'Budget nearly used: finish the current step, then stop and say what is left.',
}

export const stateOf = (spent: number, usd: number): State => {
  const share = spent / usd
  return share > 0.85 ? 'over' : share >= 0.5 ? 'tight' : 'open'
}

// "5", "$5", "2.50" -> dollars. "off", "none" or nothing -> 0, which clears the budget. Junk -> undefined.
export const parseUsd = (args: string): number | undefined => {
  const a = args.trim().toLowerCase()
  if (a === '' || a === 'off' || a === 'none') return 0
  const m = /^\$?\s*(\d+(?:\.\d+)?)$/.exec(a)
  return m ? Number(m[1]) : undefined
}

const money = (d: number) => `$${d.toFixed(2)}`

export async function startBudget($: EngineInterface) {
  await $.command.register({
    name: 'nibble-budget',
    description: 'Set the session budget in dollars (off clears it); no argument shows it',
    argumentHint: '[usd|off]',
    immediate: true,
  })
}

export function budget(on: On) {
  on('command.run', { command: 'nibble-budget' }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const usd = parseUsd(e.args)
    if (usd === undefined) return { text: `Not a dollar amount: "${e.args.trim()}". Try /nibble-budget 5 or /nibble-budget off.` }
    const cur = (await $.state.get(ref)).value ?? NONE
    const spent = (await $.session.usage()).cost?.usd ?? 0
    if (e.args.trim() === '') {
      if (cur.usd === 0) return { text: `No budget set. ${money(spent)} spent. Set one with /nibble-budget <usd>.` }
      return { text: `Budget ${money(cur.usd)}: ${money(spent)} spent (${Math.round((spent / cur.usd) * 100)}%), ${stateOf(spent, cur.usd)}.` }
    }
    // The model is told about the new state at the next prompt only if it differs from what it already knows.
    await $.state.set(ref, usd === 0 ? NONE : { usd, told: cur.usd > 0 ? cur.told : 'open' })
    return { text: usd === 0 ? 'Budget cleared.' : `Budget set to ${money(usd)}. ${money(spent)} spent so far.` }
  })

  on('prompt.submit', async ($, p, next) => {
    if (!(await isOn($))) return next(p) // off until /nibble:go
    if (p.command || p.isMeta || p.origin.kind === 'plugin') return next(p)
    let line: string | undefined
    try {
      const b = (await $.state.get(ref)).value
      if (b && b.usd > 0) {
        const now = stateOf((await $.session.usage()).cost?.usd ?? 0, b.usd)
        if (now !== b.told) {
          await $.state.set(ref, { usd: b.usd, told: now })
          line = ADVICE[now]
        }
      }
    } catch {
      // no budget read: the prompt goes through untouched
    }
    return next(line ? { ...p, context: [...(p.context ?? []), line] } : p)
  })
}
