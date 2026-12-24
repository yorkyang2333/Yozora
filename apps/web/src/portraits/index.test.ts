import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  isPortraitId,
  isPortraitView,
  portraitIds,
  portraitThumbUrl,
  portraitThumbUrls,
  portraitUrl,
  portraitUrls,
  portraitViews,
} from './index'

const directory = new URL('../../public/portraits/', import.meta.url)

describe('static portraits', () => {
  it('keeps the full views and small gallery thumbnails separate', () => {
    expect(portraitIds).toHaveLength(15)
    expect(portraitViews).toEqual(['front', 'side', 'back'])
    expect(portraitUrl('seed')).toBe('/portraits/seed-front.webp')
    expect(portraitUrl('doubao', 'back')).toBe('/portraits/doubao-back.webp')
    expect(portraitThumbUrl('mimo')).toBe('/portraits/mimo-thumb.webp')
    expect(new Set(portraitUrls).size).toBe(45)
    expect(new Set(portraitThumbUrls).size).toBe(15)
  })

  it('accepts only known characters and full views when reading external state', () => {
    for (const id of portraitIds) expect(isPortraitId(id)).toBe(true)
    for (const view of portraitViews) expect(isPortraitView(view)).toBe(true)
    for (const invalid of [null, undefined, 0, {}, ['gpt'], 'GPT', 'thumb', 'toString', '../seed']) {
      expect(isPortraitId(invalid)).toBe(false)
      expect(isPortraitView(invalid)).toBe(false)
    }
  })

  it('ships only distinct transparent stills and their credits', () => {
    const names = [...portraitUrls, ...portraitThumbUrls].map((url) => {
      expect(url).toMatch(/^\/portraits\/[a-z]+-(front|side|back|thumb)\.webp$/)
      return url.slice('/portraits/'.length)
    })
    const files = readdirSync(directory).filter((name) => !name.startsWith('.'))
    expect(files.sort()).toEqual([...names, 'NOTICE.md'].sort())
    const credits = readFileSync(new URL('NOTICE.md', directory), 'utf8')
    for (const id of portraitIds) expect(credits).toContain('(`' + id + '`)')

    const unique = new Set<string>()
    for (const name of names) {
      const file = readFileSync(new URL(name, directory))
      expect(file.toString('ascii', 0, 4), name).toBe('RIFF')
      expect(file.readUInt32LE(4) + 8, name).toBe(file.byteLength)
      expect(file.toString('ascii', 8, 16), name).toBe('WEBPVP8X')
      // Extended WebP flags carry alpha in bit 4 and animation in bit 1.
      expect(file[20] & 0x12, name).toBe(0x10)
      const width = 1 + file.readUIntLE(24, 3)
      const height = 1 + file.readUIntLE(27, 3)
      if (name.endsWith('-thumb.webp')) {
        expect([width, height], name).toEqual([160, 160])
      } else {
        expect(height, name).toBeGreaterThanOrEqual(640)
        expect(height, name).toBeGreaterThan(width)
      }
      unique.add(createHash('sha256').update(file).digest('hex'))
    }
    expect(unique.size).toBe(names.length)
  })
})
