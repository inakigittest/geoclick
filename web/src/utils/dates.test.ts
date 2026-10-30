import { describe, expect, it } from 'vitest'
import { quoteRequest, validateRequest } from '../domain/effort'
import { formatDate, lastYears, todayIso } from './dates'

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
})
