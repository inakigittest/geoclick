import { describe, expect, it } from 'vitest'
import { LEGENDS, legendFor } from './legends'

describe('legendFor', () => {
  it('gives the legend of a known layer', () => {
    expect(legendFor('hidrografia', 'Cauces')).toBe(LEGENDS.hidrografia)
  })

  it('gives a plain legend for a layer a newer worker brings', () => {
    // Seen on 01-11-2026: a page open across an update met «hidrografia» and went blank.
    expect(legendFor('capa_nueva', 'Capa nueva')).toEqual({ kind: 'none', title: 'Capa nueva' })
  })
})
