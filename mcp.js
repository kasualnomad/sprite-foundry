import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { generate, settings, color, save, list, load, render, idSchema } from './assets.js'
import { palette, recolor, reduceColors, styles, colors } from './web/art.js'

const server = new McpServer({ name: 'sprite-foundry', version: '1.0.0' })
const text = (data) => ({ type: 'text', text: JSON.stringify(data) })
function preview(a, track = 0, frame = 0) {
  const cell = a.tracks[track]?.frames[frame]
  if (!cell) throw Error('Frame or track out of range')
  const single = { ...a, kind: 'Import', tracks: [{ action: 'preview', dir: '', frames: [cell] }] }
  return {
    type: 'image',
    data: render(single, Math.max(1, Math.floor(192 / a.size))).png.toString('base64'),
    mimeType: 'image/png',
  }
}
const tool = (name, description, inputSchema, run) =>
  server.registerTool(name, { description, inputSchema }, async (args) => {
    try {
      return { content: await run(args) }
    } catch (err) {
      return { isError: true, content: [text({ error: err.message.slice(0, 300) })] }
    }
  })
tool(
  'make_sprite',
  'Create local pixel art. Icon uses a short English prompt and makes 4 AI options. Actor uses a preset hat and style for an 8-direction walk and idle. Tiles generates 16 Wang tiles. Saves each result in Sprite Foundry and returns folders containing sheet.png, sheet.json and source.json.',
  settings.shape,
  async (input) => {
    const result = []
    for (const a of await generate(input)) {
      result.push(text({ ...(await save(a)), variant: a.variant }), preview(a))
    }
    return result
  },
)
tool('list_sprites', 'List saved local versions, newest first.', {}, async () => [
  text(await list()),
])
const index = z.number().int().min(0)
tool(
  'view_sprite',
  'Inspect an asset, palette, tracks and one enlarged frame. Indices start at zero.',
  { id: idSchema, track: index.default(0), frame: index.default(0) },
  async ({ id, track, frame }) => {
    const a = await load(id)
    return [
      text({
        name: a.name,
        colors: colors(a).slice(0, 256),
        size: a.size,
        fps: a.fps,
        tracks: a.tracks.map((t) => [t.action, t.dir, t.frames.length]),
      }),
      preview(a, track, frame),
    ]
  },
)
tool(
  'edit_sprite',
  'Save a new version. Optional style maps all frames to the nearest palette colors, limit reduces the shared palette size, swaps replaces exact hex colors globally. Pixels edits one frame, null erases.',
  {
    id: idSchema,
    style: z.enum(Object.keys(styles)).optional(),
    limit: z.number().int().min(2).max(64).optional(),
    swaps: z.record(color, color).optional(),
    name: z.string().trim().min(1).max(150).optional(),
    track: index.default(0),
    frame: index.default(0),
    pixels: z
      .array(z.object({ x: index, y: index, color: color.nullable() }))
      .max(16384)
      .optional(),
  },
  async ({ id, style, limit, swaps, name, track, frame, pixels }) => {
    const a = await load(id),
      cell = a.tracks[track]?.frames[frame]
    if (!cell) throw Error('Frame or track out of range')
    if (name) a.name = name
    if (style) {
      recolor(a, palette(style))
      a.style = style
    }
    if (limit) reduceColors(a, limit)
    if (swaps) {
      const table = new Map(
        Object.entries(swaps).map(([k, v]) => [k.toLowerCase(), v.toLowerCase()]),
      )
      for (const t of a.tracks)
        for (const f of t.frames)
          f.forEach((c, i) => {
            if (c && table.has(c.toLowerCase())) f[i] = table.get(c.toLowerCase())
          })
    }
    for (const { x, y, color: c } of pixels || []) {
      if (x >= a.size || y >= a.size) throw Error('Pixel outside frame')
      cell[y * a.size + x] = c?.toLowerCase() ?? null
    }
    return [text(await save(a)), preview(a, track, frame)]
  },
)
await server.connect(new StdioServerTransport())
