import test from 'node:test'
import assert from 'node:assert/strict'
import { clean, audit, sha, verify } from '../training/data.js'
import { flow, stride, width, colorExamples, times } from '../training/features.js'
import { delta, initialize, loss, pack, score, train } from '../training/adapter.js'
import { randn } from '../models/pixelart.js'
import { highres } from '../highres.js'

test('dataset checks reject changed sources, broken alpha, duplicates and family leaks', () => {
  const raw = Buffer.alloc(4096)
  for (let i = 0; i < 100; i++) raw.writeUInt32BE((i % 8) * 256 + 255, i * 4)
  const ref = clean(raw)
  const copy = Buffer.from(raw)
  copy[2010] = 21
  assert.equal(clean(copy).digest, ref.digest)
  copy[2003] = 130
  assert.throws(() => clean(copy), /transparency/)
  assert.throws(() => clean(Buffer.alloc(4096)), /coverage/)
  assert.throws(() => verify(copy, { hash: sha(raw) }), /digest/)
  const a = { digest: 'a', family: 'magic', split: 'train' }
  assert.throws(() => audit([a, a]), /Duplicate/)
  assert.throws(() => audit([a, { ...a, digest: 'b', split: 'test' }]), /leaked/)
})
test('flow interpolation and target follow the same noise-to-clean path as sampling', () => {
  const { input, target } = flow(Buffer.from([0, 255, 255, 0]), [1, 0, -1, -1], 0.25)
  assert.deepEqual([...input], [-0.5, 0.75, 0.5, -1])
  assert.deepEqual([...target], [2, -1, -2, 0])
})
test('detail fit ignores high noise, transparent pixels and the alpha channel', () => {
  const frames = new Float32Array(128 * times.length * stride)
  const pixels = Buffer.alloc(4096, 255)
  const row = { pixels, digest: sha(pixels) }
  for (let j = 0; j < 128 * times.length; j++) {
    frames[j * stride] = times[Math.floor(j / 128)]
    frames[j * stride + width] = 1
    frames[j * stride + width + 3] = 1
  }
  const data = colorExamples(row, frames)
  assert.equal(data.length, 4 * 128 * stride)
  for (let i = 0; i < data.length; i += stride) {
    assert.ok(data[i] <= 0.5)
    assert.equal(data[i + width], 1)
    assert.equal(data[i + width + 3], 0)
  }
  const weights = delta(train(data, data, { epochs: 2 }).adapter)
  assert.ok(weights.subarray(0, 3 * width).some((x) => x !== 0))
  assert.ok(weights.subarray(3 * width).every((x) => x === 0))
  pixels.fill(0)
  assert.equal(colorExamples(row, frames).length, 0)
})

test('rank-two derivative matches finite differences and merged projection', () => {
  const p = initialize(54),
    data = randn(stride, 90)
  assert.ok(delta(pack(p)).every((x) => x === 0))
  p[2 * width] = 0.4
  p[2 * width + 1] = -0.27
  const g = new Float64Array(p.length)
  const error = loss(data, 0, p, g)
  for (const i of [2, width + 1, 2 * width, 2 * width + 5]) {
    const plus = p.slice(),
      minus = p.slice()
    plus[i] += 1e-5
    minus[i] -= 1e-5
    const finite = (loss(data, 0, plus) - loss(data, 0, minus)) / 2e-5
    assert.ok(Math.abs(finite - g[i]) < 1e-6)
  }
  const weights = delta(pack(p))
  let expected = 0
  for (let c = 0; c < 4; c++) {
    let v = 0
    for (let k = 0; k < width; k++) v += weights[c * width + k] * data[k]
    expected += (v - data[width + c]) ** 2
  }
  assert.ok(Math.abs(expected - error) < 1e-6)
  assert.throws(() => delta({ ...pack(p), base: 'different' }))
  assert.throws(() => delta({ ...pack(p), b: Array(8).fill(Infinity) }))
})
test('fit learns a known projection and keeps the base when validation gets worse', () => {
  const make = (seed) => {
    const block = new Float32Array(512 * stride),
      x = randn(512, seed)
    for (let i = 0; i < x.length; i++) {
      block[i * stride] = x[i]
      block[i * stride + width] = 0.25 * x[i]
    }
    return block
  }
  const data = make(1),
    val = make(2)
  const options = { seed: 32, epochs: 8, batch: 64, lr: 0.01 }
  const a = train(data, val, options)
  assert.ok(a.checkpoint > 0)
  const { a: left, b: right } = a.adapter
  assert.ok(score(val, [...left, ...right]) < a.history[0].validation * 0.1)
  assert.deepEqual(a, train(data, val, options))
  for (let i = width; i < val.length; i += stride) val[i] = 0
  assert.equal(train(data, val, options).checkpoint, 0)
})
test(
  'a temporary learned update changes only the requested pass',
  { skip: process.env.FOUNDRY_LARGE !== '1' },
  async () => {
    const s = { size: 32, prompt: 'an apple', steps: 2, seed: 10 }
    const before = await highres(s)
    const p = initialize(4)
    p[2 * width] = 0.1
    const update = delta(pack(p))
    assert.notDeepEqual(await highres(s, { outputDelta: update }), before)
    assert.deepEqual(await highres(s), before)
    assert.deepEqual(await highres(s, { outputDelta: update, maxNoise: 0.25 }), before)
    await assert.rejects(highres({ ...s, size: 64 }, { outputDelta: update }), /32 px/)
  },
)
