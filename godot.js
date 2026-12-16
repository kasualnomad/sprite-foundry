import { PNG } from 'pngjs'
import { strToU8, zipSync } from 'fflate'
import { bake } from './portable.js'

export function godotFiles(a, baked) {
  if (a.kind === 'Tiles') throw Error('Use the terrain atlas export for Tiles.')
  const { atlas, manifest } = baked ?? bake(a)
  const regions = [],
    clips = []
  let i = 0
  for (const { name, frames, fps, loop } of manifest.clips) {
    const refs = []
    for (const f of frames) {
      i++
      regions.push(
        '[sub_resource type="AtlasTexture" id="Cell_' +
          i +
          '"]\natlas = ExtResource("1")\nregion = Rect2(' +
          [f.x, f.y, f.w, f.h].join(', ') +
          ')',
      )
      refs.push('{"duration": 1.0, "texture": SubResource("Cell_' + i + '")}')
    }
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
  const first = manifest.clips[0].name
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
      -manifest.pivot[0] +
      ', ' +
      -manifest.pivot[1] +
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
