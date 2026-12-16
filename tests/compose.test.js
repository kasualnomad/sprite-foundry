import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { PNG } from 'pngjs'
import { schema } from '../assets.js'
import { compose, composeFiles } from '../compose.js'

const json = (bytes) => JSON.parse(Buffer.from(bytes))
const plan = {
  name: 'Runner',
  size: 32,
  pivot: [16, 30],
  fps: 15,
  palette: { a: '#efba00', b: '#00aa55' },
  cels: { Coat: ['aa', 'a.'], Sleeve: ['.b'] },
  clips: [
    {
      action: 'Run',
      dir: 'SE',
      mirror: true,
      frames: 4,
      layers: [
        { name: 'Body', poses: [['Coat', 0, 10]] },
        { name: 'Arm', poses: [['Sleeve', -1, 10], null] },
      ],
    },
  ],
}
const clip = plan.clips[0]
test('Reusing cels preserves palette, layer order, timing and reflected pixel coordinates', () => {
  const files = compose(plan)
  assert.deepEqual(files, compose(json(files['motion.json'])))
  const manifest = json(files['clips.json'])
  assert.deepEqual(manifest.pivot, [16, 30])
  assert.deepEqual(
    manifest.clips.map((c) => [c.name, c.fps, c.frames.length]),
    [
      ['Run_SE', 15, 4],
      ['Run_SW', 15, 4],
    ],
  )
  assert.equal(PNG.sync.read(files['strips/Run_SE.png']).width, 128)
  const atlas = PNG.sync.read(files['atlas.png'])
  for (const row of manifest.clips) {
    const armX = row.dir === 'SE' ? 0 : 31
    const source = schema.parse(json(files['editable/' + row.name + '.json']))
    for (const [i, { key, x, y }] of row.frames.entries()) {
      const frame = source.tracks[0].frames[i]
      assert.equal(frame[320 + armX], i % 2 === 0 ? plan.palette.b : plan.palette.a)
      assert.equal(frame[352 + armX], plan.palette.a)
      assert.equal(frame.filter(Boolean).length, 3)
      const img = PNG.sync.read(files['frames/' + key + '.png'])
      const region = new PNG({ width: 32, height: 32 })
      PNG.bitblt(atlas, region, x, y, 32, 32, 0, 0)
      assert.deepEqual(img.data, region.data)
      assert.equal(img.data.readUInt32BE((320 + armX) * 4), i % 2 === 0 ? 0x00aa55ff : 0xefba00ff)
    }
  }
  const hide = compose({ ...plan, name: '</script><script>foo()</script> $&' })
  assert.ok(!hide['preview.html'].toString().includes('<script>foo()'))
  assert.ok(hide['preview.html'].toString().includes('\\u003c/script>'))
})
test('Invalid drawings, cropped poses, bad timing and clip collisions fail before export', () => {
  const bad = (changes, re) => assert.throws(() => compose({ ...plan, ...changes }), re)
  const pose = (poses, re) => bad({ clips: [{ ...clip, layers: [{ name: 'Arm', poses }] }] }, re)
  bad({ palette: { a: plan.palette.a } }, /Unknown color b/)
  bad({ cels: { ...plan.cels, Empty: ['.'] } }, /Empty cel/)
  bad({ cels: { ...plan.cels, coat: ['b'] } }, /unique cel names/)
  bad({ cels: { ...plan.cels, COM1: ['b'] } }, /unique cel names/)
  bad({ pivot: [16, 33] }, /outside canvas/)
  bad({ pivot: [14, 30] }, /centered/)
  bad({ clips: [{ ...clip, dir: 'N' }] }, /Mirroring/)
  bad({ clips: [clip, { ...clip, dir: 'SW' }] }, /Duplicate clip/)
  bad({ clips: ['a', 'b', 'c'].map((action) => ({ ...clip, action, frames: 32 })) }, /128 cells/)
  pose([['Sleeve', 31, 8]], /frame 1 clips Arm at 32, 8/)
  pose([['Coat', -1, 8]], /clips Arm/)
  pose([['Unknown', 3, 4]], /Unknown cel/)
  pose([null, null, null], /repeat evenly/)
  pose([['Coat', 3, 4], null], /Empty frame/)
})
test('PNG edits round trip into the self-contained recipe and propagate to both directions', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'foundry-cels-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const source = join(folder, 'input.json'),
    first = join(folder, 'first'),
    second = join(folder, 'second')
  const run = (...args) =>
    json(execFileSync(process.execPath, ['cli.js', 'compose-sprites', ...args]))
  await writeFile(source, '\uFEFF' + JSON.stringify({ ...plan, size: 64, pivot: [32, 60] }))
  assert.ok(run(source, first).files.includes('cels/Coat.png'))
  await assert.rejects(composeFiles(source, first), { code: 'EEXIST' })
  const png = join(first, 'cels', 'Sleeve.png')
  const pic = PNG.sync.read(await readFile(png))
  assert.equal(pic.width, 2)
  assert.equal(pic.data[3], 0)
  pic.data.set([0xab, 0xcd, 0xef, 255], 4)
  await writeFile(png, PNG.sync.write(pic))
  const motion = join(first, 'motion.json')
  run(motion, second, '--cels')
  const rebuilt = compose(json(await readFile(join(second, 'motion.json'))))
  assert.deepEqual(rebuilt['atlas.png'], await readFile(join(second, 'atlas.png')))
  for (const [dir, x] of [
    ['SE', 0],
    ['SW', 63],
  ]) {
    const edited = json(rebuilt['editable/Run_' + dir + '.json'])
    assert.deepEqual(
      edited.tracks[0].frames.map((f) => f[640 + x]),
      ['#abcdef', plan.palette.a, '#abcdef', plan.palette.a],
    )
  }
  assert.notDeepEqual(rebuilt['atlas.png'], await readFile(join(first, 'atlas.png')))
  const fail = join(folder, 'fail')
  pic.data[7] = 128
  await writeFile(png, PNG.sync.write(pic))
  await assert.rejects(composeFiles(motion, fail, true), /fully opaque/)
  await writeFile(png, PNG.sync.write(new PNG({ width: 3, height: 3 })))
  await assert.rejects(composeFiles(motion, fail, true), /Keep Sleeve at 2x1/)
  await assert.rejects(readFile(fail), { code: 'ENOENT' })
})
for (const [example, size, ground] of [
  ['pip', 32, 30],
  ['briar-32', 32, 30],
  ['briar-64', 64, 60],
]) {
  test(example + ' has twelve distinct walk poses per facing and stays planted', async () => {
    const files = compose(
      json(await readFile(new URL('../examples/' + example + '.json', import.meta.url))),
    )
    const manifest = json(files['clips.json'])
    assert.deepEqual(manifest.pivot, [size / 2, ground])
    assert.equal(manifest.clips.length, example === 'pip' ? 2 : 6)
    for (const facing of ['E', 'W']) {
      const {
        tracks: [{ frames }],
      } = json(files['editable/Walk_' + facing + '.json'])
      assert.equal(frames.length, 12)
      assert.equal(new Set(frames.map((f) => JSON.stringify(f))).size, 12)
      for (const frame of frames)
        assert.equal(Math.floor(frame.findLastIndex(Boolean) / size), ground - 1)
    }
  })
}
