import type { CreditPackage, ProductCode, QueryGroup, ServiceCode, TaskId, UserType } from './types'

/**
 * Every pricing parameter lives in this file so the API can later read the
 * same values (or the `producto`/`tarea` tables) and the two never drift.
 * Values marked "Tabla N" come from the ES2 report and should not change
 * without the author's sign-off.
 */

/** Tabla 9: largest area each user type may query. */
export const AREA_LIMIT_KM2: Record<UserType, number> = { normal: 25, avanzado: 81 }

/** Tabla 10: above this area every task costs double (`factor_area` = 2). */
export const DOUBLE_PRICE_ABOVE_KM2 = 25

/**
 * Historical tasks scale with the years they scan, because their run time
 * depends on the number of scenes, not on the area (316 radar passes in the
 * 2019-01-01..2026-10-15 notebook test). The reference period is that test,
 * so a request like it costs exactly the Tabla 10 price.
 */
export const REFERENCE_PERIOD = { dateFrom: '2019-01-01', dateTo: '2026-10-15' } as const
export const PERIOD_FACTOR_MIN = 0.5
export const PERIOD_FACTOR_MAX = 1.5
/** Historical tasks need at least two dry seasons to compare. */
export const MIN_HISTORICAL_YEARS = 1

/** Radar passes on the best relative orbit during the reference period. */
export const REFERENCE_RADAR_PASSES = 316

interface TaskDefinition {
  label: string
  products: ProductCode[]
  group: QueryGroup
  /** Credits for this task at ≤ 25 km² and, if it scales, the reference period. */
  baseEffort: number
  scalesWithPeriod: boolean
}

/**
 * A task is work the worker runs once per query even when it yields several
 * products (one Sentinel-2 read gives IMG and NDVI), so shared work is never
 * billed twice. Base efforts add up to the Tabla 10 price of each service.
 */
export const TASKS: Record<TaskId, TaskDefinition> = {
  climateSeries: {
    label: 'Serie de temperatura y precipitación',
    products: ['TEMP', 'PRECIP'],
    group: 'rapida',
    baseEffort: 10,
    scalesWithPeriod: false,
  },
  terrain: {
    label: 'Elevación, pendiente y cobertura de suelo',
    products: ['DEM', 'COB'],
    group: 'rapida',
    baseEffort: 20,
    scalesWithPeriod: false,
  },
  opticalRecent: {
    label: 'Imagen Sentinel-2 y NDVI',
    products: ['IMG', 'NDVI'],
    group: 'rapida',
    baseEffort: 30,
    scalesWithPeriod: false,
  },
  radarHistory: {
    label: 'Inundaciones (radar Sentinel-1)',
    products: ['INUND'],
    group: 'historica',
    baseEffort: 25,
    scalesWithPeriod: true,
  },
  opticalSeasons: {
    label: 'Aluviones e incendios (temporadas secas Sentinel-2)',
    products: ['ALUV', 'INCEN'],
    group: 'historica',
    baseEffort: 15,
    scalesWithPeriod: true,
  },
  climateHistory: {
    label: 'Clima histórico (normal 1991–2020, extremos y tendencia)',
    products: ['CLIMA_HIST'],
    group: 'historica',
    baseEffort: 10,
    scalesWithPeriod: false,
  },
}

interface ServiceDefinition {
  label: string
  tasks: TaskId[]
  /** Tabla 10 price at ≤ 25 km² and the reference period; kept to test the calibration. */
  catalogCredits: number
}

/**
 * Tabla 10 services. Which products belong to which service is a proposal
 * pending the author's confirmation (contexto/00-estado-y-decisiones.md, item 4).
 */
export const SERVICES: Record<ServiceCode, ServiceDefinition> = {
  CLIMA: { label: 'Clima', tasks: ['climateSeries'], catalogCredits: 10 },
  TERRENO: { label: 'Terreno', tasks: ['terrain'], catalogCredits: 20 },
  IMAGENES: { label: 'Imágenes Sentinel-2, NDVI y comparación', tasks: ['opticalRecent'], catalogCredits: 30 },
  EVENTOS: {
    label: 'Eventos (inundaciones, aluviones, incendios)',
    tasks: ['radarHistory', 'opticalSeasons', 'climateHistory'],
    catalogCredits: 50,
  },
  INFORME: {
    label: 'Informe completo',
    tasks: ['climateSeries', 'terrain', 'opticalRecent', 'radarHistory', 'opticalSeasons', 'climateHistory'],
    catalogCredits: 80,
  },
}

/**
 * The full report costs 80 instead of the 110 its services add up to
 * (Tabla 10). The discount is kept as a ratio so it also applies when area
 * or period change the effort. Integer parts avoid floating-point rounding.
 */
export const BUNDLE_PRICE_NUMERATOR = 80
export const BUNDLE_PRICE_DENOMINATOR = 110

/** Paquetes y planes from the ES2 report. */
export const CREDIT_PACKAGES: CreditPackage[] = [
  { id: 'x', name: 'Paquete x', credits: 100, monthly: false, priceClp: 13_000 },
  { id: '10x', name: 'Paquete 10x', credits: 1_000, monthly: false, priceClp: 130_000 },
  { id: '100x', name: 'Paquete 100x', credits: 10_000, monthly: false, priceClp: 1_300_000 },
  { id: 'plan-departamento', name: 'Plan Departamento', credits: 5_000, monthly: true, priceClp: 150_000 },
  { id: 'plan-laboratorio', name: 'Plan Laboratorio', credits: 1_000, monthly: true, priceClp: 30_000 },
  { id: 'plan-estudiante', name: 'Plan Estudiante', credits: 100, monthly: true, priceClp: 2_990 },
]

/** Package bought when an account is created (P1). */
export const SIGNUP_PACKAGE_ID = 'x'

/** An unpaid order is cancelled after this long. */
export const PAYMENT_ORDER_TTL_MINUTES = 15
