import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Step } from './types.js'

export interface RecordOptions {
  out: string
  width: number
  height: number
  /** Playback speed. 1 is the pace of the page's own replay. */
  speed: number
  theme?: 'light' | 'dark'
  log?: (msg: string) => void
}

const CHROME_PATHS = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/opt/pw-browsers/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
]

export function findChrome(): string | undefined {
  const fromEnv = process.env.SHOWWORK_CHROME ?? process.env.CHROME_PATH
  if (fromEnv && existsSync(fromEnv)) return fromEnv
  return CHROME_PATHS.find((p) => existsSync(p))
}

/** How long a step stays on screen, in ms, before the next one appears. */
export function holdFor(step: Step | undefined): number {
  if (!step) return 600
  switch (step.kind) {
    case 'prompt':
    case 'text': {
      const words = step.html
        .replace(/<[^>]+>/g, ' ')
        .split(/\s+/)
        .filter(Boolean).length
      return Math.min(4500, 900 + words * 45)
    }
    case 'thinking':
      return 900
    case 'event':
      return 700
    case 'tool':
      return step.diff ? 1800 : step.isError ? 1400 : 650
  }
}

type PlaywrightCore = {
  chromium: {
    launch(opts: { executablePath?: string; headless: boolean; args?: string[] }): Promise<{
      newPage(opts: unknown): Promise<{
        goto(url: string): Promise<unknown>
        waitForFunction(fn: string): Promise<unknown>
        evaluate<T>(fn: string): Promise<T>
        screenshot(opts: { type: 'png' }): Promise<Buffer>
      }>
      close(): Promise<void>
    }>
  }
}

async function loadPlaywright(): Promise<PlaywrightCore> {
  for (const name of ['playwright-core', 'playwright']) {
    try {
      return (await import(name)) as PlaywrightCore
    } catch {}
  }
  throw new Error(
    'Recording needs playwright-core. Install it next to showwork:\n\n  npm i -g playwright-core\n\nor run with npx -p playwright-core -p showwork showwork …',
  )
}

export async function record(html: string, steps: Step[], opts: RecordOptions): Promise<void> {
  const log = opts.log ?? (() => {})
  const pw = await loadPlaywright()
  const executablePath = findChrome()
  if (!executablePath) {
    throw new Error('No Chrome or Chromium found. Set SHOWWORK_CHROME to the browser binary.')
  }
  const page_file = join(tmpdir(), `showwork-${process.pid}-${Date.now()}.html`)
  writeFileSync(page_file, html)

  const isVideo = /\.(mp4|webm|mov)$/i.test(opts.out)
  const browser = await pw.chromium.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox'],
  })
  try {
    const page = await browser.newPage({
      viewport: { width: opts.width, height: opts.height },
      deviceScaleFactor: isVideo ? 2 : 1,
      colorScheme: opts.theme ?? 'dark',
    })
    await page.goto(`file://${page_file}?record`)
    await page.waitForFunction('window.showwork && window.showwork.ready')
    const total = await page.evaluate<number>('window.showwork.steps')

    const frames: { png: Buffer; ms: number }[] = []
    const intro = await page.screenshot({ type: 'png' })
    frames.push({ png: intro, ms: 1200 })
    for (let i = 0; i < total; i++) {
      await page.evaluate(`window.showwork.seek(${i})`)
      await page.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
      const png = await page.screenshot({ type: 'png' })
      const last = i === total - 1
      frames.push({ png, ms: last ? 3000 : holdFor(steps[i]) / opts.speed })
      log(`frame ${i + 1}/${total}`)
    }
    if (isVideo) await encodeVideo(frames, opts.out)
    else await encodeGif(frames, opts)
  } finally {
    await browser.close()
  }
}

async function encodeGif(frames: { png: Buffer; ms: number }[], opts: RecordOptions) {
  const mod = (await import('gifenc')) as { default?: GifEnc } & GifEnc
  const { GIFEncoder, quantize, applyPalette } = mod.default ?? mod
  const { decodePng } = await import('./png.js')
  const gif = GIFEncoder()
  for (const frame of frames) {
    const { data, width, height } = decodePng(frame.png)
    const palette = quantize(data, 256, { format: 'rgb565' })
    const index = applyPalette(data, palette, 'rgb565')
    gif.writeFrame(index, width, height, { palette, delay: Math.round(frame.ms) })
  }
  gif.finish()
  writeFileSync(opts.out, gif.bytes())
}

interface GifEnc {
  GIFEncoder(): {
    writeFrame(
      index: Uint8Array,
      w: number,
      h: number,
      o: { palette: number[][]; delay: number },
    ): void
    finish(): void
    bytes(): Uint8Array
  }
  quantize(data: Uint8Array, max: number, o: { format: string }): number[][]
  applyPalette(data: Uint8Array, palette: number[][], format: string): Uint8Array
}

/** Feeds the frames to ffmpeg as a concat list, so each one keeps its own duration. */
async function encodeVideo(frames: { png: Buffer; ms: number }[], out: string) {
  const dir = join(tmpdir(), `showwork-frames-${process.pid}-${Date.now()}`)
  const { mkdirSync, rmSync } = await import('node:fs')
  mkdirSync(dir, { recursive: true })
  const list: string[] = []
  frames.forEach((f, i) => {
    const name = join(dir, `${String(i).padStart(5, '0')}.png`)
    writeFileSync(name, f.png)
    list.push(`file '${name}'`, `duration ${(f.ms / 1000).toFixed(3)}`)
  })
  // ffmpeg ignores the last duration unless the last file is listed again.
  list.push(list[list.length - 2] ?? '')
  writeFileSync(join(dir, 'list.txt'), list.join('\n'))
  const args = [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    join(dir, 'list.txt'),
    '-vf',
    'fps=30,format=yuv420p,scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:v',
    'libx264',
    '-crf',
    '20',
    '-movflags',
    '+faststart',
    out,
  ]
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] })
      let err = ''
      child.stderr.on('data', (d) => {
        err += d
      })
      child.on('error', () =>
        reject(new Error('Video export needs ffmpeg on your PATH. GIF export works without it.')),
      )
      child.on('close', (code) =>
        code === 0 ? resolve() : reject(new Error(`ffmpeg failed:\n${err.slice(-800)}`)),
      )
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
