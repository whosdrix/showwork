import {
  type BundledLanguage,
  bundledLanguages,
  createCssVariablesTheme,
  createHighlighter,
  type Highlighter,
  type ThemedToken,
} from 'shiki'

const theme = createCssVariablesTheme({
  name: 'showwork',
  variablePrefix: '--sw-',
  fontStyle: true,
})

let highlighter: Promise<Highlighter> | undefined
const loaded = new Set<string>()

async function get(): Promise<Highlighter> {
  highlighter ??= createHighlighter({ themes: [theme], langs: [] })
  return highlighter
}

const ALIASES: Record<string, string> = {
  text: 'text',
  plaintext: 'text',
  txt: 'text',
  sh: 'bash',
  zsh: 'bash',
}

async function ensure(lang: string): Promise<string> {
  const id = (ALIASES[lang] ?? lang).toLowerCase()
  if (id === 'text' || !(id in bundledLanguages)) return 'text'
  if (!loaded.has(id)) {
    await (await get()).loadLanguage(id as BundledLanguage)
    loaded.add(id)
  }
  return id
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Highlights code into one HTML string per line. */
export async function highlightLines(code: string, lang: string): Promise<string[]> {
  const id = await ensure(lang)
  if (id === 'text' || code.length > 200_000)
    return code.split('\n').map((l) => pills(escapeHtml(l)))
  const h = await get()
  const { tokens } = h.codeToTokens(code, { lang: id as BundledLanguage, theme: 'showwork' })
  return tokens.map((line) => pills(line.map(tokenHtml).join('')))
}

export async function highlight(code: string, lang: string): Promise<string> {
  return (await highlightLines(code, lang)).join('\n')
}

/** Short class names keep the page small; TOKEN_CSS maps them back to the theme variables. */
const TOKEN_CLASS: Record<string, string> = {
  'var(--sw-token-constant)': 'tc',
  'var(--sw-token-string)': 'ts',
  'var(--sw-token-string-expression)': 'te',
  'var(--sw-token-comment)': 'tm',
  'var(--sw-token-keyword)': 'tk',
  'var(--sw-token-parameter)': 'tp',
  'var(--sw-token-function)': 'tf',
  'var(--sw-token-punctuation)': 'tu',
  'var(--sw-token-link)': 'tl',
  'var(--sw-token-inserted)': 'ti',
  'var(--sw-token-deleted)': 'td',
  'var(--sw-token-changed)': 'tg',
}

export const TOKEN_CSS = Object.entries(TOKEN_CLASS)
  .map(([color, cls]) => `.${cls}{color:${color}}`)
  .concat('.ti_{font-style:italic}', '.tb_{font-weight:600}')
  .join('')

function tokenHtml(token: ThemedToken): string {
  const text = escapeHtml(token.content)
  const classes: string[] = []
  const styles: string[] = []
  const color = token.color?.toLowerCase()
  if (color && color !== 'var(--sw-foreground)') {
    const cls = TOKEN_CLASS[color]
    if (cls) classes.push(cls)
    else styles.push(`color:${color}`)
  }
  if (token.fontStyle && token.fontStyle & 1) classes.push('ti_')
  if (token.fontStyle && token.fontStyle & 2) classes.push('tb_')
  if (!classes.length && !styles.length) return text
  const cls = classes.length ? ` class="${classes.join(' ')}"` : ''
  const style = styles.length ? ` style="${styles.join(';')}"` : ''
  return `<span${cls}${style}>${text}</span>`
}

/** Turns the `[redacted email]` markers left by the redactor into styled pills. */
export function pills(html: string): string {
  return html.replace(
    /\[redacted ([a-zA-Z .-]{2,40})\]/g,
    (_, label: string) => `<span class="sw-redacted" title="Removed by showwork">${label}</span>`,
  )
}
