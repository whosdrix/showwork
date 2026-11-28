<h1 align="center">showwork</h1>

<p align="center">
  Share a Claude Code session without sharing your secrets.
</p>

<p align="center">
  <a href="https://github.com/whosdrix/showwork/actions/workflows/ci.yml"><img src="https://github.com/whosdrix/showwork/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/showwork"><img src="https://img.shields.io/npm/v/showwork.svg" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT"></a>
</p>

<p align="center">
  <img src=".github/assets/demo.gif" alt="A Claude Code session replaying step by step: reading files, a failing test, two diffs and a note from the author" width="760">
</p>

<p align="center">
  <a href="https://whosdrix.github.io/showwork/linkpad.html"><b>Open the live example</b></a>
</p>

Pasting a session into a PR or a blog post usually means a wall of logs, or a screenshot of the one good part. showwork turns the session file into a single HTML page you can actually read: your prompts, what the agent said, every command and its output, real diffs, and the numbers at the top. Before any of it is written, API keys, passwords, emails and your home folder are taken out.

```sh
npx showwork            # pick a recent session
npx showwork last       # the newest session started in this folder
```

<p align="center">
  <img src=".github/assets/one-file.png" width="49%" alt="One file. No server.">
  <img src=".github/assets/secrets.png" width="49%" alt="Secrets out before you share.">
  <img src=".github/assets/replay.png" width="49%" alt="Replay it, or just read it.">
  <img src=".github/assets/gif.png" width="49%" alt="A GIF for your README.">
</p>

## What you get

- **One HTML file.** No server, no account, no upload. The page makes no network requests, so it works offline and leaks nothing when someone opens it.
- **Readable first.** Prompts, replies and tool calls each look different. Edits are shown as diffs with line numbers. Long output folds. Subagents nest under the call that started them.
- **The numbers.** Duration, prompts, tool calls, commands, files changed with lines added and removed, and tokens.
- **Replay.** Press play and the session builds up step by step at 1x to 8x, with a timeline you can scrub. Or ignore it and scroll.
- **Links to steps.** Every step has a stable id, so `page.html#s14` opens right at the moment you want to point at.
- **Your notes.** Pin your own commentary to any step. It shows in the margin, clearly yours and not the agent's.
- **GIF and MP4.** `-o demo.gif` records the replay, which is how the GIF at the top of this page was made.
- Light and dark, phone-friendly, and an `?embed` mode for iframes.

## What gets removed

Everything below is masked before the page is built, in prompts, replies, commands, output, diffs, file paths and notes:

| | |
|---|---|
| API keys and tokens | Anthropic, OpenAI, GitHub, GitLab, AWS, Google, Stripe, Slack, npm, PyPI, Hugging Face, SendGrid, Twilio, DigitalOcean, Supabase, Linear, Vercel, Telegram, Groq, xAI and more |
| Credentials | private key blocks, passwords in connection strings, `Bearer` tokens, JWTs, and values assigned to names like `API_KEY`, `DB_PASSWORD` or `client_secret` |
| Things that look random | long strings with high entropy that match no known format |
| You | email addresses, home folders (`/Users/you` becomes `~`) and your user name wherever else it shows up |

Two things make this safer than a list of patterns:

1. **Found once, removed everywhere.** If a password is spotted in `postgres://app:hunter2@db`, it is also removed from the later line where the agent says "the password hunter2 is weak", even though nothing about that line looks secret.
2. **The page is checked after it is built.** showwork searches the finished HTML for every value it removed, raw, JSON-escaped, HTML-escaped, URL-encoded and base64. If any of them is still there, it stops and writes nothing.

It can't know your client's name or your internal hostnames. Add those yourself:

```sh
showwork last --redact "Acme Corp" --redact-regex "/ACME-\d+/"
```

and see everything before it's written:

```sh
showwork last --review   # check or uncheck each finding
showwork scan last       # just list what would be removed
```

It still lowers the risk, it doesn't remove it. Read the page before you post it.

## Notes

Write a Markdown file next to the session, named like the session with `.notes.md` (or pass `--notes`). Each heading names a step id, which you can copy from the page:

```md
## s9
Found it from the test output alone: the TTL was added to a millisecond clock as if it were seconds.

## s10
Worth noticing: it printed only the key names in `.env`, never the token itself.
```

## Usage

```
showwork                      pick a recent session
showwork <session>            a .jsonl path, a session id (or its start), or "last"
showwork <session> -o out.gif record the replay as a GIF (or .mp4)
showwork list                 recent sessions
showwork scan <session>       show what would be removed, write nothing
```

| Option | |
|---|---|
| `-o, --out <file>` | where to write. `.html` by default, `.gif` or `.mp4` to record |
| `--notes <file>` | Markdown notes pinned to steps |
| `--title <text>` | page title, instead of the first line of your first prompt |
| `--thinking` | include thinking blocks, hidden by default |
| `--theme <mode>` | `auto`, `light` or `dark` |
| `--review` | choose what to remove before writing |
| `--redact <text>` | always remove this text, repeatable |
| `--redact-regex <re>` | always remove matches, repeatable |
| `--allow <text>` | never remove this text, repeatable |
| `--keep-paths` | keep home folders and your user name |
| `--keep-emails` | keep email addresses |
| `--open` | open the page when done |
| `--width`, `--height`, `--speed` | recording size (default 1000×640) and speed |

Settings you always want go in `.showworkrc.json` in the project, or `~/.config/showwork/config.json` for all of them:

```json
{
  "redact": ["Acme Corp", "acme-internal.net"],
  "redactPatterns": ["/ACME-\\d+/"],
  "allow": ["pk_test_TYooMQauvdEDq54NiTphI7jx"],
  "theme": "dark"
}
```

## Install

```sh
npm install -g showwork
```

Or use `npx showwork`. You need Node 22 or newer. showwork reads sessions from `~/.claude/projects` (or `$CLAUDE_CONFIG_DIR/projects`).

Recording a GIF or MP4 also needs `playwright-core` and a Chrome, Chromium or Edge that's already installed. MP4 needs `ffmpeg` too.

```sh
npm install -g playwright-core
showwork last -o demo.gif
```

If your browser lives somewhere unusual, point `SHOWWORK_CHROME` at it.

## Embedding

Host the page anywhere static (GitHub Pages, a gist preview, your blog's assets) and embed it with `?embed`, which drops the sidebar and keeps the header small:

```html
<iframe src="/sessions/rate-limit.html?embed" width="100%" height="640" loading="lazy"></iframe>
```

## License

MIT
