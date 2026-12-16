import { rgb, hex, reduceColors } from './web/art.js'

function distance(a, b) {
  return (2 * (a[0] - b[0]) ** 2 + 3 * (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2) / 6
}

function neighbors(frame, n, i) {
  const adjacent = []
  for (let y = -1; y <= 1; y++)
    for (let x = -1; x <= 1; x++) {
      if (!(x || y) || (i % n) + x < 0 || (i % n) + x >= n) continue
      const c = frame[i + x + y * n]
      if (c) adjacent.push(c)
    }
  return adjacent
}

// Suppress disconnected dots and unsupported fringe colors on generated cutouts.
// Never erase interior highlights, narrow strokes or pixels from an imported mask.
export function trimFringe(frame, n) {
  if (frame.filter(Boolean).length < 32) return
  const original = frame.slice()
  const counts = new Map()
  for (const c of original) if (c) counts.set(c, (counts.get(c) || 0) + 1)
  original.forEach((c, i) => {
    if (!c) return
    const around = neighbors(original, n, i)
    if (!around.length) frame[i] = null
    else if (
      around.length <= 4 &&
      counts.get(c) === 1 &&
      around.every((v) => distance(rgb(v), rgb(c)) > 32 ** 2)
    ) {
      frame[i] = null
    }
  })
}

// Use broad color clusters instead of picking a palette of extreme sample values.
// Seed from the shared editor quantizer, then fit each swatch to its pixels.
export function simplify(frame, n) {
  const copy = frame.slice()
  reduceColors({ tracks: [{ frames: [copy] }] }, n === 32 ? 16 : 24)
  let palette = [...new Set(copy.filter(Boolean))].map(rgb)
  const pixels = frame.map((c) => c && rgb(c))
  const indices = []
  for (let iteration = 0; iteration < 6; iteration++) {
    const sums = palette.map(() => [0, 0, 0, 0])
    pixels.forEach((p, i) => {
      if (!p) return
      let best = 0,
        error = Infinity
      palette.forEach((color, j) => {
        const d = distance(color, p)
        if (d < error) {
          error = d
          best = j
        }
      })
      indices[i] = best
      for (let k = 0; k < 3; k++) sums[best][k] += p[k]
      sums[best][3]++
    })
    palette = sums.map((sum, j) =>
      sum[3] ? sum.slice(0, 3).map((x) => Math.round(x / sum[3])) : palette[j],
    )
  }
  const swatches = palette.map(hex)
  const clustered = pixels.map((p, i) => p && swatches[indices[i]])
  clustered.forEach((c, i) => {
    if (!c) return
    frame[i] = c
    const around = neighbors(clustered, n, i)
    if (around.includes(c)) return
    const dominant = around.find((v) => around.filter((u) => u === v).length >= 4)
    if (dominant && distance(rgb(c), rgb(dominant)) < 38 ** 2) frame[i] = dominant
  })
}

// Shift darks toward violet and add stepped light along broad, exposed edges.
// Compute the light on the pixel grid; there is no interpolation across edges.
export function light(frame, n) {
  const source = frame.slice()
  const clamp = (v) => Math.min(255, Math.max(0, Math.round(v)))
  const mapped = new Map()
  for (const c of new Set(frame.filter(Boolean))) {
    const [r, g, b] = rgb(c)
    const l = (r * 2 + g * 3 + b) / 6
    const cold = Math.max(0, 1 - l / 150)
    const mid = Math.sin((l * Math.PI) / 255)
    const base = [r * 1.055 + 6 * mid, g * 1.025 - 6 * mid, b * 0.98 + 20 * cold + 4 * mid]
    const high = base.map((v, i) => v + [35, 43, 34][i])
    const shadow = base.map((v, i) => v * [0.86, 0.72, 0.91][i] + [0, 0, 12][i])
    mapped.set(c, {
      l,
      base: hex(base.map(clamp)),
      high: hex(high.map(clamp)),
      shadow: hex(shadow.map(clamp)),
    })
  }
  source.forEach((c, i) => {
    if (!c) return
    const { l, base, high, shadow } = mapped.get(c)
    frame[i] = base
    if (l < 65 || l > 218) return
    const x = i % n,
      y = Math.floor(i / n)
    const read = (dx, dy) => (x + dx < 0 || x + dx >= n ? null : source[(y + dy) * n + x + dx])
    const rim = (side) => [read(side, 0), read(0, side), read(side, side)]
    const dark = (side) => side.filter((v) => (mapped.get(v)?.l ?? 0) < l - 38).length
    const top = rim(-1),
      bottom = rim(1)
    if (dark(top) >= 2 && !dark(bottom) && bottom.includes(c)) frame[i] = high
    else if (dark(bottom) >= 2 && !dark(top) && top.includes(c)) frame[i] = shadow
  })
}

// Collapse near-duplicate shades before the final palette cap. A shared edge
// between two large color masses matters more than a lonely transition pixel.
// Keep high-contrast details (eyes, rim lights) and never change the alpha mask.
export function clusterInk(frame, n) {
  const original = frame.slice()
  const budget = n === 32 ? 16 : 21
  reduceColors({ tracks: [{ frames: [frame] }] }, budget)
  const swatches = new Map([...new Set(frame.filter(Boolean))].map((c) => [c, rgb(c)]))
  for (let pass = 0; pass < 2; pass++) {
    const prev = frame.slice()
    prev.forEach((c, i) => {
      if (!c) return
      const around = neighbors(prev, n, i)
      const inside = around.filter((u) => u === c).length
      if (inside >= 3 || around.length < 4) return
      const source = rgb(original[i])
      let best = distance(source, swatches.get(c)) - inside * 440
      for (const other of new Set(around)) {
        if (other === c) continue
        const votes = around.filter((u) => u === other).length
        if (votes <= inside || votes < 2) continue
        const err = distance(source, swatches.get(other))
        if (err > (inside ? 34 : 56) ** 2) continue
        const cost = err - votes * 410
        if (cost < best) {
          frame[i] = other
          best = cost
        }
      }
    })
  }
}

// Only turn corners where two adjacent pixels agree, and neither opposite
// neighbor continues the same line. All four subpixels copy existing colors.
export function doublePixels(pixels, size) {
  const out = Array(size * size * 4)
  pixels.forEach((c, i) => {
    const x = i % size,
      y = Math.floor(i / size)
    const up = y ? pixels[i - size] : c,
      down = y < size - 1 ? pixels[i + size] : c
    const left = x ? pixels[i - 1] : c,
      right = x < size - 1 ? pixels[i + 1] : c
    // Preserve isolated highlights and tiny gaps without shaving off a corner.
    const continuous = [up, down, left, right].includes(c)
    const corner = (a, b, diagonal) =>
      continuous && up !== down && left !== right && a === b && pixels[diagonal] !== c ? a : c
    const j = 4 * y * size + 2 * x
    out[j] = corner(up, left, i - size - 1)
    out[j + 1] = corner(up, right, i - size + 1)
    out[j + 2 * size] = corner(down, left, i + size - 1)
    out[j + 2 * size + 1] = corner(down, right, i + size + 1)
  })
  return out
}

// At modest variation transfer the model's shading to the reference regions.
// Pool suggestions per swatch so a stray sample cannot move an eye or cut a hole.
// A bounded shift keeps strong contrasts even if the model changed the subject.
export function shadeReference(base, sample, strength, matchColors) {
  const groups = new Map()
  base.forEach((c, i) => {
    if (!c || !sample[i]) return
    if (!groups.has(c)) groups.set(c, [])
    groups.get(c).push(rgb(sample[i]))
  })
  const replacements = new Map()
  for (const [color, values] of groups) {
    const median = [0, 1, 2].map(
      (k) => values.map((p) => p[k]).sort((a, b) => a - b)[Math.floor(values.length / 2)],
    )
    const shifted = rgb(color).map((v, k) => {
      const delta = median[k] - v
      return v + Math.round(Math.max(-36, Math.min(36, delta)) * strength * 2)
    })
    replacements.set(color, { color: matchColors ? color : hex(shifted), median })
  }
  // Transfer a second shade only inside broad patches with local support.
  // Keep linework intact, including when snapping to a locked palette.
  const n = Math.sqrt(base.length)
  const tones = base.map((c, i) => {
    if (!c || !sample[i]) return 0
    const [red, green, blue] = rgb(c)
    const lightness = (2 * red + 3 * green + blue) / 6
    if (lightness < 55 || lightness > 215) return 0
    const { median } = replacements.get(c)
    const [r, g, b] = rgb(sample[i]).map((v, k) => v - median[k])
    const change = (2 * r + 3 * g + b) / 6
    return Math.abs(change) > 16 ? Math.sign(change) : 0
  })
  const supported = base.map((c, i) => {
    const direction = tones[i]
    if (
      !direction ||
      strength < 0.25 ||
      neighbors(base, n, i).filter((v) => v === c).length < 6 ||
      neighbors(tones, n, i).filter((v) => v === direction).length < 5
    )
      return 0
    return direction
  })
  return base.map((c, i) => {
    const color = replacements.get(c)?.color ?? c
    const direction = supported[i]
    if (!direction || neighbors(supported, n, i).filter((v) => v === direction).length < 2)
      return color
    return hex(
      rgb(color).map((v) => Math.max(0, Math.min(255, v + direction * Math.round(55 * strength)))),
    )
  })
}
