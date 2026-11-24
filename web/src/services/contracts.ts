import type { Polygon } from 'geojson'
import type { AreaIssue } from '../domain/areaValidation'
import type { BalanceCheck, RequestIssue } from '../domain/effort'
import type { PaymentModes } from '../domain/paymentModes'
import type { SignUpInput, SignUpIssue } from '../domain/signup'
import type {
  AccountSummary,
  CatalogProduct,
  CreditMovement,
  CreditPackage,
  EarningsData,
  Incident,
  IncidentPriority,
  OrganizationView,
  PaymentOrder,
  PlatformStats,
  ProductCode,
  Profile,
  Provider,
  StacProbe,
  StacProviderInput,
  Query,
  QueryRequest,
  Role,
  TriagedIncident,
  UserType,
} from '../domain/types'

/**
 * What the screens depend on. The mock implementations live in `mock/` and the
 * Supabase/API ones will sit beside them, so pages never change when the
 * backend arrives. Names follow Tabla 38 of the ES2 report (IConsultaAPI,
 * IAuth, IEventos, IAlmacén); payments and credits are split out of
 * IConsultaAPI so the gateway can change on its own.
 */

/** `sin_permiso`: signed in, but the role may not do this (CP-11); the real barrier is RLS. */
export type AuthFailure = 'credenciales_invalidas' | 'correo_sin_confirmar' | 'cuenta_pendiente' | 'cuenta_suspendida' | 'sin_sesion' | 'sin_permiso'

export class AuthError extends Error {
  readonly reason: AuthFailure
  constructor(reason: AuthFailure) {
    super(`Autenticación: ${reason}`)
    this.reason = reason
  }
}

export class SignUpRejectedError extends Error {
  readonly issues: SignUpIssue[]
  constructor(issues: SignUpIssue[]) {
    super('Registro rechazado')
    this.issues = issues
  }
}

/**
 * IAuth: Supabase Auth plus the `perfil` row. P1: `signUp` creates the
 * account pending payment and opens the order for package x; the account
 * is activated, and the session opened, only when the gateway confirms.
 */
/** Sign-up goes on to pay package x, or waits for the e-mail to be confirmed (Supabase's «Confirm email»). */
export type SignUpOutcome = { order: PaymentOrder } | { checkEmail: true }

export interface AuthApi {
  /** The signed-in profile, or null. */
  getSession(): Promise<Profile | null>
  signIn(email: string, password: string): Promise<Profile>
  /** The order for package x, or, when the e-mail must be confirmed first, a request to check the inbox. */
  signUp(input: SignUpInput): Promise<SignUpOutcome>
  signOut(): Promise<void>
  /** The signed-in profile; fails without a session. */
  getProfile(): Promise<Profile>
  /** Normal (25 km²) or advanced (81 km², double price over 25 km²); CU-12, offered by CP-04. */
  setUserType(userType: UserType): Promise<Profile>
  /** Sends a link to choose a new password; the same answer whether the address has an account or not. */
  requestPasswordReset(email: string): Promise<void>
  /** Whether the page was opened from a valid e-mail link (reset or confirmation), or, with sample data, after asking for one. */
  hasLinkSession(): Promise<boolean>
  /** An account in session (from the confirmation link or a sign-in) that has not paid package x yet: a new order
   * for it. Null when there is none. */
  continueSignUp(): Promise<{ order: PaymentOrder } | null>
  /** Sends the confirmation link again. */
  resendConfirmation(email: string): Promise<void>
  /** The new password of the account the reset link opened; the session is then closed. */
  updatePassword(password: string): Promise<void>
}

export interface NewQuery {
  area: Polygon
  request: QueryRequest
}

/** Why the API turned a query down; the screen shows each in words. */
export type QueryRejection =
  | { reason: 'solicitud_invalida'; issues: Array<AreaIssue | RequestIssue> }
  | { reason: 'saldo'; check: Extract<BalanceCheck, { ok: false }> }

export class QueryRejectedError extends Error {
  readonly rejection: QueryRejection
  constructor(rejection: QueryRejection) {
    super(`Consulta rechazada: ${rejection.reason}`)
    this.rejection = rejection
  }
}

/**
 * IConsultaAPI. `createQuery` is `POST /consultas` (P2, steps 2–6): the API
 * validates, checks data availability, prices the request, reserves the
 * credits and queues it, answering with the query in `pendiente`.
 */
export interface QueriesApi {
  createQuery(query: NewQuery): Promise<Query>
  getQuery(id: string): Promise<Query | null>
  listQueries(): Promise<Query[]>
}

/**
 * IEventos: Supabase Realtime on `consulta` and `consulta_producto`. The
 * callback gets the whole query each time something in it changes.
 */
export interface EventsApi {
  subscribeToQuery(id: string, onChange: (query: Query) => void): () => void
}

/** IAlmacén: signed URLs to files in Supabase Storage (private bucket, 30 days). */
export interface StorageApi {
  getReportUrl(queryId: string): Promise<string>
  /** The product's table as CSV, or null when the product has none. */
  getTableUrl(queryId: string, product: ProductCode): Promise<{ url: string; fileName: string } | null>
}

export interface CreditsApi {
  getBalance(): Promise<number>
  listMovements(): Promise<CreditMovement[]>
}

/**
 * Payment flow, identical for the simulator and for Flow or Khipu:
 * 1. `createOrder` → the API opens the order with the gateway and returns
 *    `paymentUrl`.
 * 2. The browser goes to `paymentUrl` and the person pays there.
 * 3. The gateway confirms to the API (webhook); only then are credits loaded,
 *    in the same transaction as the `compra` movement.
 * 4. The gateway sends the browser back to `/pago/retorno?orden=<id>`, which
 *    reads the order with `getOrder` until it is no longer `pendiente`.
 * The client never marks an order as paid.
 */
export interface PaymentsApi {
  listPackages(): Promise<CreditPackage[]>
  /** How each gateway charges now (`parametro_precio`), so the app can say a payment is a test before it starts. */
  modes(): Promise<PaymentModes>
  createOrder(packageId: string): Promise<PaymentOrder>
  getOrder(orderId: string): Promise<PaymentOrder>
}

export type SimulatedOutcome = 'aprobar' | 'rechazar'

/**
 * Exists only while orders are in `simulado` mode: it plays the gateway's own
 * page and its confirmation webhook. With a real gateway this is never called.
 */
export interface SimulatedGatewayApi {
  resolve(orderId: string, outcome: SimulatedOutcome): Promise<PaymentOrder>
}

/** A request the API turned down for a reason the person can fix, in words. */
export class RequestRejectedError extends Error {}

/** CU-19, for the organisation's administrator only. */
export interface OrganizationApi {
  get(): Promise<OrganizationView>
  /** CP-16: moves credits from the pool to a member, in one transaction. */
  assign(memberId: string, credits: number): Promise<OrganizationView>
  /** null removes the cap. */
  setMonthlyCap(memberId: string, cap: number | null): Promise<OrganizationView>
  /** A purchase for the pool, through the same gateway as any top-up. */
  buyForPool(packageId: string): Promise<PaymentOrder>
}

/** CU-09. Everyone reads it (the query form needs it); only `admin` changes it (CP-11). */
export interface CatalogApi {
  list(): Promise<{ products: CatalogProduct[]; providers: Provider[] }>
  setProductActive(code: ProductCode, active: boolean): Promise<CatalogProduct>
  setBackupProvider(code: ProductCode, providerId: string | null): Promise<CatalogProduct>
  /** Step 9.3: the API tries the catalog as the worker would use it. */
  testStacProvider(input: StacProviderInput): Promise<StacProbe>
  /** Tries it again and stores it; rejects with the reason when it does not serve or the name is taken. */
  addStacProvider(input: StacProviderInput & { name: string }): Promise<Provider>
  /** Only a STAC provider that never delivered a result; the products it backed up are left without backup. */
  removeProvider(id: string): Promise<void>
}

/** CU-08 and P3, from the person's side. */
export interface SupportApi {
  list(): Promise<Incident[]>
  report(input: { description: string; queryId: string | null }): Promise<Incident>
  /** The person confirms a resolved incident is closed. */
  confirmClosure(id: string): Promise<Incident>
}

/** CU-10, for `admin` only; the admin is also support (P3, step 6.4). */
export interface AdminApi {
  stats(): Promise<PlatformStats>
  /** Every incident, newest first. */
  incidents(): Promise<TriagedIncident[]>
  /** Classify (P1–P4), answer, and optionally mark resolved; the person then confirms the closure. */
  handleIncident(id: string, input: { priority: IncidentPriority; response: string; resolve: boolean }): Promise<TriagedIncident>
  /** Paid orders and settled queries with what each kept from every package's lots, for the earnings (step 8.4). */
  earnings(): Promise<EarningsData>
  /** Every account, newest first, with its activity (step 8.2). */
  accounts(): Promise<AccountSummary[]>
  /** Suspends or reactivates an active or suspended account, with the reason; RequestRejectedError says why not. */
  setAccountStatus(id: string, status: 'activa' | 'suspendida', reason: string): Promise<AccountSummary>
}

/** A sample account to try the app with; only while the data is mock. */
export interface SampleAccount {
  role: Role
  name: string
  email: string
  description: string
}

export interface SentEmail {
  to: string
  subject: string
  sentAt: string
}

/** Everything the screens use, from the mock (`mock/`) or from Supabase and the API (`api/`). */
export interface Backend {
  auth: AuthApi
  credits: CreditsApi
  payments: PaymentsApi
  queries: QueriesApi
  events: EventsApi
  storage: StorageApi
  organization: OrganizationApi
  catalog: CatalogApi
  support: SupportApi
  admin: AdminApi
  /** Present only while payments are simulated. */
  simulatedGateway?: SimulatedGatewayApi
  /** Mock data only: the sample accounts and the password they share. */
  samples?: { accounts: SampleAccount[]; password: string }
  /** Mock data only: what the platform would have e-mailed. */
  mail?: { sent(): SentEmail[] }
}
