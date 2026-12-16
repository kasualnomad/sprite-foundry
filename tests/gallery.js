// Manual visual regression sheet. Run from the repository root after installing
// the large model. Every row uses identical settings and the same four seeds.
import { writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { generate, render } from '../assets.js'

const extra = [
  'raccoon wearing a red bandana',
  'little gray mouse sitting, pink ears',
  'green turtle with a brown shell',
  'bat with yellow eyes and purple wings',
  'tiny bee with white wings',
  'round blue slime with a single green leaf',
  'wooden bucket filled with water',
  'iron mining pickaxe',
  'copper bell with a red ribbon',
  'brown leather traveling boots',
  'yellow pear with a green leaf',
  'glowing purple crystal on a stone base',
]
const additional = process.argv.includes('--extra')
const prompts = additional
  ? extra
  : [
      'cute forest fox wearing a blue scarf',
      'blue baby dragon, wings, cute, sitting',
      'orange tabby kitten sitting, green eyes',
      'knight in silver armor with a red cape',
      'glass bottle of blue potion with a cork stopper',
      'brass lantern with cyan glass',
      'red mushroom with white spots',
      'wooden treasure chest, gold trim',
      'cute round owl, front view',
      'cute white bunny with pink ears',
      'purple wizard hat with golden stars',
      'silver key with a red jewel',
    ]
const cell = 128,
  columns = 4
const board = new PNG({ width: columns * cell, height: Math.ceil(prompts.length / columns) * cell })
const all = new PNG({ width: 4 * cell, height: prompts.length * cell })
function put(image, a, x, y) {
  const sprite = PNG.sync.read(render(a, cell / a.size).png)
  const paper = (x + y) % 2 ? [47, 49, 69, 255] : [53, 56, 76, 255]
  for (let k = 0; k < sprite.data.length; k += 4) if (!sprite.data[k + 3]) sprite.data.set(paper, k)
  PNG.bitblt(sprite, image, 0, 0, cell, cell, x * cell, y * cell)
}
for (const [i, prompt] of prompts.entries()) {
  const drafts = await generate({
    kind: 'Icon',
    size: 32,
    seed: additional ? 2189 : 317,
    prompt,
    compareSeeds: true,
  })
  console.log(
    prompt,
    drafts.map((a) => a.seed),
  )
  put(board, drafts[0], i % columns, Math.floor(i / columns))
  drafts.forEach((a, x) => put(all, a, x, i))
}
writeFileSync(additional ? 'docs/field.png' : 'docs/gallery.png', PNG.sync.write(board))
writeFileSync(additional ? 'docs/field-candidates.png' : 'docs/candidates.png', PNG.sync.write(all))
