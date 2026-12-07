// What the band shows: the headline line and the short Spent / Avoided lists. Pure, so it can be tested alone.
import { stateOf } from './budget'
import type { State } from './budget'

// One line of the receipt. `flag` puts a row first (a worker that cost more than doing the work here).
export type Row = { label: string; tokens: number; note?: string; flag?: true }

export const MAX_ROWS = 4 // rows shown per list
export const KEEP_ROWS = 20 // rows kept per list in state

export const money = (d: number): string => (d < 0.01 ? '<$0.01' : `$${d.toFixed(2)}`)

export const k = (n: number): string => (n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)

const BAR = 10

// "▰▰▰▰▱▱▱▱▱▱" for the share of the budget spent, full when over 100%.
export const meter = (spent: number, usd: number): string => {
  const on = Math.min(BAR, Math.round((spent / usd) * BAR))
  return '▰'.repeat(on) + '▱'.repeat(BAR - on)
}

export type Headline = { text: string; state: State | undefined }

// "$0.42 of $1.00  ▰▰▰▰▱▱▱▱▱▱  ·  context 38%", or "$0.42  ·  context 38%" with no budget.
export const headline = (spent: number, usd: number, context: number | undefined): Headline => {
  const ctx = context === undefined ? '' : `  ·  context ${Math.round(context)}%`
  if (usd <= 0) return { text: `$${spent.toFixed(2)}${ctx}`, state: undefined }
  return { text: `$${spent.toFixed(2)} of $${usd.toFixed(2)}  ${meter(spent, usd)}${ctx}`, state: stateOf(spent, usd) }
}

// Flagged rows first, then the biggest; at most `MAX_ROWS`.
export const top = (rows: readonly Row[], n = MAX_ROWS): Row[] =>
  [...rows].sort((a, b) => Number(b.flag ?? false) - Number(a.flag ?? false) || b.tokens - a.tokens).slice(0, n)

export const rowText = (r: Row): string => (r.tokens > 0 ? `${r.label}  ${k(r.tokens)}${r.note ? `, ${r.note}` : ''}` : `${r.label}${r.note ? `  ${r.note}` : ''}`)

// Adds a row and keeps the KEEP_ROWS biggest (flagged rows sort first, so they stay).
export const addRow = (rows: readonly Row[], row: Row): Row[] => top([...rows, row], KEEP_ROWS)
