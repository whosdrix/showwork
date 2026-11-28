import { HOME_PATH, RESERVED_HOME_NAMES, RULES, type Rule } from './rules.js'

export interface RedactOptions {
  /** Extra strings to always mask, such as a client name. */
  literals?: string[]
  /** Extra patterns to always mask. */
  patterns?: RegExp[]
  /** Values that look secret but are fine to show. */
  allow?: string[]
  /** Leave home folders and the user name as they are. */
  keepPaths?: boolean
  /** Leave email addresses as they are. */
  keepEmails?: boolean
}

export interface Finding {
  value: string
  rule: string
  label: string
  count: number
  /** A short piece of the text around the first hit, for review. */
  context: string
}

const COMMON_WORDS = new Set([
  ...RESERVED_HOME_NAMES,
  'dev',
  'test',
  'code',
  'work',
  'home',
  'mac',
  'me',
  'src',
  'git',
  'main',
  'local',
  'docs',
])

export class Redactor {
  readonly findings = new Map<string, Finding>()
  private rules: Rule[]
  private readonly allow: Set<string>
  private readonly keep = new Set<string>()
  private readonly opts: RedactOptions
  private usernames: string[] = []

  constructor(opts: RedactOptions = {}) {
    this.opts = opts
    this.allow = new Set(opts.allow ?? [])
    const custom: Rule[] = []
    for (const literal of opts.literals ?? []) {
      if (!literal) continue
      custom.push({
        id: 'custom',
        label: 'custom',
        pattern: new RegExp(escapeRegExp(literal), 'g'),
      })
    }
    for (const pattern of opts.patterns ?? []) {
      const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`
      custom.push({ id: 'custom', label: 'custom', pattern: new RegExp(pattern.source, flags) })
    }
    this.rules = [...custom, ...RULES].filter((r) => !(opts.keepEmails && r.id === 'email'))
  }

  /**
   * Looks at every string once before anything is masked, so home folder
   * names found anywhere are masked everywhere, including in prose.
   */
  learn(texts: Iterable<string>): void {
    if (this.opts.keepPaths) return
    const names = new Set<string>()
    for (const text of texts) {
      for (const m of text.matchAll(
        /(?:\/Users\/|\/home\/|[A-Za-z]:\\{1,2}Users\\{1,2})([A-Za-z0-9._-]{2,64})/g,
      )) {
        const name = m[1]
        if (name && !RESERVED_HOME_NAMES.has(name.toLowerCase())) names.add(name)
      }
    }
    this.usernames = [...names].sort((a, b) => b.length - a.length)
  }

  /**
   * Masks values found by an earlier pass everywhere, including places
   * where they appear without the context that gave them away.
   */
  addKnown(findings: Iterable<Finding>): void {
    const known: Rule[] = []
    for (const f of findings) {
      if (f.rule === 'home' || f.rule === 'username' || f.value.length < 6) continue
      known.push({ id: f.rule, label: f.label, pattern: new RegExp(escapeRegExp(f.value), 'g') })
    }
    known.sort((a, b) => b.pattern.source.length - a.pattern.source.length)
    this.rules = [...known, ...this.rules]
  }

  /** Marks a value as fine to show. Used by review. */
  keepValue(value: string): void {
    this.keep.add(value)
  }

  redact(text: string): string {
    if (!text) return text
    let out = text
    for (const rule of this.rules) out = this.apply(rule, out)
    if (!this.opts.keepPaths) out = this.maskHome(out)
    return out
  }

  /** Every value that was masked, for the leak check. */
  maskedValues(): string[] {
    return [...this.findings.values()]
      .filter((f) => !this.keep.has(f.value) && f.rule !== 'home')
      .map((f) => f.value)
  }

  summary(): { kind: string; count: number }[] {
    const byLabel = new Map<string, number>()
    for (const f of this.findings.values()) {
      if (this.keep.has(f.value)) continue
      byLabel.set(f.label, (byLabel.get(f.label) ?? 0) + f.count)
    }
    return [...byLabel].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count)
  }

  private apply(rule: Rule, text: string): string {
    rule.pattern.lastIndex = 0
    let out = ''
    let cursor = 0
    for (const m of text.matchAll(rule.pattern)) {
      const group = rule.group ?? 0
      const value = m[group]
      if (!value || m.index === undefined) continue
      if (this.allow.has(value) || this.keep.has(value)) continue
      if (rule.check && !rule.check(value, m as RegExpExecArray)) continue
      const offset = group === 0 ? 0 : m[0].indexOf(value, sum(m, group))
      const start = m.index + offset
      if (start < cursor) continue
      this.record(rule, value, text, start)
      out += text.slice(cursor, start) + (rule.replace?.(value) ?? `[redacted ${rule.label}]`)
      cursor = start + value.length
    }
    return cursor === 0 ? text : out + text.slice(cursor)
  }

  private maskHome(text: string): string {
    let out = text.replace(HOME_PATH, (match, name: string, offset: number) => {
      const prefix = match.slice(0, match.length - name.length)
      if (prefix === '-Users-' || prefix === '-home-') {
        const known = this.usernames.find((u) => name === u || name.startsWith(`${u}-`))
        if (!known) return match
        this.record(
          { id: 'home', label: 'home folder', pattern: HOME_PATH },
          prefix + known,
          text,
          offset,
        )
        return `-~${name.slice(known.length)}`
      }
      this.record({ id: 'home', label: 'home folder', pattern: HOME_PATH }, match, text, offset)
      return '~'
    })
    for (const name of this.usernames) {
      if (name.length < 3 || COMMON_WORDS.has(name.toLowerCase())) continue
      const word = new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(name)}(?![A-Za-z0-9_])`, 'g')
      out = out.replace(word, (match, offset: number) => {
        this.record({ id: 'username', label: 'user name', pattern: word }, match, out, offset)
        return 'user'
      })
    }
    return out
  }

  private record(rule: Rule, value: string, text: string, at: number) {
    const existing = this.findings.get(value)
    if (existing) {
      existing.count++
      return
    }
    const from = Math.max(0, at - 40)
    const to = Math.min(text.length, at + value.length + 40)
    this.findings.set(value, {
      value,
      rule: rule.id,
      label: rule.label,
      count: 1,
      context: text.slice(from, to).replace(/\s+/g, ' '),
    })
  }
}

function sum(m: RegExpMatchArray, group: number): number {
  let n = 0
  for (let i = 1; i < group; i++) n += m[i]?.length ?? 0
  return n
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Applies `fn` to every string inside a JSON-like value. Object keys are kept,
 * since tool inputs use fixed key names.
 */
export function mapStrings<T>(value: T, fn: (s: string) => string): T {
  if (typeof value === 'string') return fn(value) as T
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn)) as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) out[k] = mapStrings(v, fn)
    return out as T
  }
  return value
}

export function* walkStrings(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value
  else if (Array.isArray(value)) for (const v of value) yield* walkStrings(v)
  else if (value && typeof value === 'object')
    for (const v of Object.values(value)) yield* walkStrings(v)
}

/**
 * The last line of defence: after the page is built, none of the masked
 * values may appear in it in any common encoding.
 */
export function findLeaks(output: string, values: string[]): string[] {
  const leaks: string[] = []
  for (const value of values) {
    if (value.length < 6) continue
    const forms = new Set([
      value,
      JSON.stringify(value).slice(1, -1),
      htmlEscape(value),
      JSON.stringify(htmlEscape(value)).slice(1, -1),
      Buffer.from(value).toString('base64'),
      encodeURIComponent(value),
    ])
    for (const form of forms) {
      if (form.length >= 6 && output.includes(form)) {
        leaks.push(value)
        break
      }
    }
  }
  return leaks
}

function htmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
