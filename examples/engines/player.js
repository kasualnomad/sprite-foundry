// Plain Canvas. No fetch, build step, storage or framework required.
const $ = (id) => document.getElementById(id)
const canvas = $('view'),
  ctx = canvas.getContext('2d')
ctx.imageSmoothingEnabled = false
const examples = JSON.parse($('examples').textContent)
let sheet,
  image,
  clip,
  frame = 0,
  playing = false,
  elapsed = 0,
  request = 0

function background() {
  const surface = document.createElement('canvas')
  surface.width = 256
  surface.height = 144
  const g = surface.getContext('2d')
  function box(x, y, w, h, color) {
    g.fillStyle = color
    g.fillRect(x, y, w, h)
  }
  let seed = 317
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  ;['#161e40', '#202c56', '#324171', '#4c5383', '#84658c', '#d48788', '#ffb78f'].forEach((c, i) =>
    box(0, i * 14, 256, 15, c),
  )
  for (let i = 0; i < 110; i++)
    box((random() * 255) | 0, (random() * 70) | 0, 1, 1, i % 3 ? '#8b9ec4' : '#fff3cd')
  for (let y = -13; y <= 13; y++) {
    const r = Math.round(Math.sqrt(182 - y * y))
    box(206 - r, 34 + y, 2 * r, 1, '#ffdfac')
  }
  for (let i = 0; i < 25; i++)
    box((random() * 250) | 0, (random() * 36 + 42) | 0, (random() * 33 + 6) | 0, 1, '#b0819b')
  for (let i = 0; i < 2; i++) {
    for (let x = 0; x < 256; x += 2) {
      const y = Math.round(71 + i * 18 + 12 * Math.sin(x / 18 + i) + 4 * Math.cos(x / 7))
      box(x, y, 2, 124 - y, i ? '#243057' : '#454473')
    }
  }
  for (let x = 0; x < 256; x += 6) {
    const h = Math.round(random() * 23 + 18 + Math.abs(x - 128) / 5)
    for (let j = 0; j < h; j++) {
      const w = Math.floor((j + 2) / 8) + ((j % 12) >> 2)
      box(x - w, 117 - h + j, 2 * w + 1, 1, '#182343')
    }
  }
  box(0, 116, 256, 28, '#171c33')
  for (let x = -4; x < 256; x += 22) {
    box(x, 116, 21, 9, '#4e5065')
    box(x, 116, 21, 2, '#95909b')
    box(x + 1, 118, 4, 1, '#767486')
    box(x + 8, 126, 21, 6, '#32354d')
  }
  for (const x of [0, 222])
    for (let i = 0; i < 42; i++) {
      const a = x + ((random() * 34) | 0),
        b = 102 + ((random() * 14) | 0)
      box(a, b, 2, 116 - b, '#23606b')
      box(a, b, 1, 3, '#56b29b')
      if (i % 7 === 0) box(a - 1, b - 1, 3, 2, '#ffc075')
    }
  return surface
}

const sky = background()
function play(on) {
  playing = on && clip.frames.length > 1
  $('play').textContent = playing ? 'Pause' : 'Play'
  $('play').disabled = clip.frames.length === 1
}
function paint(index) {
  frame = index
  const { x, y, w, h } = clip.frames[index]
  const scale = Math.min(6, Math.floor(178 / w), Math.floor(110 / h)) || 1
  const [px, py] = sheet.pivot
  const base = sheet.kind === 'Actor' ? 116 : Math.round(72 + (py - h / 2) * scale)
  ctx.drawImage(sky, 0, 0)
  if (sheet.kind === 'Actor') {
    ctx.fillStyle = '#212338'
    ctx.fillRect(101, 114, 54, 4)
    ctx.fillRect(107, 113, 42, 6)
  }
  ctx.drawImage(image, x, y, w, h, 128 - px * scale, base - py * scale, w * scale, h * scale)
  $('seek').value = index
  $('count').textContent = index + 1 + ' / ' + clip.frames.length
  Array.from($('frames').children).forEach((b, i) =>
    b.setAttribute('aria-pressed', String(i === index)),
  )
}
function choose(c) {
  clip = c
  elapsed = 0
  $('clip').textContent = c.name
  $('timing').textContent =
    c.frames.length === 1 ? 'Still' : c.fps + ' fps  ·  ' + (c.loop ? 'Loop' : 'Play once')
  $('seek').max = c.frames.length - 1
  $('frames').replaceChildren()
  for (const [i, { x, y, w, h }] of c.frames.entries()) {
    const thumb = document.createElement('canvas')
    thumb.width = w
    thumb.height = h
    thumb.getContext('2d').drawImage(image, x, y, w, h, 0, 0, w, h)
    const button = document.createElement('button')
    button.setAttribute('aria-label', 'Frame ' + (i + 1))
    button.append(thumb)
    button.onclick = () => seek(i)
    $('frames').append(button)
  }
  for (const btn of $('dirs').querySelectorAll('button'))
    btn.setAttribute('aria-pressed', String(btn.textContent === clip.dir))
  paint(0)
  play(true)
}
function action(dir) {
  const matches = sheet.clips.filter(
    (c) => (c.cornerMask == null ? c.action : c.name) === $('action').value,
  )
  $('dirs').replaceChildren()
  $('facing').hidden = matches.length === 1
  if (matches.length > 1) {
    for (const d of ['NW', 'N', 'NE', 'W', '', 'E', 'SW', 'S', 'SE']) {
      const c = matches.find((c) => c.dir === d)
      const el = document.createElement(c ? 'button' : 'span')
      el.textContent = d || '◆'
      if (c) el.onclick = () => choose(c)
      $('dirs').append(el)
    }
  }
  choose(matches.find((c) => c.dir === dir) || matches[0])
}
async function load(data, src) {
  const token = ++request
  const texture = new Image()
  texture.src = src
  await texture.decode()
  if (token !== request) return
  if (
    data.version !== 1 ||
    data.width !== texture.width ||
    data.height !== texture.height ||
    !Array.isArray(data.pivot) ||
    data.pivot.length !== 2 ||
    !data.pivot.every(Number.isInteger) ||
    !data.clips?.length ||
    data.clips.length > 80 ||
    !data.clips.every(
      (c) =>
        c.frames.length &&
        c.frames.length <= 32 &&
        Number.isInteger(c.fps) &&
        c.fps > 0 &&
        typeof c.action === 'string' &&
        typeof c.name === 'string' &&
        c.frames.every(
          ({ x, y, w, h }) =>
            [x, y, w, h].every(Number.isInteger) &&
            w > 0 &&
            h > 0 &&
            w <= 128 &&
            h <= 128 &&
            x >= 0 &&
            y >= 0 &&
            x + w <= data.width &&
            y + h <= data.height,
        ),
    )
  )
    throw Error('Choose the matching atlas.png and clips.json from a portable export.')
  image = texture
  sheet = data
  $('error').hidden = true
  $('action').replaceChildren()
  const names = [...new Set(sheet.clips.map((c) => (c.cornerMask == null ? c.action : c.name)))]
  for (const name of names) $('action').add(new Option(name, name))
  $('facts').textContent =
    sheet.width + ' × ' + sheet.height + ' px  ·  ' + sheet.clips.length + ' clips'
  if (names.includes('Run')) $('action').value = 'Run'
  action('SE')
}
function seek(i) {
  elapsed = 0
  play(false)
  paint(i)
}
function toggle() {
  if (!clip) return
  if (!playing && frame === clip.frames.length - 1) seek(0)
  play(!playing)
}
function fail(error) {
  $('error').textContent = error.message
  $('error').hidden = false
}
$('action').onchange = () => action(clip?.dir)
$('play').onclick = toggle
$('seek').oninput = () => seek(Number($('seek').value))
window.onkeydown = (e) => {
  if (!clip || e.target.matches('button,select,input') || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.code === 'Space') toggle()
  else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    const n = clip.frames.length
    seek((frame + (e.code === 'ArrowLeft' ? -1 : 1) + n) % n)
  } else return
  e.preventDefault()
}
$('open').onclick = () => $('files').click()
$('files').onchange = async () => {
  const files = Array.from($('files').files)
  $('files').value = ''
  let url
  try {
    const meta = files.find((f) => f.name === 'clips.json'),
      png = files.find((f) => f.name === 'atlas.png')
    if (!meta || !png) throw Error('Select both atlas.png and clips.json in the same dialog.')
    url = URL.createObjectURL(png)
    await load(JSON.parse(await meta.text()), url)
    for (const item of $('asset').querySelectorAll('[value="local"]')) item.remove()
    $('asset').add(new Option(sheet.name, 'local', false, true))
  } catch (error) {
    fail(error)
  } finally {
    if (url) URL.revokeObjectURL(url)
  }
}
examples.forEach(({ data }, i) => $('asset').add(new Option(data.name, i)))
$('asset').onchange = () => {
  const sample = examples[$('asset').value]
  if (!sample) return
  $('asset').querySelector('[value="local"]')?.remove()
  load(sample.data, sample.src).catch(fail)
}
if (examples.length) $('asset').onchange()
else
  fail(Error('Open atlas.png and clips.json together, or download the starter kit for examples.'))
let last = performance.now()
function tick(now) {
  if (playing) {
    elapsed += (Math.min(250, now - last) * Number($('speed').value) * clip.fps) / 1000
    const steps = Math.floor(elapsed)
    elapsed -= steps
    if (steps > 0) {
      const n = clip.frames.length
      if (!clip.loop && frame + steps >= n) {
        paint(n - 1)
        play(false)
      } else paint((frame + steps) % n)
    }
  }
  last = now
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)
