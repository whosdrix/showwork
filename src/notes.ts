import { readFileSync } from 'node:fs'

/**
 * Notes live in a Markdown file next to the session. Each note starts with a
 * heading naming the step it belongs to:
 *
 *   ## s14
 *   This is where it noticed the test itself was wrong.
 */
export function parseNotes(text: string): Map<string, string> {
  const notes = new Map<string, string>()
  let current: string | undefined
  let buf: string[] = []
  const flush = () => {
    if (current) {
      const body = buf.join('\n').trim()
      if (body) notes.set(current, notes.has(current) ? `${notes.get(current)}\n\n${body}` : body)
    }
    buf = []
  }
  for (const line of text.split('\n')) {
    const m = line.match(/^#{1,6}\s+@?(s\d+(?:\.\d+)*)\b/)
    if (m) {
      flush()
      current = m[1]
    } else if (current) {
      buf.push(line)
    }
  }
  flush()
  return notes
}

export function readNotes(file: string): Map<string, string> {
  return parseNotes(readFileSync(file, 'utf8'))
}
