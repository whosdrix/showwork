import { deflateSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { decodePng } from '../src/png.js'

function crcless(type: string, body: Buffer) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(body.length)
  return Buffer.concat([len, Buffer.from(type, 'ascii'), body, Buffer.alloc(4)])
}

it('decodes filtered RGB rows', () => {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(2, 0)
  ihdr.writeUInt32BE(2, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  // row 0: filter 0 (none); row 1: filter 2 (up), adding 1 to each byte above
  const raw = Buffer.from([0, 10, 20, 30, 40, 50, 60, 2, 1, 1, 1, 1, 1, 1])
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    crcless('IHDR', ihdr),
    crcless('IDAT', deflateSync(raw)),
    crcless('IEND', Buffer.alloc(0)),
  ])
  const { width, height, data } = decodePng(png)
  expect([width, height]).toEqual([2, 2])
  expect([...data]).toEqual([10, 20, 30, 255, 40, 50, 60, 255, 11, 21, 31, 255, 41, 51, 61, 255])
})
