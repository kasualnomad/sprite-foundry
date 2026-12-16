import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { PNG } from 'pngjs'
test('headless drawing, imports, handoffs, history and game exports', async () => {
  const base = await mkdtemp(join(tmpdir(), 'sprite-tests-'))
  const run = (args, input) => {
    const p = spawnSync(process.execPath, ['cli.js', ...args], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: {
        ...process.env,
        FOUNDRY_LIBRARY: join(base, 'library'),
        FOUNDRY_MODELS: join(base, 'no-weights'),
      },
    })
    assert.equal(p.status, 0, p.stderr)
    return JSON.parse(p.stdout)
  }
  const call = (name, data) => run([name, '-'], data)
  try {
    assert.deepEqual(run(['doctor']).installed, { small: false, large: false })
    const kit = call('make_item_set', { theme: 'Ember' })
    assert.equal(kit.versions.length, 8)
    assert.equal(
      JSON.parse(await readFile(join(kit.folder, 'items.json'), 'utf8')).frames.length,
      8,
    )
    assert.equal(kit.versions[0].name, 'Ember Elixir')
    const a = call('draw_sprite', {
      name: 'Spark',
      palette: { A: '#ff0044' },
      frames: [
        ['.A.', 'AAA', '.A.'],
        ['...', '.A.', '...'],
      ],
    })
    const b = call('edit_sprite', {
      id: a.id,
      frame: 1,
      pixels: [{ x: 1, y: 1, color: '#ffffff' }],
      note: 'Lighten the center',
    })
    assert.equal(b.parentId, a.id)
    assert.equal(call('view_sprite', { id: a.id, frame: 1, pixels: true }).rows[1][1], '#ff0044')
    assert.equal(call('view_sprite', { id: b.id, frame: 1, pixels: true }).rows[1][1], '#ffffff')
    const history = call('sprite_history', { id: b.id })
    assert.deepEqual(
      history.map((v) => v.id),
      [b.id, a.id],
    )
    assert.equal(history[0].note, 'Lighten the center')
    const diff = call('compare_sprites', { before: a.id, after: b.id })
    assert.equal(diff.changedPixels, 1)
    assert.equal(diff.frames[0].frame, 1)
    assert.equal(run(['import', 'docs/fox.png']).kind, 'Import')
    const bundle = run(['export', a.id, join(base, 'output')])
    assert.ok(bundle.files.includes('sheet.json'))
    const parts = run(['export', b.id, join(base, 'frames'), '--frames'])
    assert.ok(parts.files.includes('frames/Clip_001.png'))
    assert.ok(parts.files.includes('strips/Clip.png'))
    const clip = call('export_godot', { id: b.id })
    assert.ok(
      (await readFile(join(clip.folder, 'sprite.tscn'), 'utf8')).includes('AnimatedSprite2D'),
    )
    const demo = run(['demo', join(base, 'hero')])
    assert.ok(demo.files.includes('atlas.json') && demo.files.includes('clips.json'))
    const neutral = run(['demo', join(base, 'neutral'), '--portable'])
    assert.deepEqual(neutral.files.sort(), ['atlas.json', 'atlas.png', 'clips.json', 'source.json'])
    const resource = await readFile(join(demo.folder, 'animations.tres'), 'utf8')
    assert.equal((resource.match(/"name":/g) || []).length, 32)
    assert.match(resource, /"loop": false, "name": &"Jump_NW", "speed": 14.0/)
    const png = PNG.sync.read(await readFile(join(demo.folder, 'atlas.png')))
    assert.deepEqual([png.width, png.height], [384, 1280])
  } finally {
    await rm(base, { recursive: true, force: true })
  }
})
