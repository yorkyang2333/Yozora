import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const root = 'apps/web/public/'
function asset(src) {
  const data = readFileSync(root + src)
  if (src.endsWith('.webp') && data.subarray(8, 12).toString() !== 'WEBP') throw Error('Expected WebP')
  return { src, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') }
}
for (const scene of ['winter', 'coast']) {
  for (const orientation of ['landscape', 'portrait']) {
    const vertical = orientation === 'portrait'
    const id = scene + (vertical ? '-mobile' : '')
    const layer = (name, depth) => ({
      id: name,
      ...asset('art/' + name + '.webp'),
      depth,
      blend: 'normal',
      mask: null,
    })
    const layers = [
      layer(id, 0.1),
      layer(scene + '-day' + (vertical ? '-mobile' : ''), 0.1),
      layer(scene === 'winter' ? 'girl' : 'girl-coast', 0.9),
      layer('map', 0),
    ]
    if (scene === 'winter') layers.push(layer('girl-turn', 0.9), layer('girl-snow', 0.9))
    const audio = [scene, 'tick', 'bell', 'firework', 'train'].map((name) => asset('sounds/' + name + '.mp3'))
    const revision = createHash('sha256')
      .update(JSON.stringify([layers, audio]))
      .digest('hex')
      .slice(0, 12)
    const info = {
      id,
      revision,
      minClient: '0.1.0',
      orientation,
      focalPoint: [0.5, vertical ? 0.52 : 0.55],
      safeRect: [0.05, 0.05, 0.9, 0.9],
      layers,
      audio,
      license: 'ASSET-LICENSES.md',
      credits: 'Yozora · OpenAI Image & Sound',
    }
    const path = root + 'art/' + id + '.manifest.json',
      text = JSON.stringify(info, null, 2) + '\n'
    if (process.argv.includes('--check')) {
      if (readFileSync(path, 'utf8') !== text) throw Error('Stale asset manifest ' + id)
    } else writeFileSync(path, text)
    console.log(id, revision)
  }
}
