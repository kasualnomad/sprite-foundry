import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
test('MCP client creates, edits, inspects and lists isolated versions', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'sprite-foundry-'))
  const client = new Client({ name: 'foundry-test', version: '1' })
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ['mcp.js'],
        env: { FOUNDRY_LIBRARY: folder },
      }),
    )
    const call = async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args })
      assert.ok(!r.isError, r.content[0].text)
      return JSON.parse(r.content[0].text)
    }
    const { id } = await call('make_sprite', { kind: 'Actor' })
    const edited = await call('edit_sprite', { id, pixels: [{ x: 0, y: 0, color: '#abcdef' }] })
    assert.notEqual(id, edited.id)
    assert.ok((await call('view_sprite', { id: edited.id })).colors.includes('#abcdef'))
    assert.equal((await call('list_sprites')).length, 2)
    assert.ok((await call('list_motions')).presets.Wave)
    const run = await call('create_animation', { id: edited.id, preset: 'Run' })
    assert.equal(run.frames, 8)
    assert.deepEqual(run.warnings, [])
    const clip = await call('create_animation', {
      id: run.id,
      action: 'Salute',
      frames: 6,
      loop: false,
      keyframes: [{ at: 0 }, { at: 3, armR: 1 }, { at: 5 }],
    })
    const view = await call('validate_animation', { id: clip.id, action: 'Salute', dir: 'NW' })
    assert.equal(view.directions.length, 8)
    assert.ok((await call('view_sprite', { id: clip.id })).colors.includes('#abcdef'))
    const exported = await call('export_spritesheet', { id: clip.id, action: 'Salute', dir: 'N' })
    assert.equal(exported.frameCount, 6)
    const portable = await call('export_portable', { id: clip.id, split: true })
    assert.equal(portable.clips, 32)
    assert.equal(portable.frameCount, portable.individualPngs)
    assert.equal(portable.strips, 32)
    assert.deepEqual(portable.pivot, [16, 38])
    const duplicate = await client.callTool({
      name: 'create_animation',
      arguments: { id: run.id, preset: 'Run' },
    })
    assert.ok(duplicate.isError)
    assert.equal((await call('list_sprites')).length, 4)
    const kit = await call('make_item_set', { theme: 'Fern' })
    assert.equal(kit.versions.length, 8)
    assert.equal(kit.versions[0].name, 'Fern Elixir')
    assert.equal((await call('list_sprites')).length, 12)
    const scaled = await call('make_sprite', {
      kind: 'Icon',
      size: 64,
      referenceId: id,
      referenceMode: 'scale',
    })
    const scaledView = await call('view_sprite', { id: scaled.id })
    assert.equal(scaledView.size, 64)
    const actor = await call('view_sprite', { id })
    assert.ok(scaledView.colors.every((c) => actor.colors.includes(c)))
    if (process.env.FOUNDRY_LARGE === '1') {
      const batch = await client.callTool({
        name: 'make_sprite',
        arguments: {
          kind: 'Icon',
          size: 32,
          prompt: 'cute forest fox wearing a blue scarf',
          seed: 317,
          compareSeeds: true,
        },
      })
      assert.ok(!batch.isError, batch.content[0].text)
      const ranked = batch.content.filter((b) => b.type === 'text').map((b) => JSON.parse(b.text))
      assert.deepEqual(ranked.map((r) => r.seed).sort(), [317, 318, 319, 320])
      assert.deepEqual(
        ranked.map((r) => r.variant),
        [1, 2, 3, 4],
      )
      const input = ranked[0]
      const variant = await call('make_sprite', {
        kind: 'Icon',
        size: 64,
        referenceId: input.id,
        referenceMode: 'silhouette',
        matchColors: true,
        strength: 0.45,
        prompt: 'forest fox wearing a scarf',
        seed: 77,
      })
      const src = await call('view_sprite', { id: input.id })
      const dst = await call('view_sprite', { id: variant.id })
      assert.equal(src.size, 32)
      assert.equal(dst.size, 64)
      assert.ok(dst.colors.every((c) => src.colors.includes(c)))
      const generated = await call('make_sprite', {
        kind: 'Icon',
        size: 64,
        seed: 318,
        prompt: 'cute forest fox wearing a blue scarf',
      })
      const result = await call('view_sprite', { id: generated.id })
      assert.equal(result.size, 64)
      assert.ok(result.colors.length > 1 && result.colors.length <= 64)
      console.log('MCP guided generation and reference palette passed')
    }
  } finally {
    await client.close()
    await rm(folder, { recursive: true, force: true })
  }
})
