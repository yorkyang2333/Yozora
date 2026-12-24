import type { Scene } from '@yozora/contracts'
import { portraitViews, portraitUrl, portraitThumbUrls, type PortraitId } from '../portraits'
export interface Info {
  revision: string
  scene: Scene
  bytes: number
  key: string
}
const prefix = 'yozora.offline.'
const marker = '/.yozora-complete'
export function supported() {
  return isSecureContext && 'caches' in window && 'serviceWorker' in navigator
}
export async function savedPacks() {
  const packs: Info[] = []
  if (!supported()) return packs
  for (const key of await caches.keys()) {
    if (!key.startsWith(prefix)) continue
    const found = await (await caches.open(key)).match(marker)
    if (found) packs.push(await found.json())
  }
  return packs
}
export async function install(
  scene: Scene,
  assets: Record<string, string> = {},
  sound = true,
  person?: { id: PortraitId; custom: boolean },
) {
  if (!supported()) throw Error('offline')
  const res = await fetch('/offline.json', { cache: 'no-store' })
  if (!res.ok) throw Error('manifest')
  const { revision, files } = (await res.json()) as { revision: string; files: string[] }
  const key = prefix + scene + '.' + Date.now()
  const names = [
    scene,
    scene + '-mobile',
    'map',
    scene + '-day',
    scene + '-day-mobile',
    ...(person?.custom ? [scene === 'winter' ? 'girl' : 'girl-coast'] : []),
  ]
  const urls = new Set([
    '/',
    ...files,
    ...portraitThumbUrls,
    ...portraitViews.map((view) => portraitUrl(person?.id ?? 'kimi', view)),
    '/portraits/NOTICE.md',
    '/LIQUID-GLASS-LICENSE.txt',
    '/manifest.webmanifest',
    '/icon.svg',
    '/icon-192.png',
    '/icon-512.png',
    '/offline.json',
    ...names.map((n) => '/art/' + n + '.webp'),
  ])
  if (sound) {
    names.push('music')
    for (const name of [scene, 'tick', 'firework', 'train', 'bell']) urls.add('/sounds/' + name + '.mp3')
  }
  for (const name of names) {
    const path = assets[name]
    if (path?.startsWith('/uploads/') && !path.includes('..')) urls.add(path)
  }
  const cache = await caches.open(key)
  let bytes = 0
  try {
    for (const url of urls) {
      if (new URL(url, location.origin).origin !== location.origin) throw Error('origin')
      const file = await fetch(url, { cache: 'no-store', redirect: 'error' })
      if (!file.ok) throw Error('missing')
      bytes += (await file.clone().arrayBuffer()).byteLength
      await cache.put(url, file)
    }
    await navigator.serviceWorker.register('/sw.js', { scope: '/' })
    await navigator.serviceWorker.ready
    const info: Info = { scene, revision, bytes, key }
    await cache.put(marker, Response.json(info))
    for (const old of await savedPacks())
      if (old.scene === scene && old.key !== key) await caches.delete(old.key)
    return info
  } catch (err) {
    await caches.delete(key)
    throw err
  }
}
export async function remove(info: Info) {
  if (info.key.startsWith(prefix)) await caches.delete(info.key)
  if (!(await savedPacks()).length) {
    const reg = await navigator.serviceWorker.getRegistration('/')
    if (reg?.active?.scriptURL === location.origin + '/sw.js') await reg.unregister()
  }
}
