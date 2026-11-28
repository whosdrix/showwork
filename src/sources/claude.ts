import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { RawSession, RawStep, RawTool, Usage } from '../raw.js'

interface Line {
  type?: string
  uuid?: string
  timestamp?: string
  isSidechain?: boolean
  isMeta?: boolean
  isCompactSummary?: boolean
  cwd?: string
  gitBranch?: string
  version?: string
  sessionId?: string
  summary?: string
  message?: {
    id?: string
    role?: string
    model?: string
    content?: string | Block[]
    usage?: Record<string, number>
  }
  toolUseResult?: unknown
}

interface Block {
  type: string
  text?: string
  thinking?: string
  id?: string
  name?: string
  input?: Record<string, unknown>
  tool_use_id?: string
  content?: string | Block[]
  is_error?: boolean
}

const SYSTEM_TAGS = [
  'system-reminder',
  'local-command-caveat',
  'local-command-stdout',
  'local-command-stderr',
  'command-message',
  'command-args',
  'bash-stdout',
  'bash-stderr',
]

export function parseJsonl(text: string): Line[] {
  const lines: Line[] = []
  for (const raw of text.split('\n')) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    try {
      lines.push(JSON.parse(trimmed) as Line)
    } catch {
      // A session that is still being written can end in a half line.
    }
  }
  return lines
}

export function readClaudeSession(file: string): RawSession {
  const lines = parseJsonl(readFileSync(file, 'utf8'))
  const subagentDir = join(dirname(file), basename(file, '.jsonl'), 'subagents')
  const session = fromLines(lines, (agentId) => {
    const path = join(subagentDir, `agent-${agentId}.jsonl`)
    return existsSync(path) ? parseJsonl(readFileSync(path, 'utf8')) : null
  })
  if (!session.id) session.id = basename(file, '.jsonl')
  return session
}

type LoadAgent = (agentId: string) => Line[] | null

export function fromLines(lines: Line[], loadAgent: LoadAgent = () => null): RawSession {
  const session: RawSession = {
    id: '',
    title: '',
    models: [],
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    steps: [],
  }
  const models = new Set<string>()
  const seenMessages = new Set<string>()
  let summaryTitle = ''

  for (const line of lines) {
    if (line.type === 'summary' && line.summary) summaryTitle = line.summary
    if (line.isSidechain) continue
    if (line.timestamp) {
      session.startedAt ??= line.timestamp
      session.endedAt = line.timestamp
    }
    if (line.cwd && !session.cwd) session.cwd = line.cwd
    if (line.gitBranch && line.gitBranch !== 'HEAD' && !session.gitBranch) {
      session.gitBranch = line.gitBranch
    }
    if (line.version && !session.cliVersion) session.cliVersion = line.version
    if (line.sessionId && !session.id) session.id = line.sessionId

    const msg = line.message
    if (line.type === 'assistant' && msg) {
      if (msg.model && msg.model !== '<synthetic>') models.add(msg.model)
      if (msg.id && msg.usage && !seenMessages.has(msg.id)) {
        seenMessages.add(msg.id)
        addUsage(session.usage, msg.usage)
      }
    }
  }

  session.steps = buildSteps(lines, loadAgent, session.startedAt, 0)
  session.models = [...models]
  const firstPrompt = session.steps.find((s) => s.kind === 'prompt')
  session.title =
    summaryTitle || (firstPrompt?.kind === 'prompt' ? titleFrom(firstPrompt.text) : '')
  if (!session.title) session.title = 'Claude Code session'
  return session
}

function buildSteps(
  lines: Line[],
  loadAgent: LoadAgent,
  origin: string | undefined,
  depth: number,
): RawStep[] {
  const steps: RawStep[] = []
  const tools = new Map<string, RawTool>()
  const start = origin ? Date.parse(origin) : Number.NaN
  const at = (ts?: string) => {
    const t = ts ? Date.parse(ts) : Number.NaN
    return Number.isFinite(t) && Number.isFinite(start) ? Math.max(0, t - start) : 0
  }
  let last = 0

  for (const line of lines) {
    if (depth === 0 && line.isSidechain) continue
    const msg = line.message
    if (!msg || (line.type !== 'user' && line.type !== 'assistant')) continue
    const t = line.timestamp ? at(line.timestamp) : last
    last = t

    if (line.type === 'assistant') {
      const blocks =
        typeof msg.content === 'string' ? [{ type: 'text', text: msg.content }] : msg.content
      for (const block of blocks ?? []) {
        if (block.type === 'text' && block.text?.trim()) {
          const text = block.text.trim()
          if (text === 'No response requested.') continue
          steps.push({ kind: 'text', t, text })
        } else if (block.type === 'thinking' && block.thinking?.trim()) {
          steps.push({ kind: 'thinking', t, text: block.thinking.trim() })
        } else if (block.type === 'tool_use' && block.id && block.name) {
          const tool: RawTool = {
            kind: 'tool',
            t,
            id: block.id,
            name: block.name,
            input: block.input ?? {},
            output: '',
            isError: false,
          }
          tools.set(block.id, tool)
          steps.push(tool)
        }
      }
      continue
    }

    // user lines: real prompts, tool results, or harness noise
    if (line.isMeta) continue
    if (line.isCompactSummary) {
      steps.push({ kind: 'event', t, event: 'compacted', label: 'Context compacted' })
      continue
    }
    if (typeof msg.content === 'string') {
      pushPrompt(steps, msg.content, t)
      continue
    }
    for (const block of msg.content ?? []) {
      if (block.type === 'tool_result' && block.tool_use_id) {
        const tool = tools.get(block.tool_use_id)
        if (!tool) continue
        tool.output = resultText(block.content)
        tool.isError = block.is_error === true
        tool.result = line.toolUseResult
        tool.durationMs = Math.max(0, t - tool.t)
        const agentId = agentIdOf(line.toolUseResult)
        if (agentId && depth < 3) {
          const agentLines = loadAgent(agentId)
          if (agentLines) tool.children = buildSteps(agentLines, loadAgent, origin, depth + 1)
        }
      } else if (block.type === 'text' && block.text) {
        pushPrompt(steps, block.text, t)
      }
    }
  }
  return steps
}

function pushPrompt(steps: RawStep[], text: string, t: number) {
  if (/^\[Request interrupted by user/.test(text.trim())) {
    steps.push({ kind: 'event', t, event: 'interrupted', label: 'Interrupted by the user' })
    return
  }
  const command = text.match(/<command-name>([^<]+)<\/command-name>/)
  if (command?.[1]) {
    const args = text.match(/<command-args>([^<]*)<\/command-args>/)?.[1]?.trim()
    const name = command[1].trim()
    steps.push({ kind: 'event', t, event: 'command', label: args ? `${name} ${args}` : name })
    return
  }
  const clean = stripSystemTags(text).trim()
  if (!clean || clean.startsWith('Caveat: The messages below were generated')) return
  steps.push({ kind: 'prompt', t, text: clean })
}

export function stripSystemTags(text: string): string {
  let out = text
  for (const tag of SYSTEM_TAGS) {
    out = out.replace(new RegExp(`<${tag}>[\\s\\S]*?</${tag}>`, 'g'), '')
  }
  return out
}

function resultText(content: Block['content']): string {
  if (typeof content === 'string') return stripSystemTags(content)
  if (!Array.isArray(content)) return ''
  return stripSystemTags(
    content
      .map((b) => (b.type === 'text' ? (b.text ?? '') : b.type === 'image' ? '[image]' : ''))
      .join('\n'),
  )
}

function agentIdOf(result: unknown): string | undefined {
  if (result && typeof result === 'object' && 'agentId' in result) {
    const id = (result as { agentId: unknown }).agentId
    if (typeof id === 'string' && /^[\w-]+$/.test(id)) return id
  }
  return undefined
}

function addUsage(total: Usage, usage: Record<string, number>) {
  total.input += usage.input_tokens ?? 0
  total.output += usage.output_tokens ?? 0
  total.cacheRead += usage.cache_read_input_tokens ?? 0
  total.cacheWrite += usage.cache_creation_input_tokens ?? 0
}

function titleFrom(prompt: string): string {
  const firstLine = prompt.split('\n').find((l) => l.trim()) ?? ''
  const sentence = firstLine.split(/(?<=[.?!])\s/)[0] ?? firstLine
  return sentence.length > 80 ? `${sentence.slice(0, 77).trimEnd()}…` : sentence
}
