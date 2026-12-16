import { writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomInt } from 'node:crypto'
import { parseArgs } from 'node:util'
import { PNG } from 'pngjs'
import { settings, render } from '../assets.js'
import { finishIcon } from '../reference.js'
import { highres } from '../highres.js'
import { dataset, fetchData, manifest, root, sha } from './data.js'
import { collect, detailNoise } from './features.js'
import { train, score, initialize, delta } from './adapter.js'

const {
  positionals: [cmd, mode = 'full', votes],
  values,
} = parseArgs({ options: { round: { type: 'string', default: '1' } }, allowPositionals: true })
const round = Number(values.round)
if (
  !Number.isInteger(round) ||
  round < 1 ||
  round > 999 ||
  (round !== 1 && !['compare', 'reveal'].includes(cmd))
)
  throw Error('Choose a comparison round between 1 and 999')
if (!['full', 'detail', 'conditional'].includes(mode))
  throw Error('Choose full, detail or conditional')
const detail = mode === 'detail'
const prefix = mode === 'full' ? '' : mode + '-'
const sheetId = round === 1 ? '' : 'round-' + round + '-'
const boardPath = join(root, prefix + sheetId + 'blind.png')
const save = (name, data) =>
  writeFileSync(join(root, prefix + name + '.json'), JSON.stringify(data, null, 2) + '\n')
const read = (name) => JSON.parse(readFileSync(join(root, prefix + name + '.json'), 'utf8'))
if (cmd === 'prepare') await fetchData()
if (!['prepare', 'train', 'test', 'compare', 'reveal'].includes(cmd))
  throw Error('Choose prepare, train, test, compare or reveal')
const rows = dataset(),
  info = manifest(rows),
  fingerprint = sha(JSON.stringify(info))
if (cmd === 'prepare') {
  save('manifest', info)
  for (const split of ['train', 'validation', 'test'])
    console.log(split, rows.filter((r) => r.split === split).length)
} else if (cmd === 'train') {
  const data = await collect(rows, 'train', mode),
    val = await collect(rows, 'validation', mode)
  const { adapter, history, checkpoint } = train(data, val)
  if (detail)
    for (const row of history) {
      row.train *= 4 / 3
      row.validation *= 4 / 3
    }
  save('adapter', { ...adapter, fingerprint, checkpoint, ...(mode === 'full' ? {} : { mode }) })
  save('fit', { history, checkpoint, fingerprint })
  console.table([history[0], history[checkpoint]])
} else {
  const adapter = read('adapter')
  if ((adapter.mode ?? 'full') !== mode || adapter.fingerprint !== fingerprint)
    throw Error('Dataset changed. Train again.')
  const update = { outputDelta: delta(adapter), maxNoise: detail ? detailNoise : 1 }
  const id = sha(JSON.stringify(adapter))
  // Each follow-up gets fresh review prompts. Test loss still uses the same images.
  const tests =
    mode === 'conditional'
      ? [
          'cute gray kitten with a blue collar',
          'gold pocket watch with a white face',
          'pink donut with sprinkles',
          'teal beetle with golden spots',
          'small sleeping white rabbit',
          'green cactus in a clay pot',
          'blue gift box with yellow ribbon',
          'red strawberry with green leaves',
          'amethyst pendant on a silver chain',
          'yellow duckling with orange feet',
        ].map((prompt) => ({ prompt }))
      : detail
        ? [
            'brass compass with blue glass',
            'green pear with one leaf',
            'blue butterfly with black edges',
            'purple crystal cluster',
            'tall red lighthouse',
            'green frog with yellow eyes',
            'tiny red mail box',
            'silver bell with a red ribbon',
            'small brown owl',
            'orange pumpkin with green stem',
          ].map((prompt) => ({ prompt }))
        : rows.filter((r) => r.split === 'test')
  if (cmd === 'test') {
    const data = await collect(rows, 'test', mode)
    const result = {
      id,
      base: score(data, initialize(0)) * (detail ? 4 / 3 : 1),
      candidate: score(data, [...adapter.a, ...adapter.b]) * (detail ? 4 / 3 : 1),
    }
    save('test', result)
    console.log(result)
  } else if (cmd === 'compare') {
    if (!adapter.checkpoint) throw Error('No checkpoint improved on the original')
    const board = new PNG({ width: 800, height: (tests.length / 2) * 166 })
    const key = []
    for (const [i, row] of tests.entries()) {
      const s = settings.parse({
        kind: 'Icon',
        prompt: row.prompt,
        seed: (mode === 'conditional' ? 11203 : detail ? 9020 : 6210) + i + (round - 1) * 1009,
        size: 32,
      })
      const side = randomInt(2)
      key.push({ prompt: s.prompt, seed: s.seed, candidate: side ? 'right' : 'left' })
      for (let col = 0; col < 2; col++) {
        const raw = await highres(s, col === side ? update : undefined)
        const icon = finishIcon(s, raw, null, [], 1)
        const img = PNG.sync.read(render(icon, 5).png)
        const bg = ((i % 2) + Math.floor(i / 2)) % 2 ? [48, 50, 70, 255] : [37, 40, 58, 255]
        for (let k = 0; k < img.data.length; k += 4) if (!img.data[k + 3]) img.data.set(bg, k)
        PNG.bitblt(
          img,
          board,
          0,
          0,
          160,
          160,
          (i % 2) * 408 + col * 160 + 36,
          Math.floor(i / 2) * 166,
        )
      }
      console.log(i + 1, row.prompt)
    }
    const image = PNG.sync.write(board)
    writeFileSync(boardPath, image)
    save(sheetId + 'review-key', { id, sheet: sha(image), key })
  } else {
    const review = read(sheetId + 'review-key')
    if (review.id !== id || review.sheet !== sha(readFileSync(boardPath)))
      throw Error('Stale comparison')
    if (votes && !new RegExp('^[lrt]{' + review.key.length + '}$', 'i').test(votes))
      throw Error('Provide one letter per pair (L, R or T for tie)')
    const source = PNG.sync.read(readFileSync(boardPath))
    const ordered = new PNG({ width: source.width, height: source.height })
    const results = review.key.map(({ prompt, seed, candidate }, i) => {
      const x = (i % 2) * 408 + 36,
        y = Math.floor(i / 2) * 166
      for (let col = 0; col < 2; col++) {
        const pos = candidate === 'right' ? col : 1 - col
        PNG.bitblt(source, ordered, x + pos * 160, y, 160, 160, x + col * 160, y)
      }
      if (!votes) return { prompt, seed, candidate }
      const vote = votes[i].toLowerCase()
      return {
        prompt,
        seed,
        candidate,
        winner: vote === 't' ? 'tie' : candidate[0] === vote ? 'adapter' : 'base',
      }
    })
    writeFileSync(join(root, prefix + sheetId + 'ordered.png'), PNG.sync.write(ordered))
    console.table(results)
    if (votes) {
      const tally = { base: 0, adapter: 0, tie: 0 }
      for (const { winner } of results) tally[winner]++
      save(sheetId + 'scores', { id, sheet: review.sheet, results, tally })
      console.log(tally)
    }
  }
}
