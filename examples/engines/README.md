# Sprite Foundry starter kit

[Download the kit](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Starter.zip) and extract it. Open **index.html** for an offline Canvas player, or copy one asset folder into your game. The art and example code are MIT licensed. Third-party engines keep their own licenses.

| Asset | What to try |
| --- | --- |
| `hero/` | Play `Run_SE` at 14 fps, then `Jump_SE` once. The same foot position works across 32 clips and 240 frames. |
| `coin/` | Play `Clip` at 10 fps. This 12×12 pickup has six frames and a center pivot. |
| `terrain/` | Select tiles by corner mask. Each of the 16 images is a static tile. |

For your own art use **Export → Any engine · PNG atlas**. Open the player and choose **Open atlas**, then select **atlas.png and clips.json together**. Select the two files from the same export. Assets are read in your browser. Choose **PNG frames and strips** in the editor if you also want image sequences.

## Pick a runtime

### Canvas 2D

Open `index.html` from the kit. Space pauses playback, the arrow keys step through frames and the compass switches directions. [player.js](player.js) shows how to select frames from elapsed time and draw around a pivot. The packaged player embeds its three example manifests so it works offline. Loading a different export uses the local file picker.

To rebuild from a source checkout, run `npm ci --ignore-scripts` and `node scripts/package-starter.js` from the repository root. Open `dist/starter/index.html`. Opening the source HTML directly starts with an empty viewer.

### Phaser 3 and PixiJS 8

Serve the extracted folder with your existing development server or run the following inside the folder with Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Visit [Phaser](http://127.0.0.1:8000/phaser.html) or [PixiJS](http://127.0.0.1:8000/pixi.html) and click the ranger. Both pages play Run, switch to Jump, then resume Run. These two examples load versioned engine scripts from jsDelivr. To use a local engine build, replace the script URL in the HTML. No hosted service is needed by the game assets.

- [phaser.html](phaser.html) loads the [JSON atlas](https://docs.phaser.io/phaser/concepts/textures) and builds animations from the ordered frame keys in `clips.json`. The animation manager controls FPS and repeat count.
- [pixi.html](pixi.html) reads the animation groups in `atlas.json`. The [AnimatedSprite](https://pixijs.download/release/docs/scene.AnimatedSprite.html) uses the clip rate and loop flag from `clips.json`.

### Python and Pygame

Use a virtual environment. From the extracted folder run the commands below. Arrows turn the ranger and Space jumps. Use `python pygame_player.py --check` to draw every pose with the dummy video driver.

```sh
python -m pip install pygame-ce
python pygame_player.py
```

[pygame_player.py](pygame_player.py) needs only the PNG and `clips.json`. It draws the selected rectangle from the atlas with [Surface.blit](https://www.pygame.org/docs/ref/surface.html#pygame.Surface.blit), then scales the scene by a whole number.

### Unity 2D

1. Copy [FoundryPlayer.cs](FoundryPlayer.cs), `hero/atlas.png` and `hero/clips.json` into Assets. Use a regular 2D texture, point filtering, no compression, no mipmaps and no non-power-of-two resizing. Set Max Size high enough for the image.
2. Add **FoundryPlayer** to a GameObject with a SpriteRenderer. Assign the texture to **Atlas** and the JSON TextAsset to **Manifest**. Position the object in front of your 2D camera. Press Play.
3. Use `GetComponent<FoundryPlayer>().Play("Jump_SE")` when triggering a jump. Call Play on a state change. Calling it every Update restarts the clip. One-shots hold their last pose until another call.

The component uses [JsonUtility.FromJson](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/JsonUtility.FromJson.html) and [Sprite.Create](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/Sprite.Create.html). It builds sprites once and converts top-left rectangles to bottom-left coordinates. This is a sample runtime component. It has not been tested in the Unity Editor.

### Unreal Paper 2D, GameMaker and other visual importers

For [Paper 2D](https://dev.epicgames.com/documentation/en-us/unreal-engine/paper-2d-flipbooks-in-unreal-engine), import the eight files `hero/frames/Run_SE_000.png` through `Run_SE_007.png` in order as sprites and create a 14 fps flipbook. Place the pivot 16 pixels from the left and 38 from the top. For a strip workflow such as GameMaker, split `hero/strips/Run_SE.png` into eight equal 32×40 cells with zero spacing. Disable trimming, smoothing and automatic cropping. Use `clips.json` for timing. These are manual import recipes.

### Godot 4

Use the portable PNGs like any other sheet, or choose **Export → Godot 4** to obtain an AnimatedSprite2D scene. [Try a separate playable project](https://github.com/kasualnomad/sprite-foundry/releases/latest/download/Sprite-Foundry-Godot.zip).

## Writing an importer

[Read the portable format](https://github.com/kasualnomad/sprite-foundry/blob/main/docs/portable.md) for coordinates, sample frame data, timing, tile bits and file naming. Import `source.json` into Sprite Foundry to make changes. Replace the PNG and both runtime JSON files together on re-export.
