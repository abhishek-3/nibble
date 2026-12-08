// Tests only: switch Nibble on, as /nibble:go does in a real session (see gate.ts).
import type { TestBody } from 'claude-code/testing'

export const switchedOn = (on: Parameters<TestBody>[1]) =>
  on('env.get', (_, e) => ({ value: (e as { name: string }).name === 'NIBBLE_TEST_ON' ? '1' : undefined }) as never)
