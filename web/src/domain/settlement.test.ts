import { describe, expect, it } from 'vitest'
import { quoteRequest } from './effort'
import { niceTicks, rampColor } from './legends'
import { settle } from './settlement'

const EIGHT_YEARS = { dateFrom: '2018-10-31', dateTo: '2026-10-30' }

describe('settle', () => {
  it('charges everything when everything is delivered', () => {
    const quote = quoteRequest({ areaKm2: 10, ...EIGHT_YEARS, services: ['TERRENO', 'IMAGENES'] })
    expect(settle(quote, [])).toEqual({ chargedCredits: 50, refundedCredits: 0 })
  })

  it('gives back the credits of the task that failed', () => {
    const quote = quoteRequest({ areaKm2: 10, ...EIGHT_YEARS, services: ['TERRENO', 'IMAGENES'] })
    expect(settle(quote, ['opticalRecent'])).toEqual({ chargedCredits: 20, refundedCredits: 30 })
  })

  it('gives back the discounted share under the full report', () => {
    // 30 of 110 credits fail; the report cost 80, so 30 × 80 / 110 = 21.8 → 21 back.
    const quote = quoteRequest({ areaKm2: 10, ...EIGHT_YEARS, services: ['INFORME'] })
    expect(settle(quote, ['opticalRecent'])).toEqual({ chargedCredits: 59, refundedCredits: 21 })
  })

  it('gives everything back when nothing is delivered', () => {
    const quote = quoteRequest({ areaKm2: 10, ...EIGHT_YEARS, services: ['INFORME'] })
    const allTasks = quote.lines.map((line) => line.task)
    expect(settle(quote, allTasks)).toEqual({ chargedCredits: 0, refundedCredits: 80 })
  })
})

describe('legends', () => {
  it('runs the NDVI ramp from brown to green', () => {
    const brbg = ['#543005', '#f5f5f5', '#003c30']
    expect(rampColor(brbg, 0)).toEqual([0x54, 0x30, 0x05])
    expect(rampColor(brbg, 1)).toEqual([0x00, 0x3c, 0x30])
    expect(rampColor(brbg, 0.5)).toEqual([0xf5, 0xf5, 0xf5])
  })

  it('picks round ticks inside the data range', () => {
    expect(niceTicks(0, 184)).toEqual([0, 50, 100, 150])
    expect(niceTicks(802, 2838)).toEqual([1000, 1500, 2000, 2500])
  })
})
