import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
mkdirSync('.local/dev', { recursive: true })
const children = [
  spawn('go', ['run', './cmd/yozora', '--listen', '127.0.0.1:8080', '--data-dir', '../.local/dev'], {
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
