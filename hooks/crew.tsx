// The Workers pane: one card per subagent, with a Nib mascot that hops while it works.
import { atom, update, read } from 'claude-code'
import type { AgentInfo, EngineInterface, On, Timer } from 'claude-code'

import { colorOf, elapsed, mascot, meterSvg, modelLine, moodOf, NIBBLE_COLOR, paneColorOf, textMascot } from './look'
import { k, money } from './receipt'
import { isOn } from './gate'
import type { Priced } from './types'

export const CREW = 'nibble-crew'
const priced = atom({ plugin: 'nibble', key: 'priced' } as const, {} as Record<string, Priced>) // written by route.ts when a worker starts
const SHOWN = 8 // cards at most: working ones first, then the latest finished
const BEAT_MS = 1000

// Counts up once a second while any agent works, so the pane and the band redraw.
const tick = atom({ plugin: 'nibble', key: 'tick' } as const, 0)

export const working = (a: Pick<AgentInfo, 'status'>): boolean => a.status === 'running' || a.status === 'pending' || a.status === 'waiting'

// Working agents first, then the most recently started.
export const order = <T extends Pick<AgentInfo, 'status' | 'startTime'>>(agents: readonly T[]): T[] =>
  [...agents].sort((a, b) => Number(working(b)) - Number(working(a)) || b.startTime - a.startTime).slice(0, SHOWN)

// How full the agent's context was on its last request; undefined before its first.
export const ctxShare = (a: Pick<AgentInfo, 'usage' | 'contextWindowSize'>): number | undefined => {
  const u = a.usage?.at(-1)
  if (!u || !a.contextWindowSize) return undefined
  return Math.min(1, (u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens) / a.contextWindowSize)
}

const agentsOf = async ($: EngineInterface): Promise<AgentInfo[]> =>
  ((await $.agent.list().catch(() => [])) as AgentInfo[]).filter(a => a.kind === 'local_agent')

// limit: kept in module memory, so a plugin reload drops the timer; the next spawn starts it again.
let timer: Timer | undefined

async function beat($: EngineInterface) {
  await update($, tick, n => n + 1).catch(() => undefined)
  const busy = (await agentsOf($)).some(working)
  if (!busy && timer) {
    timer.cancel()
    timer = undefined
  }
}

export function crew(on: On) {
  // The first subagent of a batch (none working, so no beat) brings the Workers pane forward and starts the beat.
  on('agent.spawn', async ($, spawn, next) => {
    if (!(await isOn($))) return next(spawn) // off until /nibble:go
    const r = await next(spawn)
    try {
      if (!timer) {
        timer = $.clock.every(BEAT_MS, () => void beat($))
        await $.ui.open({ id: CREW, title: 'Workers' })
      }
    } catch {
      // no pane or no beat: the agent runs all the same
    }
    return r
  })

  on('ui.render', { component: 'Pane', requestId: CREW }, async ($, pane) => {
    const ui = $.ui.resolve(pane)
    const { Box, Text } = ui
    const Svg = pane.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : undefined
    const t = (await read($, tick)) ?? 0
    const now = await $.clock.now()
    const all = await agentsOf($)
    const shown = order(all)
    const running = shown.filter(working)
    const finished = shown.filter(a => !working(a))
    const usd = all.reduce((n, a) => n + (a.cost?.usd ?? 0), 0)
    const first = Math.min(...all.map(a => a.startTime))
    const prices = (await read($, priced)) ?? {}
    // What a finished, priced worker saved against doing its chunk here: its real cost when the app gives it, else the plan's.
    const savedBy = (a: AgentInfo, q: Priced | undefined) => (q && !working(a) ? q.here - (a.cost?.usd ?? q.there) : undefined)
    const saved = all.reduce((n, a) => n + (savedBy(a, prices[a.id]) ?? 0), 0)

    if (shown.length === 0)
      return (
        <Box flexDirection="column" alignItems="center" gap={1} padding={1}>
          {Svg ? <Svg source={mascot('asleep', NIBBLE_COLOR)} alt="Nib, resting" width={56} height={56} /> : <Text>{textMascot('asleep', t)}</Text>}
          <Text dimColor>No workers yet. Each subagent shows up here while it works.</Text>
        </Box>
      )

    const stat = (label: string, value: string) => (
      <Box key={label} flexDirection="column" flexGrow={1} borderStyle="round" borderDimColor paddingX={1}>
        <Text dimColor size="caption">{label}</Text>
        <Text bold tabular>{value}</Text>
      </Box>
    )

    const card = (a: AgentInfo, i: number) => {
      const mood = moodOf(a.status)
      const color = paneColorOf(a.model)
      const share = ctxShare(a)
      const end = working(a) ? now : (a.lastRequest?.at ?? now)
      const q = prices[a.id]
      const gain = savedBy(a, q)
      const savings = q
        ? [...(q.estimate !== undefined ? [`est ${k(q.estimate)}`] : []), `${money(a.cost?.usd ?? q.there)} as worker`, `${money(q.here)} here`, gain === undefined ? 'running' : gain >= 0 ? `saved ${money(gain)}` : `cost ${money(-gain)} more`].join('  ·  ')
        : ''
      const meta = [...(share !== undefined ? [`ctx ${Math.round(share * 100)}%`] : []), `${k(a.tokenCount)} tok`, ...(a.cost ? [money(a.cost.usd)] : []), elapsed(end - a.startTime)].join('  ·  ')
      return (
        <Box key={a.id} flexDirection="row" alignItems="center" gap={1} paddingY={1}>
          {Svg ? <Svg source={mascot(mood, color, (i % 4) * 0.15, a.effort, false, true)} alt={`${a.description}: ${a.status}`} width={32} height={32} /> : <Text color={color}>{textMascot(mood, t + i)}</Text>}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} gap={0}>
            <Text weight="semibold" wrap="truncate-end">{a.description || a.label}</Text>
            <Text wrap="truncate-end">
              <Text>{modelLine(a.model, undefined)}</Text>
              <Text dimColor>{`${a.effort !== undefined ? ` · ${a.effort}` : ''}  ·  ${a.type}`}</Text>
            </Text>
            <Box flexDirection="row">
              <Box flexGrow={1} />
              <Text dimColor size="caption" tabular>{meta}</Text>
            </Box>
            {q ? (
              <Box flexDirection="row">
                <Box flexGrow={1} />
                <Text size="caption" tabular color={gain !== undefined && gain < 0 ? 'warning' : 'success'}>{savings}</Text>
              </Box>
            ) : null}
            {Svg ? <Svg source={meterSvg(share ?? (working(a) ? 0 : 1), 240, 4, color)} alt={share !== undefined ? `context ${Math.round(share * 100)}% full` : 'context unknown'} width={240} height={4} /> : null}
          </Box>
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1} padding={1}>
        <Box flexDirection="row" gap={1}>
          {stat('Cost', `≈${money(usd)}`)}
          {stat('Saved', saved > 0 ? money(saved) : saved < 0 ? `−${money(-saved)}` : '—')}
          {stat('Time', elapsed(now - first))}
        </Box>
        {running.length > 0 && <Text dimColor>{`Running · ${running.length}`}</Text>}
        {running.map(card)}
        {finished.length > 0 && <Text dimColor>{`Finished · ${finished.length}`}</Text>}
        {finished.map((a, i) => card(a, i + running.length))}
      </Box>
    )
  })

  // Each subagent's row in the app's agent list: its Nib, then the task, model and effort, and tokens.
  on('ui.render', { component: 'AgentRow' }, async ($, row, next) => {
    if (!(await isOn($))) return next(row) // off until /nibble:go
    const a = row.props
    if (a.kind !== 'local_agent') return next(row)
    const ui = $.ui.resolve(row)
    const { Box, Text } = ui
    const Svg = row.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : undefined
    const mood = moodOf(a.status)
    const color = colorOf(a.model)
    return (
      <Box flexDirection="row" gap={1} alignItems="center">
        {Svg ? <Svg source={mascot(mood, color, 0, a.effort)} alt={`Nib: ${a.status}`} width={18} height={18} /> : <Text color={color}>{textMascot(mood, 0)}</Text>}
        <Text wrap="truncate-end">{a.description || a.label}</Text>
        <Text dimColor tabular>{`${modelLine(a.model, a.effort)}  ·  ${k(a.tokenCount)} tok`}</Text>
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
