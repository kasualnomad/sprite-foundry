// Build the full kit and show each item once in the README.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { zipSync } from 'fflate'
import { inventory } from '../items.js'
import { render } from '../assets.js'
import { pigments } from '../web/items.js'

const files = { LICENSE: readFileSync('LICENSE') }
const themes = Object.keys(pigments)
const selection = ['Ember', 'Thistle', 'Glacier', 'Fern', 'Tidepool', 'Ember', 'Fern', 'Thistle']
const cell = 192
const sheet = new PNG({ width: 4 * cell, height: 2 * cell })
for (const theme of themes) {
  const kit = inventory(theme)
  for (const [file, data] of Object.entries(kit.files)) files[theme + '/' + file] = data
  for (const [i, sprite] of kit.sprites.entries()) {
    if (selection[i] !== theme) continue
    const art = PNG.sync.read(render(sprite, 5).png)
    const x = (i % 4) * cell,
      y = Math.floor(i / 4) * cell
    const pad = (cell - art.width) / 2
    PNG.bitblt(art, sheet, 0, 0, art.width, art.height, x + pad, y + pad)
  }
}
for (let i = 0; i < sheet.data.length; i += 4) {
  if (!sheet.data[i + 3]) sheet.data.set([35, 37, 54, 255], i)
}
mkdirSync('dist/release', { recursive: true })
writeFileSync(
  'dist/release/Sprite-Foundry-Items.zip',
  zipSync(files, { mtime: new Date(2026, 0, 1) }),
)
writeFileSync('docs/items.png', PNG.sync.write(sheet))
