// The shelf: at compaction, old tool output is swapped for a short stub and its body goes to disk,
// where the `fetch` tool gets it back. No model call anywhere.
import { atom, update, read } from 'claude-code'
import type { EngineInterface, On, SessionMessage } from 'claude-code'

import { addRow, type Row } from './receipt'
import { isOn } from './gate'

export const TOOL = 'mcp__nibble__fetch'
const AGE_TURNS = 3 // a result is shelved once this many user prompts came after it
const MIN_TOKENS = 250 // smaller results stay
const MIN_SHRINK = 0.15 // below this share saved, nothing is shelved
const HEAD = 10 // lines kept from the top of a body
const TAIL = 10 // and from the bottom
const AROUND = 20 // lines each side of a fetch(id, around) match
const KEEP_MS = 7 * 24 * 3600_000 // unused shelves are deleted after this
const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const SHORT = /^[A-Za-z0-9]{8}$/ // a shelf folder: the first 8 characters of a session id
const OWN_FILE = /^(index\.json|s-[A-Za-z0-9]{8}-\d+\.txt)$/
// A result that looks like it holds a key stays in the transcript and is never written to disk.
// limit: a few common key shapes only; widen with the guards script's key patterns.
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(sk|pk|rk)-[A-Za-z0-9_-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}|\bxox[abpr]-[A-Za-z0-9-]{10,}|\bgithub_pat_[A-Za-z0-9_]{60,}|\bAIza[0-9A-Za-z_-]{35}|\bhf_[A-Za-z0-9]{30,}|^\s*[A-Z0-9_]*(SECRET|TOKEN|PASSWORD|API_KEY)[A-Z0-9_]*\s*=\s*\S+/m

const avoided = atom({ plugin: 'nibble', key: 'avoided' } as const, [] as Row[]) // the band draws it; see band.tsx

export type Item = { tool: string; target: string; tokens: number; file?: string; hash?: number; stale?: true; fetched: number }
export type Index = { stamp: number; n: number; items: Record<string, Item> }
export type Shelved = Item & { id: string; body: string }

export const tok = (s: string): number => Math.ceil(s.length / 4)

// FNV-1a, 32 bit: enough to tell that a file changed, not a security check.
export const hash = (s: string): number => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}

const targetOf = (input: Record<string, unknown>): string => {
  const t = input.file_path ?? input.notebook_path ?? input.path ?? input.command ?? input.pattern ?? input.url ?? input.query ?? ''
  return String(t).replace(/\s+/g, ' ').slice(0, 60)
}

export const stub = (body: string, id: string, tool: string, target: string, tokens: number): string => {
  const lines = body.split('\n')
  const keep = lines.length > HEAD + TAIL ? [...lines.slice(0, HEAD), '…', ...lines.slice(-TAIL)] : lines
  return `${keep.join('\n')}\n[shelved ${id} · ${tool} ${target} · ${tokens} tok · fetch("${id}") for all of it]`
}

// The 40 lines around the first line that holds `q` (case ignored); undefined when none does.
export const window = (body: string, q: string): string | undefined => {
  const lines = body.split('\n')
  const at = lines.findIndex(l => l.toLowerCase().includes(q.toLowerCase()))
  return at < 0 ? undefined : lines.slice(Math.max(0, at - AROUND), at + AROUND).join('\n')
}

const size = (ms: readonly SessionMessage[]) => ms.reduce((n, m) => n + m.text.length + (m.toolResults ?? []).reduce((a, r) => a + r.text.length, 0), 0)

// Which results to shelve and the transcript with their stubs. Pure: ids come from `short` and `n`.
export function plan(messages: readonly SessionMessage[], short: string, n: number, pinned: ReadonlySet<string>, hashes: ReadonlyMap<string, number>) {
  const prompts = messages.flatMap((m, i) => (m.role === 'user' && !m.toolResults?.length && m.text.trim() !== '' ? [i] : []))
  const cutoff = prompts.length >= AGE_TURNS ? prompts[prompts.length - AGE_TURNS]! : 0
  const uses = new Map(messages.flatMap((m, i) => m.toolUses.map(u => [u.tool_use_id, { ...u, at: i }] as const)))
  const editedAfter = (file: string, at: number) =>
    messages.some((m, i) => i > at && m.toolUses.some(u => EDITS.has(u.tool) && (u.input.file_path ?? u.input.notebook_path) === file))

  const shelved: Shelved[] = []
  const out = messages.map((m, i) => {
    if (i >= cutoff || m.role !== 'user' || !m.toolResults?.length) return m
    let changed = false
    const toolResults = m.toolResults.map(r => {
      const use = uses.get(r.tool_use_id)
      const tokens = tok(r.text)
      if (!use || r.isError || tokens <= MIN_TOKENS || SECRET.test(r.text)) return r
      if (use.tool === TOOL && pinned.has(String(use.input.id))) return r // fetched twice: it stays
      const id = `s-${short}-${n + shelved.length + 1}`
      const target = targetOf(use.input)
      const text = stub(r.text, id, use.tool, target, tokens)
      if (text.length >= r.text.length) return r
      const file = use.tool === 'Read' && typeof use.input.file_path === 'string' ? use.input.file_path : undefined
      const h = file ? hashes.get(file) : undefined
      shelved.push({
        id,
        body: r.text,
        tool: use.tool,
        target,
        tokens,
        fetched: 0,
        ...(file !== undefined && { file }),
        ...(h !== undefined && { hash: h }),
        ...(file !== undefined && editedAfter(file, use.at) && { stale: true as const }),
      })
      changed = true
      return { tool_use_id: r.tool_use_id, text, isError: false }
    })
    // A message handed back with its handle is the engine's own: drop it so the stubs are used.
    return changed ? { role: m.role, text: m.text, toolUses: m.toolUses, toolResults } : m
  })
  const before = size(messages)
  const after = size(out)
  return { messages: out, shelved, before: Math.ceil(before / 4), after: Math.ceil(after / 4), worth: before > 0 && (before - after) / before >= MIN_SHRINK }
}

// Every index write goes through here: one at a time, each from a fresh load.
let chain: Promise<unknown> = Promise.resolve()
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = chain.then(fn, fn)
  chain = run.catch(() => undefined)
  return run
}

async function dir($: EngineInterface, short?: string): Promise<string> {
  const root = (await $.session.repo())?.root ?? (await $.session.cwd())
  return `${root}/.nibble/shelf${short ? `/${short}` : ''}`
}

async function load($: EngineInterface, short: string): Promise<Index | undefined> {
  try {
    return JSON.parse(await $.fs.read(`${await dir($, short)}/index.json`)) as Index
  } catch {
    return undefined
  }
}

async function save($: EngineInterface, short: string, index: Index) {
  await $.fs.write(`${await dir($, short)}/index.json`, JSON.stringify(index))
}

// In session state, so a plugin reload keeps them.
const hashes = atom({ plugin: 'nibble', key: 'hashes' } as const, {} as Record<string, number>)

const CLAMP_TOKENS = 6000 // command output over this is cut
const KEEP_CHARS = 6000 // about 1.5k tokens kept at each end

// The head and tail kept of a long command output, cut at line ends; undefined when it is short enough.
export const clamp = (out: string): { head: string; tail: string } | undefined => {
  if (tok(out) <= CLAMP_TOKENS) return undefined
  const head = out.slice(0, KEEP_CHARS)
  const tail = out.slice(-KEEP_CHARS)
  const h = head.lastIndexOf('\n')
  const t = tail.indexOf('\n')
  return { head: h > 0 ? head.slice(0, h) : head, tail: t >= 0 ? tail.slice(t + 1) : tail }
}

// One body onto this session's shelf; its id, or undefined when it did not read back exactly.
async function put($: EngineInterface, tool: string, target: string, body: string): Promise<string | undefined> {
  const short = (await $.session.id()).slice(0, 8)
  const index = (await load($, short)) ?? { stamp: 0, n: 0, items: {} }
  const id = `s-${short}-${index.n + 1}`
  const d = await dir($, short)
  await $.fs.write(`${await dir($)}/.gitignore`, '*\n')
  await $.fs.write(`${d}/${id}.txt`, body)
  if ((await $.fs.read(`${d}/${id}.txt`)) !== body) return undefined
  await save($, short, { stamp: await $.clock.now(), n: index.n + 1, items: { ...index.items, [id]: { tool, target, tokens: tok(body), fetched: 0 } } })
  return id
}

// At session start: restamp this session's shelf, delete shelves unused for KEEP_MS.
export async function startShelf($: EngineInterface) {
  await $.tool.register({
    name: 'fetch',
    description: 'Get back a shelved tool result by its id (from a "[shelved s-… ]" stub). Give `around` to get only the 40 lines around its first match.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, around: { type: 'string', description: 'text to centre on; omit for the whole body' } },
      required: ['id'],
      additionalProperties: false,
    },
    isReadOnly: true,
  })
  const short = (await $.session.id()).slice(0, 8)
  const now = await $.clock.now()
  await serial(async () => {
    const mine = await load($, short)
    if (mine) await save($, short, { ...mine, stamp: now })
    const top = await dir($)
    const all = await $.fs.list(top).catch(() => [])
    for (const d of all) {
      // Only a real folder with a shelf's name and our own index; links and strangers are left alone.
      if (d.kind !== 'dir' || d.name === short || !SHORT.test(d.name)) continue
      const index = await load($, d.name)
      if (!index || typeof index.stamp !== 'number' || now - index.stamp < KEEP_MS) continue
      const files = await $.fs.list(`${top}/${d.name}`).catch(() => [])
      // Only files this plugin writes; fs.remove leaves a folder that still holds anything else.
      for (const f of files) if (f.kind === 'file' && OWN_FILE.test(f.name)) await $.fs.remove(`${top}/${d.name}/${f.name}`).catch(() => undefined)
      await $.fs.remove(`${top}/${d.name}`).catch(() => undefined)
    }
  })
}

async function shelve($: EngineInterface, messages: readonly SessionMessage[]) {
  const short = (await $.session.id()).slice(0, 8)
  const index = (await load($, short)) ?? { stamp: 0, n: 0, items: {} }
  const pinned = new Set(Object.entries(index.items).flatMap(([id, it]) => (it.fetched >= 2 ? [id] : [])))
  const p = plan(messages, short, index.n, pinned, new Map(Object.entries(await read($, hashes))))
  if (!p.worth || p.shelved.length === 0) return undefined
  const d = await dir($, short)
  await $.fs.write(`${await dir($)}/.gitignore`, '*\n')
  for (const s of p.shelved) {
    await $.fs.write(`${d}/${s.id}.txt`, s.body)
    // A body that does not read back exactly is not trusted: shelve nothing.
    if ((await $.fs.read(`${d}/${s.id}.txt`)) !== s.body) return undefined
  }
  const items = { ...index.items }
  for (const { id, body, ...item } of p.shelved) items[id] = item
  await save($, short, { stamp: await $.clock.now(), n: index.n + p.shelved.length, items })
  return p
}

export async function fetchShelved($: EngineInterface, id: string, around?: string): Promise<string> {
  const m = /^s-([^-]+)-\d+$/.exec(id.trim())
  if (!m) return `No shelved result "${id}". Ids look like s-1a2b3c4d-7.`
  const short = m[1]!
  return serial(async () => {
    const index = await load($, short)
    const item = index?.items[id.trim()]
    const body = item ? await $.fs.read(`${await dir($, short)}/${id.trim()}.txt`).catch(() => undefined) : undefined
    if (!index || !item || body === undefined) return `Shelved result ${id} has expired: run the tool again.`
    let old = item.stale === true
    if (!old && item.file && item.hash !== undefined) {
      const now = await $.fs.read(item.file).catch(() => undefined)
      old = now === undefined || hash(now) !== item.hash
    }
    await save($, short, { ...index, stamp: await $.clock.now(), items: { ...index.items, [id.trim()]: { ...item, fetched: item.fetched + 1 } } })
    const part = around ? window(body, around) : body
    const text = part ?? `"${around}" is not in ${id}; here is all of it.\n${body}`
    return old ? `OUT OF DATE: read the file again.\n${text}` : text
  })
}

export function shelf(on: On) {
  on('session.compact', async ($, c, next) => {
    if (!(await isOn($))) return next(c) // off until /nibble:go
    if (c.agentId || c.trigger === 'precompute') return next(c)
    let p: Awaited<ReturnType<typeof shelve>>
    try {
      p = await serial(() => shelve($, c.messages))
    } catch {
      p = undefined // a shelf that failed leaves the engine's own compaction
    }
    if (!p) return next(c)
    const saved = p.shelved.reduce((a, s) => a + s.tokens, 0)
    await update($, avoided, rows => {
      const was = rows.find(r => r.label.endsWith('outputs shelved'))
      const n = (was ? Number(was.label.split(' ')[0]) : 0) + p!.shelved.length
      return [...rows.filter(r => r !== was), { label: `${n} outputs shelved`, tokens: (was?.tokens ?? 0) + saved }]
    }).catch(() => undefined)
    return { messages: p.messages, tokensBefore: p.before, tokensAfter: p.after }
  })

  on('tool.call', { tool: TOOL }, async ($, call) => {
    if (!(await isOn($))) return { result: 'Nibble is off in this session until the user types /nibble:go.' }
    const input = call as unknown as { id?: unknown; around?: unknown }
    try {
      return { result: await fetchShelved($, String(input.id ?? ''), typeof input.around === 'string' && input.around ? input.around : undefined) }
    } catch (err) {
      return { result: `fetch failed: ${err instanceof Error ? err.message : String(err)}` }
    }
  })

  // Hash a file when it is read, so a fetch can tell the file changed since.
  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    if (!(await isOn($))) return next(e) // off until /nibble:go
    const r = await next(e)
    try {
      const file = (e as unknown as { file_path?: unknown }).file_path
      if (r.deny === undefined && !r.isError && typeof file === 'string') {
        const h = hash(await $.fs.read(file))
        await update($, hashes, all => ({ ...all, [file]: h }))
      }
    } catch {
      // no hash: fetch falls back to the edit check
    }
    return r
  })

  // Long command output: keep both ends, shelve the whole of it. Failed, cut-off and background runs stay as they are.
  on('tool.call', { tool: 'Bash' }, async ($, call, next) => {
    if (!(await isOn($))) return next(call) // off until /nibble:go
    const r = await next(call)
    if (r.deny !== undefined || r.isError) return r
    const res = r.result as { stdout?: unknown; interrupted?: boolean; isImage?: boolean; stdoutHoldsOutputEnd?: boolean; backgroundTaskId?: string; persistedOutputPath?: string }
    // Output the engine already saved to a file of its own is left to it.
    if (typeof res.stdout !== 'string' || res.interrupted || res.isImage || res.stdoutHoldsOutputEnd || res.backgroundTaskId || res.persistedOutputPath) return r
    const cut = clamp(res.stdout)
    if (!cut || SECRET.test(res.stdout)) return r // key-like output never goes to disk
    let id: string | undefined
    try {
      id = await serial(() => put($, 'Bash', targetOf(call as unknown as Record<string, unknown>), res.stdout as string))
    } catch {
      id = undefined
    }
    if (!id) return r
    const saved = tok(res.stdout) - tok(cut.head) - tok(cut.tail)
    await update($, avoided, rows => addRow(rows, { label: `command output cut (${id})`, tokens: saved })).catch(() => undefined)
    const stdout = `${cut.head}\n[nibble: ${saved} tokens of the middle cut; all of it is shelved as ${id}: fetch("${id}", around) gets any part]\n${cut.tail}`
    return { result: { ...res, stdout }, ...(r.context && { context: r.context }) } as typeof r
  })
}
