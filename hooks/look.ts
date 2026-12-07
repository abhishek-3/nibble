// Nibble's drawings: the worker mascot ("Nib"), the budget meter and a token sparkline, as SVG strings.
// Pure, so they can be tested alone. The art is drawn here from scratch on a 16x16 pixel grid.
import { familyOf } from './price'

export type Mood = 'busy' | 'waiting' | 'done' | 'failed' | 'asleep'

// One colour per model family, so a glance tells which model each worker runs on.
export const FAMILY_COLOR: Record<string, string> = {
  haiku: '#3fb68b',
  sonnet: '#4a8fe7',
  opus: '#9b6dd6',
  fable: '#d9a441',
}
export const NIBBLE_COLOR = '#d97757'

export const colorOf = (model: string | undefined): string => FAMILY_COLOR[familyOf(model ?? '') ?? ''] ?? NIBBLE_COLOR

// How an agent's status reads as a mood.
export const moodOf = (status: string): Mood =>
  status === 'running' ? 'busy' : status === 'completed' ? 'done' : status === 'failed' || status === 'killed' ? 'failed' : 'waiting'

const px = (x: number, y: number, w: number, h: number, fill: string, cls = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${cls ? ` class="${cls}"` : ''}/>`

// Eyes per mood: open dots, happy arches, crosses, or closed lines.
const eyes = (mood: Mood, ink: string): string => {
  if (mood === 'failed') return [4, 6, 9, 11].map((x, i) => px(x, i % 2 ? 7 : 5, 1, 1, ink) + px(x, i % 2 ? 5 : 7, 1, 1, ink)).join('') + px(5, 6, 1, 1, ink) + px(10, 6, 1, 1, ink)
  if (mood === 'asleep') return px(4, 6, 3, 1, ink) + px(9, 6, 3, 1, ink)
  return px(5, 5, 1, 2, ink, 'eye') + px(10, 5, 1, 2, ink, 'eye')
}

// Nib: a round little block with feet. Busy hops and works its feet; waiting bobs and blinks;
// done smiles with a tick; failed goes grey with crossed eyes; asleep breathes with a "z".
// `delay` (seconds) staggers a row of them so they do not hop in step.
export const mascot = (mood: Mood, color: string, delay = 0): string => {
  const body = mood === 'failed' ? '#8a8f98' : color
  const ink = '#1d1f24'
  const anim = {
    busy: '.b{animation:hop .6s ease-in-out infinite}.l{animation:step .3s steps(1) infinite}.r{animation:step .3s steps(1) infinite reverse}.s{animation:spark .6s ease-out infinite}',
    waiting: '.b{animation:bob 1.8s ease-in-out infinite}.eye{animation:blink 3.2s steps(1) infinite}',
    asleep: '.b{animation:breathe 3s ease-in-out infinite}.z{animation:zz 3s ease-in-out infinite}',
    done: '',
    failed: '',
  }[mood]
  const keys =
    '@keyframes hop{0%,100%{transform:translateY(0)}45%{transform:translateY(-3px)}}' +
    '@keyframes step{0%{transform:translateY(0)}50%{transform:translateY(-1px)}}' +
    '@keyframes spark{0%{opacity:1;transform:translate(0,0)}100%{opacity:0;transform:translate(2px,-3px)}}' +
    '@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-1px)}}' +
    '@keyframes blink{0%,92%{opacity:1}93%,100%{opacity:0}}' +
    '@keyframes breathe{0%,100%{transform:scaleY(1)}50%{transform:scaleY(.94)}}' +
    '@keyframes zz{0%{opacity:0;transform:translate(0,0)}40%{opacity:1}100%{opacity:0;transform:translate(1px,-3px)}}'
  const extra =
    mood === 'busy' ? px(13, 3, 1, 1, '#ffd56b', 's') + px(14, 2, 1, 1, '#ffd56b', 's')
    : mood === 'done' ? px(12, 2, 1, 1, '#3fb68b') + px(13, 3, 1, 1, '#3fb68b') + px(14, 2, 1, 1, '#3fb68b') + px(15, 1, 1, 1, '#3fb68b')
    : mood === 'asleep' ? `<g class="z">${px(11, 0, 4, 1, '#8a8f98') + px(13, 1, 1, 1, '#8a8f98') + px(12, 2, 1, 1, '#8a8f98') + px(11, 3, 4, 1, '#8a8f98')}</g>`
    : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">` +
    `<style>.b,.l,.r,.s,.z{transform-box:fill-box;transform-origin:center bottom;animation-delay:${delay}s!important}${anim}${keys}</style>` +
    `<g class="b">` +
    px(3, 3, 10, 1, body) + px(2, 4, 12, 7, body) + px(3, 11, 10, 1, body) + // body, corners clipped
    px(3, 4, 2, 1, '#ffffff', '') + // a highlight
    eyes(mood, ink) +
    (mood === 'done' ? px(6, 9, 1, 1, ink) + px(7, 10, 2, 1, ink) + px(9, 9, 1, 1, ink) : px(7, 9, 2, 1, ink)) + // a smile when done
    `</g>` +
    `<g class="l">${px(4, 12, 2, 2, body)}</g><g class="r">${px(10, 12, 2, 2, body)}</g>` +
    extra +
    `</svg>`
  )
}

// A rounded bar for the share of the budget spent: green, then amber past half, red past 85%.
export const meterSvg = (share: number, width = 84, height = 6): string => {
  const s = Math.max(0, Math.min(1, share))
  const fill = s > 0.85 ? '#e5534b' : s >= 0.5 ? '#d9a441' : '#3fb68b'
  const r = height / 2
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" rx="${r}" fill="#8a8f98" fill-opacity=".25"/>` +
    (s > 0 ? `<rect width="${Math.max(height, s * width).toFixed(1)}" height="${height}" rx="${r}" fill="${fill}"/>` : '') +
    `</svg>`
  )
}

// A tiny line of an agent's token readings; flat and empty with fewer than two.
export const sparkSvg = (samples: readonly number[], color: string, width = 56, height = 14): string => {
  const pts = samples.length >= 2 ? samples : [0, 0]
  const max = Math.max(1, ...pts)
  const step = width / (pts.length - 1)
  const line = pts.map((v, i) => `${(i * step).toFixed(1)},${(height - 1 - (v / max) * (height - 2)).toFixed(1)}`).join(' ')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"><polyline points="${line}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`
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
