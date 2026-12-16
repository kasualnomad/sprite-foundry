// Apply exactly the editor's icon finishing pass. Return the original 32px alpha channel.
import { readFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import { render, settings } from '../../assets.js'
import { finishIcon } from '../../reference.js'

const { cases, levels } = JSON.parse(readFileSync(0, 'utf8'))
for (const level of levels) {
  const bytes = Buffer.from(level, 'base64')
  if (bytes.length !== 4096 * cases.length) throw Error('Missing samples')
  for (const [i, [prompt, seed]] of cases.entries()) {
    const s = settings.parse({ kind: 'Icon', size: 32, prompt, seed })
    const input = bytes.subarray(i * 4096, (i + 1) * 4096)
    const icon = finishIcon(s, input, null, [], 1)
    process.stdout.write(PNG.sync.read(render(icon, 1).png).data)
  }
}
