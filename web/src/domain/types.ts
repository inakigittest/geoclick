import type { Polygon } from 'geojson'

/**
 * Domain types for queries, credits and payments. String literals follow the
 * ES2 report's data model (Anexo A) so they map 1:1 to the Supabase tables and
 * to the API contract once those exist.
 */

export type UserType = 'normal' | 'avanzado'
export type AccountType = 'persona' | 'organizacion'
export type Role = 'usuario' | 'admin_org' | 'admin'

/** `perfil` in the data model. */
export interface Profile {
  id: string
  name: string
  email: string
  accountType: AccountType
  userType: UserType
  role: Role
  organizationName?: string
  /** Set by the organisation admin; absent for people. */
  monthlyCap?: number
  creditsThisMonth: number
}

/** `producto.codigo` in the data model. */
export type ProductCode =
  | 'IMG'
  | 'NDVI'
  | 'DEM'
  | 'COB'
  | 'TEMP'
  | 'PRECIP'
  | 'INUND'
  | 'ALUV'
  | 'INCEN'
  | 'CLIMA_HIST'

/** The services a user picks, as priced in Tabla 10. */
export type ServiceCode = 'CLIMA' | 'TERRENO' | 'IMAGENES' | 'EVENTOS' | 'INFORME'

/** Quick queries answer in seconds; historical ones run in the background. */
export type QueryGroup = 'rapida' | 'historica'

export type TaskId =
  | 'climateSeries'
  | 'terrain'
  | 'opticalRecent'
  | 'radarHistory'
  | 'opticalSeasons'
  | 'climateHistory'

/** ISO calendar date, `YYYY-MM-DD`. */
export type IsoDate = string

export interface QueryRequest {
  areaKm2: number
  dateFrom: IsoDate
  dateTo: IsoDate
  services: ServiceCode[]
}

export interface QuoteLine {
  task: TaskId
  label: string
  products: ProductCode[]
  group: QueryGroup
  baseEffort: number
  areaFactor: 1 | 2
  periodFactor: number
  /** Effort after factors, before rounding. */
  effort: number
  credits: number
  /** Radar passes the task is expected to read; only for radarHistory. */
  estimatedScenes?: number
}

export interface Quote {
  areaKm2: number
  areaFactor: 1 | 2
  periodYears: number
  lines: QuoteLine[]
  /** Sum of the lines' credits. */
  subtotalCredits: number
  /** Credits taken off when the full report bundles every service. */
  bundleDiscountCredits: number
  totalCredits: number
  groups: QueryGroup[]
  /** The client-side quote is a preview; the API's quote is the one reserved. */
  isEstimate: boolean
}

/** `consulta.estado` in the data model. */
export type QueryStatus = 'pendiente' | 'procesando' | 'completada' | 'parcial' | 'fallida'

/** `consulta` in the data model, as the API returns it. */
export interface Query {
  id: string
  request: QueryRequest
  /** GeoJSON (RFC 7946) polygon of the area. */
  area: Polygon
  status: QueryStatus
  /** Credits reserved when the query was accepted. */
  reservedCredits: number
  /** Credits finally charged, once settled; only delivered products count. */
  chargedCredits: number | null
  createdAt: string
  finishedAt: string | null
}

export type CreditMovementType = 'compra' | 'asignacion' | 'consumo' | 'devolucion'

export interface CreditMovement {
  id: string
  type: CreditMovementType
  /** Positive adds to the balance, negative takes from it. */
  credits: number
  packageId?: string
  queryId?: string
  paymentReference?: string
  createdAt: string
}

export interface CreditPackage {
  id: string
  name: string
  credits: number
  monthly: boolean
  priceClp: number
}

export type PaymentGateway = 'flow' | 'khipu'
export type PaymentMode = 'simulado' | 'sandbox' | 'produccion'
export type PaymentOrderStatus = 'pendiente' | 'pagada' | 'rechazada' | 'anulada'

export interface PaymentOrder {
  id: string
  packageId: string
  credits: number
  amountClp: number
  gateway: PaymentGateway
  mode: PaymentMode
  status: PaymentOrderStatus
  /** Where the browser goes to pay: the gateway's page, or the in-app simulator. */
  paymentUrl: string
  createdAt: string
  expiresAt: string
}
