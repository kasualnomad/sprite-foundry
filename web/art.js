export const styles = {
  Tidepool:
    '19172b 2b2946 214358 196275 23958d 48c4ac a0eed1 8f3447 df4841 ff8245 ffd276 fff2c8 663b43 a96140 e99a59 574466',
  Ember:
    '221729 3f2639 702737 a53432 d85631 f7873f ffc567 235466 238e91 68d9b5 ffd780 fff4cd 492a33 884d42 cb8450 63405a',
  Thistle:
    '201937 382849 4c3067 67478a 8a61b0 c488dc edbef4 963549 d95767 ff9287 ffd87d fff3dc 613b54 a45f56 ec9a67 565081',
  Fern: '191e29 273039 2f443c 40634e 66975a aad363 dcf391 7e3e33 db6435 ffa141 ffd479 fff0bf 603646 995446 d6844d 515668',
  Glacier:
    '131a30 23294a 333b65 425787 598cca 8ed1e5 e2faf9 542d73 9743ae ed77ca 91f5ea edfffd 493b61 75527a c38991 4c547c',
}
export const palette = (style) => styles[style].split(' ').map((c) => '#' + c)
export const dirs = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']
const empty = (size) => Array(size * size).fill(null)

// Integer-space puppet. Far limbs disappear behind the coat. Head, cowl and scarf
// have different silhouettes at the three-quarter, profile and back angles.
export function pose(p, dir, walk, t, seed, hat, motion = null) {
  const out = empty(32),
    sign = dir > 4 ? -1 : 1,
    angle = Math.min(dir, 8 - dir)
  const side = [0, 0.7, 1, 0.7, 0][angle],
    back = angle >= 3,
    front = angle < 2
  const stride = motion?.stride ?? (walk ? [0, 1, 1, 0, -1, -1][t] : 0)
  const lift = walk ? [1, 0, 0, 1, 0, 0][t] : 0
  const bob = motion?.bend ?? (walk ? lift : [0, 0, 1, 1][t])
  // The upper body leans as a unit while the boots stay in world space.
  let shift = 0
  const put = (x, y, c) => {
    x += shift
    if (x >= 0 && x < 32 && y >= 0 && y < 32) out[y * 32 + (sign < 0 ? 31 - x : x)] = p[c]
  }
  function box(x, y, w, h, c) {
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) put(i, j, c)
  }
  function oval(x, y, w, h, c) {
    for (let j = 0; j < h; j++) {
      const d = (2 * j + 1) / h - 1
      const gap = Math.round((w * (1 - Math.sqrt(1 - d * d))) / 2)
      box(x + gap, y + j, w - 2 * gap, 1, c)
    }
  }
  function rows(x, y, lines) {
    lines.forEach((s, i) =>
      [...s].forEach((ch, k) => {
        if (ch !== '.') put(x + k, y + i, parseInt(ch, 16))
      }),
    )
  }

  const boots = []
  for (const leg of [1, -1]) {
    const swing = stride * leg
    const raise = motion ? (leg === 1 ? motion.footR : motion.footL) : 0
    const knee = Math.round(raise / 2)
    const x = 16 + Math.round(leg * (3 + knee) * (1 - side) + side * swing * 4) - 2
    const phase = (t + (leg < 0 ? 3 : 0)) % 6
    const y = 25 - (walk ? [2, 1, 0, 0, 0, 1][phase] : Math.min(raise, 3))
    if (raise && (!back || angle === 2)) boots.push({ x, y, raise })
    box(x, 22, 4, y - 19, 1)
    if (side) box(Math.min(14, x), 24, Math.abs(x - 14) + 4, 2, 1)
    rows(x - 1, y, ['.0000.', '.0dc0.', '.0dc00', '.0cdd0', '.00000'])
  }
  shift = motion?.lean ?? 0
  const Y = 18 + bob
  // Two linked segments from shoulder to glove. Positive angles raise
  // the hand, with an elbow bend that keeps the glove clear of the hood.
  function reach(a, amount) {
    const theta = amount * 2.86
    const sx = 15 + a * 5,
      sy = Y + 2
    const ex = sx + a * Math.round(4 * Math.sin(theta * 0.77)),
      ey = sy + Math.round(4 * Math.cos(theta * 0.77))
    const wx = Math.max(3 - shift, Math.min(29 - shift, ex + a * Math.round(4 * Math.sin(theta))))
    const wy = Math.min(29, ey + Math.round(5 * Math.cos(theta)))
    const segment = (x, y, u, v, w, c) => {
      const n = Math.max(1, Math.abs(u - x), Math.abs(v - y))
      for (let i = 0; i <= n; i++)
        box(
          Math.round(x + ((u - x) * i) / n) - Math.floor(w / 2),
          Math.round(y + ((v - y) * i) / n) - Math.floor(w / 2),
          w,
          w,
          c,
        )
    }
    for (const [width, c] of [
      [4, 0],
      [2, 3],
    ]) {
      segment(sx, sy, ex, ey, width, c)
      segment(ex, ey, wx, wy, width, c)
    }
    box(ex - 1, ey - 1, 2, 1, 5)
    rows(wx - 2, wy - 2, ['.00.', '0ed0', '0dc0', '.00.'])
  }
  const arm = (a) => {
    if (motion && (a > 0 ? motion.armR : motion.armL) > 0) return
    const x = 14 + Math.round(a * (6 - side * 2) - side * a * stride * 3),
      y = Y + 1 + Math.round(stride * a)
    rows(x, y, ['.00.', '0440', '0530', '0320', '0dc0', '0ed0', '.00.'])
  }
  arm(1)
  rows(10, Y, [
    '..00000000..',
    '.0344444430.',
    '.0355444430.',
    '.0344444320.',
    '.0ccccccdc0.',
    '.0dddadddc0.',
    '034333332220',
    '000000000000',
  ])
  if (back || angle === 2) {
    const x = 11 - Math.round(4 * side)
    rows(x, Y, [
      '.00000000.',
      '0ceeeeddc0',
      '0eddddddc0',
      '0cddaddcc0',
      '0cccbc0cc0',
      '0ddcacddc0',
      '0cdddddcc0',
      '.00000000.',
    ])
  } else {
    for (let j = 0; j < 6; j++) box(19 - j, Y + j, 2, 1, 13)
    box(15, Y + 4, 2, 2, 10)
    box(16, Y + 4, 1, 1, 11)
  }
  arm(-1)
  const tail = motion?.scarf ?? (walk ? [0, -1, 0, 1, 1, 0][t] : bob)
  const len = Math.min(seed % 3, 2 + shift)
  rows(3 - len, Y - 2 + tail, [
    '.....00000000',
    '..00099988870',
    '008888887770.',
    '.0877700000..',
    '007000.......',
  ])
  rows(9, Y - 3, [
    '..0000000000..',
    '.079888888870.',
    '07899998888770',
    '.077888887770.',
    '...00000000...',
  ])
  let h = 3 + bob
  oval(6, h, 19, 14, 0)
  oval(7, h + 1, 17, 12, 2)
  oval(7, h + 1, 16, 10, 3)
  oval(8, h + 1, 14, 8, 4)
  oval(9, h + 1, 11, 5, 5)
  box(11, h + 1, 5, 1, 6)
  box(9, h + 2, 3, 1, 6)
  if (angle < 3) {
    const x = [9, 12, 17][angle],
      w = [14, 12, 8][angle]
    oval(x - 1, h + 4, w + 2, 10, 2)
    oval(x - 1, h + 3, w + 2, 9, 5)
    oval(x, h + 4, w, 9, 0)
    oval(x + 1, h + 6, w - 2, 6, 1)
    box(x + 2, h + 5, w - 4, 2, 0)
    const blink = motion ? motion.blink : !walk && t === 3 && seed % 2 === 0
    for (let eye of front ? [x + 3, x + w - 5] : [x + 4]) {
      box(eye, h + 8, 2, blink ? 1 : 3, 10)
      if (!blink) box(eye, h + 8, 2, 1, 11)
    }
    box(x + 3, h + 12, w - 6, 1, 7)
    box(x + 4, h + 12, w - 8, 1, 8)
  } else {
    box(10, h + 9, 4, 1, 3)
    box(13, h + 10, 6, 1, 3)
    box(19, h + 9, 2, 1, 3)
    box(11, h + 11, 4, 1, 2)
    if (angle === 3) box(23, h + 7, 1, 4, 1)
  }
  if (hat === 'Scout') {
    for (const x of [8, 19]) rows(x, h - 2, ['.00...', '04400.', '056440', '05443.', '0433..'])
  } else if (hat === 'Mage') {
    rows(6, h - 3, [
      '.......00000.......',
      '......04544300.....',
      '.....0454333330....',
      '....04544332000....',
      '...0455443330......',
      '..0044444333300....',
      '.0333333322222200..',
      '0444555444333333300',
      '0000000000000000000',
    ])
  } else {
    const x = angle < 2 ? 7 : 9
    rows(x, h + 6, ['.00.', '0ea0', '0ad0', '.00.'])
  }
  if (seed % 2) box(10, h + 4, 2, 1, 5)
  // The toes of a bent leg pass in front of the hem on forward views.
  const lean = shift
  shift = 0
  for (const { x, y, raise } of boots) {
    rows(
      x,
      y + 1,
      raise >= 4 ? ['.000.', '0edc0', '0dc00', '.00..'] : ['.000.', '0dc00', '0cdd0', '00000'],
    )
  }
  shift = lean
  if (motion?.armL > 0) reach(-1, motion.armL)
  if (motion?.armR > 0) reach(1, motion.armR)
  return out
}

export function actor(style = 'Tidepool', hat = 'Ranger', seed = 317) {
  const p = palette(style),
    tracks = []
  for (const action of ['Walk', 'Idle'])
    for (const [i, dir] of dirs.entries()) {
      const walk = action === 'Walk'
      tracks.push({
        action,
        dir,
        frames: Array.from({ length: walk ? 6 : 4 }, (_, t) => pose(p, i, walk, t, seed, hat)),
      })
    }
  return { kind: 'Actor', name: style + ' ' + hat, style, hat, seed, tracks, size: 32, fps: 8 }
}

// Corner bits run clockwise from top left. Keep the boundary texture periodic
// so that every compatible neighbor has the same edge pixels.
export function terrain(style, seed) {
  const p = palette(style),
    n = 16
  const frames = Array.from({ length: 16 }, (_, mask) =>
    empty(n).map((_, i) => {
      const x = i % n,
        y = i >> 4,
        u = x / 15,
        v = y / 15
      const k =
        (mask & 1) * (1 - u) * (1 - v) +
        ((mask >> 1) & 1) * u * (1 - v) +
        ((mask >> 2) & 1) * u * v +
        (mask >> 3) * (1 - u) * v
      let z = (x % 15) * 719 + (y % 15) * 823 + seed * 41
      z = Math.abs(Math.sin(z * 12.89) * 1947) % 1
      const m = k + (z - 0.5) * 0.06
      return p[
        m < 0.33
          ? z < 0.06
            ? 4
            : z < 0.28
              ? 2
              : 3
          : m < 0.44
            ? 5
            : m < 0.5
              ? 6
              : m < 0.58
                ? 12
                : m < 0.65
                  ? 14
                  : z < 0.1
                    ? 14
                    : z > 0.88
                      ? 12
                      : 13
      ]
    }),
  )
  return {
    kind: 'Tiles',
    name: style + ' Crossing',
    size: n,
    fps: 6,
    style,
    seed,
    tracks: [{ action: 'Terrain', dir: '', frames }],
  }
}

export const rgb = (c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16))
export const hex = (arr) => '#' + Array.from(arr, (x) => x.toString(16).padStart(2, '0')).join('')
export function colors(asset) {
  return [...new Set(asset.tracks.flatMap((t) => t.frames.flat()).filter(Boolean))]
}
export function recolor(asset, target) {
  const keys = target.map(rgb),
    map = new Map()
  for (const c of colors(asset)) {
    const [r, g, b] = rgb(c)
    const distances = keys.map(([x, y, z]) => 2 * (x - r) ** 2 + 3 * (y - g) ** 2 + (z - b) ** 2)
    map.set(c, target[distances.indexOf(Math.min(...distances))])
  }
  for (const track of asset.tracks)
    for (const frame of track.frames)
      frame.forEach((c, i) => {
        if (c) frame[i] = map.get(c)
      })
}
export function fill(frame, size, i, color) {
  const old = frame[i],
    stack = [i]
  if (color === old) return
  while (stack.length) {
    const k = stack.pop()
    if (frame[k] !== old) continue
    frame[k] = color
    if (k % size) stack.push(k - 1)
    if (k % size < size - 1) stack.push(k + 1)
    if (k >= size) stack.push(k - size)
    if (k < frame.length - size) stack.push(k + size)
  }
}
export function cutout(frame) {
  const counts = new Map()
  for (let i = 0; i < 256; i++)
    if (i % 16 === 0 || i % 16 === 15 || i < 16 || i >= 240)
      counts.set(frame[i], (counts.get(frame[i]) || 0) + 1)
  const [bg, hits] = [...counts].sort((a, b) => b[1] - a[1])[0]
  if (hits < 20) return
  for (let i = 0; i < 256; i++)
    if (frame[i] === bg && (i % 16 === 0 || i % 16 === 15 || i < 16 || i >= 240))
      fill(frame, 16, i, null)
}

// Greedy palette selection across all frames. Frequent colors get more weight,
// but even a tiny bright highlight can win over many near-duplicate shades.
export function reduceColors(asset, limit) {
  const counts = new Map()
  for (const t of asset.tracks)
    for (const f of t.frames) for (const c of f) if (c) counts.set(c, (counts.get(c) || 0) + 1)
  const items = [...counts].map(([color, n]) => ({
    color,
    rgb: rgb(color),
    weight: Math.sqrt(n),
    error: Infinity,
  }))
  if (items.length <= limit) return
  let best = items.reduce((a, b) => (a.weight >= b.weight ? a : b))
  const selected = []
  for (let i = 0; i < limit; i++) {
    selected.push(best.color)
    const [r, g, b] = best.rgb
    let max = 0
    for (const item of items) {
      const [x, y, z] = item.rgb
      item.error = Math.min(item.error, 2 * (r - x) ** 2 + 3 * (g - y) ** 2 + (b - z) ** 2)
      if (item.error * item.weight > max) {
        max = item.error * item.weight
        best = item
      }
    }
    if (!max) break
  }
  recolor(asset, selected)
}
