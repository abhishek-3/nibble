import { test, expect } from 'claude-code/testing'

import { settingsText } from './settings'

test('bigReadKb is written for the guards script, and a bad value falls back to 30', () => {
  expect(JSON.parse(settingsText({ bigReadKb: 50 }))).toEqual({ bigReadKb: 50 })
  expect(JSON.parse(settingsText({ bigReadKb: 'lots' }))).toEqual({ bigReadKb: 30 })
  expect(JSON.parse(settingsText({}))).toEqual({ bigReadKb: 30 })
})
