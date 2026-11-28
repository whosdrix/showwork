import { readFileSync } from 'node:fs'
import { DEFAULT_PRESENT, type PresentOptions, present, type View } from './present.js'
import type { RawSession } from './raw.js'
import {
  type Finding,
  findLeaks,
  mapStrings,
  type RedactOptions,
  Redactor,
  walkStrings,
} from './redact/index.js'
import { buildPage } from './render/build.js'
import { type PageOptions, renderHtml } from './render/page.js'
import { readClaudeSession } from './sources/claude.js'
import type { PageData } from './types.js'

export { Redactor } from './redact/index.js'
export { readClaudeSession } from './sources/claude.js'
export type { PageData } from './types.js'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string
}
export const VERSION = pkg.version

export interface RenderOptions extends RedactOptions, PageOptions {
  thinking?: boolean
  notes?: Map<string, string>
  title?: string
  project?: string
  /** Called with every finding before anything is masked. Return the values to leave visible. */
  review?: (findings: Finding[]) => Promise<string[]> | string[]
  presentation?: Partial<PresentOptions>
}

export interface RenderResult {
  html: string
  data: PageData
  findings: Finding[]
}

export class LeakError extends Error {
  constructor(readonly values: string[]) {
    super(`${values.length} masked value(s) still appear in the page`)
  }
}

export async function renderSession(
  session: RawSession,
  opts: RenderOptions = {},
): Promise<RenderResult> {
  const views = present(session, {
    ...DEFAULT_PRESENT,
    ...opts.presentation,
    thinking: opts.thinking ?? false,
  })
  const meta = {
    title: opts.title ?? session.title,
    cwd: session.cwd,
    gitBranch: session.gitBranch,
  }

  const redactor = new Redactor(opts)
  redactor.learn(walkStrings([views, meta]))

  // A dry pass finds everything, so review sees the full list up front.
  const probe = new Redactor(opts)
  probe.learn(walkStrings([views, meta]))
  mapStrings([views, meta], (s) => probe.redact(s))
  const found = [...probe.findings.values()]
  if (opts.review && found.length) {
    for (const value of await opts.review(found)) redactor.keepValue(value)
  }
  redactor.addKnown(found)

  const [cleanViews, cleanMeta] = mapStrings([views, meta] as [View[], typeof meta], (s) =>
    redactor.redact(s),
  )
  const notes = new Map<string, string>()
  for (const [id, text] of opts.notes ?? []) notes.set(id, redactor.redact(text))

  const clean: RawSession = { ...session, ...cleanMeta, title: cleanMeta.title }
  const data = await buildPage({
    session: clean,
    views: cleanViews,
    notes,
    redactions: redactor.summary(),
    generator: `showwork ${VERSION}`,
    project: opts.project ? redactor.redact(opts.project) : undefined,
  })
  // The id is a uuid from the file name; nothing else in the raw session reaches the page.
  const html = renderHtml(data, opts)

  const leaks = findLeaks(html, redactor.maskedValues())
  if (leaks.length) throw new LeakError(leaks)

  return { html, data, findings: [...redactor.findings.values()] }
}

export async function renderFile(file: string, opts: RenderOptions = {}): Promise<RenderResult> {
  return renderSession(readClaudeSession(file), opts)
}
