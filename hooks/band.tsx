// The receipt band: one line above the prompt, and a short Spent / Avoided list that opens under it.
import { atom, update, read } from 'claude-code'
import type { On } from 'claude-code'

import { addRow, headline, rowText, top } from './receipt'
import type { Row } from './receipt'

// The state scan reads atoms only in the file that uses them; route.ts declares `spent` the same way.
const spent = atom({ plugin: 'nibble', key: 'spent' } as const, [] as Row[])
const avoided = atom({ plugin: 'nibble', key: 'avoided' } as const, [] as Row[])
const open = atom({ plugin: 'nibble', key: 'open' } as const, false)

const BIG_RESULT = 2_000 // tokens: a tool result smaller than this is not worth a row
const CHARS_PER_TOKEN = 4 // rough: the receipt says "about"

export function band(on: On) {
  // A tool result big enough to matter becomes a Spent row, e.g. "Read hooks/x.ts  12k".
  on('tool.call', async ($, e, next) => {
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
    if (slot.props.hasSurvey) return next(slot)
    // Other plugins share this slot: draw theirs below ours.
    const others = await next(slot).catch(() => undefined)

    const { Text, Box, Button } = $.ui.resolve(slot)
    const usage = await $.session.usage().catch(() => null)
    const budget = (await $.state.get({ plugin: 'nibble', key: 'budget' } as const).catch(() => undefined))?.value
    const line = headline(usage?.cost?.usd ?? 0, budget?.usd ?? 0, usage?.context.percent ?? undefined)
    const color = line.state === 'over' ? 'error' : line.state === 'tight' ? 'warning' : undefined
    const isOpen = (await read($, open)) === true
    const rows = top(await read($, spent))
    const kept = top(await read($, avoided))

    const mine = (
      <Box key="nibble" flexDirection="column">
        <Box flexDirection="row">
          <Text color={color} wrap="truncate-end">{line.text}</Text>
          <Box flexGrow={1} />
          <Button key="receipt" plain label={isOpen ? 'Receipt ▴' : 'Receipt ▾'} onPress={() => update($, open, () => !isOpen)} />
        </Box>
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
