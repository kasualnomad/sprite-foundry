import { assess } from './quality.js'
import { z } from 'zod'
import { PNG } from 'pngjs'
import { zipSync, strToU8 } from 'fflate'
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { library } from './paths.js'
import { rgb, colors, actor, terrain, styles, palette, dirs } from './web/art.js'
import { prepareReference, finishIcon } from './reference.js'
import { controls, timing, offsetY } from './web/motion.js'
const keyframe = z.strictObject({
  at: z.number().int().min(0).max(15),
  ...Object.fromEntries(
    Object.entries(controls).map(([key, [, min, max, step]]) => {
      const value = z.number().min(min).max(max)
      return [key, (step === 1 ? value.int() : value).optional()]
    }),
  ),
  blink: z.boolean().optional(),
})
export const clipSchema = z
  .strictObject({
    action: z.string().trim().min(1).max(32),
    frames: z.number().int().min(2).max(16),
    fps: z.number().int().min(1).max(24),
    loop: z.boolean(),
    keyframes: z.array(keyframe).min(2).max(16),
  })
  .refine(
    (c) =>
      c.keyframes.every(
        (k, i) => k.at < c.frames && (i === 0 ? k.at === 0 : k.at > c.keyframes[i - 1].at),
      ),
    'Start at frame zero and use increasing key indices below the frame count.',
  )
export const root = library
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
  size: z.union([z.literal(16), z.literal(32), z.literal(64)]).default(16),
  compareSeeds: z
    .boolean()
    .default(false)
    .describe(
      'For new shaded 32/64 px cutouts, compare four consecutive seeds and return them strongest first.',
    ),
  mascot: z
    .boolean()
    .default(true)
    .describe('Finish paired eyes on supported front-facing animal cutouts.'),
  polish: z
    .boolean()
    .default(true)
    .describe('Clean and light new 32/64 px art. Turn off for the original model palette.'),
  referenceId: z.uuid().optional().describe('Saved sprite ID. Only used for Icon generation.'),
  referenceTrack: z.number().int().min(0).default(0),
  referenceFrame: z.number().int().min(0).default(0),
  referenceMode: z.enum(['palette', 'remix', 'silhouette', 'scale']).default('palette'),
  strength: z
    .number()
    .min(0.1)
    .max(0.95)
    .default(0.3)
    .describe('Amount to change from the reference for remix or silhouette.'),
  matchColors: z
    .boolean()
    .default(false)
    .describe('Also constrain remix or silhouette to reference colors.'),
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
    clips: z.array(clipSchema).max(8).optional(),
    tracks: z
      .array(
        z.object({
          action: z.string().min(1).max(32),
          dir: z.string().max(5),
          frames: z.array(z.array(color.nullable()).max(16384)).min(1).max(32),
        }),
      )
      .min(1)
      .max(80),
  })
  .refine(
    (a) =>
      a.tracks.every((t) => t.frames.every((f) => f.length === a.size ** 2)) &&
      a.size ** 2 * a.tracks.length * Math.max(...a.tracks.map((t) => t.frames.length)) <=
        (a.kind === 'Actor' ? 1310720 : 524288),
    'Invalid sheet dimensions',
  )
  .refine((a) => {
    if (a.kind === 'Actor') {
      const clips = [
        { action: 'Walk', frames: 6 },
        { action: 'Idle', frames: 4 },
        ...(a.clips ?? []),
      ]
      return (
        a.size === 32 &&
        !!a.style &&
        new Set(clips.map((c) => c.action.toLowerCase())).size === clips.length &&
        a.tracks.length === 8 * clips.length &&
        a.tracks.every((t, i) => {
          const c = clips[Math.floor(i / 8)]
          return t.action === c.action && t.dir === dirs[i % 8] && t.frames.length === c.frames
        })
      )
    }
    return (
      !a.clips &&
      a.tracks.length === 1 &&
      (a.kind === 'Import' ||
        (a.kind === 'Icon' && [16, 32, 64].includes(a.size) && a.tracks[0].frames.length === 1) ||
        (a.kind === 'Tiles' && a.size === 16 && a.tracks[0].frames.length === 16))
    )
  }, 'Unexpected tracks for asset type')
let pending = 0,
  queue = Promise.resolve()
// Both sizes start with the same draft. Rank before refinement so 32 and 64
// offer the same seeds in the same order, with no extra passes for one seed.
async function drawSet(s, guide, highres, signal, progress) {
  const count = s.compareSeeds && !guide ? 4 : 1
  const drafts = []
  const steps = 24,
    refinement = 40,
    strength = 0.45
  const total = count * (steps + (s.size === 64 ? Math.ceil(refinement * strength) : 0))
  let offset = 0
  const notify = (i) => progress?.(offset + i, total)
  for (let i = 0; i < count; i++) {
    signal?.throwIfAborted()
    const seed = (s.seed + i) % 2147483648
    const draft = { ...s, size: 32, seed, steps }
    const bytes = await highres({ ...draft, signal, progress: notify })
    offset += steps
    const details = {}
    const icon = finishIcon(draft, bytes, guide, palette(s.style), 1, details)
    const pixels = icon.tracks[0].frames[0]
    drafts.push({ icon, pixels, penalty: count === 1 ? 0 : assess(pixels, 32, details).penalty })
  }
  drafts.sort((a, b) => a.penalty - b.penalty)
  const results = []
  for (const { icon, pixels } of drafts) {
    const variant = results.length + 1
    if (s.size === 32) {
      results.push({ ...icon, variant })
      continue
    }
    const layout = prepareReference({ size: 32, pixels }, 64, 'remix')
    const refine = { ...s, seed: icon.seed, strength }
    const data = await highres({
      ...refine,
      steps: refinement,
      initial: layout.initial,
      signal,
      progress: notify,
    })
    offset += Math.ceil(refinement * strength)
    results.push(
      finishIcon(refine, data, { ...layout, palette: guide?.palette }, palette(s.style), variant),
    )
  }
  return results
}
export async function generate(options, { progress, signal } = {}) {
  const s = settings.parse(options)
  if (s.kind === 'Actor') return [actor(s.style, s.hat, s.seed)]
  if (s.kind === 'Tiles') return [terrain(s.style, s.seed)]
  if (pending >= 4) throw Error('Queue full. Try again shortly.')
  pending++
  const task = queue.then(async () => {
    signal?.throwIfAborted()
    let source = options.reference
    if (s.referenceId) {
      const ref = await load(s.referenceId)
      source = { size: ref.size, pixels: ref.tracks[s.referenceTrack]?.frames[s.referenceFrame] }
      if (!source.pixels) throw Error('Reference frame out of range.')
    }
    if (!source && (s.matchColors || s.referenceMode !== 'palette'))
      throw Error('Choose a reference image first.')
    const guide = source ? prepareReference(source, s.size, s.referenceMode) : null
    const finish = (bytes, i) => finishIcon(s, bytes, guide, palette(s.style), i + 1)
    if (s.referenceMode === 'scale') return [finish(null, 0)]
    if (s.size !== 16) {
      const { highres } = await import('./highres.js')
      if (s.transparent && s.polish && !guide?.mask)
        return drawSet(s, guide, highres, signal, progress)
      const data = await highres({ ...s, initial: guide?.initial, signal, progress })
      return [finish(data, 0)]
    }
    const { sample } = await import('./diffusion.js')
    const data = await sample(s.prompt, s.seed, 4, 24, (step, total) => {
      signal?.throwIfAborted()
      progress?.(step, total)
    })
    return Array.from({ length: 4 }, (_, i) => finish(data.subarray(i * 768, (i + 1) * 768), i))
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
        ...(asset.clips?.length ? { offsetY: offsetY(asset, action, j) * scale } : {}),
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
    version: asset.clips?.length ? 2 : 1,
    image: 'sheet.png',
    name: asset.name,
    width,
    height,
    fps: asset.fps,
    origin: 'top-left',
    ...(asset.clips?.length
      ? {
          animations: [...new Set(tracks.map((t) => t.action))].map((action) => {
            const { fps, loop } = timing(asset, action)
            return { action, fps, loop }
          }),
        }
      : {}),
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
export async function save(input, base = root, { parentId, via = 'editor', note } = {}) {
  if (parentId) await readFile(join(base, idSchema.parse(parentId), 'info.json'))
  if (note) note = z.string().trim().max(240).parse(note)
  const asset = schema.parse(input),
    id = randomUUID(),
    folder = join(base, id)
  const { png, json } = render(asset)
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'sheet.png'), png)
  await writeFile(join(folder, 'sheet.json'), JSON.stringify(json, null, 2))
  await writeFile(join(folder, 'source.json'), JSON.stringify(asset))
  const info = {
    id,
    name: asset.name,
    kind: asset.kind,
    date: new Date().toISOString(),
    folder,
    via,
    parentId,
    note,
  }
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
