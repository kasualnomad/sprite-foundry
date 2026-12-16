import { inventory } from './items.js'
import { pigments } from './web/items.js'
import { history, changes } from './revisions.js'
import { godotFiles } from './godot.js'
import { portableFiles, writeBundle } from './portable.js'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { root } from './assets.js'
import { z } from 'zod'
import {
  generate,
  settings,
  color,
  save,
  list,
  load,
  render,
  idSchema,
  clipSchema,
} from './assets.js'
import { palette, recolor, reduceColors, styles, colors, dirs } from './web/art.js'
import { presets, controls, installClip } from './web/motion.js'
import { strip, inspectClip, exportClip } from './animation.js'
export const commands = new Map()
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
function tool(name, description, inputSchema, run) {
  commands.set(name, { description, inputSchema, run })
}
const note = z
  .string()
  .trim()
  .max(240)
  .optional()
  .describe('Short note for the artist reviewing this version.')
tool(
  'make_sprite',
  'Create local pixel art. Icon uses English text. Size 16 gives four options. Sizes 32 and 64 use the optional local model. For fresh transparent shaded icons use compareSeeds:true to return four ranked consecutive seeds. This takes longer. Set mascot:false to skip automatic animal face detailing. Use referenceId with scale, palette, remix or silhouette mode. Scale resizes without a model and keeps source colors. Palette works at any size. Remix follows content and silhouette locks the alpha mask at 32/64. Up to 0.5 strength transfers shading while protecting features. Above 0.5 redraws. 64px background removal is approximate. Actor uses a preset hat and style for an 8-direction walk and idle. Tiles generates 16 Wang tiles. Saves each result in Sprite Foundry and returns folders containing sheet.png, sheet.json and source.json.',
  { ...settings.shape, note },
  async (input, via) => {
    const result = []
    for (const a of await generate(input)) {
      result.push(
        text({
          ...(await save(a, root, { via, note: input.note })),
          variant: a.variant,
          seed: a.seed,
        }),
        preview(a),
      )
    }
    return result
  },
)
tool(
  'make_item_set',
  'Create eight hand-designed 32 px inventory icons with a shared color theme. Saves each in the library. Writes an atlas, separate PNGs and editable sources. No model required.',
  { theme: z.enum(Object.keys(pigments)).default('Tidepool') },
  async ({ theme }, via) => {
    const { sprites, files } = inventory(theme)
    const versions = []
    for (const a of sprites)
      versions.push(await save(a, root, { via, note: 'Item kit · ' + theme }))
    const { folder } = await writeBundle(join(root, 'exports', randomUUID()), files)
    return [
      text({ folder, theme, versions }),
      { type: 'image', mimeType: 'image/png', data: files['items.png'].toString('base64') },
    ]
  },
)
tool('list_sprites', 'List saved local versions, newest first.', {}, async () => [
  text(await list()),
])
const index = z.number().int().min(0)
tool(
  'view_sprite',
  'Inspect an asset, palette, tracks and one enlarged frame. Indices start at zero.',
  {
    id: idSchema,
    track: index.default(0),
    frame: index.default(0),
    pixels: z.boolean().default(false),
  },
  async ({ id, track, frame, pixels }) => {
    const a = await load(id)
    return [
      text({
        name: a.name,
        ...(pixels
          ? {
              rows: Array.from({ length: a.size }, (_, y) =>
                a.tracks[track]?.frames[frame]?.slice(y * a.size, (y + 1) * a.size),
              ),
            }
          : {}),
        colors: colors(a).slice(0, 256),
        size: a.size,
        fps: a.fps,
        clips: a.clips,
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
    note,
    swaps: z.record(color, color).optional(),
    name: z.string().trim().min(1).max(150).optional(),
    track: index.default(0),
    frame: index.default(0),
    pixels: z
      .array(z.object({ x: index, y: index, color: color.nullable() }))
      .max(16384)
      .optional(),
  },
  async ({ id, style, limit, swaps, name, track, frame, pixels, note }, via) => {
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
    return [text(await save(a, root, { via, parentId: id, note })), preview(a, track, frame)]
  },
)
const direction = z.enum(dirs)
const action = z.string().trim().min(1).max(32)
function contact(a, name, dir) {
  return {
    type: 'image',
    mimeType: 'image/png',
    data: strip(a, name, dir, 2).png.toString('base64'),
  }
}
tool(
  'list_motions',
  'List local actor motion presets, keyframes and custom pose limits. Use these as starting points for natural language requests.',
  {},
  async () => [
    text({
      presets,
      controls,
      format:
        'Controls are [label,min,max,editor step]. Each key starts from neutral. at is a zero-based integer. blink is optional. L and R refer to sprite sides before facing is mirrored.',
    }),
  ],
)
tool(
  'create_animation',
  'Add an eight-direction motion to a saved Actor and return a new library ID with preview. Choose a preset, or supply action, frames and ordered keyframes starting at zero. Translate descriptions into poses using list_motions. Replacing an action redraws only that action.',
  {
    id: idSchema,
    note,
    preset: z.enum(Object.keys(presets)).optional(),
    action: action.optional(),
    frames: clipSchema.shape.frames.optional(),
    fps: clipSchema.shape.fps.optional(),
    loop: z.boolean().optional(),
    keyframes: clipSchema.shape.keyframes.optional(),
    replace: z.boolean().default(false),
    dir: direction.default('S'),
  },
  async ({ id, preset, replace, dir, note, ...fields }, via) => {
    const a = await load(id)
    if (!preset && (!fields.keyframes || !fields.frames || !fields.action))
      throw Error('Choose a preset or specify action, frames and keyframes.')
    const clip = clipSchema.parse({
      fps: 10,
      loop: true,
      ...(preset ? presets[preset] : {}),
      ...fields,
    })
    installClip(a, clip, replace)
    const report = inspectClip(a, clip.action)
    return [
      text({ ...(await save(a, root, { via, parentId: id, note })), ...report }),
      contact(a, clip.action, dir),
    ]
  },
)
tool(
  'validate_animation',
  'Check all directions for empty or static animation and possible edge clipping. Return the requested direction as a frame strip.',
  { id: idSchema, action, dir: direction.default('S') },
  async ({ id, action, dir }) => {
    const a = await load(id)
    return [text(inspectClip(a, action)), contact(a, action, dir)]
  },
)
tool(
  'export_spritesheet',
  'Export one character action as strip.png and strip.json under the local library. Omit dir to include all 8 directions. Cells are 32 by 40 with vertical movement baked in.',
  { id: idSchema, action, dir: direction.optional() },
  async ({ id, action, dir }) => {
    const a = await load(id)
    return [text(await exportClip(a, action, dir)), contact(a, action, dir ?? 'S')]
  },
)
tool(
  'export_portable',
  'Export any sprite for game engines. Writes atlas.png, named frames in atlas.json, clips.json with pivot, baked motion, frame rectangles and timing, plus source.json. Set split to include individual PNG frames and horizontal animation strips.',
  { id: idSchema, split: z.boolean().default(false) },
  async ({ id, split }) => {
    const files = portableFiles(await load(id), split)
    const { folder } = await writeBundle(join(root, 'exports', randomUUID()), files)
    const paths = Object.keys(files)
    const { clips, pivot } = JSON.parse(Buffer.from(files['clips.json']))
    return [
      text({
        folder,
        files: paths.filter((path) => !path.includes('/')),
        pivot,
        clips: clips.length,
        frameCount: clips.reduce((sum, c) => sum + c.frames.length, 0),
        individualPngs: paths.filter((path) => path.startsWith('frames/')).length,
        strips: paths.filter((path) => path.startsWith('strips/')).length,
      }),
    ]
  },
)
tool(
  'export_godot',
  'Write a Godot 4 AnimatedSprite2D scene, SpriteFrames, texture and editable source in a new folder. Supports actors, icons and imported strips.',
  { id: idSchema },
  async ({ id }) => [
    text(await writeBundle(join(root, 'exports', randomUUID()), godotFiles(await load(id)))),
  ],
)
tool(
  'sprite_history',
  'Follow a revision back to the original, including handoff notes, newest first.',
  { id: idSchema },
  async ({ id }) => [text(await history(id))],
)
tool(
  'compare_sprites',
  'Compare two same-size revisions and list the tracks and frames that changed.',
  { before: idSchema, after: idSchema },
  async ({ before, after }) => [text(await changes(before, after))],
)
tool(
  'draw_sprite',
  'Draw an icon or an original animation without weights. Each frame is an array of equal-length rows in a square. Use . for transparency and single ASCII keys for the palette.',
  {
    name: z.string().trim().min(1).max(150),
    note,
    palette: z.record(z.string().regex(/^[A-Za-z0-9]$/), color),
    frames: z
      .array(
        z
          .array(
            z
              .string()
              .regex(/^[.A-Za-z0-9]+$/)
              .max(128),
          )
          .min(1)
          .max(128),
      )
      .min(1)
      .max(32),
    fps: z.number().int().min(1).max(24).default(8),
  },
  async ({ name, note, palette, frames, fps }, via) => {
    const size = frames[0].length
    const cells = frames.map((rows) => {
      if (rows.length !== size || rows.some((row) => row.length !== size))
        throw Error('All frames must be squares of the same size')
      return [...rows.join('')].map((key) => {
        if (key === '.') return null
        if (!Object.hasOwn(palette, key)) throw Error('Unknown swatch ' + key)
        return palette[key].toLowerCase()
      })
    })
    const a = {
      name,
      kind: 'Import',
      size,
      fps,
      tracks: [{ action: 'Clip', dir: '', frames: cells }],
    }
    return [text(await save(a, root, { via, note })), preview(a)]
  },
)
