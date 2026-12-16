import { PNG } from 'pngjs'
import { strToU8 } from 'fflate'
import { render } from './assets.js'
import { itemNames, itemSprite } from './web/items.js'

export function inventory(theme) {
  const sprites = itemNames.map((name) => itemSprite(name, theme))
  const atlas = new PNG({ width: 128, height: 64 })
  const files = {},
    frames = []
  for (const [i, sprite] of sprites.entries()) {
    const name = itemNames[i].toLowerCase()
    const { png } = render(sprite)
    const x = (i % 4) * 32,
      y = (i >> 2) * 32
    PNG.bitblt(PNG.sync.read(png), atlas, 0, 0, 32, 32, x, y)
    frames.push({ name, x, y, w: 32, h: 32 })
    files['sprites/' + name + '.png'] = png
    files['editable/' + name + '.json'] = strToU8(JSON.stringify(sprite))
  }
  files['items.png'] = PNG.sync.write(atlas)
  files['items.json'] = strToU8(
    JSON.stringify(
      { image: 'items.png', theme, origin: 'top-left', pivot: [16, 16], frames },
      null,
      2,
    ),
  )
  return { sprites, files }
}
