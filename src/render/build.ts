import type { View } from '../present.js'
import type { RawSession } from '../raw.js'
import type { DiffHunk, FileChange, PageData, Stats, Step, ToolStep } from '../types.js'
import { highlight, highlightLines } from './highlight.js'
import { markdown } from './markdown.js'

export interface BuildInput {
  session: RawSession
  views: View[]
  notes: Map<string, string>
  redactions: { kind: string; count: number }[]
  generator: string
  /** Project name to show instead of the folder path. */
  project?: string
}

export async function buildPage(input: BuildInput): Promise<PageData> {
  const { session, views, notes } = input
  const steps = await renderSteps(views, notes)
  const files = collectFiles(views)
  return {
    schema: 1,
    generator: input.generator,
    session: {
      id: session.id,
      title: session.title,
      source: 'claude-code',
      project:
        input.project ??
        (session.cwd ? session.cwd.split(/[\\/]/).filter(Boolean).pop() : undefined),
      gitBranch: session.gitBranch,
      models: session.models,
      cliVersion: session.cliVersion,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
    },
    stats: computeStats(session, views, files),
    files,
    steps,
    redactions: input.redactions,
  }
}

async function renderSteps(views: View[], notes: Map<string, string>): Promise<Step[]> {
  const steps: Step[] = []
  for (const view of views) {
    const note = notes.get(view.id)
    const noteHtml = note ? await markdown(note) : undefined
    const extra = noteHtml ? { noteHtml } : {}
    if (view.kind === 'event') {
      steps.push({ ...view, ...extra })
    } else if (view.kind === 'tool') {
      const step: ToolStep = {
        kind: 'tool',
        id: view.id,
        t: view.t,
        name: view.name,
        icon: view.icon,
        title: view.title,
        isError: view.isError,
        ...extra,
      }
      if (view.meta) step.meta = view.meta
      if (view.durationMs !== undefined) step.durationMs = view.durationMs
      if (view.input) step.inputHtml = await highlight(view.input.text, view.input.lang)
      if (view.output) {
        step.outputHtml = await highlight(view.output.text, view.output.lang)
        step.outputHiddenLines = view.output.hiddenLines ?? 0
      }
      if (view.todos) step.todos = view.todos
      if (view.diff) {
        const hunks = await renderHunks(view.diff.hunks, view.diff.lang)
        let added = 0
        let removed = 0
        for (const h of hunks)
          for (const l of h.lines) l.type === 'add' ? added++ : l.type === 'del' && removed++
        step.diff = { path: view.diff.path, status: view.diff.status, added, removed, hunks }
      }
      if (view.children) step.children = await renderSteps(view.children, notes)
      steps.push(step)
    } else {
      steps.push({
        kind: view.kind,
        id: view.id,
        t: view.t,
        html: await markdown(view.text),
        ...extra,
      })
    }
  }
  return steps
}

/**
 * Highlights the old and new side of each hunk as whole blocks, so strings
 * and comments that span lines still color correctly.
 */
async function renderHunks(
  hunks: NonNullable<Extract<View, { kind: 'tool' }>['diff']>['hunks'],
  lang: string,
) {
  const out: DiffHunk[] = []
  for (const hunk of hunks) {
    const oldSide = hunk.lines.filter((l) => l.type !== 'add')
    const newSide = hunk.lines.filter((l) => l.type !== 'del')
    const oldHtml = await highlightLines(oldSide.map((l) => l.text).join('\n'), lang)
    const newHtml = await highlightLines(newSide.map((l) => l.text).join('\n'), lang)
    let o = 0
    let n = 0
    out.push({
      header: hunk.header,
      lines: hunk.lines.map((l) => {
        let html: string | undefined
        if (l.type === 'add') html = newHtml[n++]
        else if (l.type === 'del') html = oldHtml[o++]
        else {
          o++
          html = newHtml[n++]
        }
        const line: DiffHunk['lines'][number] = { type: l.type, html: html ?? '' }
        if (l.oldNo !== undefined) line.oldNo = l.oldNo
        if (l.newNo !== undefined) line.newNo = l.newNo
        return line
      }),
    })
  }
  return out
}

function* flatten(views: View[]): Generator<View> {
  for (const v of views) {
    yield v
    if (v.kind === 'tool' && v.children) yield* flatten(v.children)
  }
}

export function collectFiles(views: View[]): FileChange[] {
  const files = new Map<string, FileChange>()
  for (const v of flatten(views)) {
    if (v.kind !== 'tool' || !v.diff) continue
    const added = v.diff.hunks.reduce(
      (n, h) => n + h.lines.filter((l) => l.type === 'add').length,
      0,
    )
    const removed = v.diff.hunks.reduce(
      (n, h) => n + h.lines.filter((l) => l.type === 'del').length,
      0,
    )
    const file = files.get(v.diff.path)
    if (file) {
      file.added += added
      file.removed += removed
      file.steps.push(v.id)
    } else {
      files.set(v.diff.path, {
        path: v.diff.path,
        status: v.diff.status,
        added,
        removed,
        steps: [v.id],
      })
    }
  }
  return [...files.values()].sort((a, b) => a.path.localeCompare(b.path))
}

/** Gaps longer than this count as the person being away, not as work. */
const IDLE_MS = 5 * 60_000

export function computeStats(session: RawSession, views: View[], files: FileChange[]): Stats {
  const start = session.startedAt ? Date.parse(session.startedAt) : Number.NaN
  const end = session.endedAt ? Date.parse(session.endedAt) : Number.NaN
  const all = [...flatten(views)]
  const times = views.map((v) => v.t).sort((a, b) => a - b)
  let active = 0
  for (let i = 1; i < times.length; i++) {
    const gap = (times[i] ?? 0) - (times[i - 1] ?? 0)
    active += Math.min(gap, IDLE_MS)
  }
  const tools = all.filter((v) => v.kind === 'tool')
  return {
    durationMs: Number.isFinite(start) && Number.isFinite(end) ? end - start : 0,
    activeMs: active,
    prompts: views.filter((v) => v.kind === 'prompt').length,
    toolCalls: tools.length,
    commands: tools.filter((v) => v.icon === 'terminal').length,
    filesChanged: files.length,
    linesAdded: files.reduce((n, f) => n + f.added, 0),
    linesRemoved: files.reduce((n, f) => n + f.removed, 0),
    subagents: tools.filter((v) => v.icon === 'agent').length,
    tokens: { ...session.usage },
  }
}
