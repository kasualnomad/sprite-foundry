#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { resolve, basename, extname } from 'node:path'
import { PNG } from 'pngjs'
import { hex } from './web/art.js'
import { z } from 'zod'
import { unzipSync } from 'fflate'
import { commands } from './commands.js'
import { load, root, save, pack } from './assets.js'
import { godotFiles } from './godot.js'
import { bake, portableFiles, writeBundle } from './portable.js'
import { actor } from './web/art.js'
import { installClip, presets } from './web/motion.js'
import { connection, models } from './paths.js'
import { modelStatus } from './models/manage.js'

const read = (file) =>
  JSON.parse(readFileSync(file === '-' ? 0 : file, 'utf8').replace(/^\uFEFF/, ''))
function importAsset(path) {
  if (extname(path).toLowerCase() !== '.png') return read(path)
  const bytes = readFileSync(path)
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20)
  if (!height || height > 128 || width % height || width / height > 32)
    throw Error('Expected a square PNG or a strip of up to 32 square cells no larger than 128 px.')
  const { data } = PNG.sync.read(bytes)
  const frames = Array.from({ length: width / height }, (_, index) =>
    Array.from({ length: height ** 2 }, (_, i) => {
      const k = 4 * (Math.floor(i / height) * width + index * height + (i % height))
      return data[k + 3] < 128 ? null : hex(data.subarray(k, k + 3))
    }),
  )
  return {
    kind: 'Import',
    name: basename(path, extname(path)),
    size: height,
    fps: 8,
    tracks: [{ action: 'Clip', dir: '', frames }],
  }
}
function bundle(a, format, demo = false) {
  if (format === '--portable' || format === '--frames')
    return portableFiles(a, format === '--frames')
  if (format === '--godot') return godotFiles(a)
  if (format) throw Error('Choose --portable, --frames or --godot')
  if (!demo) return unzipSync(pack(a))
  // Keep the original demo scene alongside the engine-independent files.
  const baked = bake(a)
  return { ...portableFiles(a, false, baked), ...godotFiles(a, baked) }
}
async function main([name, arg, next, format, ...rest]) {
  if (!name || name === '--help' || name === 'help')
    return {
      usage: [
        'tools [command]',
        '<command> [JSON | --file input.json | -]',
        'import source.json | sprite.png',
        'prepare-sprites plan.json new-folder',
        'compose-sprites motion.json new-folder [--cels]',
        'export ID new-folder [--portable | --frames | --godot]',
        'demo new-folder [--portable | --frames | --godot]',
        'doctor',
      ],
      commands: [...commands.keys()],
      stdin: 'Pass - to read JSON from stdin. Successful calls return JSON on stdout.',
    }
  if (name === 'doctor')
    return {
      library: root,
      models,
      installed: modelStatus(),
      mcpServers: { sprite_foundry: connection() },
    }
  if (name === 'demo') {
    if (!arg || format) throw Error('Specify a new output directory and at most one format')
    const a = actor()
    for (const key of ['Run', 'Jump']) installClip(a, presets[key])
    return writeBundle(resolve(arg), bundle(a, next, true))
  }
  if (name === 'compose-sprites') {
    if (!arg || !next || next === '--cels' || (format && format !== '--cels') || rest.length)
      throw Error('Use compose-sprites motion.json new-folder [--cels]')
    const { composeFiles } = await import('./compose.js')
    return composeFiles(arg, next, format === '--cels')
  }
  if (name === 'prepare-sprites') {
    if (format || rest.length) throw Error('Use prepare-sprites plan.json new-folder')
    const { prepareFiles } = await import('./sheets.js')
    return prepareFiles(arg, next)
  }
  if (name === 'import') return save(importAsset(arg), root, { via: 'cli' })
  if (name === 'export') {
    if (!next || rest.length)
      throw Error('Use export ID new-folder [--portable | --frames | --godot]')
    const a = await load(arg)
    return writeBundle(resolve(next), bundle(a, format))
  }
  if (name === 'tools' && !arg)
    return Object.fromEntries([...commands].map(([name, c]) => [name, c.description]))
  const c = commands.get(name === 'tools' ? arg : name)
  if (!c) throw Error('Unknown command. Use tools to list commands.')
  const schema = z.object(c.inputSchema)
  if (name === 'tools') return z.toJSONSchema(schema)
  const params = arg === '--file' ? read(next) : arg === '-' ? read('-') : JSON.parse(arg || '{}')
  const blocks = await c.run(schema.parse(params), 'cli')
  const values = blocks.filter((b) => b.type === 'text').map((b) => JSON.parse(b.text))
  return values.length === 1 ? values[0] : values
}
try {
  console.log(JSON.stringify(await main(process.argv.slice(2))))
} catch (e) {
  console.error(JSON.stringify({ error: e.issues?.[0]?.message || e.message }))
  process.exitCode = 1
}
