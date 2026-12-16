import { spawnSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
const mac = process.platform === 'darwin'
const folder = resolve('dist', 'Sprite Foundry-' + process.platform + '-' + process.arch)
const contents = mac ? join(folder, 'Sprite Foundry.app', 'Contents') : folder
const exe = mac ? join(contents, 'MacOS', 'Sprite Foundry') : join(folder, 'Sprite Foundry.exe')
const app = join(contents, mac ? 'Resources' : 'resources', 'app')
const base = mkdtempSync(join(tmpdir(), 'foundry-test-'))
const env = {
  ...process.env,
  FOUNDRY_LIBRARY: join(base, 'library'),
  FOUNDRY_MODELS: join(base, 'models'),
}
function run(args, node = true) {
  const p = spawnSync(exe, args, {
    cwd: app,
    windowsHide: true,
    timeout: 60000,
    env: node ? { ...env, ELECTRON_RUN_AS_NODE: '1' } : env,
    encoding: 'utf8',
  })
  assert.equal(p.status, 0, String(p.error || p.stderr))
  return p.stdout
}
const client = new Client({ name: 'package-check', version: '1' })
try {
  for (const unwanted of ['library', 'models/unet_large.onnx', 'models/lili.local', '.git', '.env'])
    assert.ok(!existsSync(join(app, unwanted)))
  run(['--smoke-test'], false)
  run(['-e', "require('onnxruntime-node')"])
  const cli = join(app, 'cli.js')
  const connection = JSON.parse(run([cli, 'doctor'])).mcpServers.sprite_foundry
  const demo = JSON.parse(run([cli, 'demo', join(base, 'godot')]))
  assert.ok(demo.files.includes('animations.tres'))
  assert.ok(demo.files.includes('atlas.json') && demo.files.includes('clips.json'))
  await client.connect(
    new StdioClientTransport({ ...connection, env: { ...env, ...connection.env } }),
  )
  const imported = JSON.parse(run([cli, 'import', join(base, 'godot', 'source.json')]))
  const response = await client.callTool({ name: 'view_sprite', arguments: { id: imported.id } })
  assert.ok(!response.isError && response.content[1].type === 'image')
  const portable = await client.callTool({
    name: 'export_portable',
    arguments: { id: imported.id },
  })
  assert.equal(JSON.parse(portable.content[0].text).frameCount, 240)
  const items = await client.callTool({ name: 'make_item_set', arguments: {} })
  assert.ok(!items.isError && items.content[1].type === 'image')
  const kit = JSON.parse(items.content[0].text)
  assert.equal(kit.versions.length, 8)
  assert.ok(existsSync(join(kit.folder, 'items.png')))
  console.log('Packaged desktop, native runtime, CLI, atlas, item kit, Godot and MCP passed.')
} finally {
  await client.close()
  rmSync(base, { recursive: true, force: true })
}
