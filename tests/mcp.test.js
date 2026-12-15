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
  } finally {
    await client.close()
    await rm(folder, { recursive: true, force: true })
  }
})
