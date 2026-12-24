import { preview } from 'vite'
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
const app = await preview({
  configFile: false,
  root: '.',
  preview: { host: '127.0.0.1', port: 0 },
  build: { outDir: 'dist' },
})
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ locale: 'zh-CN' })
  const requests = []
  page.on('request', (req) => requests.push(req.url()))
  await page.goto('http://127.0.0.1:' + app.httpServer.address().port)
  await page.waitForSelector('main[data-ready=true]')
  await page.getByText('设备时间', { exact: true }).first().waitFor()
  assert.equal(await page.locator('[data-wishes]').count(), 0)
  assert.equal(requests.filter((url) => url.includes('/api/')).length, 0)
  console.log('static build uses the device clock, has no social controls and made no API calls')
} finally {
  await browser.close()
  app.httpServer.close()
}
