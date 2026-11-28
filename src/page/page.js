;(() => {
  const data = JSON.parse(document.getElementById('showwork-data').textContent)
  const root = document.documentElement
  const params = new URLSearchParams(location.search)
  const recording = params.has('record')
  const embedded = params.has('embed')
  if (recording) root.dataset.record = ''
  if (embedded) root.dataset.embed = ''
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const still = () => recording || reducedMotion.matches

  const ICONS = {
    terminal: '<path d="m4 5 3.5 3L4 11M9 11.5h3.5"/>',
    read: '<path d="M4 1.8h5.2L12 4.6v9.6H4zM9 1.8v3h3M6.2 8h3.6M6.2 10.6h3.6"/>',
    edit: '<path d="M10.6 2.4 13.6 5.4 5.6 13.4l-3.4.4.4-3.4zM9 4l3 3"/>',
    write: '<path d="M4 1.8h5.2L12 4.6v9.6H4zM9 1.8v3h3M8 7.4v4M6 9.4h4"/>',
    search: '<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3.3 3.3"/>',
    web: '<circle cx="8" cy="8" r="5.8"/><path d="M2.2 8h11.6M8 2.2c-3 3.2-3 8.4 0 11.6M8 2.2c3 3.2 3 8.4 0 11.6"/>',
    todo: '<path d="m2.4 4.2 1.2 1.2 2-2.4M2.4 10.4l1.2 1.2 2-2.4M8.2 4.6h5.4M8.2 10.8h5.4"/>',
    agent:
      '<circle cx="4" cy="3.6" r="1.6"/><circle cx="4" cy="12.4" r="1.6"/><circle cx="12" cy="8" r="1.6"/><path d="M4 5.2v5.6M4 8h6.4"/>',
    tool: '<path d="M6 2v3.4M10 2v3.4M4.2 5.4h7.6v2.2a3.8 3.8 0 0 1-7.6 0zM8 11.4V14"/>',
    branch:
      '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="5.5" r="1.5"/><path d="M4.5 5v6M11.5 7c0 2.5-7 1.5-7 4"/>',
    chevron: '<path d="m6 3.5 4.5 4.5L6 12.5"/>',
    link: '<path d="M6.8 9.2a2.6 2.6 0 0 0 3.7 0l2.2-2.2A2.6 2.6 0 0 0 9 3.3l-.9.9M9.2 6.8a2.6 2.6 0 0 0-3.7 0L3.3 9A2.6 2.6 0 0 0 7 12.7l.9-.9"/>',
    shield:
      '<path d="M8 1.8 13 3.6v4c0 3-2 5.2-5 6.6-3-1.4-5-3.6-5-6.6v-4zM5.8 8l1.6 1.6 2.8-3.2"/>',
    check: '<path d="m3.2 8.4 3 3 6.6-7"/>',
    note: '<path d="M10.6 2.4 13.6 5.4 5.6 13.400l-3.4.4.4-3.400z"/>',
    sun: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.600v1.600M8 12.800v1.600M1.6 8h1.600M12.8 8h1.600M3.5 3.500l1.1 1.100M11.4 11.400l1.1 1.100M12.5 3.500l-1.1 1.100M4.6 11.400l-1.1 1.1"/>',
    moon: '<path d="M13.2 9.600A5.6 5.6 0 0 1 6.4 2.800a5.6 5.6 0 1 0 6.8 6.800z"/>',
    play: '<path d="M5 3.200v9.600L13 8z"/>',
    pause: '<path d="M4.2 3h2.800v10H4.200zM9 3h2.800v10H9z"/>',
  }

  function icon(name, extra = '') {
    const span = document.createElement('span')
    span.innerHTML = `<svg class="ic ${extra}" viewBox="0 0 16 16" aria-hidden="true">${ICONS[name] ?? ICONS.tool}</svg>`
    return span.firstChild
  }

  function h(tag, props, ...kids) {
    const el = document.createElement(tag)
    for (const [key, value] of Object.entries(props ?? {})) {
      if (value == null || value === false) continue
      if (key === 'class') el.className = value
      else if (key === 'html') el.innerHTML = value
      else if (key === 'text') el.textContent = value
      else if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
      else el.setAttribute(key, value === true ? '' : value)
    }
    el.append(...kids.flat().filter((kid) => kid != null && kid !== false))
    return el
  }

  function duration(ms) {
    if (ms < 1000) return `${Math.round(ms)}ms`
    const s = ms / 1000
    if (s < 10) return `${s.toFixed(1)}s`
    if (s < 60) return `${Math.round(s)}s`
    const m = Math.floor(s / 60)
    if (m < 60) return `${m}m ${String(Math.round(s % 60)).padStart(2, '0')}s`
    return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
  }

  function compact(n) {
    if (n < 1000) return String(n)
    if (n < 10_000) return `${(n / 1000).toFixed(1)}k`
    if (n < 1_000_000) return `${Math.round(n / 1000)}k`
    return `${(n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0)}M`
  }

  function clock(ms) {
    const s = Math.floor(ms / 1000)
    const m = Math.floor(s / 60)
    const rest = String(s % 60).padStart(2, '0')
    return m >= 60
      ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${rest}`
      : `${m}:${rest}`
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

  function counts(added, removed) {
    return [
      added > 0 && h('span', { class: 'plus', text: `+${added}` }),
      added > 0 && removed > 0 && ' ',
      removed > 0 && h('span', { class: 'minus', text: `−${removed}` }),
    ]
  }

  // Header

  function renderHeader() {
    const { session, stats, redactions } = data
    const tokensIn = stats.tokens.input + stats.tokens.cacheRead + stats.tokens.cacheWrite
    const started = session.startedAt ? new Date(session.startedAt) : null
    const date =
      started && !Number.isNaN(started.getTime())
        ? started.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })
        : null
    const showActive = stats.durationMs - stats.activeMs > Math.max(5000, stats.durationMs * 0.05)

    const stat = (label, value, sub) =>
      h(
        'div',
        { class: 'stat' },
        h('dt', { text: label }),
        h('dd', { class: 'num', text: value }),
        sub && h('dd', { class: 'sub' }, sub),
      )

    const themeButton = h(
      'button',
      {
        class: 'icon-btn',
        type: 'button',
        'aria-label': 'Switch between light and dark',
        title: 'Switch theme',
        onclick: () => {
          root.dataset.theme = currentTheme() === 'dark' ? 'light' : 'dark'
          themeButton.replaceChildren(icon(currentTheme() === 'dark' ? 'sun' : 'moon'))
        },
      },
      icon(currentTheme() === 'dark' ? 'sun' : 'moon'),
    )

    const brief = [
      plural(stats.prompts, 'prompt'),
      plural(stats.toolCalls, 'tool call'),
      stats.filesChanged > 0 && plural(stats.filesChanged, 'file'),
      duration(stats.durationMs),
    ].filter(Boolean)

    return h(
      'header',
      { class: 'head' },
      h(
        'div',
        { class: 'head-top' },
        h(
          'div',
          { class: 'crumbs' },
          session.project && h('b', { text: session.project }),
          session.project && session.gitBranch && h('span', { class: 'sep', text: '/' }),
          session.gitBranch &&
            h('span', { class: 'branch', title: 'Branch' }, icon('branch'), session.gitBranch),
        ),
        themeButton,
      ),
      h('h1', { class: 'title', text: session.title }),
      h(
        'p',
        { class: 'byline' },
        session.models.length > 0 && h('span', { class: 'mono', text: session.models.join(', ') }),
        date && h('span', {}, h('time', { datetime: session.startedAt, text: date })),
      ),
      h(
        'div',
        { class: 'brief' },
        h('h1', { text: session.title }),
        h('p', { text: brief.join(' · ') }),
      ),
      h(
        'dl',
        { class: 'stats' },
        stat(
          'Duration',
          duration(stats.durationMs),
          showActive && `${duration(stats.activeMs)} active`,
        ),
        stat('Prompts', String(stats.prompts)),
        stat(
          'Tool calls',
          String(stats.toolCalls),
          stats.commands > 0 && plural(stats.commands, 'command'),
        ),
        stat(
          'Files changed',
          String(stats.filesChanged),
          stats.linesAdded + stats.linesRemoved > 0 && counts(stats.linesAdded, stats.linesRemoved),
        ),
        stat('Tokens out', compact(stats.tokens.output), `${compact(tokensIn)} in`),
        stats.subagents > 0 && stat('Subagents', String(stats.subagents)),
      ),
      redactions.length > 0 && renderRedactions(redactions),
    )
  }

  function renderRedactions(redactions) {
    const total = redactions.reduce((sum, r) => sum + r.count, 0)
    return h(
      'details',
      { class: 'removed' },
      h(
        'summary',
        {},
        icon('shield'),
        `${plural(total, 'value')} removed before sharing`,
        icon('chevron', 'chev'),
      ),
      h(
        'ul',
        {},
        redactions.map((r) =>
          h('li', {}, h('span', { class: 'sw-redacted', text: r.kind }), `× ${r.count}`),
        ),
        h('p', {
          text: 'Secrets and personal details were replaced with labels like these. The originals are not in this file.',
        }),
      ),
    )
  }

  function currentTheme() {
    return (
      root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    )
  }

  // Sidebar

  function renderSidebar() {
    const wide = matchMedia('(min-width: 1040px)')
    const groups = new Map()
    for (const file of data.files) {
      const cut = file.path.lastIndexOf('/')
      const dir = cut < 0 ? '' : file.path.slice(0, cut + 1)
      if (!groups.has(dir)) groups.set(dir, [])
      groups.get(dir).push({ ...file, name: file.path.slice(cut + 1) })
    }
    const dirs = [...groups.keys()].sort((a, b) =>
      a === '' ? -1 : b === '' ? 1 : a.localeCompare(b),
    )

    const files = h(
      'details',
      { class: 'side-files', open: wide.matches },
      h(
        'summary',
        {},
        'Files',
        h('span', { class: 'n', text: String(data.files.length) }),
        icon('chevron', 'chev'),
      ),
      h(
        'ul',
        { class: 'tree' },
        dirs.flatMap((dir) => [
          dir && h('li', { class: 'dir', text: dir }),
          ...groups.get(dir).map((file) =>
            h(
              'li',
              {},
              h(
                'a',
                {
                  href: file.steps[0] ? `#${file.steps[0]}` : null,
                  title: `${file.path} (${file.status === 'added' ? 'new file' : 'modified'})`,
                },
                h('span', { class: `dot ${file.status}` }),
                h('span', { class: 'name', text: file.name }),
                h('span', { class: 'cnt' }, counts(file.added, file.removed)),
              ),
            ),
          ),
        ]),
      ),
    )
    wide.addEventListener('change', () => {
      files.open = wide.matches
    })

    const prompts = data.steps.filter((step) => step.kind === 'prompt')
    const outline =
      prompts.length > 1 &&
      h(
        'nav',
        { class: 'outline', 'aria-label': 'Prompts' },
        h('h2', { text: 'Prompts' }),
        h(
          'ol',
          {},
          prompts.map((step) =>
            h(
              'li',
              {},
              h('a', { href: `#${step.id}` }, h('span', { text: plain(step.html, 120) })),
            ),
          ),
        ),
      )

    return h(
      'aside',
      { class: 'side' },
      data.files.length > 0 && h('nav', { 'aria-label': 'Files changed' }, files),
      outline,
    )
  }

  function plain(html, max) {
    const text = (h('div', { html }).textContent ?? '').replace(/\s+/g, ' ').trim()
    return text.length > max ? `${text.slice(0, max - 1)}…` : text
  }

  // Transcript

  let promptCount = 0
  let firstTodos = true

  function renderStep(step, nested) {
    const el = h('div', { class: `step ${step.kind}`, id: step.id })
    el.append(
      h(
        'a',
        {
          class: 'anchor',
          href: `#${step.id}`,
          'aria-label': `Copy link to step ${step.id}`,
          title: 'Copy link',
          'data-copy': true,
        },
        icon('link'),
      ),
    )
    if (step.kind === 'prompt') {
      el.append(
        h(
          'div',
          { class: 'prompt-head' },
          h('span', { text: nested ? 'Task' : `Prompt ${++promptCount}` }),
          !nested && h('time', { text: clock(step.t), title: 'Time since the session started' }),
        ),
        h('div', { class: 'prose', html: step.html }),
      )
    } else if (step.kind === 'text') {
      el.append(h('div', { class: 'prose', html: step.html }))
    } else if (step.kind === 'thinking') {
      el.append(
        h(
          'details',
          { class: 'thinking' },
          h(
            'summary',
            {},
            h('span', { class: 'lead', text: 'Thinking' }),
            h('span', { class: 'peek', text: plain(step.html, 160) }),
          ),
          h('div', { class: 'prose', html: step.html }),
        ),
      )
      el.classList.remove('thinking')
      el.classList.add('text')
    } else if (step.kind === 'event') {
      el.append(h('i'), h('span', { text: step.label }))
    } else {
      renderTool(el, step)
    }
    if (step.noteHtml) {
      el.append(
        h(
          'aside',
          { class: 'note', 'aria-label': 'Note from the author' },
          h('div', { class: 'note-label' }, icon('note'), 'Author’s note'),
          h('div', { class: 'prose', html: step.noteHtml }),
        ),
      )
    }
    return el
  }

  function renderTool(el, step) {
    const diff = step.diff
    const hasBody = Boolean(
      diff || step.todos?.length || step.children?.length || step.inputHtml || step.outputHtml,
    )
    let open = Boolean(diff) || step.isError
    if (step.todos?.length && firstTodos) {
      firstTodos = false
      open = true
    }
    if (step.children?.length) open = step.children.length <= 8
    if (diff) el.classList.add('diff')
    if (step.isError) el.classList.add('error')

    const name = h('span', { class: 'name', title: step.name })
    if (diff) {
      const cut = diff.path.lastIndexOf('/')
      name.append(
        h(
          'bdi',
          {},
          h('span', { class: 'dim', text: diff.path.slice(0, cut + 1) }),
          diff.path.slice(cut + 1),
        ),
      )
    } else {
      name.textContent = step.title
    }

    const row = h(
      hasBody ? 'summary' : 'div',
      { class: 'row' },
      icon(step.icon),
      name,
      diff?.status === 'added' && h('span', { class: 'tag new', text: 'new file' }),
      diff && h('span', { class: 'meta' }, counts(diff.added, diff.removed)),
      !diff &&
        step.meta &&
        h('span', { class: step.isError ? 'tag err' : 'meta', text: step.meta }),
      step.isError && !step.meta && h('span', { class: 'tag err', text: 'failed' }),
      step.children?.length > 0 &&
        h('span', { class: 'meta', text: plural(step.children.length, 'step') }),
      h('span', { class: 'fill' }),
      step.durationMs >= 100 && h('span', { class: 'dur', text: duration(step.durationMs) }),
      hasBody && icon('chevron', 'chev'),
    )
    if (!hasBody) {
      el.append(row)
      return
    }

    const details = h('details', { open }, row)
    // Bodies are built on first open so long sessions stay light.
    let built = false
    const build = () => {
      if (built) return
      built = true
      details.append(renderToolBody(step))
    }
    if (open) build()
    details.addEventListener('toggle', build)
    el.append(details)
  }

  function renderToolBody(step) {
    if (step.children?.length) {
      return h(
        'div',
        { class: 'nested' },
        step.children.map((child) => renderStep(child, true)),
      )
    }
    if (step.diff) return h('div', { class: 'panel' }, renderDiff(step.diff))
    if (step.todos?.length) {
      return h(
        'div',
        { class: 'panel' },
        h(
          'ul',
          { class: 'todos' },
          step.todos.map((todo) =>
            h(
              'li',
              { class: todo.status },
              h('span', { class: 'box' }, icon('check')),
              h('span', { text: todo.text }),
              todo.status === 'in_progress' && h('span', { class: 'state', text: 'in progress' }),
            ),
          ),
        ),
      )
    }
    const isCommand = step.icon === 'terminal'
    const labelled = !isCommand && step.inputHtml && step.outputHtml
    const panel = h('div', { class: 'panel' })
    if (step.inputHtml) {
      panel.append(
        h(
          'div',
          { class: `io in${isCommand ? ' cmd' : ''}` },
          labelled && h('div', { class: 'io-label', text: 'Input' }),
          h('pre', {}, h('code', { html: step.inputHtml })),
        ),
      )
    }
    if (step.outputHtml) {
      const lines = step.outputHtml.split('\n')
      const hidden = Math.min(step.outputHiddenLines ?? 0, lines.length - 1)
      const code = h('code', {
        html: hidden > 0 ? lines.slice(0, -hidden).join('\n') : step.outputHtml,
      })
      const out = h(
        'div',
        { class: 'io out' },
        labelled && h('div', { class: 'io-label', text: 'Output' }),
        h('pre', {}, code),
      )
      if (hidden > 0) {
        const more = h('button', {
          class: 'more',
          type: 'button',
          text: `Show ${plural(hidden, 'more line')}`,
          onclick: () => {
            code.innerHTML = step.outputHtml
            more.remove()
          },
        })
        out.append(more)
      }
      panel.append(out)
    }
    return panel
  }

  const DIFF_FOLD_OVER = 48
  const DIFF_FOLD_TO = 36

  function renderDiff(diff) {
    const isNew = diff.status === 'added'
    const rows = []
    let maxNo = 1
    for (const hunk of diff.hunks) {
      if (!isNew || diff.hunks.length > 1) rows.push(h('div', { class: 'hunk', text: hunk.header }))
      for (const line of hunk.lines) {
        maxNo = Math.max(maxNo, line.oldNo ?? 0, line.newNo ?? 0)
        rows.push(
          h(
            'div',
            { class: `dl ${line.type}` },
            h(
              'span',
              { class: 'gut' },
              !isNew && h('span', { class: 'no', 'data-n': line.oldNo ?? '' }),
              h('span', { class: 'no', 'data-n': line.newNo ?? '' }),
            ),
            h('span', {
              class: 'sg',
              text: line.type === 'add' ? '+' : line.type === 'del' ? '−' : ' ',
            }),
            h('code', { html: line.html }),
          ),
        )
      }
    }
    const fold = rows.length > DIFF_FOLD_OVER ? rows.splice(DIFF_FOLD_TO) : []
    const inner = h('div', { class: 'lines-in' }, rows)
    const view = h('div', { class: 'lines', style: `--nw:${String(maxNo).length}` }, inner)
    if (fold.length === 0) return view
    const more = h('button', {
      class: 'more',
      type: 'button',
      text: `Show ${plural(fold.length, 'more line')}`,
      onclick: () => {
        inner.append(...fold)
        more.remove()
      },
    })
    return [view, more]
  }

  // Page assembly

  const steps = data.steps
  const stepEls = steps.map((step) => renderStep(step, false))
  const transcript = h('div', { class: 'transcript' }, stepEls)
  const version = data.generator.replace(/^showwork\s*/, '')

  const tickKind = (step) => {
    if (step.kind === 'tool') return step.isError ? 'error' : step.diff ? 'edit' : 'tool'
    return step.kind === 'prompt' || step.kind === 'text' ? step.kind : 'minor'
  }
  const ticks = steps.map((step) => h('span', { class: `tick k-${tickKind(step)}` }))
  const playhead = h('span', { class: 'playhead' })
  const tip = h('span', { class: 'tip', hidden: true })
  const track = h(
    'div',
    {
      class: 'track',
      role: 'slider',
      tabindex: recording ? null : '0',
      'aria-label': 'Timeline',
      'aria-valuemin': '1',
      'aria-valuemax': String(steps.length),
    },
    ticks,
    playhead,
    tip,
  )
  const playButton = h(
    'button',
    { class: 'play', type: 'button', 'aria-label': 'Play replay', title: 'Replay (space)' },
    icon('play'),
  )
  const count = h('span', { class: 'count', 'aria-hidden': 'true' })
  const speedButton = h('button', {
    class: 'pill speed',
    type: 'button',
    title: 'Playback speed',
    'aria-label': 'Playback speed 1x',
    text: '1×',
  })
  const exitButton = h('button', {
    class: 'pill',
    type: 'button',
    text: 'Show all',
    title: 'Leave replay and show everything (Esc)',
    hidden: true,
  })
  const dock = h(
    'div',
    { class: 'dock', role: 'region', 'aria-label': 'Replay' },
    playButton,
    count,
    track,
    speedButton,
    exitButton,
  )

  document.getElementById('app').append(
    h(
      'div',
      { class: 'shell' },
      renderHeader(),
      renderSidebar(),
      h(
        'main',
        { class: 'main' },
        transcript,
        h(
          'footer',
          { class: 'foot' },
          'Made with ',
          h('a', {
            href: 'https://github.com/whosdrix/showwork',
            rel: 'noopener',
            target: '_blank',
            text: 'showwork',
          }),
          version && h('span', { class: 'v', text: version }),
        ),
      ),
    ),
    steps.length > 0 && dock,
  )

  // Replay

  const SPEEDS = [1, 2, 4, 8]
  const last = steps.length - 1
  let mode = 'read'
  let cursor = last
  let playing = false
  let speed = 1
  let run = 0
  let cancelPending = null

  function setCursor(i) {
    cursor = i
    const shown = Math.max(i, 0)
    ticks.forEach((tick, j) => {
      tick.classList.toggle('off', j > i)
    })
    playhead.style.left = `${((shown + 0.5) / steps.length) * 100}%`
    playhead.hidden = i < 0
    count.replaceChildren(
      h('b', { text: String(i + 1).padStart(String(steps.length).length, '0') }),
      ` / ${steps.length}`,
    )
    track.setAttribute('aria-valuenow', String(i + 1))
    track.setAttribute('aria-valuetext', i < 0 ? 'Start' : `Step ${i + 1} of ${steps.length}`)
  }

  function setMode(next) {
    mode = next
    root.dataset.mode = next
    exitButton.hidden = next !== 'replay'
  }

  function setPlaying(next) {
    playing = next
    playButton.replaceChildren(icon(next ? 'pause' : 'play'))
    playButton.setAttribute('aria-label', next ? 'Pause replay' : 'Play replay')
  }

  function stopPending() {
    run++
    cancelPending?.()
    cancelPending = null
  }

  function scrollToStep(i, smooth) {
    const behavior = smooth && !still() ? 'smooth' : 'instant'
    if (i < 0) {
      scrollTo({ top: 0, behavior })
      return
    }
    const rect = stepEls[i].getBoundingClientRect()
    const clearance = dock.offsetHeight + 56
    const top =
      rect.height > innerHeight - clearance - 72
        ? rect.top + scrollY - 72
        : rect.bottom + scrollY - innerHeight + clearance
    scrollTo({ top: Math.max(0, top), behavior })
  }

  function showThrough(i) {
    stepEls.forEach((el, j) => {
      el.hidden = j > i
      el.classList.remove('enter')
    })
    setCursor(i)
  }

  function seek(i) {
    stopPending()
    setPlaying(false)
    const target = Math.max(-1, Math.min(last, Math.trunc(i)))
    setMode('replay')
    showThrough(target)
    scrollToStep(target, false)
  }

  function showAll() {
    stopPending()
    setPlaying(false)
    setMode('read')
    stepEls.forEach((el) => {
      el.hidden = false
    })
    syncToScroll()
  }

  function wait(ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, ms)
      cancelPending = () => {
        clearTimeout(timer)
        resolve()
      }
    })
  }

  // Words fade in over a laid-out block, so the page height never jumps while text appears.
  function typeIn(prose, html, ms) {
    if (reducedMotion.matches || ms < 60) return Promise.resolve()
    const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT)
    const nodes = []
    while (walker.nextNode()) nodes.push(walker.currentNode)
    for (const node of nodes) {
      if (node.parentElement.closest('pre')) continue
      const parts = node.data
        .split(/(\s+)/)
        .map((part) => (part.trim() ? h('span', { class: 'w', text: part }) : part))
      node.replaceWith(...parts)
    }
    const units = [...prose.querySelectorAll('.w, pre')]
    prose.classList.add('typing')
    return new Promise((resolve) => {
      const start = performance.now()
      let shown = 0
      let frame = 0
      const finish = () => {
        cancelAnimationFrame(frame)
        prose.classList.remove('typing')
        prose.innerHTML = html
        resolve()
      }
      const tick = (now) => {
        const upTo = Math.min(units.length, Math.ceil(((now - start) / ms) * units.length))
        while (shown < upTo) units[shown++].classList.add('on')
        if (shown >= units.length) {
          cancelPending = null
          setTimeout(finish, 180)
        } else {
          frame = requestAnimationFrame(tick)
        }
      }
      cancelPending = finish
      frame = requestAnimationFrame(tick)
    })
  }

  const clamp = (n, min, max) => Math.max(min, Math.min(max, n))

  function pacing(step, el) {
    const chars = step.html ? (el.querySelector('.prose')?.textContent.length ?? 0) : 0
    if (step.kind === 'prompt') return { type: clamp(chars * 14, 300, 1600), hold: 700 }
    if (step.kind === 'text')
      return { type: clamp(chars * 7, 250, 2200), hold: clamp(chars * 6, 400, 1800) }
    if (step.kind === 'thinking') return { type: 0, hold: 380 }
    if (step.kind === 'event') return { type: 0, hold: 520 }
    let hold = 240 + Math.min(step.durationMs ?? 0, 4000) * 0.08
    if (step.diff) hold += 500 + Math.min(step.diff.added + step.diff.removed, 40) * 30
    if (step.isError) hold += 900
    if (step.todos && el.querySelector('details')?.open) hold += 500
    if (step.children) hold += 400 + Math.min(step.children.length, 10) * 150
    return { type: 0, hold }
  }

  async function advance() {
    const mine = ++run
    while (cursor < last) {
      const i = cursor + 1
      const step = steps[i]
      const el = stepEls[i]
      el.hidden = false
      if (!still()) {
        el.classList.add('enter')
        el.addEventListener('animationend', () => el.classList.remove('enter'), { once: true })
      }
      setCursor(i)
      scrollToStep(i, true)
      const { type, hold } = pacing(step, el)
      if (type > 0) await typeIn(el.querySelector('.prose'), step.html, type / speed)
      if (mine !== run) return
      await wait(hold / speed)
      if (mine !== run) return
    }
    setPlaying(false)
    setMode('read')
  }

  function play() {
    if (playing || steps.length === 0) return
    if (mode === 'read' || cursor >= last) {
      stopPending()
      setMode('replay')
      showThrough(-1)
      scrollToStep(-1, false)
    }
    setPlaying(true)
    advance()
  }

  function pause() {
    if (!playing) return
    stopPending()
    setPlaying(false)
  }

  function indexAt(clientX) {
    const rect = track.getBoundingClientRect()
    return clamp(Math.floor(((clientX - rect.left) / rect.width) * steps.length), 0, last)
  }

  function goToIndex(i, smooth) {
    if (mode === 'replay') {
      seek(i)
    } else {
      setCursor(i)
      stepEls[i].scrollIntoView({
        block: 'start',
        behavior: smooth && !still() ? 'smooth' : 'instant',
      })
    }
  }

  function describe(i) {
    const step = steps[i]
    if (step.kind === 'tool') return step.title
    if (step.kind === 'event') return step.label
    if (step.kind === 'thinking') return 'Thinking'
    return plain(step.html, 48)
  }

  let scrollQueued = false
  let scrollLock = 0

  function syncToScroll() {
    scrollQueued = false
    if (mode !== 'read' || performance.now() < scrollLock) return
    const line = innerHeight * 0.4
    let lo = 0
    let hi = last
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (stepEls[mid].getBoundingClientRect().top <= line) lo = mid
      else hi = mid - 1
    }
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4
    setCursor(atEnd ? last : lo)
  }

  // Anchors and jumps

  function findStep(hash) {
    const id = decodeURIComponent(hash.replace(/^#/, ''))
    if (!/^s\d+(\.\d+)*$/.test(id)) return null
    const el = document.getElementById(id)
    if (el) return el
    // A nested step that has not been built yet lives inside its closed parent.
    const parent = document.getElementById(id.replace(/\.\d+$/, ''))
    const details = parent?.querySelector(':scope > details')
    if (!details) return null
    details.open = true
    details.dispatchEvent(new Event('toggle'))
    return document.getElementById(id)
  }

  function jumpTo(hash, smooth) {
    const el = findStep(hash)
    if (!el) return false
    if (mode === 'replay') showAll()
    for (
      let up = el.parentElement?.closest('details');
      up;
      up = up.parentElement?.closest('details')
    ) {
      up.open = true
    }
    scrollLock = performance.now() + 900
    const top = stepEls.indexOf(el.closest('.transcript > .step'))
    if (top >= 0) setCursor(top)
    el.scrollIntoView({ block: 'start', behavior: smooth && !still() ? 'smooth' : 'instant' })
    for (const old of document.querySelectorAll('.is-target')) old.classList.remove('is-target')
    void el.offsetWidth
    el.classList.add('is-target')
    return true
  }

  function copyLink(anchor) {
    const url = new URL(location.href)
    url.hash = anchor.getAttribute('href')
    url.search = ''
    history.replaceState(null, '', anchor.getAttribute('href'))
    navigator.clipboard?.writeText(url.href).catch(() => {})
    anchor.classList.add('copied')
    setTimeout(() => anchor.classList.remove('copied'), 1400)
  }

  // Wiring

  playButton.addEventListener('click', () => (playing ? pause() : play()))
  exitButton.addEventListener('click', showAll)
  speedButton.addEventListener('click', () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]
    speedButton.textContent = `${speed}×`
    speedButton.setAttribute('aria-label', `Playback speed ${speed}x`)
  })

  track.addEventListener('pointerdown', (event) => {
    if (recording) return
    track.setPointerCapture(event.pointerId)
    track.classList.add('dragging')
    scrollLock = performance.now() + 600
    goToIndex(indexAt(event.clientX), false)
  })
  track.addEventListener('pointermove', (event) => {
    const i = indexAt(event.clientX)
    if (track.hasPointerCapture(event.pointerId)) {
      scrollLock = performance.now() + 600
      if (i !== cursor) goToIndex(i, false)
    }
    if (event.pointerType === 'mouse' || track.hasPointerCapture(event.pointerId)) {
      tip.textContent = `${i + 1} · ${describe(i)}`
      tip.hidden = false
      const rect = track.getBoundingClientRect()
      const half = tip.offsetWidth / 2
      tip.style.left = `${clamp(event.clientX - rect.left, half - 40, rect.width - half + 40)}px`
    }
  })
  const endDrag = () => {
    track.classList.remove('dragging')
    tip.hidden = true
  }
  track.addEventListener('pointerup', endDrag)
  track.addEventListener('pointercancel', endDrag)
  track.addEventListener('pointerleave', () => {
    if (!track.classList.contains('dragging')) tip.hidden = true
  })

  addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
    const target = event.target
    const typing = target.closest?.('input, textarea, select, [contenteditable]')
    if (typing || steps.length === 0) return
    const onControl = target.closest?.('button, summary')
    if (event.key === ' ' && !onControl) {
      event.preventDefault()
      playing ? pause() : play()
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const next = clamp(
        cursor + (event.key === 'ArrowRight' ? 1 : -1),
        mode === 'replay' ? -1 : 0,
        last,
      )
      if (mode === 'replay') seek(next)
      else {
        scrollLock = performance.now() + 700
        goToIndex(next, true)
      }
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      const edge = event.key === 'Home' ? 0 : last
      if (mode === 'replay') seek(edge)
      else
        scrollTo({
          top: edge === 0 ? 0 : document.documentElement.scrollHeight,
          behavior: 'instant',
        })
    } else if (event.key === 'Escape' && mode === 'replay') {
      showAll()
    }
  })

  addEventListener(
    'scroll',
    () => {
      if (scrollQueued) return
      scrollQueued = true
      requestAnimationFrame(syncToScroll)
    },
    { passive: true },
  )

  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href^="#s"]')
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    if (link.dataset.copy != null) {
      copyLink(link)
      return
    }
    if (jumpTo(link.getAttribute('href'), true)) {
      history.replaceState(null, '', link.getAttribute('href'))
    }
  })

  addEventListener('hashchange', () => jumpTo(location.hash, false))

  // Margin notes sit beside their step. When two noted steps are close
  // together, push the later note down so it starts below the one above.
  const NOTE_GAP = 20
  let notesQueued = false
  function layoutNotes() {
    notesQueued = false
    let floor = Number.NEGATIVE_INFINITY
    for (const note of transcript.querySelectorAll(':scope > .step > .note')) {
      note.style.removeProperty('--note-shift')
      note.classList.remove('nudged')
      if (note.parentElement.hidden || getComputedStyle(note).position !== 'absolute') continue
      const rect = note.getBoundingClientRect()
      const shift = Math.max(0, Math.ceil(floor - rect.top))
      if (shift > 0) {
        note.style.setProperty('--note-shift', `${shift}px`)
        note.classList.add('nudged')
      }
      floor = rect.bottom + shift + NOTE_GAP
    }
  }
  function queueNotes() {
    if (notesQueued) return
    notesQueued = true
    requestAnimationFrame(layoutNotes)
  }
  if (transcript.querySelector('.note')) {
    new ResizeObserver(queueNotes).observe(transcript)
    addEventListener('resize', queueNotes)
    document.fonts?.ready.then(queueNotes)
  }

  setMode('read')
  setCursor(0)
  if (location.hash) requestAnimationFrame(() => jumpTo(location.hash, false))
  else syncToScroll()

  window.showwork = { steps: steps.length, seek, play, pause, ready: true }
})()
