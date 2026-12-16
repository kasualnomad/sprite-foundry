// Use the installed text encoder and the same tokenization as the editor.
import { createCaptionEncoder, createDenoiser } from '../../highres.js'
import { randn } from '../../models/pixelart.js'
import { createHash } from 'node:crypto'
import { writeFileSync, readFileSync, openSync, writeSync, closeSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const folder = process.argv[2] || fileURLToPath(new URL('../gpu.local/', import.meta.url))
const path = (name) => join(folder, process.argv[2] ? 'cache' : '', name)
const file = readFileSync(join(folder, 'workload.json'))
const rows = JSON.parse(file)
const start = performance.now()
const toBytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
const encode = await createCaptionEncoder()
const fd = openSync(path('captions.f32'), process.argv[2] ? 'wx' : 'w')
try {
  for (const [i, row] of rows.entries()) {
    const { features, mask } = await encode(row.prompt)
    for (const data of [features, mask])
      if (writeSync(fd, toBytes(data)) !== data.byteLength) throw Error('Short write')
    if ((i + 1) % 100 === 0) console.log('Encoded', i + 1)
  }
} finally {
  closeSync(fd)
}
const seconds = (performance.now() - start) / 1000
writeFileSync(
  path('captions.json'),
  JSON.stringify({
    seconds,
    sha256: createHash('sha256').update(file).digest('hex'),
  }),
)
console.log('Captions', rows.length, 'seconds', seconds)
// Compare the unmodified PyTorch port to our existing sampler at one timestep.
const d = await createDenoiser({ size: 32, prompt: rows[0].prompt })
const noise = randn(4096, 1521)
const hidden = await d.features(noise, 0.45, 1)
const output = Float32Array.from(noise, (_, i) => {
  const j = i % 4
  const off = Math.floor(i / 4) * 768
  let v = d.bias[j]
  for (let k = 0; k < 768; k++) v += d.out[j * 768 + k] * hidden[off + k]
  return v
})
writeFileSync(path('parity.f32'), Buffer.concat([toBytes(noise), toBytes(output)]))
console.log('Reference pass ready')
