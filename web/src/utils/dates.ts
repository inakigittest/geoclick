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

/** `2026-10-30` → `30-10-2026`. */
export function formatDate(date: IsoDate): string {
  const [year, month, day] = date.slice(0, 10).split('-')
  return `${day}-${month}-${year}`
}
