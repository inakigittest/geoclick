import type { IsoDate } from '../domain/types'

/** Today's calendar date in Chile, as `YYYY-MM-DD`. */
export function todayIso(now = new Date()): IsoDate {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(now)
}

/** The last `years` years up to `today`, both ends included (8 → 2018-10-31..2026-10-30). */
export function lastYears(years: number, today: IsoDate): { dateFrom: IsoDate; dateTo: IsoDate } {
  const start = new Date(`${today}T00:00:00Z`)
  start.setUTCFullYear(start.getUTCFullYear() - years)
  start.setUTCDate(start.getUTCDate() + 1)
  return { dateFrom: start.toISOString().slice(0, 10), dateTo: today }
}

/**
 * `2026-10-30` → `30-10-2026`. A timestamp shows its date in Chile:
 * `2026-10-31T01:30:00Z` is still the 30th there.
 */
export function formatDate(date: IsoDate): string {
  const calendar = date.length > 10 ? todayIso(new Date(date)) : date
  const [year, month, day] = calendar.split('-')
  return `${day}-${month}-${year}`
}

/** The same calendar date `years` earlier (29 February falls back to the 28th). */
export function yearsBefore(date: IsoDate, years: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`)
  const month = d.getUTCMonth()
  d.setUTCFullYear(d.getUTCFullYear() - years)
  if (d.getUTCMonth() !== month) d.setUTCDate(0)
  return d.toISOString().slice(0, 10)
}

/** A window of `days` days, both ends included, that ends on `date`. */
export function windowEnding(date: IsoDate, days: number): { dateFrom: IsoDate; dateTo: IsoDate } {
  const start = new Date(`${date}T00:00:00Z`)
  start.setUTCDate(start.getUTCDate() - (days - 1))
  return { dateFrom: start.toISOString().slice(0, 10), dateTo: date }
}
