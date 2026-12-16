import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { PNG } from 'pngjs'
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
  if (process.env.FOUNDRY_LARGE === '1') {
    await click('#modes button:has-text("AI icon")')
    assert.ok(await p.isVisible('#resolutions [data-n="32"].on'))
    assert.equal(await p.isChecked('#compare'), true)
    await click('#modes button:has-text("Character")')
  }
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
  await click('[data-format=pack]')
  const files = unzipSync(await readFile(await (await done).path()))
  assert.equal(JSON.parse(Buffer.from(files['sheet.json'])).frames.length, 80)
  await click('#motion')
  await p.selectOption('#recipe', { label: 'Jump' })
  await click('#keys button:nth-child(6)')
  await p.fill('#clipName', 'Hop')
  await p.locator('#pose-lift').press('ArrowLeft')
  await shot('motion')
  await click('#applyMotion')
  assert.equal(await p.inputValue('#action'), 'Hop')
  await p.waitForFunction(() =>
    document.querySelector('#play .icon').style.cssText.includes('play.svg'),
  )
  assert.equal(await p.textContent('#number'), '12 / 12')
  await click('#frames button:nth-child(6)')
  assert.equal(
    await p.evaluate(
      () =>
        document.querySelector('#art').getBoundingClientRect().top -
        document.querySelector('#paper').getBoundingClientRect().top,
    ),
    await p.evaluate(
      () =>
        document.querySelector('#art').width &&
        document.querySelector('#art').getBoundingClientRect().width / 32,
    ),
  )
  await shot('hop')
  await click('#undo')
  assert.equal(await p.locator('#action option').count(), 2)
  await click('#redo')
  assert.equal(await p.inputValue('#action'), 'Hop')
  await click('#motion')
  await click('#applyMotion')
  await p.waitForSelector('#motionError:not(:empty)')
  await click('#overwrite')
  await click('#applyMotion')
  await p.waitForSelector('#composer', { state: 'hidden' })
  await click('#export')
  const animatedDownload = p.waitForEvent('download')
  await click('[data-format=pack]')
  const bundle = unzipSync(await readFile(await (await animatedDownload).path()))
  const meta = JSON.parse(Buffer.from(bundle['sheet.json']))
  assert.equal(meta.frames.length, 176)
  assert.equal(meta.frames[85].offsetY, -7)
  for (const format of ['portable', 'frames']) {
    await click('#export')
    if (format === 'portable') await shot('export')
    const ready = p.waitForEvent('download')
    await click('[data-format=' + format + ']')
    const entries = unzipSync(await readFile(await (await ready).path()))
    const clips = JSON.parse(Buffer.from(entries['clips.json']))
    assert.deepEqual(clips.pivot, [16, 38])
    assert.equal(clips.clips.length, 24)
    assert.equal(!!entries['frames/Hop_NW_005.png'], format === 'frames')
    assert.equal(!!entries['strips/Hop_S.png'], format === 'frames')
  }
  await click('#export')
  const stripDownload = p.waitForEvent('download')
  await click('#body button:has-text("32×40 strip") >> nth=0')
  const stripFiles = unzipSync(await readFile(await (await stripDownload).path()))
  assert.equal(JSON.parse(Buffer.from(stripFiles['strip.json'])).frames.length, 12)
  await click('#items')
  assert.equal(await p.locator('.itemGrid button').count(), 8)
  await click('.itemThemes button:has-text("Thistle")')
  await shot('items')
  const kitDownload = p.waitForEvent('download')
  await click('#body .kitSave')
  const kit = unzipSync(await readFile(await (await kitDownload).path()))
  assert.equal(JSON.parse(Buffer.from(kit['items.json'])).theme, 'Thistle')
  assert.equal(Object.keys(kit).length, 18)
  await click('.itemGrid button:has-text("Elixir")')
  assert.equal(await p.inputValue('#name'), 'Thistle Elixir')
  assert.equal(await p.locator('#art').evaluate((c) => c.width), 32)
  await click('#modes button:has-text("AI icon")')
  await click('#resolutions [data-n="16"]')
  await p.fill('#prompt', 'brass lantern with cyan glass')
  await click('#generate')
  await p.waitForSelector('#variants button')
  assert.equal(await p.locator('#variants button').count(), 4)
  await click('#variants button:nth-child(2)')
  await click('#reduce')
  assert.equal(await p.locator('#palette button').count(), 8)
  await shot('icons')
  await click('#resolutions [data-n="64"]')
  await p.setInputFiles('#refFile', 'docs/fox.png')
  await p.waitForSelector('#refPreview')
  assert.equal(await p.inputValue('#refMode'), 'scale')
  assert.equal(await p.isVisible('#prompt'), false)
  await click('#generate')
  await p.waitForFunction(
    () =>
      document.querySelector('#art').width === 64 && !document.querySelector('#generate').disabled,
  )
  await shot('scale')
  await click('#clearRef')
  assert.equal(await p.isVisible('#prompt'), true)
  if (process.env.FOUNDRY_LARGE === '1') {
    p.setDefaultTimeout(150000)
    await click('#resolutions [data-n="32"]')
    await p.fill('#prompt', 'cute forest fox wearing a blue scarf')
    await p.fill('#seed', '317')
    await p.check('#compare')
    await click('#generate')
    await p.waitForFunction(
      () =>
        document.querySelector('#art').width === 32 &&
        !document.querySelector('#generate').disabled,
    )
    const mask = () =>
      p
        .locator('#art')
        .evaluate((c) =>
          Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data).filter(
            (_, i) => i % 4 === 3,
          ),
        )
    assert.equal(await p.locator('#variants button').count(), 4)
    assert.ok((await p.locator('#variants button').first().innerText()).includes('★'))
    assert.ok(
      await p
        .locator('#variants')
        .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
    )
    await shot('compare')
    await click('#variants button[title$="318"]')
    assert.equal(await p.inputValue('#seed'), '318')
    assert.equal(await p.isChecked('#compare'), false)
    const original = await mask()
    await click('#capture')
    assert.equal(await p.isVisible('#compare'), false)
    await p.selectOption('#refMode', 'silhouette')
    await p.fill('#prompt', 'cute forest fox wearing a red scarf')
    await click('#generate')
    await p.waitForFunction(() => document.querySelector('#name').value.includes('red scarf'))
    assert.deepEqual(await mask(), original)
    await shot('outline')
    await click('#resolutions [data-n="64"]')
    await p.selectOption('#refMode', 'remix')
    await p.fill('#seed', '77')
    await p.fill('#prompt', 'cute forest fox wearing a purple scarf')
    await click('#generate')
    await p.waitForFunction(
      () =>
        document.querySelector('#art').width === 64 &&
        !document.querySelector('#generate').disabled,
    )
    await shot('large')
    await click('#export')
    const largeDownload = p.waitForEvent('download')
    await click('[data-format=pack]')
    const exported = unzipSync(await readFile(await (await largeDownload).path()))
    assert.equal(JSON.parse(Buffer.from(exported['sheet.json'])).width, 64)
    await click('#clearRef')
    await p.setInputFiles('#refFile', {
      name: 'ref.png',
      mimeType: 'image/png',
      buffer: Buffer.from(exported['sheet.png']),
    })
    await p.waitForSelector('#refPreview')
    await p.selectOption('#refMode', 'remix')
    assert.equal(await p.locator('#refPreview').evaluate((c) => c.width), 64)
    await click('#generate')
    await click('#stopJob')
    await p.waitForSelector('#job', { state: 'hidden' })
    assert.equal(await p.textContent('#toast'), 'Generation cancelled')
    await click('#clearRef')
    p.setDefaultTimeout(12000)
  }
  await click('#modes button:has-text("Tiles")')
  await click('#generate')
  await p.waitForSelector('#frames button:nth-child(16)')
  await shot('tiles')
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await click('#setup')
  await p.waitForSelector('#body textarea')
  const config = JSON.parse(await p.inputValue('#body textarea'))
  const info = config.mcpServers.sprite_foundry
  assert.equal(info.env.FOUNDRY_LIBRARY, folder)
  // Avoid overwriting the user's clipboard during automated checks.
  await p.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async (value) => {
        window.lastCopy = value
      },
    })
  })
  for (const [label, button, start] of [
    ['Claude Code', 'Copy command', 'claude mcp add --scope user'],
    ['Antigravity', 'Copy command', 'agy mcp add --type stdio'],
    ['Codex', 'Copy Codex TOML', '[mcp_servers.sprite_foundry]'],
    ['MCP JSON', 'Copy MCP JSON', '{'],
  ]) {
    await click('.assistantChoices button:has-text("' + label + '")')
    const value = await p.inputValue('#body textarea')
    assert.ok(value.startsWith(start))
    assert.ok(value.includes('FOUNDRY_LIBRARY') && value.includes('FOUNDRY_MODELS'))
    await click('#body button:has-text("' + button + '")')
    assert.equal(await p.evaluate(() => window.lastCopy), value)
    await click('#body button:has-text("Copy test request")')
    assert.match(await p.evaluate(() => window.lastCopy), /list_motions/)
  }
  assert.deepEqual(JSON.parse(await p.inputValue('#body textarea')), config)
  await click('#close')
  await click('#library')
  await click('#body button:has-text("Fern Mage")')
  await p.waitForFunction(() => document.querySelector('#name').value === 'Fern Mage')
  await click('#frames button')
  await click('#tools button')
  await p.locator('#art').click({ position: { x: 10, y: 12 } })
  await click('#handoff')
  await p.fill('#body textarea', 'Adjusted the first frame. Please check the color.')
  await click('#body button:has-text("Save handoff")')
  await p.waitForSelector('#body input[readonly]')
  const id = await p.inputValue('#body input')
  await click('#close')
  await click('#library')
  await p.waitForSelector('.revision .note')
  await shot('library')
  await p.fill('#body input', id)
  await click('#body button:has-text("Changes")')
  await p.waitForSelector('.compare canvas')
  assert.match(await p.textContent('#body'), /1 changed pixel/)
  await shot('changes')
  await click('#body button:has-text("Open revision")')
  await click('#export')
  const resource = p.waitForEvent('download')
  await click('#body button:has-text("Godot 4")')
  const godot = unzipSync(await readFile(await (await resource).path()))
  assert.ok(godot['animations.tres'] && godot['sprite.tscn'])
  await p.setInputFiles('#file', {
    name: 'source.json',
    mimeType: 'application/json',
    buffer: Buffer.from(bundle['source.json']),
  })
  await p.waitForSelector('#action option[value=Hop]', { state: 'attached' })
  await p.selectOption('#action', 'Hop')
  await p.setViewportSize({ width: 390, height: 850 })
  await p.waitForTimeout(200)
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Chrome passed • playback, directions, editing, undo, palette, AI, tiles, assistant setup, library, import and ZIP',
  )
  const { compose } = await import('../compose.js')
  const pip = JSON.parse(await readFile('examples/pip.json'))
  pip.name = 'Pip </script> & friends'
  const bundlePreview = compose(pip)
  const previewPath = join(folder, 'preview.html')
  await writeFile(previewPath, bundlePreview['preview.html'])
  await p.goto(pathToFileURL(previewPath).href)
  await p.click('#frames button')
  assert.equal(await p.textContent('#name'), pip.name)
  const visible = () => p.locator('#main').evaluate((c) => c.toDataURL())
  const full = await visible()
  await p.locator('#layers input').first().uncheck()
  assert.notEqual(await visible(), full)
  await click('#all')
  assert.equal(await visible(), full)
  await click('#prev')
  assert.equal(await p.textContent('#counter'), '12 / 12')
  await click('#next')
  assert.equal(await visible(), full)
  for (const [i, dir] of ['E', 'W'].entries()) {
    await p.selectOption('#clip', String(i))
    const frames = await p
      .locator('#frames canvas')
      .evaluateAll((nodes) => nodes.map((c) => c.toDataURL().split(',')[1]))
    assert.equal(frames.length, 12)
    for (const [index, b64] of frames.entries()) {
      const file = 'frames/Walk_' + dir + '_' + String(index).padStart(3, '0') + '.png'
      const pixels = PNG.sync.read(Buffer.from(b64, 'base64')).data
      assert.deepEqual(pixels, PNG.sync.read(bundlePreview[file]).data, file)
    }
  }
  await click('#play')
  await p.waitForFunction(() => document.getElementById('counter').textContent !== '1 / 12')
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Chrome passed • offline layer controls, playback and 24 preview frames match exported PNGs',
  )
} finally {
  await browser?.close()
  server.kill()
  await rm(folder, { recursive: true, force: true })
}
