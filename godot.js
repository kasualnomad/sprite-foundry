import { PNG } from 'pngjs'
import { strToU8, zipSync } from 'fflate'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { render } from './assets.js'
import { timing } from './web/motion.js'

// Pad above the head so custom jumps keep the same origin at the feet.
export function godotFiles(a) {
  if (a.kind === 'Tiles') throw Error('Use the terrain atlas export for Tiles.')
  const { png, json } = render(a)
  const actor = a.kind === 'Actor'
  const step = actor ? 40 : a.size
  const atlas = new PNG({ width: json.width, height: step * a.tracks.length })
  const raw = PNG.sync.read(png)
  const regions = [],
    clips = [],
    names = new Set()
  let i = 0
  for (const [row, t] of a.tracks.entries()) {
    const stem = t.action.replace(/[^a-zA-Z0-9_-]+/g, '_') + (t.dir ? '_' + t.dir : '')
    let name = stem
    while (names.has(name)) name += '_'
    names.add(name)
    const refs = []
    for (const _ of t.frames) {
      const f = json.frames[i++],
        y = row * step
      PNG.bitblt(raw, atlas, f.x, f.y, f.w, f.h, f.x, y + (actor ? 8 + (f.offsetY ?? 0) : 0))
      regions.push(
        '[sub_resource type="AtlasTexture" id="Cell_' +
          i +
          '"]\natlas = ExtResource("1")\nregion = Rect2(' +
          [f.x, y, a.size, step].join(', ') +
          ')',
      )
      refs.push('{"duration": 1.0, "texture": SubResource("Cell_' + i + '")}')
    }
    const { loop, fps } = timing(a, t.action)
    clips.push(
      '{"frames": [' +
        refs.join(', ') +
        '], "loop": ' +
        loop +
        ', "name": &"' +
        name +
        '", "speed": ' +
        fps +
        '.0}',
    )
  }
  const first = [...names][0]
  const frames = [
    '[gd_resource type="SpriteFrames" load_steps=' + (i + 2) + ' format=3]',
    '[ext_resource type="Texture2D" path="atlas.png" id="1"]',
    ...regions,
    '[resource]\nanimations = [' + clips.join(',\n') + ']\n',
  ].join('\n\n')
  const scene = [
    '[gd_scene load_steps=2 format=3]',
    '[ext_resource type="SpriteFrames" path="animations.tres" id="1"]',
    '[node name="Sprite" type="AnimatedSprite2D"]\ntexture_filter = 1\nsprite_frames = ExtResource("1")\nanimation = &"' +
      first +
      '"\nautoplay = "' +
      first +
      '"\ncentered = false\noffset = Vector2(' +
      -json.pivot[0] +
      ', ' +
      (actor ? -38 : -json.pivot[1]) +
      ')\n',
  ].join('\n\n')
  return {
    'atlas.png': PNG.sync.write(atlas),
    'animations.tres': strToU8(frames),
    'sprite.tscn': strToU8(scene),
    'source.json': strToU8(JSON.stringify(a)),
  }
}
export const godotZip = (a) => Buffer.from(zipSync(godotFiles(a)))
export async function writeBundle(folder, files) {
  await mkdir(folder, { recursive: true })
  for (const [name, bytes] of Object.entries(files))
    await writeFile(join(folder, name), bytes, { flag: 'wx' })
  return { folder, files: Object.keys(files) }
}
