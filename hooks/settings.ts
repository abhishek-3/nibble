// A command hook gets no plugin options, so the plugin writes the one it needs where the script reads it.
export const settingsText = (options: Record<string, unknown>): string => {
  const kb = Number(options.bigReadKb)
  return JSON.stringify({ bigReadKb: kb >= 1 ? kb : 30 })
}
