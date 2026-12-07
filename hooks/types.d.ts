export type Told = 'open' | 'tight' | 'over'
export type Row = { label: string; tokens: number; note?: string; flag?: true }

declare module 'claude-code' {
  interface PluginState {
    nibble: {
      budget: { usd: number; told: Told }
      spent: Row[] // the biggest costs of this task
      avoided: Row[] // what the guards and the shelf kept out
      open: boolean // the receipt is open
    }
  }
}
