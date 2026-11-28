#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import * as p from '@clack/prompts'
import pc from 'picocolors'
import { loadConfig, toRegExp } from './config.js'
import { LeakError, type RenderOptions, renderFile, VERSION } from './index.js'
import { readNotes } from './notes.js'
import type { Finding } from './redact/index.js'
import { ago, listSessions, resolveSession } from './sessions.js'

const HELP = `
${pc.bold('showwork')} turns a Claude Code session into one HTML page you can share.

${pc.bold('Usage')}
  showwork                      pick a recent session
  showwork <session>            a .jsonl path, a session id, or "last"
  showwork <session> -o out.gif record the replay as a GIF (or .mp4)
  showwork list                 recent sessions
  showwork scan <session>       show what would be removed, write nothing

${pc.bold('Options')}
  -o, --out <file>        where to write (.html, .gif or .mp4)
      --notes <file>      Markdown notes pinned to steps (## s14 ...)
      --title <text>      page title
      --thinking          include thinking blocks
      --theme <mode>      auto, light or dark
      --review            choose what to remove before writing
      --redact <text>     always remove this text (repeatable)
      --redact-regex <re> always remove matches (repeatable)
      --allow <text>      never remove this text (repeatable)
      --keep-paths        keep home folders and your user name
      --keep-emails       keep email addresses
      --open              open the page when done
      --width <px>        recording width (default 1000)
      --height <px>       recording height (default 640)
      --speed <n>         recording speed (default 1)
  -h, --help
  -v, --version

Config: .showworkrc.json in the project, or ~/.config/showwork/config.json
`

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      notes: { type: 'string' },
      title: { type: 'string' },
      thinking: { type: 'boolean' },
      theme: { type: 'string' },
      review: { type: 'boolean' },
      redact: { type: 'string', multiple: true },
      'redact-regex': { type: 'string', multiple: true },
      allow: { type: 'string', multiple: true },
      'keep-paths': { type: 'boolean' },
      'keep-emails': { type: 'boolean' },
      open: { type: 'boolean' },
      width: { type: 'string' },
      height: { type: 'string' },
      speed: { type: 'string' },
      all: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  })

  if (values.version) {
    console.log(VERSION)
    return 0
  }
  if (values.help) {
    console.log(HELP)
    return 0
  }

  const [first, second] = positionals
  if (first === 'list') return list(values.all === true)

  const scanOnly = first === 'scan'
  const ref = scanOnly ? second : first
  const file = ref ? resolveSession(ref) : await pick()
  if (!file) {
    if (ref)
      console.error(pc.red(`No session found for "${ref}". Try ${pc.bold('showwork list')}.`))
    return 1
  }

  const { config, files: configFiles } = loadConfig()
  const theme = (values.theme ?? config.theme ?? 'auto') as RenderOptions['theme']
  if (theme && !['auto', 'light', 'dark'].includes(theme)) {
    console.error(pc.red('--theme must be auto, light or dark'))
    return 1
  }
  const notesFile =
    values.notes ?? [file.replace(/\.jsonl$/, '.notes.md')].find((f) => existsSync(f))
  const opts: RenderOptions = {
    thinking: values.thinking ?? config.thinking ?? false,
    theme,
    title: values.title,
    literals: [...(config.redact ?? []), ...(values.redact ?? [])],
    patterns: [...(config.redactPatterns ?? []), ...(values['redact-regex'] ?? [])].map(toRegExp),
    allow: [...(config.allow ?? []), ...(values.allow ?? [])],
    keepPaths: values['keep-paths'] ?? config.keepPaths,
    keepEmails: values['keep-emails'] ?? config.keepEmails,
    notes: notesFile ? readNotes(notesFile) : undefined,
  }
  if (values.review) opts.review = review
  if (scanOnly) {
    opts.review = (found) => {
      printFindings(found)
      return []
    }
  }

  let result: Awaited<ReturnType<typeof renderFile>>
  try {
    result = await renderFile(file, opts)
  } catch (err) {
    if (err instanceof LeakError) {
      console.error(
        pc.red('Stopped: a removed value still showed up in the page, so nothing was written.'),
      )
      console.error('Please report this with the session type (not the session itself).')
      return 2
    }
    if (err instanceof Cancelled) return 130
    throw err
  }

  if (scanOnly) {
    if (!result.findings.length) console.log(pc.green('Nothing to remove.'))
    if (configFiles.length) console.log(pc.dim(`Config: ${configFiles.join(', ')}`))
    return 0
  }

  const out = resolve(
    values.out ?? `${slug(result.data.session.title) || basename(file, '.jsonl')}.html`,
  )
  const ext = extname(out).toLowerCase()

  if (ext === '.gif' || ext === '.mp4' || ext === '.webm' || ext === '.mov') {
    const { record } = await import('./record.js')
    const spin = p.spinner()
    spin.start('Recording')
    try {
      await record(result.html, result.data.steps, {
        out,
        width: Number(values.width ?? 1000),
        height: Number(values.height ?? 640),
        speed: Number(values.speed ?? 1),
        theme: theme === 'light' ? 'light' : 'dark',
        log: (msg) => spin.message(`Recording ${msg}`),
      })
    } catch (err) {
      spin.error('Recording failed')
      console.error(pc.red((err as Error).message))
      return 1
    }
    spin.stop(`Recorded ${result.data.steps.length} steps`)
  } else {
    writeFileSync(out, result.html)
  }

  summary(result.data, out, notesFile)
  if (values.open) openFile(out)
  return 0
}

function summary(
  data: Awaited<ReturnType<typeof renderFile>>['data'],
  out: string,
  notesFile?: string,
) {
  const s = data.stats
  const kb = (n: number) => `${Math.round(n / 1024)} KB`
  console.log(`${pc.green('✓')} ${pc.bold(out)}`)
  console.log(
    pc.dim(
      `  ${data.steps.length} steps · ${s.toolCalls} tool calls · ${s.filesChanged} files · +${s.linesAdded} −${s.linesRemoved}`,
    ),
  )
  if (data.redactions.length) {
    const list = data.redactions.map((r) => `${r.count} ${r.kind}`).join(', ')
    console.log(`  ${pc.yellow('removed')} ${list}`)
    console.log(pc.dim('  run with --review to check each one'))
  } else {
    console.log(pc.dim('  nothing needed removing'))
  }
  if (notesFile) console.log(pc.dim(`  notes from ${notesFile}`))
  if (existsSync(out)) console.log(pc.dim(`  ${kb(statSync(out).size)}`))
}

function preview(value: string): string {
  if (value.length <= 8) return '•'.repeat(value.length)
  return `${value.slice(0, 4)}…${value.slice(-2)}`
}

function printFindings(found: Finding[]) {
  if (!found.length) return
  console.log(pc.bold(`${found.length} things would be removed:\n`))
  for (const f of found) {
    const where = f.rule === 'home' || f.rule === 'username' ? f.value : preview(f.value)
    console.log(`  ${pc.yellow(f.label.padEnd(18))} ${where.padEnd(24)} ${pc.dim(`×${f.count}`)}`)
  }
  console.log('')
}

class Cancelled extends Error {}

async function review(found: Finding[]): Promise<string[]> {
  p.intro('Review what gets removed')
  const choice = await p.multiselect({
    message: 'Everything checked will be removed. Uncheck what is fine to show.',
    options: found.map((f) => ({
      value: f.value,
      label: `${f.label}: ${f.rule === 'home' || f.rule === 'username' ? f.value : preview(f.value)}`,
      hint: `${f.count}× · ${f.context.slice(0, 60)}`,
    })),
    initialValues: found.map((f) => f.value),
    required: false,
  })
  if (p.isCancel(choice)) {
    p.cancel('Nothing written.')
    throw new Cancelled()
  }
  const masked = new Set(choice)
  const kept = found.filter((f) => !masked.has(f.value)).map((f) => f.value)
  p.outro(
    kept.length
      ? `Keeping ${kept.length}, removing ${masked.size}.`
      : `Removing all ${masked.size}.`,
  )
  return kept
}

async function pick(): Promise<string | undefined> {
  const sessions = listSessions().slice(0, 30)
  if (!sessions.length) {
    console.error('No Claude Code sessions found in ~/.claude/projects.')
    return undefined
  }
  if (!process.stdin.isTTY) {
    console.error('Pass a session file, an id, or "last".')
    return undefined
  }
  const choice = await p.select({
    message: 'Which session?',
    options: sessions.map((s) => ({
      value: s.file,
      label: `${pc.bold(s.project)}  ${truncate(s.firstPrompt, 60)}`,
      hint: ago(s.modified),
    })),
  })
  return p.isCancel(choice) ? undefined : choice
}

function list(all: boolean): number {
  const sessions = listSessions()
  if (!sessions.length) {
    console.log('No Claude Code sessions found in ~/.claude/projects.')
    return 0
  }
  for (const s of all ? sessions : sessions.slice(0, 20)) {
    console.log(
      `${pc.dim(s.id.slice(0, 8))}  ${ago(s.modified).padEnd(9)} ${pc.bold(s.project.padEnd(18).slice(0, 18))} ${truncate(s.firstPrompt, 70)}`,
    )
  }
  if (!all && sessions.length > 20) console.log(pc.dim(`\n${sessions.length - 20} more, use --all`))
  console.log(pc.dim('\nRender one with: showwork <id>'))
  return 0
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s
}

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/\[redacted[^\]]*\]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
    .replace(/-$/, '')
}

function openFile(file: string) {
  const cmd =
    process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', file] : [file]
  spawn(cmd, args, { stdio: 'ignore', detached: true }).unref()
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err) => {
    console.error(pc.red((err as Error).message ?? String(err)))
    process.exit(1)
  },
)
