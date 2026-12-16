import test from 'node:test'
import assert from 'node:assert/strict'
import { assistantSetup } from '../web/connection.js'

for (const windows of [true, false]) {
  const shell = windows ? 'PowerShell' : 'Terminal'
  test(shell + ' setup quotes desktop paths and preserves the library for each client', () => {
    const base = windows ? "X:\\Artist's Studio" : "/Artist's Studio"
    const dir = windows ? base + '\\' : base + '/Sprite Foundry.app/Contents/'
    const info = {
      command: dir + (windows ? 'Sprite Foundry.exe' : 'MacOS/Sprite Foundry'),
      args: [dir + (windows ? 'resources\\app\\mcp.js' : 'Resources/app/mcp.js')],
      env: {
        ELECTRON_RUN_AS_NODE: '1',
        FOUNDRY_LIBRARY: base + '/Library & $drafts',
        FOUNDRY_MODELS: base + '/Models',
      },
    }
    const config = { mcpServers: { sprite_foundry: info } }
    const setup = assistantSetup(config)
    assert.equal(setup.shell, shell)
    assert.deepEqual(JSON.parse(setup.json), config)
    assert.ok(setup.codex.includes('command = ' + JSON.stringify(info.command)))
    assert.ok(setup.codex.includes('args = ' + JSON.stringify(info.args)))
    assert.ok(setup.codex.includes('FOUNDRY_LIBRARY = ' + JSON.stringify(info.env.FOUNDRY_LIBRARY)))
    const expected = windows ? "X:\\Artist''s Studio" : "/Artist'\\''s Studio"
    const flags =
      "--env 'ELECTRON_RUN_AS_NODE=1' --env 'FOUNDRY_LIBRARY=" +
      expected +
      "/Library & $drafts' --env 'FOUNDRY_MODELS=" +
      expected +
      "/Models'"
    const launch =
      "'" +
      info.command.replace(base, expected) +
      "' '" +
      info.args[0].replace(base, expected) +
      "'"
    assert.equal(
      setup.claude,
      'claude mcp add --scope user --transport stdio sprite_foundry ' + flags + ' -- ' + launch,
    )
    assert.equal(
      setup.antigravity,
      'agy mcp add --type stdio ' + flags + ' sprite_foundry ' + launch,
    )
  })
}
