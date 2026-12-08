#!/usr/bin/env node
// Nibble guards: three command hooks in one script. Each says one line with numbers and never refuses,
// except that a write holding a key asks the user first. A guard that fails does nothing.
'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')

let input = {}
try {
  input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}')
} catch {
  // no input: nothing to guard
}

const event = input.hook_event_name
const tool = input.tool_name
const args = input.tool_input || {}
const home = process.env.CLAUDE_CONFIG_DIR || path.join(process.env.HOME || os.homedir(), '.claude') // same order as gate.ts
const dir = path.join(home, 'nibble')
// Off until /nibble:go writes this session's flag file.
if (!input.session_id || !fs.existsSync(path.join(dir, 'on', path.basename(String(input.session_id))))) process.exit(0)

// Read-only tools write nothing; these formats the Read tool turns into pictures or pages, so file size says nothing about tokens.
const NOT_TEXT = /\.(png|jpe?g|gif|webp|bmp|ico|pdf|ipynb)$/i
const EDITS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']
// Key shapes with a fixed prefix and length; a looser pattern would flag ordinary names such as "desk-booking-component".
const KEY = /AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60,}|\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|\bhf_[A-Za-z0-9]{30,}/

const say = extra => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: event, ...extra } }))

// bigReadKb comes from the plugin options; the plugin writes them here at session start.
function bigRead() {
  try {
    const kb = Number(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).bigReadKb)
    if (kb >= 1) return kb * 1024
  } catch {
    // no settings file: the default
  }
  return 30 * 1024
}

// Per-session memory of reads, under the user's own config folder, pruned after 7 days.
const file = path.join(dir, 'sessions', `${String(input.session_id || 'none').replace(/[^\w-]/g, '')}.json`)
const load = () => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return { reads: {} }
  }
}
function save(state) {
  try {
    const folder = path.dirname(file)
    fs.mkdirSync(folder, { recursive: true })
    if (!fs.existsSync(file)) {
      for (const name of fs.readdirSync(folder)) {
        const old = path.join(folder, name)
        if (name.endsWith('.json') && Date.now() - fs.statSync(old).mtimeMs > 7 * 86400000) fs.unlinkSync(old)
      }
    }
    fs.writeFileSync(file, JSON.stringify(state))
  } catch {
    // memory is best effort
  }
}

try {
  if (event === 'PreToolUse') {
    // A key in new text: ask the user first.
    const text = [args.content, args.new_string, args.new_source, ...(Array.isArray(args.edits) ? args.edits : []).map(e => e && e.new_string)].filter(Boolean).join('\n')
    const hit = KEY.exec(text)
    if (hit) {
      say({
        permissionDecision: 'ask',
        permissionDecisionReason: `Nibble: this write to ${args.file_path || args.notebook_path} looks like it holds a key (${hit[0].slice(0, 6)}...). Keep keys in environment variables or an ignored file.`,
      })
    }
  } else if (event === 'PostToolUse' && tool === 'Read' && args.file_path) {
    const state = load()
    let note = ''
    // The same part of a file read again by the same agent, with no edit between.
    const key = `${input.agent_id || 'main'}|${args.file_path}|${args.offset || ''}|${args.limit || ''}`
    state.reads[key] = (state.reads[key] || 0) + 1
    if (state.reads[key] === 2) note = `Nibble: you already read this exact part of ${args.file_path} and it has not changed. Reuse what you read.`
    // A whole big text file: it went through; next time search first and read a range.
    let size = 0
    try {
      size = fs.statSync(args.file_path).size
    } catch {
      // gone or unreadable: no size note
    }
    if (!note && size > bigRead() && args.offset == null && args.limit == null && !NOT_TEXT.test(args.file_path)) {
      note = `Nibble: ${args.file_path} is ${Math.round(size / 1024)} KB, about ${Math.round(size / 4000)}k tokens. Next time search first, then read a range with offset and limit.`
    }
    save(state)
    if (note) say({ additionalContext: note })
  } else if (event === 'PostToolUse') {
    const state = load()
    if (EDITS.includes(tool) && (args.file_path || args.notebook_path)) {
      // The file changed for every agent, so every agent's reads of it are forgotten.
      const changed = args.file_path || args.notebook_path
      for (const key of Object.keys(state.reads)) if (key.includes(`|${changed}|`)) delete state.reads[key]
    } else if (tool === 'Bash') {
      // A command can change any file: forget all reads rather than call a read of new content a repeat.
      state.reads = {}
    }
    save(state)
  }
} catch {
  // a guard must never break the session
}
