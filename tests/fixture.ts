import { test as base } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type Server = { url: string; setup: string }
export const test = base.extend<{ server: Server }>({
  baseURL: async ({ server }, use) => use(server.url),
  server: async ({ browserName }, provideServer) => {
    const dir = await mkdtemp(join(tmpdir(), 'yozora-browser-' + browserName + '-'))
    const child = spawn('./yozora', ['--listen', '127.0.0.1:0', '--data-dir', dir], {
      env: { ...process.env, YOZORA_BASE_URL: '', YOZORA_EPHEMERAL_VISITORS: '' },
    })
    try {
      const [raw] = await once(child.stdout, 'data')
      const match = String(raw).match(/localhost:(\d+)\/admin#setup=(\S+)/)
      if (!match) throw Error('No Owner URL')
      const url = 'http://127.0.0.1:' + match[1]
      await provideServer({ url, setup: url + '/admin#setup=' + match[2] })
    } finally {
      if (child.exitCode === null) {
        child.kill('SIGTERM')
        await once(child, 'close')
      }
      await rm(dir, { recursive: true, force: true })
    }
  },
})
