// Encode a small independent review set in memory, without restoring the training cache.
import { readFileSync } from 'node:fs'
import { createCaptionEncoder } from '../../highres.js'

const prompts = JSON.parse(readFileSync(0, 'utf8'))
const encode = await createCaptionEncoder()
for (const text of prompts) {
  const { features, mask } = await encode(text)
  for (const a of [features, mask])
    process.stdout.write(Buffer.from(a.buffer, a.byteOffset, a.byteLength))
}
