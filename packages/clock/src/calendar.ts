import type { EventConfig } from '@yozora/contracts'

const DAY = 86_400_000
const calendars = new Map<string, Intl.DateTimeFormat>()
const years = new Map<string, { year: number; start: number; next: number }>()

function calendar(zone: string) {
  let formatter = calendars.get(zone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    if (calendars.size > 64) calendars.clear()
    calendars.set(zone, formatter)
  }
  return formatter
}

/** Interpret the zone's wall fields as UTC so callers can compare different offsets. */
function wallFields(date: number, zone: string) {
  const parts: Record<string, number> = {}
  for (const { type, value } of calendar(zone).formatToParts(date)) {
    if (type !== 'literal') parts[type] = Number(value)
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
}

export function wallDateTime(date: number, zone: string): string {
  return new Date(wallFields(date, zone)).toISOString().slice(0, 19)
}

export function offsetString(offsetMs: number): string {
  const minutes = Math.abs(Math.round(offsetMs / 60000))
  return (
    (offsetMs < 0 ? '-' : '+') +
    String(Math.floor(minutes / 60)).padStart(2, '0') +
    ':' +
    String(minutes % 60).padStart(2, '0')
  )
}

/** Return no choice for a DST gap, and both offsets for an overlap. Never let the host zone guess. */
export function localChoices(local: string, zone: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(local)) return []
  const wall = Date.parse(local + 'Z')
  if (!Number.isFinite(wall) || !new Date(wall).toISOString().startsWith(local)) return []
  const offsets = new Set([-DAY * 2, -DAY, 0, DAY, DAY * 2].map((d) => wallFields(wall + d, zone) - wall - d))
  return [...offsets]
    .map((offset) => ({ offset: offsetString(offset), targetMs: wall - offset }))
    .filter((choice) => wallFields(choice.targetMs, zone) === wall)
    .sort((a, b) => a.targetMs - b.targetMs)
}

function newYear(year: number, zone: string) {
  const jan = String(year).padStart(4, '0') + '-01-01T00:00'
  const choices = localChoices(jan, zone)
  if (choices.length) return choices[0].targetMs
  // Historically a few zones advanced their clocks at midnight on 1 January.
  let low = Date.UTC(year, 0, 1) - DAY,
    high = low + 2 * DAY
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2)
    if (wallFields(mid, zone) >= Date.UTC(year, 0, 1)) high = mid
    else low = mid
  }
  return high
}

function yearBounds(now: number, zone: string, fixed = false) {
  const key = fixed ? 'target:' + zone : zone
  let entry = years.get(key)
  if (!entry || now < entry.start || now >= entry.next) {
    const year = new Date(wallFields(now, zone)).getUTCFullYear()
    entry = { year, start: newYear(year, zone), next: newYear(year + 1, zone) }
    if (years.size > 64) years.clear()
    years.set(key, entry)
  }
  return entry
}

export interface ClockSnapshot {
  now: number
  targetMs: number
  eventKey: string
  year: number
  t: number
  zone: string
  yearProgress: number
  remainingSeconds: number
  days: number
  hours: number
  minutes: number
  seconds: number
  groups: 0 | 1 | 2 | 3 | 4
  ended: boolean
}

/** The first displayed field can show 24, 60 or 60 just below a boundary because remaining seconds round up. */
export function snapshot(now: number, event: EventConfig, zone = event.zone): ClockSnapshot {
  if (!Number.isFinite(now)) throw new RangeError('Invalid clock')
  const bounds = yearBounds(now, zone)
  const celebrate = now - bounds.start < DAY
  const fixed = event.mode === 'fixed'
  const targetMs = fixed ? event.targetMs : celebrate ? bounds.start : bounds.next
  if (targetMs === undefined || !Number.isSafeInteger(targetMs)) throw new RangeError('Invalid event target')
  const year = fixed ? yearBounds(targetMs, event.zone, true).year : bounds.year + (celebrate ? 0 : 1)
  const t = now - targetMs
  const remainingSeconds = Math.max(0, Math.ceil(-t / 1000))
  const groups = t >= 0 ? 0 : t <= -DAY ? 4 : t <= -3600000 ? 3 : t <= -60000 ? 2 : 1
  const wholeHours = Math.floor(remainingSeconds / 3600)
  const wholeMinutes = Math.floor(remainingSeconds / 60)
  return {
    now,
    targetMs,
    eventKey: event.id + '@' + targetMs,
    year,
    t,
    zone,
    yearProgress: (now - bounds.start) / (bounds.next - bounds.start),
    remainingSeconds,
    days: Math.floor(remainingSeconds / 86400),
    hours: groups === 3 ? wholeHours : wholeHours % 24,
    minutes: groups === 2 ? wholeMinutes : wholeMinutes % 60,
    seconds: groups === 1 ? remainingSeconds : remainingSeconds % 60,
    groups,
    ended: fixed && t >= DAY,
  }
}
