/** Static views only. Asset credits and terms are in public/portraits/NOTICE.md. */
export const portraitIds = [
  'deepseek',
  'gpt',
  'claude',
  'grok',
  'kimi',
  'gemini',
  'glm',
  'qwen',
  'minimax',
  'seed',
  'llama',
  'mistral',
  'hunyuan',
  'mimo',
  'doubao',
] as const

export const portraitViews = ['front', 'side', 'back'] as const
export type PortraitId = (typeof portraitIds)[number]
export type PortraitView = (typeof portraitViews)[number]

export function isPortraitId(value: unknown): value is PortraitId {
  return portraitIds.some((id) => value === id)
}

export function isPortraitView(value: unknown): value is PortraitView {
  return portraitViews.some((view) => value === view)
}

export function portraitUrl(id: PortraitId, view: PortraitView = 'front'): string {
  return `/portraits/${id}-${view}.webp`
}

export const portraitUrls = portraitIds.flatMap((id) => portraitViews.map((view) => portraitUrl(id, view)))

export function portraitThumbUrl(id: PortraitId): string {
  return `/portraits/${id}-thumb.webp`
}

export const portraitThumbUrls = portraitIds.map(portraitThumbUrl)
