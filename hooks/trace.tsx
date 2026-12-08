// Trace: where this session's tokens went, by tool, by file or command, and by agent;
// and which connectors and plugins were loaded but not called for 14 days.
import { atom, update, read } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { k } from './receipt'
import { isOn } from './gate'

export const PANE = 'nibble-trace'
export const STALE_DAYS = 14
const DAY = 86_400_000
const CHARS_PER_TOKEN = 4
const KEEP_KEYS = 100 // file and command rows kept; the rest are dropped smallest first

export type Row = { calls: number; tokens: number }
export type Trace = { byTool: Record<string, Row>; byKey: Record<string, Row>; byAgent: Record<string, Row>; unused: string[]; trackedDays: number }
export type Usage = Record<string, { since: number; last?: number }>

const EMPTY: Trace = { byTool: {}, byKey: {}, byAgent: {}, unused: [], trackedDays: 0 }
const trace = atom({ plugin: 'nibble', key: 'trace' } as const, EMPTY)

const text = (v: unknown) => (typeof v === 'string' ? v : '')

// What a call was about: a file's last two path parts, a command's first two words, a search pattern, a connector.
export function keyOf(tool: string, input: Record<string, unknown>): string {
  const path = text(input.file_path) || text(input.notebook_path)
  if (path) return path.split(/[\\/]/).filter(Boolean).slice(-2).join('/')
  if (tool === 'Bash') return text(input.command).trim().split(/\s+/).slice(0, 2).join(' ') || 'Bash'
  if (tool === 'Grep' || tool === 'Glob') return `${tool} ${text(input.pattern).slice(0, 40)}`
  const server = serverOf(tool)
  return server ? `mcp ${server}` : tool
}

export const serverOf = (tool: string): string | undefined => /^mcp__(.+?)__/.exec(tool)?.[1]

const bump = (rows: Record<string, Row>, key: string, tokens: number): Record<string, Row> => ({
  ...rows,
  [key]: { calls: (rows[key]?.calls ?? 0) + 1, tokens: (rows[key]?.tokens ?? 0) + tokens },
})

export const biggest = (rows: Record<string, Row>, n: number): [string, Row][] => Object.entries(rows).sort(([, a], [, b]) => b.tokens - a.tokens).slice(0, n)

export function record(t: Trace, tool: string, key: string, agent: string, tokens: number): Trace {
  let byKey = bump(t.byKey, key, tokens)
  if (Object.keys(byKey).length > KEEP_KEYS * 1.5) byKey = Object.fromEntries(biggest(byKey, KEEP_KEYS))
  return { ...t, byTool: bump(t.byTool, tool, tokens), byKey, byAgent: bump(t.byAgent, agent, tokens) }
}

// Stamps what is loaded and what was called, then lists the loaded entries idle for STALE_DAYS.
export function tally(usage: Usage, loaded: Iterable<string>, called: Iterable<string>, now: number) {
  const next: Usage = { ...usage }
  const names = [...new Set(loaded)]
  for (const n of names) next[n] ??= { since: now }
  for (const n of called) next[n] = { since: next[n]?.since ?? now, last: now }
  const idle = (n: string) => now - (next[n]?.last ?? next[n]?.since ?? now)
  const since = Math.min(now, ...Object.values(next).map(u => u.since))
  return { usage: next, unused: names.filter(n => idle(n) >= STALE_DAYS * DAY).sort(), trackedDays: Math.floor((now - since) / DAY) }
}

async function stamp($: EngineInterface, called: Iterable<string>) {
  const old = await $.store.get('usage').catch(() => undefined)
  const servers = (await $.tool.list()).flatMap(t => (t.mcp ? (serverOf(t.name) ?? []) : []))
  const plugins = (await $.command.list()).flatMap(c => c.plugin ?? [])
  const loaded = [...servers.map(s => `mcp ${s}`), ...plugins.map(p => `skills ${p}`)].filter(n => !/ nibble$/.test(n))
  const t = tally((old && typeof old === 'object' ? old : {}) as Usage, loaded, called, await $.clock.now())
  await $.store.set('usage', t.usage)
  return { unused: t.unused, trackedDays: t.trackedDays }
}

export function traceHooks(on: On) {
  const called = new Set<string>() // connectors and plugins called since the last stamp

  on('skill.prompt', { skill: /^/ }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    if (e.pluginName) called.add(`skills ${e.pluginName}`)
    return next(e)
  })

  on('tool.call', { tool: /^/ }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const r = await next(e)
    // After next(e): nothing below may throw, or the tool would run twice.
    try {
      if (r.deny !== undefined) return r
      const { tool, agentId, ...input } = e as unknown as { tool: string; agentId?: string } & Record<string, unknown>
      const server = serverOf(tool)
      if (server) called.add(`mcp ${server}`)
      const tokens = Math.ceil((r.text?.length ?? 0) / CHARS_PER_TOKEN)
      await update($, trace, t => record({ ...EMPTY, ...t }, tool, keyOf(tool, input), agentId ? `worker ${agentId.slice(0, 8)}` : 'main', tokens))
    } catch {
      // the trace misses one call
    }
    return r
  })

  // A matcher of its own: route.ts hooks turn.complete without one.
  on('turn.complete', { turnId: /^/ }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const r = await next(e)
    try {
      if (e.agentId === undefined) {
        const report = await stamp($, called)
        called.clear()
        await update($, trace, t => ({ ...EMPTY, ...t, ...report }))
      }
    } catch {
      // the idle list misses one turn
    }
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, pane) => {
    const { Box, Text } = $.ui.resolve(pane)
    const t = { ...EMPTY, ...(await read($, trace)) }
    const calls = Object.values(t.byTool).reduce((n, r) => n + r.calls, 0)
    if (calls === 0) return <Text dimColor>No tool calls yet in this session.</Text>
    const total = Object.values(t.byTool).reduce((n, r) => n + r.tokens, 0)
    const list = (title: string, rows: [string, Row][]) => (
      <Box key={title} flexDirection="column">
        <Text bold>{title}</Text>
        {rows.map(([name, r]) => (
          <Text key={name} wrap="truncate-end">{`${name.slice(0, 32).padEnd(32)} ${String(r.calls).padStart(4)} calls  ${k(r.tokens).padStart(6)} tokens`}</Text>
        ))}
      </Box>
    )
    return (
      <Box flexDirection="column" gap={1}>
        <Text dimColor>{`${calls} tool calls · about ${k(total)} tokens of tool output`}</Text>
        {list('By tool', biggest(t.byTool, 8))}
        {list('By file or command', biggest(t.byKey, 8))}
        {list('By agent', biggest(t.byAgent, 6))}
        <Box flexDirection="column">
          <Text bold>{`Not called for ${STALE_DAYS} days`}</Text>
          {t.unused.length === 0 && <Text dimColor>{t.trackedDays < STALE_DAYS ? `Tracking: day ${t.trackedDays} of ${STALE_DAYS}.` : 'None: every loaded connector and plugin was used.'}</Text>}
          {t.unused.slice(0, 12).map(n => (
            <Text key={n} wrap="truncate-end">{n}</Text>
          ))}
        </Box>
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
