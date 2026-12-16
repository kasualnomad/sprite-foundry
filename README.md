# Sprite Foundry

Make pixel art and animation for 2D games. Paint a sprite in the desktop editor, build a walk cycle from reusable drawings, or turn a transparent PNG sheet into an atlas. Artists and AI assistants can work on the same local files. Your game only needs the exported images and timing data.

**[Download the motion kit](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Motion.zip)** · [Windows x64](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-windows-x64.zip) · [Mac · Apple Silicon](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-macos-arm64.zip) · [Run from source](#run-from-source) · [User guide](docs/guide.md)

[![Briar walking at 64 and 32 pixels, with a yellow scarf and leather satchel](docs/briar.gif)](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Motion.zip)

**Try the new layered animations in 1.6.** Unzip the motion kit and open **index.html** in a browser. Pick Briar, slow the walk down and hide the near arm to see the bag behind it. The kit works offline without installing the app or downloading any models.

| Character | What you can try | Editable recipes |
| --- | --- | --- |
| Briar | Two separately drawn sizes, a 12-frame walk, a breathing idle with a blink, and front and back stills | [64×64](examples/briar-64.json) · [32×32](examples/briar-32.json) |
| Pip | A frog courier with a shared satchel drawing. Repaint it once to change the whole walk. | [32×32](examples/pip.json) |

Both characters walk horizontally at 15 fps. Left-facing clips mirror the right-facing artwork. Briar started as an AI-assisted character design. The movement and individual parts were authored for the pixel grid. The [eight-direction ranger](#how-animation-works) uses a separate built-in rig.

[Layered animation](#animate-a-character-in-layers) · [PNG sheet conversion](#prepare-artwork-from-an-image-model-or-artist) · [Engine examples](#bring-sprites-into-your-engine) · [AI assistants](#work-with-an-ai-assistant) · [Headless CLI](#run-headless)

## Animate a character in layers

![Pip, a frog courier with a red scarf, walking to the right](docs/pip.gif)

Both desktop downloads include a command-line launcher and an `examples` folder. Run the command for your platform from the extracted folder. For a source checkout, [install the dependencies first](#run-from-source).

| Platform | Build Pip in a new folder |
| --- | --- |
| Windows PowerShell | `.\sprite-foundry.cmd compose-sprites examples/pip.json pip` |
| macOS Terminal | `./sprite-foundry compose-sprites examples/pip.json pip` |
| Source checkout | `node cli.js compose-sprites examples/pip.json pip` |

1. Open `pip/preview.html`. Step through the poses or switch directions. The layer switches only affect the preview.
2. Paint a new clasp on `pip/cels/Bag.png`. Keep the canvas size and use opaque or transparent pixels.
3. Use the same launcher with `compose-sprites pip/motion.json revised --cels`. Open `revised/preview.html` to inspect the change in both directions.

The updated `motion.json` embeds all the drawings, their positions and timing. An agent can edit that file and rebuild without `--cels`. To retouch one frame in the desktop editor, import `editable/Walk_E.json`. That clip is flattened and independent of the layered source.

[Recipe format and artist workflow](docs/guide.md#compose-layered-animations) · [Rebuild the motion kit](scripts/package-motion.js)

## Prepare artwork from an image model or artist

Start with a transparent PNG grid and a [sheet plan](docs/guide.md#prepare-external-sprite-sheets). Run `node cli.js prepare-sprites plan.json built` from source, or use the desktop launcher above. The converter aligns poses, shares a palette across frames and writes 32×32 and 64×64 atlases, strips and editable clips. It uses the poses you supply. Draw any missing directions or ask an image model to create them first.

## Bring sprites into your engine

[![Sprite Foundry atlas player showing the Tidepool Ranger running southeast above an eight-frame timeline](docs/atlas-player.png)](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Starter.zip)

The [engine starter kit](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Starter.zip) includes a second offline player and sample importers. Open **index.html** and choose **Open atlas** to try your own `atlas.png` and `clips.json` together. You can also load any character from the motion kit.

Choose **Export → Any engine · PNG atlas**. For visual importers, choose **PNG frames and strips** to include separate, numbered images. The portable files have no runtime dependency on Sprite Foundry. Engines with a custom asset pipeline can use the [format specification](docs/portable.md).

| Runtime | Import path | Example and verification |
| --- | --- | --- |
| Canvas 2D or custom renderer | Read `clips.json` and draw rectangles from `atlas.png` | [Offline player](examples/engines/player.js) tested in Chrome |
| Phaser 3 | Load the JSON hash atlas and register one animation per clip | [Phaser 3.90](examples/engines/phaser.html) tested in Chrome |
| PixiJS 8 | Load `atlas.json` and use its named animation groups | [PixiJS 8.14](examples/engines/pixi.html) tested in Chrome |
| Pygame | Blit the current frame with its pivot subtracted | [Python player](examples/engines/pygame_player.py) tested with pygame-ce |
| Unity 2D | Assign the texture and manifest to a SpriteRenderer component | [C# example](examples/engines/FoundryPlayer.cs) awaiting Unity Editor testing |
| Unreal Paper 2D or GameMaker | Import numbered PNGs or a horizontal strip | [Manual recipes](examples/engines/README.md#unreal-paper-2d-gamemaker-and-other-visual-importers) |
| Godot 4 | Optional scene export with AnimatedSprite2D and SpriteFrames | [Playable project](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Godot.zip) tested with Godot 4.5.1 |

[Run the examples](examples/engines/README.md) · [Build the ranger from source](examples/build-ranger.mjs) · [Connect an AI assistant](#work-with-an-ai-assistant)

## How animation works

The starter ranger has **240 poses in 32 clips**. Each facing gets six Walk frames, four Idle frames, eight Run frames and twelve Jump frames. All character cells share a 32×40 rectangle and a pivot 16 pixels from the left and 38 from the top. Vertical movement is already in the texture. Your game moves a single foot position.

```text
hero/
  atlas.png    384 × 1280 RGBA texture
  clips.json   Frame rectangles, timing, loops, pivots and directions
  atlas.json   Named textures and animation groups for atlas loaders
  source.json  Editable pixels, palette and motion data
  frames/      Optional individual PNGs
  strips/      Optional horizontal PNGs, one per animation and direction
```

Here's a minimal Canvas renderer. Pass it a loaded PNG, the parsed `clips.json` and a clip such as `sheet.clips.find(c => c.name === "Run_SE")`. Reset the timer when the action changes.

```js
function drawSprite(ctx, image, sheet, clip, seconds, x, y) {
  const n = clip.frames.length
  const tick = Math.floor(seconds * clip.fps)
  const f = clip.frames[clip.loop ? tick % n : Math.min(tick, n - 1)]
  const [px, py] = sheet.pivot
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(image, f.x, f.y, f.w, f.h, x - px, y - py, f.w, f.h)
}
```

For physics-driven jumps, **Raw sprite sheet** keeps the original 32×32 actor cells and exposes the vertical offset separately. Other assets keep their native square dimensions. [See timing, bottom-left coordinates, sample frame keys and tile masks](docs/portable.md).

## Make your first sprite

Extract the desktop ZIP and keep the folder together. Open **Sprite Foundry.exe** on Windows or **Sprite Foundry.app** on Mac. The Windows build is unsigned and the Mac build is ad hoc signed and unnotarized. Your OS may block launch. You can also [run from source](#run-from-source).

1. Start with **Character** or import `hero/source.json` from the starter kit. Pick the scarf color, choose a new shade and press **Replace** to update every frame.
2. Choose **Motion** to add an action, or paint one frame using pencil, fill and eraser. Check the other directions and **Save** a version.
3. **Export** an atlas, separate PNG frames or an engine-specific scene. Keep `source.json` for the next edit.

![Sprite Foundry editor with an eight-direction character, palette and animation timeline](docs/studio.png)

| What you need | Where to start |
| --- | --- |
| A playable character | [Rig and keyframes](docs/guide.md#animate-a-character) for a hooded traveler, including walk, idle, run and jump |
| Props and inventory icons | [Start from the item kit](#inventory-kit) or [generate and compare](docs/guide.md#compare-sprite-drafts) 16, 32 or 64 px stills or [reuse a reference](docs/guide.md#use-a-reference-image) |
| Connected terrain | [16 corner transitions](docs/tiles.png) for two materials |
| Your own design | Import a square PNG, horizontal animation strip or exported source. [Check formats](docs/guide.md#make-an-asset) |

Everything runs locally. Drawing, the character rig, terrain, scaling and exports work offline with no model downloads. For text-to-image icons, **Setup** installs optional weights once (246 MB for 16 px or 1.08 GB for 32/64 px). Sprite Foundry requires no account, hosted backend or API key. External AI assistants may have their own costs and data policies.

## Inventory kit

[Download the inventory kit](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Items.zip) or choose **Item kit** in the editor. The kit includes eight [32×32 icons drawn in code](web/items.js), each available in five color themes. The preview mixes themes and shows each design at 5×. The kit works offline without a model.

![Elixir, crystal, tome, key, lantern, chest, scroll and ring in Tidepool, Ember, Thistle, Fern and Glacier](docs/items.png)

Each theme includes eight transparent PNGs, a 128×64 atlas, frame coordinates and editable JSON. Use a single PNG in a game UI or [load a set from the CLI or MCP](docs/guide.md#inventory-kit).

## Inside the editor

- **Animation.** The character rig samples keyframes for arms, stride, lift and other pose controls, then draws each facing to a pixel grid. Artists can edit individual frames or replace a palette color across every clip. The rig is designed for the included traveler. Imported strips and prompt-generated icons have no automatic skeleton. [Motion controls](docs/guide.md#animate-a-character)
- **Local generation.** Optional ONNX models generate 16×16, 32×32 and 64×64 stills. The comparison mode scores four consecutive seeds for silhouette, contrast and stray colors. Shaded 64 px transparent cutouts start from the 32 px design. Reference modes preserve colors or constrain the outline. [Compare 96 generated drafts across 24 prompts](docs/guide.md#compare-sprite-drafts) or [try reference modes](docs/guide.md#use-a-reference-image).
- **Terrain.** A four-bit corner mask chooses one of sixteen 16×16 tiles. Adjacent cells sharing corner values share boundary pixels. [Tile example](docs/tiles.png)
- **Storage.** Saved versions contain the sheet, metadata and editable source. Each handoff records a parent ID and note. Library tools share [one CLI and MCP implementation](commands.js). The atlas writer is [plain JavaScript](portable.js).

## Work with an AI assistant

For file-based animation, give your assistant a recipe and access to the [local CLI](#animate-a-character-in-layers). The two file commands run directly in a terminal. Try this request with Codex, Claude Code or Antigravity.

> Use compose-sprites with examples/briar-64.json. Change the scarf to blue, keep the face, pivot and timing unchanged, and build a new folder. Check the walk in both directions and give me the preview and atlas paths.

For library tools over MCP, open **Setup** and choose your assistant. Commands use the editor's library and enable the server across your projects.

| Assistant | Connect once |
| --- | --- |
| [Claude Code](docs/guide.md#claude-code) | **Claude Code → Copy command**. Run it in PowerShell or Terminal, then check `claude mcp get sprite_foundry`. |
| [Antigravity](docs/guide.md#antigravity) | **Antigravity → Copy command** for the CLI. Check `agy mcp list`. For the IDE or app, use **MCP JSON** and merge the entry into `mcp_config.json`. |
| [Codex](docs/guide.md#codex) | **Codex → Copy Codex TOML**. Add the entry to `~/.codex/config.toml` and start a new session. |

[Connect without the editor](docs/guide.md#connect-without-the-editor) · [Project settings and troubleshooting](docs/guide.md#connect-an-ai-assistant)

1. Start a new assistant session. Paste **Setup → Copy test request** to list the available motions. This works without model weights and leaves your library unchanged.
2. In the editor, choose **Handoff**, write a request, then **Save handoff → Copy request**. Paste it into your assistant. Try this note on the demo character.

   > Change the teal hood and tunic to purple across every direction. Keep the red scarf and the timing. Give me the new revision ID and tell me which frames changed.

3. Find the ID in **Library** and open **Changes**. Review the parent, revision and changed pixels side by side. Open either version to keep working.

![An actual review comparing the ranger's teal and purple clothing. Gold marks the changed pixels.](docs/review.png)

Handoffs are saved revisions on one machine. To work across machines, send the exported `source.json` and import it into the other library. [Agent tools and examples](docs/guide.md#headless-workflows)

## Run headless

The desktop ZIP includes a standalone command. From the extracted folder, run one of the following to create a portable character in a new folder, without opening a window.

```powershell
# Windows PowerShell
.\sprite-foundry.cmd demo ./hero --portable
```

```sh
# macOS Apple Silicon
./sprite-foundry demo ./hero --portable
```

From a source checkout, run `node examples/build-ranger.mjs ./ranger` to save a character, add Run and Jump, validate the jump, and export the latest revision. The [script](examples/build-ranger.mjs) passes JSON through stdin. Each editing command returns a new ID for the next step.

For a model-free animation from scratch, [set up the source checkout](#run-from-source) and run the example below. It draws this six-frame pickup using a five-color [text palette and frame grids](examples/coin.json).

![Six frames of a rotating gold coin](docs/coin.png)

```sh
node cli.js draw_sprite --file examples/coin.json
node cli.js tools
node cli.js tools edit_sprite
```

Use the returned `id` in place of `ID` in `node cli.js export ID ./coin --frames`. Use `--portable` for just the atlas package, `--godot` for a scene, or omit the flag for the raw sheet. Tools accept JSON by file or stdin and return JSON on stdout. [See all 14 tools](docs/guide.md#headless-workflows)

For an AI assistant, try this request.

> Use Sprite Foundry to draw a five-frame blue flame with draw_sprite. Make a green revision with edit_sprite, compare the changes and export both with export_portable and split enabled. Give me the two folders and revision IDs.

## Run from source

Use Node.js 24 or newer with npm.

```sh
git clone https://github.com/kasualnomad/sprite-foundry.git
cd sprite-foundry
npm ci --ignore-scripts
npm start
```

The browser opens at [127.0.0.1:4317](http://127.0.0.1:4317/). Skip `npm start` for headless use. Run `node cli.js doctor` to locate the library, inspect installed models and print the MCP connection.

[Building and testing](docs/guide.md#development) · [Game export formats](docs/guide.md#save-and-export) · [Release notes and checksums](https://github.com/kasualnomad/sprite-foundry/releases/latest)

## License

Sprite Foundry is licensed under the [MIT License](LICENSE). Third-party components retain their own licenses, including the [model license](models/LICENSE).

## Credits

The 16×16 generator uses [Pixel Sprite Diffusion](https://huggingface.co/Hypersniper/pixel-sprite-diffusion/tree/3a672780f7ff85204e6c402c3ac6ae4e35c39136) by Erik (hypersniper05), including its JavaScript sampler, tokenizer data, configuration and separately downloaded weights. See the [upstream project](https://github.com/hypersniper05/pixel-sprite-diffusion) and [MIT notice for these components](models/LICENSE). The [model card](https://huggingface.co/Hypersniper/pixel-sprite-diffusion) credits [Pixel Art Atlas](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) and [OpenAI CLIP](https://github.com/openai/CLIP).

The optional 32×32 and 64×64 generator uses [LiliPixel V1](https://huggingface.co/Pinkstack/LiliPixel-V1-190M) by Pinkstack ([OpenMDW 1.1](https://github.com/OpenMDW/OpenMDW/tree/main/1.1)) and [Voyage 4 Nano](https://huggingface.co/MongoDB/voyage-4-nano) by MongoDB / Voyage AI (Apache 2.0), via [CharlZKP's ONNX conversion](https://huggingface.co/CharlZKP/LiliPixel-V1-190M-ONNX/tree/e3c59e863716baba809d75e1a949a4269162e38e). The repository includes a downloader and local inference code. The weights and tokenizer files stay outside Git.

The editor uses Manrope and Lucide. Local inference uses ONNX Runtime.
