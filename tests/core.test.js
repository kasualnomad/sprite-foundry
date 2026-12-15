import test from 'node:test'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
import { PNG } from 'pngjs'
import { generate, pack, schema, render } from '../assets.js'
import { actor, terrain, colors, palette, fill, cutout } from '../web/art.js'

test('all actor cells round-trip through atlas, including transparent edges and idle rows', () => {
  const a = actor(),
    files = unzipSync(pack(a))
  const { frames, pivot, width, height } = JSON.parse(Buffer.from(files['sheet.json']))
  assert.deepEqual([width, height, frames.length, pivot], [192, 512, 80, [16, 30]])
  const data = PNG.sync.read(Buffer.from(files['sheet.png'])).data
  for (const t of a.tracks) {
    if (t.action === 'Walk') assert.equal(new Set(t.frames.map((f) => f.join(','))).size, 6)
    for (const [i, f] of t.frames.entries()) {
      const pos = frames.find((m) => m.dir === t.dir && m.action === t.action && m.index === i)
      f.forEach((c, j) => {
        const k = 4 * (pos.x + (j % 32) + width * (pos.y + Math.floor(j / 32)))
        assert.equal(data[k + 3] ? '#' + data.toString('hex', k, k + 3) : null, c)
      })
    }
  }
  assert.deepEqual(schema.parse(JSON.parse(Buffer.from(files['source.json']))), a)
})
test('all compatible tile edges match including corners', () => {
  const a = terrain('Thistle', 137),
    f = a.tracks[0].frames
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 16; j++) {
      for (let k = 0; k < 16; k++) {
        if (((i >> 1) & 1) === (j & 1) && ((i >> 2) & 1) === j >> 3)
          assert.equal(f[i][k * 16 + 15], f[j][k * 16])
        if (i >> 3 === (j & 1) && ((i >> 2) & 1) === ((j >> 1) & 1))
          assert.equal(f[i][240 + k], f[j][k])
      }
    }
  assert.equal(render(a).json.frames[15].cornerMask, 15)
})
test('fill respects row boundaries and retains enclosed background colors', () => {
  const f = Array(256).fill('#808080')
  for (const k of [17, 19, 2, 34]) f[k] = '#001122'
  cutout(f)
  assert.equal(f[18], '#808080')
  assert.equal(f[20], null)
  const g = [0, 1, 1, 0]
  fill(g, 2, 1, 2)
  assert.deepEqual(g, [0, 2, 1, 0])
})
test('local inference produces four distinct sprites, deterministic on this CPU, optional palette lock', async () => {
  const input = { kind: 'Icon', prompt: 'brass lantern with cyan glass', seed: 317 }
  const a = await generate(input)
  assert.equal(new Set(a.map((v) => v.tracks[0].frames[0].join(','))).size, 4)
  for (const icon of a) {
    assert.ok(colors(icon).length > 3)
    assert.ok(icon.tracks[0].frames[0].includes(null))
  }
  assert.deepEqual(a, await generate(input))
  const locked = await generate({ ...input, lockPalette: true, style: 'Fern' })
  assert.ok(locked.every((icon) => colors(icon).every((c) => palette('Fern').includes(c))))
})
