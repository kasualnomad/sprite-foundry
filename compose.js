// Integer cel animation. A layer can reuse one drawing in several frames at
// different positions. The JSON recipe contains the full art and timing.
import { readFileSync } from 'node:fs'
import { mkdir, readFile, stat } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { PNG } from 'pngjs'
import { hex } from './web/art.js'
import { z } from 'zod'
import { clipFiles } from './sheets.js'
import { writeBundle } from './portable.js'

const positive = (max) => z.number().int().min(1).max(max)
const coord = z.number().int().min(-64).max(64)
const label = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/)
const facing = z.enum(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'])
const opposite = { E: 'W', NE: 'NW', SE: 'SW', W: 'E', NW: 'NE', SW: 'SE' }
const pose = z.tuple([label, coord, coord]).nullable()
const layer = z.strictObject({
  name: z.string().trim().min(1).max(64),
  poses: z.array(pose).min(1).max(32),
})
const recipe = z.strictObject({
  name: z.string().trim().min(1).max(110),
  size: z.union([z.literal(32), z.literal(64)]),
  fps: positive(24),
  pivot: z.tuple([coord, coord]),
  palette: z.record(z.string().regex(/^[A-Za-z0-9]$/), z.string().regex(/^#[A-Fa-f0-9]{6}$/)),
  cels: z.record(
    label,
    z
      .array(z.string().regex(/^[.A-Za-z0-9]{1,64}$/))
      .min(1)
      .max(64),
  ),
  clips: z
    .array(
      z.strictObject({
        action: label,
        dir: facing.optional(),
        mirror: z.boolean().default(false),
        frames: positive(32),
        layers: z.array(layer).min(1).max(32),
      }),
    )
    .min(1)
    .max(32),
})

function drawings(spec) {
  const out = new Map()
  for (const [name, rows] of Object.entries(spec.cels)) {
    const pixels = []
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const key = row[x]
        if (key === '.') continue
        const color = spec.palette[key]
        if (!color) throw Error('Unknown color ' + key + ' in ' + name)
        pixels.push([x, y, color])
      }
    })
    if (!pixels.length) throw Error('Empty cel ' + name)
    out.set(name, pixels)
  }
  return out
}

function renderClip({ action, dir = '', layers, frames }, size, cels) {
  const cells = Array.from({ length: frames }, () => Array(size * size).fill(null))
  for (const { name, poses } of layers) {
    if (frames % poses.length)
      throw Error(action + ' / ' + name + ' must repeat evenly in ' + frames + ' frames')
    for (const [i, frame] of cells.entries()) {
      const current = poses[i % poses.length]
      if (!current) continue
      const [key, x, y] = current
      const pixels = cels.get(key)
      if (!pixels) throw Error('Unknown cel ' + key + ' in ' + name)
      for (const [dx, dy, c] of pixels) {
        const u = x + dx,
          v = y + dy
        if (u < 0 || u >= size || v < 0 || v >= size)
          throw Error(action + ' frame ' + (i + 1) + ' clips ' + name + ' at ' + u + ', ' + v)
        frame[v * size + u] = c
      }
    }
  }
  if (cells.some((f) => !f.some(Boolean))) throw Error('Empty frame in ' + action)
  return { action, dir, frames: cells }
}

function flip(track, size) {
  return {
    ...track,
    dir: opposite[track.dir],
    frames: track.frames.map((f) => f.map((_, i) => f[i + size - 1 - 2 * (i % size)])),
  }
}

const maxBytes = 2 * 1024 * 1024
const preview = readFileSync(new URL('./web/preview.html', import.meta.url), 'utf8')

function parse(input) {
  const spec = recipe.parse(input)
  const names = new Set()
  for (const key of Object.keys(spec.cels)) {
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(key) || names.has(key.toLowerCase()))
      throw Error('Use portable, case-insensitively unique cel names. Check ' + key)
    names.add(key.toLowerCase())
  }
  if (names.size > 256) throw Error('Use up to 256 cels')
  return spec
}

const dimensions = (rows) => [Math.max(...rows.map((row) => row.length)), rows.length]

function celImage(rows, pixels) {
  const [width, height] = dimensions(rows)
  const pic = new PNG({ width, height })
  for (const [x, y, color] of pixels) {
    const k = 4 * (x + width * y)
    pic.data.writeUIntBE(Number.parseInt(color.slice(1), 16), k, 3)
    pic.data[k + 3] = 255
  }
  return PNG.sync.write(pic)
}

// Opt in to artist edits. Keep the original palette keys and allocate new
// ones for exact RGB additions. Never silently quantize the artist's work.
async function readCels(spec, folder) {
  const keys = new Map(Object.entries(spec.palette).map(([k, c]) => [c.toLowerCase(), k]))
  const free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'].filter(
    (k) => !Object.hasOwn(spec.palette, k),
  )
  for (const [name, rows] of Object.entries(spec.cels)) {
    const path = resolve(folder, 'cels', name + '.png')
    const [w, h] = dimensions(rows)
    if ((await stat(path)).size > 1024 * 1024) throw Error(name + ' PNG exceeds 1 MiB')
    const bytes = await readFile(path)
    if (bytes.length < 24 || bytes.readUInt32BE(16) !== w || bytes.readUInt32BE(20) !== h)
      throw Error('Keep ' + name + ' at ' + w + 'x' + h)
    const { data } = PNG.sync.read(bytes)
    spec.cels[name] = rows.map((row, y) => {
      let next = ''
      for (let x = 0; x < w; x++) {
        const k = 4 * (y * w + x)
        if (!data[k + 3]) {
          next += '.'
          continue
        }
        if (data[k + 3] !== 255) throw Error(name + ' requires fully opaque or transparent pixels')
        const c = hex(data.subarray(k, k + 3))
        if (!keys.has(c)) {
          if (!free.length) throw Error('No free palette key in ' + name + ' (62 colors maximum)')
          const token = free.shift()
          keys.set(c, token)
          spec.palette[token] = c
        }
        next += keys.get(c)
      }
      return next
    })
  }
}

export function compose(input) {
  return build(parse(input))
}

function build(spec) {
  const { name, size, pivot, fps, clips } = spec
  if (pivot.some((v) => v < 0 || v > size)) throw Error('Pivot outside canvas')
  const seen = new Set()
  for (const { action, dir = '', mirror } of clips) {
    if (mirror && (!opposite[dir] || pivot[0] !== size / 2))
      throw Error('Mirroring requires an east or west component and a centered horizontal pivot')
    for (const d of mirror ? [dir, opposite[dir]] : [dir]) {
      const k = (action + (d ? '_' + d : '')).toLowerCase()
      if (seen.has(k)) throw Error('Duplicate clip ' + k)
      seen.add(k)
    }
  }
  if (seen.size * Math.max(...clips.map((c) => c.frames)) > 128)
    throw Error('Limit the atlas to 128 cells')
  const cels = drawings(spec)
  const tracks = clips.flatMap((c) => {
    const t = renderClip(c, size, cels)
    return c.mirror ? [t, flip(t, size)] : [t]
  })
  const { files } = clipFiles({ name, kind: 'Import', size, fps, transparent: true, tracks }, pivot)
  for (const [key, pixels] of cels) files['cels/' + key + '.png'] = celImage(spec.cels[key], pixels)
  const pretty = Buffer.from(JSON.stringify(spec, null, 2))
  files['motion.json'] = pretty.length <= maxBytes ? pretty : Buffer.from(JSON.stringify(spec))
  if (files['motion.json'].length > maxBytes) throw Error('Motion JSON exceeds 2 MiB')
  // Keep user text inside the JSON script even if a label contains HTML.
  const payload = JSON.stringify(spec).replaceAll('<', '\\u003c')
  files['preview.html'] = Buffer.from(preview.replace('__MOTION__', () => payload))
  return files
}

export async function composeFiles(source, out, fromPng = false) {
  if (!source || !out) throw Error('Use compose-sprites motion.json new-folder')
  if ((await stat(source)).size > maxBytes) throw Error('Motion JSON exceeds 2 MiB')
  const spec = parse(JSON.parse((await readFile(source, 'utf8')).replace(/^\uFEFF/, '')))
  if (fromPng) await readCels(spec, dirname(source))
  const files = build(spec)
  const folder = resolve(out)
  await mkdir(folder)
  return writeBundle(folder, files)
}
