import { rgb } from './web/art.js'

const value = (c) => {
  if (!c) return 0
  const [r, g, b] = rgb(c)
  return (2 * r + 3 * g + b) / 6
}

function bounds(frame, n) {
  let left = n,
    top = n,
    right = -1,
    bottom = -1
  frame.forEach((c, i) => {
    if (!c) return
    const x = i % n,
      y = Math.floor(i / n)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  })
  return { left, top, right, bottom }
}

// Finish new cutouts. Skip isolated gaps and avoid extending
// an already dark outline. Translate by whole pixels, never crop to fit.
export function frameIcon(frame, n) {
  const copy = frame.slice()
  const ink = '#21152e'
  const lights = copy.map(value)
  for (let i = 0; i < copy.length; i++) {
    const x = i % n
    const edge = [i - n, i + n, x ? i - 1 : -1, x < n - 1 ? i + 1 : -1]
    if (!copy[i]) {
      if (edge.some((k) => lights[k] > 69) && edge.filter((k) => copy[k]).length <= 2)
        frame[i] = ink
    } else if (lights[i] < 68 && edge.some((k) => !copy[k])) frame[i] = ink
  }
  const { left, top, right, bottom } = bounds(frame, n)
  if (right < 0) return
  const dx = Math.round((n - 1 - left - right) / 2)
  const dy = Math.round((n - 1 - top - bottom) / 2)
  const offset = dy * n + dx
  if (offset) {
    const shifted = Array(n * n).fill(null)
    frame.forEach((c, i) => {
      if (c) shifted[i + offset] = c
    })
    frame.splice(0, frame.length, ...shifted)
  }
}

// Compare technical defects only. Work on the same 32 px drafts for both
// resolutions so that choosing a different size does not reroll the pose.
export function assess(frame, n, details = {}) {
  const levels = frame
    .filter(Boolean)
    .map(value)
    .sort((a, b) => a - b)
  if (!levels.length) return { penalty: Infinity }
  const span = levels[Math.floor(levels.length * 0.95)] - levels[Math.floor(levels.length * 0.05)]
  const { left, top, right, bottom } = bounds(frame, n)
  let touching = 0,
    singles = 0,
    largest = 0
  const seen = new Set()
  for (let i = 0; i < frame.length; i++) {
    if (!frame[i]) continue
    if (i % n === 0 || i % n === n - 1 || i < n || i >= frame.length - n) touching++
    if (seen.has(i)) continue
    const stack = [i]
    let count = 0
    while (stack.length) {
      const k = stack.pop()
      if (!frame[k] || seen.has(k)) continue
      seen.add(k)
      count++
      let supported = false
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!(dx || dy) || (k % n) + dx < 0 || (k % n) + dx >= n) continue
          const j = k + dx + n * dy
          if (frame[j] === frame[k]) supported = true
          if (frame[j] && !seen.has(j)) stack.push(j)
        }
      if (!supported) singles++
    }
    largest = Math.max(largest, count)
  }
  const detached = levels.length - largest
  const extent = (Math.max(right - left, bottom - top) + 1) / n
  // Repeated light/dark reversals in a 2x2 patch often mean noisy glass,
  // broken lines or a stray fringe. Exclude transparency and simple gradients.
  let crossings = 0
  const lum = frame.map(value)
  for (let i = 0; i < frame.length - n; i++) {
    if (i % n === n - 1 || !frame[i] || !frame[i + 1] || !frame[i + n] || !frame[i + n + 1])
      continue
    const a = lum[i],
      b = lum[i + 1],
      c = lum[i + n],
      d = lum[i + n + 1]
    if (Math.min(a, d) - Math.max(b, c) > 36 || Math.min(b, c) - Math.max(a, d) > 36) crossings++
  }
  const { eyes } = details
  const faceCost =
    eyes === undefined ? 0 : eyes ? eyes.error / 6 + Math.max(0, 76 - (eyes.score ?? 76)) / 3 : 14
  // A broad, perfectly flat base can be the cropped edge of a partial sprite.
  const base = frame.slice(bottom * n, (bottom + 1) * n).filter(Boolean).length
  // A flat patch wins on noise alone. Give some weight to distinct ramps,
  // excluding flecks that cover less than 1.4% of the silhouette.
  const area = new Map()
  for (const c of frame) if (c) area.set(c, (area.get(c) ?? 0) + 1)
  const tones = [...area.values()].filter((n) => n >= levels.length * 0.014).length
  const penalty =
    faceCost +
    Math.min(12, crossings * 0.39) +
    Math.max(0, 12 - tones) * 0.95 +
    Math.max(0, base / n - 0.45) * 26 +
    Math.min(20, touching) * 2 +
    Math.min(30, detached * 2) +
    Math.max(0, 125 - span) / 4 +
    Math.max(0, 0.74 - extent) * 80 +
    (singles / levels.length) * 90
  return { touching, detached, singles, crossings, span: Math.round(span), penalty }
}
