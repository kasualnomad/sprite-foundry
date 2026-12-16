import { packager } from '@electron/packager'
import { mkdtemp, cp, readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { PNG } from 'pngjs'

const { platform, arch } = process
const mac = platform === 'darwin'
if (!((mac && arch === 'arm64') || (platform === 'win32' && arch === 'x64')))
  throw Error('Build on Windows x64 or Apple Silicon.')
const stage = await mkdtemp(join(tmpdir(), 'sprite-foundry-'))
const out = resolve('dist')
const name = 'Sprite Foundry'
// Explicit inputs only. Never package a checkout, user library or downloaded weights.
const inputs = [
  'animation.js',
  'assets.js',
  'cli.js',
  'commands.js',
  'compose.js',
  'desktop.js',
  'diffusion.js',
  'godot.js',
  'highres.js',
  'items.js',
  'mascot.js',
  'mcp.js',
  'paths.js',
  'pixels.js',
  'portable.js',
  'quality.js',
  'reference.js',
  'revisions.js',
  'server.js',
  'sheets.js',
  'package.json',
  'package-lock.json',
  'LICENSE',
  'README.md',
  'web',
  'models/clip_merges.txt',
  'models/config.json',
  'models/LICENSE',
  'models/pixelart.js',
  'models/manage.js',
  'models/lili.json',
  'models/small.json',
]
try {
  await mkdir(out, { recursive: true })
  for (const path of inputs) await cp(path, join(stage, path), { recursive: true })
  execFileSync(
    process.execPath,
    [process.env.npm_execpath, 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'],
    { cwd: stage, stdio: 'inherit' },
  )
  const icon = await makeIcon()
  const [folder] = await packager({
    dir: stage,
    out,
    name,
    icon,
    appBundleId: 'io.github.kasualnomad.spritefoundry',
    electronVersion: '45.7.0',
    arch,
    platform,
    prune: false,
    overwrite: true,
    asar: false,
    ignore: (path) => {
      const match = path
        .replaceAll('\\', '/')
        .match(/\/onnxruntime-node\/bin\/napi-v6\/([^/]+)(?:\/([^/]+))?/)
      return !!match && (match[1] !== platform || (!!match[2] && match[2] !== arch))
    },
  })
  // Keep recipes beside the launcher so artists can edit them outside the app.
  await mkdir(join(folder, 'examples'), { recursive: true })
  for (const recipe of ['pip.json', 'briar-32.json', 'briar-64.json']) {
    await cp(join('examples', recipe), join(folder, 'examples', recipe))
  }
  if (mac) {
    const bundle = join(folder, name + '.app')
    await writeFile(
      join(folder, 'sprite-foundry'),
      `#!/bin/sh
set -eu
base="$(cd "$(dirname "$0")" && pwd)/Sprite Foundry.app/Contents"
export ELECTRON_RUN_AS_NODE=1
exec "$base/MacOS/Sprite Foundry" "$base/Resources/app/cli.js" "$@"
`,
      { mode: 0o755 },
    )
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle])
    execFileSync('codesign', ['--verify', '--deep', '--strict', bundle])
  } else {
    await writeFile(
      join(folder, 'sprite-foundry.cmd'),
      '@echo off\r\nsetlocal\r\nset ELECTRON_RUN_AS_NODE=1\r\n"%~dp0Sprite Foundry.exe" "%~dp0resources\\app\\cli.js" %*\r\nexit /b %errorlevel%\r\n',
    )
  }
  console.log(folder)
} finally {
  await rm(stage, { recursive: true, force: true })
}

async function makeIcon() {
  const text = await readFile('web/app.js', 'utf8')
  const rows = text.match(/const fire = \[([\s\S]+?)\]/)[1].match(/[.1-4]{12}/g)
  const sizes = mac ? [16, 32, 64, 128, 256, 512, 1024] : [256]
  const list = sizes.map((size, i) => {
    const img = new PNG({ width: size, height: size })
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = (x + 0.5) / size,
          v = (y + 0.5) / size
        if (
          Math.hypot(Math.max(0, Math.abs(u - 0.5) - 0.29), Math.max(0, Math.abs(v - 0.5) - 0.29)) >
          0.2
        )
          continue
        const c = rows[Math.floor(15 * v - 1.5)]?.[Math.floor(15 * u - 1.5)]
        const rgb = ['1d1f28', 'ef6941', 'ff9949', 'ffcd62', 'fff3bc'][Number(c) || 0]
        img.data.set(Buffer.from(rgb + 'ff', 'hex'), 4 * (y * size + x))
      }
    const png = PNG.sync.write(img)
    if (!mac) return png
    const entry = Buffer.alloc(8)
    entry.write(['icp4', 'icp5', 'icp6', 'ic07', 'ic08', 'ic09', 'ic10'][i])
    entry.writeUInt32BE(png.length + 8, 4)
    return Buffer.concat([entry, png])
  })
  const header = Buffer.alloc(mac ? 8 : 22)
  if (mac) {
    header.write('icns')
    header.writeUInt32BE(8 + Buffer.concat(list).length, 4)
  } else {
    header[2] = 1
    header[4] = 1
    header[10] = 1
    header[12] = 32
    header.writeUInt32LE(list[0].length, 14)
    header[18] = 22
  }
  const icon = join(out, mac ? 'icon.icns' : 'icon.ico')
  await writeFile(icon, Buffer.concat([header, ...list]))
  return icon
}
