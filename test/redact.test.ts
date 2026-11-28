import { describe, expect, it } from 'vitest'
import { findLeaks, Redactor } from '../src/redact/index.js'
import { entropy } from '../src/redact/rules.js'

const redact = (text: string, opts = {}) => {
  const r = new Redactor(opts)
  r.learn([text])
  return { out: r.redact(text), r }
}

// Shapes taken from each provider's docs, with made-up values.
const SECRETS: [string, string][] = [
  ['Anthropic', 'sk-ant-api03-Zq8vN2xLm4Rt7Yw1Kp9Sd3Fg6Hj0Bc5Vn8Mx2Lq4Wr7Ty1Ui-AbCdEf'],
  ['OpenAI', 'sk-proj-4fQ9xL2mN8vR1tY6wK3pS7dG0hJ5bC9nV2xM4lQ8wR1tY6'],
  ['OpenAI legacy', 'sk-Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56Qr78St90Uv12Wx'],
  ['GitHub classic', 'ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'],
  [
    'GitHub fine-grained',
    'github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyzABCDEFGHIJ0123456789abcdefghij',
  ],
  ['GitHub app', 'ghs_16C7e42F292c6912E7710c838347Ae178B4a'],
  ['GitLab', 'glpat-xY3vN8qL2mR7tW1kP9sD'],
  ['AWS key id', 'AKIAIOSFODNN7EXAMPLE'],
  ['Google', 'AIzaSyDdI0hCZtE6vySjMm-WEfRq3CPzqKqqsHI'],
  ['Stripe live', 'sk_live_51HqLyjWDarjtT1zdp7dcXYZabc123def456'],
  ['Stripe restricted', 'rk_test_51HqLyjWDarjtT1zdp7dcXYZ'],
  ['Slack bot', 'xoxb-2048-1234567890123-AbCdEfGhIjKlMnOpQrStUvWx'],
  [
    'Slack webhook',
    'https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX',
  ],
  [
    'Discord webhook',
    'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
  ],
  ['npm', 'npm_aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3zA5'],
  ['Hugging Face', 'hf_aBcDeFgHiJkLmNoPqRsTuVwXyZ01234567'],
  ['SendGrid', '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'],
  ['Twilio', 'SK0123456789abcdef0123456789abcdef'],
  ['DigitalOcean', 'dop_v1_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'],
  ['Supabase', 'sbp_0123456789abcdef0123456789abcdef01234567'],
  ['Linear', 'lin_api_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCd'],
  ['age', 'AGE-SECRET-KEY-1QQPQ5Y7H8Z9FMJ6Q5EZRU2DPCHX0HKMZ8RKQ7PAR6K2NHGC3HQ6SSDNVD7X'],
  [
    'JWT',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
  ],
  ['Telegram', '123456789:AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsaw0'],
  ['Groq', 'gsk_aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789aBcDeFgHiJkLmN'],
]

describe('known token formats', () => {
  it.each(SECRETS)('%s', (_, secret) => {
    for (const wrap of [
      (s: string) => s,
      (s: string) => `export TOKEN_VALUE="${s}"`,
      (s: string) => `curl -H "x-key: ${s}" https://api.example.com`,
      (s: string) => `{"value":"${s}"}`,
      (s: string) => `here it is: ${s}.`,
    ]) {
      const { out } = redact(wrap(secret))
      expect(out).not.toContain(secret)
      expect(out).toContain('[redacted')
    }
  })
})

describe('generic shapes', () => {
  it('private key blocks, even cut off', () => {
    const key =
      '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQ\nAAAAMwAAAAtzc2gtZW\n-----END OPENSSH PRIVATE KEY-----'
    expect(redact(`key:\n${key}\ndone`).out).toBe('key:\n[redacted private key]\ndone')
    expect(redact('-----BEGIN RSA PRIVATE KEY-----\nMIIEow').out).toBe('[redacted private key]')
  })

  it('passwords in connection strings, keeping the rest', () => {
    const { out } = redact('DATABASE_URL=postgres://app:s3cr3t-Pa55@db.internal:5432/app')
    expect(out).toBe('DATABASE_URL=postgres://app:[redacted password]@db.internal:5432/app')
  })

  it('assignments to secret-looking names', () => {
    for (const line of [
      'API_KEY=f83b2c9d1e7a',
      'export DB_PASSWORD=Tr0ub4dor&3',
      'client_secret: "9c1e2f7a8b3d4e5f"',
      '"apiKey": "k_83hf8s7dhf"',
      'SESSION_SECRET = lkj3h4kj5h6',
      'auth_token: 77f2a9be41c3',
    ]) {
      expect(redact(line).out, line).toContain('[redacted secret]')
    }
  })

  it('leaves placeholders and code alone', () => {
    for (const line of [
      'API_KEY=your-api-key-here',
      'API_KEY=${API_KEY}',
      'const token = process.env.GITHUB_TOKEN',
      'password: <your password>',
      'SECRET=changeme',
      'token = getToken(req)',
      'apiKey: config.apiKey',
      'PASSWORD=xxxxxxxx',
      'max_tokens: 4096',
      'const tokenCount = 1200',
    ]) {
      expect(redact(line).out, line).toBe(line)
    }
  })

  it('Bearer tokens', () => {
    expect(redact('Authorization: Bearer 8f7a6b5c4d3e2f1a0b9c8d7e').out).toBe(
      'Authorization: Bearer [redacted token]',
    )
  })

  it('emails, but not git remotes or noreply addresses', () => {
    expect(redact('mail maya.okafor@studio-north.dev now').out).toBe('mail [redacted email] now')
    expect(redact('git@github.com:org/repo.git').out).toBe('git@github.com:org/repo.git')
    expect(redact('1234+bot@users.noreply.github.com').out).toBe(
      '1234+bot@users.noreply.github.com',
    )
    expect(redact('a@example.com').out).toBe('a@example.com')
    expect(redact('photo@2x.png').out).toBe('photo@2x.png')
  })

  it('high-entropy strings that match no known format', () => {
    const { out } = redact('token is Xq7Lp2Vn9Rt4Wz8Ks3Md6Hf1Jb5Gc0Ya2')
    expect(out).toBe('token is [redacted possible secret]')
  })
})

describe('things that look random but are not secrets', () => {
  it.each([
    ['git sha', 'commit 9fceb02d0ae598e95dc970b74767f19372d61af8'],
    ['sha256', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['uuid', 'session 0b5c7b2e-3f41-4a9c-9d1e-8f7a6b5c4d3e'],
    [
      'npm integrity',
      'sha512-Vx3bSwa3Sx0Fq1C7S2wqSRS2PA7SuIgcIkFlMlGFd6wYrKaZ1XjHtoBmGKPeyaxiPqNTxY1qeMbwKLt0Kj0g3g==',
    ],
    ['identifier', 'useCallbackRefWithMemoizedSelectorsAndThings'],
    ['path', 'src/components/DashboardSidebarNavigationItemGroup.tsx'],
    ['url', 'https://github.com/whosdrix/showwork/blob/main/src/redact/rules.ts'],
    ['constant', 'MAX_RETRY_ATTEMPTS_BEFORE_CIRCUIT_BREAKER_OPENS'],
    ['base64 words', 'data-testid="primary-navigation-menu-toggle-button"'],
  ])('%s', (_, text) => {
    expect(redact(text).out).toBe(text)
  })
})

describe('home folders and the user name', () => {
  it('collapses home folders on every OS', () => {
    expect(redact('/Users/maya/code/app/src/a.ts').out).toBe('~/code/app/src/a.ts')
    expect(redact('/home/maya/.config/x').out).toBe('~/.config/x')
    expect(redact('C:\\Users\\maya\\code\\app').out).toBe('~\\code\\app')
  })

  it('masks the user name wherever it shows up once it is known', () => {
    const r = new Redactor()
    r.learn(['cwd /Users/maya.okafor/code'])
    expect(r.redact('~/.claude/projects/-Users-maya.okafor-code-app/x.jsonl')).toBe(
      '~/.claude/projects/-~-code-app/x.jsonl',
    )
    expect(r.redact('whoami → maya.okafor')).toBe('whoami → user')
  })

  it('does not mask common names like runner or user', () => {
    const r = new Redactor()
    r.learn(['/home/runner/work', '/home/user/app'])
    expect(r.redact('the user and the runner')).toBe('the user and the runner')
  })

  it('can keep paths', () => {
    expect(redact('/Users/maya/code', { keepPaths: true }).out).toBe('/Users/maya/code')
  })
})

describe('options', () => {
  it('custom literals and patterns', () => {
    const { out } = redact('Acme Corp ticket ACME-1234 for Acme Corp', {
      literals: ['Acme Corp'],
      patterns: [/ACME-\d+/],
    })
    expect(out).toBe('[redacted custom] ticket [redacted custom] for [redacted custom]')
  })

  it('allow list wins', () => {
    const key = 'ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'
    expect(redact(key, { allow: [key] }).out).toBe(key)
  })

  it('kept values from review are left visible', () => {
    const r = new Redactor()
    r.keepValue('maya.okafor@studio-north.dev')
    expect(r.redact('maya.okafor@studio-north.dev')).toBe('maya.okafor@studio-north.dev')
  })

  it('summarises by kind', () => {
    const r = new Redactor()
    r.redact('a@studio-north.dev b@studio-north.dev ghp_A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8')
    expect(r.summary()).toEqual([
      { kind: 'email', count: 2 },
      { kind: 'GitHub token', count: 1 },
    ])
  })
})

describe('leak check', () => {
  it('finds a value in any common encoding', () => {
    const v = 'p@ss"w<or>d&1'
    expect(findLeaks(`x ${v}`, [v])).toEqual([v])
    expect(findLeaks(JSON.stringify({ v }), [v])).toEqual([v])
    expect(findLeaks('p@ss&quot;w&lt;or&gt;d&amp;1', [v])).toEqual([v])
    expect(findLeaks(Buffer.from(v).toString('base64'), [v])).toEqual([v])
    expect(findLeaks(encodeURIComponent(v), [v])).toEqual([v])
    expect(findLeaks('clean', [v])).toEqual([])
  })
})

it('entropy', () => {
  expect(entropy('aaaa')).toBe(0)
  expect(entropy('abcd')).toBe(2)
})
