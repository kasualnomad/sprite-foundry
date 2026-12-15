import http from 'node:http'
import { strip } from './animation.js'
import { zipSync, strToU8 } from 'fflate'
import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { generate, pack, schema, save, load, list } from './assets.js'
const port = Number(process.env.FOUNDRY_PORT || 4317),
  host = '127.0.0.1',
  base = 'http://' + host + ':' + port
const staticFiles = {
  '/': 'web/index.html',
  '/app.js': 'web/app.js',
  '/composer.js': 'web/composer.js',
  '/motion.js': 'web/motion.js',
  '/art.js': 'web/art.js',
  '/style.css': 'web/style.css',
  '/font.woff2': 'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2',
}
const mime = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
}
const open = () => {
  if (process.argv.includes('--open')) execFile('explorer.exe', [base])
}
const server = http.createServer(async (req, res) => {
  function send(data, type = 'application/json', status = 200) {
    res.writeHead(status, {
      'Content-Type': type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'",
    })
    res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data))
  }
  try {
    if (
      req.headers.host !== host + ':' + port ||
      (req.headers.origin && req.headers.origin !== base)
    )
      return send({}, 'application/json', 403)
    const path = req.url.split('?')[0]
    if (req.method === 'GET') {
      if (path === '/models') {
        const { installed } = await import('./highres.js')
        return send({ large: installed() })
      }
      if (path === '/library') return send(await list())
      if (path.startsWith('/library/')) return send(await load(path.slice(9)))
      const file = /^\/icons\/[a-z0-9-]+\.svg$/.test(path)
        ? 'node_modules/lucide-static' + path
        : Object.hasOwn(staticFiles, path) && staticFiles[path]
      if (file)
        return send(await readFile(new URL(file, import.meta.url)), mime[file.split('.').pop()])
    }
    if (req.method === 'POST' && req.headers['content-type'] === 'application/json') {
      let size = 0,
        chunks = []
      for await (const chunk of req) {
        if ((size += chunk.length) > 14000000) throw Error('Asset too large')
        chunks.push(chunk)
      }
      const data = JSON.parse(Buffer.concat(chunks))
      if (path === '/generate' && req.headers.accept === 'application/x-ndjson') {
        const controller = new AbortController()
        res.on('close', () => controller.abort())
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' })
        const emit = (value) => {
          if (!res.destroyed) res.write(JSON.stringify(value) + '\n')
        }
        try {
          emit({ status: 'Preparing model…' })
          const assets = await generate(data, {
            signal: controller.signal,
            progress: (step, total) => emit({ step, total }),
          })
          emit({ assets })
        } catch (e) {
          emit({ error: e.issues?.[0]?.message || e.message.slice(0, 200) })
        }
        res.end()
        return
      }
      if (path === '/generate') return send(await generate(data))
      if (path === '/validate') return send(schema.parse(data))
      if (path === '/save') return send(await save(data))
      if (path === '/strip') {
        const { png, json } = strip(schema.parse(data.asset), data.action, data.dir)
        return send(
          Buffer.from(
            zipSync({ 'strip.png': png, 'strip.json': strToU8(JSON.stringify(json, null, 2)) }),
          ),
          'application/zip',
        )
      }
      if (path === '/pack') return send(pack(schema.parse(data)), 'application/zip')
    }
    send({}, 'application/json', 404)
  } catch (e) {
    send({ error: e.issues?.[0]?.message || e.message.slice(0, 200) }, 'application/json', 400)
  }
})
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && process.argv.includes('--open')) {
    console.log('Port in use, opening existing window')
    open()
  } else throw e
})
server.listen(port, host, () => {
  console.log('Sprite Foundry • ' + base)
  open()
})
