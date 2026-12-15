import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareReference, finishIcon, removeWhite } from '../reference.js'
import { schema, render, generate } from '../assets.js'
import { colors, hex } from '../web/art.js'
import { trimFringe } from '../pixels.js'
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'

function fox() {
  const { data, width: size } = PNG.sync.read(
    readFileSync(new URL('../docs/fox.png', import.meta.url)),
  )
  const pixels = Array.from({ length: size ** 2 }, (_, i) =>
    data[4 * i + 3] ? hex(data.subarray(4 * i, 4 * i + 3)) : null,
  )
  return { size, pixels }
}

test('scale works offline and preserves eyes, pin and original palette', async () => {
  const reference = fox()
  const before = structuredClone(reference)
  const [a] = await generate({ kind: 'Icon', size: 64, referenceMode: 'scale', reference })
  schema.parse(a)
  const f = a.tracks[0].frames[0]
  assert.deepEqual(reference, before)
  assert.ok(f.every((c) => reference.pixels.includes(c)))
  for (const [x, y] of [
    [9, 13],
    [17, 13],
    [7, 20],
    [13, 15],
  ]) {
    const k = y * 128 + 2 * x
    assert.deepEqual(
      [f[k], f[k + 1], f[k + 64], f[k + 65]],
      Array(4).fill(reference.pixels[y * 32 + x]),
    )
  }
  const nearest = prepareReference(reference, 64, 'scale').mask
  assert.notDeepEqual(f, nearest)
  const [copy] = await generate({ kind: 'Icon', referenceMode: 'scale', reference, size: 32 })
  assert.deepEqual(copy.tracks[0].frames[0], reference.pixels)
})

test('lower variation preserves features even with a mismatched model sample', () => {
  const reference = fox()
  const data = new Uint8Array(4 * 64 * 64).fill(255)
  const s = {
    size: 64,
    transparent: true,
    prompt: 'fox',
    strength: 0.5,
    referenceMode: 'silhouette',
    matchColors: true,
  }
  const guide = prepareReference(reference, 64, 'silhouette')
  const locked = finishIcon(s, data, guide, [], 1).tracks[0].frames[0]
  assert.deepEqual(locked, guide.contours)
  assert.deepEqual(locked.map(Boolean), guide.mask.map(Boolean))
  const free = finishIcon({ ...s, strength: 0.8 }, data, guide, [], 1).tracks[0].frames[0]
  assert.notDeepEqual(free, locked)
  assert.deepEqual(free.map(Boolean), guide.mask.map(Boolean))
  const remix = prepareReference(reference, 64, 'remix')
  data.fill(70)
  const adjusted = finishIcon(
    { ...s, referenceMode: 'remix', matchColors: false },
    data,
    remix,
    [],
    1,
  ).tracks[0].frames[0]
  assert.notDeepEqual(adjusted, remix.contours)
  assert.deepEqual(adjusted.map(Boolean), remix.contours.map(Boolean))
})

test('generated fringe cleanup removes an off-color corner and keeps eye glints', () => {
  const f = Array(1024).fill(null)
  for (let y = 6; y < 18; y++) for (let x = 6; x < 18; x++) f[y * 32 + x] = '#170f0b'
  f[10 * 32 + 10] = '#ffffff'
  f[17 * 32 + 17] = '#5b0644'
  f[16 * 32 + 18] = '#170f0b'
  f[0] = '#ff00aa'
  trimFringe(f, 32)
  assert.equal(f[0], null)
  assert.equal(f[17 * 32 + 17], null)
  assert.equal(f[10 * 32 + 10], '#ffffff')
  assert.equal(f[16 * 32 + 18], '#170f0b')
})

const source = { size: 2, pixels: ['#e9ab7f', null, null, '#304052'] }
test('palette and silhouette constraints survive resizing and sheet export', () => {
  for (const size of [32, 64]) {
    const guide = prepareReference(source, size, 'silhouette')
    const data = Uint8Array.from({ length: size * size * 4 }, (_, i) =>
      i % 4 === 3 ? 255 : i % 256,
    )
    const s = {
      size,
      prompt: 'star',
      transparent: true,
      matchColors: true,
      referenceMode: 'silhouette',
    }
    const a = schema.parse(finishIcon(s, data, guide, [], 1))
    assert.ok(colors(a).every((c) => source.pixels.includes(c)))
    assert.deepEqual(a.tracks[0].frames[0].map(Boolean), guide.mask.map(Boolean))
    assert.equal(guide.mask.filter(Boolean).length, (size * size) / 2)
    assert.equal(render(a).json.width, size)
    assert.equal(guide.initial[4 * (size - 1) + 3], size === 64 ? 255 : 0)
  }
})
test('reference input errors are caught before inference', async () => {
  assert.throws(
    () => prepareReference({ size: 2, pixels: [null, null, null, null] }, 32, 'remix'),
    /nonempty/,
  )
  assert.throws(() => prepareReference(source, 16, 'remix'), /32 or 64/)
  await assert.rejects(
    generate({ kind: 'Icon', size: 32, referenceMode: 'silhouette' }),
    /reference image/,
  )
  await assert.rejects(generate({ kind: 'Icon', size: 48 }))
})
test('white border cleanup preserves enclosed white pixels and ignores a colored background', () => {
  const f = Array(4096).fill('#fffefe')
  for (let y = 17; y < 43; y++) for (let x = 17; x < 43; x++) f[64 * y + x] = '#161535'
  f[64 * 24 + 24] = '#ffffff'
  f[2] = '#565536'
  removeWhite(f, 64)
  assert.equal(f[64 * 24 + 24], '#ffffff')
  assert.equal(f[2], null)
  assert.equal(f.filter(Boolean).length, 26 * 26)
  const dark = Array(4096).fill('#222222')
  removeWhite(dark, 64)
  assert.ok(dark.every(Boolean))
})
test('a cancelled job leaves the queue usable', async () => {
  const ac = new AbortController()
  ac.abort()
  await assert.rejects(generate({ kind: 'Icon', size: 64 }, { signal: ac.signal }), {
    name: 'AbortError',
  })
  await assert.rejects(
    generate({ kind: 'Icon', size: 64, referenceMode: 'remix' }),
    /reference image/,
  )
})
