import test from 'node:test'
import assert from 'node:assert/strict'
import { assess, frameIcon } from '../quality.js'
import { finishFace, findEyes } from '../mascot.js'
import { generate } from '../assets.js'
import { clusterInk } from '../pixels.js'

test('color clustering removes weak flecks but keeps highlights and the alpha mask', () => {
  const f = pair()
  f[8 * 32 + 12] = '#fcb04b'
  f[8 * 32 + 15] = '#fffdf9'
  const mask = f.map(Boolean)
  clusterInk(f, 32)
  assert.deepEqual(f.map(Boolean), mask)
  assert.equal(f[8 * 32 + 12], f[8 * 32 + 11])
  assert.equal(f[8 * 32 + 15], '#fffdf9')
})

test('small pupils stay small and visible iris pairs retain requested color', () => {
  const f = pair()
  for (const x of [12, 20])
    for (let i = -1; i <= 1; i++) {
      f[12 * 32 + x + i] = '#ffb550'
      f[(13 + i) * 32 + x - 1] = '#ffb550'
    }
  assert.ok(finishFace(f, 'front view of a fox'))
  assert.equal(f.filter((c) => c && c !== '#ffb550').length, 8)
  const green = pair()
  for (const x of [12, 20]) green[13 * 32 + x] = '#53e851'
  assert.ok(finishFace(green, 'kitten with green eyes'))
  for (const x of [12, 20]) assert.equal(green[14 * 32 + x], '#53e851')
})

function pair() {
  const f = Array(1024).fill(null)
  for (let y = 4; y <= 23; y++) for (let x = 4; x <= 27; x++) f[32 * y + x] = '#ffb550'
  for (const x of [12, 20])
    for (let dx = -1; dx <= 1; dx++)
      for (let y = 12; y <= 14; y++) {
        f[y * 32 + x + dx] = '#1e172a'
      }
  return f
}
test('face detailing respects pose, expression, requested iris color and empty space', () => {
  const f = pair()
  for (const prompt of [
    'brass lantern',
    'sleeping kitten',
    'dog in profile',
    'fox with blue eyes',
    'rabbit wearing glasses',
  ]) {
    const original = f.slice()
    assert.equal(finishFace(f, prompt), false)
    assert.deepEqual(f, original)
  }
  const eyes = findEyes(f)
  assert.deepEqual([eyes.left, eyes.right, eyes.y], [12, 20, 13])
  const mask = f.map(Boolean)
  assert.equal(finishFace(f, 'front view of a fox'), true)
  assert.deepEqual(f.map(Boolean), mask)
  for (const x of [12, 20]) assert.equal(f[13 * 32 + x], '#fffbed')
  const blank = Array(1024).fill('#ffb550')
  assert.equal(finishFace(blank, 'kitten'), false)
})
test('outlines and centering keep interior details without losing edge pixels', () => {
  const f = Array(1024).fill(null)
  for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) f[32 * y + x] = '#ffb550'
  f[4 * 32 + 4] = null
  frameIcon(f, 32)
  assert.equal(f.filter((c) => c === '#ffb550').length, 99)
  assert.equal(assess(f, 32).touching, 0)
  const k = f.indexOf('#ffb550')
  assert.equal(f[k + 32 * 4 + 4], null)
})
test('ranking prefers connected subjects with contrast, margin and clean clusters', () => {
  const clean = pair()
  frameIcon(clean, 32)
  const noisy = clean.slice()
  noisy[0] = '#ffffff'
  noisy[31] = '#eeeeee'
  const flat = clean.map((c) => c && '#998877')
  for (const other of [noisy, flat, Array(1024).fill(null)]) {
    assert.ok(assess(clean, 32).penalty < assess(other, 32).penalty)
  }
  assert.equal(assess(noisy, 32).detached, 2)
  assert.equal(assess(noisy, 32).touching, 2)
})

test(
  'four-seed comparison keeps ranking between 32 and 64 and can replay the winner',
  { skip: process.env.FOUNDRY_LARGE !== '1' },
  async () => {
    const opts = {
      kind: 'Icon',
      prompt: 'cute forest fox wearing a blue scarf',
      seed: 317,
      compareSeeds: true,
    }
    const runs = []
    for (const size of [32, 64]) {
      let current = 0
      const results = await generate(
        { ...opts, size },
        {
          progress: (step, total) => {
            assert.equal(step, ++current)
            assert.equal(total, size === 32 ? 96 : 168)
          },
        },
      )
      assert.equal(current, size === 32 ? 96 : 168)
      assert.deepEqual(results.map((a) => a.seed).sort(), [317, 318, 319, 320])
      assert.deepEqual(
        results.map((a) => a.variant),
        [1, 2, 3, 4],
      )
      runs.push(results)
    }
    assert.deepEqual(
      runs[0].map((a) => a.seed),
      runs[1].map((a) => a.seed),
    )
    const winner = runs[0][0]
    const [replay] = await generate({ ...opts, seed: winner.seed, size: 32, compareSeeds: false })
    assert.deepEqual(replay.tracks, winner.tracks)
  },
)
