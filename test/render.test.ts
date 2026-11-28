import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderFile, renderSession } from '../src/index.js'
import { parseNotes } from '../src/notes.js'
import { fromLines, parseJsonl } from '../src/sources/claude.js'
import type { Step, ToolStep } from '../src/types.js'

const fixture = join(import.meta.dirname, 'fixtures', 'kitchen-sink.jsonl')
const SECRETS = [
  'sk_test_51PqRsTuVwXyZ0123456789AbCdEfGhIjKlMnOpQr',
  'ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8',
  'hunter2hunter2',
  'maya.okafor@studio-north.dev',
  '/Users/maya',
]

function flat(steps: Step[]): Step[] {
  return steps.flatMap((s) => (s.kind === 'tool' && s.children ? [s, ...flat(s.children)] : [s]))
}

describe('kitchen sink session', async () => {
  const notes = parseNotes(readFileSync(fixture.replace('.jsonl', '.notes.md'), 'utf8'))
  const { html, data } = await renderFile(fixture, { thinking: true, notes })
  const tools = flat(data.steps).filter((s): s is ToolStep => s.kind === 'tool')

  it('leaves no secret anywhere in the page', () => {
    for (const secret of SECRETS) expect(html).not.toContain(secret)
    expect(html).not.toMatch(/maya/i)
  })

  it('reports what it removed', () => {
    expect(data.redactions.map((r) => r.kind).sort()).toEqual(
      ['GitHub token', 'Stripe key', 'email', 'home folder', 'password'].sort(),
    )
  })

  it('reads metadata and usage once per message', () => {
    expect(data.session.project).toBe('inkwell')
    expect(data.session.gitBranch).toBe('fix/rate-limit')
    expect(data.session.models).toEqual(['claude-sonnet-5-5'])
    expect(data.stats.tokens.output).toBe(240 * 12 + 180)
    expect(data.stats.durationMs).toBe(168_000)
  })

  it('drops harness noise and keeps real prompts and events', () => {
    expect(data.steps.filter((s) => s.kind === 'prompt')).toHaveLength(2)
    expect(html).not.toContain('ignore me')
    expect(data.steps.some((s) => s.kind === 'event' && s.event === 'interrupted')).toBe(true)
  })

  it('gives every step a stable id', () => {
    const ids = flat(data.steps).map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.slice(0, 3)).toEqual(['s1', 's2', 's3'])
    expect(ids).toContain('s11.2')
  })

  it('builds diffs with line numbers for edits and new files', () => {
    const write = tools.find((t) => t.title === 'src/rate-limit.ts')
    expect(write?.diff?.status).toBe('added')
    expect(write?.diff?.added).toBe(21)
    const edit = tools.find((t) => t.title === 'src/server.ts' && t.diff)
    expect(edit?.meta).toBe('+2 −1')
    expect(edit?.diff?.hunks[0]?.lines.find((l) => l.type === 'del')?.oldNo).toBe(6)
  })

  it('lists changed files, including ones a subagent wrote', () => {
    expect(data.files.map((f) => f.path)).toEqual([
      'src/rate-limit.ts',
      'src/server.ts',
      'test/rate-limit.test.ts',
      'test/signup.test.ts',
    ])
    expect(data.stats.subagents).toBe(1)
  })

  it('marks failed commands and strips ANSI colors', () => {
    const failed = tools.find((t) => t.isError)
    expect(failed?.meta).toBe('exit 1')
    expect(failed?.outputHtml).not.toContain('\u001b')
  })

  it('names MCP tools readably', () => {
    expect(tools.some((t) => t.title === 'create pull request (github)')).toBe(true)
  })

  it('attaches notes to steps', () => {
    expect(data.steps.find((s) => s.id === 's14')?.noteHtml).toContain('fixed the test setup')
  })

  it('hides thinking unless asked', async () => {
    const { data: plain } = await renderFile(fixture)
    expect(plain.steps.some((s) => s.kind === 'thinking')).toBe(false)
  })

  it('cannot be broken out of by the data', () => {
    expect(html.match(/<\/script>/g)).toHaveLength(2)
  })
})

const line = (o: object) => JSON.stringify({ sessionId: 'x', cwd: '/home/dev/app', ...o })

describe('untrusted content', () => {
  it('escapes HTML in prompts, output and markdown, and drops unsafe links', async () => {
    const lines = parseJsonl(
      [
        line({
          type: 'user',
          timestamp: '2026-01-01T00:00:00Z',
          message: { role: 'user', content: '<img src=x onerror=alert(1)> hi' },
        }),
        line({
          type: 'assistant',
          timestamp: '2026-01-01T00:00:01Z',
          message: {
            id: 'm',
            role: 'assistant',
            content: [
              {
                type: 'text',
                text: '[click](javascript:alert(1)) ![p](https://evil.test/p.png) <script>x</script>',
              },
              {
                type: 'tool_use',
                id: 't',
                name: 'Bash',
                input: { command: 'echo "</script><script>alert(1)</script>"' },
              },
            ],
          },
        }),
        line({
          type: 'user',
          timestamp: '2026-01-01T00:00:02Z',
          message: {
            role: 'user',
            content: [{ type: 'tool_result', tool_use_id: 't', content: '<b>bold</b>' }],
          },
          toolUseResult: { stdout: '<b>bold</b>', stderr: '' },
        }),
      ].join('\n'),
    )
    const { html, data } = await renderSession(fromLines(lines))
    const fragments = data.steps
      .map((s) => ('html' in s ? s.html : s.kind === 'tool' ? `${s.inputHtml}${s.outputHtml}` : ''))
      .join('\n')
    expect(fragments).not.toMatch(/<img|<script|<b>|javascript:/)
    expect(fragments).toContain('&lt;img src=x')
    expect(html.match(/<\/script>/g)).toHaveLength(2)
    expect(html.match(/<script/g)).toHaveLength(2)
  })
})

describe('secrets placed everywhere', () => {
  const secret = 'ghp_Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2Rr1Qq0Pp9Oo8'
  const places: Record<string, unknown[]> = {
    prompt: [{ type: 'user', message: { role: 'user', content: `use ${secret}` } }],
    text: [
      {
        type: 'assistant',
        message: {
          id: 'a',
          role: 'assistant',
          content: [{ type: 'text', text: `\`\`\`sh\nexport T=${secret}\n\`\`\`` }],
        },
      },
    ],
    toolInput: [
      {
        type: 'assistant',
        message: {
          id: 'a',
          role: 'assistant',
          content: [
            { type: 'tool_use', id: 't', name: 'mcp__x__y', input: { nested: { deep: [secret] } } },
          ],
        },
      },
    ],
    editDiff: [
      {
        type: 'assistant',
        message: {
          id: 'a',
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              id: 't',
              name: 'Edit',
              input: {
                file_path: '/home/dev/app/.env',
                old_string: 'T=',
                new_string: `T=${secret}`,
              },
            },
          ],
        },
      },
      {
        type: 'user',
        message: {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }],
        },
        toolUseResult: {
          structuredPatch: [{ oldStart: 1, newStart: 1, lines: ['-T=', `+T=${secret}`] }],
        },
      },
    ],
    filePath: [
      {
        type: 'assistant',
        message: {
          id: 'a',
          role: 'assistant',
          content: [
            {
              type: 'tool_use',
              id: 't',
              name: 'Read',
              input: { file_path: `/home/dev/app/${secret}.txt` },
            },
          ],
        },
      },
    ],
    bareAfterContext: [
      {
        type: 'user',
        message: { role: 'user', content: 'DB is postgres://app:Qw8rTy2uIo@db/app' },
      },
      {
        type: 'assistant',
        message: {
          id: 'a',
          role: 'assistant',
          content: [{ type: 'text', text: 'the password Qw8rTy2uIo is weak' }],
        },
      },
    ],
  }

  it.each(Object.entries(places))('%s', async (_, entries) => {
    const lines = parseJsonl(
      entries
        .map((e, i) => line({ timestamp: `2026-01-01T00:00:0${i}Z`, ...(e as object) }))
        .join('\n'),
    )
    const { html } = await renderSession(fromLines(lines), { thinking: true })
    expect(html).not.toContain(secret)
    expect(html).not.toContain('Qw8rTy2uIo')
  })
})
