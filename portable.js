import { PNG } from 'pngjs'
import { strToU8, zipSync } from 'fflate'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { render } from './assets.js'
import { timing } from './web/motion.js'

// IDs are file stems as well as texture keys. Retain original labels separately.
function uniqueName(label, seen) {
  let stem = label.replace(/[^a-zA-Z0-9_-]+/g, '_')
  if (!/[A-Za-z0-9]/.test(stem)) stem = 'Clip'
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem) || Object.hasOwn(Object.prototype, stem))
    stem = 'Clip_' + stem
  let name = stem
  for (let i = 2; seen.has(name.toLowerCase()); i++) name = stem + '_' + i
  seen.add(name.toLowerCase())
  return name
}

// All portable consumers share one top-left pixel grid. The extra eight
// rows above each actor hold its full lift, including hand-edited pixels.
export function bake(a) {
  const { png, json } = render(a)
  const raw = PNG.sync.read(png)
  const actor = a.kind === 'Actor',
    tiles = a.kind === 'Tiles'
  const step = actor ? 40 : a.size
  const atlas = actor ? new PNG({ width: raw.width, height: step * a.tracks.length }) : raw
  const clips = [],
    seen = new Set()
  let cursor = 0
  for (const [row, track] of a.tracks.entries()) {
    const { action, dir } = track
    const { fps, loop } = timing(a, action)
    const label = action + (dir ? '_' + dir : '')
    let clip
    for (let i = 0; i < track.frames.length; i++) {
      const f = json.frames[cursor++]
      if (!i || tiles) {
        const name = uniqueName(tiles ? 'Terrain_' + String(i).padStart(2, '0') : label, seen)
        clip = { name, action, dir, fps, loop: !tiles && loop, frames: [] }
        if (tiles) clip.cornerMask = i
        clips.push(clip)
      }
      const y = actor ? row * step : f.y
      if (actor) PNG.bitblt(raw, atlas, f.x, f.y, f.w, f.h, f.x, y + 8 + (f.offsetY ?? 0))
      const key = clip.name + '_' + String(clip.frames.length).padStart(3, '0')
      clip.frames.push({ key, x: f.x, y, w: f.w, h: step })
    }
  }
  return {
    atlas,
    manifest: {
      version: 1,
      name: a.name,
      kind: a.kind,
      image: 'atlas.png',
      origin: 'top-left',
      width: atlas.width,
      height: atlas.height,
      pivot: actor ? [16, 38] : json.pivot,
      ...(tiles ? { cornerBits: { NW: 1, NE: 2, SE: 4, SW: 8 } } : {}),
      clips,
    },
  }
}

function jsonBytes(value) {
  return strToU8(JSON.stringify(value, null, 2))
}
function crop(atlas, { x, y, w, h }, count = 1) {
  const image = new PNG({ width: w * count, height: h })
  PNG.bitblt(atlas, image, x, y, image.width, h, 0, 0)
  return PNG.sync.write(image)
}

export function portableFiles(a, split = false, baked = bake(a)) {
  const { atlas, manifest } = baked
  const files = { 'atlas.png': PNG.sync.write(atlas), 'clips.json': jsonBytes(manifest) }
  const frames = Object.create(null),
    animations = Object.create(null)
  for (const clip of manifest.clips) {
    const keys = []
    for (const { key, ...rect } of clip.frames) {
      const { w, h } = rect
      frames[key] = {
        frame: rect,
        rotated: false,
        trimmed: false,
        spriteSourceSize: { x: 0, y: 0, w, h },
        sourceSize: { w, h },
      }
      keys.push(key)
      if (split) files['frames/' + key + '.png'] = crop(atlas, rect)
    }
    animations[clip.name] = keys
    if (split && keys.length > 1)
      files['strips/' + clip.name + '.png'] = crop(atlas, clip.frames[0], keys.length)
  }
  files['atlas.json'] = jsonBytes({
    frames,
    animations,
    meta: {
      image: manifest.image,
      size: { w: atlas.width, h: atlas.height },
      scale: '1',
      format: 'RGBA8888',
    },
  })
  files['source.json'] = strToU8(JSON.stringify(a))
  return files
}
export const portableZip = (a, split) => Buffer.from(zipSync(portableFiles(a, split)))

export async function writeBundle(folder, files) {
  const dirs = new Set(Object.keys(files).map((name) => dirname(join(folder, name))))
  for (const dir of dirs) await mkdir(dir, { recursive: true })
  for (const [name, bytes] of Object.entries(files))
    await writeFile(join(folder, name), bytes, { flag: 'wx' })
  return { folder, files: Object.keys(files) }
}
