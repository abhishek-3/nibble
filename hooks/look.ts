// Nibble's drawings: the worker mascot ("Nib"), the budget meter and a token sparkline, as SVG strings.
// Pure, so they can be tested alone. Nib's frames come from Blender (frames.ts); the meters are drawn here.
import { NIB_FRAMES } from './frames'
import { familyOf } from './price'

export type Mood = 'busy' | 'waiting' | 'done' | 'failed' | 'asleep'

// One colour per model family, so a glance tells which model each worker runs on.
export const FAMILY_COLOR: Record<string, string> = {
  haiku: '#2e9e5b',
  sonnet: '#d4a31c',
  opus: '#d97757',
  fable: '#7446b8',
}
export const NIBBLE_COLOR = '#d97757'

// The Workers pane's own palette (tennis colours), drawn matte: Wimbledon green, tennis-ball yellow, clay orange, US Open blue.
// The band above the prompt keeps FAMILY_COLOR.
export const PANE_COLOR: Record<string, string> = {
  haiku: '#115b3b',
  sonnet: '#cde43a',
  opus: '#e67e51',
  fable: '#0e4c92',
}
export const paneColorOf = (model: string | undefined): string => PANE_COLOR[familyOf(model ?? '') ?? ''] ?? NIBBLE_COLOR

export const colorOf = (model: string | undefined): string => FAMILY_COLOR[familyOf(model ?? '') ?? ''] ?? NIBBLE_COLOR

// How an agent's status reads as a mood.
export const moodOf = (status: string): Mood =>
  status === 'running' ? 'busy' : status === 'completed' ? 'done' : status === 'failed' || status === 'killed' ? 'failed' : 'waiting'

export type Effort = string | number | undefined

// Which Blender-rendered face an effort level wears: dots, flat eyes, "> <", sunglasses.
export const faceOf = (effort: Effort): keyof typeof NIB_FRAMES =>
  effort === 'low' ? 'low' : effort === 'high' ? 'high' : effort === 'xhigh' || effort === 'max' ? 'xhigh' : 'medium'

// A multiply tint: the frames are light grey plastic, so each channel scales to the model colour
// and the black face stays black.
const tint = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => (v / 255).toFixed(3))
  return `${c[0]} 0 0 0 0 0 ${c[1]} 0 0 0 0 0 ${c[2]} 0 0 0 0 0 1 0`
}

const MATTE = ['R', 'G', 'B'].map(c => `<feFunc${c} type="gamma" amplitude="0.86" exponent="1.3" offset="0"/>`).join('').replace(/^/, '<feComponentTransfer>') + '</feComponentTransfer>'

const FRAME_S = 0.14 // seconds a frame shows: 8 frames make a 1.12 s loop

// Nib, the blocky worker rendered in Blender, tinted to its model's colour.
// Running (busy, or `running` set by the band while spend rises) plays the loop: toes wiggle,
// arms swing, eyes glance and blink. Otherwise Nib stands at rest; done adds a tick, failed goes grey
// with a cross. `delay` (seconds) staggers a row of them.
// `matte` darkens the mid-tones and dulls the plastic's highlights.
export const mascot = (mood: Mood, color: string, delay = 0, effort?: Effort, running = false, matte = false): string => {
  const set = NIB_FRAMES[faceOf(effort)]
  const moving = mood === 'busy' || running
  const base = mood === 'failed' ? '#9aa0a8' : color
  const id = `${matte ? 'm' : 't'}${base.slice(1)}`
  const img = (b64: string, cls = '') => `<image${cls ? ` class="${cls}"` : ''} href="data:image/png;base64,${b64}" width="64" height="64"/>`
  const frames = moving
    ? set.loop.map((b, i) => img(b, `f f${i}`)).join('')
    : img(set.rest)
  const css = moving
    ? `<style>.f{opacity:0;animation:fb ${(FRAME_S * 8).toFixed(2)}s steps(1,end) infinite}` +
      set.loop.map((_, i) => `.f${i}{animation-delay:${(delay - ((8 - i) % 8) * FRAME_S).toFixed(2)}s}`).join('') +
      '@keyframes fb{0%{opacity:1}12.5%,100%{opacity:0}}</style>'
    : ''
  const badge =
    mood === 'done' ? `<circle cx="54" cy="12" r="8" fill="#3fb68b" stroke="#fff" stroke-width="1.6"/><path d="M50.5 12.2l2.5 2.5 4.5-4.8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    : mood === 'failed' ? `<circle cx="54" cy="12" r="8" fill="#d9534f" stroke="#fff" stroke-width="1.6"/><path d="M51 9l6 6M57 9l-6 6" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`
    : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<defs><filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${tint(base)}"/>${matte ? MATTE : ''}</filter></defs>` +
    css + `<g filter="url(#${id})"${mood === 'asleep' ? ' opacity=".6"' : ''}>${frames}</g>` + badge + `</svg>`
  )
}

// A rounded bar: green, then amber past half, red past 85%; or one `color` throughout.
export const meterSvg = (share: number, width = 84, height = 6, color?: string): string => {
  const s = Math.max(0, Math.min(1, share))
  const fill = color ?? (s > 0.85 ? '#e5534b' : s >= 0.5 ? '#d9a441' : '#3fb68b')
  const r = height / 2
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" rx="${r}" fill="#8a8f98" fill-opacity=".25"/>` +
    (s > 0 ? `<rect width="${Math.max(height, s * width).toFixed(1)}" height="${height}" rx="${r}" fill="${fill}"/>` : '') +
    `</svg>`
  )
}

// "45s", "3m 05s", "1h 02m".
export const elapsed = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, '0')}s`
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

// The terminal has no SVG: a text Nib that hops on odd ticks.
export const textMascot = (mood: Mood, tick: number): string =>
  mood === 'busy' ? (tick % 2 ? '˙(•ᴗ•)˙' : ' (•ᴗ•) ') : mood === 'done' ? ' (^ᴗ^)✓' : mood === 'failed' ? ' (×_×) ' : mood === 'asleep' ? ' (-ᴗ-)z' : ' (•_•) '

// "opus 5.5 · high effort", "haiku 5.5", or "session model" when the agent names none.
export const modelLine = (model: string | undefined, effort: Effort): string => {
  const name = model ? model.replace(/^claude-/, '').replace(/-(\d+)-(\d+)$/, ' $1.$2') : 'session model'
  return effort === undefined || effort === '' ? name : `${name} · ${effort} effort`
}

// The budget meter with a bite taken out of its filled end: Nibble's signature.
export const biteMeterSvg = (share: number, width = 132): string => {
  const f = Math.max(6, Math.min(1, share) * width)
  const fill = share >= 1 ? '#d9534f' : share >= 0.85 ? '#e0a03a' : NIBBLE_COLOR
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 8">` +
    `<defs><mask id="bite"><rect width="${width}" height="8" fill="#fff"/><circle cx="${f}" cy="1" r="3" fill="#000"/><circle cx="${f - 4}" cy="0" r="2.4" fill="#000"/></mask></defs>` +
    `<rect y="2" width="${width}" height="4" rx="2" fill="#ffffff" fill-opacity=".08"/>` +
    `<rect width="${f}" height="8" rx="4" fill="${fill}" mask="url(#bite)"/></svg>`
  )
}
