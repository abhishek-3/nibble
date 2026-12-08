// Break-even routing: price a `nibble:worker` here and as a worker, start it on the cheapest model,
// and warn (never refuse) when doing the work here would have been cheaper.
import { atom, update } from 'claude-code'
import type { On } from 'claude-code'

import { loadRuns, saveRun, startupCost } from './cost'
import type { Run } from './cost'
import { brief } from './brief'
import { judge } from './judge'
import { familyOf, hereUsd, notDearerThan, usd, workerUsd } from './price'
import type { Family } from './price'
import { addRow, k, money } from './receipt'
import type { Row } from './receipt'
import type { Priced } from './types'
import { isOn } from './gate'

const spent = atom({ plugin: 'nibble', key: 'spent' } as const, [] as Row[]) // the band draws it; see band.tsx
const priced = atom({ plugin: 'nibble', key: 'priced' } as const, {} as Record<string, Priced>) // the Workers pane draws it

export const WORKER = 'nibble:worker'

export type Plan = {
  family?: Family // model the worker starts on; undefined leaves the engine's choice
  estimate?: number
  here?: number // dollars to do the work in the session
  there?: number // dollars as a worker, startup included
  line: string
}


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

// `context`: the main session's current context in tokens (`$.session.usage()`), which every request here
// cache-reads. Unknown (undefined or 0): the old flat per-token comparison.
export function plan(prompt: string, parentModel: string, runs: readonly Run[], context?: number): Plan {
  const home = familyOf(parentModel)
  const asked = readModel(prompt)
  const estimate = readEstimate(prompt)
  if (!home) return { family: asked, estimate, line: `session model ${parentModel} has no price` }
  if (estimate === undefined) return { family: asked ?? home, line: 'no estimate' }
  const cached = context !== undefined && context > 0
  const cost = (f: Family) => (cached ? workerUsd(f, startupCost(runs, f), estimate) : usd(f, startupCost(runs, f) + estimate))
  const family = asked ?? notDearerThan(home).reduce((a, b) => (cost(b) < cost(a) ? b : a))
  const here = cached ? hereUsd(home, context, estimate) : usd(home, estimate)
  const there = cost(family)
  const line =
    here < there
      ? `cheaper here: about ${money(here)} here, ${money(there)} as a ${family} worker`
      : `${family} worker: about ${money(there)}, ${money(here)} here`
  return { family, estimate, here, there, line }
}


export function route(on: On) {
  // limit: kept in module memory, so a plugin reload mid-run drops that run's numbers; move to $.state if that shows up.
  const runs = new Map<string, { plan: Plan; what: string }>()

  on('agent.spawn', { subagentType: WORKER }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    if (e.fork || e.resume || e.workflow) return next(e)
    let p: Plan
    try {
      let context: number | undefined
      try {
        // A reading that hangs must not hold the worker back: wait 2s at most.
        context = await Promise.race([$.session.usage().then(u => u.context.tokens), $.clock.sleep(2000).then(
          () => undefined,
          () => new Promise<undefined>(() => undefined), // no clock: just wait for the reading
        )])
      } catch {
        // no reading: plan() falls back to the flat per-token price
      }
      p = plan(e.prompt, e.parentModel, await loadRuns({ get: key => $.store.get(key), set: (key, v) => $.store.set(key, v) }), context)
    } catch {
      return next(e) // pricing failed: the worker starts as asked
    }
    let told = ''
    try {
      told = await brief($)
    } catch {
      // no notes or map: the worker starts with the task alone
    }
    const r = await next({ ...e, ...(p.family && { model: p.family }), ...(told && { prompt: `${told}\n\n${e.prompt}` }) })
    if (r.agentId) {
      runs.set(r.agentId, { plan: p, what: e.description })
      const id = r.agentId
      const { here, there, estimate } = p
      if (here !== undefined && there !== undefined)
        await update($, priced, m => ({ ...m, [id]: { here, there, ...(estimate !== undefined && { estimate }) } })).catch(() => undefined)
    }
    if (p.here !== undefined && p.there !== undefined && p.here < p.there) $.ui.toast(`nibble: ${p.line}`)
    return r
  })

  // A worker may not drive the app: its session, window and plan tools belong to the person's own session.
  on('tool.call', { tool: /^mcp__ccd_/ }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    if (e.agentId) return { deny: `Nibble workers may not call ${e.tool}: the app's session, window and plan tools are for the main session.` }
    return next(e)
  })

  // The notes are written only by the orchestrator: a worker may not write into the project's .nibble folder.
  on('tool.call', { tool: /^(Write|Edit|MultiEdit|NotebookEdit)$/ }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const input = e as unknown as { file_path?: unknown; notebook_path?: unknown }
    const path = String(input.file_path ?? input.notebook_path ?? '').replace(/\\/g, '/')
    // Case ignored for case-insensitive disks.
    if (e.agentId && /(^|\/)\.nibble(\/|$)/i.test(path)) return { deny: 'Nibble workers may not write to .nibble/: end your report with NOTES: lines and the orchestrator will keep them.' }
    return next(e)
  })

  // A worker's shell command may not name the .nibble folder either; it gets the notes in its brief and needs nothing else there.
  // Any mention at all: shell syntax has too many ways around a path-boundary check.
  // limit: matches the command text, so a path built at run time (a variable, a glob) gets through; sandbox the worker if that shows up.
  on('tool.call', { tool: /^(Bash|PowerShell)$/ }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const command = String((e as unknown as { command?: unknown }).command ?? '')
    if (e.agentId && /\.nibble/i.test(command)) return { deny: 'Nibble workers may not touch .nibble/ from the shell: end your report with NOTES: lines and the orchestrator will keep them.' }
    return next(e)
  })

  on('agent.report', { subagentType: WORKER }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const r = await next(e)
    const o = runs.get(e.agentId)
    if (!o) return r
    runs.delete(e.agentId)
    const p = o.plan
    // Read here: the worker's turn.complete only comes after its report.
    // limit: tokenCount is the last request's input plus all output (the Agent tool's own figure), not the
    // cache reads billed per request; price those apart once the receipt prices cache.
    let tokens = 0
    let paid: number | undefined // dollars /cost credited the worker, cache reads and writes priced
    try {
      const a = (await $.agent.list()).find(a => a.id === e.agentId)
      tokens = a?.tokenCount ?? 0
      paid = a?.cost?.usd
    } catch {
      // no count: the report goes out without the used figure
    }
    try {
      if (p.family && p.estimate !== undefined && tokens > 0 && e.status === 'completed')
        await saveRun({ get: key => $.store.get(key), set: (key, v) => $.store.set(key, v) }, { family: p.family, tokens, estimate: p.estimate })
    } catch {
      // the store failed: this run is not learned from, the report still goes out
    }
    if (e.status === 'completed' && tokens > 0) {
      try {
        const extra = p.family && p.here !== undefined ? (paid ?? usd(p.family, tokens)) - p.here : 0
        await update($, spent, rows => {
          const row: Row = { label: `worker "${o.what}" (${p.family ?? 'session model'})`, tokens, ...(p.estimate !== undefined && { note: `est. ${k(p.estimate)}` }) }
          const added = addRow(rows, row)
          return extra >= 0.005 ? addRow(added, { label: '1 worker cost more than doing it here', tokens: 0, note: `+$${extra.toFixed(2)}`, flag: true }) : added
        })
      } catch {
        // the receipt is not updated: the report still goes out
      }
    }
    if (r.consumed !== undefined) return r
    const used = tokens > 0 ? `, used ${k(tokens)} tokens` : ''
    const est = p.estimate !== undefined ? `estimate ${k(p.estimate)}${used}; ` : used ? `${used.slice(2)}; ` : ''
    let verdict: string | undefined
    try {
      verdict = e.status === 'completed' ? await judge($, e.text, o.what, p.family) : undefined
    } catch (err) {
      verdict = `[nibble judge: skipped (${err instanceof Error ? err.message : String(err)}).]`
    }
    return { ...r, text: `${r.text}\n\n[nibble: ${est}${p.line}]${verdict ? `\n${verdict}` : ''}` }
  })
}
