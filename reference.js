import { z } from 'zod'
import { hex, rgb, recolor, reduceColors, cutout } from './web/art.js'

const reference = z
  .object({
    size: z.number().int().min(1).max(128),
    pixels: z
      .array(
        z
          .string()
          .regex(/^#[a-fA-F0-9]{6}$/)
          .nullable(),
      )
      .max(128 * 128),
  })
  .refine(
    (r) => r.pixels.length === r.size ** 2 && r.pixels.some(Boolean),
    'Choose a nonempty square reference',
  )

export function prepareReference(input, n, mode) {
  const { size, pixels } = reference.parse(input)
  const swatches = [...pixels]
  const small = { tracks: [{ frames: [swatches] }] }
  // A bounded palette keeps color matching efficient for imported artwork.
  reduceColors(small, 256)
  const palette = [...new Set(swatches.filter(Boolean))]
  if (mode === 'palette') return { palette }
  if (n === 16) throw Error('Remix and silhouette need a 32 or 64 px output.')
  const mask = Array.from({ length: n * n }, (_, i) => {
    const at = (x) => Math.floor(((x + 0.5) * size) / n)
    return pixels[at(i % n) + size * at(Math.floor(i / n))]
  })
  if (!mask.some(Boolean)) throw Error('Reference too small for this size.')
  const initial = new Uint8Array(n * n * 4)
  for (let i = 0; i < mask.length; i++) {
    const c = mask[i]
    // The 64 px model was trained with opaque backgrounds.
    initial.set(c ? [...rgb(c), 255] : n === 64 ? [255, 255, 255, 255] : [0, 0, 0, 0], 4 * i)
  }
  return { initial, mask, palette }
}

// Only flood a nearly white studio background if the border supports it.
// Enclosed highlights are deliberately preserved.
export function removeWhite(frame, n) {
  const match = frame.map((c) => c !== null && rgb(c).every((x) => x >= 218))
  const boundary = []
  for (let i = 0; i < n * n; i++)
    if ((i < n || i >= n * (n - 1) || i % n === 0 || i % n === n - 1) && match[i]) boundary.push(i)
  if (boundary.length < 2 * n) return
  const todo = boundary
  while (todo.length) {
    const i = todo.pop()
    if (!match[i]) continue
    match[i] = false
    frame[i] = null
    if (i % n) todo.push(i - 1)
    if (i % n < n - 1) todo.push(i + 1)
    if (i >= n) todo.push(i - n)
    if (i < n * (n - 1)) todo.push(i + n)
  }
  // Isolated scenery along the outer edge is common in opaque outputs.
  // Retain enclosed highlights and detached details near the main subject.
  const seen = new Set(),
    parts = []
  frame.forEach((c, i) => {
    if (!c || seen.has(i)) return
    const stack = [i],
      part = []
    while (stack.length) {
      const k = stack.pop()
      if (!frame[k] || seen.has(k)) continue
      seen.add(k)
      part.push(k)
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++) {
          if ((k % n) + x >= 0 && (k % n) + x < n) stack.push(k + y * n + x)
        }
    }
    parts.push(part)
  })
  parts.sort((a, b) => b.length - a.length)
  for (const part of parts.slice(1)) {
    const edge = part.some((k) => k % n < 3 || k % n >= n - 3 || k < 3 * n || k >= n * (n - 3))
    if (part.length <= 3 || (edge && part.length < parts[0].length * 0.25))
      for (const k of part) frame[k] = null
  }
}

export function finishIcon(s, data, guide, styleColors, variant) {
  const n = s.size,
    channels = n === 16 ? 3 : 4
  const frame = Array.from({ length: n * n }, (_, i) => {
    const k = i * channels
    if (guide?.mask && s.referenceMode === 'silhouette') {
      if (!guide.mask[i]) return null
      // Recover reference details when a sample leaves a hole in the mask.
      if (n === 32 && data[k + 3] < 128) return guide.mask[i]
    } else if (n === 32 && s.transparent && data[k + 3] < 128) return null
    return hex(data.subarray(k, k + 3))
  })
  if (s.transparent && !(guide?.mask && s.referenceMode === 'silhouette')) {
    if (n === 16) cutout(frame)
    if (n === 64) removeWhite(frame, n)
  }
  if (!frame.some(Boolean))
    throw Error('Empty output. Try a different seed or disable background removal.')
  const asset = {
    name: s.prompt,
    kind: 'Icon',
    style: s.style,
    seed: s.seed,
    prompt: s.prompt,
    transparent: s.transparent,
    lockPalette: s.lockPalette,
    size: n,
    fps: 6,
    variant,
    tracks: [{ action: 'Icon', dir: '', frames: [frame] }],
  }
  if (guide && (s.referenceMode === 'palette' || s.matchColors)) recolor(asset, guide.palette)
  else if (s.lockPalette) recolor(asset, styleColors)
  else if (n > 16) reduceColors(asset, n)
  return asset
}
