import { describe, expect, it } from 'vitest'
import { normalizeRut } from './rut'

describe('normalizeRut', () => {
  it.each([
    ['12.345.678-5', '12.345.678-5'],
    ['123456785', '12.345.678-5'],
    ['11111111-1', '11.111.111-1'],
    ['10.000.013-k', '10.000.013-K'],
    ['7.000.000-8', '7.000.000-8'],
  ])('accepts %s as %s', (input, canonical) => {
    expect(normalizeRut(input)).toBe(canonical)
  })

  it.each(['12.345.678-4', '12345', 'abc', '', '123.456.789-0'])('rejects %s', (input) => {
    expect(normalizeRut(input)).toBeNull()
  })
})
