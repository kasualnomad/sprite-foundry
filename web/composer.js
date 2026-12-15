import { controls, presets, samplePose, rigColors, advance } from './motion.js'
import { dirs, pose } from './art.js'
const $ = (id) => document.getElementById(id)
const blank = {
  action: 'Custom',
  frames: 8,
  fps: 10,
  loop: true,
  keyframes: [{ at: 0 }, { at: 4 }],
}

export function openComposer(asset, track, apply) {
  const modal = $('composer'),
    p = rigColors(asset)
  const recipes = [...Object.values(presets), blank, ...(asset.clips ?? [])]
  const labels = recipes.map(
    (c, i) => new Option(i > Object.keys(presets).length ? 'Saved · ' + c.action : c.action, i),
  )
  $('recipe').replaceChildren(...labels)
  const current = asset.clips?.find((c) => c.action === track.action)
  $('recipe').selectedIndex = current ? recipes.indexOf(current) : 0
  $('facing').replaceChildren(...dirs.map((d) => new Option(d, d)))
  $('facing').value = track.dir
  $('motionError').textContent = ''
  let clip,
    frame = 0,
    playing = false,
    timer
  const key = () => clip.keyframes.find((k) => k.at === frame)
  const inputs = new Map()
  function show() {
    const k = samplePose(clip, frame)
    const pixels = pose(
      p,
      dirs.indexOf($('facing').value),
      false,
      frame,
      asset.seed ?? 317,
      asset.hat ?? 'Ranger',
      k,
    )
    const ctx = $('motionArt').getContext('2d')
    ctx.clearRect(0, 0, 40, 40)
    ctx.fillStyle = '#161822'
    ctx.fillRect(13, 37, 14, 1)
    pixels.forEach((c, i) => {
      if (c) {
        ctx.fillStyle = c
        ctx.fillRect(4 + (i % 32), 8 + Math.floor(i / 32) - k.lift, 1, 1)
      }
    })
    for (const [prop, { el, val }] of inputs) {
      el.value = k[prop]
      val.textContent = k[prop]
    }
    $('blink').checked = k.blink
    $('currentPose').textContent = 'Pose ' + (frame + 1) + ' / ' + clip.frames
    $('pin').textContent = key() ? 'Remove key' : 'Add key'
    $('pin').disabled = !!key() && (frame === 0 || clip.keyframes.length <= 2)
    for (const [i, b] of [...$('keys').children].entries()) {
      b.classList.toggle('on', i === frame)
      b.classList.toggle(
        'marked',
        clip.keyframes.some((k) => k.at === i),
      )
    }
  }
  function play(on) {
    clearInterval(timer)
    playing = on
    $('motionPlay').textContent = on ? 'Pause' : 'Play'
    if (on)
      timer = setInterval(() => {
        const next = advance(frame, clip.frames, clip.loop)
        frame = next.index
        if (!next.playing) play(false)
        show()
      }, 1000 / clip.fps)
  }
  function rail() {
    $('keys').replaceChildren()
    for (let i = 0; i < clip.frames; i++) {
      const b = document.createElement('button')
      b.textContent = i + 1
      b.onclick = () => {
        play(false)
        frame = i
        show()
      }
      $('keys').append(b)
    }
  }
  function update(patch) {
    play(false)
    if (!key()) clip.keyframes.push({ ...samplePose(clip, frame), at: frame })
    Object.assign(key(), patch)
    clip.keyframes.sort((a, b) => a.at - b.at)
    show()
  }
  $('sliders').replaceChildren()
  for (const [prop, [name, min, max, step]] of Object.entries(controls)) {
    const label = document.createElement('label'),
      el = document.createElement('input'),
      val = document.createElement('output')
    Object.assign(el, { type: 'range', min, max, step })
    el.id = 'pose-' + prop
    label.append(name, el, val)
    el.oninput = () => update({ [prop]: Number(el.value) })
    inputs.set(prop, { el, val })
    $('sliders').append(label)
  }
  function load() {
    clip = structuredClone(recipes[$('recipe').selectedIndex])
    frame = 0
    $('clipName').value = clip.action
    $('length').value = clip.frames
    $('speed').value = clip.fps
    $('repeat').checked = clip.loop
    $('overwrite').checked = false
    $('motionError').textContent = ''
    $('applyMotion').textContent = 'Add animation'
    rail()
    show()
    play(true)
  }
  $('recipe').onchange = load
  $('facing').onchange = show
  $('motionPlay').onclick = () => {
    if (!playing && !clip.loop && frame === clip.frames - 1) {
      frame = 0
      show()
    }
    play(!playing)
  }
  $('pin').onclick = () => {
    play(false)
    if (!key()) return update({})
    clip.keyframes = clip.keyframes.filter((k) => k.at !== frame)
    show()
  }
  $('blink').onchange = () => update({ blink: $('blink').checked })
  $('repeat').onchange = () => {
    clip.loop = $('repeat').checked
    show()
  }
  $('speed').onchange = () => {
    clip.fps = Math.max(1, Math.min(24, Math.round(Number($('speed').value))))
    $('speed').value = clip.fps
    play(playing)
  }
  $('length').onchange = () => {
    play(false)
    const n = Math.max(2, Math.min(16, Math.round(Number($('length').value))))
    // Respace the keys and merge those that land on the same frame.
    const keys = new Map()
    for (const k of clip.keyframes) {
      const at = Math.round((k.at * (n - 1)) / (clip.frames - 1))
      keys.set(at, { ...k, at })
    }
    if (keys.size === 1) keys.set(n - 1, { ...keys.get(0), at: n - 1 })
    clip.keyframes = [...keys.values()]
    clip.frames = n
    frame = Math.min(frame, n - 1)
    $('length').value = n
    rail()
    show()
  }
  $('cancelMotion').onclick = () => modal.close()
  $('overwrite').onchange = () =>
    ($('applyMotion').textContent = $('overwrite').checked ? 'Apply changes' : 'Add animation')
  $('applyMotion').onclick = () => {
    try {
      clip.action = $('clipName').value.trim()
      if (!clip.action) throw Error('Enter an action name.')
      apply(clip, $('overwrite').checked, $('facing').value)
      modal.close()
    } catch (e) {
      $('motionError').textContent = e.message
    }
  }
  modal.onclose = () => play(false)
  modal.showModal()
  load()
}
