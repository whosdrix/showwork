/** A session after parsing and before rendering. Every field here is plain text. */

export interface Usage {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
}

export interface RawSession {
  id: string
  title: string
  cwd?: string
  gitBranch?: string
  cliVersion?: string
  startedAt?: string
  endedAt?: string
  models: string[]
  usage: Usage
  steps: RawStep[]
}

export interface RawPrompt {
  kind: 'prompt'
  t: number
  text: string
}

export interface RawText {
  kind: 'text' | 'thinking'
  t: number
  text: string
}

export interface RawEvent {
  kind: 'event'
  t: number
  event: 'interrupted' | 'compacted' | 'command'
  label: string
}

export interface RawTool {
  kind: 'tool'
  t: number
  id: string
  name: string
  input: Record<string, unknown>
  output: string
  isError: boolean
  durationMs?: number
  /** The structured `toolUseResult` Claude Code stores next to the result. */
  result?: unknown
  children?: RawStep[]
}

export type RawStep = RawPrompt | RawText | RawEvent | RawTool
