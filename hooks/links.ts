// $.fs.read follows links, so a link in the repo could pull a file from outside it into a prompt or a result.
// These helpers find the links first, so the callers can skip them.
import type { EngineInterface } from 'claude-code'

// Paths (relative to root, forward slashes) of links among the direct entries of the folders that hold `files`.
export async function linksAmong($: EngineInterface, root: string, files: readonly string[]): Promise<Set<string>> {
  const folders = [...new Set(files.map(f => f.slice(0, f.lastIndexOf('/') + 1)))]
  const found = new Set<string>()
  await Promise.all(
    folders.map(async d => {
      for (const x of await $.fs.list(`${root}/${d}`).catch(() => [])) if (x.isLink) found.add(`${d}${x.name}`)
    }),
  )
  return found
}
