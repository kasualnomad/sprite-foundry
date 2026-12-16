import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { zipSync } from 'fflate'

const files = { 'Courtyard/LICENSE': readFileSync('LICENSE') }
for (const path of [
  'README.md',
  'project.godot',
  'courtyard.tscn',
  'courtyard.gd',
  'courtyard.gd.uid',
  'check.gd',
  'check.gd.uid',
  'hero/atlas.png',
  'hero/animations.tres',
  'hero/sprite.tscn',
  'hero/source.json',
])
  files['Courtyard/' + path] = readFileSync('examples/godot/' + path)

mkdirSync('dist/release', { recursive: true })
writeFileSync('dist/release/Sprite-Foundry-Godot.zip', zipSync(files))
