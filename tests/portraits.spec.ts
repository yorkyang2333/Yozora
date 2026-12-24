import { expect, type Page } from '@playwright/test'
import { test } from './fixture'
import {
  portraitIds,
  portraitThumbUrls,
  portraitUrl,
  portraitUrls,
  portraitViews,
  type PortraitId,
  type PortraitView,
} from '../apps/web/src/portraits'

// Exercise the DOM image layer independently of the WebGL scene and animated controls.
test.use({
  reducedMotion: 'reduce',
  viewport: { width: 1040, height: 720 },
  launchOptions: { args: ['--disable-webgl'] },
})

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const main = (page: Page) => page.locator('main[data-ready=true]')

async function openGallery(page: Page) {
  await expect(main(page)).toBeVisible()
  await page.mouse.move(20, 140)
  await button(page, '设置').click()
  await button(page, '陪伴角色').click()
  const grid = page.getByRole('group', { name: '选择角色' })
  await expect(grid.getByRole('button')).toHaveCount(15)
  await expect
    .poll(() =>
      grid
        .locator('img')
        .evaluateAll((images: HTMLImageElement[]) =>
          images.map((img) => (img.complete && img.naturalWidth ? img.getAttribute('src') : null)),
        ),
    )
    .toEqual(portraitThumbUrls)
}

async function expectOverlay(page: Page, id: PortraitId, view: PortraitView) {
  const layer = main(page).locator('.portrait-layer')
  await expect(layer).toHaveAttribute('data-person', id)
  await expect(layer).toHaveAttribute('data-facing', view)
  const image = layer.locator('img')
  await expect(image).toHaveAttribute('src', portraitUrl(id, view))
  await expect(image).toBeVisible()
  // Foreground framing can crop the skirt. Keep the head and upper body in view.
  await expect(image).toBeInViewport({ ratio: 0.45 })
  await expect
    .poll(() =>
      image.evaluate((img: HTMLImageElement) => {
        const { x, y, width, height } = img.getBoundingClientRect()
        return (
          img.complete &&
          img.naturalHeight > 0 &&
          x + width * 0.25 >= 0 &&
          x + width * 0.75 <= innerWidth &&
          y >= 0 &&
          y + height * 0.4 <= innerHeight
        )
      }),
    )
    .toBe(true)
}

test('the built site serves all 45 gallery views as local WebP images', async ({ request }) => {
  for (const url of portraitUrls) {
    const response = await request.get(url, { headers: { Range: 'bytes=0-15' } })
    expect(response.ok(), url + ' HTTP ' + response.status()).toBe(true)
    expect(response.headers()['content-type'], url).toContain('image/webp')
    expect((await response.body()).toString('ascii', 8, 16), url).toBe('WEBPVP8X')
    await response.dispose()
  }
})

for (const [width, height] of [
  [320, 568],
  [844, 390],
]) {
  test(`all 45 selections keep the foreground in the frame at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await openGallery(page)
    const grid = page.getByRole('group', { name: '选择角色' })
    const poses = { front: '正面', side: '侧身', back: '背影' }
    for (const [index, id] of portraitIds.entries()) {
      await grid.getByRole('button').nth(index).click()
      for (const view of portraitViews) {
        await button(page, poses[view]).click()
        await expectOverlay(page, id, view)
        const preview = page.locator('.cast-preview img')
        await expect(preview).toHaveAttribute('src', portraitUrl(id, view))
        await preview.evaluate((el: HTMLImageElement) => el.decode())
      }
    }
    await button(page, '关闭').click()
    await expectOverlay(page, 'doubao', 'back')
  })
}

test('portrait selection and visibility survive scene changes and reload', async ({ page }, info) => {
  await page.goto('/')
  await openGallery(page)
  await expect(page.getByRole('link', { name: /素材与署名/ })).toHaveAttribute('href', '/portraits/NOTICE.md')
  await button(page, 'DeepSeek').click()
  const preview = page.getByRole('img', { name: 'DeepSeek' })
  await expect(preview).toHaveAttribute('src', portraitUrl('deepseek', 'back'))
  await preview.evaluate((img: HTMLImageElement) => img.decode())
  await button(page, '正面').click()
  await expect(button(page, 'DeepSeek')).toHaveAttribute('aria-pressed', 'true')
  await expect(preview).toHaveAttribute('src', portraitUrl('deepseek'))
  await preview.evaluate((img: HTMLImageElement) => img.decode())
  await page.screenshot({ path: info.outputPath('gallery.png') })
  await button(page, '关闭').click()
  await expectOverlay(page, 'deepseek', 'front')
  await button(page, '下一个场景').click()
  await expect(main(page)).toHaveAttribute('data-scene', 'coast')
  await expectOverlay(page, 'deepseek', 'front')
  await page.reload()
  await expect(main(page)).toHaveAttribute('data-scene', 'coast')
  await expectOverlay(page, 'deepseek', 'front')

  await openGallery(page)
  const toggle = page.getByRole('checkbox', { name: '夜空陪伴' })
  await toggle.uncheck()
  await button(page, '关闭').click()
  await expect(main(page).locator('.portrait-layer')).toHaveCount(0)
  await page.reload()
  await expect(main(page)).toBeVisible()
  await expect(main(page).locator('.portrait-layer')).toHaveCount(0)
  await openGallery(page)
  await expect(toggle).not.toBeChecked()
  await button(page, '豆包').click()
  await expect(toggle).toBeChecked()
  await button(page, '关闭').click()
  await expectOverlay(page, 'doubao', 'front')
})

test('a saved phone scene can switch to an unseen portrait view offline', async ({ page, context }, info) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await openGallery(page)
  await button(page, 'Seedance').click()
  await button(page, '侧身').click()
  await button(page, '返回').click()
  await button(page, '离线包').click()
  await page.getByRole('checkbox', { name: /声音/ }).uncheck()
  await button(page, '保存当前场景').click()
  await expect(page.getByText('已保存', { exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  const files = [
    ...portraitThumbUrls,
    ...portraitViews.map((view) => portraitUrl('seed', view)),
    '/portraits/NOTICE.md',
  ]
  const missing = await page.evaluate(async (urls) => {
    const cached = await Promise.all(urls.map((url) => caches.match(url)))
    return urls.filter((_, i) => !cached[i]?.ok)
  }, files)
  expect(missing).toEqual([])

  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('.presence')).toContainText('离线')
  expect(await page.evaluate(() => fetch('/LIQUID-GLASS-LICENSE.txt').then((res) => res.text()))).toContain(
    'MIT License',
  )
  await expectOverlay(page, 'seed', 'side')
  await openGallery(page)
  await button(page, '正面').click()
  await button(page, '关闭').click()
  await expectOverlay(page, 'seed', 'front')
  await page.screenshot({ path: info.outputPath('offline-phone.png') })
  await openGallery(page)
  await button(page, 'Llama').click()
  await expect(page.getByRole('alert')).toContainText('恢复连接')
  await context.setOffline(false)
  await expect(page.getByRole('img', { name: 'Llama' })).toBeVisible()
  await button(page, '关闭').click()
  await expectOverlay(page, 'llama', 'front')
})
