import { offlineManifest } from './scripts/offline'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
export default defineConfig({
  root: 'apps/web',
  plugins: [vue(), tailwindcss(), offlineManifest()],
  resolve: {
    alias: [
      { find: /^@yozora\/(.*)$/, replacement: path.resolve('packages/$1/src/index.ts') },
      { find: '@', replacement: path.resolve('apps/web/src') },
    ],
  },
  build: { outDir: '../../server/internal/httpapi/dist', emptyOutDir: true },
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:8080', ws: true }, '/uploads': 'http://127.0.0.1:8080' },
  },
  test: {
    root: process.cwd(),
    include: ['packages/**/*.test.ts', 'apps/**/*.test.ts', 'tests/**/*.test.ts'],
  },
})
