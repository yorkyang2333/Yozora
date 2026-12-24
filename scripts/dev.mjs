import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
const port = Number(process.env.YOZORA_DEV_PORT || 8080)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid YOZORA_DEV_PORT')
const data = port === 8080 ? '.local/dev' : '.local/dev-' + port
mkdirSync(data, { recursive: true })
const children = [
  spawn('go', ['run', './cmd/yozora', '--listen', '127.0.0.1:' + port, '--data-dir', '../' + data], {
    cwd: 'server',
    stdio: 'inherit',
    detached: true,
  }),
  spawn('pnpm', ['dev:web'], { stdio: 'inherit', detached: true }),
]
let closing = false
function close(code = 0) {
  if (closing) return
  closing = true
  for (const child of children)
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      /* exited */
    }
  process.exitCode = code
}
children.forEach((child) => child.on('exit', (code) => close(code ?? 0)))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => close())
