import { expect, it } from 'vitest'
import { parseNotes } from '../src/notes.js'

it('reads notes by step id and ignores text before the first one', () => {
  const notes = parseNotes(
    '# My session\nintro\n\n## s3\nFirst.\n\n### @s4.1 the subagent\nSecond\nline.\n## s3\nMore.',
  )
  expect(notes.get('s3')).toBe('First.\n\nMore.')
  expect(notes.get('s4.1')).toBe('Second\nline.')
  expect(notes.size).toBe(2)
})
