import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { library } from './paths.js'
import { idSchema, load } from './assets.js'

export async function history(id) {
  const entries = [],
    seen = new Set()
  while (id && !seen.has(id)) {
    const info = JSON.parse(await readFile(join(library, idSchema.parse(id), 'info.json'), 'utf8'))
    seen.add(id)
    entries.push(info)
    id = info.parentId
  }
  return entries
}
export async function changes(before, after) {
  const [a, b] = await Promise.all([load(before), load(after)])
  if (a.size !== b.size) throw Error('Compare sprites with the same cell size.')
  let changedPixels = 0
  const frames = []
  for (let t = 0; t < Math.max(a.tracks.length, b.tracks.length); t++) {
    const old = a.tracks[t],
      now = b.tracks[t]
    const count = Math.max(old?.frames.length || 0, now?.frames.length || 0)
    for (let j = 0; j < count; j++) {
      const u = old?.frames[j],
        v = now?.frames[j]
      let changed = 0
      for (let k = 0; k < a.size ** 2; k++) if ((u?.[k] ?? null) !== (v?.[k] ?? null)) changed++
      if (changed || !u || !v) {
        frames.push({
          track: t,
          action: (now || old).action,
          dir: (now || old).dir,
          frame: j,
          changed,
        })
        changedPixels += changed
      }
    }
  }
  const metadata = ({ tracks, ...rest }) =>
    JSON.stringify({ ...rest, tracks: tracks.map(({ action, dir }) => [action, dir]) })
  return { before, after, changedPixels, frames, metadataChanged: metadata(a) !== metadata(b) }
}
