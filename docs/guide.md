# Sprite Foundry user guide

[Download or run from source](../README.md) · [Draw](#make-an-asset) · [Animate](#animate-a-character) · [Layers](#compose-layered-animations) · [PNG sheets](#prepare-external-sprite-sheets) · [Export](#save-and-export) · [Automation](#headless-workflows) · [AI assistants](#connect-an-ai-assistant) · [Development](#development)

## Local setup

Use **Setup** in the desktop or browser editor to install optional text-to-image models. In a source checkout, use `node models/restore.js` for 16×16 (246 MB) and `npm run models:large` for 32×32 and 64×64 (1.08 GB). Both installers download from Hugging Face and verify each file against a pinned SHA-256 manifest. The large generator tries DirectML on Windows and otherwise uses the CPU. Set `FOUNDRY_DEVICE=cpu` before launch to force CPU inference.

The desktop app and its command use `~/.sprite-foundry/library` and `~/.sprite-foundry/models` in your home folder. A source checkout uses `library/` and `models/` in that checkout. Set `FOUNDRY_LIBRARY` and `FOUNDRY_MODELS` to matching absolute paths before starting each process to share assets across installations. Run `doctor` using the command for that installation to verify the paths. If you move the app, copy the connection settings again.

## Make an asset

* **Character** makes a hooded traveler with three headwear shapes and five color styles. Choose a preset, then Generate. Try the direction buttons, Walk or Idle, and the speed slider. The seed changes small details. The actor uses a hand-built pixel rig. Each 32×32 pose has a fixed ground anchor. Edit a frame to change that pose only.
* **Item kit** opens [eight editable inventory designs](#inventory-kit) in five themes. It works without any model downloads.
* **AI icon** runs a local model. Try a short English prompt like “brass lantern with cyan glass”. Choose 16×16 for four quick variations, or 32×32 or 64×64 for a single sprite or a ranked set. Use the dice to try another seed. [Icon preview](icons.png)
* **Tiles** generates one procedural 16×16 two-material transition set. Check the composed map on the right. Manual edits to an edge can break a seam. [Tile preview](tiles.png)
* **Import** opens an exported source.json, a square PNG up to 128×128, or a single horizontal strip of up to 32 square frames. Alpha becomes transparent below 128 and opaque otherwise. The swatch list shows the first 256 colors. Use Reduce colors to share one palette across a whole clip.

Use B for pencil, E for eraser, F for connected fill, I or right-click for sampling, G for grid and Space for playback. Ctrl+Z and Ctrl+Y undo and redo pixel changes. Select a swatch, change its color using the picker or hex field, then press Replace to change every matching pixel in every frame.

## Inventory kit

Choose **Item kit**, select Tidepool, Ember, Thistle, Fern or Glacier and click a sprite to edit it. **Download set** exports all eight original drawings in the selected theme. For all five themes, [download the complete kit](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Items.zip). These assets use the project's [MIT license](../LICENSE).

Run `node cli.js make_item_set` for Tidepool or call the MCP tool `make_item_set` with `{"theme":"Ember"}`. The command saves eight versions in your library and returns their IDs and an export folder. Use an ID with `view_sprite` or `edit_sprite`.

* Use any transparent 32×32 PNG from `sprites/` directly in a game.
* For a texture atlas, load `items.png` and read the `frames` array in `items.json`. The four columns and two rows have no padding. Each frame uses top-left pixel coordinates and a center pivot of (16, 16).
* Import a file from `editable/` into the editor to change pixels or recolor a single item. Save and export your edits separately. The kit always starts from the original drawings.

## Compare sprite drafts

![Twelve automatically selected sprites, including a fox, a dragon, a kitten, a knight, a potion, a lantern, a mushroom and a chest](gallery.png)

These are the first-ranked results from **Compare 4 seeds** at 32×32, displayed at 4×. The first twelve prompts use seeds 317–320. [See all 48 drafts](candidates.png), ordered left to right by rank.

![Second set of automatically selected sprites including a raccoon, mouse, turtle, bat, bee, slime, bucket, pickaxe, bell, boots, pear and crystal](field.png)

The second twelve prompts use seeds 2189–2192. [See all 48 drafts](field-candidates.png). Inspect the bucket row, for example. The prompt asks for water, but the top pick looks empty. A clean outline can score well even when a detail is missing.

[Read the prompts and settings](../tests/gallery.js). With the large model installed, run `node tests/gallery.js` for the first set and `node tests/gallery.js --extra` for the second. Each command writes a sheet of first picks and a sheet of every candidate, including the misses. Inference can vary across devices.

1. In **AI icon**, choose 32×32 or 64×64. With the large model installed at launch, the editor starts at 32×32 with comparison enabled. Leave **Pixel shading** and **Remove background** on and clear any reference.
2. Turn on **Compare 4 seeds**. Generate runs four consecutive seeds locally and takes about four times as long. The star marks the first choice. Pick any thumbnail under the canvas to load that sprite and its seed.
3. To reproduce a single result, leave comparison off and use the selected seed with the same prompt and settings. To repeat a comparison, enter the original starting seed. Both sizes rank the same 32×32 drafts before the larger model adds shading.

The ranking favors intact silhouettes, clear contrast, connected shapes and fewer isolated colors. It penalizes abrupt checkerboard patterns and gives some weight to colors covering at least 1.4% of the sprite to help retain shading. For common animal prompts it also checks paired features. It cannot tell whether a sprite follows every word in the prompt. Check anatomy, accessories and colors before shipping.

**Refine animal faces** looks for a pair of eyes on a front-facing animal. It sizes pupils to the detected features and can add catchlights or center a nose on a light muzzle. For requested blue, green or yellow eyes it checks for matching color on both sides. It skips uncertain pairs and prompts such as “sleeping kitten”. Turn it off to skip this step. The pass only runs on fresh cutouts or palette-guided drafts.

## Use a reference image

To enlarge an existing sprite, select **AI icon → 64 × 64 → PNG** and open the [32×32 fox starter](fox.png). Choose **Scale**, then **Generate**. This works offline with no model installed. You can also use **Use frame** to pin the current canvas. The reference stays pinned until cleared.

![Two foxes in blue scarves. The top row starts from a generated sprite and the bottom row from a hand-drawn sprite. Both keep their faces at twice the resolution.](reference.png)

* **Top row** shows a generated 32×32 fox, a 64×64 Remix and a 64×64 Silhouette with reference colors locked. To reproduce it, use “cute forest fox wearing a blue scarf” with seed 318 and Pixel shading enabled. Pin that frame for both runs. Use seed 77 at 45% for Remix and seed 99 at 50% for Silhouette.
* **Bottom row** starts with the hand-drawn 32×32 starter. The middle shows Scale at 64×64. The right shows Remix at 64×64 with “orange fox, blue scarf, gold pin, bushy tail”, seed 77 and 45% variation. All six sprites are enlarged for inspection.

| Mode | Effect |
| --- | --- |
| Scale | Keep the source colors. Smooth corners with existing pixels at 2× or 4×. Other ratios use nearest-neighbor sampling. |
| Palette | Generate a different subject with colors sampled from the reference. Available at every size. |
| Remix | Guide a 32×32 or 64×64 sprite with an existing frame. |
| Silhouette | Keep the original outline and gaps using a nearest-neighbor transparency mask. Use a transparent PNG. |

**Variation** defaults to 30%. Through 50%, Remix and Silhouette transfer color and shading to the reference while protecting small details. Above 50%, the model can redraw the interior and change facial features. **Keep reference colors** limits the result to the sampled palette (up to 256 colors). This can make subtle changes hard to see. Use Replace for an exact color change.

**Pixel shading** groups similar colors, cools dark tones and adds stepped lighting to new 32×32 and 64×64 sprites. On a fresh transparent 32×32 draft it first groups the base colors into up to 16 swatches. It merges weakly contrasting flecks with nearby color clusters. Face and outline details can add swatches afterward. For transparent 64×64 generation without a shape reference, it starts with a 32×32 pose and uses the 64×64 model for shading. Turn it off for a direct sample at the selected resolution.

The 32×32 model predicts transparency. Direct 64×64 samples use a white backdrop when **Remove background** is on. Check pale subjects against a contrasting background. At 16×16 the editor removes the dominant border color. Icons are still images. Motion studio uses the separate Character rig.

## Animate a character

![Four procedural actions showing a run, jump, dance and wave](motions.gif)

1. Open a Character and select **Motion** beside the action menu. Try Run, Jump, Wave, Dance, Trudge, Climb or Bow. Select Custom to start from a neutral pose.
2. Pick a frame, then adjust the sliders. A diamond marks each keyframe. The editor fills in the poses between them. Test different directions and turn Loop off for a one-shot.
3. Name the motion and choose **Add animation**. Use the action menu to switch between clips. Save a version or export the result.

A character can hold up to eight extra actions of 2–16 frames each. Each new action has its own speed and loop setting. Walk and Idle share the original speed. Motion uses the original rig and infers palette changes from Walk and Idle. Hand-painted details stay on the frames you edited. Replacing an action redraws that action in all directions. Use a fresh name to keep both versions. Imported PNGs have no rig.

## Save and export

For most games start with **Export → Any engine · PNG atlas**. You get a transparent texture, a named JSON atlas, a playback manifest and editable source. **PNG frames and strips** adds numbered images for each pose and one horizontal strip per multi-frame clip. All character motion is baked into 32×40 cells anchored at (16, 38). [Try the offline kit](../examples/engines/README.md) or [write an importer](portable.md).

### Raw sprite sheet

Save or Ctrl+S writes a new version in `library/<id>/`. Unsaved edits are held in the tab. Save before closing it. The Library button reopens versions from the editor, CLI and MCP server.

Choose **Raw sprite sheet** to keep unpadded pixels and separate vertical motion. You can also save a single PNG at native or 8× scale. Copy `sheet.png` and `sheet.json` into a game. Keep `source.json` for edits. Read the frame rectangles in top-left pixel coordinates. Group by action and dir, then play in index order at the recorded fps. Idle rows use four cells. The unused cells are transparent. The actor pivot is (16, 30). Terrain uses masks 0–15 with corner weights NW=1, NE=2, SE=4, SW=8.

For characters with extra motions, `sheet.json` version 2 includes `animations` with per-action fps and loop settings. Apply the frame's signed `offsetY` to its draw position in pixels, with positive Y pointing down. For example, -8 places the character eight pixels higher.

For simpler playback, choose a **32×40 strip** from Export. This ZIP contains `strip.png` and `strip.json` for the selected action, either in one direction or all eight. The pixels already include jump height. Draw every cell at pivot (16, 38) without another vertical offset.

## Godot 4

Choose **Export → Godot 4** for a character, icon or imported clip. Extract the ZIP to its own folder inside your game. Keep `atlas.png`, `sprite.tscn` and `animations.tres` together. After Godot imports the texture, drag `sprite.tscn` into a 2D scene. The scene plays the first clip automatically. A character's origin is at its feet, with vertical movement already included. Play named clips like `$Sprite.play("Walk_SE")`. Keep `source.json` to reopen the sprite in the editor. For terrain, use the PNG and JSON atlas.

[The Courtyard](../examples/godot) is a working character controller with a shadow, eight directions and a one-shot jump. Its hero is the same export produced by `node cli.js demo ./hero --godot`.

## Prepare external sprite sheets

Use `prepare-sprites` with a transparent PNG grid from a drawing program or an image generator. The examples below use Node.js from a source checkout. With the desktop download, replace `node cli.js` with `.\sprite-foundry.cmd` on Windows or `./sprite-foundry` on Mac. Run it from the extracted folder. Conversion uses no network access, model weights or service keys. The image generator you choose may charge separately.

For an AI-assisted workflow, start by asking for a character turnaround on a transparent 2×2 grid. Approve the design, then give the artist or image model that sheet as a reference for a separate animation. Specify an evenly spaced grid, one complete figure per cell with transparent padding, a consistent scale, a fixed camera and explicit contact and passing poses. Check the output for duplicate frames and wrong directions. A smaller sprite may need a simpler design with fewer accessories and larger eyes.

Save this as `plan.json` beside the two PNGs. Adjust the file names, dimensions, directions and action to match your actual artwork.

```json
{
  "name": "Forest courier",
  "sizes": [32, 64],
  "colors": 24,
  "fps": 10,
  "sheets": [
    {
      "file": "courier.png",
      "columns": 2, "rows": 2,
      "action": "Idle", "directions": ["S", "E", "N", "W"],
      "align": "head"
    },
    {
      "file": "walk.png",
      "columns": 4, "rows": 2,
      "action": "Walk", "dir": "E",
      "align": "head", "holdTop": 0.44
    }
  ]
}
```

```sh
node cli.js prepare-sprites plan.json built
node cli.js import built/64/editable/Walk_E.json
```

Use a fresh destination folder with an existing parent. The second command optionally adds one clip to your library. You can also open a JSON file from `editable/` using **Import**. To bring all clips into a game, load `atlas.png` with `clips.json` from the chosen size. Each size includes `atlas.json` for texture packers, individual frames and transparent animation strips. The combined atlas uses a bottom-center pivot on the ground line. Editable clips use the editor's usual center pivot when re-exported separately.

| Field | Behavior |
| --- | --- |
| `directions` | One still per cell in reading order, using the eight compass directions. Use `S` for front, `N` for back. |
| `dir` | One optional direction for an entire animation. Omit `directions` for clips. All cells play in reading order. |
| `align` | Horizontal anchor. `grid` keeps cell centers, `center` uses each bounding box and `head` estimates head position from upper silhouette rows. All three ground each frame at the bottom. Use direct import for jumps with baked vertical motion. |
| `snap` | Defaults to true. Estimates a subpixel offset from repeated color boundaries and shares it across a clip. Set to false if outlines or eyes get worse. |
| `holdTop` | Optional fraction from 0 to 0.8 of the canvas height. Copies the upper rows of a representative frame over the whole clip to suppress flicker. Leave at zero for turning, head movement or blinking. |
| `sizes`, `colors`, `fps` | Choose 32, 64 or both. One palette per size across all input sheets, limited to 4–64 colors. Playback supports 1–24 fps. |

The converter treats alpha below 128 as empty and rejects empty cells or artwork touching cell boundaries. Each sheet gets a shared scale with a two-pixel margin at 32 and four pixels at 64. Use up to 32 cells per sheet and 128 cells in the combined atlas including empty cells. Inspect `report.json` for source bounds, palette and frame counts.

**Codex, Claude Code and Antigravity** can run the same CLI command using the packaged launcher or a checkout. Supply PNGs or use an available image tool first. A local vision model can review the finished frames. Verify dimensions and frame counts from the manifest and watch the loop at game size. The converter cannot infer unseen poses or repair inconsistent clothing.

## Compose layered animations

A cel is one small drawing, such as a boot or a face. Reuse it wherever it appears, with a different position on each frame. This keeps a character's design consistent across poses. An artist or agent supplies the drawings and motion. The command works offline and does not infer a skeleton from a flat sprite.

![Pip the frog walking with a satchel and scarf](pip.gif)

[Try the offline kit](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Motion.zip) or start in the extracted desktop folder. Both desktop downloads include the sample recipes. Replace `node cli.js` in the commands below with `.\sprite-foundry.cmd` on Windows or `./sprite-foundry` on Mac. From source, install the dependencies first. Build [Pip's 12-frame walk](../examples/pip.json) and open `pip/preview.html` in a browser. Switch directions, slow playback, step through the poses or hide the near arm to see the bag behind it. The preview includes the artwork and works without a local server.

```sh
node cli.js compose-sprites examples/pip.json pip
```

### Edit the artwork

1. Open `pip/cels/Bag.png` in a pixel editor and paint a different clasp. Keep the dimensions and use fully opaque or transparent pixels. The same drawing appears under the arm in both directions.
2. Save the PNG, leave the rest of the `cels/` folder in place and run the command below. The `--cels` flag reads every drawing from that folder beside the input recipe. New RGB colors use free palette keys.
3. Open `revised/preview.html`. The new `revised/motion.json` embeds your updated art. Keep it for subsequent edits or give it to an agent.

```sh
node cli.js compose-sprites pip/motion.json revised --cels
```

Without `--cels`, the command reads only the recipe. Use this mode after editing drawings or palette colors in JSON. Always write to a new output folder.

For a game, load `atlas.png` with [the playback manifest](portable.md) or `atlas.json`. The export also includes individual frames and strips for multi-frame clips. Open a file from `editable/` in Sprite Foundry for final per-frame retouching. These clips are flattened. Retouching one won't update the layered recipe.

### Author a motion recipe

Give Codex, Claude Code or Antigravity the example JSON, a character reference and the intended actions. Ask the agent to preserve the pivot, draw the contact and passing poses, alternate near and far legs and reuse the same head, gear and hands. Review the silhouette at 1× and confirm the planted foot lands on the same ground line. A left-facing mirror reverses lettering, lighting and accessories. Draw a separate direction when those details matter.

| Field | Convention |
|---|---|
| `name`, `size`, `fps`, `pivot` | One character per recipe, 32 or 64 pixels square, 1–24 fps. The pivot is an [x, y] anchor measured from the top left. All clips share it. |
| `palette` | Map single letters or digits to six-digit RGB hex strings such as `"#efba00"`. Up to 62 keys, case-sensitive. |
| `cels` | Map each drawing name to rows of palette keys. A dot is transparent. For example, `"Glint": [".A.", "AAA", ".A."]`. Each drawing can be up to 64×64. Use up to 256 names that remain distinct on case-insensitive filesystems. |
| `clips` | Each clip has `action`, optional compass `dir`, `frames` (1–32) and `layers` in back-to-front order. Use `mirror: true` with E, W or a diagonal and a horizontally centered pivot to add the opposite horizontal facing. |
| `layers` | Give each layer a `name` and `poses`. A pose such as `["Glint", 9, 13]` puts its upper left at x=9 and y=13. A `null` pose hides the layer. The list repeats from frame one and must divide the clip length evenly. Use one pose for a fixed drawing. |

Start action and cel names with a letter and use only ASCII letters, digits, underscores and hyphens, up to 32 characters. Use up to 32 layers per clip and 32 source clips. The atlas budget is 128 cells including mirrors and empty cells at the ends of shorter rows. Recipes are limited to 2 MiB. The exporter rejects missing drawings, clipped opaque pixels, empty frames and duplicate clip names.

## Headless workflows

Use the CLI for [building layered motion](#compose-layered-animations) and [converting PNG sheets](#prepare-external-sprite-sheets). These file commands write directly to a new folder. The 14 shared CLI and MCP tools below work with the library.

The CLI and MCP server work without the editor running. Use `node cli.js` from the checkout, `.\sprite-foundry.cmd` from the Windows ZIP or `./sprite-foundry` from the Mac ZIP. Run `tools` for descriptions and `tools NAME` for an input schema. Pass a single JSON argument, `--file request.json` or `-` to read JSON from stdin. Successful CLI calls write JSON on stdout. On failure, check the exit code and read stderr. MCP also returns image previews for visual tools.

| Tool | Use |
| --- | --- |
| `draw_sprite` | Paint square grids with named swatches. Use a dot for transparency. [Coin example](../examples/coin.json) |
| `make_item_set` | Save [eight inventory icons](#inventory-kit) and export an atlas, PNGs and editable sources. |
| `make_sprite` | Create an Actor, Tiles or an Icon. Only prompt generation requires model weights. |
| `list_sprites` | Find local versions, newest first. |
| `view_sprite` | Inspect tracks, palette and clips. Set `pixels` to true to read a frame as rows of hex values and nulls. |
| `edit_sprite` | Replace colors in every frame with `swaps` or edit individual `pixels` on one track and frame. |
| `sprite_history` | Read parent IDs and handoff notes, newest first. |
| `compare_sprites` | Pass `before` and `after` IDs to find changed frames and pixel counts. |
| `list_motions` | Read animation presets and allowed keyframe controls. |
| `create_animation` | Add or replace an action on an Actor across eight directions. |
| `validate_animation` | Check for empty frames, static poses and edge clipping. |
| `export_spritesheet` | Write a single character action in one or all directions with timing metadata. |
| `export_portable` | Export any asset as PNG plus named textures and clip data. Set `split` to true for extra frames and strips. |
| `export_godot` | Export a Godot scene and editable source to a fresh folder under the library. |

### A scriptable round trip

This Node.js example needs no weights. Run it as an ES module in the source checkout after installing dependencies. Choose a fresh output directory on each run.

```js
import { execFileSync } from 'node:child_process'
const cli = (args, input) => JSON.parse(execFileSync(process.execPath, ['cli.js', ...args], {
  input: JSON.stringify(input), encoding: 'utf8'
}))
const coin = cli(['draw_sprite', '--file', 'examples/coin.json'])
const silver = cli(['edit_sprite', '-'], {
  id: coin.id,
  swaps: { '#ffca46': '#bfd9ea', '#e27f28': '#809ac4', '#9c4234': '#435784', '#fff8c4': '#ffffff' },
  note: 'Silver pickup for the ice level'
})
console.log(cli(['compare_sprites', '-'], { before: coin.id, after: silver.id }))
console.log(cli(['export', silver.id, './silver-coin', '--portable']))
```

Every edit returns a new ID. Reuse that ID for the next step or branch from an earlier one. `note` accepts up to 240 characters. The editor's **Library → Changes** shows the difference from the parent. Sprite edits and animations preserve the earlier version. Imported files start a fresh history. The editor holds unsaved changes in memory.

Use `node cli.js import path/to/source.json` or `node cli.js import path/to/sprite.png` to bring in an asset. `node cli.js export ID ./output` writes the standard PNG, JSON and editable source. Add `--portable` for an engine-independent atlas, `--frames` to include separate PNGs, or `--godot` for an AnimatedSprite2D scene. `node cli.js demo ./hero` includes the portable atlas and the Godot scene by default. The same flags select one demo format. Export commands expect unused filenames and avoid overwriting existing files.

## Connect an AI assistant

[Claude Code](#claude-code) · [Antigravity](#antigravity) · [Codex](#codex) · [Headless setup](#connect-without-the-editor) · [Check the connection](#check-the-connection)

Open **Setup** in the installation that holds your art. You only need one setup method per assistant. The desktop builds include the runtime. **Copy command** uses absolute paths and passes the editor's library and model folders to the assistant. Run commands in PowerShell on Windows or Terminal on macOS, outside the assistant. Both CLI commands register the server for your user across projects.

### Claude Code

1. Choose **Setup → Claude Code → Copy command**. Paste the command into your terminal and run it once.
2. Run `claude mcp get sprite_foundry` to check for a connected server. Start a new Claude Code session from your game folder and open `/mcp`.
3. For a registration private to one game, run the copied command from that game's root with `--scope local` in place of `--scope user`. Alternatively, **MCP JSON** works in the project's `.mcp.json` after you review and approve the server. Keep machine-specific paths out of shared commits.

If you move the installation, check the old entry's scope with `claude mcp get sprite_foundry`. For a user entry, use `claude mcp remove --scope user sprite_foundry` before registering the new path. [Claude Code MCP reference](https://code.claude.com/docs/en/mcp)

### Antigravity

- **CLI** — Choose **Setup → Antigravity → Copy command**. Run the command, then `agy mcp list`. Start a fresh `agy` session and open `/mcp` to check the connection. Running the command again updates the entry.
- **IDE** — Choose **Setup → MCP JSON → Copy MCP JSON**. In the agent panel open **… → MCP Servers → Manage MCP Servers → View raw config**. Add the server as described below, save, then refresh or restart the server.
- **App** — Go to **Customizations → Installed → MCP Servers** and use **Copy Config File Path** to locate the active file. Merge the same JSON entry and restart the server from its menu.

For CLI and IDE, the user file is `~/.gemini/config/mcp_config.json`. To limit it to a single project, use `.agents/mcp_config.json` in the game folder instead. If the file already contains servers, merge just `sprite_foundry` inside the existing `mcpServers` object. Use the entire copied JSON for a new file. Avoid duplicating the entry when the CLI and IDE share a config. [Antigravity MCP reference](https://antigravity.google/docs/mcp/)

### Codex

Choose **Setup → Codex → Copy Codex TOML**. Add the copied sections to `~/.codex/config.toml`, replacing the existing Sprite Foundry sections if present. Start a fresh Codex session and check `/mcp`.

### Connect without the editor

From a [source checkout](../README.md#run-from-source) with dependencies installed, run **one** of these commands in the Sprite Foundry directory. Each one registers the local MCP server, which starts on demand over stdio.

**Windows PowerShell**

```powershell
claude mcp add --scope user --transport stdio sprite_foundry -- node (Resolve-Path .\mcp.js).Path
agy mcp add --type stdio sprite_foundry node (Resolve-Path .\mcp.js).Path
codex mcp add sprite_foundry -- node (Resolve-Path .\mcp.js).Path
```

**macOS or Linux**

```sh
claude mcp add --scope user --transport stdio sprite_foundry -- node "$PWD/mcp.js"
agy mcp add --type stdio sprite_foundry node "$PWD/mcp.js"
codex mcp add sprite_foundry -- node "$PWD/mcp.js"
```

For a desktop ZIP, run `.\sprite-foundry.cmd doctor` on Windows or `./sprite-foundry doctor` on Mac. The `mcpServers` object in its output works in Claude Code's `.mcp.json` and Antigravity's `mcp_config.json`. Copy that object with its `mcpServers` key, including the executable, arguments and environment. Leave out the separate diagnostics. This also works with **Copy MCP JSON** in older desktop builds.

### Check the connection

Use **Setup → Copy test request** or paste this into any connected assistant. It requires no weights and leaves your library unchanged.

> Use the sprite_foundry MCP server to call list_motions. Name three available actions. Do not create or edit any assets.

Try a first handoff once you see available motions such as Run, Jump and Wave.

> Use sprite_foundry to make a Tidepool Ranger, add a Run animation, validate it, and give me the latest revision ID.

Search for that ID in **Library**. If it is missing, compare the library path shown by `doctor` with the assistant's `FOUNDRY_LIBRARY`. Copy setup from the same installation after moving folders or switching between the desktop app and a source checkout.

### Guide generation through MCP

Call `make_sprite` with `kind: "Icon"`, `size: 32`, a prompt and a seed. For fresh transparent 32×32 or 64×64 shaded icons, set `compareSeeds: true` to save four ranked results. Each returns a seed and a one-based variant number. Allow a longer timeout on slower devices. Use `mascot: false` to skip facial detailing. Reuse the returned ID as `referenceId` in a second call. Select a specific frame with zero-based `referenceTrack` and `referenceFrame` if needed.

```json
{
  "kind": "Icon",
  "size": 64,
  "prompt": "cute forest fox wearing a blue scarf",
  "seed": 77,
  "referenceId": "<saved-id>",
  "referenceMode": "remix",
  "strength": 0.45,
  "matchColors": false
}
```

Choose `scale`, `palette`, `remix` or `silhouette` for `referenceMode`. Use `scale` with a saved frame to resize it without inference. Remix and Silhouette accept `strength` from 0.10 to 0.95. Stay at or below 0.50 for shading changes. Set `polish: false` for direct sampling of new sprites. Set a longer tool timeout on slower CPUs.

### Animate through MCP

> Use sprite_foundry to make a Tidepool Ranger. Give them a tired walk, then a victory dance with both arms up. Check the poses and export the dance facing southeast.

Your assistant interprets the request and sends keyframes to the local renderer. The renderer works without model weights or a hosted API. Your assistant may have its own service costs.

| Tool | What it does |
| --- | --- |
| `list_motions` | Returns presets, pose controls and ranges. |
| `create_animation` | Adds a preset or custom clip to a saved Actor and returns a new ID. Use this ID for the next edit. |
| `validate_animation` | Shows a contact sheet and flags empty frames, static directions and possible edge clipping. |
| `export_spritesheet` | Writes a 32×40 strip and metadata under `library/exports/`. Pass `dir` for a single facing. |

Example arguments for `create_animation` follow. Substitute the ID returned by `make_sprite`. The editor numbers poses from 1, while MCP frame indices start at 0. Each key specifies a complete pose, with omitted controls set to neutral. Arms and feet refer to the sprite before horizontal mirroring.

```json
{
  "id": "<actor-id>",
  "action": "Cheer",
  "frames": 8,
  "fps": 12,
  "loop": false,
  "keyframes": [
    { "at": 0 },
    { "at": 1, "bend": 2 },
    { "at": 3, "armL": 1, "armR": 1, "lift": 5, "footL": 2, "footR": 2 },
    { "at": 5, "armL": 0.6, "armR": 0.6, "bend": 2 },
    { "at": 7 }
  ]
}
```

## Development

- Install Node.js 24+ and run `npm ci --ignore-scripts`. Use `npm run dev` for a local editor at http://127.0.0.1:4317/.
- On Windows x64 or an Apple Silicon Mac, run `npm run desktop:build` and `node scripts/smoke-desktop.js` to build and check the local app in `dist/`. The GitHub Actions workflow also produces both ZIP files.
- Run `node scripts/package-items.js` to build the inventory ZIP in `dist/release/` and its preview in `docs/items.png`.
- Run `node scripts/package-starter.js` to build the offline player and cross-engine examples in `dist/starter/` and `dist/release/`.
- Run `node scripts/package-example.js` to package the sample in `dist/release/`. [Run the Godot check](../examples/godot/README.md#check-from-a-terminal) to verify the controller.

- Run `npm test` after installing the models to check the generator, atlas, fill, terrain and MCP integration.
- Set `FOUNDRY_LARGE=1` before both test commands to exercise the optional model through MCP and the browser.
- Run `npm run test:browser` with Chrome installed. The suite uses a temporary library and port 4399.
- Set `FOUNDRY_LIBRARY` to the same absolute directory for both processes to relocate saved assets. Set `FOUNDRY_PORT` to change the editor port.
