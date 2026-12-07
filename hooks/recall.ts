// recall(query, k): BM25 over 40-line chunks of tracked source files and this session's shelf,
// so the model finds code without a search loop.
import type { EngineInterface, On } from 'claude-code'

export const TOOL = 'mcp__nibble__recall'
const LINES = 40 // chunk size
const OUT_CAP = 6_000 // characters returned
const MAX_FILES = 1_500
const MAX_BYTES = 200_000 // a bigger file is skipped: it is data or generated
const SOURCE = /\.(?:[cm]?[jt]sx?|py|go|rs|rb|java|kt|swift|c|h|cc|cpp|hpp|cs|php|sh|sql|md|json|ya?ml|toml|css|html?|vue|svelte)$/i
const K1 = 1.2
const B = 0.75

export type Chunk = { path: string; start: number; end: number; text: string }
export type Hit = { chunk: Chunk; score: number }

// "readFileSync" -> read file sync: camelCase splits, everything lowercase, letters and digits only.
export const terms = (s: string): string[] => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z0-9]+/g) ?? []

export function chunk(path: string, text: string): Chunk[] {
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/)
  const found: Chunk[] = []
  for (let at = 0; at < lines.length; at += LINES) {
    const body = lines.slice(at, at + LINES).join('\n')
    if (body.trim()) found.push({ path, start: at + 1, end: Math.min(at + LINES, lines.length), text: body })
  }
  return found
}

// One BM25 score per document; 0 when no query term occurs in it.
export function bm25(query: string, docs: readonly string[]): number[] {
  const wanted = [...new Set(terms(query))]
  const tokens = docs.map(terms)
  if (!wanted.length || !tokens.length) return docs.map(() => 0)
  const avg = tokens.reduce((sum, t) => sum + t.length, 0) / tokens.length || 1
  const holding = new Map(wanted.map(t => [t, tokens.filter(d => d.includes(t)).length]))
  return tokens.map(doc => {
    const count = new Map<string, number>()
    for (const t of doc) count.set(t, (count.get(t) ?? 0) + 1)
    let score = 0
    for (const t of wanted) {
      const f = count.get(t) ?? 0
      if (!f) continue
      const n = holding.get(t) ?? 0
      const idf = Math.log(1 + (tokens.length - n + 0.5) / (n + 0.5))
      score += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * doc.length) / avg))
    }
    return score
  })
}

export function rank(query: string, chunks: readonly Chunk[], k: number): Hit[] {
  const scores = bm25(query, chunks.map(c => c.text))
  return chunks
    .map((c, i) => ({ chunk: c, score: scores[i] ?? 0 }))
    .filter(h => h.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
}

export function render(hits: readonly Hit[], cap = OUT_CAP): string {
  let out = ''
  for (const { chunk: c, score } of hits) {
    const shelved = /^\.nibble\/shelf\/[^/]+\/(s-[^/]+)\.txt$/.exec(c.path)?.[1]
    // A shelved body is old tool output, not the file now: say so, so a stale snapshot is not read as current code.
    const tag = shelved ? ` [shelved output, may be stale; fetch("${shelved}") checks it]` : ''
    const block = `${c.path}:${c.start}-${c.end} (${score.toFixed(2)})${tag}\n${c.text}\n\n`
    if (out.length + block.length > cap) {
      if (cap - out.length > 200) out += `${block.slice(0, cap - out.length - 1)}…`
      break
    }
    out += block
  }
  return out.trimEnd()
}

// limit: the whole corpus is read and scored on every call, capped at MAX_FILES x MAX_BYTES; cache by modified time if repos get big.
async function corpus($: EngineInterface): Promise<Chunk[]> {
  const root = (await $.session.repo().catch(() => null))?.root ?? (await $.session.cwd())
  const ls = await $.process.run(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root })
  // No file list means nothing to search: "no matches" would read as "the code has none of it".
  if (ls.exitCode !== 0) throw new Error(`no file list to search (git ls-files in ${root}: ${ls.stderr.trim().split('\n')[0] || `exit ${ls.exitCode}`}); recall needs a git repo`)
  const files = ls.stdout.split('\0').filter(f => f && SOURCE.test(f)).slice(0, MAX_FILES)
  // $.fs.read follows links: skip them so nothing outside the repo enters the results.
  const folders = [...new Set(files.map(f => f.slice(0, f.lastIndexOf('/') + 1)))]
  const links = new Set<string>()
  await Promise.all(
    folders.map(async d => {
      for (const x of await $.fs.list(`${root}/${d}`).catch(() => [])) if (x.isLink) links.add(`${d}${x.name}`)
    }),
  )
  const found: Chunk[] = []
  const add = async (path: string, label: string) => {
    const text = await $.fs.read(path).catch(() => '')
    if (text.length <= MAX_BYTES) found.push(...chunk(label, text))
  }
  await Promise.all(files.filter(f => !links.has(f)).map(f => add(`${root}/${f}`, f)))
  // This session's shelf only: other sessions' outputs stay out.
  const short = (await $.session.id()).slice(0, 8)
  const shelf = `${root}/.nibble/shelf/${short}`
  for (const f of await $.fs.list(shelf).catch(() => []))
    if (f.kind === 'file' && !f.isLink && /^s-[A-Za-z0-9]{8}-\d+\.txt$/.test(f.name)) await add(`${shelf}/${f.name}`, `.nibble/shelf/${short}/${f.name}`)
  return found
}

export async function recall($: EngineInterface, query: string, k: number): Promise<string> {
  if (!query.trim()) return 'Give a query: a few words from the code you want to find.'
  const hits = rank(query, await corpus($), k)
  return hits.length ? render(hits) : `No matches for "${query}". Try other words from the code, or search the files.`
}

export async function startRecall($: EngineInterface) {
  await $.tool.register({
    name: 'recall',
    description: 'Search this repo and this session’s shelf by keywords, ranked by BM25. Returns path:start-end chunks. Use it before searching file by file.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' }, k: { type: 'number', description: 'hits, default 5, at most 10' } },
      required: ['query'],
      additionalProperties: false,
    },
    isReadOnly: true,
  })
}

export function recallTool(on: On) {
  on('tool.call', { tool: TOOL }, async ($, e) => {
    const input = e as unknown as { query?: unknown; k?: unknown }
    try {
      const k = Math.min(10, Math.max(1, Math.floor(Number(input.k) || 5)))
      return { result: await recall($, String(input.query ?? ''), k) }
    } catch (err) {
      return { result: `recall failed: ${err instanceof Error ? err.message : String(err)}. Search the files instead.` }
    }
  })
}
