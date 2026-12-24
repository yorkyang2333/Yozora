import { offlineManifest } from './scripts/offline'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
const api = 'http://127.0.0.1:' + Number(process.env.YOZORA_DEV_PORT || 8080)
export default defineConfig({
  root: 'apps/web',
  plugins: [react(), tailwindcss(), offlineManifest()],
  resolve: {
    alias: [
      { find: /^@yozora\/(.*)$/, replacement: path.resolve('packages/$1/src/index.ts') },
      { find: '@', replacement: path.resolve('apps/web/src') },
    ],
  },
  build: { outDir: '../../server/internal/httpapi/dist', emptyOutDir: true },
  server: {
    proxy: { '/api': { target: api, ws: true }, '/uploads': api },
  },
  test: {
    root: process.cwd(),
    include: ['packages/**/*.test.ts', 'apps/**/*.test.ts', 'apps/**/*.test.tsx', 'tests/**/*.test.ts'],
  },
})
