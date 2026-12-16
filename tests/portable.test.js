import test from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { portableFiles } from '../portable.js'
import { godotFiles } from '../godot.js'
import { actor, terrain } from '../web/art.js'
import { installClip, presets } from '../web/motion.js'
import { strip } from '../animation.js'
import { render } from '../assets.js'

const parse = (bytes) => JSON.parse(Buffer.from(bytes))
const read = (bytes) => PNG.sync.read(Buffer.from(bytes))

test('portable frames, named textures and strips match all 240 poses at the same anchor', () => {
  const hero = actor()
  installClip(hero, presets.Run)
  installClip(hero, presets.Jump)
  hero.tracks[24].frames[5][0] = '#ff0044'
  const files = portableFiles(hero, true)
  const atlas = read(files['atlas.png'])
  const sheet = parse(files['atlas.json'])
  const data = parse(files['clips.json'])
  assert.deepEqual([atlas.width, atlas.height, data.pivot], [384, 1280, [16, 38]])
  assert.equal(Object.keys(sheet.frames).length, 240)
  assert.equal(data.clips.length, 32)
  assert.deepEqual(files['atlas.png'], godotFiles(hero)['atlas.png'])
  assert.equal(
    atlas.data.toString('hex', 4 * (24 * 40 * 384 + 5 * 32), 4 * (24 * 40 * 384 + 5 * 32) + 4),
    'ff0044ff',
  )
  for (const clip of data.clips) {
    const expected = strip(hero, clip.action, clip.dir)
    assert.deepEqual([clip.fps, clip.loop], [expected.json.fps, expected.json.loop])
    assert.deepEqual(files['strips/' + clip.name + '.png'], expected.png)
    const stripPixels = read(expected.png)
    assert.deepEqual(
      sheet.animations[clip.name],
      clip.frames.map((f) => f.key),
    )
    for (const [i, { key, ...rect }] of clip.frames.entries()) {
      assert.deepEqual(sheet.frames[key].frame, rect)
      const cell = read(files['frames/' + key + '.png'])
      const expectedCell = new PNG({ width: 32, height: 40 })
      PNG.bitblt(stripPixels, expectedCell, i * 32, 0, 32, 40, 0, 0)
      assert.deepEqual(cell.data, expectedCell.data)
    }
  }
})

test('tile masks stay in spatial order and are never played as one animation', () => {
  const tiles = terrain('Tidepool', 317)
  const files = portableFiles(tiles, true)
  const manifest = parse(files['clips.json'])
  assert.deepEqual(files['atlas.png'], render(tiles).png)
  assert.deepEqual(manifest.cornerBits, { NW: 1, NE: 2, SE: 4, SW: 8 })
  assert.equal(manifest.clips.length, 16)
  for (const [i, c] of manifest.clips.entries()) {
    const f = c.frames[0]
    assert.deepEqual(
      [c.cornerMask, c.loop, c.frames.length, f.x, f.y],
      [i, false, 1, (i % 4) * 16, Math.floor(i / 4) * 16],
    )
    assert.ok(files['frames/' + f.key + '.png'])
  }
  assert.ok(!Object.keys(files).some((k) => k.startsWith('strips/')))
})

test('portable keys survive custom names, collisions and odd image sizes', () => {
  const hero = actor()
  for (const action of ['Look up', 'Look/up']) installClip(hero, { ...presets.Wave, action })
  const clips = parse(portableFiles(hero)['clips.json']).clips
  assert.equal(new Set(clips.map((c) => c.name.toLowerCase())).size, 32)
  assert.equal(clips[24].action, 'Look/up')
  for (const action of ['../foo', '__proto__', 'CON', '앉기']) {
    const icon = {
      kind: 'Import',
      name: 'star',
      fps: 8,
      size: 3,
      tracks: [{ action, dir: '', frames: [Array(9).fill('#334455')] }],
    }
    const files = portableFiles(icon, true)
    const { pivot, clips } = parse(files['clips.json'])
    assert.deepEqual(pivot, [1, 1])
    assert.match(clips[0].name, /^[A-Za-z0-9_-]+$/)
    assert.ok(Object.hasOwn(parse(files['atlas.json']).animations, clips[0].name))
  }
})
