import { inflateSync } from 'node:zlib'

/**
 * Decodes the 8-bit, non-interlaced RGB/RGBA PNGs that Chromium writes for
 * screenshots. Returns RGBA pixels.
 */
export function decodePng(buf: Buffer): { width: number; height: number; data: Uint8Array } {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG')
  let pos = 8
  let width = 0
  let height = 0
  let colorType = 0
  const idat: Buffer[] = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const body = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = body.readUInt32BE(0)
      height = body.readUInt32BE(4)
      const depth = body[8]
      colorType = body[9] ?? 0
      if (depth !== 8 || (colorType !== 2 && colorType !== 6) || body[12] !== 0) {
        throw new Error('unsupported PNG format')
      }
    } else if (type === 'IDAT') {
      idat.push(body)
    } else if (type === 'IEND') {
      break
    }
    pos += 12 + len
  }
  const bpp = colorType === 6 ? 4 : 3
  const stride = width * bpp
  const raw = inflateSync(Buffer.concat(idat))
  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const src = y * (stride + 1) + 1
    const dst = y * stride
    for (let x = 0; x < stride; x++) {
      const cur = raw[src + x] ?? 0
      const a = x >= bpp ? (pixels[dst + x - bpp] ?? 0) : 0
      const b = y > 0 ? (pixels[dst - stride + x] ?? 0) : 0
      const c = x >= bpp && y > 0 ? (pixels[dst - stride + x - bpp] ?? 0) : 0
      let v = cur
      if (filter === 1) v = cur + a
      else if (filter === 2) v = cur + b
      else if (filter === 3) v = cur + ((a + b) >> 1)
      else if (filter === 4) v = cur + paeth(a, b, c)
      pixels[dst + x] = v & 0xff
    }
  }
  if (bpp === 4) return { width, height, data: new Uint8Array(pixels) }
  const rgba = new Uint8Array(width * height * 4)
  for (let i = 0, j = 0; i < pixels.length; i += 3, j += 4) {
    rgba[j] = pixels[i] ?? 0
    rgba[j + 1] = pixels[i + 1] ?? 0
    rgba[j + 2] = pixels[i + 2] ?? 0
    rgba[j + 3] = 255
  }
  return { width, height, data: rgba }
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}
