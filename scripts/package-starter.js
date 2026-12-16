import { mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { actor, terrain } from '../web/art.js'
import { installClip, presets } from '../web/motion.js'
import { schema } from '../assets.js'
import { portableFiles } from '../portable.js'

const base = 'examples/engines'
const files = { LICENSE: readFileSync('LICENSE') }
for (const file of readdirSync(base, { withFileTypes: true })) {
  if (file.isFile() && !file.name.startsWith('.') && /\.(md|html|js|css|py|cs)$/.test(file.name))
    files[file.name] = readFileSync(join(base, file.name))
}
const hero = actor()
for (const action of ['Run', 'Jump']) installClip(hero, presets[action])
const spec = JSON.parse(readFileSync('examples/coin.json', 'utf8'))
const coin = {
  kind: 'Import',
  name: spec.name,
  fps: spec.fps,
  size: spec.frames[0].length,
  tracks: [
    {
      action: 'Clip',
      dir: '',
      frames: spec.frames.map((rows) =>
        Array.from(rows.join(''), (c) => (c === '.' ? null : spec.palette[c])),
      ),
    },
  ],
}
const examples = []
for (const [key, asset] of Object.entries({ hero, coin, terrain: terrain('Fern', 317) })) {
  const pack = portableFiles(schema.parse(asset), true)
  for (const [name, bytes] of Object.entries(pack)) files[key + '/' + name] = bytes
  examples.push({ data: JSON.parse(Buffer.from(pack['clips.json'])), src: key + '/atlas.png' })
}
// Embed the manifests so browsers need no local HTTP server to read JSON.
files['index.html'] = strToU8(
  files['index.html']
    .toString('utf8')
    .replace(
      /id="examples">\s*\[\]/,
      () => 'id="examples">' + JSON.stringify(examples).replaceAll('<', '\\u003c'),
    ),
)
if (!Buffer.from(files['index.html']).includes('"src":"hero/atlas.png"'))
  throw Error('Missing starter manifests')
const archive = {}
for (const [path, bytes] of Object.entries(files)) {
  const file = join('dist', 'starter', path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, bytes)
  archive['Sprite-Foundry-Starter/' + path] = bytes
}
mkdirSync('dist/release', { recursive: true })
writeFileSync('dist/release/Sprite-Foundry-Starter.zip', zipSync(archive))
console.log('Open dist/starter/index.html or extract dist/release/Sprite-Foundry-Starter.zip.')
