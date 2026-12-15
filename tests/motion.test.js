import test from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { actor, dirs, colors, terrain } from '../web/art.js'
import { installClip, presets, samplePose, advance } from '../web/motion.js'
import { schema, clipSchema, render } from '../assets.js'
import { inspectClip, strip } from '../animation.js'

test('the original Walk and Idle rows survive all 7 presets and every facing moves', () => {
  for (const hat of ['Scout', 'Ranger', 'Mage']) {
    const a = actor('Ember', hat, 317)
    const legacy = structuredClone(a)
    for (const c of Object.values(presets)) {
      const start = installClip(a, clipSchema.parse(c))
      assert.deepEqual(
        a.tracks.slice(start, start + 8).map((t) => t.dir),
        dirs,
      )
      assert.deepEqual(inspectClip(a, c.action).warnings, [], hat + ' ' + c.action)
    }
    assert.deepEqual(a.tracks.slice(0, 16), legacy.tracks)
    assert.deepEqual(schema.parse(a), a)
  }
})

test('custom poses interpolate, loops wrap, one-shots stop and malformed poses fail', () => {
  const clip = {
    action: 'Hop',
    frames: 8,
    loop: true,
    fps: 14,
    keyframes: [{ at: 0 }, { at: 4, lift: 8, armR: 1 }],
  }
  assert.equal(samplePose(clip, 2).armR, 0.5)
  assert.equal(samplePose(clip, 6).lift, 4)
  assert.equal(samplePose({ ...clip, loop: false }, 6).lift, 8)
  assert.deepEqual(advance(7, 8, false), { index: 7, playing: false })
  assert.deepEqual(advance(7, 8, true), { index: 0, playing: true })
  for (const keyframes of [
    [{ at: 0 }, { at: 4, lift: 9 }],
    [{ at: 0 }, { at: 1, armR: -1 }],
    [{ at: 0 }, { at: 8 }],
    [{ at: 0 }, { at: 0 }],
    [{ at: 1 }, { at: 2 }],
    [{ at: 0 }, { at: 1, typo: 4 }],
  ]) {
    assert.equal(clipSchema.safeParse({ ...clip, keyframes }).success, false)
  }
  assert.throws(() => installClip(terrain('Ember', 1), clip), /rigged/)
})
test('additional actions retain recolors and earlier pixel edits, and replace only by explicit request', () => {
  const a = actor()
  for (const t of a.tracks)
    t.frames = t.frames.map((f) => f.map((c) => (c === '#df4841' ? '#ff00ff' : c)))
  a.tracks[0].frames[0][0] = '#fefefe'
  installClip(a, presets.Jump)
  assert.ok(colors({ tracks: a.tracks.slice(16) }).includes('#ff00ff'))
  assert.equal(a.tracks[0].frames[0][0], '#fefefe')
  assert.throws(() => installClip(a, presets.Jump), /already used/)
  assert.throws(() => installClip(a, { ...presets.Jump, action: 'walk' }, true), /Walk/)
  installClip(a, presets.Wave)
  const wave = structuredClone(a.tracks.slice(24))
  installClip(a, { ...presets.Run, action: 'Jump' }, true)
  assert.deepEqual(a.tracks.slice(24), wave)
  assert.equal(a.tracks[16].frames.length, 8)
  a.tracks[16].frames.pop()
  assert.equal(schema.safeParse(a).success, false)
})
test('each 32x40 strip frame matches its native cell plus the exported offset, for all facings', () => {
  const a = actor('Fern', 'Mage')
  installClip(a, presets.Jump)
  const { json } = render(a)
  assert.deepEqual(json.animations.at(-1), { action: 'Jump', fps: 14, loop: false })
  assert.equal(json.frames[85].offsetY, -8)
  const baked = strip(a, 'Jump')
  const image = PNG.sync.read(baked.png)
  assert.deepEqual([image.width, image.height, baked.json.pivot], [384, 320, [16, 38]])
  for (const [i, cell] of baked.json.frames.entries()) {
    const src = a.tracks[16 + dirs.indexOf(cell.dir)].frames[cell.index]
    const pad = 8 + json.frames[80 + i].offsetY
    for (let y = 0; y < 40; y++)
      for (let x = 0; x < 32; x++) {
        const k = 4 * ((cell.y + y) * image.width + cell.x + x)
        const c = image.data[k + 3] ? '#' + image.data.toString('hex', k, k + 3) : null
        assert.equal(c, src[(y - pad) * 32 + x] ?? null)
      }
  }
})
