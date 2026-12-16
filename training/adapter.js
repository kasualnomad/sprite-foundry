import { randn } from '../models/pixelart.js'
import { width, channels, stride, base } from './features.js'

// Rank two on the 4 x 768 velocity projection. B starts at zero, so the first
// step exactly reproduces the base model. Factors are row-major.
const rank = 2
const size = rank * (width + channels)
const offset = rank * width
export function initialize(seed) {
  const params = new Float64Array(size)
  const a = randn(offset, seed)
  for (let i = 0; i < offset; i++) params[i] = a[i] * 0.02
  return params
}

export function pack(params) {
  return {
    format: 'foundry-output-v1',
    base,
    layer: 'outs.1.weight',
    rank,
    a: Array.from(params.slice(0, offset)),
    b: Array.from(params.slice(offset)),
  }
}

export function delta(adapter) {
  const { format, base: id, layer, rank: r, a, b } = adapter
  if (
    format !== 'foundry-output-v1' ||
    id !== base ||
    layer !== 'outs.1.weight' ||
    r !== rank ||
    !Array.isArray(a) ||
    a.length !== offset ||
    !Array.isArray(b) ||
    b.length !== channels * rank ||
    !a.every(Number.isFinite) ||
    !b.every(Number.isFinite)
  )
    throw Error('Wrong model or invalid adapter')
  const out = new Float32Array(width * channels)
  for (let j = 0; j < channels; j++)
    for (let k = 0; k < width; k++)
      out[j * width + k] = b[2 * j] * a[k] + b[2 * j + 1] * a[width + k]
  if (!out.every(Number.isFinite)) throw Error('Non-finite weight update')
  return out
}

// Loss for one pixel. Its last four values are the residual relative to
// the frozen head, in RGBA order. Gradients accumulate into a mini-batch.
export function loss(data, i, p, g) {
  let u = 0,
    v = 0
  for (let k = 0; k < width; k++) {
    const h = data[i + k]
    u += h * p[k]
    v += h * p[k + width]
  }
  let du = 0,
    dv = 0,
    total = 0
  for (let j = 0; j < channels; j++) {
    const k = offset + 2 * j
    const e = p[k] * u + p[k + 1] * v - data[i + width + j]
    total += e * e
    if (g) {
      g[k] += 2 * e * u
      g[k + 1] += 2 * e * v
      du += 2 * e * p[k]
      dv += 2 * e * p[k + 1]
    }
  }
  if (g)
    for (let k = 0; k < width; k++) {
      g[k] += du * data[i + k]
      g[k + width] += dv * data[i + k]
    }
  return total
}

export function score(data, p) {
  if (!data.length || data.length % stride) throw Error('Invalid feature block')
  let error = 0
  for (let i = 0; i < data.length; i += stride) error += loss(data, i, p)
  const result = error / ((channels * data.length) / stride)
  if (!Number.isFinite(result)) throw Error('Non-finite loss')
  return result
}

export function train(
  data,
  validation,
  { seed = 7919, epochs = 12, lr = 0.001, batch = 256 } = {},
) {
  const p = initialize(seed),
    g = new Float64Array(size)
  const m = new Float64Array(size),
    v = new Float64Array(size)
  const order = Uint32Array.from({ length: data.length / stride }, (_, i) => i * stride)
  let step = 0,
    best = p.slice(),
    checkpoint = 0
  const history = [{ epoch: 0, train: score(data, p), validation: score(validation, p) }]
  for (let epoch = 1; epoch <= epochs; epoch++) {
    for (let i = order.length - 1; i > 0; i--) {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      const j = (seed >>> 0) % (i + 1)
      const t = order[j]
      order[j] = order[i]
      order[i] = t
    }
    for (let i = 0; i < order.length; i += batch) {
      g.fill(0)
      const end = Math.min(i + batch, order.length)
      for (let j = i; j < end; j++) loss(data, order[j], p, g)
      step++
      const rate = lr * (0.55 + 0.45 * Math.cos((Math.PI * (epoch - 1)) / epochs))
      const alpha = (rate * Math.sqrt(1 - 0.999 ** step)) / (1 - 0.9 ** step)
      for (let k = 0; k < size; k++) {
        const grad = g[k] / ((end - i) * channels)
        m[k] = 0.9 * m[k] + 0.1 * grad
        v[k] = 0.999 * v[k] + 0.001 * grad * grad
        p[k] -= (alpha * m[k]) / (Math.sqrt(v[k]) + 1e-8)
      }
    }
    const row = { epoch, train: score(data, p), validation: score(validation, p) }
    history.push(row)
    if (row.validation < history[checkpoint].validation) {
      best = p.slice()
      checkpoint = epoch
    }
  }
  return { history, checkpoint, adapter: pack(best) }
}
