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
 * depends on the number of scenes, not on the area. At the reference length
 * a request costs exactly the Tabla 10 price; the notebook test
 * (2019-01-01..2026-10-15, 7.79 years) rounds to the same price.
 */
export const REFERENCE_YEARS = 8
export const PERIOD_FACTOR_MIN = 0.5
export const PERIOD_FACTOR_MAX = 1.5
/** Historical tasks need at least two dry seasons to compare. */
export const MIN_HISTORICAL_YEARS = 1

/** Radar passes per year on the best relative orbit: 316 in the 7.79-year notebook test. */
export const RADAR_PASSES_PER_YEAR = 316 / 7.79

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
    baseEffort: 5,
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
    label: 'Inundaciones (radar)',
    products: ['INUND'],
    group: 'historica',
    baseEffort: 30,
    scalesWithPeriod: true,
  },
  opticalSeasons: {
    label: 'Aluviones e incendios',
    products: ['ALUV', 'INCEN'],
    group: 'historica',
    baseEffort: 20,
    scalesWithPeriod: true,
  },
  climateHistory: {
    label: 'Clima histórico 1981 a hoy',
    products: ['CLIMA_HIST'],
    group: 'historica',
    // Always 1981 to date, whatever period is asked.
    baseEffort: 5,
    scalesWithPeriod: false,
  },
}

interface ServiceDefinition {
  label: string
  /** What the person gets, in their words. */
  description: string
  tasks: TaskId[]
  /** Tabla 10 price at ≤ 25 km² and the reference period; kept to test the calibration. */
  catalogCredits: number
}

/** Tabla 10 services; the product split was confirmed by the author on 30-10-2026. */
export const SERVICES: Record<ServiceCode, ServiceDefinition> = {
  CLIMA: {
    label: 'Clima',
    description: 'Temperatura y lluvia del período, y el clima histórico: normal 1991–2020, extremos y tendencia.',
    tasks: ['climateSeries', 'climateHistory'],
    catalogCredits: 10,
  },
  TERRENO: {
    label: 'Terreno',
    description: 'Elevación, pendiente y cobertura de suelo.',
    tasks: ['terrain'],
    catalogCredits: 20,
  },
  IMAGENES: {
    label: 'Imágenes satelitales y NDVI',
    description: 'La imagen Sentinel-2 más reciente en color real y el NDVI, con su fecha de captura.',
    tasks: ['opticalRecent'],
    catalogCredits: 30,
  },
  EVENTOS: {
    label: 'Eventos',
    description: 'Inundaciones, aluviones e incendios detectados por satélite en el período.',
    tasks: ['radarHistory', 'opticalSeasons'],
    catalogCredits: 50,
  },
  INFORME: {
    label: 'Informe completo',
    description: 'Todo lo anterior y el reporte PDF, por menos que la suma.',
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
  { id: 'x', name: 'Paquete x', credits: 100, monthly: false, priceClp: 13_000, segment: 'normal' },
  { id: '10x', name: 'Paquete 10x', credits: 1_000, monthly: false, priceClp: 130_000, segment: 'normal' },
  { id: '100x', name: 'Paquete 100x', credits: 10_000, monthly: false, priceClp: 1_300_000, segment: 'normal' },
  { id: 'plan-departamento', name: 'Plan Departamento', credits: 5_000, monthly: true, priceClp: 150_000, segment: 'academico' },
  { id: 'plan-laboratorio', name: 'Plan Laboratorio', credits: 1_000, monthly: true, priceClp: 30_000, segment: 'academico' },
  { id: 'plan-estudiante', name: 'Plan Estudiante', credits: 100, monthly: true, priceClp: 2_990, segment: 'academico' },
]

/** Package bought when an account is created (P1). */
export const SIGNUP_PACKAGE_ID = 'x'

/** An unpaid order is cancelled after this long. */
export const PAYMENT_ORDER_TTL_MINUTES = 15
