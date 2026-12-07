// Break-even routing: price a `nibble:worker` here and as a worker, start it on the cheapest model,
// and warn (never refuse) when doing the work here would have been cheaper.
import type { On, TurnUsage } from 'claude-code'

import { loadRuns, saveRun, startupCost } from './cost'
import type { Run } from './cost'
import { familyOf, notDearerThan, usd } from './price'
import type { Family } from './price'

export const WORKER = 'nibble:worker'

export type Plan = {
  family?: Family // model the worker starts on; undefined leaves the engine's choice
  estimate?: number
  here?: number // dollars to do the work in the session
  there?: number // dollars as a worker, startup included
  line: string
}

const money = (d: number) => (d < 0.01 ? '<$0.01' : `$${d.toFixed(2)}`)
const k = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)

// "Estimate: 20,000 tokens" -> 20000. A missing or zero estimate gives undefined.
export const readEstimate = (prompt: string): number | undefined => {
  const m = /Estimate:\s*([\d][\d,_]*)\s*tokens?/i.exec(prompt)
  const n = m ? Number(m[1]!.replace(/[,_]/g, '')) : NaN
  return n > 0 ? n : undefined
}

// "Model: haiku" on its own line: the orchestrator's pick, used as given.
export const readModel = (prompt: string): Family | undefined => {
  const m = /^\s*Model:\s*(\S+)/im.exec(prompt)
  return m ? familyOf(m[1]!) : undefined
}

export function plan(prompt: string, parentModel: string, runs: readonly Run[]): Plan {
  const home = familyOf(parentModel)
  const asked = readModel(prompt)
  const estimate = readEstimate(prompt)
  if (!home) return { family: asked, estimate, line: `session model ${parentModel} has no price` }
  if (estimate === undefined) return { family: asked ?? home, line: 'no estimate' }
  const cost = (f: Family) => usd(f, startupCost(runs, f) + estimate)
  const family = asked ?? notDearerThan(home).reduce((a, b) => (cost(b) < cost(a) ? b : a))
  const here = usd(home, estimate)
  const there = cost(family)
  const line =
    here < there
      ? `cheaper here: about ${money(here)} here, ${money(there)} as a ${family} worker`
      : `${family} worker: about ${money(there)}, ${money(here)} here`
  return { family, estimate, here, there, line }
}

// shortcut: counts cache reads as full-price tokens, as the 50k first guess was measured; split them once the receipt prices cache.
const total = (u: TurnUsage) => u.input_tokens + u.output_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens

export function route(on: On) {
  // shortcut: kept in module memory, so a plugin reload mid-run drops that run's numbers; move to $.state if that shows up.
  const open = new Map<string, { plan: Plan; tokens: number }>()

  on('agent.spawn', { subagentType: WORKER }, async ($, e, next) => {
    if (e.fork || e.resume || e.workflow) return next(e)
    let p: Plan
    try {
      p = plan(e.prompt, e.parentModel, await loadRuns({ get: k => $.store.get(k), set: (k, v) => $.store.set(k, v) }))
    } catch {
      return next(e) // pricing failed: the worker starts as asked
    }
    const r = await next(p.family ? { ...e, model: p.family } : e)
    if (r.agentId) open.set(r.agentId, { plan: p, tokens: 0 })
    if (p.here !== undefined && p.there !== undefined && p.here < p.there) $.ui.toast(`nibble: ${p.line}`)
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    const o = e.agentId ? open.get(e.agentId) : undefined
    if (o && e.usage) o.tokens += total(e.usage)
    return r
  })

  on('agent.report', { subagentType: WORKER }, async ($, e, next) => {
    const r = await next(e)
    const o = open.get(e.agentId)
    if (!o) return r
    open.delete(e.agentId)
    const { plan: p, tokens } = o
    try {
      if (p.family && p.estimate !== undefined && tokens > 0 && e.status === 'completed')
        await saveRun({ get: k => $.store.get(k), set: (k, v) => $.store.set(k, v) }, { family: p.family, tokens, estimate: p.estimate })
    } catch {
      // the store failed: this run is not learned from, the report still goes out
    }
    if (r.consumed !== undefined) return r
    const used = tokens > 0 ? `, used ${k(tokens)} tokens` : ''
    const est = p.estimate !== undefined ? `estimate ${k(p.estimate)}${used}; ` : used ? `${used.slice(2)}; ` : ''
    return { ...r, text: `${r.text}\n\n[nibble: ${est}${p.line}]` }
  })
}
