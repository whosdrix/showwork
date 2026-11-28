import { structuredPatch } from 'diff'
import type { RawSession, RawStep, RawTool } from './raw.js'
import type { EventStep, Todo, ToolIcon } from './types.js'

/**
 * What each step shows, still as plain text. Redaction runs over these
 * views, and only then are they highlighted and turned into HTML.
 */
export type View = PromptView | TextView | EventView | ToolView

export interface PromptView {
  kind: 'prompt' | 'text' | 'thinking'
  id: string
  t: number
  text: string
}
type TextView = PromptView

export interface EventView {
  kind: 'event'
  id: string
  t: number
  event: EventStep['event']
  label: string
}

export interface CodeView {
  text: string
  lang: string
  hiddenLines?: number
}

export interface DiffView {
  path: string
  status: 'added' | 'modified'
  lang: string
  hunks: {
    header: string
    lines: { type: 'add' | 'del' | 'ctx'; oldNo?: number; newNo?: number; text: string }[]
  }[]
}

export interface ToolView {
  kind: 'tool'
  id: string
  t: number
  name: string
  icon: ToolIcon
  title: string
  meta?: string
  isError: boolean
  durationMs?: number
  input?: CodeView
  output?: CodeView
  diff?: DiffView
  todos?: Todo[]
  children?: View[]
}

export interface PresentOptions {
  thinking: boolean
  /** Lines of tool output shown before "show all". */
  outputLines: number
  /** Lines of tool output kept at all. Anything beyond is dropped from the page. */
  maxOutputLines: number
}

export const DEFAULT_PRESENT: PresentOptions = {
  thinking: false,
  outputLines: 14,
  maxOutputLines: 400,
}

export function present(session: RawSession, opts: PresentOptions = DEFAULT_PRESENT): View[] {
  const ctx = { cwd: session.cwd, opts }
  return presentSteps(session.steps, ctx, '')
}

interface Ctx {
  cwd?: string
  opts: PresentOptions
}

function presentSteps(steps: RawStep[], ctx: Ctx, prefix: string): View[] {
  const views: View[] = []
  let n = 0
  for (const step of steps) {
    if (step.kind === 'thinking' && !ctx.opts.thinking) continue
    const id = prefix ? `${prefix}.${++n}` : `s${++n}`
    if (step.kind === 'tool') views.push(presentTool(step, ctx, id))
    else if (step.kind === 'event') views.push({ ...step, id })
    else views.push({ kind: step.kind, id, t: step.t, text: step.text })
  }
  return views
}

function rel(path: unknown, cwd?: string): string {
  if (typeof path !== 'string') return ''
  if (cwd && path.startsWith(`${cwd}/`)) return path.slice(cwd.length + 1)
  return path
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function presentTool(tool: RawTool, ctx: Ctx, id: string): ToolView {
  const { input, name } = tool
  const base: ToolView = {
    kind: 'tool',
    id,
    t: tool.t,
    name,
    icon: 'tool',
    title: name,
    isError: tool.isError,
    durationMs: tool.durationMs,
  }
  const result = (tool.result && typeof tool.result === 'object' ? tool.result : {}) as Record<
    string,
    unknown
  >
  const output = (text: string, lang = 'text') => clip(text, lang, ctx.opts)

  switch (name) {
    case 'Bash':
    case 'BashOutput':
    case 'PowerShell': {
      const command = str(input.command)
      const text =
        typeof result.stdout === 'string'
          ? [result.stdout, result.stderr].filter((s) => typeof s === 'string' && s).join('\n')
          : tool.output
      const exit = tool.isError ? tool.output.match(/^Exit code (\d+)/)?.[1] : undefined
      return {
        ...base,
        icon: 'terminal',
        title: str(input.description) || firstLine(command),
        meta: exit ? `exit ${exit}` : undefined,
        input: { text: command, lang: name === 'PowerShell' ? 'powershell' : 'bash' },
        output: output(stripAnsi(tool.isError ? tool.output : text)),
      }
    }
    case 'Read': {
      const file = result.file as { numLines?: number; content?: string } | undefined
      const path = rel(input.file_path, ctx.cwd)
      const lines = file?.numLines
      return {
        ...base,
        icon: 'read',
        title: path,
        meta: lines ? `${lines} lines` : undefined,
        output: tool.isError
          ? output(tool.output)
          : file?.content
            ? output(file.content, langOf(path))
            : undefined,
      }
    }
    case 'Edit':
    case 'MultiEdit':
    case 'Write':
    case 'NotebookEdit': {
      const path = rel(input.file_path ?? input.notebook_path ?? result.filePath, ctx.cwd)
      const diff = tool.isError ? undefined : diffFor(tool, path)
      const added = diff ? count(diff, 'add') : 0
      const removed = diff ? count(diff, 'del') : 0
      return {
        ...base,
        icon: name === 'Write' ? 'write' : 'edit',
        title: path,
        meta: diff ? `+${added} −${removed}` : undefined,
        diff,
        output: tool.isError ? output(tool.output) : undefined,
      }
    }
    case 'Grep':
    case 'Glob':
    case 'LS': {
      const pattern = str(input.pattern) || str(input.path)
      const where = rel(input.path, ctx.cwd)
      const text = tool.output
      const hits = text.trim() ? text.trim().split('\n').length : 0
      return {
        ...base,
        icon: 'search',
        title:
          name === 'Grep'
            ? `Search for ${pattern}${where ? ` in ${where}` : ''}`
            : `Find ${pattern}`,
        meta: hits ? `${hits} ${hits === 1 ? 'result' : 'results'}` : 'no results',
        output: output(relLines(text, ctx.cwd)),
      }
    }
    case 'WebSearch':
    case 'WebFetch': {
      const what = str(input.query) || str(input.url)
      return {
        ...base,
        icon: 'web',
        title: name === 'WebSearch' ? `Search the web: ${what}` : `Fetch ${what}`,
        output: output(tool.output),
      }
    }
    case 'TodoWrite': {
      const todos = Array.isArray(input.todos) ? (input.todos as Record<string, unknown>[]) : []
      const done = todos.filter((t) => t.status === 'completed').length
      return {
        ...base,
        icon: 'todo',
        title: 'Update the plan',
        meta: `${done}/${todos.length} done`,
        todos: todos.map((t) => ({
          text: str(t.content),
          status: t.status === 'completed' || t.status === 'in_progress' ? t.status : 'pending',
        })),
      }
    }
    case 'Task':
    case 'Agent': {
      return {
        ...base,
        icon: 'agent',
        title: str(input.description) || 'Subagent',
        meta: str(input.subagent_type) || undefined,
        input:
          input.prompt && !tool.children
            ? { text: str(input.prompt), lang: 'markdown' }
            : undefined,
        output: tool.children ? undefined : output(tool.output, 'markdown'),
        children: tool.children ? presentSteps(tool.children, ctx, id) : undefined,
      }
    }
    default: {
      const mcp = name.match(/^mcp__(.+?)__(.+)$/)
      const json = Object.keys(input).length ? JSON.stringify(input, null, 2) : ''
      return {
        ...base,
        title: mcp ? `${mcp[2]?.replace(/_/g, ' ')} (${mcp[1]})` : name,
        input: json ? { text: json, lang: 'json' } : undefined,
        output: output(tool.output),
      }
    }
  }
}

type Patch = { oldStart: number; newStart: number; lines: string[] }

function diffFor(tool: RawTool, path: string): DiffView | undefined {
  const result = (tool.result ?? {}) as Record<string, unknown>
  const lang = langOf(path)
  let patches = Array.isArray(result.structuredPatch) ? (result.structuredPatch as Patch[]) : []
  let status: DiffView['status'] = 'modified'

  if (tool.name === 'Write' && (result.type === 'create' || !patches.length)) {
    const content = str(tool.input.content) || str(result.content)
    if (result.type === 'create' || result.originalFile == null) {
      status = 'added'
      const lines = content.replace(/\n$/, '').split('\n')
      patches = [{ oldStart: 0, newStart: 1, lines: lines.map((l) => `+${l}`) }]
    }
  }
  if (!patches.length) {
    // Older sessions only have the tool input.
    const pairs: [string, string][] =
      tool.name === 'MultiEdit' && Array.isArray(tool.input.edits)
        ? (tool.input.edits as Record<string, unknown>[]).map((e) => [
            str(e.old_string),
            str(e.new_string),
          ])
        : [[str(tool.input.old_string), str(tool.input.new_string)]]
    for (const [a, b] of pairs) {
      if (!a && !b) continue
      const p = structuredPatch(path, path, `${a}\n`, `${b}\n`, '', '', { context: 3 })
      patches.push(
        ...p.hunks.map((h) => ({ oldStart: h.oldStart, newStart: h.newStart, lines: h.lines })),
      )
    }
  }
  if (!patches.length) return undefined

  return {
    path,
    status,
    lang,
    hunks: patches.map((p) => {
      let oldNo = p.oldStart
      let newNo = p.newStart
      const lines = p.lines
        .filter((l) => !l.startsWith('\\'))
        .map((l) => {
          const mark = l[0]
          const text = l.slice(1)
          if (mark === '+') return { type: 'add' as const, newNo: newNo++, text }
          if (mark === '-') return { type: 'del' as const, oldNo: oldNo++, text }
          return { type: 'ctx' as const, oldNo: oldNo++, newNo: newNo++, text }
        })
      const oldCount = lines.filter((l) => l.type !== 'add').length
      const newCount = lines.filter((l) => l.type !== 'del').length
      return { header: `@@ -${p.oldStart},${oldCount} +${p.newStart},${newCount} @@`, lines }
    }),
  }
}

function count(diff: DiffView, type: 'add' | 'del'): number {
  let n = 0
  for (const h of diff.hunks) for (const l of h.lines) if (l.type === type) n++
  return n
}

function clip(text: string, lang: string, opts: PresentOptions): CodeView | undefined {
  const trimmed = text.replace(/\s+$/, '')
  if (!trimmed) return undefined
  const lines = trimmed.split('\n')
  if (lines.length <= opts.maxOutputLines) {
    return { text: trimmed, lang, hiddenLines: Math.max(0, lines.length - opts.outputLines) }
  }
  const kept = lines.slice(0, opts.maxOutputLines)
  kept.push(`… ${lines.length - opts.maxOutputLines} more lines not included`)
  return { text: kept.join('\n'), lang, hiddenLines: kept.length - opts.outputLines }
}

function firstLine(s: string): string {
  const line = s.split('\n')[0] ?? ''
  return line.length > 100 ? `${line.slice(0, 97)}…` : line
}

function relLines(text: string, cwd?: string): string {
  if (!cwd) return text
  return text.split(`${cwd}/`).join('')
}

export function stripAnsi(s: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI escapes are control characters
  return s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g, '')
}

const EXT_LANG: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  json: 'json',
  jsonc: 'jsonc',
  md: 'markdown',
  mdx: 'mdx',
  py: 'python',
  rs: 'rust',
  go: 'go',
  rb: 'ruby',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  fish: 'fish',
  ps1: 'powershell',
  yml: 'yaml',
  yaml: 'yaml',
  toml: 'toml',
  css: 'css',
  scss: 'scss',
  html: 'html',
  vue: 'vue',
  svelte: 'svelte',
  astro: 'astro',
  sql: 'sql',
  graphql: 'graphql',
  dockerfile: 'docker',
  lua: 'lua',
  zig: 'zig',
  ex: 'elixir',
  exs: 'elixir',
  dart: 'dart',
  scala: 'scala',
  r: 'r',
  xml: 'xml',
  svg: 'xml',
  ini: 'ini',
  env: 'dotenv',
}

export function langOf(path: string): string {
  const base = path.split(/[\\/]/).pop()?.toLowerCase() ?? ''
  if (base === 'dockerfile') return 'docker'
  if (base === 'makefile') return 'make'
  if (base.startsWith('.env')) return 'dotenv'
  const ext = base.includes('.') ? base.split('.').pop() : ''
  return (ext && EXT_LANG[ext]) || 'text'
}
