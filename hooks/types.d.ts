export type Told = 'open' | 'tight' | 'over'

declare module 'claude-code' {
  interface PluginState {
    nibble: { budget: { usd: number; told: Told } }
  }
}
