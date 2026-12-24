import { expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test, type Server } from './fixture'

// Exercise fallback controls on both clients. The visual A08 case in site.spec.ts uses normal rendering.
function softwareCanvas() {
  const getContext = HTMLCanvasElement.prototype.getContext
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    value: function (type: string, ...args: unknown[]) {
      return type.startsWith('webgl') ? null : Reflect.apply(getContext, this, [type, ...args])
    },
  })
}
test.beforeEach(async ({ page }) => {
  await page.addInitScript(softwareCanvas)
})

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const approve = (page: Page, name = '确认') =>
  page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
async function signIn(page: Page, username: string, password: string) {
  const form = page.locator('.ya-auth')
  await form.locator('input[name=username]').fill(username)
  await form.locator('input[name=password]').fill(password)
  await form.locator('button[type=submit]').click()
  await expect(page.locator('.ya-main')).toBeVisible()
}
async function setup(page: Page, server: Server) {
  const password = randomUUID()
  await page.goto(server.setup)
  await signIn(page, 'Admin', password)
  expect(new URL(page.url()).hash).toBe('')
  return password
}

test('A08 · private endpoint, replay, navigation and one freshly confirmed broadcast', async ({
  page,
  server,
  browser,
}) => {
  const sends: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET' && /\/admin\/(cues|settings)$/.test(request.url()))
      sends.push(request.url())
  })
  await page.clock.install()
  await setup(page, server)
  const player = page.frameLocator('.ya-frame iframe').locator('main')
  await expect(player).toHaveAttribute('data-ready', 'true')
  const spectator = await browser.newPage({
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    reducedMotion: 'reduce',
    viewport: { width: 390, height: 844 },
  })
  try {
    const cues: string[] = []
    spectator.on('websocket', (socket) =>
      socket.on('framereceived', ({ payload }) => {
        const event = JSON.parse(String(payload))
        if (event.type === 'cue') cues.push(event.payload.type)
      }),
    )
    await spectator.addInitScript(softwareCanvas)
    await spectator.addInitScript(() => localStorage.setItem('yozora.visited', 'true'))
    await spectator.goto(server.url)
    await expect(spectator.locator('.presence.active')).toBeVisible()
    const slider = page.getByRole('slider', { name: '演出时间轴' })
    const frozen = async () => {
      await expect(slider).toHaveValue('180000')
      await expect(page.locator('.ya-console')).toHaveAttribute('data-mode', 'paused')
      await expect(player).toHaveAttribute('data-phase', 'celebration')
      await expect(page.locator('.ya-frame .ya-local')).toHaveText('仅自己可见')
      await expect(page.locator('.ya-head')).toContainText('站点直播中')
      await expect(page.locator('.ya-pad button:disabled')).toHaveCount(4)
      await expect(page.getByRole('switch')).toBeDisabled()
    }
    await slider.press('Home')
    await expect(page.locator('.ya-console')).toHaveAttribute('data-mode', 'paused')
    await expect(slider).toHaveValue('0')
    await slider.press('End')
    await frozen()
    await page.getByRole('combobox', { name: '场景' }).selectOption('coast')
    await page.getByRole('combobox', { name: '天气' }).selectOption('rain')
    await expect(player).toHaveAttribute('data-scene', 'coast')
    await button(page, '播放预演').click()
    await expect(page.locator('.ya-console')).toHaveAttribute('data-mode', 'playing')
    await button(page, '暂停预演').click()
    expect(Number(await slider.inputValue())).toBeLessThan(60_000)
    await slider.press('End')
    await slider.press('ArrowLeft')
    await expect(slider).toHaveValue('179900')
    await button(page, '播放预演').click()
    await page.clock.fastForward(500)
    await frozen()
    await button(page, '祝福审核').click()
    await expect(page.getByText('没有待处理的内容。')).toBeVisible()
    await button(page, '导演模式').click()
    await frozen()
    await expect(player).toHaveAttribute('data-scene', 'coast')
    await expect(page.getByRole('combobox', { name: '天气' })).toHaveValue('rain')
    await button(page, '返回直播').click()
    await expect(player).toHaveAttribute('data-scene', 'winter')
    await expect(page.getByRole('switch')).toBeEnabled()
    await expect(spectator.locator('main')).toHaveAttribute('data-scene', 'winter')
    expect(sends).toEqual([])
    expect(cues).toEqual([])

    await button(page, '流星雨').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Asia/Shanghai')
    await expect(dialog).toContainText('1 人在线')
    await expect(dialog).toContainText('执行时间')
    await page.clock.fastForward(5500)
    await approve(page, '发送现场指令')
    await expect(dialog).toContainText('原执行时间已过')
    expect(sends).toEqual([])
    await approve(page, '发送现场指令')
    await expect.poll(() => cues).toEqual(['meteor'])
    expect(sends).toEqual([server.url + '/api/v1/admin/cues'])
  } finally {
    await spectator.close()
  }
})

test('A08 · native drag, private draft and keyboard controls with reduced motion', async ({
  page,
  server,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 568 })
  await setup(page, server)
  const slider = page.getByRole('slider')
  await expect(page.frameLocator('iframe').locator('main')).toHaveAttribute('data-ready', 'true')
  await expect(slider).toBeVisible()
  const box = (await slider.boundingBox())!
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 12, y)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.65, y, { steps: 8 })
  const held = await slider.inputValue()
  expect(Number(held)).toBeGreaterThan(110_000)
  expect(Number(held)).toBeLessThan(130_000)
  await page.mouse.up()
  await button(page, '演出管理').click()
  await expect(button(page, '返回直播')).toHaveCount(0)
  await page.locator('main textarea').fill('{')
  await button(page, '预览草稿').click()
  await expect(page.getByRole('alert')).toContainText('请检查脚本格式')
  await button(page, '载入示例').click()
  await button(page, '预览草稿').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await slider.press('End')
  await button(page, '站点设置').click()
  await expect(page.getByRole('switch', { name: '允许互动' })).toBeDisabled()
  await button(page, '导演模式').click()
  await expect(slider).toHaveValue(held)
  await slider.press('Home')
  await expect(slider).toHaveValue('0')
  await expect(page.getByRole('switch')).toBeDisabled()
  expect(await page.locator('.yo-admin').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await button(page, '返回直播').click()
  await page.getByRole('switch').click()
  await expect(page.getByRole('dialog')).toContainText('全站')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
})

test('A12 · daylight saving choices, backup inspection and restore in a disposable database', async ({
  page,
  server,
}) => {
  const password = await setup(page, server)
  await button(page, '站点设置').click()
  await page.getByLabel('活动模式').selectOption('fixed')
  await page.getByLabel('活动名称').fill('验收')
  await page.getByLabel('时区').fill('America/New_York')
  const local = page.locator('input[type=datetime-local]')
  await local.fill('2027-03-14T02:30')
  await expect(page.getByText('该时区不存在此时间。')).toBeVisible()
  await expect(button(page, '保存更改')).toBeDisabled()
  await local.fill('2027-11-07T01:30')
  await expect(button(page, '保存更改')).toBeDisabled()
  await page.getByLabel('选择 UTC 偏移').selectOption('-05:00')
  await expect(page.getByText('UTC · 2027-11-07T06:30:00.000Z')).toBeVisible()
  await button(page, '保存更改').click()
  await approve(page)
  await expect(page.getByText('已保存')).toBeVisible()
  const download = page.waitForEvent('download')
  await button(page, '下载备份').click()
  const archive = await download
  await page.getByLabel('活动名称').fill('新版本')
  await button(page, '保存更改').click()
  await approve(page)
  await expect(page.getByText('已保存')).toBeVisible()
  await expect(page.getByLabel('活动名称')).toHaveValue('新版本')
  await page.getByLabel('备份与恢复').setInputFiles({
    name: 'restore.zip',
    mimeType: 'application/zip',
    buffer: await readFile(await archive.path()),
  })
  await button(page, '检查备份').click()
  await button(page, '确认替换现有数据').click()
  await expect(page.getByRole('dialog')).toContainText('配置版本 3 → 2')
  await approve(page, '确认替换现有数据')
  await expect(page.getByRole('heading', { name: '管理后台' })).toBeVisible()
  await signIn(page, 'Admin', password)
  await button(page, '站点设置').click()
  await expect(page.getByLabel('活动名称')).toHaveValue('验收')
  await expect(page.getByLabel('选择 UTC 偏移')).toHaveValue('-05:00')
})

test('A08 · owner delegation, moderator approval and director-only actions', async ({ page, server }) => {
  await setup(page, server)
  await button(page, '站点设置').click()
  const password = randomUUID()
  for (const [name, role] of [
    ['Reviewer', 'moderator'],
    ['Director', 'director'],
  ]) {
    await page.locator('main input[name=username]').fill(name)
    await page.locator('main input[name=password]').fill(password)
    await page.locator('main select[name=role]').selectOption(role)
    await button(page, '添加账户').click()
    await approve(page)
    await expect(page.getByText(new RegExp(name + ' ·'))).toBeVisible()
  }
  await page.getByLabel('审核策略').selectOption('manual')
  await button(page, '保存更改').click()
  await approve(page)
  await expect(page.getByText('已保存')).toBeVisible()
  await expect(button(page, '保存更改')).toBeEnabled()
  const status = await page.evaluate(async () => {
    async function post(path: string, content: unknown, csrf = '') {
      return fetch('/api/v1/' + path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrf,
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(content),
      })
    }
    const visitor = await (await post('session', {})).json()
    return (await post('posts', { kind: 'blessing', body: '新年安好' }, visitor.csrf)).status
  })
  expect(status).toBe(202)

  async function switchUser(name: string) {
    await page.locator('.ya-account').click()
    await button(page, '退出登录').click()
    await signIn(page, name, password)
  }
  await switchUser('Reviewer')
  await expect(button(page, '站点设置')).toHaveCount(0)
  await expect(button(page, '导演模式')).toHaveCount(0)
  await expect(page.getByText('新年安好')).toBeVisible()
  await expect(button(page, '确认')).toBeDisabled()
  await page.getByLabel('处理理由').fill('文字已核对')
  await button(page, '确认').click()
  await approve(page)
  await expect(page.getByText('没有待处理的内容。')).toBeVisible()
  await switchUser('Director')
  await expect(button(page, '祝福审核')).toHaveCount(0)
  await expect(button(page, '站点设置')).toHaveCount(0)
  await expect(page.getByRole('switch')).toBeDisabled()
  await button(page, '置顶祝福').click()
  await page
    .getByRole('dialog')
    .getByText(/新年安好/)
    .click()
  await expect(page.getByRole('dialog')).toContainText('执行时间')
  await button(page, '取消').click()
  await button(page, '资源库').click()
  await expect(button(page, '上传至暂存区')).toBeEnabled()
})
