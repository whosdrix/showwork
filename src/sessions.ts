import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { parseJsonl, stripSystemTags } from './sources/claude.js'

export interface SessionInfo {
  file: string
  id: string
  project: string
  cwd?: string
  firstPrompt: string
  modified: Date
  size: number
}

export function projectsDir(): string {
  const base = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude')
  return join(base, 'projects')
}

/** Every session file, newest first. Subagent transcripts are left out. */
export function listSessions(dir = projectsDir()): SessionInfo[] {
  if (!existsSync(dir)) return []
  const out: SessionInfo[] = []
  for (const project of readdirSync(dir, { withFileTypes: true })) {
    if (!project.isDirectory()) continue
    const folder = join(dir, project.name)
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.jsonl') || entry.name.startsWith('agent-'))
        continue
      const file = join(folder, entry.name)
      const stat = statSync(file)
      if (stat.size === 0) continue
      const head = peek(file)
      if (!head.firstPrompt) continue
      out.push({
        file,
        id: basename(entry.name, '.jsonl'),
        project: head.cwd ? basename(head.cwd) : project.name,
        cwd: head.cwd,
        firstPrompt: head.firstPrompt,
        modified: stat.mtime,
        size: stat.size,
      })
    }
  }
  return out.sort((a, b) => b.modified.getTime() - a.modified.getTime())
}

function peek(file: string): { cwd?: string; firstPrompt: string } {
  const fd = openSync(file, 'r')
  const buf = Buffer.alloc(256 * 1024)
  const n = readSync(fd, buf, 0, buf.length, 0)
  closeSync(fd)
  let cwd: string | undefined
  let firstPrompt = ''
  for (const line of parseJsonl(buf.subarray(0, n).toString('utf8'))) {
    if (!cwd && typeof line.cwd === 'string') cwd = line.cwd
    if (firstPrompt || line.type !== 'user' || line.isMeta || line.isSidechain) continue
    const content = line.message?.content
    const text =
      typeof content === 'string'
        ? content
        : Array.isArray(content)
          ? content.map((b) => (b.type === 'text' ? (b.text ?? '') : '')).join(' ')
          : ''
    const clean = stripSystemTags(text).replace(/\s+/g, ' ').trim()
    if (clean && !clean.startsWith('Caveat:') && !clean.includes('<command-name>'))
      firstPrompt = clean
    if (cwd && firstPrompt) break
  }
  return { cwd, firstPrompt }
}

/**
 * Accepts a path, a session id (or the start of one), or `last` for the
 * newest session started in the current folder.
 */
export function resolveSession(ref: string, cwd = process.cwd()): string | undefined {
  if (existsSync(ref) && statSync(ref).isFile()) return resolve(ref)
  const sessions = listSessions()
  if (ref === 'last') {
    return (sessions.find((s) => s.cwd === cwd) ?? sessions[0])?.file
  }
  const matches = sessions.filter((s) => s.id.startsWith(ref))
  return matches.length === 1 ? matches[0]?.file : undefined
}

export function ago(date: Date, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - date.getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h}h ago`
  return `${Math.round(h / 24)}d ago`
}
