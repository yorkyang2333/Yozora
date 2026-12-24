import { chromium } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// Inputs are pinned, locally cached, and never copied by Vite.
const inputs = '.local/portrait-sources'
const output = 'apps/web/public/portraits'
const art = 'shuaizenge/ai-girls/0e4d101171fa1ee6034288748343346131cff62c'
const boards = 'lmy414/ai-chan-sheets/b5a17e4d5b07fe03dde2cc06afae6b44f8aa9f9d'
const views = ['front', 'side', 'back']

// Directory, front illustration (or use the first view), face centre and square size in source pixels.
const sources = {
  deepseek: ['03_DeepSeek娘_鲸鱼娘', '00', [548, 312, 525]],
  gpt: ['02_GPT娘_白龙娘', '03', [1330, 954, 1490]],
  claude: ['11_Claude娘_Anthropic', '02', [1440, 704, 1290]],
  grok: ['09_Grok娘_xAI', null, [440, 272, 424]],
  kimi: ['06_Kimi娘_Moonshot', null, [456, 237, 425]],
  gemini: ['10_Gemini娘', '04', [1555, 958, 1450]],
  glm: ['01_智谱GLM娘_阔耳狐娘', '06', [562, 300, 485]],
  qwen: ['05_通义千问娘_Qwen', '12', [1410, 794, 1350]],
  minimax: ['08_MiniMax娘_海螺AI', '15', [1420, 810, 1350]],
  seed: ['07_豆包Seed娘', '10', [1450, 812, 1330]],
  llama: [null, null, [280, 150, 252]],
  mistral: ['18_Mistral娘_法棍猫猫', '09', [471, 269, 492]],
  hunyuan: [null, null, [282, 125, 209]],
  mimo: ['15_MiMo兔娘_甶丶_机能外套', 'fuh-bilibili-1242097128919007239-01.png', [491, 309, 534]],
  doubao: [null, null, [291, 130, 255]],
}
const masks = JSON.parse(readFileSync(new URL('./portraits-masks.json', import.meta.url), 'utf8'))
const expected = JSON.parse(readFileSync(new URL('./portraits-sources.json', import.meta.url), 'utf8'))

async function source(file, path) {
  const local = join(inputs, file)
  if (!existsSync(local) && path && process.argv.includes('--fetch')) {
    const response = await fetch('https://raw.githubusercontent.com/' + path)
    if (!response.ok) throw new Error(`${file} HTTP ${response.status}`)
    writeFileSync(local, Buffer.from(await response.arrayBuffer()))
  }
  if (!existsSync(local)) throw new Error(`Missing ${local}`)
  if (createHash('sha256').update(readFileSync(local)).digest('hex') !== expected[file]) {
    throw new Error('Unexpected local source ' + file)
  }
  return file
}

// Upstream horizontal atlas placements, excluding card labels and view descriptions.
function tile(id, index) {
  if (id === 'doubao')
    return [
      [0, 0, 470, 720],
      [470, 0, 350, 720],
      [820, 0, 460, 720],
    ][index]
  if (id === 'llama' || id === 'hunyuan') return [512 * index, 0, 512, 1024]
  if (id === 'gpt')
    return [
      [0, 0, 800, 1152],
      [800, 0, 468, 1152],
      [1268, 0, 780, 1152],
    ][index]
  if (id === 'mimo') return [68 + 1136 * index, 220, 1024, 1536]
  if (id === 'mistral') return [68 + 1648 * index, 220, 1536, 2560]
  if (['glm', 'deepseek', 'kimi'].includes(id)) return [68 + 1053 * index, 220, 941, 1672]
  return [68 + 1049 * index, 221, 937, 1677]
}

// Pre-render the UI's static Canvas masks. Only the alpha channel is masked.
// Keep the original colour channels, including white fabric and underpainting.
async function render({ file, id, view, tile, face, anchors }) {
  function canvas(w, h) {
    const surface = document.createElement('canvas')
    surface.width = Math.round(w)
    surface.height = Math.round(h)
    const context = surface.getContext('2d', { willReadFrequently: true })
    context.imageSmoothingQuality = 'high'
    return context
  }
  const img = new Image()
  img.src = file
  await img.decode()
  const [x, y, width, height] = tile ?? [0, 0, img.width, img.height]
  const scale = Math.min(1, 1920 / height)
  const source = canvas(width * scale, height * scale)
  const { width: w, height: h } = source.canvas
  source.drawImage(img, x, y, width, height, 0, 0, w, h)
  const pixels = source.getImageData(0, 0, w, h)
  const rgba = pixels.data
  const blue = id === 'doubao'
  const name = id + '-' + view
  const hasAlpha = ['llama', 'hunyuan'].includes(id) || name === 'mimo-front'
  if (!hasAlpha) {
    const distance = new Uint8Array(w * h)
    const matte = new Uint8Array(w * h)
    const queue = new Int32Array(w * h)
    let end = 0
    const shadow = [
      'glm-front',
      'glm-side',
      'glm-back',
      'kimi-back',
      'seed-front',
      'mimo-back',
      'mimo-side',
      'seed-side',
      'kimi-side',
      'seed-back',
    ].includes(name)
    const threshold = blue ? 23 : 10
    for (let p = 0; p < w * h; p++) {
      const r = rgba[4 * p],
        g = rgba[4 * p + 1],
        b = rgba[4 * p + 2]
      distance[p] = blue
        ? Math.max(Math.abs(r - 197), Math.abs(g - 229), Math.abs(b - 254))
        : 255 - Math.min(r, g, b)
    }
    function add(p) {
      if (p < 0 || p >= distance.length || matte[p]) return
      // Faint foot shadows and Doubao's pale blue card have distinct backing colours.
      const isShadow = shadow && p > 0.91 * w * h
      const isBlue = blue && rgba[4 * p + 2] - rgba[4 * p] > 14
      const limit = isShadow ? 60 : isBlue ? 55 : threshold
      if (distance[p] <= limit) {
        matte[p] = 1
        queue[end++] = p
      }
    }
    for (let i = 0; i < w; i++) {
      add(i)
      add(w * (h - 1) + i)
    }
    for (let i = 0; i < h; i++) {
      add(i * w)
      add(i * w + w - 1)
    }
    // The edge fill cannot reach paper enclosed by loose curls, sleeves and tails.
    // Each anchor is a reviewed point inside one such gap at the working scale.
    for (const [x, y] of anchors) add(y * w + x)
    for (let i = 0; i < end; i++) {
      const p = queue[i]
      if (p % w) add(p - 1)
      if (p % w !== w - 1) add(p + 1)
      add(p - w)
      add(p + w)
    }
    for (let p = 0; p < w * h; p++) {
      if (matte[p]) rgba[p * 4 + 3] = 0
      else if (matte[p - 1] || matte[p + 1] || matte[p - w] || matte[p + w]) {
        rgba[p * 4 + 3] = Math.min(255, blue ? (distance[p] - 40) * 2.5 : (distance[p] - threshold) * 4)
      }
    }
    source.putImageData(pixels, 0, 0)
  }
  let left = w,
    right = 0,
    top = h,
    bottom = 0
  for (let p = 0; p < w * h; p++) {
    if (rgba[p * 4 + 3] < 100) continue
    left = Math.min(left, p % w)
    right = Math.max(right, (p % w) + 1)
    top = Math.min(top, Math.floor(p / w))
    bottom = Math.max(bottom, Math.floor(p / w) + 1)
  }
  if (left >= right || top >= bottom) throw new Error('Empty portrait ' + name)
  const heightOut = Math.min(bottom - top, 960)
  const target = canvas(((right - left) * heightOut) / (bottom - top) + 12, heightOut + 12)
  target.drawImage(
    source.canvas,
    left,
    top,
    right - left,
    bottom - top,
    6,
    6,
    target.canvas.width - 12,
    heightOut,
  )
  const images = { [name]: target.canvas.toDataURL('image/webp', 0.87) }
  if (view === 'front') {
    const thumb = canvas(160, 160)
    const [cx, cy, side] = face.map((v) => v * scale)
    thumb.drawImage(source.canvas, cx - side / 2, cy - side * 0.55, side, side, 0, 0, 160, 160)
    images[id + '-thumb'] = thumb.canvas.toDataURL('image/webp', 0.87)
  }
  return images
}

async function sheetFor(id, dir) {
  if (id === 'gpt') {
    // The layout slice clips the wing tips. The same entry has the complete turnaround.
    return source('gpt-atlas.png', boards + '/参考原图/02_GPT娘_白龙娘/原图_三视图_白_成年_GPT娘.png')
  }
  if (id === 'doubao') return source(id + '.jpg', art + '/characters/doubao/generated/doubao-turnaround.jpg')
  if (!dir) return source(id + '.png')
  return source(id + '.png', `${boards}/设定图/${dir}/原图切片/横版完整设定图_01_三视图_原图.png`)
}

mkdirSync(inputs, { recursive: true })
mkdirSync(output, { recursive: true })
// Verify every input before replacing any of the shipped files.
const jobs = []
for (const [id, [dir, front, face]] of Object.entries(sources)) {
  const sheet = await sheetFor(id, dir)
  for (const [index, view] of views.entries()) {
    let file = sheet
    if (index === 0 && front) {
      const path = front.endsWith('.png') ? front : `zipzippipe-pixiv-148186519-p${front}.jpg`
      file = await source(id + '-art.' + path.split('.').at(-1), `${art}/characters/${id}/adult/${path}`)
    }
    jobs.push({
      file,
      id,
      view,
      face,
      tile: file === sheet ? tile(id, index) : null,
      anchors: masks[id + '-' + view] ?? [],
    })
  }
}
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.route('https://portraits.test/**', (request) => {
    const file = new URL(request.request().url()).pathname.slice(1)
    return file
      ? request.fulfill({ path: join(inputs, file) })
      : request.fulfill({ body: '<!doctype html>', contentType: 'text/html' })
  })
  await page.goto('https://portraits.test/')
  for (const job of jobs) {
    const images = await page.evaluate(render, job)
    for (const [name, url] of Object.entries(images)) {
      if (!url.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding failed ' + name)
      const data = Buffer.from(url.split(',')[1], 'base64')
      writeFileSync(join(output, name + '.webp'), data)
    }
  }
  console.log(`Encoded ${jobs.length} views and ${Object.keys(sources).length} thumbnails`)
} finally {
  await browser.close()
}
