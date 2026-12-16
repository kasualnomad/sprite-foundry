import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { appDir, models } from '../paths.js'
import large from './lili.json' with { type: 'json' }
import small from './small.json' with { type: 'json' }
const remote = {
  small:
    'https://huggingface.co/Hypersniper/pixel-sprite-diffusion/resolve/3a672780f7ff85204e6c402c3ac6ae4e35c39136/onnx/',
  large:
    'https://huggingface.co/CharlZKP/LiliPixel-V1-190M-ONNX/resolve/e3c59e863716baba809d75e1a949a4269162e38e/',
}
function files(key) {
  if (!['small', 'large'].includes(key)) throw Error('Choose small or large')
  return Object.entries(key === 'large' ? large : small).map(([name, sha]) => {
    const bundled = key === 'small' && !name.endsWith('.onnx')
    const path =
      key === 'large'
        ? join(models, 'lili.local', name)
        : bundled
          ? join(appDir, 'models', name)
          : join(models, name)
    return { name, sha, path, bundled }
  })
}
export function modelStatus() {
  return Object.fromEntries(
    Object.keys(remote).map((k) => [k, files(k).every((f) => existsSync(f.path))]),
  )
}
const jobs = new Map()
export async function install(key, report = () => {}) {
  if (jobs.has(key)) return jobs.get(key)
  const task = download(key, report)
  jobs.set(key, task)
  try {
    return await task
  } finally {
    jobs.delete(key)
  }
}
async function download(key, report) {
  for (const { path, name, sha, bundled } of files(key)) {
    let bytes = await readFile(path).catch((e) => {
      if (e.code !== 'ENOENT' || bundled) throw e
    })
    const missing = !bytes
    if (missing) {
      report('Downloading ' + name)
      const response = await fetch(remote[key] + name)
      if (!response.ok) throw Error('Download failed for ' + name + ' (' + response.status + ')')
      bytes = Buffer.from(await response.arrayBuffer())
    }
    if (createHash('sha256').update(bytes).digest('hex') !== sha)
      throw Error('Checksum mismatch for ' + name)
    if (missing) {
      await mkdir(dirname(path), { recursive: true })
      const tmp = path + '.' + randomUUID() + '.part'
      try {
        await writeFile(tmp, bytes, { flag: 'wx' })
        await rename(tmp, path)
      } finally {
        await unlink(tmp).catch(() => {})
      }
    }
    report('Verified ' + name)
  }
  return modelStatus()
}
