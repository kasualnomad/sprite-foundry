import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createDenoiser } from '../highres.js'
import { randn } from '../models/pixelart.js'
import hashes from '../models/lili.json' with { type: 'json' }
import { sha, root } from './data.js'

export const width = 768,
  channels = 4,
  stride = width + channels
export const times = [0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.92, 0.97]
const samples = 128
export const detailNoise = 0.5
const noiseSeed = (row, i) => parseInt(sha(row.digest + '-' + i).slice(0, 8), 16)
export const base = sha(JSON.stringify(hashes))
// Uniform sampling without replacement on the 1024 pixel grid.
function indices(seed) {
  const indices = Uint16Array.from({ length: 1024 }, (_, i) => i)
  for (let i = 0; i < samples; i++) {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    const j = i + ((seed >>> 0) % (1024 - i))
    const x = indices[j]
    indices[j] = indices[i]
    indices[i] = x
  }
  return indices.subarray(0, samples)
}

export function flow(pixels, noise, t) {
  const input = new Float32Array(pixels.length),
    target = new Float32Array(pixels.length)
  for (let i = 0; i < input.length; i++) {
    const clean = pixels[i] / 127.5 - 1
    input[i] = (1 - t) * clean + t * noise[i]
    target[i] = noise[i] - clean
  }
  return { input, target }
}

// Cache the hidden state and the velocity error the adapter needs to correct.
// The conditional run learns from single branches with caption dropout.
// Other runs learn from the sampler's combined features (guidance 3).
export async function examples(row, folder = root, conditional = false) {
  const id = sha(
    JSON.stringify([
      base,
      conditional ? 'conditional-v1' : 'v1',
      times,
      samples,
      row.prompt,
      row.digest,
    ]),
  )
  const dir = join(folder, 'features')
  const path = join(dir, id + '.f32')
  const count = times.length * samples * stride
  if (existsSync(path)) {
    const bytes = readFileSync(path)
    if (bytes.length !== count * 4) throw Error('Truncated training cache: ' + path)
    return new Float32Array(bytes.buffer, bytes.byteOffset, count)
  }
  const block = new Float32Array(count)
  const model = await createDenoiser({ size: 32, prompt: row.prompt })
  let offset = 0
  for (const [i, t] of times.entries()) {
    const seed = noiseSeed(row, i)
    const { input, target } = flow(row.pixels, randn(4096, seed), t)
    const cfg = conditional ? (seed % 10 === 0 ? 0 : 1) : 3
    const h = await model.features(input, t, cfg)
    for (const token of indices(seed)) {
      const start = token * width
      block.set(h.subarray(start, start + width), offset)
      offset += width
      for (let j = 0; j < channels; j++) {
        let prediction = model.bias[j]
        for (let k = 0; k < width; k++) prediction += model.out[j * width + k] * h[start + k]
        block[offset++] = target[token * 4 + j] - prediction
      }
    }
  }
  if (!block.every(Number.isFinite)) throw Error('Invalid training example')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path, block)
  return block
}

// Restrict the color experiment to visible pixels at low noise. A zero
// alpha target leaves its initially zero B row frozen throughout fitting.
export function colorExamples(row, block) {
  const out = new Float32Array(block.length)
  let n = 0
  for (const [i, t] of times.entries()) {
    if (t > detailNoise) continue
    for (const [k, pixel] of indices(noiseSeed(row, i)).entries()) {
      if (!row.pixels[4 * pixel + 3]) continue
      const start = (i * samples + k) * stride
      out.set(block.subarray(start, start + stride - 1), n)
      n += stride
    }
  }
  return out.subarray(0, n)
}

export async function collect(rows, split, mode = 'full', folder = root) {
  const chosen = rows.filter((r) => r.split === split)
  if (!chosen.length) throw Error('Empty split')
  const data = new Float32Array(chosen.length * times.length * samples * stride)
  let cursor = 0
  for (const [i, row] of chosen.entries()) {
    const arr = await examples(row, folder, mode === 'conditional')
    const batch = mode === 'detail' ? colorExamples(row, arr) : arr
    data.set(batch, cursor)
    cursor += batch.length
    if ((i + 1) % 10 === 0 || i === chosen.length - 1) console.log(split, i + 1, '/', chosen.length)
  }
  return data.subarray(0, cursor)
}
