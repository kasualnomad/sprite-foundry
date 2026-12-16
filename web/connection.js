// The editor talks to a local server, so its executable determines the shell.
export function assistantSetup(config) {
  const info = config.mcpServers.sprite_foundry
  const windows = /^(?:[a-z]:[\\/]|\\\\)/i.test(info.command)
  const quote = windows
    ? (s) => "'" + s.replace(/['\u2018\u2019\u201a\u201b]/g, "'$&") + "'"
    : (s) => "'" + s.replaceAll("'", "'\\''") + "'"
  const env = Object.entries(info.env)
  const flags = env.map(([key, value]) => '--env ' + quote(key + '=' + value))
  const launch = [info.command, ...info.args].map(quote)
  return {
    shell: windows ? 'PowerShell' : 'Terminal',
    json: JSON.stringify(config, null, 2),
    claude: [
      'claude mcp add --scope user --transport stdio sprite_foundry',
      ...flags,
      '--',
      ...launch,
    ].join(' '),
    antigravity: ['agy mcp add --type stdio', ...flags, 'sprite_foundry', ...launch].join(' '),
    codex: [
      '[mcp_servers.sprite_foundry]',
      'command = ' + JSON.stringify(info.command),
      'args = ' + JSON.stringify(info.args),
      '',
      '[mcp_servers.sprite_foundry.env]',
      ...env.map(([key, value]) => key + ' = ' + JSON.stringify(value)),
    ].join('\n'),
  }
}
