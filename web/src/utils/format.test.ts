import { describe, expect, it } from 'vitest'
import { formatQueryId, formatReturnPeriod } from './format'

describe('formatQueryId', () => {
  it('shortens a UUID to its first 8 characters and leaves sample ids as they are', () => {
    expect(formatQueryId('c76a34a1-4cde-4e2e-bc9f-26acc9df6343')).toBe('c76a34a1')
    expect(formatQueryId('q-0011')).toBe('q-0011')
  })
})

describe('formatReturnPeriod', () => {
  it('gives no figure beyond the fitted 2 to 100 years, as the reports', () => {
    expect(formatReturnPeriod(26)).toBe('26 años')
    expect(formatReturnPeriod(141)).toBe('más de 100 años')
    expect(formatReturnPeriod(1)).toBe('menos de 2 años')
  })
})
