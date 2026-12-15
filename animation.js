import { PNG } from 'pngjs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { render, root } from './assets.js'
import { timing, offsetY } from './web/motion.js'

function select(a, action, dir) {
  if (a.kind !== 'Actor') throw Error('Use an Actor created with make_sprite.')
  const tracks = a.tracks.filter((t) => t.action === action && (!dir || t.dir === dir))
  if (!tracks.length)
    throw Error(
      'No matching clip. Choose one of ' + [...new Set(a.tracks.map((t) => t.action))].join(', '),
    )
  return tracks
}
// A fixed overhead margin bakes jump motion into standalone strips. The
// full character atlas instead retains the original cells and offsetY.
export function strip(a, action, dir, scale = 1) {
  const tracks = select(a, action, dir)
  const { fps, loop } = timing(a, action)
  const cells = tracks[0].frames.length
  const n = a.size * scale,
    height = 40 * scale,
    width = cells * n
  const png = new PNG({ width, height: height * tracks.length })
  const frames = []
  for (const [row, t] of tracks.entries()) {
    const src = PNG.sync.read(render({ ...a, tracks: [t] }, scale).png)
    for (let i = 0; i < cells; i++) {
      const y = row * height
      PNG.bitblt(src, png, i * n, 0, n, n, i * n, y + (8 + offsetY(a, action, i)) * scale)
      frames.push({ dir: t.dir, index: i, x: i * n, y, w: n, h: height })
    }
  }
  return {
    png: PNG.sync.write(png),
    json: {
      image: 'strip.png',
      action,
      fps,
      loop,
      pivot: [16 * scale, 38 * scale],
      width,
      height: png.height,
      frames,
    },
  }
}
export async function exportClip(a, action, dir, base = root) {
  const { png, json } = strip(a, action, dir)
  const folder = join(base, 'exports', randomUUID())
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'strip.png'), png)
  await writeFile(join(folder, 'strip.json'), JSON.stringify(json, null, 2))
  return { folder, action, fps: json.fps, loop: json.loop, frameCount: json.frames.length }
}
export function inspectClip(a, action) {
  const warnings = []
  const rows = select(a, action)
  for (const t of rows) {
    const frames = t.frames
    if (
      frames.every((f) => f.every((v, i) => v === frames[0][i])) &&
      frames.every((_, i) => offsetY(a, action, i) === offsetY(a, action, 0))
    )
      warnings.push(t.dir + ' is static')
    frames.forEach((f, i) => {
      if (!f.some(Boolean)) warnings.push(t.dir + ' frame ' + i + ' is empty')
      else if (f.some((v, j) => v && (j % 32 === 0 || j % 32 === 31 || j >= 992)))
        warnings.push(t.dir + ' frame ' + i + ' touches a side or bottom edge')
    })
  }
  const { fps, loop } = timing(a, action)
  return {
    action,
    fps,
    loop,
    directions: rows.map((t) => t.dir),
    frames: rows[0].frames.length,
    warnings,
  }
}
