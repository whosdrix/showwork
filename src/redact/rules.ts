export interface Rule {
  id: string
  /** Shown in the page and the summary: "GitHub token", "email". */
  label: string
  pattern: RegExp
  /** Capture group holding the secret. The rest of the match stays visible. Default: whole match. */
  group?: number
  /** Return false to skip a match that only looks like a secret. */
  check?: (value: string, match: RegExpExecArray) => boolean
  /** Replacement text. Default: `[redacted <label>]`. */
  replace?: (value: string) => string
}

const PLACEHOLDER =
  /^(?:\$\{?|<|\{\{|%|your[_-]|my[_-]|xxx|\*{3,}|\.{3}|changeme|example|placeholder|dummy|sample|redacted|test[_-]?(?:token|key|secret|password)?$|process\.env|os\.environ|env\.|null$|none$|undefined$|true$|false$|\[redacted)/i

function notPlaceholder(value: string): boolean {
  if (PLACEHOLDER.test(value)) return false
  if (/^(.)\1+$/.test(value)) return false
  return true
}

/** Bits of entropy per character. */
export function entropy(value: string): number {
  const counts = new Map<string, number>()
  for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1)
  let bits = 0
  for (const n of counts.values()) {
    const p = n / value.length
    bits -= p * Math.log2(p)
  }
  return bits
}

function looksRandom(value: string): boolean {
  if (/^[0-9a-f]+$/i.test(value)) return false
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return false
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value) || !/[0-9]/.test(value)) return false
  // camelCase or snake_case words strung together are identifiers, not keys
  const words = value.match(/[A-Z]?[a-z]{3,}/g) ?? []
  if (words.join('').length > value.length * 0.6) return false
  return entropy(value) >= 4.2
}

const SECRET_KEY =
  '[A-Za-z0-9_.-]*(?:secret|token|passw(?:or)?d|passwd|pwd|api[_-]?key|apikey|access[_-]?key|private[_-]?key|auth[_-]?key|client[_-]?secret|credentials?|signing[_-]?key|webhook[_-]?secret|session[_-]?key|dsn)[A-Za-z0-9_.-]*'

/**
 * Ordered: specific token formats first, then generic shapes. Patterns run
 * on text that earlier rules have already masked, so a key found by its
 * prefix is never counted twice.
 */
export const RULES: Rule[] = [
  {
    id: 'private-key',
    label: 'private key',
    pattern:
      /-----BEGIN[A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END[A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----|$)/g,
  },
  { id: 'anthropic', label: 'Anthropic key', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  {
    id: 'openai',
    label: 'OpenAI key',
    pattern: /\bsk-(?:proj-|svcacct-|admin-|None-)?[A-Za-z0-9_-]{20,}(?:T3BlbkFJ[A-Za-z0-9_-]+)?/g,
  },
  {
    id: 'github',
    label: 'GitHub token',
    pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{22,255})\b/g,
  },
  { id: 'gitlab', label: 'GitLab token', pattern: /\bgl(?:pat|dt|ptt|rt)-[A-Za-z0-9_-]{20,}/g },
  { id: 'aws-key-id', label: 'AWS key', pattern: /\b(?:AKIA|ASIA|ABIA|ACCA)[A-Z0-9]{16}\b/g },
  {
    id: 'aws-secret',
    label: 'AWS secret',
    pattern:
      /(aws_?secret_?(?:access_?)?key\S{0,4}\s*[=:]\s*["']?)([A-Za-z0-9/+=]{40})(?![A-Za-z0-9/+=])/gi,
    group: 2,
  },
  { id: 'google', label: 'Google key', pattern: /\bAIza[0-9A-Za-z_-]{35}(?![0-9A-Za-z_-])/g },
  { id: 'google-oauth', label: 'Google token', pattern: /\bya29\.[0-9A-Za-z_-]{20,}/g },
  { id: 'stripe', label: 'Stripe key', pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g },
  { id: 'slack', label: 'Slack token', pattern: /\bxox[abposre]-[A-Za-z0-9-]{10,}/g },
  {
    id: 'slack-webhook',
    label: 'Slack webhook',
    pattern: /https:\/\/hooks\.slack\.com\/(?:services|workflows|triggers)\/[A-Za-z0-9/_-]+/g,
  },
  {
    id: 'discord-webhook',
    label: 'Discord webhook',
    pattern:
      /https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/g,
  },
  { id: 'npm', label: 'npm token', pattern: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { id: 'pypi', label: 'PyPI token', pattern: /\bpypi-AgEIcHlwaS5vcmc[A-Za-z0-9_-]{50,}/g },
  { id: 'huggingface', label: 'Hugging Face token', pattern: /\bhf_[A-Za-z0-9]{34,}\b/g },
  { id: 'groq', label: 'Groq key', pattern: /\bgsk_[A-Za-z0-9]{48,}\b/g },
  { id: 'xai', label: 'xAI key', pattern: /\bxai-[A-Za-z0-9]{70,}\b/g },
  { id: 'replicate', label: 'Replicate token', pattern: /\br8_[A-Za-z0-9]{37}\b/g },
  {
    id: 'sendgrid',
    label: 'SendGrid key',
    pattern: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g,
  },
  { id: 'twilio', label: 'Twilio key', pattern: /\bSK[0-9a-fA-F]{32}\b/g },
  { id: 'mailgun', label: 'Mailgun key', pattern: /\bkey-[0-9a-f]{32}\b/g },
  { id: 'digitalocean', label: 'DigitalOcean token', pattern: /\bdo[opr]_v1_[a-f0-9]{64}\b/g },
  { id: 'shopify', label: 'Shopify token', pattern: /\bshp(?:at|ca|pa|ss)_[a-fA-F0-9]{32}\b/g },
  { id: 'supabase', label: 'Supabase token', pattern: /\bsbp_[a-f0-9]{40}\b/g },
  { id: 'linear', label: 'Linear key', pattern: /\blin_api_[A-Za-z0-9]{40}\b/g },
  { id: 'postman', label: 'Postman key', pattern: /\bPMAK-[a-f0-9]{24}-[a-f0-9]{34}\b/g },
  {
    id: 'doppler',
    label: 'Doppler token',
    pattern: /\bdp\.(?:pt|st|sa|ct|scim)\.[A-Za-z0-9]{40,}/g,
  },
  { id: 'vercel', label: 'Vercel token', pattern: /\b(?:vc[pkiar]|vercel)_[A-Za-z0-9]{24,}\b/g },
  { id: 'telegram', label: 'Telegram token', pattern: /\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b/g },
  { id: 'age', label: 'age key', pattern: /\bAGE-SECRET-KEY-1[0-9A-Z]{50,70}\b/g },
  {
    id: 'jwt',
    label: 'JWT',
    pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  },
  {
    id: 'url-password',
    label: 'password',
    pattern: /\b([a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@'"`]{1,64}:)([^\s@/'"`]{1,128})(@)/gi,
    group: 2,
    check: notPlaceholder,
  },
  {
    id: 'auth-header',
    label: 'token',
    pattern: /\b((?:Bearer|Basic|Token)\s+)([A-Za-z0-9._~+/-]{16,}=*)/g,
    group: 2,
    check: (v) => notPlaceholder(v) && /\d/.test(v),
  },
  {
    id: 'assignment',
    label: 'secret',
    pattern: new RegExp(
      `((?:^|[^A-Za-z0-9_])["']?${SECRET_KEY}["']?\\s*(?::=|=|:)\\s*["'\`]?)([^\\s"'\`,;)}\\]]{6,})`,
      'gim',
    ),
    group: 2,
    check: (value) =>
      notPlaceholder(value) &&
      !/^[a-z]+\(/i.test(value) &&
      !/^(?:[a-z_$][\w$]*\.)+[a-z_$][\w$]*$/i.test(value) &&
      !/^\[redacted/.test(value) &&
      /[0-9]/.test(value) &&
      !/^\d+$/.test(value),
  },
  {
    id: 'email',
    label: 'email',
    pattern: /\b[A-Za-z0-9._%+-]{1,64}@(?:[A-Za-z0-9-]{1,63}\.)+[A-Za-z]{2,24}\b/g,
    check: (value) =>
      !/@(?:example\.(?:com|org|net)|users\.noreply\.github\.com|noreply\.github\.com|anthropic\.com)$/i.test(
        value,
      ) &&
      !/^(?:git|noreply|no-reply)@/i.test(value) &&
      !/\.(?:png|jpe?g|gif|svg|webp|js|ts|css)$/i.test(value),
  },
  {
    id: 'entropy',
    label: 'possible secret',
    pattern: /(?<![A-Za-z0-9+/=_.-])[A-Za-z0-9+_-]{32,256}={0,2}(?![A-Za-z0-9+/=_.-])/g,
    check: (value, m) => {
      const before = m.input.slice(Math.max(0, m.index - 8), m.index)
      if (/sha(?:1|256|384|512)-$/.test(before) || /^sha(?:1|256|384|512)-/.test(value))
        return false
      return looksRandom(value)
    },
  },
]

/** `/Users/maya/...`, `/home/maya/...`, `C:\Users\maya\...` and the folder names Claude Code builds from them. */
export const HOME_PATH =
  /(?:\/Users\/|\/home\/|[A-Za-z]:\\{1,2}Users\\{1,2}|-Users-|-home-)([A-Za-z0-9._][A-Za-z0-9._-]{0,63})/g

export const RESERVED_HOME_NAMES = new Set([
  'shared',
  'runner',
  'user',
  'root',
  'node',
  'ubuntu',
  'public',
  'default',
  'guest',
  'admin',
  'linuxbrew',
  'ec2-user',
  'vscode',
  'codespace',
  'app',
])
