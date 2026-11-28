import { Marked, type Tokens } from 'marked'
import { escapeHtml, highlight, pills } from './highlight.js'

/**
 * Markdown from a session is untrusted: raw HTML is shown as text, links
 * only keep http(s) and mailto, and images become plain links so the page
 * never loads anything from the network.
 */
export async function markdown(text: string): Promise<string> {
  const codeBlocks: { lang: string; code: string }[] = []
  const md = new Marked({ gfm: true, breaks: false, async: false })
  md.use({
    renderer: {
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return escapeHtml(text)
      },
      code({ text, lang }: Tokens.Code) {
        codeBlocks.push({ lang: (lang ?? '').split(/\s/)[0] ?? '', code: text })
        return `\u0000CODE${codeBlocks.length - 1}\u0000`
      },
      link({ href, tokens }: Tokens.Link) {
        const inner = this.parser.parseInline(tokens)
        if (!/^(?:https?:|mailto:)/i.test(href)) return inner
        return `<a href="${escapeHtml(href)}" rel="noopener noreferrer nofollow" target="_blank">${inner}</a>`
      },
      image({ href, text }: Tokens.Image) {
        if (!/^https?:/i.test(href)) return escapeHtml(text)
        return `<a href="${escapeHtml(href)}" rel="noopener noreferrer nofollow" target="_blank">${escapeHtml(text || href)}</a>`
      },
    },
  })
  let html = md.parse(text) as string
  html = pills(html)
  for (let i = 0; i < codeBlocks.length; i++) {
    const block = codeBlocks[i]
    if (!block) continue
    const code = await highlight(block.code.replace(/\n$/, ''), block.lang || 'text')
    const label = block.lang ? ` data-lang="${escapeHtml(block.lang)}"` : ''
    html = html.replace(
      `\u0000CODE${i}\u0000`,
      () => `<pre class="sw-code"${label}><code>${code}</code></pre>`,
    )
  }
  return html.trim()
}
