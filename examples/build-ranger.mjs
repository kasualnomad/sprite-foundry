// Run from any folder with Node 24+. All generation here works without model weights.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const executable = fileURLToPath(new URL('../cli.js', import.meta.url))
const cli = (args, data) =>
  JSON.parse(
    execFileSync(process.execPath, [executable, ...args], {
      encoding: 'utf8',
      input: JSON.stringify(data),
    }),
  )
const call = (tool, data) => cli([tool, '-'], data)
const start = call('make_sprite', { kind: 'Actor', hat: 'Ranger', style: 'Tidepool', seed: 317 })
const run = call('create_animation', { id: start.id, preset: 'Run' })
const jump = call('create_animation', {
  id: run.id,
  preset: 'Jump',
  note: 'Check jump height in all eight directions.',
})
const review = call('validate_animation', { id: jump.id, action: 'Jump', dir: 'SE' })
const output = cli(['export', jump.id, resolve(process.argv[2] || 'ranger'), '--portable'])
console.log(JSON.stringify({ id: jump.id, review, output }, null, 2))
