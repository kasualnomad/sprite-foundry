import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { commands } from './commands.js'
import pkg from './package.json' with { type: 'json' }
const server = new McpServer({ name: 'sprite-foundry', version: pkg.version })
for (const [name, { description, inputSchema, run }] of commands) {
  server.registerTool(name, { description, inputSchema }, async (args) => {
    try {
      return { content: await run(args, 'mcp') }
    } catch (e) {
      return {
        isError: true,
        content: [{ type: 'text', text: JSON.stringify({ error: e.message.slice(0, 300) }) }],
      }
    }
  })
}
await server.connect(new StdioServerTransport())
