import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { PNG } from 'pngjs'
import { schema, render } from '../assets.js'
import { prepare, prepareFiles } from '../sheets.js'

function block(pic, x, y, w, h, color) {
  for (let j = y; j < y + h; j++)
    for (let i = x; i < x + w; i++) pic.data.set(color, (j * pic.width + i) * 4)
}

function drawing() {
  const pic = new PNG({ width: 129, height: 129 })
  for (let i = 0; i < 4; i++) {
    const x = 18 + (i % 2) * 65,
      y = 6 + Math.floor(i / 2) * 65
    block(pic, x, y, 28, 52, [32 + 30 * i, 180, 185, 255])
    block(pic, x + 8, y + 6, 8, 8, [0, 0, 0, 255])
    block(pic, x + 10, y + 8, 3, 3, [240, 240, 240, 255])
    block(pic, x + 6, y + 42, 14, 10, [0, 0, 0, 0])
    block(pic, x + 8, y + 35, 10, 4, [250, 120, 40 + i * 10, 255])
  }
  return pic
}

const clip = { action: 'Walk', file: 'a.png', columns: 2, rows: 2, dir: 'E', align: 'head' }
const idle = {
  action: 'Idle',
  file: 'a.png',
  columns: 2,
  rows: 2,
  directions: ['S', 'E', 'N', 'W'],
}
const plan = { name: 'Test', sheets: [idle, clip], colors: 8 }
const json = (bytes) => JSON.parse(Buffer.from(bytes))

test('Odd-size sheets give deterministic, registered portable clips and editable tracks', () => {
  const input = drawing()
  const before = Buffer.from(input.data)
  const { outputs, files } = prepare(plan, [input, input])
  assert.deepEqual(
    outputs.map((o) => o.size),
    [32, 64],
  )
  assert.deepEqual(input.data, before)
  assert.deepEqual(files, prepare(plan, [input, input]).files)
  for (const { size, palette, margin } of outputs) {
    assert.ok(palette.length <= 8)
    const meta = json(files[size + '/clips.json'])
    assert.deepEqual(meta.pivot, [size / 2, size - margin])
    assert.deepEqual(
      meta.clips.map((c) => c.name),
      ['Idle_S', 'Idle_E', 'Idle_N', 'Idle_W', 'Walk_E'],
    )
    const atlas = PNG.sync.read(files[size + '/atlas.png'])
    for (const clip of meta.clips) {
      const art = schema.parse(json(files[size + '/editable/' + clip.name + '.json']))
      assert.equal(art.tracks[0].frames.length, clip.frames.length)
      const strip = PNG.sync.read(render(art).png)
      const cropped = new PNG({ width: strip.width, height: strip.height })
      PNG.bitblt(atlas, cropped, 0, clip.frames[0].y, strip.width, size, 0, 0)
      assert.deepEqual(cropped.data, strip.data)
      for (const frame of art.tracks[0].frames) {
        for (let i = 0; i < frame.length; i++)
          if (frame[i]) {
            assert.ok(palette.includes(frame[i]))
            const x = i % size,
              y = Math.floor(i / size)
            assert.ok(x >= margin && x < size - margin && y >= margin && y < size - margin)
          }
        assert.ok(frame.slice((size - margin - 1) * size, (size - margin) * size).some(Boolean))
        assert.equal(frame[(size - margin - 1) * size + size / 2], null)
      }
    }
  }
})

test('Optional stabilization selects a real crop and leaves the legs alone', () => {
  const input = drawing()
  const get = (holdTop) =>
    json(
      prepare({ ...plan, colors: 24, sizes: [32], sheets: [{ ...clip, holdTop }] }, [input]).files[
        '32/editable/Walk_E.json'
      ],
    ).tracks[0].frames
  const original = get(0)
  const locked = get(0.5)
  assert.notDeepEqual(original[0].slice(0, 512), original[1].slice(0, 512))
  const top = locked[0].slice(0, 512)
  assert.ok(original.some((f) => JSON.stringify(f.slice(0, 512)) === JSON.stringify(top)))
  for (const [i, f] of locked.entries()) {
    assert.deepEqual(f.slice(0, 512), top)
    assert.deepEqual(f.slice(512), original[i].slice(512))
  }
})

test('Reject missing frames, crop errors and ambiguous plans', () => {
  const pic = drawing()
  const run = (sheets, options = {}) =>
    prepare(
      { ...plan, sheets, ...options },
      sheets.map(() => pic),
    )
  assert.throws(() => prepare(plan, [pic]), /one PNG/)
  assert.throws(() => run([clip, clip]), /Duplicate/)
  assert.throws(() => run([idle], { sizes: [32, 32] }), /Duplicate/)
  assert.throws(() => run([{ ...idle, holdTop: 0.4 }]), /holdTop/)
  assert.throws(() => run([{ ...clip, directions: ['N'] }]), /per cell/)
  assert.throws(() => run([{ ...clip, columns: 32 }]), /32 cells/)
  assert.throws(() => run([{ ...clip, action: '../path' }]))
  block(pic, 0, 0, 65, 65, [45, 50, 100, 127])
  assert.throws(() => run([clip]), /cell 1 is empty/)
  block(pic, 0, 0, 65, 65, [45, 50, 100, 128])
  assert.throws(() => run([clip]), /cell 1 touches/)
})

test('Headless conversion resolves inputs beside the recipe and refuses overwrites', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'foundry-sheet-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const path = join(folder, 'plan.json'),
    out = join(folder, 'built')
  await writeFile(path, JSON.stringify(plan))
  await writeFile(join(folder, 'a.png'), PNG.sync.write(drawing()))
  const result = JSON.parse(
    execFileSync(process.execPath, ['cli.js', 'prepare-sprites', path, out]),
  )
  assert.equal(result.folder, out)
  const manifest = join(out, 'report.json')
  const before = await readFile(manifest)
  await assert.rejects(prepareFiles(path, out), { code: 'EEXIST' })
  assert.deepEqual(await readFile(manifest), before)
})
