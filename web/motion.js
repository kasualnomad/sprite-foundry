import { dirs, palette, actor, pose } from './art.js'

// Keys are complete poses at zero-based frame indices. The final interval
// wraps to frame zero for loops and holds the last pose for one-shots.
export const controls = {
  stride: ['Stride', -1, 1, 0.1],
  bend: ['Crouch', 0, 3, 1],
  lean: ['Lean', -2, 2, 1],
  lift: ['Jump height', 0, 8, 1],
  armL: ['Left arm', 0, 1, 0.05],
  armR: ['Right arm', 0, 1, 0.05],
  footL: ['Left foot', 0, 5, 1],
  footR: ['Right foot', 0, 5, 1],
  scarf: ['Scarf', -2, 2, 1],
}
const clip = (action, frames, fps, loop, keyframes) => ({ action, frames, fps, loop, keyframes })
export const presets = {
  Run: clip('Run', 8, 14, true, [
    { at: 0, stride: 1, lean: 1, footL: 2, footR: 1, lift: 1, scarf: -2 },
    { at: 1, stride: 0.8, lean: 1, bend: 1, footL: 3, scarf: -1 },
    { at: 2, lean: 1, bend: 2, footL: 4, scarf: 1 },
    { at: 3, stride: -0.7, lean: 1, footL: 2, scarf: 0 },
    { at: 4, stride: -1, lean: 1, footR: 2, footL: 1, lift: 1, scarf: -2 },
    { at: 5, stride: -0.8, lean: 1, bend: 1, footR: 3, scarf: -1 },
    { at: 6, lean: 1, bend: 2, footR: 4, scarf: 1 },
    { at: 7, stride: 0.7, lean: 1, footR: 2, scarf: 0 },
  ]),
  Jump: clip('Jump', 12, 14, false, [
    { at: 0 },
    { at: 1, bend: 3, armL: 0.2, armR: 0.2, blink: true, scarf: -1 },
    { at: 2, lift: 2, armL: 0.44, armR: 0.44, scarf: 1 },
    { at: 3, lift: 5, armL: 0.75, armR: 0.75, footL: 1, footR: 2, scarf: 2 },
    { at: 5, lift: 8, armL: 1, armR: 1, footL: 3, footR: 2, stride: 0.75, scarf: 1 },
    { at: 6, lift: 8, armL: 0.9, armR: 0.9, footL: 3, footR: 3, stride: 0.65 },
    { at: 8, lift: 4, armL: 0.55, armR: 0.55, scarf: -2 },
    { at: 9, bend: 3, scarf: -2, blink: true },
    { at: 11 },
  ]),
  Wave: clip('Wave', 12, 10, false, [
    { at: 0 },
    { at: 2, armR: 0.55, lean: -1 },
    { at: 3, armR: 1, lean: -1 },
    { at: 5, armR: 0.7, bend: 1, scarf: 1 },
    { at: 7, armR: 1, lean: -1 },
    { at: 9, armR: 0.7, bend: 1, scarf: -1 },
    { at: 11 },
  ]),
  Dance: clip('Dance', 12, 12, true, [
    { at: 0, bend: 2, armL: 0.32, armR: 0.32, scarf: -1 },
    { at: 2, lean: -2, armR: 1, armL: 0.45, footR: 3, stride: -0.6, scarf: 1 },
    { at: 4, lean: -1, armR: 0.8, armL: 0.6, footR: 2, lift: 2, footL: 1, scarf: 2 },
    { at: 6, bend: 2, armL: 0.32, armR: 0.32, scarf: -1, blink: true },
    { at: 8, lean: 2, armL: 1, armR: 0.45, footL: 3, stride: 0.6, scarf: 1 },
    { at: 10, lean: 1, armL: 0.8, armR: 0.6, footL: 2, lift: 2, footR: 1, scarf: 2 },
  ]),
  Trudge: clip('Trudge', 10, 7, true, [
    { at: 0, stride: 0.55, bend: 2, lean: 2, scarf: 2 },
    { at: 2, bend: 3, lean: 1, scarf: 1, blink: true },
    { at: 4, footR: 2, bend: 1, lean: 2, scarf: 2 },
    { at: 5, stride: -0.55, bend: 2, lean: 2, scarf: 2 },
    { at: 7, bend: 3, lean: 1, scarf: 1 },
    { at: 9, footL: 2, bend: 1, lean: 2, scarf: 2 },
  ]),
  Climb: clip('Climb', 8, 8, true, [
    { at: 0, armL: 1, armR: 0.48, footR: 3, lean: -1 },
    { at: 2, armL: 0.7, armR: 0.7, bend: 2, scarf: -1 },
    { at: 4, armR: 1, armL: 0.48, footL: 3, lean: 1 },
    { at: 6, armL: 0.7, armR: 0.7, bend: 2, scarf: 1 },
  ]),
  Bow: clip('Bow', 10, 9, false, [
    { at: 0 },
    { at: 2, lean: 1, bend: 1, scarf: -1 },
    { at: 4, lean: 2, bend: 3, blink: true, scarf: 1 },
    { at: 6, lean: 2, bend: 3, blink: true, scarf: 2 },
    { at: 9 },
  ]),
}
export function samplePose(clip, i) {
  const keys = clip.keyframes
  const next = keys.find((k) => k.at > i)
  const a = next ? keys[keys.indexOf(next) - 1] : keys.at(-1)
  const b = next ?? (clip.loop ? keys[0] : a)
  const t = (i - a.at) / ((next?.at ?? clip.frames) - a.at)
  const result = { blink: !!(t < 0.5 ? a : b).blink }
  for (const [k, [, , , step]] of Object.entries(controls)) {
    const v = (a[k] ?? 0) * (1 - t) + (b[k] ?? 0) * t
    result[k] = step === 1 ? Math.round(v) : Math.round(v * 100) / 100
  }
  return result
}

// Infer color substitutions from the existing Walk/Idle pixels. Majority
// voting keeps one-off manual retouches local to their original frames.
export function rigColors(asset) {
  const base = actor(asset.style, asset.hat, asset.seed)
  const p = palette(asset.style)
  const votes = new Map(p.map((c) => [c, new Map()]))
  for (const [i, t] of base.tracks.entries()) {
    t.frames.forEach((f, j) => {
      const live = asset.tracks[i].frames[j]
      f.forEach((c, k) => {
        if (!c || !live[k]) return
        const histogram = votes.get(c)
        histogram.set(live[k], 1 + (histogram.get(live[k]) || 0))
      })
    })
  }
  return p.map((c) => [...votes.get(c)].sort((a, b) => b[1] - a[1])[0]?.[0] ?? c)
}
export function makeTrack(a, clip, dir, p = rigColors(a)) {
  return {
    action: clip.action,
    dir,
    frames: Array.from({ length: clip.frames }, (_, i) =>
      pose(p, dirs.indexOf(dir), false, i, a.seed ?? 317, a.hat ?? 'Ranger', samplePose(clip, i)),
    ),
  }
}
export function installClip(a, clip, replace = false) {
  if (a.kind !== 'Actor') throw Error('Choose a rigged character first.')
  const old = a.clips ?? []
  const same = (name) => name.toLowerCase() === clip.action.toLowerCase()
  if (['Walk', 'Idle'].some(same)) throw Error('Choose a name other than Walk or Idle.')
  const i = old.findIndex((c) => same(c.action))
  if (i !== -1 && !replace)
    throw Error('Name already used. Choose a new name or enable replacement.')
  if (i === -1 && old.length >= 8)
    throw Error('Eight extra clips already exist. Replace an existing clip.')
  const p = rigColors(a)
  const tracks = dirs.map((d) => makeTrack(a, clip, d, p))
  const offset = i === -1 ? a.tracks.length : 16 + i * 8
  a.tracks.splice(offset, i === -1 ? 0 : 8, ...tracks)
  a.clips = old
  old[i === -1 ? old.length : i] = clip
  return offset
}
export function timing(a, action) {
  return a.clips?.find((c) => c.action === action) ?? { fps: a.fps, loop: true }
}
export function offsetY(a, action, index) {
  const c = timing(a, action)
  return c.keyframes ? -samplePose(c, index).lift : 0
}
export function advance(index, n, loop) {
  if (index + 1 < n) return { index: index + 1, playing: true }
  return { index: loop ? 0 : n - 1, playing: loop }
}
