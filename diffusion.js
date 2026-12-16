import * as ort from 'onnxruntime-node'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { models, appDir } from './paths.js'
import { ClipTokenizer, PixelArt } from './models/pixelart.js'

const file = (name) => join(name.endsWith('.onnx') ? models : join(appDir, 'models'), name)
const session = (name) =>
  ort.InferenceSession.create(file(name), {
    executionProviders: ['cpu'],
    intraOpNumThreads: 6,
    interOpNumThreads: 1,
    logSeverityLevel: 3,
  })
async function init() {
  const tokenizer = new ClipTokenizer(readFileSync(file('clip_merges.txt'), 'utf8'))
  return new PixelArt(
    ort,
    JSON.parse(readFileSync(file('config.json'))),
    tokenizer,
    await session('clip_text.onnx'),
    await session('unet_large.onnx'),
  )
}
let engine
export async function sample(prompt, seed, n = 4, steps = 24, onStep) {
  engine ??= init().catch((e) => {
    engine = null
    throw e
  })
  return (await engine).sample(prompt, { seed, n, steps, cfg: 1.65, onStep })
}
