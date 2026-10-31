import { describe, expect, it } from 'vitest'
import { quoteRequest, validateRequest } from '../domain/effort'
import { formatDate, lastYears, todayIso, windowEnding, yearsBefore } from './dates'

describe('lastYears', () => {
  it('builds the last 8 years with both ends included', () => {
    expect(lastYears(8, '2026-10-30')).toEqual({ dateFrom: '2018-10-31', dateTo: '2026-10-30' })
  })

  it('keeps every preset at a round catalog price for Eventos', () => {
    const price = (years: number) =>
      quoteRequest({ areaKm2: 10, ...lastYears(years, '2026-10-30'), services: ['EVENTOS'] }).totalCredits
    expect(price(8)).toBe(50)
    expect(price(3)).toBe(25)
    expect(price(1)).toBe(25)
  })

  it('lets the last year count as the one year historical services need', () => {
    expect(validateRequest({ areaKm2: 10, ...lastYears(1, '2026-10-30'), services: ['EVENTOS'] }, 'normal')).toEqual([])
  })
})

describe('dates', () => {
  it('formats as DD-MM-AAAA', () => {
    expect(formatDate('2026-10-30')).toBe('30-10-2026')
  })

  it('uses the date in Chile, not UTC', () => {
    // 01:30 UTC on 31 Oct is still 30 Oct in Santiago.
    expect(todayIso(new Date('2026-10-31T01:30:00Z'))).toBe('2026-10-30')
  })

  it('shows a timestamp on its date in Chile', () => {
    expect(formatDate('2026-10-31T02:37:25.123+00:00')).toBe('30-10-2026')
    expect(formatDate('2026-10-31T12:00:00Z')).toBe('31-10-2026')
  })
})

describe('comparison windows', () => {
  it('goes back whole years', () => {
    expect(yearsBefore('2026-10-30', 3)).toBe('2023-10-30')
    expect(yearsBefore('2024-02-29', 1)).toBe('2023-02-28')
  })

  it('builds a window ending on a date, both ends included', () => {
    expect(windowEnding('2023-10-30', 60)).toEqual({ dateFrom: '2023-09-01', dateTo: '2023-10-30' })
  })
})
