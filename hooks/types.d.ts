export type Told = 'open' | 'tight' | 'over'
export type Row = { label: string; tokens: number; note?: string; flag?: true }

// Dollars for one worker's chunk: done here, or as this worker. Saved = here minus what the worker really cost.
export type Priced = { here: number; there: number; estimate?: number }

export type TraceRow = { calls: number; tokens: number }

declare module 'claude-code' {
  interface PluginState {
    nibble: {
      budget: { usd: number; told: Told }
      spent: Row[] // the biggest costs of this task
      avoided: Row[] // what the guards and the shelf kept out
      open: boolean // the receipt is open
      priced: Record<string, Priced> // worker agent id -> what Nibble priced it at when it started
      tick: number // counts up once a second while a subagent works, so the band and Workers pane redraw
      hashes: Record<string, number> // file path -> hash of its text when last read, for fetch's out-of-date check
      trace: { byTool: Record<string, TraceRow>; byKey: Record<string, TraceRow>; byAgent: Record<string, TraceRow>; unused: string[]; trackedDays: number }
    }
  }
}
