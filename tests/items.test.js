import test from 'node:test'
import assert from 'node:assert/strict'
import { PNG } from 'pngjs'
import { inventory } from '../items.js'
import { render, schema } from '../assets.js'
import { pigments, itemNames, itemSprite } from '../web/items.js'

test('all five inventory themes retain silhouettes and agree with their editable sources and atlas', () => {
  assert.equal(itemNames.length, 8)
  assert.equal(Object.keys(pigments).length, 5)
  const masks = new Map()
  const drawings = new Set()
  for (const theme of Object.keys(pigments)) {
    const { files } = inventory(theme)
    assert.equal(Object.keys(files).length, 18)
    const data = JSON.parse(Buffer.from(files['items.json']))
    assert.equal(data.theme, theme)
    assert.equal(data.origin, 'top-left')
    assert.equal(data.frames.length, 8)
    const atlas = PNG.sync.read(files[data.image])
    assert.deepEqual([atlas.width, atlas.height], [128, 64])
    for (const [i, frame] of data.frames.entries()) {
      const { name, x, y, w, h } = frame
      assert.deepEqual(
        [name, x, y, w, h],
        [itemNames[i].toLowerCase(), (i % 4) * 32, Math.floor(i / 4) * 32, 32, 32],
      )
      const saved = schema.parse(JSON.parse(Buffer.from(files['editable/' + name + '.json'])))
      const png = files['sprites/' + name + '.png']
      const pic = PNG.sync.read(png)
      const crop = new PNG({ width: w, height: h })
      PNG.bitblt(atlas, crop, x, y, w, h, 0, 0)
      assert.deepEqual(crop.data, pic.data)
      assert.deepEqual(PNG.sync.read(render(saved).png).data, pic.data)
      const mask = saved.tracks[0].frames[0].map(Boolean)
      assert.ok(mask.filter(Boolean).length > 100)
      if (masks.has(name)) assert.deepEqual(mask, masks.get(name))
      masks.set(name, mask)
      drawings.add(png.toString('base64'))
    }
  }
  assert.equal(drawings.size, 40)
  assert.throws(() => itemSprite('Elixir', 'Unknown'))
  assert.throws(() => itemSprite('Unknown'))
})
