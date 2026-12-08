// Nibble stays off in a session until /nibble:go. Until then every hook passes straight through,
// its tools and command are not registered, and the guards script exits at once.
// The switch is a flag file per session, so the guards script and a reloaded module both see it.
import type { EngineInterface } from 'claude-code'

export async function homeOf($: EngineInterface): Promise<string> {
  // || not ??: an empty variable falls through, as it does in guards.js. HOME before USERPROFILE there too.
  return (await $.env.get('CLAUDE_CONFIG_DIR')) || `${(await $.env.get('HOME')) || (await $.env.get('USERPROFILE')) || ''}/.claude`
}

const known = new Map<string, boolean>() // session id -> on, so a hook reads the flag file once
async function flag($: EngineInterface): Promise<string> {
  return `${await homeOf($)}/nibble/on/${await $.session.id()}`
}

export async function isOn($: EngineInterface): Promise<boolean> {
  if ((await $.env.get('NIBBLE_TEST_ON')) === '1') return true // the test suite's switch; never set in real use
  const id = await $.session.id()
  const cached = known.get(id)
  if (cached !== undefined) return cached
  const on = await $.fs.read(await flag($)).then(() => true, () => false)
  known.set(id, on)
  return on
}

export async function switchOn($: EngineInterface) {
  await $.fs.write(await flag($), 'on\n')
  known.set(await $.session.id(), true)
}
