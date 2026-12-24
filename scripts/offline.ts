import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
export function offlineManifest(): Plugin {
  return {
    name: 'yozora-offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle)
        .filter((key) => key.startsWith('assets/') && !key.startsWith('assets/Admin-'))
        .sort()
        .map((name) => '/' + name)
      const hash = createHash('sha256').update(JSON.stringify(files))
      for (const dir of ['art', 'portraits', 'sounds']) {
        const folder = path.resolve('apps/web/public', dir)
        for (const file of readdirSync(folder)
          .filter((name) => !name.startsWith('.'))
          .sort())
          hash.update(readFileSync(path.join(folder, file)))
      }
      this.emitFile({
        type: 'asset',
        fileName: 'offline.json',
        source: JSON.stringify({ files, revision: hash.digest('hex').slice(0, 12) }),
      })
    },
  }
}
