import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { PageData } from '../types.js'
import { escapeHtml, TOKEN_CSS } from './highlight.js'

const here = dirname(fileURLToPath(import.meta.url))

function asset(name: string): string {
  // dist/render -> dist/page, src/render -> src/page
  return readFileSync(join(here, '..', 'page', name), 'utf8')
}

export interface PageOptions {
  theme?: 'auto' | 'light' | 'dark'
}

/** Safe inside <script type="application/json">: nothing can close the tag. */
export function embedJson(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export function renderHtml(data: PageData, opts: PageOptions = {}): string {
  const template = asset('template.html')
  const css = asset('page.css')
  const js = asset('page.js')
  const description = `${data.stats.prompts} prompts, ${data.stats.toolCalls} tool calls, ${data.stats.filesChanged} files changed.`
  const replacements: Record<string, string> = {
    '{{title}}': escapeHtml(data.session.title),
    '{{description}}': escapeHtml(description),
    '{{theme}}': opts.theme && opts.theme !== 'auto' ? opts.theme : '',
    '{{css}}': (TOKEN_CSS + css).replace(/<\/style/gi, '<\\/style'),
    '{{data}}': embedJson(data),
    '{{js}}': js.replace(/<\/script/gi, '<\\/script'),
  }
  return template.replace(
    /\{\{(?:title|description|theme|css|data|js)\}\}/g,
    (key) => replacements[key] ?? '',
  )
}
