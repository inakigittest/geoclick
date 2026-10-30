import { describe, expect, it } from 'vitest'
import { checkBalance, quoteRequest, validateRequest } from './effort'
import { SERVICES } from './pricing'
import type { QueryRequest, ServiceCode } from './types'

/** The last 8 years as the period presets build them (8 × 365.25 days, inclusive). */
const EIGHT_YEARS = { dateFrom: '2018-10-31', dateTo: '2026-10-30' }
const NOTEBOOK_TEST = { dateFrom: '2019-01-01', dateTo: '2026-10-15' }

const reference = (services: ServiceCode[], areaKm2 = 10): QueryRequest => ({
  areaKm2,
  ...EIGHT_YEARS,
  services,
})

describe('quoteRequest', () => {
  it.each(Object.keys(SERVICES) as ServiceCode[])(
    'charges the Tabla 10 price for %s at reference conditions',
    (service) => {
      expect(quoteRequest(reference([service])).totalCredits).toBe(SERVICES[service].catalogCredits)
    },
  )

  it('doubles every service between 25 and 81 km²', () => {
    for (const service of Object.keys(SERVICES) as ServiceCode[]) {
      expect(quoteRequest(reference([service], 60)).totalCredits).toBe(SERVICES[service].catalogCredits * 2)
    }
  })

  it('CP-15: Terreno on 60 km² costs 40 credits', () => {
    expect(quoteRequest(reference(['TERRENO'], 60)).totalCredits).toBe(40)
  })

  it('keeps exactly 25 km² at the single price', () => {
    expect(quoteRequest(reference(['TERRENO'], 25)).areaFactor).toBe(1)
  })

  it('does not bill a task twice when two services share it', () => {
    const quote = quoteRequest(reference(['INFORME', 'TERRENO']))
    expect(quote.lines.filter((line) => line.task === 'terrain')).toHaveLength(1)
    expect(quote.totalCredits).toBe(80)
  })

  it('charges the notebook test period the same Tabla 10 price', () => {
    expect(quoteRequest({ areaKm2: 10, ...NOTEBOOK_TEST, services: ['EVENTOS'] }).totalCredits).toBe(50)
  })

  it('scales historical tasks with the years scanned', () => {
    const twoYears = quoteRequest({ areaKm2: 10, dateFrom: '2024-01-01', dateTo: '2025-12-31', services: ['EVENTOS'] })
    const radar = twoYears.lines.find((line) => line.task === 'radarHistory')!
    expect(radar.periodFactor).toBe(0.5)
    expect(radar.credits).toBe(15)
    expect(twoYears.totalCredits).toBe(25)
  })

  it('keeps the historical climate fixed, since it always covers 1981 to date', () => {
    const twoYears = quoteRequest({ areaKm2: 10, dateFrom: '2024-01-01', dateTo: '2025-12-31', services: ['CLIMA'] })
    expect(twoYears.totalCredits).toBe(10)
    expect(twoYears.groups).toEqual(['rapida', 'historica'])
  })

  it('caps the period factor for very long periods', () => {
    const quote = quoteRequest({ areaKm2: 10, dateFrom: '2010-01-01', dateTo: '2026-01-01', services: ['EVENTOS'] })
    expect(quote.lines.find((line) => line.task === 'radarHistory')!.periodFactor).toBe(1.5)
  })

  it('leaves quick tasks unaffected by the period', () => {
    const short = quoteRequest({ areaKm2: 10, dateFrom: '2026-10-01', dateTo: '2026-10-15', services: ['IMAGENES'] })
    expect(short.totalCredits).toBe(30)
    expect(short.groups).toEqual(['rapida'])
  })

  it('estimates the radar passes of the notebook test', () => {
    const quote = quoteRequest({ areaKm2: 10, ...NOTEBOOK_TEST, services: ['EVENTOS'] })
    expect(quote.lines.find((line) => line.task === 'radarHistory')!.estimatedScenes).toBe(316)
  })
})

describe('validateRequest', () => {
  it('CP-04: offers the advanced user type to a normal user over 25 km²', () => {
    expect(validateRequest(reference(['TERRENO'], 30), 'normal')).toEqual([
      { code: 'area_excede_tipo', limitKm2: 25, upgradeTo: 'avanzado' },
    ])
  })

  it('accepts 30 km² for an advanced user', () => {
    expect(validateRequest(reference(['TERRENO'], 30), 'avanzado')).toEqual([])
  })

  it('rejects anything over 81 km²', () => {
    expect(validateRequest(reference(['TERRENO'], 90), 'avanzado')).toEqual([
      { code: 'area_excede_maximo', limitKm2: 81 },
    ])
  })

  it('needs at least one year for historical services', () => {
    const request: QueryRequest = { areaKm2: 10, dateFrom: '2026-01-01', dateTo: '2026-06-30', services: ['EVENTOS'] }
    expect(validateRequest(request, 'normal')).toEqual([{ code: 'periodo_corto', minYears: 1 }])
  })

  it('flags reversed dates and an empty selection', () => {
    const request: QueryRequest = { areaKm2: 10, dateFrom: '2026-02-01', dateTo: '2026-01-01', services: [] }
    expect(validateRequest(request, 'normal').map((issue) => issue.code)).toEqual(['sin_servicios', 'fechas_invalidas'])
  })
})

describe('checkBalance', () => {
  it('reports the remaining balance', () => {
    expect(checkBalance(40, 100)).toEqual({ ok: true, balanceAfter: 60 })
  })

  it('reports how many credits are missing', () => {
    expect(checkBalance(80, 50)).toEqual({ ok: false, reason: 'saldo_insuficiente', missingCredits: 30 })
  })

  it('CP-16: blocks once the monthly cap would be passed', () => {
    expect(checkBalance(20, 300, { cap: 200, usedThisMonth: 190 })).toEqual({
      ok: false,
      reason: 'tope_mensual',
      remainingThisMonth: 10,
    })
  })
})

describe('comparison (CU-05)', () => {
  const base: QueryRequest = { areaKm2: 10, ...EIGHT_YEARS, services: ['IMAGENES'] }

  it('is included in the Imágenes price', () => {
    const compared = quoteRequest({ ...base, compare: { dateFrom: '2023-09-01', dateTo: '2023-10-30' } })
    expect(compared.totalCredits).toBe(quoteRequest(base).totalCredits)
  })

  it('accepts an earlier window with images', () => {
    expect(validateRequest({ ...base, compare: { dateFrom: '2023-09-01', dateTo: '2023-10-30' } }, 'normal')).toEqual([])
  })

  it('needs the images service', () => {
    const request: QueryRequest = { ...base, services: ['TERRENO'], compare: { dateFrom: '2023-09-01', dateTo: '2023-10-30' } }
    expect(validateRequest(request, 'normal').map((i) => i.code)).toEqual(['comparacion_sin_imagenes'])
  })

  it('works with the full report too', () => {
    const request: QueryRequest = { ...base, services: ['INFORME'], compare: { dateFrom: '2023-09-01', dateTo: '2023-10-30' } }
    expect(validateRequest(request, 'normal')).toEqual([])
  })

  it('must look back from the main period', () => {
    const request: QueryRequest = { ...base, compare: { dateFrom: '2026-10-01', dateTo: '2026-10-30' } }
    expect(validateRequest(request, 'normal').map((i) => i.code)).toEqual(['comparacion_invalida'])
  })
})
