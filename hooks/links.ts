// $.fs.read follows links, so a link in the repo could pull a file from outside it into a prompt or a result.
// linkedPaths finds the links first, and a path counts as linked when it or any folder above it is one.
import type { EngineInterface } from 'claude-code'

const parents = (path: string): string[] => {
  const parts = path.split('/')
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join('/'))
}

// Returns a test for paths relative to `root` (forward slashes).
export async function linkedPaths($: EngineInterface, root: string, files: readonly string[]): Promise<(path: string) => boolean> {
  // Every folder that holds a file, and every folder above those: each is listed once for its own entries.
  const folders = new Set<string>([''])
  for (const f of files) for (const p of parents(f)) folders.add(p)
  const linked = new Set<string>()
  await Promise.all(
    [...folders].map(async dir => {
      for (const x of await $.fs.list(dir ? `${root}/${dir}` : root).catch(() => [])) if (x.isLink) linked.add(dir ? `${dir}/${x.name}` : x.name)
    }),
  )
  return path => linked.has(path) || parents(path).some(p => linked.has(p))
}
