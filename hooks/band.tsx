// The receipt band: one line above the prompt, and a short Spent / Avoided list that opens under it.
import { atom, update, read } from 'claude-code'
import type { AgentInfo, On } from 'claude-code'

import { CREW, working } from './crew'
import { biteMeterSvg, colorOf, mascot, modelLine, NIBBLE_COLOR } from './look'
import { addRow, headline, rowText, top } from './receipt'
import type { Row } from './receipt'
import { isOn } from './gate'

// The state scan reads atoms only in the file that uses them; route.ts declares `spent` the same way.
const spent = atom({ plugin: 'nibble', key: 'spent' } as const, [] as Row[])
const avoided = atom({ plugin: 'nibble', key: 'avoided' } as const, [] as Row[])
const open = atom({ plugin: 'nibble', key: 'open' } as const, false)
const tick = atom({ plugin: 'nibble', key: 'tick' } as const, 0) // crew.tsx counts it up while workers run

let lastUsd = 0
const BIG_RESULT = 2_000 // tokens: a tool result smaller than this is not worth a row
const CHARS_PER_TOKEN = 4 // rough: the receipt says "about"

export function band(on: On) {
  // A tool result big enough to matter becomes a Spent row, e.g. "Read hooks/x.ts  12k".
  on('tool.call', async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const r = await next(e)
    // After next(e): nothing below may throw, or the tool would run twice.
    try {
      const tokens = Math.round((r.text?.length ?? 0) / CHARS_PER_TOKEN)
      if (r.deny === undefined && tokens >= BIG_RESULT) {
        const what = (e as { path?: string; command?: string }).path ?? (e as { command?: string }).command ?? ''
        await update($, spent, rows => addRow(rows, { label: `${e.tool} ${what}`.trim().slice(0, 60), tokens }))
      }
    } catch {
      // a row not recorded is a row not shown
    }
    return r
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, slot, next) => {
    if (!(await isOn($))) return next(slot) // off until /nibble:go
    if (slot.props.hasSurvey) return next(slot)
    // Other plugins share this slot: draw theirs below ours.
    const others = await next(slot).catch(() => undefined)

    const ui = $.ui.resolve(slot)
    const { Text, Box, Button } = ui
    const Svg = slot.surface !== 'terminal' && 'Svg' in ui ? ui.Svg : undefined
    await read($, tick) // redraws once a second while workers run
    const usage = await $.session.usage().catch(() => null)
    const budget = (await $.state.get({ plugin: 'nibble', key: 'budget' } as const).catch(() => undefined))?.value
    const usd = usage?.cost?.usd ?? 0
    const cap = budget?.usd ?? 0
    const context = usage?.context.percent ?? undefined
    const line = headline(usd, cap, context)
    // shortcut: compares spend with the last draw in this process; resets on reload, fine for a mouth.
    const chewing = usd > lastUsd
    lastUsd = usd
    const color = line.state === 'over' ? 'error' : line.state === 'tight' ? 'warning' : undefined
    const crewNow = (await $.agent.list().catch(() => [] as AgentInfo[])).filter(a => a.kind === 'local_agent' && working(a))
    const busy = crewNow.length
    const isOpen = (await read($, open)) === true
    const rows = top(await read($, spent))
    const kept = top(await read($, avoided))
    const crewButton = busy > 0 && (
      <Button key="crew" plain label={`${busy} working`} onPress={() => void $.ui.open({ id: CREW, title: 'Workers' }).catch(() => undefined)} />
    )
    const receipt = <Button key="receipt" plain label={isOpen ? 'Receipt ▴' : 'Receipt ▾'} onPress={() => update($, open, () => !isOpen)} />

    const top_line = Svg ? (
      <Box flexDirection="row" gap={2} alignItems="center">
        <Svg source={mascot('waiting', NIBBLE_COLOR, 0, undefined, chewing)} alt={chewing ? 'Nibble, chewing: spend is rising' : 'Nibble'} width={32} height={32} />
        <Box flexDirection="column">
          <Box flexDirection="row" gap={1}>
            <Text bold tabular color={color}>{`$${usd.toFixed(2)}`}</Text>
            {cap > 0 && <Text dimColor tabular>{`of $${cap.toFixed(2)}`}</Text>}
          </Box>
          {cap > 0 && <Svg source={biteMeterSvg(usd / cap)} alt={`${Math.round((usd / cap) * 100)}% of the budget used`} width={132} height={8} />}
        </Box>
        {context !== undefined && <Text dimColor tabular>{`ctx ${Math.round(context)}%`}</Text>}
        <Box flexGrow={1} />
        {crewNow.slice(0, 6).map((a, i) => (
          <Svg key={a.id} source={mascot('waiting', colorOf(a.model), i * 0.15, a.effort, true)} alt={`${a.description}: ${modelLine(a.model, a.effort)}`} width={22} height={22} />
        ))}
        {crewButton}
        {receipt}
      </Box>
    ) : (
      <Box flexDirection="row">
        <Text color={color} wrap="truncate-end">{busy ? `${line.text}  ·  ${busy} working` : line.text}</Text>
        <Box flexGrow={1} />
        {crewButton}
        {receipt}
      </Box>
    )

    const mine = (
      <Box key="nibble" flexDirection="column">
        {top_line}
        {isOpen && (
          <Box flexDirection="column">
            <Text bold>Spent</Text>
            {rows.length ? rows.map(r => <Text key={`s-${r.label}`} wrap="truncate-end">{rowText(r)}</Text>) : <Text dimColor>nothing big yet</Text>}
            <Text bold>Avoided</Text>
            {kept.length ? kept.map(r => <Text key={`a-${r.label}`} wrap="truncate-end">{rowText(r)}</Text>) : <Text dimColor>nothing yet</Text>}
            <Box flexDirection="row" gap={1}>
              <Button key="budget" plain label="Set budget" onPress={() => $.ui.toast('Type /nibble-budget <usd>, or /nibble-budget off')} />
              <Button key="handoff" plain label="Handoff" onPress={() => void $.command.run({ command: 'nibble:handoff', args: '' }).catch(() => undefined)} />
              <Button key="trace" plain label="Trace" onPress={() => void $.ui.open({ id: 'nibble-trace', title: 'Trace' }).catch(() => undefined)} />
            </Box>
          </Box>
        )}
      </Box>
    )
    return others ? <Box flexDirection="column">{mine}{others}</Box> : mine
  }).catch(($, e, next) => next(e))
}
