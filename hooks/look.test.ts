import { test, expect } from 'claude-code/testing'

import { biteMeterSvg, colorOf, elapsed, faceOf, mascot, meterSvg, modelLine, moodOf, textMascot } from './look'

test('Nib plays its loop only while running, wears its effort face, and badges done and failed', () => {
  const busy = mascot('busy', '#3f86e8', 0.3, 'high')
  expect(busy.startsWith('<svg')).toBe(true)
  expect(busy.match(/<image/g)).toHaveLength(8) // the 8-frame loop
  expect(busy).toContain('animation:fb')
  expect(mascot('waiting', '#3f86e8').match(/<image/g)).toHaveLength(1) // at rest
  expect(mascot('waiting', '#d97757', 0, undefined, true).match(/<image/g)).toHaveLength(8) // the band's running Nib
  expect(mascot('done', '#3fbf6f')).toContain('#3fb68b') // the tick badge
  expect(mascot('failed', '#3f86e8')).toContain('#d9534f') // the cross
  expect(mascot('failed', '#3f86e8')).toContain('t9aa0a8') // tinted grey
  expect(faceOf('low')).toBe('low')
  expect(faceOf(undefined)).toBe('medium')
  expect(faceOf('max')).toBe('xhigh')
  expect(mascot('busy', '#3f86e8', 0, 'low')).not.toBe(mascot('busy', '#3f86e8', 0, 'xhigh'))
  expect(busy.length).toBeLessThan(131_072) // the Svg element's limit
})

test('status maps to mood, and model to its family colour', () => {
  expect(moodOf('running')).toBe('busy')
  expect(moodOf('completed')).toBe('done')
  expect(moodOf('killed')).toBe('failed')
  expect(moodOf('pending')).toBe('waiting')
  expect(colorOf('claude-haiku-5-5')).toBe('#2e9e5b')
  expect(colorOf('claude-sonnet-5-5')).toBe('#d4a31c')
  expect(colorOf('claude-opus-5-5')).toBe('#d97757')
  expect(colorOf('claude-fable-5-2')).toBe('#7446b8')
  expect(colorOf(undefined)).toBe('#d97757')
})

test('the meter turns amber at half and red past 85%, and never overflows', () => {
  expect(meterSvg(0.2)).toContain('#3fb68b')
  expect(meterSvg(0.5)).toContain('#d9a441')
  expect(meterSvg(0.9)).toContain('#e5534b')
  expect(meterSvg(3)).toContain('width="84.0"')
  expect(meterSvg(0)).not.toContain('#3fb68b')
  expect(meterSvg(0.9, 84, 6, '#3f86e8')).toContain('#3f86e8') // one colour throughout
})

test('elapsed time and the terminal Nib', () => {
  expect(elapsed(45_000)).toBe('45s')
  expect(elapsed(185_000)).toBe('3m 05s')
  expect(elapsed(3_720_000)).toBe('1h 02m')
  expect(textMascot('busy', 1)).not.toBe(textMascot('busy', 2)) // it hops
  expect(textMascot('done', 0)).toContain('✓')
})

test('model line', () => {
  expect(modelLine('claude-opus-5-5', 'high')).toBe('opus 5.5 · high effort')
  expect(modelLine('claude-haiku-5-5', undefined)).toBe('haiku 5.5')
  expect(modelLine(undefined, undefined)).toBe('session model')
})

test('the bite meter warns near the cap', () => {
  expect(biteMeterSvg(0.4)).toContain('#d97757')
  expect(biteMeterSvg(0.9)).toContain('#e0a03a')
  expect(biteMeterSvg(1.2)).toContain('#d9534f')
})
