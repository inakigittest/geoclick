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
  /**
   * `consulta.comparar_desde/comparar_hasta` (CU-05): an earlier window whose
   * most recent clear scene is set against the main one. Included in the
   * Imágenes price (Tabla 10).
   */
  compare?: { dateFrom: IsoDate; dateTo: IsoDate }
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

/** `consulta_producto.estado` in the data model. */
export type ProductStatus = 'pendiente' | 'listo' | 'desde_cache' | 'no_disponible'

export type LegendId =
  | 'ndvi'
  | 'elevacion'
  | 'pendiente'
  | 'cobertura'
  | 'inundaciones'
  | 'hidrografia'
  | 'cicatrices'
  | 'quemas'
  | 'color_real'

/** A raster as Leaflet shows it: a PNG in EPSG:4326 and its bounds (contexto §3, risk 4). */
export interface RasterLayer {
  id: string
  name: string
  /** Signed Storage URL; the mock uses data URLs. */
  url: string
  /** [[south, west], [north, east]]. */
  bounds: [[number, number], [number, number]]
  legend: LegendId
  /** Data range, for legends whose scale follows the area (elevation). */
  range?: [number, number]
  /** Land cover classes present, so the legend lists only those. */
  classes?: number[]
}

export interface TerrainData {
  kind: 'terreno'
  elevationM: { min: number; median: number; max: number }
  slopeMedianDeg: number
  slopeClasses: { label: string; km2: number }[]
}

export interface CoverData {
  kind: 'cobertura'
  classes: { code: number; km2: number }[]
}

export interface MonthlySeries {
  kind: 'serie_mensual'
  unit: 'mm' | '°C'
  months: { month: string; value: number }[]
}

export interface ClimateHistoryData {
  kind: 'clima_historico'
  normalAnnualMm: number
  annualTrendMmPerDecade: number
  trendPValue: number
  /** Over 100 or under 2 years the notebook gives no figure ("> 100", "< 2"): the fit is extrapolated. */
  maxDaily: { mm: number; date: IsoDate; returnYears: number }
  returnPeriods: { years: number; mm: number }[]
  /** Temperature, when the provider has it (a station's rain-only record would not). */
  meanTempC?: number
  tempTrendCPerDecade?: number
  frostDaysPerYear?: number
}

export interface FloodData {
  kind: 'inundaciones'
  radarPasses: number
  events: { date: IsoDate; km2: number; heightAboveRiverM: number }[]
}

export interface SeasonData {
  kind: 'temporadas'
  seasons: { from: number; to: number; ha: number }[]
}

/** NDVI of the two compared scenes, over the area (CU-05). */
export interface NdviChangeData {
  kind: 'comparacion_ndvi'
  before: { date: IsoDate; mean: number }
  after: { date: IsoDate; mean: number }
  /** Land whose NDVI fell or rose by more than 0.1. */
  lossKm2: number
  gainKm2: number
  /** Land in the area; water is left out of the comparison. */
  areaKm2: number
}

export type ProductData = TerrainData | CoverData | MonthlySeries | ClimateHistoryData | FloodData | SeasonData | NdviChangeData

/** `consulta_producto` with its `resultado`. */
export interface ProductResult {
  product: ProductCode
  task: TaskId
  status: ProductStatus
  /** `resultado.fecha_dato`: capture date, or the end of the period it covers. */
  dataDate?: IsoDate
  source?: string
  resolutionM?: number
  layers?: RasterLayer[]
  data?: ProductData
  /** Why a product could not be delivered. */
  message?: string
  /** The earlier scene, when the query asked for a comparison. */
  comparison?: { dataDate: IsoDate; layers: RasterLayer[] }
  /** Files to download (GeoTIFF in the area's UTM, CSV), signed for an hour (step 6.3). */
  files?: { name: string; url: string }[]
  /** Until when its maps and files exist: they are kept 24 hours, its figures for good (step 6.6). */
  filesUntil?: string
  /** Its maps and files are gone; its figures remain. */
  expired?: true
}

/** `consulta` in the data model, as the API returns it. */
export interface Query {
  id: string
  request: QueryRequest
  /** GeoJSON (RFC 7946) polygon of the area. */
  area: Polygon
  status: QueryStatus
  /** The price reserved when the query was accepted, task by task. */
  quote: Quote
  /** Credits reserved when the query was accepted. */
  reservedCredits: number
  /** Credits finally charged, once settled; only delivered products count. */
  chargedCredits: number | null
  products: ProductResult[]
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
  /** On an organisation's pool: the member an assignment went to. */
  profileId?: string
  createdAt: string
}

/** Who a package is for: the general price, or the academic plans (step 8.4). */
export type PriceSegment = 'normal' | 'academico'

export interface CreditPackage {
  id: string
  name: string
  credits: number
  monthly: boolean
  priceClp: number
  segment: PriceSegment
}

export type PaymentGateway = 'flow' | 'khipu'
export type PaymentMode = 'simulado' | 'sandbox' | 'produccion'
export type PaymentOrderStatus = 'pendiente' | 'pagada' | 'rechazada' | 'anulada'

export interface PaymentOrder {
  id: string
  /** `alta`: the package x that activates a new account (P1); `recarga`: a top-up (CU-15). */
  purpose: 'alta' | 'recarga'
  /** Whose credits grow: the account's own, or its organisation's pool (CU-19). */
  beneficiary: 'cuenta' | 'organizacion'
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

// --- Organisations (CU-19) -------------------------------------------------

/** A person in an organisation, as its administrator sees them. */
export interface Member {
  id: string
  name: string
  email: string
  userType: UserType
  role: Role
  /** Credits the member may spend per month; null means no cap. */
  monthlyCap: number | null
  creditsThisMonth: number
  balance: number
}

/** `organizacion` with its members and the movements of its pool. */
export interface OrganizationView {
  id: string
  name: string
  rut: string
  /** `organizacion.saldo_creditos`: bought, not yet assigned. */
  poolCredits: number
  members: Member[]
  movements: CreditMovement[]
}

// --- Catalog (CU-09) --------------------------------------------------------

export type ProviderStatus = 'operativo' | 'degradado' | 'no_disponible'

/** `proveedor`, with its circuit breaker (Tabla 33). */
export interface Provider {
  id: string
  name: string
  status: ProviderStatus
  consecutiveFailures: number
  /** While set and in the future, the provider is skipped. */
  blockedUntil: string | null
  /** `integrado`: the worker has its own adapter; `stac`: a Sentinel-2 L2A catalog added from Catálogo (step 9.3). */
  kind: 'integrado' | 'stac'
  url: string | null
  /** The STAC collection the worker searches; null for an integrated provider. */
  collection: string | null
}

/** A STAC catalog to try or add as the backup of the recent image and NDVI (step 9.3). */
export interface StacProviderInput {
  url: string
  collection: string
}

/** What trying a STAC catalog found: what it has, or why it cannot be a backup. */
export type StacProbe =
  | { ok: true; scenes: number; lastScene: string; bands: Record<string, string>; filesHost: string; ms: number }
  | { ok: false; problem: string }

/** `producto`: who supplies it, who backs it up, and whether it is offered. */
export interface CatalogProduct {
  code: ProductCode
  providerId: string
  backupProviderId: string | null
  active: boolean
}

// --- Support (CU-08, P3) ----------------------------------------------------

export type IncidentStatus = 'abierta' | 'en_curso' | 'resuelta' | 'cerrada'
export type IncidentPriority = 'P1' | 'P2' | 'P3' | 'P4'

/** `incidencia`. */
export interface Incident {
  id: string
  queryId: string | null
  origin: 'usuario' | 'monitoreo'
  /** Set by support when it classifies the incident. */
  priority: IncidentPriority | null
  status: IncidentStatus
  description: string
  /** What support answered. */
  response: string | null
  createdAt: string
  respondedAt: string | null
  closedAt: string | null
}

/** `perfil.estado`: pending until package x is paid; the admin suspends and reactivates active accounts (step 8.2). */
export type AccountStatus = 'pendiente_pago' | 'activa' | 'suspendida'

/** An account as the admin sees it in Cuentas (step 8.2). */
export interface AccountSummary {
  id: string
  name: string
  email: string
  accountType: AccountType
  userType: UserType
  role: Role
  status: AccountStatus
  balance: number
  organization: string | null
  createdAt: string
  queries: number
  lastQueryAt: string | null
  /** The reason and date of its last suspension or reactivation. */
  lastChange: { reason: string; at: string } | null
}

/** An incident as support sees it: with who reported it (none for monitoring). */
export interface TriagedIncident extends Incident {
  reporter: { name: string; email: string } | null
}

// --- Platform statistics (CU-10) --------------------------------------------

export type KpiId = 'K1' | 'K2' | 'K3' | 'K4' | 'K5' | 'K6' | 'K7' | 'K8' | 'K9'

export interface KpiResult {
  id: KpiId
  label: string
  /** The measured value in words, or a dash when there is nothing to measure yet. */
  value: string
  target: string
  /** null when the KPI is measured outside the platform or has no data yet. */
  met: boolean | null
  detail: string
  /** Measured outside the platform (UptimeRobot, the beta): K2, K5, K6. */
  external?: true
}

/** A paid order, for the earnings (step 8.4). Only `produccion` is real money; the other modes are test payments. */
export interface PaidOrder {
  id: string
  paidAt: string
  packageId: string
  credits: number
  amountClp: number
  mode: PaymentMode
}

/** A settled query and what it kept from each package's lots (step 8.3), in credits and pesos. */
export interface ChargedQuery {
  query: Query
  /** `real`: from a lot bought with real money (see `PaidOrder.mode`). */
  charges: { packageId: string | null; real: boolean; credits: number; pesos: number }[]
}

/** CU-10, step 8.4: what the earnings are computed from. */
export interface EarningsData {
  orders: PaidOrder[]
  queries: ChargedQuery[]
}

export interface PlatformStats {
  queries: number
  accounts: number
  creditsCharged: number
  kpis: KpiResult[]
}
