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

// Mixes a #rrggbb colour toward white (t > 0) or black (t < 0).
export const shade = (hex: string, t: number): string => {
  const n = parseInt(hex.slice(1), 16)
  const ch = (v: number) => Math.round(t >= 0 ? v + (255 - v) * t : v * (1 + t))
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(ch)
  return `#${((1 << 24) | (r! << 16) | (g! << 8) | b!).toString(16).slice(1)}`
}

// Faces per mood, on the 64x64 plush.
const face = (mood: Mood, ink: string, chew: boolean): string => {
  const eye = (x: number) =>
    `<g class="eye"><ellipse cx="${x}" cy="30" rx="3.4" ry="4.2" fill="${ink}"/><circle cx="${x + 1.2}" cy="28.4" r="1.3" fill="#fff"/><circle cx="${x - 1}" cy="31.6" r=".6" fill="#fff" opacity=".8"/></g>`
  const arc = (x: number, up: boolean) => `<path d="M${x - 3.5} ${up ? 31 : 30} Q${x} ${up ? 26.5 : 33.5} ${x + 3.5} ${up ? 31 : 30}" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`
  const cross = (x: number) => `<path d="M${x - 3} 27 l6 6 M${x + 3} 27 l-6 6" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`
  if (mood === 'done') return arc(25, true) + arc(39, true) + `<path d="M27.5 37 Q32 42 36.5 37" fill="${shade('#ff8fa3', -0.35)}" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round"/>`
  if (mood === 'failed') return cross(25) + cross(39) + `<path d="M28 39 q2 -2 4 0 t4 0" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/>`
  if (mood === 'asleep') return arc(25, false) + arc(39, false) + `<ellipse cx="32" cy="38.5" rx="1.6" ry="1.2" fill="${ink}"/>`
  const mouth = chew ? `<ellipse class="m" cx="32" cy="38" rx="3" ry="2.2" fill="${ink}"/>` : `<path d="M29 37 Q32 40.5 35 37" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round"/>`
  return eye(25) + eye(39) + mouth
}

export type Effort = string | number | undefined

// High effort ties on a headband; max adds a little star to it.
const band = (effort: Effort): string => {
  const e = String(effort ?? '')
  if (!['high', 'xhigh', 'max'].includes(e)) return ''
  const w = e === 'high' ? 2.4 : 3.4
  const star = e === 'max' ? `<path d="M46 15.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.2-2.4 1.2.5-2.6-1.9-1.8 2.6-.4z" fill="#ffd56b" stroke="#c99a2e" stroke-width=".5"/>` : ''
  return `<path d="M13.5 23 Q32 15 50.5 23" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="${w}" stroke-linecap="round"/><path d="M50 22.5 l5 -2 M50.5 23.5 l5 1.5" stroke="#fff" stroke-opacity=".9" stroke-width="1.6" stroke-linecap="round"/>${star}`
}

// Nib, a soft plush: round body with ears, a stitched belly, glossy eyes and blush.
// Busy hops with a squash and waves; waiting sways and blinks; done beams with a tick;
// failed goes grey with a plaster; asleep breathes under drifting z's.
// `delay` (seconds) staggers a row of them; `effort` shows as a headband when high.
// `chew` swaps the smile for a munching mouth: the band sets it while spend is rising.
export const mascot = (mood: Mood, color: string, delay = 0, effort?: Effort, chew = false): string => {
  const base = mood === 'failed' ? '#9aa0a8' : color
  const ink = '#2a2433'
  const edge = shade(base, -0.28)
  const gid = `nib${base.slice(1)}` // one id per colour: several Nibs may share a page
  const anim = {
    busy: '.b{animation:hop .7s cubic-bezier(.3,0,.4,1) infinite}.sh{animation:shadow .7s cubic-bezier(.3,0,.4,1) infinite}.al{animation:wave .35s ease-in-out infinite alternate}.ar{animation:wave .35s ease-in-out infinite alternate-reverse}.sp{animation:twinkle .7s ease-out infinite}',
    waiting: '.b{animation:sway 2.4s ease-in-out infinite}.eye{animation:blink 3.6s infinite}',
    asleep: '.b{animation:breathe 3.2s ease-in-out infinite}.z1{animation:drift 3.2s ease-in-out infinite}.z2{animation:drift 3.2s ease-in-out 1.6s infinite}',
    done: '.b{animation:beam 2.6s ease-in-out infinite}',
    failed: '',
  }[mood]
  const keys =
    '@keyframes hop{0%,100%{transform:translateY(0) scale(1.06,.94)}15%{transform:translateY(0) scale(1,1)}50%{transform:translateY(-7px) scale(.97,1.04)}85%{transform:translateY(0) scale(1,1)}}' +
    '@keyframes shadow{0%,100%{transform:scaleX(1);opacity:.22}50%{transform:scaleX(.7);opacity:.12}}' +
    '@keyframes wave{from{transform:rotate(-18deg)}to{transform:rotate(14deg)}}' +
    '@keyframes twinkle{0%{opacity:0;transform:scale(.4)}40%{opacity:1;transform:scale(1)}100%{opacity:0;transform:scale(.6) translate(2px,-3px)}}' +
    '@keyframes sway{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg)}}' +
    '@keyframes blink{0%,94%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}' +
    '@keyframes breathe{0%,100%{transform:scale(1,1)}50%{transform:scale(1.03,.96)}}' +
    '@keyframes drift{0%{opacity:0;transform:translate(0,0)}30%{opacity:.9}100%{opacity:0;transform:translate(4px,-10px)}}' +
    '@keyframes chew{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}' +
    '@keyframes beam{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}'
  const extra =
    mood === 'busy' ? `<g class="sp"><path d="M53 8l1.3 3.2 3.2 1.3-3.2 1.3L53 17l-1.3-3.2-3.2-1.3 3.2-1.3z" fill="#ffd56b"/></g>`
    : mood === 'done' ? `<circle cx="51" cy="13" r="6.5" fill="#3fb68b" stroke="#fff" stroke-width="1.5"/><path d="M48 13.2l2.2 2.2 4-4.2" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`
    : mood === 'asleep' ? `<g class="z1"><path d="M47 16h5l-5 5h5" fill="none" stroke="#9aa0a8" stroke-width="1.6" stroke-linejoin="round"/></g><g class="z2"><path d="M53 9h3.5l-3.5 3.5h3.5" fill="none" stroke="#9aa0a8" stroke-width="1.3" stroke-linejoin="round"/></g>`
    : mood === 'failed' ? `<g transform="rotate(-28 44 18)"><rect x="37" y="15" width="14" height="5.5" rx="2.4" fill="#f3d9b1" stroke="#d4b48a" stroke-width=".8"/><circle cx="42" cy="17.8" r=".6" fill="#d4b48a"/><circle cx="46" cy="17.8" r=".6" fill="#d4b48a"/></g>`
    : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<defs><radialGradient id="${gid}" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="${shade(base, 0.5)}"/><stop offset=".55" stop-color="${base}"/><stop offset="1" stop-color="${shade(base, -0.22)}"/></radialGradient></defs>` +
    `<style>.b,.sh,.al,.ar,.sp,.z1,.z2,.eye{transform-box:fill-box;transform-origin:center bottom;animation-delay:${delay}s}.al{transform-origin:right center}.ar{transform-origin:left center}.eye,.m{transform-origin:center}.m{transform-box:fill-box;animation:chew .5s ease-in-out infinite}${anim}${keys}</style>` +
    `<ellipse class="sh" cx="32" cy="59" rx="17" ry="3.2" fill="#000" opacity=".2"/>` +
    `<g class="b">` +
    `<circle cx="20" cy="15.5" r="6.5" fill="url(#${gid})" stroke="${edge}" stroke-width="1.4"/><circle cx="44" cy="15.5" r="6.5" fill="url(#${gid})" stroke="${edge}" stroke-width="1.4"/>` +
    `<circle cx="20" cy="15.5" r="3" fill="#ff8fa3" opacity=".45"/><circle cx="44" cy="15.5" r="3" fill="#ff8fa3" opacity=".45"/>` +
    `<g class="al"><ellipse cx="11" cy="38" rx="4.5" ry="6.5" fill="url(#${gid})" stroke="${edge}" stroke-width="1.4"/></g>` +
    `<g class="ar"><ellipse cx="53" cy="38" rx="4.5" ry="6.5" fill="url(#${gid})" stroke="${edge}" stroke-width="1.4"/></g>` +
    `<path d="M32 12C47.5 12 54 23.5 54 36.5 54 49 45 56.5 32 56.5S10 49 10 36.5C10 23.5 16.5 12 32 12Z" fill="url(#${gid})" stroke="${edge}" stroke-width="1.6"/>` +
    `<ellipse cx="32" cy="45" rx="12" ry="8.5" fill="#fff" opacity=".22"/>` +
    `<ellipse cx="32" cy="45" rx="12" ry="8.5" fill="none" stroke="${edge}" stroke-width=".9" stroke-dasharray="1.6 1.8" opacity=".55"/>` +
    `<ellipse cx="22.5" cy="20.5" rx="5" ry="3" fill="#fff" opacity=".35" transform="rotate(-25 22.5 20.5)"/>` +
    `<ellipse cx="18.5" cy="37" rx="3.8" ry="2.2" fill="#ff8fa3" opacity=".55"/><ellipse cx="45.5" cy="37" rx="3.8" ry="2.2" fill="#ff8fa3" opacity=".55"/>` +
    face(mood, ink, chew) +
    band(effort) +
    `<ellipse cx="24" cy="57" rx="6.5" ry="3.6" fill="url(#${gid})" stroke="${edge}" stroke-width="1.3"/><ellipse cx="40" cy="57" rx="6.5" ry="3.6" fill="url(#${gid})" stroke="${edge}" stroke-width="1.3"/>` +
    `</g>` +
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
