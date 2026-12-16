import { rgb } from './web/art.js'
// Find two small dark clusters inside a lighter face on the 32 px draft.
// Reject weak pairs and prefer a locally symmetric neighborhood.
function luma(c) {
  if (!c) return 0
  const [r, g, b] = rgb(c)
  return (r * 2 + g * 3 + b) / 6
}
export function findEyes(f) {
  const lum = f.map(luma)
  let best = null
  for (let y = 8; y <= 17; y++) {
    const candidates = []
    for (let x = 4; x < 28; x++) {
      const i = y * 32 + x
      const at = (dx, dy) => lum[i + dx + dy * 32]
      let center = 0,
        surround = 0,
        dark = 0
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const v = at(dx, dy)
          if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) {
            center += v / 9
            if (v < 85) dark++
          } else surround += v / 16
        }
      if (!at(-2, 0) || !at(2, 0) || !at(0, -3) || !at(0, 3) || !dark) continue
      const score = surround - center + (surround - at(0, 0)) * 0.24
      if (score > 5 && dark >= 2 && center > 0) candidates.push({ x, score })
    }
    for (const a of candidates)
      for (const b of candidates) {
        const d = b.x - a.x,
          mid = (a.x + b.x) / 2
        if (d < 6 || d > 11 || Math.abs(mid - 15.5) > 4) continue
        let error = 0
        for (let k = -4; k <= 3; k++)
          for (let off = -5; off <= 2; off++) {
            const left = a.x + off,
              right = b.x - off
            error +=
              Math.abs(
                (left >= 0 ? lum[(y + k) * 32 + left] : 0) -
                  (right < 32 ? lum[(y + k) * 32 + right] : 0),
              ) / 64
          }
        const score =
          0.25 * (a.score + b.score) +
          0.5 * Math.min(a.score, b.score) -
          error * 0.65 -
          3 * Math.abs(13 - y) -
          Math.abs(d - 7) * 3
        if (score >= 46 && error < 75 && (!best || score > best.score))
          best = { score, left: a.x, right: b.x, y, error }
      }
  }
  return best
}

const mammal = /\b(fox|kitten|puppy|panda|cat|dog|wolf|bear|corgi|tiger)\b/i
export function mascotPrompt(prompt) {
  return (
    (mammal.test(prompt) || /\b(owl|bunny|rabbit|dragon)\b/i.test(prompt)) &&
    !/\b(sleep\w*|closed|wink\w*|blind|side|profile|rear|back|angry|cry\w*|cyclops|skull|mask|helmet|statue|plush|logo|eyepatch|glasses|sunglasses|realistic|scary|one-eyed)\b/i.test(
      prompt,
    )
  )
}

const ink = '#21152e'
const eyeColor = {
  green: ([r, g, b]) => g > r + 24 && g > b + 22,
  blue: ([r, g, b]) => b > r + 35 && b > g + 8,
  yellow: ([r, g, b]) => r > b + 60 && g > b + 45,
}

// Prefer visible evidence of a requested iris on *both* sides. Never infer
// a new eye color from the prompt when it isn't present in the artwork.
function irises(f, prompt) {
  const test = eyeColor[prompt.toLowerCase().match(/\b(blue|green|yellow) eyes\b/)?.[1]]
  if (!test) return
  const hits = []
  for (let y = 8; y <= 17; y++)
    for (let x = 5; x <= 26; x++) {
      const k = x + y * 32
      if (f[k] && test(rgb(f[k]))) hits.push({ x, y, k })
    }
  if (hits.length < 2 || hits.length > 25) return
  const mid = (Math.min(...hits.map((h) => h.x)) + Math.max(...hits.map((h) => h.x))) / 2
  const groups = [hits.filter((h) => h.x < mid), hits.filter((h) => h.x > mid)]
  if (groups.some((g) => !g.length)) return
  const mean = (g, key) => Math.round(g.reduce((s, h) => s + h[key], 0) / g.length)
  const [left, right] = groups.map((g) => mean(g, 'x'))
  const y = mean(hits, 'y')
  if (
    right - left < 6 ||
    right - left > 11 ||
    Math.abs(mean(groups[0], 'y') - mean(groups[1], 'y')) > 1
  )
    return
  for (const x of [left, right]) {
    let dark = 0
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const c = f[x + i + 32 * (y + j)]
        if (!c) return
        if (luma(c) < 90) dark++
      }
    if (dark < 3) return
  }
  const sorted = hits.map((h) => f[h.k]).sort((a, b) => luma(b) - luma(a))
  return {
    left,
    right,
    y,
    iris: sorted[Math.floor(sorted.length / 3)],
    error: Math.abs(groups[0].length - groups[1].length) * 7 + Math.max(0, right - left - 8) * 6,
  }
}
export function detectPair(f, prompt) {
  return irises(f, prompt) ?? findEyes(f)
}

function inspect(f, x, y, iris) {
  const points = []
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const k = x + dx + 32 * (y + dy)
      if (!f[k]) return null
      if (luma(f[k]) < 87 || f[k] === iris) points.push({ dx, dy, k })
    }
  return points
}
export function finishFace(f, prompt, eyes = detectPair(f, prompt)) {
  if (f.length !== 1024 || !eyes || !mascotPrompt(prompt)) return false
  const { left, right, y, iris } = eyes
  const requested = prompt.toLowerCase().match(/\b(\w+) eyes\b/)?.[1]
  if (requested && !iris && !['big', 'large', 'round', 'dark', 'black'].includes(requested))
    return false
  const pair = [left, right].map((x) => inspect(f, x, y, iris))
  if (!pair.every(Boolean)) return false
  const counts = pair.map((g) => g.length)
  if (!iris && (Math.min(...counts) < 2 || Math.abs(counts[0] - counts[1]) > 4)) return false
  const area = (counts[0] + counts[1]) / 2
  const width = iris || area >= 7 ? 3 : area >= 3 ? 2 : 1
  const height = iris || area >= 4.5 ? 3 : 2
  const mid = (left + right) / 2
  for (const [idx, x] of [left, right].entries()) {
    const points = pair[idx]
    const dx =
      width === 3 ? -1 : width === 1 ? 0 : points.reduce((s, p) => s + p.dx, 0) < 0 ? -1 : 0
    const dy = height === 3 ? -1 : points.reduce((s, p) => s + p.dy, 0) < 0 ? -1 : 0
    for (const p of points) {
      if (p.dx >= dx && p.dx < dx + width && p.dy >= dy && p.dy < dy + height) continue
      const other = f[p.k + (p.dx < dx ? -1 : 1)]
      if (luma(other) > 90) f[p.k] = other
    }
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const k = x + dx + i + (y + dy + j) * 32
        const glint =
          width === 3 ? i === 1 && j === 1 : width === 2 && i === 0 && j === 0 && height === 3
        const pupil = iris && ((j === 2 && i !== 2) || (j === 1 && i === 0))
        f[k] = glint ? '#fffbed' : pupil ? iris : ink
      }
  }
  if (mammal.test(prompt)) {
    const whites = []
    for (let j = y + 1; j <= y + 3; j++)
      for (let x = left + 1; x < right; x++) {
        const c = f[j * 32 + x]
        if (luma(c) > 200) whites.push(c)
      }
    if (whites.length >= 5) {
      const cream = whites.sort((a, b) => luma(b) - luma(a))[1]
      for (let x = left + 2; x <= right - 2; x++)
        for (let j = 2; j <= 3; j++) {
          const k = x + 32 * (y + j)
          if (f[k] && (j === 2 || luma(f[k + 32]) > 130))
            f[k] = j === 2 && Math.abs(x - mid) < 1 ? ink : cream
        }
    }
  }
  return true
}
