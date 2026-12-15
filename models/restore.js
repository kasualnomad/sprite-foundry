import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
const root =
  'https://huggingface.co/Hypersniper/pixel-sprite-diffusion/resolve/3a672780f7ff85204e6c402c3ac6ae4e35c39136/'
const hashes = {
  'clip_merges.txt':
    'd308b7377a8ceaa9707a21614fe8c831b9196e197b7aeb69833359362907af02',
  'clip_text.onnx':
    '99e0e6ea1929a1b4986905a75512a0d26a25eba89818b2af5640adc91e175585',
  'config.json':
    '3d58aeabb62e5e7a05f55cd4c63469ccfa897f6b1b5bcf7823dffd6b43103c7d',
  'pixelart.js':
    'edaf845ef02087b82a7d7285b8e95b9efaac1d5b328502fe84f7f895fb1715b7',
  'unet_large.onnx':
    '6beb72b411f82529d923ea6166f29ec92ae9929b27fea5bf00f44005fdf5671e',
}
for (const [file, sha] of Object.entries(hashes)) {
  const dest = new URL(file, import.meta.url)
  let data = await readFile(dest).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  const missing = !data
  if (missing) {
    const response = await fetch(
      root + (file === 'pixelart.js' ? '' : 'onnx/') + file,
    )
    if (!response.ok) throw Error('Download failed for ' + file)
    data = Buffer.from(await response.arrayBuffer())
  }
  if (createHash('sha256').update(data).digest('hex') !== sha)
    throw Error('Checksum mismatch for ' + file)
  if (missing) await writeFile(dest, data, { flag: 'wx' })
  console.log('Verified', file)
}
