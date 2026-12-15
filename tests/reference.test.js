import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareReference, finishIcon, removeWhite } from '../reference.js'
import { schema, render, generate } from '../assets.js'
import { colors } from '../web/art.js'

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
