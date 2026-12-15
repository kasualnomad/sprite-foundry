import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import hashes from './lili.json' with { type: 'json' }

const root = new URL('./lili.local/', import.meta.url)
const remote =
  'https://huggingface.co/CharlZKP/LiliPixel-V1-190M-ONNX/resolve/e3c59e863716baba809d75e1a949a4269162e38e/'
await mkdir(new URL('onnx/', root), { recursive: true })
for (const [file, sha] of Object.entries(hashes)) {
  const dest = new URL(file, root)
  let data = await readFile(dest).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  const missing = !data
  if (missing) {
    console.log('Downloading', file)
    const res = await fetch(remote + file)
    if (!res.ok) throw Error('Download failed for ' + file + ' (' + res.status + ')')
    data = Buffer.from(await res.arrayBuffer())
  }
  if (createHash('sha256').update(data).digest('hex') !== sha)
    throw Error('Checksum mismatch for ' + file)
  if (missing) await writeFile(dest, data, { flag: 'wx' })
  console.log('Verified', file)
}
