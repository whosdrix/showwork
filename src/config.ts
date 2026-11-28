import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export interface Config {
  /** Strings that must never appear in a page, such as client or product names. */
  redact?: string[]
  /** Regular expressions, written as "/pattern/flags" or plain "pattern". */
  redactPatterns?: string[]
  /** Values that look secret but are fine to show. */
  allow?: string[]
  keepPaths?: boolean
  keepEmails?: boolean
  thinking?: boolean
  theme?: 'auto' | 'light' | 'dark'
}

/** Merges the project config over the user config. Lists are combined. */
export function loadConfig(cwd = process.cwd()): { config: Config; files: string[] } {
  const files = [
    join(homedir(), '.config', 'showwork', 'config.json'),
    join(cwd, '.showworkrc.json'),
  ]
  const config: Config = {}
  const used: string[] = []
  for (const file of files) {
    if (!existsSync(file)) continue
    let parsed: Config
    try {
      parsed = JSON.parse(readFileSync(file, 'utf8')) as Config
    } catch (err) {
      throw new Error(`Could not read ${file}: ${(err as Error).message}`)
    }
    used.push(file)
    for (const key of ['redact', 'redactPatterns', 'allow'] as const) {
      if (parsed[key]) config[key] = [...(config[key] ?? []), ...parsed[key]]
    }
    for (const key of ['keepPaths', 'keepEmails', 'thinking', 'theme'] as const) {
      if (parsed[key] !== undefined) (config as Record<string, unknown>)[key] = parsed[key]
    }
  }
  return { config, files: used }
}

export function toRegExp(source: string): RegExp {
  const m = source.match(/^\/(.+)\/([a-z]*)$/)
  return m?.[1] ? new RegExp(m[1], m[2]) : new RegExp(source)
}
