import { itemNames, itemSprite, pigments } from './items.js'
import { libraryUI } from './library.js'
import { actor, terrain, styles, palette, colors, reduceColors, fill, hex } from './art.js'
import { timing, offsetY, advance, installClip } from './motion.js'
import { openComposer } from './composer.js'
const $ = (id) => document.getElementById(id)
function icon(el, name) {
  const i = document.createElement('span')
  i.className = 'icon'
  i.style.setProperty('--icon', 'url(/icons/' + name + '.svg)')
  el.prepend(i)
}
for (const el of document.querySelectorAll('[data-icon]')) icon(el, el.dataset.icon)
function button(parent, text, fn, title = '') {
  const el = document.createElement('button')
  el.textContent = text
  el.onclick = fn
  el.title = title
  $(parent).append(el)
  return el
}
let timer
function toast(message) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => ($('toast').hidden = true), 3300)
}
async function api(path, data) {
  const res = await fetch(
    '/' + path,
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }
      : {},
  )
  if (!res.ok) throw Error((await res.json()).error || 'Request failed')
  return ['pack', 'portable', 'frames', 'strip', 'godot', 'items'].includes(path)
    ? res.blob()
    : res.json()
}
function draw(frame, n, canvas = document.createElement('canvas')) {
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d')
  frame.forEach((c, i) => {
    if (c) {
      ctx.fillStyle = c
      ctx.fillRect(i % n, Math.floor(i / n), 1, 1)
    }
  })
  return canvas
}
function stamp(lines, cols, canvas) {
  return draw(
    lines
      .join('')
      .split('')
      .map((c) => cols[c] || null),
    lines.length,
    canvas,
  )
}
const fire = [
  '......1.....',
  '......11....',
  '.....122....',
  '..1.12221...',
  '..11223211..',
  '.1222332221.',
  '.1223333221.',
  '.1233443321.',
  '.1234444321.',
  '..12344321..',
  '...122221...',
  '....1111....',
]
stamp(fire, { 1: '#ef6941', 2: '#ff9949', 3: '#ffcd62', 4: '#fff3bc' }, $('logo'))
const gem = [
  '............',
  '...000000...',
  '..05666650..',
  '.0564554450.',
  '065445544350',
  '044333333320',
  '.0343333320.',
  '..02333320..',
  '...023320...',
  '....0220....',
  '.....00.....',
  '............',
]
let asset = actor(),
  revision = undefined,
  row = 1,
  index = 1,
  playing = true,
  mode = 'Actor',
  hat = 'Ranger',
  style = 'Tidepool'
let tool = 'pencil',
  ink = '#ff8245',
  source = ink,
  zoom = 0,
  history = [],
  future = [],
  variants = [],
  drag = null
const track = () => asset.tracks[row],
  frame = () => track().frames[index]
const toggle = (id, n) => [...$(id).children].forEach((b, i) => b.classList.toggle('on', i === n))
const isClip = () => asset.kind !== 'Tiles' && track().frames.length > 1
function snapshot() {
  return { asset: structuredClone(asset), row, index, revision }
}
function remember() {
  history.push(snapshot())
  while (
    history.length > 1 &&
    (history.length > 24 ||
      history.reduce(
        (total, item) =>
          total + item.asset.size ** 2 * item.asset.tracks.reduce((n, t) => n + t.frames.length, 0),
        0,
      ) > 3000000)
  )
    history.shift()
  future = []
  buttons()
}
function buttons() {
  $('undo').disabled = !history.length
  $('redo').disabled = !future.length
}
function restore(a, b) {
  if (!a.length) return
  b.push(snapshot())
  const item = a.pop()
  asset = item.asset
  revision = item.revision
  row = item.row
  index = item.index
  playing = false
  refresh()
}
$('undo').onclick = () => restore(history, future)
$('redo').onclick = () => restore(future, history)
function use(a, keepVariants = false, id) {
  if (!keepVariants) variants = []
  remember()
  asset = a
  revision = id
  row = 0
  index = 0
  zoom = 0
  playing = isClip()
  if (a.style) style = a.style
  if (a.hat) hat = a.hat
  if (a.seed != null) $('seed').value = a.seed
  if (a.prompt) $('prompt').value = a.prompt
  if (a.kind !== 'Import') mode = a.kind
  if (a.kind === 'Icon') {
    resolution = a.size
    $('lock').checked = a.lockPalette
    $('transparent').checked = a.transparent
  }
  controls()
  refresh()
}
let resolution = 16,
  reference = null,
  largeReady = null,
  smallReady = null,
  request
const help = {
  palette: 'Use only colors from this frame.',
  scale: 'Resize with the original colors. Smooth pixel corners at 2× and 4×. No model needed.',
  remix: 'Follow the reference.',
  silhouette: 'Keep the exact outline and gaps.',
}
const refMode = () => (reference ? $('refMode').value : 'palette')
const scaling = () => mode === 'Icon' && refMode() === 'scale'
const matching = () => !!reference && (refMode() === 'palette' || $('match').checked)
const useStyle = () => $('lock').checked && !matching() && !scaling()
const shaded = () => resolution > 16 && $('polish').checked && $('transparent').checked
const comparing = () => shaded() && !reference && $('compare').checked
function settings() {
  for (const b of $('resolutions').children)
    b.classList.toggle('on', Number(b.dataset.n) === resolution)
  for (const option of $('refMode').options)
    option.disabled = resolution === 16 && ['remix', 'silhouette'].includes(option.value)
  if (resolution === 16 && ['remix', 'silhouette'].includes(refMode()))
    $('refMode').value = 'palette'
  $('refButtons').hidden = !!reference
  $('refSettings').hidden = !reference
  const guided = ['remix', 'silhouette'].includes(refMode())
  const protect = guided && Number($('strength').value) <= 50
  $('changeBox').hidden = !guided
  $('refHelp').textContent =
    help[refMode()] +
    (guided
      ? protect
        ? ' Up to 50% adjusts colors and keeps details. Raise it to redraw.'
        : ' Above 50% redraws details and can change the face.'
      : '')
  $('lockLabel').hidden = matching() || scaling()
  $('cutLabel').hidden = refMode() === 'silhouette' || scaling()
  $('polishLabel').hidden = resolution === 16 || scaling() || protect
  $('mascotLabel').hidden = !shaded() || guided || scaling()
  $('compareLabel').hidden = !shaded() || !!reference
  $('prompt').hidden = $('seedBox').hidden = scaling()
  const missing = !scaling() && (resolution === 16 ? smallReady : largeReady) === false
  $('modelHint').hidden = !missing
  if (!request && mode === 'Icon')
    $('engine').textContent = scaling()
      ? 'Pixel scaling · ' + resolution + ' × ' + resolution
      : resolution === 16
        ? 'Local AI · 4 variations · 16 × 16'
        : comparing()
          ? '4 ranked seeds · about 4× longer'
          : 'Local AI · 1 sprite · ' + resolution + ' × ' + resolution
  $('styleBox').hidden = mode === 'Icon' && !useStyle()
  if (!request) $('generate').disabled = mode === 'Icon' && missing
}
for (const b of $('resolutions').children)
  b.onclick = () => {
    resolution = Number(b.dataset.n)
    controls()
    api('models')
      .then(modelsChanged)
      .catch((e) => toast(e.message))
  }
for (const key of ['refMode', 'match', 'polish', 'transparent', 'compare'])
  $(key).onchange = settings
$('strength').oninput = () => {
  $('amount').value = $('strength').value + '%'
  settings()
}
function pin(pixels, size) {
  if (!pixels.some(Boolean)) return toast('Choose a frame with visible pixels.')
  reference = { pixels: [...pixels], size }
  draw(pixels, size, $('refPreview'))
  $('refMode').value =
    resolution > size || largeReady === false ? 'scale' : resolution === 16 ? 'palette' : 'remix'
  $('strength').value = '30'
  $('amount').value = '30%'
  $('match').checked = false
  settings()
}
$('capture').onclick = () => pin(frame(), asset.size)
$('clearRef').onclick = () => {
  reference = null
  settings()
}
$('chooseRef').onclick = () => $('refFile').click()
$('refFile').onchange = async () => {
  const file = $('refFile').files[0]
  $('refFile').value = ''
  if (!file) return
  try {
    if (file.type !== 'image/png' || file.size > 6000000) throw Error('Choose a PNG up to 6 MB.')
    const img = await createImageBitmap(file)
    const n = img.width
    if (n !== img.height || n > 128) {
      img.close()
      throw Error('Use a square PNG up to 128 px.')
    }
    const c = document.createElement('canvas')
    c.width = c.height = n
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0)
    img.close()
    const data = ctx.getImageData(0, 0, n, n).data
    pin(
      Array.from({ length: n * n }, (_, i) =>
        data[4 * i + 3] < 128 ? null : hex(data.subarray(i * 4, i * 4 + 3)),
      ),
      n,
    )
  } catch (e) {
    toast(e.message)
  }
}
$('stopJob').onclick = () => request?.abort()
async function streamGeneration(data) {
  const response = await fetch('/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    body: JSON.stringify(data),
    signal: request.signal,
  })
  if (!response.ok) throw Error((await response.json()).error || 'Generation failed')
  let pending = ''
  for await (const text of response.body.pipeThrough(new TextDecoderStream())) {
    const lines = (pending + text).split('\n')
    pending = lines.pop()
    for (const line of lines) {
      const event = JSON.parse(line)
      if (event.error) throw Error(event.error)
      if (event.assets) return event.assets
      if (event.step) {
        $('work').value = event.step / event.total
        $('engine').textContent = 'Drawing · step ' + event.step + ' of ' + event.total
      } else $('engine').textContent = event.status
    }
  }
  throw Error('Generation interrupted')
}
function controls() {
  $('character').hidden = mode !== 'Actor'
  $('promptBox').hidden = mode !== 'Icon'
  $('tileBox').hidden = mode !== 'Tiles'
  settings()
  if (mode !== 'Icon')
    $('engine').textContent =
      mode === 'Actor' ? '32 × 32  ·  8 directions  ·  Walk + Idle' : '16 × 16  ·  16 corner tiles'
  $('modes').replaceChildren()
  for (const [i, key] of ['Actor', 'Icon', 'Tiles'].entries()) {
    const b = button('modes', ['Character', 'AI icon', 'Tiles'][i], () => {
      mode = key
      controls()
    })
    b.prepend(
      [
        draw(actor().tracks[0].frames[0], 32),
        stamp(gem, palette('Thistle')),
        draw(terrain('Fern', 123).tracks[0].frames[7], 16),
      ][i],
    )
    b.classList.toggle('on', mode === key)
  }
  $('hats').replaceChildren()
  for (const h of ['Ranger', 'Scout', 'Mage']) {
    const b = button('hats', h, () => {
      hat = h
      controls()
    })
    b.prepend(draw(actor(style, h).tracks[0].frames[1], 32))
    b.classList.toggle('on', hat === h)
  }
  $('styles').replaceChildren()
  for (const key of Object.keys(styles)) {
    const b = button('styles', key, () => {
      style = key
      controls()
    })
    b.classList.toggle('on', style === key)
    const s = document.createElement('div')
    s.className = 'strip'
    for (const k of [2, 4, 5, 6, 8, 9, 10]) {
      const c = document.createElement('span')
      c.style.background = palette(key)[k]
      s.append(c)
    }
    b.append(s)
  }
}
$('roll').onclick = () => ($('seed').value = Math.floor(Math.random() * 1000000))
$('lock').onchange = controls
$('generate').onclick = async () => {
  const btn = $('generate')
  btn.disabled = true
  btn.textContent = 'Generating…'
  try {
    if (mode === 'Icon' && !scaling() && !$('prompt').value.trim())
      throw Error('Enter a short description')
    request = new AbortController()
    $('job').hidden = false
    $('work').removeAttribute('value')
    const [a, ...rest] = await streamGeneration({
      kind: mode,
      hat,
      style,
      seed: Number($('seed').value),
      prompt: scaling() ? undefined : $('prompt').value.trim() || 'blue potion',
      ...(mode === 'Icon'
        ? {
            size: resolution,
            polish: $('polish').checked,
            compareSeeds: comparing(),
            mascot: $('mascot').checked,
            reference,
            referenceMode: refMode(),
            strength: Number($('strength').value) / 100,
            matchColors: matching(),
          }
        : {}),
      lockPalette: mode === 'Icon' && useStyle(),
      transparent: refMode() === 'silhouette' || $('transparent').checked,
    })
    variants = rest.length ? [a, ...rest] : []
    $('variants').replaceChildren()
    variants.forEach((v, i) => {
      const label = v.size === 16 ? String(i + 1) : (i === 0 ? '★ ' : '') + v.seed
      const b = button('variants', label, () => {
        if (v.size > 16) $('compare').checked = false
        use(structuredClone(v), true)
        toggle('variants', i)
      })
      if (v.size !== 16) b.title = 'Rank ' + (i + 1) + ' · Seed ' + v.seed
      b.prepend(draw(v.tracks[0].frames[0], v.size))
    })
    use(structuredClone(a), true)
    toggle('variants', 0)
  } catch (e) {
    toast(request?.signal.aborted ? 'Generation cancelled' : e.message)
  } finally {
    request = null
    $('job').hidden = true
    btn.disabled = false
    controls()
    btn.textContent = 'Generate'
    icon(btn, 'wand-sparkles')
  }
}
const current = () => timing(asset, track().action)
function size() {
  const padded = current().keyframes?.some((k) => k.lift)
  const height = asset.size + (padded ? 8 : 0)
  const n = asset.size
  const fit = Math.max(
    1,
    Math.floor(
      Math.min(($('stage').clientWidth - 40) / n, ($('stage').clientHeight - 62) / height),
    ),
  )
  const factor = zoom || fit
  $('paper').style.width = n * factor + 'px'
  $('paper').style.height = height * factor + 'px'
  $('paper').style.setProperty('--cell', n * factor + 'px')
  $('paper').style.setProperty('--pad', (height - n) * factor + 'px')
  $('paper').style.backgroundSize = 4 * factor + 'px ' + 4 * factor + 'px'
  locate()
  $('mesh').style.backgroundSize = factor + 'px ' + factor + 'px'
  $('fit').textContent = factor + '×'
  $('minus').disabled = factor <= 1
  $('plus').disabled = factor >= fit
  return factor
}
new ResizeObserver(() => {
  zoom = 0
  size()
}).observe($('stage'))
$('minus').onclick = () => {
  zoom = size() - 1
  size()
}
$('plus').onclick = () => {
  zoom = size() + 1
  size()
}
$('fit').onclick = () => {
  zoom = 0
  size()
}
$('bg').onclick = () => {
  $('paper').className = { '': 'light', light: 'black', black: '' }[$('paper').className]
}
$('grid').onclick = () => {
  $('mesh').hidden = !$('mesh').hidden
  $('grid').classList.toggle('on', !$('mesh').hidden)
}
function setInk(c, pick = true) {
  if (pick) source = c
  ink = c
  $('ink').value = $('hex').value = c
  for (const b of $('palette').children) b.classList.toggle('selected', b.title === source)
  $('replace').disabled = !source || source === ink
}
$('ink').oninput = () => setInk($('ink').value, false)
$('hex').onchange = () =>
  setInk(/^#[a-f\d]{6}$/i.test($('hex').value) ? $('hex').value.toLowerCase() : ink, false)
$('replace').onclick = () => {
  remember()
  for (const t of asset.tracks)
    for (const f of t.frames)
      f.forEach((c, i) => {
        if (c === source) f[i] = ink
      })
  source = ink
  refresh()
}
$('reduce').onclick = () => {
  remember()
  reduceColors(asset, Number($('limit').value))
  refresh()
}
function swatches() {
  const cols = colors(asset)
  if (asset.kind === 'Actor')
    cols.sort((a, b) => palette(asset.style).indexOf(a) - palette(asset.style).indexOf(b))
  $('palette').replaceChildren()
  for (const c of cols.slice(0, 256)) {
    const b = button(
      'palette',
      '',
      () => {
        setInk(c)
        choose('pencil')
      },
      c,
    )
    b.style.background = c
  }
  $('count').textContent = cols.length + ' colors'
  $('limit').onchange = () => ($('reduce').disabled = cols.length <= Number($('limit').value))
  $('limit').onchange()
  if (!cols.includes(source)) source = null
  setInk(ink, false)
}
function choose(v) {
  tool = v
  toggle('tools', ['pencil', 'eraser', 'paint-bucket', 'pipette'].indexOf(v))
}
for (const [v, hint] of [
  ['pencil', 'Pencil (B)'],
  ['eraser', 'Eraser (E)'],
  ['paint-bucket', 'Fill (F)'],
  ['pipette', 'Sample (I)'],
]) {
  icon(
    button('tools', '', () => choose(v), hint),
    v,
  )
}
choose(tool)
function point(e) {
  const box = $('art').getBoundingClientRect()
  const x = Math.floor(((e.clientX - box.left) * asset.size) / box.width),
    y = Math.floor(((e.clientY - box.top) * asset.size) / box.height)
  if (x >= 0 && y >= 0 && x < asset.size && y < asset.size) return [x, y]
}
function stroke(pt) {
  const [x, y] = pt,
    [a, b] = drag || pt,
    steps = Math.max(1, Math.abs(x - a), Math.abs(y - b))
  for (let i = 0; i <= steps; i++) {
    const k =
      Math.round(a + ((x - a) * i) / steps) + asset.size * Math.round(b + ((y - b) * i) / steps)
    frame()[k] = tool === 'eraser' ? null : ink
  }
  drag = pt
  paint()
}
$('art').onpointerdown = (e) => {
  const pt = point(e)
  if (!pt) return
  playing = false
  playIcon()
  const k = pt[0] + asset.size * pt[1]
  if (tool === 'pipette' || e.button === 2) {
    if (frame()[k]) {
      setInk(frame()[k])
      choose('pencil')
    }
    return
  }
  remember()
  if (tool === 'paint-bucket') {
    fill(frame(), asset.size, k, ink)
    refresh()
    return
  }
  $('art').setPointerCapture(e.pointerId)
  stroke(pt)
}
$('art').oncontextmenu = (e) => e.preventDefault()
$('art').onpointermove = (e) => {
  if (drag && point(e)) stroke(point(e))
}
$('art').onlostpointercapture = () => {
  drag = null
  refresh()
}
function locate() {
  const dy = offsetY(asset, track().action, index)
  $('paper').style.setProperty(
    '--offset',
    (dy * parseInt($('paper').style.width)) / asset.size + 'px',
  )
}
function paint() {
  locate()
  draw(frame(), asset.size, $('art'))
  if (asset.kind === 'Import' || asset.kind === 'Icon') draw(frame(), asset.size, $('preview'))
  toggle('frames', index)
  const rail = $('frames'),
    b = rail.children[index]
  if (
    b &&
    (b.offsetLeft < rail.scrollLeft ||
      b.offsetLeft + b.offsetWidth > rail.scrollLeft + rail.clientWidth)
  )
    rail.scrollLeft = Math.max(0, b.offsetLeft - rail.clientWidth / 2)
  $('number').textContent = index + 1 + ' / ' + track().frames.length
}
function playIcon() {
  $('play').replaceChildren()
  icon($('play'), playing ? 'pause' : 'play')
}
$('play').onclick = () => {
  if (!playing && !current().loop && index === track().frames.length - 1) {
    index = 0
    paint()
  }
  playing = !playing
  last = performance.now()
  playIcon()
}
$('fps').oninput = () => {
  const c = current()
  if (c.keyframes) c.fps = Number($('fps').value)
  else asset.fps = Number($('fps').value)
  $('rate').textContent = current().fps + ' fps'
}
$('name').onchange = () => {
  $('name').value = asset.name = $('name').value.trim() || asset.name
}
$('motion').onclick = () => {
  playing = false
  playIcon()
  openComposer(asset, track(), (clip, replace, dir) => {
    const updated = structuredClone(asset)
    const first = installClip(updated, clip, replace)
    remember()
    asset = updated
    row = first + asset.tracks.slice(first, first + 8).findIndex((t) => t.dir === dir)
    index = 0
    playing = true
    last = performance.now()
    zoom = 0
    refresh()
  })
}
$('action').onchange = () => {
  const dir = track().dir
  row = asset.tracks.findIndex((t) => t.dir === dir && t.action === $('action').value)
  index = 0
  zoom = 0
  last = performance.now()
  refresh()
}
function refresh() {
  const a = asset.kind === 'Actor',
    tiles = asset.kind === 'Tiles'
  $('name').value = asset.name
  $('size').textContent = asset.size + ' × ' + asset.size + ' px'
  $('angles').hidden = !a
  $('previewBox').hidden = a
  const selected = variants.findIndex(
    (v) =>
      v.kind === asset.kind &&
      v.size === asset.size &&
      v.prompt === asset.prompt &&
      v.seed === asset.seed &&
      v.variant === asset.variant,
  )
  $('variants').hidden = selected < 0
  $('frames').hidden = $('number').hidden = selected >= 0
  if (selected >= 0) toggle('variants', selected)
  $('tracks').textContent =
    selected >= 0
      ? asset.size === 16
        ? 'Variations'
        : 'Ranked seeds'
      : tiles
        ? 'Corner masks'
        : isClip()
          ? 'Animation'
          : 'Frame'
  $('compass').replaceChildren()
  if (a) {
    for (const d of ['NW', 'N', 'NE', 'W', '', 'E', 'SW', 'S', 'SE']) {
      if (!d) {
        const el = document.createElement('div')
        el.className = 'center'
        el.textContent = track().dir
        $('compass').append(el)
        continue
      }
      const n = asset.tracks.findIndex((t) => t.action === track().action && t.dir === d)
      const b = button(
        'compass',
        '',
        () => {
          row = n
          refresh()
        },
        d,
      )
      const label = document.createElement('span')
      label.textContent = d
      b.append(draw(asset.tracks[n].frames[1], asset.size), label)
      b.classList.toggle('on', n === row)
    }
  } else if (tiles) {
    const ctx = $('preview').getContext('2d')
    $('preview').width = $('preview').height = 96
    const bit = (x, y) => +(Math.hypot(x - 3, y - 3) < 2.6 || x + y < 2)
    for (let y = 0; y < 6; y++)
      for (let x = 0; x < 6; x++) {
        const m = bit(x, y) + 2 * bit(x + 1, y) + 4 * bit(x + 1, y + 1) + 8 * bit(x, y + 1)
        ctx.drawImage(draw(track().frames[m], 16), x * 16, y * 16)
      }
  }
  $('motion').hidden = $('action').hidden = !a
  $('action').replaceChildren(
    ...[...new Set(asset.tracks.map((t) => t.action))].map((k) => new Option(k, k)),
  )
  $('action').value = track().action
  $('fps').value = current().fps
  $('rate').textContent = current().fps + ' fps'
  for (const id of ['fps', 'play', 'rate']) $(id).hidden = !isClip()
  $('frames').replaceChildren()
  track().frames.forEach((f, i) => {
    const b = button('frames', '', () => {
      playing = false
      index = i
      playIcon()
      paint()
    })
    const label = document.createElement('span')
    label.textContent = tiles ? i : String(i + 1).padStart(2, '0')
    b.append(draw(f, asset.size), label)
  })
  playIcon()
  paint()
  buttons()
  size()
  swatches()
}
let last = 0
function tick(t) {
  if (playing && isClip() && t - last >= 1000 / current().fps) {
    const interval = 1000 / current().fps
    last = t - ((t - last) % interval)
    const next = advance(index, track().frames.length, current().loop)
    index = next.index
    playing = next.playing
    if (!playing) playIcon()
    paint()
  }
  requestAnimationFrame(tick)
}
function modal(title, cls = '') {
  $('dialog').className = cls
  $('title').textContent = title
  $('body').replaceChildren()
  $('dialog').showModal()
}
$('close').onclick = () => $('dialog').close()
async function saveRevision(note) {
  const savedAsset = asset
  const info = await api('save', { asset, parentId: revision, note })
  if (asset === savedAsset) revision = info.id
  return info
}
$('save').onclick = async () => {
  try {
    await saveRevision()
    toast('Saved a new version in Library')
  } catch (e) {
    toast(e.message)
  }
}
function modelsChanged(status) {
  if (largeReady !== true && status.large && !reference && mode !== 'Icon') {
    resolution = 32
    $('compare').checked = true
  }
  smallReady = status.small
  largeReady = status.large
  settings()
}
libraryUI({ modal, api, open: (a, id) => use(a, false, id), save: saveRevision, modelsChanged })
api('models')
  .then(modelsChanged)
  .catch((e) => toast(e.message))
$('import').onclick = () => $('file').click()
$('file').onchange = async () => {
  const file = $('file').files[0]
  $('file').value = ''
  if (!file) return
  try {
    if (file.size > 14000000) throw Error('File exceeds 14 MB')
    if (file.name.toLowerCase().endsWith('.json')) {
      const src = JSON.parse(await file.text())
      use(await api('validate', src))
      return
    }
    const bmp = await createImageBitmap(file),
      n = bmp.height,
      w = bmp.width
    if (n > 128 || w % n || w / n > 32)
      throw Error('Use a square PNG or horizontal strip of up to 32 squares, each up to 128 px.')
    const el = document.createElement('canvas')
    el.width = w
    el.height = n
    const c = el.getContext('2d')
    c.drawImage(bmp, 0, 0)
    const frames = Array.from({ length: w / n }, (_, j) => {
      const bytes = c.getImageData(j * n, 0, n, n).data
      return Array.from({ length: n * n }, (_, i) =>
        bytes[4 * i + 3] < 128 ? null : hex(bytes.subarray(i * 4, i * 4 + 3)),
      )
    })
    use({
      kind: 'Import',
      name: file.name.slice(0, -4).slice(0, 150) || 'Imported',
      size: n,
      fps: 8,
      tracks: [{ action: 'Clip', dir: '', frames }],
    })
  } catch (e) {
    toast(e.message)
  }
}
$('items').onclick = () => {
  modal('Inventory kit', 'wideModal')
  const hint = document.createElement('p')
  hint.textContent =
    'Eight hand-designed 32 × 32 icons. Choose a theme, then open an item to edit it or download the whole set. No model needed.'
  const themes = document.createElement('div')
  themes.className = 'itemThemes'
  const grid = document.createElement('div')
  grid.className = 'itemGrid'
  $('body').append(hint, themes, grid)
  let theme = style
  function paint() {
    for (const el of themes.children) {
      const active = theme === el.textContent
      el.classList.toggle('on', active)
      el.setAttribute('aria-pressed', String(active))
    }
    grid.replaceChildren()
    for (const item of itemNames) {
      const a = itemSprite(item, theme)
      const btn = document.createElement('button')
      btn.textContent = item
      btn.prepend(draw(a.tracks[0].frames[0], 32))
      btn.onclick = () => {
        $('dialog').close()
        reference = null
        use(a)
        $('prompt').value = a.name
      }
      grid.append(btn)
    }
  }
  for (const key of Object.keys(pigments)) {
    const btn = document.createElement('button')
    btn.textContent = key
    btn.onclick = () => {
      theme = key
      paint()
    }
    themes.append(btn)
  }
  paint()
  const save = button('body', 'Download set · PNG + JSON', async () => {
    const selected = theme
    try {
      download(await api('items', { theme: selected }), '.zip', selected + '-items')
    } catch (e) {
      toast(e.message)
    }
  })
  save.className = 'primary kitSave'
  icon(save, 'download')
}
function download(blob, ext, name = asset.name) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name.replace(/[^\p{L}0-9_-]+/gu, '-') + ext
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
$('export').onclick = () => {
  playing = false
  playIcon()
  modal('Export ' + asset.name, 'exportPanel')
  function archive(path, label, glyph, hint) {
    const btn = button('body', '', async () => {
      $('dialog').close()
      try {
        const file = await api(path, asset)
        download(file, path === 'pack' ? '.zip' : '-' + path + '.zip')
      } catch (e) {
        toast(e.message)
      }
    })
    btn.dataset.format = path
    icon(btn, glyph)
    const text = document.createElement('span')
    text.textContent = label
    const detail = document.createElement('small')
    detail.textContent = hint
    text.append(detail)
    btn.append(text)
  }
  archive(
    'portable',
    'Any engine · PNG atlas',
    'layout-grid',
    'Named frames, timing, pivots and editable source',
  )
  const animated = asset.kind !== 'Tiles' && asset.tracks.some((t) => t.frames.length > 1)
  archive(
    'frames',
    animated ? 'PNG frames and strips' : 'Individual PNG files',
    'images',
    animated
      ? 'One PNG per frame and one strip per clip, plus the atlas'
      : 'Separate images plus the complete atlas',
  )
  archive('pack', 'Raw sprite sheet', 'package', 'Original cells, sheet.json and editable source')
  if (asset.kind !== 'Tiles')
    archive('godot', 'Godot 4', 'gamepad-2', 'AnimatedSprite2D scene and SpriteFrames resource')
  if (asset.kind === 'Actor')
    for (const dir of [track().dir, undefined]) {
      const action = track().action
      icon(
        button(
          'body',
          action + ' · ' + (dir || 'all directions') + ' · 32×40 strip (.zip)',
          async () => {
            $('dialog').close()
            try {
              const zip = await api('strip', { asset, action, dir })
              download(
                zip,
                '-' + action.replace(/[^a-z0-9_-]+/gi, '-') + '-' + (dir || 'all') + '.zip',
              )
            } catch (e) {
              toast(e.message)
            }
          },
        ),
        'clapperboard',
      )
    }

  for (const scale of [1, 8])
    icon(
      button('body', 'Current frame · ' + asset.size * scale + ' px (.png)', () => {
        const out = document.createElement('canvas')
        out.width = out.height = asset.size * scale
        const ctx = out.getContext('2d')
        ctx.imageSmoothingEnabled = false
        ctx.drawImage($('art'), 0, 0, out.width, out.height)
        out.toBlob((b) => download(b, '-' + index + '-' + scale + 'x.png'))
        $('dialog').close()
      }),
      'image',
    )
}
window.onkeydown = (e) => {
  if (
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) ||
    $('dialog').open ||
    $('composer').open ||
    drag
  )
    return
  const k = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (['s', 'z', 'y'].includes(k)) {
      e.preventDefault()
      $(k === 's' ? 'save' : k === 'y' || e.shiftKey ? 'redo' : 'undo').click()
    }
  } else if (k === ' ' && isClip()) {
    e.preventDefault()
    $('play').click()
  } else if (k === 'g') $('grid').click()
  else if ('befi'.includes(k))
    choose({ b: 'pencil', e: 'eraser', f: 'paint-bucket', i: 'pipette' }[k])
}
controls()
refresh()
requestAnimationFrame(tick)
