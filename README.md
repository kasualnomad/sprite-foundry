# Sprite Foundry

Draw a character, animate it in eight directions and drop it into Godot. Artists can paint individual frames in the desktop editor. AI assistants and build scripts can work on the same sprites through MCP or the command line.

**[Windows x64](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-windows-x64.zip)** · **[Mac · Apple Silicon](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-macos-arm64.zip)** · **[Playable Godot project](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Godot.zip)** · [Headless quick start](#run-headless) · [User guide](docs/guide.md)

[![The Courtyard, a playable Godot scene using the exported ranger](docs/courtyard.gif)](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Godot.zip)

**Try the game first.** Unzip [The Courtyard](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Godot.zip), import `project.godot` in Godot 4 and press **F5**. Move with WASD or arrows, hold Shift to run and tap Space to jump. The demo includes all 32 animation clips and the editable [hero](examples/godot/hero). It works without Sprite Foundry installed.

## Make your first sprite

Extract the desktop ZIP and keep the folder together. Open **Sprite Foundry.exe** on Windows or **Sprite Foundry.app** on Mac. The Windows build is unsigned and the Mac build is ad hoc signed and unnotarized. Your OS may block launch. You can also [run from source](#run-from-source).

1. Start with **Character** or import `hero/source.json` from the demo. Pick the scarf color, choose a new shade and press **Replace** to update every frame.
2. Choose **Motion** to add an action, or paint one frame using pencil, fill and eraser. Check the other directions and **Save** a version.
3. **Export** a Godot 4 scene or a PNG sheet with JSON frame rectangles, timing and pivot data. Keep `source.json` for the next edit.

![Sprite Foundry editor with an eight-direction character, palette and animation timeline](docs/studio.png)

| What you need | Where to start |
| --- | --- |
| A playable character | [Rig and keyframes](docs/guide.md#animate-a-character) for a hooded traveler, including walk, idle, run and jump |
| Props and inventory icons | [Generate and compare](docs/guide.md#compare-sprite-drafts) 16, 32 or 64 px stills or [reuse a reference](docs/guide.md#use-a-reference-image) |
| Connected terrain | [16 corner transitions](docs/tiles.png) for two materials |
| Your own design | Import a square PNG, horizontal animation strip or exported source. [Check formats](docs/guide.md#make-an-asset) |

Everything runs locally. Drawing, the character rig, terrain, scaling and exports work offline with no model downloads. For text-to-image icons, **Setup** installs optional weights once (246 MB for 16 px or 1.08 GB for 32/64 px). Sprite Foundry requires no account, hosted backend or API key. External AI assistants may have their own costs and data policies.

## Work with an AI assistant

In **Setup**, choose your assistant. Commands use the editor's library and enable the server across your projects.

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

The desktop ZIP includes a standalone command. From the extracted folder, run one of the following to create a Godot-ready character in a new folder, without opening a window.

```powershell
# Windows PowerShell
.\sprite-foundry.cmd demo ./hero
```

```sh
# macOS Apple Silicon
./sprite-foundry demo ./hero
```

For a model-free animation from scratch, [set up the source checkout](#run-from-source) and run the example below. It draws this six-frame pickup using a five-color [text palette and frame grids](examples/coin.json).

![Six frames of a rotating gold coin](docs/coin.png)

```sh
node cli.js draw_sprite --file examples/coin.json
node cli.js tools
node cli.js tools edit_sprite
```

Use the returned `id` in place of `ID` in `node cli.js export ID ./coin --godot`. Omit `--godot` for the PNG and JSON package. Tools accept JSON by file or stdin and return JSON on stdout. [See all 12 tools](docs/guide.md#headless-workflows)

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
