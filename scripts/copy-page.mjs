import { cpSync } from 'node:fs'

cpSync('src/page', 'dist/page', { recursive: true })
