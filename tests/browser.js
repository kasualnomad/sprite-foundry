import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const folder = await mkdtemp(join(tmpdir(), 'foundry-web-'))
const server = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, FOUNDRY_LIBRARY: folder, FOUNDRY_PORT: '4399' },
})
let browser
try {
  await once(server.stdout, 'data')
  browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage({ viewport: { width: 1360, height: 830 } })
  p.setDefaultTimeout(12000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('response', (r) => {
    if (!r.ok()) errors.push(r.url())
  })
  await p.goto('http://127.0.0.1:4399/')
  await p.waitForSelector('#frames button')
  const click = (s) => p.click(s)
  const pixels = () => p.locator('#art').evaluate((c) => c.toDataURL())
  const shot = async (name) => {
    if (process.env.FOUNDRY_SHOTS)
      await p.screenshot({ path: join(process.env.FOUNDRY_SHOTS, name + '.png') })
  }
  await p.waitForTimeout(250)
  const before = await pixels()
  await p.waitForTimeout(340)
  assert.notEqual(await pixels(), before)
  await shot('studio')
  await click('#compass [title=N]')
  await p.selectOption('#action', 'Idle')
  assert.equal(await p.locator('#frames button').count(), 4)
  await click('#frames button')
  const first = await pixels()
  await p.locator('#art').click({ position: { x: 10, y: 12 } })
  assert.notEqual(await pixels(), first)
  await click('#undo')
  assert.equal(await pixels(), first)
  await click('#redo')
  assert.notEqual(await pixels(), first)
  await click('#palette button')
  await p.fill('#hex', '#fa28d2')
  await p.locator('#hex').blur()
  await click('#replace')
  assert.ok(await p.locator('#palette [title="#fa28d2"]').count())
  await click('#hats button:has-text("Mage")')
  await click('#styles button:has-text("Fern")')
  await click('#generate')
  await p.waitForFunction(() => document.querySelector('#name').value === 'Fern Mage')
  await click('#save')
  await p.waitForSelector('#toast')
  await click('#export')
  const done = p.waitForEvent('download')
  await click('#body button:first-child')
  const files = unzipSync(await readFile(await (await done).path()))
  assert.equal(JSON.parse(Buffer.from(files['sheet.json'])).frames.length, 80)
  await click('#modes button:has-text("AI icon")')
  await click('#generate')
  await p.waitForSelector('#variants button')
  assert.equal(await p.locator('#variants button').count(), 4)
  await click('#variants button:nth-child(2)')
  await click('#reduce')
  assert.equal(await p.locator('#palette button').count(), 8)
  await shot('icons')
  await click('#modes button:has-text("Tiles")')
  await click('#generate')
  await p.waitForSelector('#frames button:nth-child(16)')
  await shot('tiles')
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await click('#library')
  await click('#body button:has-text("Fern Mage")')
  await p.waitForFunction(() => document.querySelector('#name').value === 'Fern Mage')
  await p.setInputFiles('#file', {
    name: 'source.json',
    mimeType: 'application/json',
    buffer: Buffer.from(files['source.json']),
  })
  await p.waitForTimeout(200)
  await p.setViewportSize({ width: 390, height: 850 })
  await p.waitForTimeout(200)
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Chrome passed • playback, directions, editing, undo, palette, AI, tiles, library, import and ZIP',
  )
} finally {
  await browser?.close()
  server.kill()
  await rm(folder, { recursive: true, force: true })
}
