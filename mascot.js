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

const ink = '#20132e'

// Pass original detection evidence to seed comparison before adding catchlights.
export function finishFace(f, prompt, eyes = findEyes(f)) {
  if (f.length !== 1024 || !mascotPrompt(prompt)) return false
  if (!eyes) return false
  const { left, right, y } = eyes
  const requested = prompt.toLowerCase().match(/\b(\w+) eyes\b/)?.[1]
  // Keep distinctive multicolor eyes, where the darkest pair can be the
  // lower lashes instead of the pupils. Preserve existing expressions.
  if (requested && !['big', 'large', 'round', 'dark', 'black'].includes(requested)) return false
  for (let j = y - 1; j <= y + 2; j++)
    for (let x = left - 1; x <= right + 1; x++) if (!f[j * 32 + x]) return false
  if (mammal.test(prompt)) {
    const mid = (left + right) / 2
    const whites = []
    for (let j = y; j <= y + 2; j++)
      for (let x = left - 1; x <= right + 1; x++) {
        const c = f[x + 32 * j]
        if (luma(c) > 200) whites.push(c)
      }
    if (whites.length >= 4) {
      const cream = whites.sort((a, b) => luma(b) - luma(a))[1]
      for (const x of [left + 1, right - 1]) {
        const k = x + (y + 2) * 32
        if (
          luma(f[k - 2]) > 175 ||
          luma(f[k + 2]) > 175 ||
          luma(f[k - 1]) > 175 ||
          luma(f[k + 1]) > 175
        )
          f[k] = cream
      }
      for (let x = left + 2; x <= right - 2; x++) {
        f[x + 32 * (y + 1)] = cream
        f[x + 32 * (y + 2)] = Math.abs(x - mid) <= (right - left === 6 ? 0 : 1) ? ink : cream
        const k = x + (y + 3) * 32
        if (f[k] && (luma(f[k + 32]) > 130 || (luma(f[k - 2]) > 160 && luma(f[k + 2]) > 160)))
          f[k] = cream
      }
    }
  }
  const iris = '#64364d'
  for (const x of [left, right])
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        f[x + dx + 32 * (y + dy)] =
          dx === 0 && dy === 0 ? '#fffbed' : dx === 0 && dy === 1 ? iris : ink
      }
  return true
}
