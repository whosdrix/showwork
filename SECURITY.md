# Security

## Reporting a vulnerability

Please do not open a public issue. Use [GitHub's private vulnerability reporting](https://github.com/whosdrix/showwork/security/advisories/new) instead, and you will get a reply within a few days.

A secret that shows up in a page when it should have been removed counts as a vulnerability. Please report it privately, and describe the shape of the value (for example "a Fly.io token in a curl header") instead of sending the real one.

## What showwork does and doesn't do

- It runs locally and never uploads anything. The page it writes makes no network requests.
- Removal is pattern based. It knows the formats of the common API keys, private keys, passwords in URLs, secret-looking assignments, emails, home folders and your user name, and it flags long random strings that match nothing known. A value it finds once is removed everywhere it appears.
- After the page is built, showwork checks that none of the removed values appear in it in any common encoding. If one does, it writes nothing.
- It can't know what your client names or internal hostnames are. Add them with `--redact` or in `.showworkrc.json`, and use `--review` to see the full list before you share.
- Read the page before you post it. showwork lowers the risk, and you still decide what goes public.
