# Contributing

Thanks for helping. The most useful bug report is a few lines of a session file that render wrong. Please strip anything private from it first, or run it through `showwork scan` to see what's in there.

## Setup

```sh
git clone https://github.com/whosdrix/showwork
cd showwork
npm install
npm test
```

Run the CLI from source with `npm run dev -- <session>`. The example session in `examples/linkpad` is a good one to start with.

## Where things live

- `src/sources`: reading session files into plain steps
- `src/present.ts`: deciding what each tool call shows (title, command, output, diff)
- `src/redact`: the rules for what gets removed, and the leak check
- `src/render`: highlighting, Markdown and the final HTML
- `src/page`: the replay page itself, plain HTML, CSS and JS with no build step

## Redaction changes

Every new rule needs a test in `test/redact.test.ts` showing what it catches, and a case for something similar it must leave alone. Rules that catch too much get turned off by people, which is worse than a missing rule.

## Before opening a pull request

```sh
npm run lint
npm run typecheck
npm test
```

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`), because releases and the changelog are generated from them.
