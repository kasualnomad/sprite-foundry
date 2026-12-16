// Apply the editor's usual finishing pass to both rows.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { render, settings } from '../../assets.js'
import { finishIcon } from '../../reference.js'
const folder = process.argv[2]
const read = (name) => readFileSync(join(folder, name))
const prompts = JSON.parse(read('prompts.json'))
const seeds = existsSync(join(folder, 'replay.json')) ? JSON.parse(read('replay.json')).seeds : null
const board = new PNG({ width: 160 * prompts.length, height: 320 })
const changed = prompts.map(() => 0)
for (const [row, variant] of ['base', 'adapter'].entries()) {
  const bytes = read(variant + '.rgba')
  if (bytes.length !== prompts.length * 4096) throw Error('Unexpected RGBA length')
  for (const [i, prompt] of prompts.entries()) {
    const s = settings.parse({
      kind: 'Icon',
      size: 32,
      prompt,
      seed: seeds?.[i] ?? 4511 + i * 10,
    })
    const a = finishIcon(s, bytes.subarray(i * 4096, (i + 1) * 4096), null, [], 1)
    const pic = PNG.sync.read(render(a, 5).png)
    const bg = i % 2 ? [48, 50, 70, 255] : [37, 40, 58, 255]
    for (let k = 0; k < pic.data.length; k += 4) if (!pic.data[k + 3]) pic.data.set(bg, k)
    PNG.bitblt(pic, board, 0, 0, 160, 160, i * 160, row * 160)
  }
}
const offset = board.width * 160 * 4
for (let y = 0; y < 160; y += 5)
  for (let x = 0; x < board.width; x += 5) {
    const pos = 4 * (y * board.width + x)
    if (board.data.readUInt32BE(pos) !== board.data.readUInt32BE(offset + pos))
      changed[Math.floor(x / 160)]++
  }
console.log('Changed display pixels out of 1024 per sprite', changed)
writeFileSync(join(folder, 'comparison.png'), PNG.sync.write(board))
