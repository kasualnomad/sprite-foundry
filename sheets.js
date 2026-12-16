// Prepare transparent, evenly spaced generator or artist sheets without a model or a server.
import { readFile, mkdir, stat } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { PNG } from 'pngjs'
import { z } from 'zod'
import { schema } from './assets.js'
import { portableFiles, writeBundle, bake } from './portable.js'
import { hex } from './web/art.js'

const int = (max) => z.number().int().positive().max(max)
const label = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/)
const direction = z.enum(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'])
const sheet = z.strictObject({
  file: z.string().min(1),
  columns: int(32),
  rows: int(32),
  action: label,
  snap: z.boolean().default(true),
  // Optional fraction of the canvas to lock to one representative pose.
  holdTop: z.number().min(0).max(0.8).default(0),
  // Directions split a turn sheet into stills. A single direction denotes a clip.
  directions: z.array(direction).min(1).max(8).optional(),
  dir: direction.optional(),
  align: z.enum(['grid', 'center', 'head']).default('grid'),
})
const plan = z.strictObject({
  name: z.string().trim().min(1).max(140),
  fps: int(24).default(10),
  sizes: z
    .array(z.union([z.literal(32), z.literal(64)]))
    .min(1)
    .max(2)
    .default([32, 64]),
  colors: int(64).min(4).default(24),
  sheets: z.array(sheet).min(1).max(16),
})

function check(spec) {
  if (new Set(spec.sizes).size !== spec.sizes.length) throw Error('Duplicate output size')
  const seen = new Set()
  let longest = 0
  for (const s of spec.sheets) {
    const count = s.columns * s.rows
    if (s.holdTop && (s.directions || count < 2)) throw Error('holdTop requires an animation')
    if (count > 32 || (s.directions && (s.dir || s.directions.length !== count)))
      throw Error('Expected up to 32 cells and either one clip direction or one direction per cell')
    longest = Math.max(longest, s.directions ? 1 : count)
    for (const dir of s.directions ?? [s.dir ?? '']) {
      const key = (s.action + (dir ? '_' + dir : '')).toLowerCase()
      if (seen.has(key)) throw Error('Duplicate clip name')
      seen.add(key)
    }
  }
  if (seen.size * longest > 128)
    throw Error('Use a smaller sheet collection (128 atlas cells maximum)')
}

// Recover bounds at source resolution before picking one common scale for the sheet.
function locate(p, s, i) {
  const col = i % s.columns,
    row = Math.floor(i / s.columns)
  const x0 = Math.round((col * p.width) / s.columns),
    x1 = Math.round(((col + 1) * p.width) / s.columns)
  const y0 = Math.round((row * p.height) / s.rows),
    y1 = Math.round(((row + 1) * p.height) / s.rows)
  let left = x1,
    top = y1,
    right = x0,
    bottom = y0
  const spans = []
  for (let y = y0; y < y1; y++) {
    let a = x1,
      b = x0
    for (let x = x0; x < x1; x++) {
      if (p.data[4 * (y * p.width + x) + 3] < 128) continue
      a = Math.min(a, x)
      b = Math.max(b, x + 1)
    }
    if (a < b) {
      spans.push([y, (a + b) / 2])
      left = Math.min(left, a)
      right = Math.max(right, b)
      top = Math.min(top, y)
      bottom = y + 1
    }
  }
  const where = s.action + ' cell ' + (i + 1)
  if (!spans.length) throw Error(where + ' is empty')
  if (left === x0 || right === x1 || top === y0 || bottom === y1)
    throw Error(where + ' touches a cell edge. Check transparency, padding and grid.')
  const height = bottom - top
  let anchor = (x0 + x1) / 2
  if (s.align === 'center') anchor = (left + right) / 2
  if (s.align === 'head') {
    const centers = spans
      .filter(([y]) => y >= top + height * 0.18 && y < top + height * 0.36)
      .map(([, x]) => x)
      .sort((a, b) => a - b)
    anchor = centers[Math.floor(centers.length / 2)] ?? (left + right) / 2
  }
  return { left, top, right, bottom, anchor, height }
}

function unpack(p, s) {
  const cells = Array.from({ length: s.columns * s.rows }, (_, i) => locate(p, s, i))
  const extent = Math.max(
    ...cells.map((c) => Math.max(c.height, 2 * (c.anchor - c.left), 2 * (c.right - c.anchor))),
  )
  return { cells, extent }
}

const dist = ([r, g, b], [x, y, z]) => 2 * (r - x) ** 2 + 3 * (g - y) ** 2 + (b - z) ** 2

// Vote among nearby source colors with a center-weighted kernel. This keeps a
// crisp boundary between ink and fill. Tiny specular highlights get a lower
// coverage threshold so eye glints survive shrinking. Ignore hidden RGB.
function sample(p, c, x, y, step) {
  if (x >= c.right || x + step <= c.left || y >= c.bottom || y + step <= c.top) return null
  const n = Math.max(1, Math.min(16, Math.ceil(step)))
  const groups = []
  let covered = 0,
    glints = 0
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const ax = (i + 0.5) / n,
        ay = (j + 0.5) / n
      const u = Math.floor(x + ax * step),
        v = Math.floor(y + ay * step)
      if (u < c.left || u >= c.right || v < c.top || v >= c.bottom) continue
      const k = (u + v * p.width) * 4
      if (p.data[k + 3] < 128) continue
      covered++
      const color = [p.data[k], p.data[k + 1], p.data[k + 2]]
      if (Math.min(...color) > 210) glints++
      const w = 1.1 - Math.min(1, 3 * ((ax - 0.5) ** 2 + (ay - 0.5) ** 2))
      let bin = groups.find((g) => dist(g.color, color) < 3500)
      if (!bin) {
        bin = { color, weight: 0 }
        groups.push(bin)
      }
      bin.weight += w
      for (let q = 0; q < 3; q++) bin.color[q] += ((color[q] - bin.color[q]) * w) / bin.weight
    }
  if (covered < n * n * 0.44) return null
  const light = glints >= n * n * 0.3 ? groups.filter((g) => Math.min(...g.color) > 205) : []
  return (light.length ? light : groups)
    .reduce((a, b) => (a.weight >= b.weight ? a : b))
    .color.map(Math.round)
}

// Find the fraction of a pixel that places the most ink and shade transitions
// on pixel boundaries. Share the offset across an entire animation.
function phase(p, cells, step) {
  if (step <= 1) return [0, 0]
  const offsets = [0, 0]
  const spin = (2 * Math.PI) / step
  const data = p.data
  const pixel = (x, y) => 4 * (y * p.width + x)
  function weight(k, j) {
    const empty = data[k + 3] < 128
    const neighborEmpty = data[j + 3] < 128
    if (empty !== neighborEmpty) return 1
    if (empty) return 0
    const v =
      Math.abs(data[k] - data[j]) +
      Math.abs(data[k + 1] - data[j + 1]) +
      Math.abs(data[k + 2] - data[j + 2])
    return Math.max(0, Math.min(1, (v - 60) / 200))
  }
  for (const axis of [0, 1]) {
    let re = 0,
      im = 0,
      total = 0
    for (const c of cells) {
      const lo = axis ? c.top : c.left,
        hi = axis ? c.bottom : c.right
      const a = axis ? c.left : c.top,
        b = axis ? c.right : c.bottom
      const origin = axis ? c.bottom : c.anchor
      for (let z = lo; z <= hi; z++) {
        let strength = 0
        for (let i = a; i < b; i++) {
          const k = axis ? pixel(i, z) : pixel(z, i)
          strength += weight(k, k - (axis ? 4 * p.width : 4))
        }
        re += strength * Math.cos((z - origin) * spin)
        im += strength * Math.sin((z - origin) * spin)
        total += strength
      }
    }
    if (Math.hypot(re, im) > 0.08 * total)
      offsets[axis] = Math.max(-0.37, Math.min(0.37, Math.atan2(im, re) / (2 * Math.PI)))
  }
  return offsets
}

function raster(p, cell, step, size, margin, [dx, dy]) {
  const frame = Array(size * size).fill(null)
  for (let y = margin; y < size - margin; y++)
    for (let x = margin; x < size - margin; x++)
      frame[y * size + x] = sample(
        p,
        cell,
        cell.anchor + (x - size / 2 + dx) * step,
        cell.bottom + (y - size + margin + dy) * step,
        step,
      )
  if (!frame.some(Boolean))
    throw Error('One frame disappeared at ' + size + ' px. Check scale and padding.')
  return frame
}

// A single palette fit across all poses and clips of a character. Farthest-point
// initialization with sublinear frequency weighting retains small highlights.
function quantize(tracks, limit) {
  const frames = tracks.flatMap((t) => t.frames)
  const hist = new Map()
  for (const frame of frames)
    for (const p of frame)
      if (p) {
        const key = (p[0] << 16) | (p[1] << 8) | p[2]
        if (!hist.has(key)) hist.set(key, { p, count: 0, error: Infinity })
        hist.get(key).count++
      }
  const items = [...hist.values()]
  const centers = []
  let next = items.reduce((a, b) => (a.count >= b.count ? a : b))
  while (centers.length < limit) {
    const chosen = next.p
    centers.push(chosen)
    let max = 0
    for (const v of items) {
      v.error = Math.min(v.error, dist(chosen, v.p))
      const score = v.error * Math.sqrt(v.count)
      if (score > max) {
        max = score
        next = v
      }
    }
    if (!max) break
  }
  for (let iter = 0; iter <= 8; iter++) {
    const sums = centers.map(() => [0, 0, 0, 0])
    for (const item of items) {
      let d = Infinity
      for (const [k, c] of centers.entries()) {
        const error = dist(c, item.p)
        if (error < d) {
          item.index = k
          d = error
        }
      }
      const a = sums[item.index]
      a[3] += item.count
      for (let q = 0; q < 3; q++) a[q] += item.p[q] * item.count
    }
    if (iter < 8)
      sums.forEach(([r, g, b, n], i) => {
        if (n) centers[i] = [r, g, b].map((v) => Math.round(v / n))
      })
  }
  const palette = centers.map((c) => hex(c))
  for (const frame of frames)
    frame.forEach((p, i) => {
      if (p) frame[i] = palette[hist.get((p[0] << 16) | (p[1] << 8) | p[2]).index]
    })
}

function stabilize(frames, rows, size) {
  // Choose the real crop nearest to all the other poses, avoiding an averaged face.
  if (!rows) return
  const end = rows * size
  const counts = Array.from({ length: end }, () => new Map())
  for (const f of frames) {
    counts.forEach((hist, i) => hist.set(f[i], 1 + (hist.get(f[i]) ?? 0)))
  }
  const scores = frames.map((f) => counts.reduce((sum, hist, i) => sum + hist.get(f[i]), 0))
  const chosen = frames[scores.indexOf(Math.max(...scores))]
  for (const f of frames) for (let i = 0; i < end; i++) f[i] = chosen[i]
}

// Use the existing engine exports. The editor reads one Import track at a time,
// so each clip gets its own editable source and all clips share the game atlas.
export function prepare(planInput, images) {
  const spec = plan.parse(planInput)
  check(spec)
  if (images.length !== spec.sheets.length) throw Error('Expected one PNG per sheet')
  return convert(spec, images)
}

function convert(spec, images) {
  const files = {},
    outputs = []
  const sources = spec.sheets.map((s, i) => unpack(images[i], s))
  for (const size of spec.sizes) {
    const margin = size / 16
    const tracks = [],
      locks = []
    for (const [i, s] of spec.sheets.entries()) {
      const { cells, extent } = sources[i]
      const step = extent / (size - 2 * margin)
      const shared = !s.snap ? [0, 0] : s.directions ? null : phase(images[i], cells, step)
      const frames = cells.map((c) =>
        raster(images[i], c, step, size, margin, shared ?? phase(images[i], [c], step)),
      )
      if (s.directions)
        frames.forEach((frame, j) =>
          tracks.push({ action: s.action, dir: s.directions[j], frames: [frame] }),
        )
      else {
        tracks.push({ action: s.action, dir: s.dir ?? '', frames })
        if (s.holdTop) locks.push({ frames, rows: Math.round(size * s.holdTop) })
      }
    }
    quantize(tracks, spec.colors)
    for (const { frames, rows } of locks) stabilize(frames, rows, size)
    const palette = [...new Set(tracks.flatMap((t) => t.frames.flat()).filter(Boolean))]
    const asset = {
      name: spec.name,
      kind: 'Import',
      size,
      fps: spec.fps,
      transparent: true,
      tracks,
    }
    const { files: bundle, manifest } = clipFiles(asset, [size / 2, size - margin])
    for (const [name, bytes] of Object.entries(bundle)) files[size + '/' + name] = bytes
    outputs.push({
      size,
      margin,
      palette,
      clips: manifest.clips.map((c) => ({ name: c.name, frames: c.frames.length })),
    })
  }
  files['report.json'] = Buffer.from(JSON.stringify({ name: spec.name, outputs, sources }, null, 2))
  return { files, outputs }
}

export function clipFiles(asset, pivot) {
  const baked = bake(asset)
  baked.manifest.pivot = pivot
  const bundle = portableFiles(asset, true, baked)
  delete bundle['source.json']
  for (const [i, track] of asset.tracks.entries()) {
    const clipName = baked.manifest.clips[i].name
    const single = schema.parse({
      ...asset,
      name: asset.name.slice(0, 110) + ' · ' + clipName,
      tracks: [track],
    })
    bundle['editable/' + clipName + '.json'] = Buffer.from(JSON.stringify(single))
  }
  return { files: bundle, manifest: baked.manifest }
}

export async function prepareFiles(path, destination) {
  if (!path || !destination) throw Error('Use prepare-sprites plan.json new-folder')
  if ((await stat(path)).size > 1024 * 1024) throw Error('Expected a small JSON sheet recipe')
  const spec = plan.parse(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')))
  check(spec)
  const images = []
  let pixels = 0
  for (const s of spec.sheets) {
    const file = resolve(dirname(path), s.file)
    if ((await stat(file)).size > 32 * 1024 * 1024) throw Error('Expected PNG up to 32 MiB')
    const bytes = await readFile(file)
    if (bytes.length < 33 || bytes.toString('hex', 0, 8) !== '89504e470d0a1a0a')
      throw Error('Expected PNG')
    const width = bytes.readUInt32BE(16),
      height = bytes.readUInt32BE(20)
    pixels += width * height
    if (width > 8192 || height > 8192 || pixels > 24 * 1024 * 1024)
      throw Error('Sheet plan exceeds pixel budget')
    images.push(PNG.sync.read(bytes))
  }
  const { files, outputs } = convert(spec, images)
  const folder = resolve(destination)
  await mkdir(folder)
  await writeBundle(folder, files)
  return { folder, outputs }
}
