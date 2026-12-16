// Local ONNX inference for the 32 and 64 pixel LiliPixel transformer.
// The external weights stay on disk and are installed only on request.
import hashes from './models/lili.json' with { type: 'json' }
import { Tokenizer } from '@huggingface/tokenizers'
import * as ort from 'onnxruntime-node'
import { readFileSync, openSync, readSync, closeSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { models } from './paths.js'
import { randn } from './models/pixelart.js'

const file = (name) => join(models, 'lili.local', name)
const json = (name) => JSON.parse(readFileSync(file(name), 'utf8'))
const float = (data, shape) => new ort.Tensor('float32', data, shape)
const long = (data, shape) => new ort.Tensor('int64', BigInt64Array.from(data, BigInt), shape)
function doubled(data, shape) {
  const both = new Float32Array(2 * data.length)
  both.set(data)
  both.set(data, data.length)
  return float(both, [2, ...shape])
}

export function installed() {
  return Object.keys(hashes).every((f) => existsSync(file(f)))
}
async function init(textOnly = false) {
  if (!installed()) throw Error('Install the optional 32/64 px model with npm run models:large.')
  if (typeof Float16Array === 'undefined') throw Error('Large sprites require Node.js 24 or newer.')
  const tokenizer = new Tokenizer(json('tokenizer.json'), json('tokenizer_config.json'))
  const { tensors } = json('patch_io.json')
  const bytes = readFileSync(file('patch_io.bin'))
  const weights = (name) => {
    const { offset, shape } = tensors[name]
    return new Float32Array(
      bytes.buffer,
      bytes.byteOffset + 4 * offset,
      shape.reduce((a, b) => a * b, 1),
    )
  }
  const session = (name, ep = 'cpu') =>
    ort.InferenceSession.create(file('onnx/' + name + '_f32.onnx'), {
      executionProviders: [ep],
      intraOpNumThreads: 6,
      interOpNumThreads: 1,
      logSeverityLevel: 3,
      ...(ep === 'dml' ? { enableMemPattern: false, executionMode: 'sequential' } : {}),
    })
  const encoder = await session('text_encoder')
  if (textOnly) return { tokenizer, encoder }
  const device = process.env.FOUNDRY_DEVICE ?? (process.platform === 'win32' ? 'dml' : 'cpu')
  let model
  try {
    model = await session('dit', device === 'dml' ? 'dml' : 'cpu')
  } catch (e) {
    if (device !== 'dml' || process.env.FOUNDRY_DEVICE) throw e
    model = await session('dit')
  }
  return { tokenizer, encoder, model, weights }
}

async function encode({ tokenizer, encoder }, prompt) {
  const ids = tokenizer.encode(prompt, { add_special_tokens: false }).ids.slice(0, 96)
  const mask = new Float32Array(96)
  mask.fill(1, 0, ids.length)
  const values = new Float32Array(96 * 1024)
  // Look up just the needed embedding rows instead of keeping a 311 MB copy in memory.
  const row = new Float16Array(1024)
  const fd = openSync(file('onnx/embed_tokens.f16'), 'r')
  try {
    for (let i = 0; i < 96; i++) {
      if (i > ids.length) {
        values.copyWithin(i * 1024, (i - 1) * 1024, i * 1024)
        continue
      }
      const offset = (ids[i] ?? 151643) * row.byteLength
      if (readSync(fd, new Uint8Array(row.buffer), 0, row.byteLength, offset) !== row.byteLength)
        throw Error('Incomplete token table')
      values.set(row, i * 1024)
    }
  } finally {
    closeSync(fd)
  }
  const { feats } = await encoder.run({
    inputs_embeds: float(values, [1, 96, 1024]),
    attention_mask: long(mask, [1, 96]),
  })
  return {
    txt_feats: doubled(feats.data, [96, 2048]),
    txt_mask: doubled(mask, [96]),
    drop: float([0, 1], [2]),
  }
}

// Offline training can cache captions without loading the image transformer.
export async function createCaptionEncoder() {
  const runtime = await init(true)
  return async (prompt) => {
    const { txt_feats, txt_mask } = await encode(runtime, prompt + ', transparent background')
    return { features: txt_feats.data.slice(0, 96 * 2048), mask: txt_mask.data.slice(0, 96) }
  }
}

function positions(p) {
  // Both sizes use 1024 tokens. 64px packs 2x2 pixels per token, in channel-first order.
  const cos = new Float32Array(1120 * 48),
    sin = new Float32Array(cos.length)
  for (let token = 0; token < 1120; token++) {
    const i = token - 96
    const y = i < 0 ? -token - 1 : Math.floor(i / 32) * p + (p - 1) / 2
    const x = i < 0 ? 0 : (i % 32) * p + (p - 1) / 2
    for (let k = 0; k < 48; k++) {
      const angle = (k % 24 < 12 ? y : x) * 10000 ** (-(k % 12) / 12)
      cos[token * 48 + k] = Math.cos(angle)
      sin[token * 48 + k] = Math.sin(angle)
    }
  }
  return {
    rope_cos: float(cos, [1120, 48]),
    rope_sin: float(sin, [1120, 48]),
    res_idx: long([p], [1]),
  }
}

function geometry(n) {
  const p = n / 32,
    d = p * p * 4
  const order = new Uint16Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const y = Math.floor(i / n),
      x = i % n
    const token = Math.floor(y / p) * 32 + Math.floor(x / p)
    for (let c = 0; c < 4; c++) order[4 * i + c] = token * d + c * p * p + (y % p) * p + (x % p)
  }
  return { p, d, order }
}

let engine

// One frozen transformer pass. The source-only training experiment uses the
// very same input projection, prompt encoder and guidance as the sampler.
export async function createDenoiser({ size, prompt, transparent, signal }) {
  if (size !== 32 && size !== 64) throw Error('Use 32 or 64 pixels')
  const { p, d, order } = geometry(size)
  engine ??= init().catch((e) => {
    engine = null
    throw e
  })
  const runtime = await engine
  signal?.throwIfAborted()
  const { model, weights } = runtime
  const caption =
    size === 32
      ? prompt + ', transparent background'
      : transparent
        ? prompt + ', centered pixel art sprite on white background'
        : prompt
  const inputs = { ...(await encode(runtime, caption)), ...positions(p) }
  const project = weights('x_projs.' + p + '.weight'),
    out = weights('outs.' + p + '.weight'),
    bias = weights('outs.' + p + '.bias')
  const img = new Float32Array(1024 * 768)
  async function features(x, t, cfg = 3) {
    for (let i = 0; i < 1024; i++) {
      for (let h = 0; h < 768; h++) {
        let v = 0
        for (let j = 0; j < d; j++) v += x[i * d + j] * project[h * d + j]
        img[i * 768 + h] = v
      }
    }
    const result = await model.run({
      ...inputs,
      img_emb: doubled(img, [1024, 768]),
      t: float([t, t], [2]),
    })
    const h = result.h.data
    for (let i = 0; i < img.length; i++) img[i] = cfg * h[i] + (1 - cfg) * h[i + img.length]
    result.h.dispose()
    return img
  }
  // Do not expose writable views of the installed weights to callers.
  return { d, order, features, out: out.slice(), bias: bias.slice() }
}

export async function highres(
  {
    size,
    prompt,
    seed,
    transparent,
    steps = size === 64 ? 40 : 24,
    initial,
    strength = 0.5,
    progress = () => {},
    signal,
  },
  { outputDelta, maxNoise = 1 } = {},
) {
  const { d, order, features, out, bias } = await createDenoiser({
    size,
    prompt,
    transparent,
    signal,
  })
  let adapted
  if (outputDelta !== undefined) {
    if (
      size !== 32 ||
      !(maxNoise > 0 && maxNoise <= 1) ||
      !(outputDelta instanceof Float32Array) ||
      outputDelta.length !== out.length ||
      !outputDelta.every(Number.isFinite)
    )
      throw Error('Expected a 4 by 768 output update for a 32 px model')
    adapted = out.map((w, i) => w + outputDelta[i])
  }
  const x = randn(4 * size * size, seed)
  const start = initial ? strength : 1
  if (initial)
    for (let k = 0; k < x.length; k++)
      x[order[k]] = start * x[order[k]] + (1 - start) * (initial[k] / 127.5 - 1)
  const count = Math.max(2, Math.ceil(steps * start))
  for (let step = 0; step < count; step++) {
    signal?.throwIfAborted()
    const t = start * (1 - step / count)
    const img = await features(x, t)
    const projection = adapted && t <= maxNoise ? adapted : out
    for (let i = 0; i < 1024; i++) {
      for (let j = 0; j < d; j++) {
        let velocity = bias[j]
        for (let k = 0; k < 768; k++) velocity += img[i * 768 + k] * projection[j * 768 + k]
        x[i * d + j] -= (velocity * start) / count
      }
    }
    progress(step + 1, count)
  }
  signal?.throwIfAborted()
  if (!x.every(Number.isFinite)) throw Error('Invalid model output')
  return Uint8ClampedArray.from(order, (k, i) =>
    i % 4 === 3 && size === 64 ? 255 : (x[k] + 1) * 127.5,
  )
}
