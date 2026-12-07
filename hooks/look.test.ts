import { test, expect } from 'claude-code/testing'

import { colorOf, elapsed, mascot, meterSvg, moodOf, sparkSvg, textMascot } from './look'

test('each mood draws its own Nib, and only the moving moods animate', () => {
  const busy = mascot('busy', '#4a8fe7', 0.3)
  expect(busy.startsWith('<svg')).toBe(true)
  expect(busy).toContain('animation:hop')
  expect(busy).toContain('animation-delay:0.3s')
  expect(mascot('waiting', '#4a8fe7')).toContain('animation:blink')
  expect(mascot('done', '#4a8fe7')).not.toContain('animation:hop')
  expect(mascot('failed', '#4a8fe7')).toContain('#8a8f98') // grey body
  expect(mascot('asleep', '#d97757')).toContain('class="z"')
  expect(mascot('done', '#3fb68b')).toContain('y="10"') // the smile
  expect(busy.length).toBeLessThan(131_072) // the Svg element's limit
})

test('status maps to mood, and model to its family colour', () => {
  expect(moodOf('running')).toBe('busy')
  expect(moodOf('completed')).toBe('done')
  expect(moodOf('killed')).toBe('failed')
  expect(moodOf('pending')).toBe('waiting')
  expect(colorOf('claude-haiku-5-5')).toBe('#3fb68b')
  expect(colorOf('claude-opus-5-5')).toBe('#9b6dd6')
  expect(colorOf(undefined)).toBe('#d97757')
})

test('the meter turns amber at half and red past 85%, and never overflows', () => {
  expect(meterSvg(0.2)).toContain('#3fb68b')
  expect(meterSvg(0.5)).toContain('#d9a441')
  expect(meterSvg(0.9)).toContain('#e5534b')
  expect(meterSvg(3)).toContain('width="84.0"')
  expect(meterSvg(0)).not.toContain('#3fb68b')
})

test('sparkline, elapsed time and the terminal Nib', () => {
  expect(sparkSvg([0, 50, 100], '#fff')).toContain('points="0.0,13.0 28.0,7.0 56.0,1.0"')
  expect(sparkSvg([], '#fff')).toContain('<polyline')
  expect(elapsed(45_000)).toBe('45s')
  expect(elapsed(185_000)).toBe('3m 05s')
  expect(elapsed(3_720_000)).toBe('1h 02m')
  expect(textMascot('busy', 1)).not.toBe(textMascot('busy', 2)) // it hops
  expect(textMascot('done', 0)).toContain('✓')
})
