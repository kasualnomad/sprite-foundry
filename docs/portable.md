# Portable sprite format v1

Choose **Export → Any engine · PNG atlas**, run `node cli.js export ID ./out --portable` or call `export_portable` with a saved sprite ID. The same renderer handles characters, imported clips, hand-drawn animations, icons and tiles. [Download sample exports](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Starter.zip) or [pick an engine example](../examples/engines/README.md).

## Files and dependencies

| File | Contents | Required by |
| --- | --- | --- |
| `atlas.png` | Transparent RGBA texture at native resolution | Any atlas workflow |
| `clips.json` | Ordered frames, top-left rectangles, names, pivot, timing, tile masks | Custom playback, Canvas, Unity, Pygame |
| `atlas.json` | JSON hash of untrimmed, unrotated named frames and animation key arrays | Atlas loaders such as Phaser and PixiJS |
| `source.json` | Editable pixels and authoring data, including the character rig when present | Sprite Foundry import |
| `frames/<key>.png` | One complete cell per file | Optional split export |
| `strips/<name>.png` | One horizontal strip per clip with at least two frames | Optional split export |

For split export pick **PNG frames and strips**, pass `--frames` instead of `--portable`, or set `split: true` on `export_portable`. It includes all four base files. Static assets get individual PNGs and no redundant strips. Put each asset in a separate directory. Paths inside the metadata are relative. Keep the source for revision work and copy just your runtime files into the game.

## Layered and converted assets

[Layered animations](guide.md#compose-layered-animations) and [prepared PNG sheets](guide.md#prepare-external-sprite-sheets) use the same runtime files. Each export includes the atlas, both manifests, individual frames and strips. Import a clip from `editable/` for frame-by-frame painting. These outputs use per-clip files in place of a combined `source.json`.

- **Layered motion** keeps drawings and pose timing in `motion.json`, exports individual PNGs in `cels/` and includes a standalone `preview.html`. Use the recipe's pivot from `clips.json` in your game.
- **Prepared sheets** put the exports under `32/` or `64/` and record placement and palette details in `report.json`. Keep the original plan and PNG sheets for a rebuild.

## clips.json

The root has `version` (integer 1), `name`, `kind` (Actor, Import, Icon or Tiles), `image`, `origin` (top-left), integer `width` and `height` in pixels, `pivot` as [x, y] in a single cell and a `clips` array. For tiles it also has `cornerBits`. Group by the original `action` and `dir` fields. Use the returned `name` for animation keys and `frames[].key` for texture lookup. Keys are sanitized and deduplicated for filenames. Use them as given, including for non-English and custom actions.

A complete example for a single 16 px icon looks like this.

```json
{
  "version": 1, "name": "Lantern", "kind": "Icon",
  "image": "atlas.png", "origin": "top-left", "width": 16, "height": 16,
  "pivot": [8, 8],
  "clips": [{
    "name": "Icon", "action": "Icon", "dir": "", "fps": 6, "loop": true,
    "frames": [{ "key": "Icon_000", "x": 0, "y": 0, "w": 16, "h": 16 }]
  }]
}
```

A clip is a sequence in playback order. Each rectangle covers pixels from x through x+w−1 and y through y+h−1. No padding between cells. The atlas can contain unused transparent cells to the right of shorter rows. Only play listed frames. Frame zero starts at 0 seconds. A one-shot lasts `frames.length / fps` seconds, then holds its last pose until the game changes states.

## A reference renderer

The caller supplies the decoded image, a Canvas 2D context, the parsed manifest and a clip. Reset the timer when entering a new action. Keep moving the foot position in game space independently of the animation clock.

```js
function draw(ctx, image, sheet, clip, seconds, footX, footY) {
  const n = clip.frames.length
  const tick = Math.floor(Math.max(0, seconds) * clip.fps)
  const i = clip.loop ? tick % n : Math.min(tick, n - 1)
  const f = clip.frames[i]
  const [px, py] = sheet.pivot
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, f.x, f.y, f.w, f.h,
    Math.round(footX - px), Math.round(footY - py), f.w, f.h)
  return !clip.loop && tick >= n
}
```

- In a bottom-left texture system use `height - y - h` for the source y, where height is the atlas height. Use `[px / w, 1 - py / h]` for a normalized bottom-left pivot.
- At integer display scale `s`, multiply the pivot and destination dimensions by `s`. Leave the source rectangle unchanged. Use point filtering and disable texture resizing and mipmaps for crisp pixels.
- A portable character has 32×40 cells and a pivot of [16, 38]. The eight overhead rows hold lift. Avoid applying a second vertical offset. For game-controlled jump physics use the [raw sheet](guide.md#save-and-export), where each cell is 32×32 and the pivot is [16, 30]. You can replace its optional `offsetY` with your simulation's displacement.
- Imported clips and icons retain their square dimensions. The anchor is the floor of half the cell size along each axis.

## Reference values for an importer test

Generate the same hero with `node cli.js demo ./hero --portable`. The 384×1280 image uses eight rows per action, ordered S, SE, E, NE, N, NW, W, SW. Walk and Idle use 8 fps. Run and Jump use 14 fps. There are 240 poses. Keep these constants in a fixture, and read the actual values from JSON in your game.

| Animation | Cells per direction | Example key | Source rectangle [x, y, w, h] |
| --- | ---: | --- | --- |
| Walk | 6 | `Walk_S_000` | [0, 0, 32, 40] |
| Idle | 4 | `Idle_S_000` | [0, 320, 32, 40] |
| Run | 8 | `Run_SE_000` | [0, 680, 32, 40] |
| Jump | 12 | `Jump_NW_005` | [160, 1160, 32, 40] |

## Terrain

The 64×64 atlas holds sixteen 16×16 tiles. Each clip has one frame and an integer `cornerMask`. Assign a bit to each corner using `cornerBits` and share corner values between adjacent map cells. For example, foreground on both top corners gives mask 3.

```js
const tiles = new Map(sheet.clips.map(c => [c.cornerMask, c.frames[0]]))
function at(x, y, corners) {
  const { NW, NE, SE, SW } = sheet.cornerBits
  const top = corners[y], bottom = corners[y + 1]
  return tiles.get((top[x] ? NW : 0) | (top[x+1] ? NE : 0) |
                   (bottom[x+1] ? SE : 0) | (bottom[x] ? SW : 0))
}
```

Draw the selected tile at the cell's top-left corner. The center pivot is optional for grid placement. The corner grid needs one more row and column than the tile map.
