# Sprite Foundry

Create animated characters, inventory icons and connected terrain tiles in a local pixel art editor. Draw directly on frames, adjust a shared palette, then export a PNG sprite sheet with JSON metadata. The browser editor and optional MCP server share a local asset library.

![Sprite Foundry editor showing a walking character and eight facing directions](docs/studio.png)

## Quick start

Tested on Windows with Node.js 26, npm and Chrome. Run these commands in a terminal.

```sh
git clone https://github.com/kasualnomad/sprite-foundry.git
cd sprite-foundry
npm ci
node models/restore.js
npm run dev
```

Open [the editor](http://127.0.0.1:4317/). On Windows, you can also double-click **Start Sprite Foundry.cmd** after setup.

The model installer downloads about 246 MB of weights and verifies their SHA-256 checksums. Skip that step if you only need characters, tiles and manual editing. Once installed, the tools run offline without an API key.

For native 32×32 and 64×64 generation, run `npm run models:large` once in the project folder (about 1.08 GB, Node.js 24+). The optional installer verifies each file against a pinned SHA-256 manifest. Both installers download directly from the model publisher's or converter's Hugging Face repository. The large generator tries DirectML on Windows and otherwise uses the CPU. Set `FOUNDRY_DEVICE=cpu` before launching to force CPU inference.

## Make an asset

* **Character** makes a hooded traveler with three headwear shapes and five color styles. Choose a preset, then Generate. Try the direction buttons, Walk or Idle, and the speed slider. The seed changes small details. The actor uses a hand-built pixel rig. Each 32×32 pose has a fixed ground anchor. Edit a frame to change that pose only.
* **AI icon** runs a local model. Try a short English prompt like “brass lantern with cyan glass”. Choose 16×16 for four quick variations, or 32×32 or 64×64 for a single sprite or a ranked set. Use the dice to try another seed. [Icon preview](docs/icons.png)
* **Tiles** generates one procedural 16×16 two-material transition set. Check the composed map on the right. Manual edits to an edge can break a seam. [Tile preview](docs/tiles.png)
* **Import** opens an exported source.json, a square PNG up to 128×128, or a single horizontal strip of up to 32 square frames. Alpha becomes transparent below 128 and opaque otherwise. The swatch list shows the first 256 colors. Use Reduce colors to share one palette across a whole clip.

Use B for pencil, E for eraser, F for connected fill, I or right-click for sampling, G for grid and Space for playback. Ctrl+Z and Ctrl+Y undo and redo pixel changes. Select a swatch, change its color using the picker or hex field, then press Replace to change every matching pixel in every frame.

## Compare sprite drafts

![Twelve automatically selected sprites, including a fox, a dragon, a kitten, a knight, a potion, a lantern, a mushroom and a chest](docs/gallery.png)

Each sprite is the first result from **Compare 4 seeds** at 32×32, enlarged 5×. Each prompt used seeds 317 through 320. [Inspect all 48 drafts](docs/candidates.png) in ranked order or run `node tests/gallery.js` to rebuild both sheets with the optional model installed.

1. In **AI icon**, choose 32×32 or 64×64. Leave **Pixel shading** and **Remove background** on and clear any reference.
2. Turn on **Compare 4 seeds**. Generate runs four consecutive seeds locally and takes about four times as long. The star marks the first choice. Pick any thumbnail under the canvas to load that sprite and its seed.
3. To reproduce a single result, leave comparison off and use the selected seed with the same prompt and settings. To repeat a comparison, enter the original starting seed. Both sizes rank the same 32×32 drafts before the larger model adds shading.

The ranking favors intact silhouettes, clear contrast, connected shapes and fewer isolated colors. For common animal prompts it also checks paired features. It cannot tell whether a sprite follows every word in the prompt. Check anatomy, accessories and colors before shipping.

**Refine animal faces** looks for a pair of eyes on a front-facing animal. It can add catchlights and center the nose on a light muzzle. It skips uncertain pairs and leaves expression or color requests such as “sleeping kitten” and “green eyes” alone. Turn it off for the original face. The pass only runs on fresh cutouts or palette-guided drafts.

## Use a reference image

To enlarge an existing sprite, select **AI icon → 64 × 64 → PNG** and open the [32×32 fox starter](docs/fox.png). Choose **Scale**, then **Generate**. This works offline with no model installed. You can also use **Use frame** to pin the current canvas. The reference stays pinned until cleared.

![Two foxes in blue scarves. The top row starts from a generated sprite and the bottom row from a hand-drawn sprite. Both keep their faces at twice the resolution.](docs/reference.png)

* **Top row** shows a generated 32×32 fox, a 64×64 Remix and a 64×64 Silhouette with reference colors locked. To reproduce it, use “cute forest fox wearing a blue scarf” with seed 318 and Pixel shading enabled. Pin that frame for both runs. Use seed 77 at 45% for Remix and seed 99 at 50% for Silhouette.
* **Bottom row** starts with the hand-drawn 32×32 starter. The middle shows Scale at 64×64. The right shows Remix at 64×64 with “orange fox, blue scarf, gold pin, bushy tail”, seed 77 and 45% variation. All six sprites are enlarged for inspection.

| Mode | Effect |
| --- | --- |
| Scale | Keep the source colors. Smooth corners with existing pixels at 2× or 4×. Other ratios use nearest-neighbor sampling. |
| Palette | Generate a different subject with colors sampled from the reference. Available at every size. |
| Remix | Guide a 32×32 or 64×64 sprite with an existing frame. |
| Silhouette | Keep the original outline and gaps using a nearest-neighbor transparency mask. Use a transparent PNG. |

**Variation** defaults to 30%. Through 50%, Remix and Silhouette transfer color and shading to the reference while protecting small details. Above 50%, the model can redraw the interior and change facial features. **Keep reference colors** limits the result to the sampled palette (up to 256 colors). This can make subtle changes hard to see. Use Replace for an exact color change.

**Pixel shading** groups similar colors, cools dark tones and adds stepped lighting to new 32×32 and 64×64 sprites. For transparent 64×64 generation without a shape reference, it starts with a 32×32 pose and uses the 64×64 model for shading. Turn it off for a direct sample at the selected resolution.

The 32×32 model predicts transparency. Direct 64×64 samples use a white backdrop when **Remove background** is on. Check pale subjects against a contrasting background. At 16×16 the editor removes the dominant border color. Icons are still images. Motion studio uses the separate Character rig.

## Animate a character

![Four procedural actions showing a run, jump, dance and wave](docs/motions.gif)

1. Open a Character and select **Motion** beside the action menu. Try Run, Jump, Wave, Dance, Trudge, Climb or Bow. Select Custom to start from a neutral pose.
2. Pick a frame, then adjust the sliders. A diamond marks each keyframe. The editor fills in the poses between them. Test different directions and turn Loop off for a one-shot.
3. Name the motion and choose **Add animation**. Use the action menu to switch between clips. Save a version or export the result.

A character can hold up to eight extra actions of 2–16 frames each. Each new action has its own speed and loop setting. Walk and Idle share the original speed. Motion uses the original rig and infers palette changes from Walk and Idle. Hand-painted details stay on the frames you edited. Replacing an action redraws that action in all directions. Use a fresh name to keep both versions. Imported PNGs have no rig.

## Save and export

Save or Ctrl+S writes a new version in `library/<id>/`. Unsaved edits are held in the tab. Save before closing it. The Library button reopens versions from both the browser and Codex.

Export downloads either the current PNG at native or 8× scale, or a ZIP. Copy `sheet.png` and `sheet.json` into a game. Keep `source.json` for edits. Read the frame rectangles in top-left pixel coordinates. Group by action and dir, then play in index order at the recorded fps. Idle rows use four cells. The unused cells are transparent. The actor pivot is (16, 30). Terrain uses masks 0–15 with corner weights NW=1, NE=2, SE=4, SW=8.

For characters with extra motions, `sheet.json` version 2 includes `animations` with per-action fps and loop settings. Apply the frame's signed `offsetY` to its draw position in pixels, with positive Y pointing down. For example, -8 places the character eight pixels higher.

For simpler playback, choose a **32×40 strip** from Export. This ZIP contains `strip.png` and `strip.json` for the selected action, either in one direction or all eight. The pixels already include jump height. Draw every cell at pivot (16, 38) without another vertical offset.

## Optional Codex integration

From the project directory in PowerShell, register the local MCP server.

```powershell
codex mcp add sprite_foundry -- node (Resolve-Path .\mcp.js).Path
```

Open a new Codex session and try this request.

> Use sprite_foundry to generate four turquoise potion icons with seed 317 and show me the options.

`make_sprite` returns previews and local folders. Use `list_sprites`, `view_sprite` and `edit_sprite` to work with saved versions. Only the Icon generator uses prompt text. Update the MCP path if you move the checkout.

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

- Run `npm test` after installing the models to check the generator, atlas, fill, terrain and MCP integration.
- Set `FOUNDRY_LARGE=1` before both test commands to exercise the optional model through MCP and the browser.
- Run `npm run test:browser` with Chrome installed. The suite uses a temporary library and port 4399.
- Set `FOUNDRY_LIBRARY` to the same absolute directory for both processes to relocate saved assets. Set `FOUNDRY_PORT` to change the editor port.

## License

Sprite Foundry is licensed under the [MIT License](LICENSE). Third-party components retain their own licenses, including the [model license](models/LICENSE).

## Credits

The 16×16 generator uses [Pixel Sprite Diffusion](https://huggingface.co/Hypersniper/pixel-sprite-diffusion/tree/3a672780f7ff85204e6c402c3ac6ae4e35c39136) by Erik (hypersniper05), including its JavaScript sampler, tokenizer data, configuration and separately downloaded weights. See the [upstream project](https://github.com/hypersniper05/pixel-sprite-diffusion) and [MIT notice for these components](models/LICENSE). The [model card](https://huggingface.co/Hypersniper/pixel-sprite-diffusion) credits [Pixel Art Atlas](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) and [OpenAI CLIP](https://github.com/openai/CLIP).

The optional 32×32 and 64×64 generator uses [LiliPixel V1](https://huggingface.co/Pinkstack/LiliPixel-V1-190M) by Pinkstack ([OpenMDW 1.1](https://github.com/OpenMDW/OpenMDW/tree/main/1.1)) and [Voyage 4 Nano](https://huggingface.co/MongoDB/voyage-4-nano) by MongoDB / Voyage AI (Apache 2.0), via [CharlZKP's ONNX conversion](https://huggingface.co/CharlZKP/LiliPixel-V1-190M-ONNX/tree/e3c59e863716baba809d75e1a949a4269162e38e). The repository includes a downloader and local inference code. The weights and tokenizer files stay outside Git.

The editor uses Manrope and Lucide. Local inference uses ONNX Runtime.
