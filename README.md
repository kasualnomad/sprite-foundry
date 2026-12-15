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

## Make an asset

* **Character** makes a hooded traveler with three headwear shapes and five color styles. Choose a preset, then Generate. Try the direction buttons, Walk or Idle, and the speed slider. The seed changes small details. The actor uses a hand-built pixel rig. Each 32×32 pose has a fixed ground anchor. Edit a frame to change that pose only.
* **AI icon** runs a local diffusion model on the CPU. Try a short English prompt like “brass lantern with cyan glass”. Pick one of four 16×16 options. Long prompts are truncated to 18 CLIP tokens. Remove background flood-fills the dominant border color. Check the edges on a light backdrop, especially if the subject touches the border. Uncheck it for opaque backgrounds. Match style palette applies the selected colors on generation. [Icon preview](docs/icons.png)
* **Tiles** generates one procedural 16×16 two-material transition set. Check the composed map on the right. Manual edits to an edge can break a seam. [Tile preview](docs/tiles.png)
* **Import** opens an exported source.json, a square PNG up to 128×128, or a single horizontal strip of up to 32 square frames. Alpha becomes transparent below 128 and opaque otherwise. The swatch list shows the first 256 colors. Use Reduce colors to share one palette across a whole clip.

Use B for pencil, E for eraser, F for connected fill, I or right-click for sampling, G for grid and Space for playback. Ctrl+Z and Ctrl+Y undo and redo pixel changes. Select a swatch, change its color using the picker or hex field, then press Replace to change every matching pixel in every frame.

## Save and export

Save or Ctrl+S writes a new version in `library/<id>/`. Unsaved edits are held in the tab. Save before closing it. The Library button reopens versions from both the browser and Codex.

Export downloads either the current PNG at native or 8× scale, or a ZIP. Copy `sheet.png` and `sheet.json` into a game. Keep `source.json` for edits. Read the frame rectangles in top-left pixel coordinates. Group by action and dir, then play in index order at the recorded fps. Idle rows use four of six cells. The unused cells are transparent. The actor pivot is (16, 30). Terrain uses masks 0–15 with corner weights NW=1, NE=2, SE=4, SW=8.

## Optional Codex integration

From the project directory in PowerShell, register the local MCP server.

```powershell
codex mcp add sprite_foundry -- node (Resolve-Path .\mcp.js).Path
```

Open a new Codex session and try this request.

> Use sprite_foundry to generate four turquoise potion icons with seed 317 and show me the options.

`make_sprite` returns previews and local folders. Use `list_sprites`, `view_sprite` and `edit_sprite` to work with saved versions. Only the Icon generator uses prompt text. Update the MCP path if you move the checkout.

## Development

- Run `npm test` after installing the models to check the generator, atlas, fill, terrain and MCP integration.
- Run `npm run test:browser` with Chrome installed. The suite uses a temporary library and port 4399.
- Set `FOUNDRY_LIBRARY` to the same absolute directory for both processes to relocate saved assets. Set `FOUNDRY_PORT` to change the editor port.

## License

Sprite Foundry is licensed under the [MIT License](LICENSE). Third-party components retain their own licenses, including the [model license](models/LICENSE).

## Credits

The icon generator uses [Pixel Sprite Diffusion](https://huggingface.co/Hypersniper/pixel-sprite-diffusion/tree/3a672780f7ff85204e6c402c3ac6ae4e35c39136) by Erik (hypersniper05), including its JavaScript sampler, tokenizer data, configuration and separately downloaded weights. See the [upstream project](https://github.com/hypersniper05/pixel-sprite-diffusion) and [MIT notice for these components](models/LICENSE). The [model card](https://huggingface.co/Hypersniper/pixel-sprite-diffusion) credits [Pixel Art Atlas](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) and [OpenAI CLIP](https://github.com/openai/CLIP).

The editor uses Manrope and Lucide. Local inference runs on the CPU with ONNX Runtime.
