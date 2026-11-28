/**
 * The page data contract. The CLI turns a session into a `PageData` object,
 * and the replay page renders only from it. Every `html` field is already
 * escaped, highlighted and redacted, so the page can insert it as is.
 */

export interface PageData {
  schema: 1
  generator: string
  session: SessionMeta
  stats: Stats
  files: FileChange[]
  steps: Step[]
  redactions: RedactionSummary[]
}

export interface SessionMeta {
  id: string
  title: string
  source: 'claude-code'
  project?: string
  gitBranch?: string
  models: string[]
  cliVersion?: string
  startedAt?: string
  endedAt?: string
}

export interface Stats {
  durationMs: number
  activeMs: number
  prompts: number
  toolCalls: number
  commands: number
  filesChanged: number
  linesAdded: number
  linesRemoved: number
  subagents: number
  tokens: {
    input: number
    output: number
    cacheRead: number
    cacheWrite: number
  }
}

export interface FileChange {
  path: string
  status: 'added' | 'modified'
  added: number
  removed: number
  /** Ids of the steps that touched this file, in order. */
  steps: string[]
}

export interface RedactionSummary {
  kind: string
  count: number
}

interface StepBase {
  /** Stable within one session: s1, s2, ... Subagent steps are s12.1, s12.2, ... */
  id: string
  /** Milliseconds since the session started. */
  t: number
  /** Rendered note from the notes file, if the author pinned one to this step. */
  noteHtml?: string
}

export interface PromptStep extends StepBase {
  kind: 'prompt'
  html: string
}

export interface TextStep extends StepBase {
  kind: 'text'
  html: string
}

export interface ThinkingStep extends StepBase {
  kind: 'thinking'
  html: string
}

export interface EventStep extends StepBase {
  kind: 'event'
  event: 'interrupted' | 'compacted' | 'command'
  label: string
}

export type ToolIcon =
  | 'terminal'
  | 'read'
  | 'edit'
  | 'write'
  | 'search'
  | 'web'
  | 'todo'
  | 'agent'
  | 'tool'

export interface ToolStep extends StepBase {
  kind: 'tool'
  /** Tool name as the agent called it: Bash, Edit, Read, mcp__x__y ... */
  name: string
  icon: ToolIcon
  /** One line, plain text. "npm test", "src/parse.ts", "Find files: **\/*.ts" */
  title: string
  /** Short plain-text hint shown next to the title: "+12 −3", "exit 1", "48 lines". */
  meta?: string
  isError: boolean
  durationMs?: number
  /** Highlighted input, for example the shell command. */
  inputHtml?: string
  /** Highlighted or escaped output. */
  outputHtml?: string
  /** Output lines hidden behind "show all", 0 when nothing is cut. */
  outputHiddenLines?: number
  diff?: Diff
  todos?: Todo[]
  /** Steps of a subagent started by this call. */
  children?: Step[]
}

export interface Diff {
  path: string
  status: 'added' | 'modified'
  added: number
  removed: number
  hunks: DiffHunk[]
}

export interface DiffHunk {
  header: string
  lines: DiffLine[]
}

export interface DiffLine {
  type: 'add' | 'del' | 'ctx'
  oldNo?: number
  newNo?: number
  html: string
}

export interface Todo {
  text: string
  status: 'pending' | 'in_progress' | 'completed'
}

export type Step = PromptStep | TextStep | ThinkingStep | EventStep | ToolStep
