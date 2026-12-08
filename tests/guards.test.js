// Run: node tests/guards.test.js
'use strict'
const assert = require('assert')
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const script = path.join(__dirname, '..', 'hooks', 'guards.js')
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-work-'))
// A private config folder, so the test never touches the real ~/.claude.
const config = fs.mkdtempSync(path.join(os.tmpdir(), 'nb-config-'))
const env = { ...process.env, CLAUDE_CONFIG_DIR: config }
let n = 0
let session = 's0'
// /nibble:go writes a flag file per session; sessions named "off-…" never get one.
const switchOn = id => (fs.mkdirSync(path.join(config, 'nibble', 'on'), { recursive: true }), fs.writeFileSync(path.join(config, 'nibble', 'on', id), 'on\n'))
const hook = input => {
  if (!session.startsWith('off')) switchOn(session)
  return spawnSync(process.execPath, [script], { input: JSON.stringify({ session_id: session, cwd: work, ...input }), encoding: 'utf8', env }).stdout
}

const big = path.join(work, 'big.js')
fs.writeFileSync(big, 'x'.repeat(40_000))
const small = path.join(work, 'small.js')
fs.writeFileSync(small, 'y = 1')
const read = (file, extra = {}, agent) => hook({ hook_event_name: 'PostToolUse', tool_name: 'Read', tool_input: { file_path: file, ...extra }, ...(agent && { agent_id: agent }) })
// Each check is a fresh session, so one check's reads never count as another's repeats.
const check = (name, fn) => ((session = `s${++n}`), fn(), console.log('ok', n, name))

check('a whole big file goes through with a note that has numbers', () => {
  const out = JSON.parse(read(big))
  assert.match(out.hookSpecificOutput.additionalContext, /big\.js is 39 KB, about 10k tokens\. Next time search first/)
  assert.ok(!('permissionDecision' in out.hookSpecificOutput), 'a read is never refused')
})

check('a ranged read, a small file and a picture get no size note', () => {
  assert.strictEqual(read(big, { limit: 50 }), '')
  assert.strictEqual(read(small), '')
  const pic = path.join(work, 'a.png')
  fs.writeFileSync(pic, 'x'.repeat(40_000))
  assert.strictEqual(read(pic), '')
})

check('bigReadKb from the settings file moves the limit', () => {
  fs.mkdirSync(path.join(config, 'nibble'), { recursive: true })
  fs.writeFileSync(path.join(config, 'nibble', 'settings.json'), JSON.stringify({ bigReadKb: 100 }))
  assert.strictEqual(read(big), '')
  session = 'limit-lower'
  fs.writeFileSync(path.join(config, 'nibble', 'settings.json'), JSON.stringify({ bigReadKb: 10 }))
  assert.match(read(big), /big\.js is 39 KB/)
  fs.rmSync(path.join(config, 'nibble', 'settings.json'))
})

check('the second read of the same range gets the repeat note; an edit or another agent resets it', () => {
  assert.strictEqual(read(small), '')
  assert.match(read(small), /already read this exact part of .*small\.js/)
  assert.strictEqual(read(small), '') // only the second read speaks
  hook({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: small } })
  assert.strictEqual(read(small), '')
  assert.strictEqual(read(small, {}, 'worker-1'), '') // a worker's first read is not a repeat
})

check('a command forgets every read', () => {
  const other = path.join(work, 'other.js')
  fs.writeFileSync(other, 'z')
  read(other)
  hook({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'git checkout .' } })
  assert.strictEqual(read(other), '')
})

check('a write holding a key asks; a clean write and a look-alike name pass', () => {
  const key = 'AKIA' + 'ABCDEFGHIJKLMNOP'
  const ask = JSON.parse(hook({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: 'a.js', content: `k="${key}"` } }))
  assert.strictEqual(ask.hookSpecificOutput.permissionDecision, 'ask')
  const nb = JSON.parse(hook({ hook_event_name: 'PreToolUse', tool_name: 'NotebookEdit', tool_input: { notebook_path: 'n.ipynb', new_source: `k="${key}"` } }))
  assert.strictEqual(nb.hookSpecificOutput.permissionDecision, 'ask')
  assert.strictEqual(hook({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: 'a.js', content: 'x=1' } }), '')
  assert.strictEqual(hook({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: 'a.css', content: '.desk-booking-component-name{}' } }), '')
})

check('bad or empty input does nothing', () => {
  assert.strictEqual(spawnSync(process.execPath, [script], { input: 'not json', encoding: 'utf8', env }).stdout, '')
  assert.strictEqual(hook({}), '')
})

check('before /nibble:go a session gets nothing, not even the key check', () => {
  session = 'off-1'
  assert.strictEqual(read(big), '')
  assert.strictEqual(hook({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: 'a.js', content: 'k="AKIA' + 'ABCDEFGHIJKLMNOP"' } }), '')
  assert.ok(!fs.existsSync(path.join(config, 'nibble', 'sessions', 'off-1.json')))
})

check('session memory is under the config folder', () => {
  assert.ok(fs.readdirSync(path.join(config, 'nibble', 'sessions')).includes('s1.json'))
})
