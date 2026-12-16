// Package completed rounds as a standalone, offline review. Opening this
// document never writes a vote to disk or publishes the answer key.
import { readFileSync, writeFileSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { join } from 'node:path'
import { root, sha } from './data.js'

const [mode = 'full', count = '1'] = process.argv.slice(2)
if (!['full', 'detail', 'conditional'].includes(mode) || !/^[1-9]$/.test(count))
  throw Error('Choose a valid adapter and one to nine completed rounds')
const prefix = mode === 'full' ? '' : mode + '-'
const read = (file) => readFileSync(join(root, prefix + file))
const id = sha(JSON.stringify(JSON.parse(read('adapter.json'))))
const sheets = [],
  pairs = []
for (let round = 1; round <= Number(count); round++) {
  const label = round === 1 ? '' : 'round-' + round + '-'
  const png = read(label + 'blind.png')
  const { id: source, sheet, key } = JSON.parse(read(label + 'review-key.json'))
  if (source !== id || sheet !== sha(png)) throw Error('Stale comparison in round ' + round)
  sheets.push('data:image/png;base64,' + png.toString('base64'))
  for (const [index, { candidate, prompt, seed }] of key.entries()) {
    const flip = randomInt(2)
    pairs.push({
      index,
      prompt,
      seed,
      sheet: round - 1,
      flip,
      answer: (candidate === 'left' ? 0 : 1) ^ flip,
    })
  }
}
for (let i = pairs.length - 1; i > 0; i--) {
  const j = randomInt(i + 1)
  const a = pairs[i]
  pairs[i] = pairs[j]
  pairs[j] = a
}
const page = readFileSync(new URL('./review.html', import.meta.url), 'utf8')
const payload = JSON.stringify({ mode, sheets, pairs }).replaceAll('<', '\\u003c')
const destination = join(root, prefix + 'review.html')
writeFileSync(
  destination,
  page.replace('<!--DATA-->', () => payload),
)
console.log(destination)
