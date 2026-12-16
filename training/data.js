// Every input is a specific 32 px drawing. Recolors stay in the same split.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { unzipSync } from 'fflate'

export const root = fileURLToPath(new URL('./pilot.local/', import.meta.url))
export const sha = (data) => createHash('sha256').update(data).digest('hex')
export const sources = [
  {
    author: 'Idylwild',
    license: 'CC0-1.0',
    source: 'https://opengameart.org/content/idylwilds-inventory',
    url: 'https://opengameart.org/sites/default/files/idylwilds_inventory.zip',
    file: 'inventory.zip',
    hash: 'ecf73c5d795eb94e409dc361fad51c78b5c640fe44eb44b13e55e572eecca5de',
  },
  {
    author: 'ArlanTR',
    license: 'CC0-1.0',
    source: 'https://opengameart.org/content/icons32x32',
    url: 'https://opengameart.org/sites/default/files/icons_32x32_7.png',
    file: 'icons_32x32_7.png',
    hash: '5224a11058ec2affcd528a47e6db34acf6a65931d69435afdde25a4b4d9d274a',
  },
]
export function verify(data, src) {
  if (sha(data) !== src.hash) throw Error('Unexpected source digest for ' + src.file)
  return data
}
export async function fetchData(folder = root) {
  const dest = join(folder, 'sources')
  mkdirSync(dest, { recursive: true })
  for (const src of sources) {
    const file = join(dest, src.file)
    if (existsSync(file)) {
      verify(readFileSync(file), src)
      continue
    }
    const response = await fetch(src.url, { signal: AbortSignal.timeout(30000) })
    if (!response.ok) throw Error('Fetch failed: ' + src.url + ' ' + response.status)
    const data = verify(Buffer.from(await response.arrayBuffer()), src)
    writeFileSync(file, data, { flag: 'wx' })
  }
}

const primary = {
  acorn: 'brown acorn with a cap',
  apple: 'red apple',
  basket: 'woven wicker basket',
  board: 'wooden plank',
  bone: 'white bone',
  bonemeal: 'small pile of white powder',
  book: 'closed red leather book',
  bread: 'loaf of bread',
  bucket: 'open wooden bucket',
  chain: 'silver metal chain',
  cloth: 'folded white cloth',
  copper_rod: 'fishing rod with line',
  egg: 'pale egg',
  gold_key: 'small golden key',
  grass: 'tuft of green grass',
  herb: 'green leafy herb',
  inkpot: 'dark ink bottle',
  iron_pickaxe: 'iron pickaxe with wooden handle',
  leather: 'rolled brown leather',
  log: 'wooden log',
  mug: 'gray metal mug',
  mushroom: 'red mushroom with white dots',
  parchment: 'sheet of parchment',
  plate: 'round metal plate',
  quill: 'dark feather quill',
  rawhide: 'brown animal hide',
  rope: 'coil of brown rope',
  sack: 'tied beige sack with a blue string',
  scroll: 'rolled parchment scroll',
  silk: 'folded pale blue silk',
  silver_shovel: 'silver shovel with wooden handle',
  steak: 'raw steak',
  stick: 'brown stick',
  string: 'coil of white string',
  thread: 'coil of pale thread',
  torch: 'unlit wooden torch',
  torch_lit: 'lit wooden torch with orange flame',
  urn: 'brown clay urn',
  wheat: 'bundle of golden wheat',
}
for (const metal of ['copper', 'gold', 'iron', 'platinum', 'silver']) {
  primary[metal + '_ingot'] = metal + ' ingot'
  primary[metal + '_ore'] = 'pile of ' + metal + ' ore'
}
const secondary = [
  'roasted meat on a bone',
  'orange carrot with green leaves',
  'orange fruit with a leaf',
  'red apple with green leaf',
  'chocolate cake slice',
  'round bottle of red potion',
  'diamond shaped bottle of blue potion',
  'square bottle of green potion',
]
export function clean(data) {
  if (data.length !== 4096) throw Error('Expected 32 px RGBA')
  const pixels = Buffer.from(data)
  const palette = new Set()
  let area = 0
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) {
      pixels.writeUInt32BE(0, i)
      continue
    }
    if (pixels[i + 3] < 254) throw Error('Partial transparency')
    pixels[i + 3] = 255
    palette.add(pixels.readUInt32BE(i))
    area++
  }
  if (area < 64 || area >= 1024 || palette.size < 2 || palette.size > 64)
    throw Error('Inspect sprite coverage or colors')
  return { pixels, area, colors: palette.size, digest: sha(pixels) }
}
export function audit(rows) {
  const seen = new Set(),
    splits = new Map()
  for (const { family, split, digest } of rows) {
    if (seen.has(digest)) throw Error('Duplicate image')
    seen.add(digest)
    if (splits.has(family) && splits.get(family) !== split) throw Error('Family leaked: ' + family)
    splits.set(family, split)
  }
}
export function dataset(folder = root) {
  const [zip, atlas] = sources.map((src) =>
    verify(readFileSync(join(folder, 'sources', src.file)), src),
  )
  const files = unzipSync(zip, {
    filter: (f) => f.name.endsWith('.png') && f.name !== 'inventory.png',
  })
  const sheet = PNG.sync.read(atlas)
  if (sheet.width !== 128 || sheet.height !== 64) throw Error('Unexpected icon sheet')
  const rows = Object.entries(primary).map(([name, prompt]) => {
    const img = PNG.sync.read(Buffer.from(files[name + '.png']))
    if (img.width !== 32 || img.height !== 32) throw Error(name)
    const family = name.endsWith('_ingot')
      ? 'ingot'
      : name.endsWith('_ore')
        ? 'ore'
        : name.startsWith('torch')
          ? 'torch'
          : name === 'steak'
            ? 'meat'
            : name
    const split = ['ingot', 'torch'].includes(family)
      ? 'validation'
      : ['apple', 'meat'].includes(family)
        ? 'test'
        : 'train'
    return { source: 0, name, family, prompt, split, ...clean(img.data) }
  })
  secondary.forEach((prompt, i) => {
    const tile = new PNG({ width: 32, height: 32 })
    PNG.bitblt(sheet, tile, (i % 4) * 32, Math.floor(i / 4) * 32, 32, 32, 0, 0)
    const family = ['meat', 'carrot', 'orange', 'apple', 'cake', 'potion', 'potion', 'potion'][i]
    rows.push({ source: 1, name: 'cell-' + i, family, prompt, split: 'test', ...clean(tile.data) })
  })
  audit(rows)
  return rows
}
export function manifest(rows) {
  return { sources, rows: rows.map(({ pixels, ...entry }) => entry) }
}
