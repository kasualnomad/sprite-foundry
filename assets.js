import { z } from 'zod'
import { PNG } from 'pngjs'
import { zipSync, strToU8 } from 'fflate'
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rgb, hex, colors, cutout, actor, terrain, styles, palette, recolor } from './web/art.js'

export const root =
  process.env.FOUNDRY_LIBRARY || fileURLToPath(new URL('./library/', import.meta.url))
const seed = z.number().int().min(0).max(2147483647)
const style = z.enum(Object.keys(styles))
export const color = z.string().regex(/^#[0-9a-f]{6}$/i)
export const settings = z.object({
  kind: z.enum(['Actor', 'Icon', 'Tiles']),
  style: style.default('Tidepool'),
  hat: z.enum(['Ranger', 'Mage', 'Scout']).default('Ranger'),
  seed: seed.default(317),
  prompt: z.string().trim().min(1).max(150).default('brass lantern with cyan glass'),
  transparent: z.boolean().default(true),
  lockPalette: z.boolean().default(false),
})
export const schema = z
  .object({
    name: z.string().trim().min(1).max(150),
    kind: z.enum(['Actor', 'Icon', 'Tiles', 'Import']),
    style: style.optional(),
    hat: settings.shape.hat.removeDefault().optional(),
    seed: seed.optional(),
    prompt: settings.shape.prompt.removeDefault().optional(),
    transparent: z.boolean().optional(),
    lockPalette: z.boolean().optional(),
    variant: z.number().int().min(1).max(4).optional(),
    size: z.number().int().min(1).max(128),
    fps: z.number().int().min(1).max(24),
    tracks: z
      .array(
        z.object({
          action: z.string().min(1).max(32),
          dir: z.string().max(5),
          frames: z.array(z.array(color.nullable()).max(16384)).min(1).max(32),
        }),
      )
      .min(1)
      .max(16),
  })
  .refine(
    (a) =>
      a.tracks.every((t) => t.frames.every((f) => f.length === a.size ** 2)) &&
      a.size ** 2 * a.tracks.length * Math.max(...a.tracks.map((t) => t.frames.length)) <= 524288,
    'Invalid sheet dimensions',
  )
  .refine((a) => {
    if (a.kind === 'Actor') {
      const ref = actor()
      return (
        a.size === 32 &&
        !!a.style &&
        a.tracks.length === 16 &&
        a.tracks.every((t, i) => {
          const other = ref.tracks[i]
          return (
            t.action === other.action &&
            t.dir === other.dir &&
            t.frames.length === other.frames.length
          )
        })
      )
    }
    return (
      a.tracks.length === 1 &&
      (a.kind === 'Import' ||
        (a.size === 16 && a.tracks[0].frames.length === (a.kind === 'Tiles' ? 16 : 1)))
    )
  }, 'Unexpected tracks for asset type')
let pending = 0,
  queue = Promise.resolve()
export async function generate(options) {
  const s = settings.parse(options)
  if (s.kind === 'Actor') return [actor(s.style, s.hat, s.seed)]
  if (s.kind === 'Tiles') return [terrain(s.style, s.seed)]
  if (pending >= 4) throw Error('Queue full. Try again shortly.')
  pending++
  const task = queue.then(async () => {
    const { sample } = await import('./diffusion.js')
    const data = await sample(s.prompt, s.seed)
    return Array.from({ length: 4 }, (_, i) => {
      const frame = Array.from({ length: 256 }, (_, j) => {
        const k = (i * 256 + j) * 3
        return hex(data.subarray(k, k + 3))
      })
      if (s.transparent) cutout(frame)
      const asset = {
        ...s,
        name: s.prompt,
        size: 16,
        fps: 6,
        variant: i + 1,
        tracks: [{ action: 'Icon', dir: '', frames: [frame] }],
      }
      if (s.lockPalette) recolor(asset, palette(s.style))
      return asset
    })
  })
  queue = task.catch(() => {}).finally(() => pending--)
  return task
}
export function render(asset, scale = 1) {
  const { size: n, tracks } = asset,
    tiles = asset.kind === 'Tiles'
  const cols = tiles ? 4 : Math.max(...tracks.map((t) => t.frames.length))
  const rows = tiles ? Math.ceil(tracks[0].frames.length / 4) : tracks.length
  const width = cols * n * scale,
    height = rows * n * scale
  const png = new PNG({ width, height })
  const frames = []
  tracks.forEach(({ action, dir, frames: cells }, row) =>
    cells.forEach((cell, j) => {
      const x = (tiles ? j % 4 : j) * n * scale,
        y = (tiles ? Math.floor(j / 4) : row) * n * scale
      frames.push({
        action,
        dir,
        index: j,
        x,
        y,
        w: n * scale,
        h: n * scale,
        ...(tiles ? { cornerMask: j } : {}),
      })
      cell.forEach((c, i) => {
        if (!c) return
        const rgba = [...rgb(c), 255],
          a = x + (i % n) * scale,
          b = y + Math.floor(i / n) * scale
        for (let v = b; v < b + scale; v++)
          for (let u = a; u < a + scale; u++) png.data.set(rgba, 4 * (v * width + u))
      })
    }),
  )
  const json = {
    version: 1,
    image: 'sheet.png',
    name: asset.name,
    width,
    height,
    fps: asset.fps,
    origin: 'top-left',
    pivot:
      asset.kind === 'Actor'
        ? [16 * scale, 30 * scale]
        : [Math.floor((n * scale) / 2), Math.floor((n * scale) / 2)],
    ...(tiles ? { bits: ['NW', 'NE', 'SE', 'SW'] } : {}),
    colors: colors(asset),
    frames,
  }
  return { png: PNG.sync.write(png), json }
}
export function pack(asset) {
  const { png, json } = render(asset)
  return Buffer.from(
    zipSync({
      'sheet.png': png,
      'sheet.json': strToU8(JSON.stringify(json, null, 2)),
      'source.json': strToU8(JSON.stringify(asset)),
    }),
  )
}
export const idSchema = z.uuid()
export async function save(input, base = root) {
  const asset = schema.parse(input),
    id = randomUUID(),
    folder = join(base, id)
  const { png, json } = render(asset)
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'sheet.png'), png)
  await writeFile(join(folder, 'sheet.json'), JSON.stringify(json, null, 2))
  await writeFile(join(folder, 'source.json'), JSON.stringify(asset))
  const info = { id, name: asset.name, kind: asset.kind, date: new Date().toISOString(), folder }
  await writeFile(join(folder, 'info.json'), JSON.stringify(info))
  return info
}
export async function load(id, base = root) {
  return schema.parse(
    JSON.parse(await readFile(join(base, idSchema.parse(id), 'source.json'), 'utf8')),
  )
}
export async function list(base = root) {
  await mkdir(base, { recursive: true })
  const data = await Promise.all(
    (await readdir(base))
      .filter((id) => idSchema.safeParse(id).success)
      .map(async (id) => {
        try {
          return JSON.parse(await readFile(join(base, id, 'info.json'), 'utf8'))
        } catch {
          return null
        }
      }),
  )
  return data.filter(Boolean).sort((a, b) => b.date.localeCompare(a.date))
}
