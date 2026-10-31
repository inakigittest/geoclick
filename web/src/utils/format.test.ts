import { describe, expect, it } from 'vitest'
import { formatQueryId } from './format'

describe('formatQueryId', () => {
  it('shortens a UUID to its first 8 characters and leaves sample ids as they are', () => {
    expect(formatQueryId('c76a34a1-4cde-4e2e-bc9f-26acc9df6343')).toBe('c76a34a1')
    expect(formatQueryId('q-0011')).toBe('q-0011')
  })
})
