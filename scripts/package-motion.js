import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { zipSync, strToU8 } from 'fflate'
import { compose } from '../compose.js'

const guide = `SPRITE FOUNDRY / MOTION KIT

Open index.html in a browser. Each folder is a complete game export.
Briar has a 12-frame horizontal walk and a 20-frame idle with holds for
breathing and blinking. Front and back views are stills. Pip has a horizontal
walk. Left-facing clips mirror the artwork, including accessories.

For a game, load atlas.png and clips.json together. Subtract the pivot from
the character position before drawing. Sample the texture with nearest
neighbor filtering. Play only the frames listed for the current clip.
Use frames/ or strips/ for importers that prefer individual images.

EDIT A SHARED DRAWING

1. Keep a copy of the kit. Repaint pip/cels/Bag.png at its original size.
   Use fully opaque or fully transparent pixels.
2. In the Sprite Foundry desktop download, open a terminal in the folder
   containing the launcher. Replace PACK with the path to this extracted kit.
   Choose a new output directory for each build.

   Windows PowerShell
   .\\sprite-foundry.cmd compose-sprites "PACK/pip/motion.json" revised --cels

   macOS
   ./sprite-foundry compose-sprites "PACK/pip/motion.json" revised --cels

   From a source checkout with dependencies installed
   node cli.js compose-sprites "PACK/pip/motion.json" revised --cels

3. Open revised/preview.html. The updated motion.json embeds your new drawings.
   Omit --cels to use only the embedded art when rebuilding a JSON recipe.

To retouch a single frame, use Import in the editor with a file from editable/.
These flattened clips are independent of the layered recipe.

The recipes and artwork are included under the accompanying MIT license.
Briar uses an AI-assisted character design with authored pixel animation.
Pip is a hand-authored example. Neither needs model weights for playback or edits.

https://github.com/kasualnomad/sprite-foundry
`
const files = {
  'index.html': readFileSync('scripts/motion-index.html'),
  'README.txt': strToU8(guide),
  LICENSE: readFileSync('LICENSE'),
}
for (const id of ['briar-64', 'briar-32', 'pip']) {
  const recipe = JSON.parse(readFileSync('examples/' + id + '.json'))
  for (const [name, bytes] of Object.entries(compose(recipe))) files[id + '/' + name] = bytes
}
mkdirSync('dist/release', { recursive: true })
writeFileSync(
  'dist/release/Sprite-Foundry-Motion.zip',
  zipSync(files, { mtime: new Date(2026, 0, 1) }),
)
