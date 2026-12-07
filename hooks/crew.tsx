// The Workers pane: one card per subagent, with a Nib mascot that hops while it works.
import { atom, update, read } from 'claude-code'
import type { AgentInfo, EngineInterface, On, Timer } from 'claude-code'

import { colorOf, elapsed, mascot, modelLine, moodOf, sparkSvg, textMascot } from './look'
import { k, money } from './receipt'

export const CREW = 'nibble-crew'
const SHOWN = 8 // cards at most: working ones first, then the latest finished
const BEAT_MS = 1000

// Counts up once a second while any agent works, so the pane and the band redraw.
const tick = atom({ plugin: 'nibble', key: 'tick' } as const, 0)

export const working = (a: Pick<AgentInfo, 'status'>): boolean => a.status === 'running' || a.status === 'pending' || a.status === 'waiting'

// Working agents first, then the most recently started.
export const order = <T extends Pick<AgentInfo, 'status' | 'startTime'>>(agents: readonly T[]): T[] =>
  [...agents].sort((a, b) => Number(working(b)) - Number(working(a)) || b.startTime - a.startTime).slice(0, SHOWN)

const agentsOf = async ($: EngineInterface): Promise<AgentInfo[]> =>
  ((await $.agent.list().catch(() => [])) as AgentInfo[]).filter(a => a.kind === 'local_agent')

// limit: kept in module memory, so a plugin reload drops the timer; the next spawn starts it again.
let timer: Timer | undefined
let opened = false

async function beat($: EngineInterface) {
  await update($, tick, n => n + 1).catch(() => undefined)
  const busy = (await agentsOf($)).some(working)
  if (!busy && timer) {
    timer.cancel()
    timer = undefined
  }
}

export function crew(on: On) {
  // A subagent starting opens the pane once per session and starts the beat.
  on('agent.spawn', async ($, spawn, next) => {
    const r = await next(spawn)
    try {
      if (!opened) {
        opened = true
        await $.ui.open({ id: CREW, title: 'Workers' })
      }
      if (!timer) timer = $.clock.every(BEAT_MS, () => void beat($))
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
    const busy = all.filter(working).length
    const tokens = all.reduce((n, a) => n + a.tokenCount, 0)
    const usd = all.reduce((n, a) => n + (a.cost?.usd ?? 0), 0)

    if (shown.length === 0)
      return (
        <Box flexDirection="column" alignItems="center" gap={1} padding={1}>
          {Svg ? <Svg source={mascot('asleep', '#d97757')} alt="Nib, asleep" width={48} height={48} /> : <Text>{textMascot('asleep', t)}</Text>}
          <Text dimColor>No workers yet. Each subagent shows up here while it works.</Text>
        </Box>
      )

    return (
      <Box flexDirection="column" gap={1} padding={1}>
        <Text tabular>
          <Text bold>{busy ? `${busy} working` : 'All done'}</Text>
          <Text dimColor>{`  ·  ${all.length - busy} finished  ·  ${k(tokens)} tokens  ·  ${money(usd)}`}</Text>
        </Text>
        {shown.map((a, i) => {
          const mood = moodOf(a.status)
          const color = colorOf(a.model)
          const meta = [modelLine(a.model, a.effort), a.type, elapsed(now - a.startTime), `${k(a.tokenCount)} tok`, ...(a.cost ? [money(a.cost.usd)] : [])].join('  ·  ')
          return (
            <Box key={a.id} flexDirection="row" alignItems="center" gap={1} borderStyle="round" borderColor={working(a) ? color : undefined} borderDimColor={!working(a)} paddingX={1}>
              {Svg ? <Svg source={mascot(mood, color, (i % 4) * 0.15, a.effort)} alt={`${a.description}: ${a.status}`} width={44} height={44} /> : <Text color={color}>{textMascot(mood, t + i)}</Text>}
              <Box flexDirection="column" flexGrow={1} flexShrink={1}>
                <Text weight="semibold" wrap="truncate-end">{a.description || a.label}</Text>
                <Text dimColor size="caption" tabular wrap="truncate-end">{meta}</Text>
              </Box>
              {Svg && a.tokenSamples.length >= 2 ? <Svg source={sparkSvg(a.tokenSamples, color)} alt={`tokens over time, now ${k(a.tokenCount)}`} width={56} height={14} /> : null}
            </Box>
          )
        })}
      </Box>
    )
  })

  // Each subagent's row in the app's agent list: its Nib, then the task, model and effort, and tokens.
  on('ui.render', { component: 'AgentRow' }, async ($, row, next) => {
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
