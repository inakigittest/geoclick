import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js'
import type { Polygon } from 'geojson'
import { packageSegment } from '../../domain/earnings'
import { computeKpis } from '../../domain/kpis'
import { SIGNUP_PACKAGE_ID } from '../../domain/pricing'
import { normalizeRut } from '../../domain/rut'
import { productTableFile } from '../../domain/tables'
import { passwordIssue, validateSignUp } from '../../domain/signup'
import type {
  AccountSummary,
  AccountType,
  CatalogProduct,
  CreditMovement,
  EarningsData,
  Incident,
  Member,
  PaymentOrder,
  ProductCode,
  ProductResult,
  ProductStatus,
  Profile,
  Provider,
  StacProbe,
  Query,
  QueryRequest,
  Quote,
  Role,
  ServiceCode,
  TriagedIncident,
  UserType,
} from '../../domain/types'
import {
  AuthError,
  QueryRejectedError,
  RequestRejectedError,
  SignUpRejectedError,
  type SignUpOutcome,
  type QueryRejection,
  type AdminApi,
  type AuthApi,
  type Backend,
  type CatalogApi,
  type CreditsApi,
  type EventsApi,
  type OrganizationApi,
  type PaymentsApi,
  type QueriesApi,
  type SimulatedGatewayApi,
  type StorageApi,
  type SupportApi,
} from '../contracts'
import { createBrowserSession, forgetStoredSession } from './browserSession'
import type { Database } from './database.types'

type Client = SupabaseClient<Database>
type Row<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']

/**
 * The contracts on Supabase: tables read under RLS and the SQL functions of
 * step 2.2 (supabase/migrations). The browser holds only the publishable key;
 * every balance change happens inside a database function.
 */
export function createApiServer(): Backend {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!url || !key) throw new Error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (ver web/.env.example).')
  return createBackendOn(createClient<Database>(url, key, { auth: { storage: sessionStore() } }))
}

/** Step 9.1: the session ends when the browser closes; shared by the open tabs. */
function sessionStore() {
  try {
    forgetStoredSession(window.localStorage)
  } catch {
    // Storage blocked: there is nothing old to forget.
  }
  try {
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel('geoclick:sesion') : null
    return createBrowserSession({ storage: window.sessionStorage, channel })
  } catch {
    // Without sessionStorage the session lives in memory: it lasts until the tab reloads.
    const memory = new Map<string, string>()
    return {
      getItem: async (name: string) => memory.get(name) ?? null,
      setItem: async (name: string, value: string) => void memory.set(name, value),
      removeItem: async (name: string) => void memory.delete(name),
    }
  }
}

// --- errors -----------------------------------------------------------------

/**
 * The SQL functions reject with errcode P0001: `message` is the code the
 * frontend knows, `hint` the sentence to show. 42501 is a permission refused.
 */
function fail(error: PostgrestError | null): never {
  if (error?.code === 'P0001') {
    if (error.message === 'sin_permiso') throw new AuthError('sin_permiso')
    if (error.message === 'sin_sesion') throw new AuthError('sin_sesion')
    throw new RequestRejectedError(error.hint || error.message)
  }
  if (error?.code === '42501') throw new AuthError('sin_permiso')
  throw new Error(error?.message ?? 'Error de la base de datos')
}

/** The data of a Supabase answer, or its error thrown. */
function must<R extends { data: unknown; error: PostgrestError | null }>({ data, error }: R): NonNullable<R['data']> {
  if (error || data === null || data === undefined) fail(error)
  return data as NonNullable<R['data']>
}

/** For calls that return nothing: only the error matters. */
function check({ error }: { error: PostgrestError | null }): void {
  if (error) fail(error)
}

// --- rows to domain types ------------------------------------------------------

/** `perfil.creditos_mes` counts the month of `mes_creditos`, in Chile; a later month starts at 0. */
function creditsThisMonth(row: { creditos_mes: number; mes_creditos: string }): number {
  const now = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit' }).format(new Date())
  return row.mes_creditos.slice(0, 7) === now ? row.creditos_mes : 0
}

const PROFILE_COLUMNS =
  'id, nombre, correo, tipo_cuenta, rol, estado, saldo_creditos, tope_mensual, creditos_mes, mes_creditos, organizacion_id, tipo_usuario(codigo), organizacion(nombre)'

type ProfileRow = Pick<
  Row<'perfil'>,
  'id' | 'nombre' | 'correo' | 'tipo_cuenta' | 'rol' | 'estado' | 'saldo_creditos' | 'tope_mensual' | 'creditos_mes' | 'mes_creditos' | 'organizacion_id'
> & { tipo_usuario: { codigo: string } | null; organizacion: { nombre: string } | null }

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    name: row.nombre,
    email: row.correo,
    accountType: row.tipo_cuenta as AccountType,
    userType: row.tipo_usuario?.codigo as UserType,
    role: row.rol as Role,
    ...(row.organizacion && { organizationName: row.organizacion.nombre }),
    ...(row.tope_mensual !== null && { monthlyCap: row.tope_mensual }),
    creditsThisMonth: creditsThisMonth(row),
  }
}

const MOVEMENT_COLUMNS = 'id, tipo, creditos, consulta_id, referencia_pago, asignado_a, creado_en, paquete(codigo)'

type MovementRow = Pick<Row<'movimiento_credito'>, 'id' | 'tipo' | 'creditos' | 'consulta_id' | 'referencia_pago' | 'asignado_a' | 'creado_en'> & {
  paquete: { codigo: string } | null
}

function toMovement(row: MovementRow): CreditMovement {
  return {
    id: row.id,
    type: row.tipo,
    credits: row.creditos,
    ...(row.paquete && { packageId: row.paquete.codigo }),
    ...(row.consulta_id && { queryId: row.consulta_id }),
    ...(row.referencia_pago && { paymentReference: row.referencia_pago }),
    ...(row.asignado_a && { profileId: row.asignado_a }),
    createdAt: row.creado_en,
  }
}

const ORDER_COLUMNS = 'id, proposito, beneficiario, creditos, monto_clp, pasarela, modo, estado, url_pago, creada_en, expira_en, paquete(codigo)'

type OrderRow = Pick<
  Row<'orden_pago'>,
  'id' | 'proposito' | 'beneficiario' | 'creditos' | 'monto_clp' | 'pasarela' | 'modo' | 'estado' | 'url_pago' | 'creada_en' | 'expira_en'
> & { paquete: { codigo: string } | null }

function toOrder(row: OrderRow): PaymentOrder {
  // Cancelled at expiry by confirmar_pago or the scheduled job; until then, shown as such.
  const expired = row.estado === 'pendiente' && Date.parse(row.expira_en) < Date.now()
  return {
    id: row.id,
    purpose: row.proposito,
    beneficiary: row.beneficiario,
    packageId: row.paquete?.codigo ?? '',
    credits: row.creditos,
    amountClp: row.monto_clp,
    gateway: row.pasarela,
    mode: row.modo,
    status: expired ? 'anulada' : row.estado,
    paymentUrl: row.url_pago ?? '',
    createdAt: row.creada_en,
    expiresAt: row.expira_en,
  }
}

function toIncident(row: Row<'incidencia'>): Incident {
  return {
    id: row.id,
    queryId: row.consulta_id,
    origin: row.origen,
    priority: row.prioridad,
    status: row.estado,
    description: row.descripcion,
    response: row.respuesta,
    createdAt: row.creada_en,
    respondedAt: row.respondida_en,
    closedAt: row.cerrada_en,
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const QUERY_COLUMNS =
  'id, area, area_km2, fecha_desde, fecha_hasta, comparar_desde, comparar_hasta, servicios, estado, cotizacion, ' +
  'creditos_reservados, creditos_cobrados, creada_en, terminada_en, consulta_producto(estado, mensaje_error, producto(codigo, tarea_codigo))'

export type QueryRow = Pick<
  Row<'consulta'>,
  | 'id'
  | 'area_km2'
  | 'fecha_desde'
  | 'fecha_hasta'
  | 'comparar_desde'
  | 'comparar_hasta'
  | 'servicios'
  | 'estado'
  | 'creditos_reservados'
  | 'creditos_cobrados'
  | 'creada_en'
  | 'terminada_en'
> & {
  // PostgREST hands PostGIS geometry back as GeoJSON.
  area: Polygon
  cotizacion: unknown
  consulta_producto: { estado: ProductStatus; mensaje_error: string | null; producto: { codigo: string; tarea_codigo: string } | null }[]
}

/** `consulta` and its products as the frontend's Query: the same shape the API answers with. */
export function toQuery(row: QueryRow): Query {
  const quote = row.cotizacion as Quote
  const byCode = new Map(row.consulta_producto.filter((item) => item.producto).map((item) => [item.producto!.codigo, item]))
  // In the quote's order, task by task, as the screens list them.
  const products: ProductResult[] = quote.lines.flatMap((line) =>
    line.products.flatMap((code) => {
      const item = byCode.get(code)
      if (!item) return []
      return [{ product: code, task: line.task, status: item.estado, ...(item.mensaje_error && { message: item.mensaje_error }) }]
    }),
  )
  const request: QueryRequest = {
    areaKm2: Number(row.area_km2),
    dateFrom: row.fecha_desde,
    dateTo: row.fecha_hasta,
    services: row.servicios as ServiceCode[],
    ...(row.comparar_desde && row.comparar_hasta && { compare: { dateFrom: row.comparar_desde, dateTo: row.comparar_hasta } }),
  }
  return {
    id: row.id,
    request,
    area: row.area,
    status: row.estado,
    quote,
    reservedCredits: row.creditos_reservados,
    chargedCredits: row.creditos_cobrados,
    products,
    createdAt: row.creada_en,
    finishedAt: row.terminada_en,
  }
}

interface ApiErrorDetail {
  codigo: string
  mensaje: string
  issues?: QueryIssue[]
  missingCredits?: number
  remainingThisMonth?: number
}

type QueryIssue = Extract<QueryRejection, { reason: 'solicitud_invalida' }>['issues'][number]

/**
 * An API error as the errors the screens already know: QueryRejectedError for the
 * request and the balance (CU-11, CU-17, CU-18), AuthError for the session.
 */
export function apiFailure(status: number, body: unknown): Error {
  if (status === 401) return new AuthError('sin_sesion')
  const detail = (body as { detail?: unknown } | null)?.detail
  if (!detail || typeof detail !== 'object' || !('codigo' in detail)) return new Error(`La API respondió ${status}`)
  const { codigo, mensaje, issues, missingCredits, remainingThisMonth } = detail as ApiErrorDetail
  switch (codigo) {
    case 'solicitud_invalida':
      return new QueryRejectedError({ reason: 'solicitud_invalida', issues: issues ?? [] })
    case 'saldo_insuficiente':
      return new QueryRejectedError({ reason: 'saldo', check: { ok: false, reason: 'saldo_insuficiente', missingCredits: missingCredits ?? 0 } })
    case 'tope_mensual':
      return new QueryRejectedError({ reason: 'saldo', check: { ok: false, reason: 'tope_mensual', remainingThisMonth: remainingThisMonth ?? 0 } })
    case 'cuenta_inactiva':
      return new AuthError('cuenta_pendiente')
    default:
      // The API's sentence is written to be shown (catalog down, try again...).
      return new RequestRejectedError(mensaje)
  }
}

// --- the backend ----------------------------------------------------------------

export function createBackendOn(supabase: Client): Backend {
  async function userId(): Promise<string | null> {
    const { data } = await supabase.auth.getSession()
    return data.session?.user.id ?? null
  }

  async function profileRow(id: string): Promise<ProfileRow | null> {
    const { data, error } = await supabase.from('perfil').select(PROFILE_COLUMNS).eq('id', id).maybeSingle()
    if (error) fail(error)
    return data as ProfileRow | null
  }

  /** The signed-in, active account; anything else is no session (as in the mock). */
  async function requireProfile(): Promise<ProfileRow> {
    const id = await userId()
    const row = id ? await profileRow(id) : null
    if (!row || row.estado !== 'activa') throw new AuthError('sin_sesion')
    return row
  }

  async function readOrder(id: string): Promise<PaymentOrder> {
    return toOrder(must(await supabase.from('orden_pago').select(ORDER_COLUMNS).eq('id', id).single()) as OrderRow)
  }

  async function newOrder(packageId: string): Promise<PaymentOrder> {
    const created = must(await supabase.rpc('crear_orden', { p_paquete: packageId }))
    // Step 10.3: a real gateway's page comes from the API, which creates the charge with the server's keys.
    if (created.modo !== 'simulado') {
      const response = await callApi(`/api/pagos/${created.id}/iniciar`, { method: 'POST' })
      if (!response.ok) throw await failure(response)
    }
    return readOrder(created.id)
  }

  /** Where the confirmation link comes back to (in Supabase's allowed redirect URLs). */
  const confirmUrl = () => `${window.location.origin}/confirmar-cuenta`

  /** A pending account that comes back to sign up again pays its package x (P1); one still unconfirmed gets its link again. */
  async function resumePendingSignUp(email: string, password: string): Promise<SignUpOutcome> {
    const taken = new SignUpRejectedError([{ field: 'email', message: 'Ya hay una cuenta con este correo. Ingresa con él.' }])
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error?.code === 'email_not_confirmed') {
      await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: confirmUrl() } })
      return { checkEmail: true }
    }
    if (error || !data.user) throw taken
    const row = await profileRow(data.user.id)
    if (row?.estado !== 'pendiente_pago') {
      await supabase.auth.signOut()
      throw taken
    }
    return { order: await newOrder(SIGNUP_PACKAGE_ID) }
  }

  const auth: AuthApi = {
    async getSession() {
      const id = await userId()
      const row = id ? await profileRow(id) : null
      return row?.estado === 'activa' ? toProfile(row) : null
    },

    async signIn(email, password) {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
      if (error?.code === 'email_not_confirmed') throw new AuthError('correo_sin_confirmar')
      if (error || !data.user) throw new AuthError('credenciales_invalidas')
      const row = await profileRow(data.user.id)
      if (row?.estado === 'suspendida') {
        // Step 8.2: a suspended account does not get in; it keeps its credits and history for when it comes back.
        await supabase.auth.signOut()
        throw new AuthError('cuenta_suspendida')
      }
      // The session stays open so the sign-in page can take the account to pay package x (continueSignUp).
      if (row?.estado !== 'activa') throw new AuthError('cuenta_pendiente')
      return toProfile(row)
    },

    async signUp(input) {
      const issues = validateSignUp(input)
      if (issues.length > 0) throw new SignUpRejectedError(issues)
      const email = input.email.trim().toLowerCase()
      const organization = input.accountType === 'organizacion'
      const rut = organization ? normalizeRut(input.rut ?? '') : null
      if (rut && !must(await supabase.rpc('rut_disponible', { p_rut: rut }))) {
        throw new SignUpRejectedError([{ field: 'rut', message: 'Ya hay una organización con este RUT.' }])
      }

      // The trigger on auth.users builds the pending profile (and the organisation) from this metadata.
      const { data, error } = await supabase.auth.signUp({
        email,
        password: input.password,
        options: {
          emailRedirectTo: confirmUrl(),
          data: {
            nombre: input.name.trim(),
            tipo_cuenta: input.accountType,
            tipo_usuario: input.userType,
            ...(organization && { organizacion: input.organizationName!.trim(), rut }),
          },
        },
      })
      if (error?.code === 'user_already_exists') return resumePendingSignUp(email, input.password)
      if (error?.code === 'weak_password') throw new SignUpRejectedError([{ field: 'password', message: 'Esa contraseña es muy débil; prueba con otra.' }])
      // Supabase checks that the domain can receive mail.
      if (error?.code === 'email_address_invalid') throw new SignUpRejectedError([{ field: 'email', message: 'Ese correo no puede recibir mensajes. Revisa la dirección.' }])
      if (error?.code === 'over_email_send_rate_limit') throw new RequestRejectedError('Hubo demasiados registros seguidos. Espera unos minutos e intenta de nuevo.')
      if (error) throw new Error(error.message)
      // With "Confirm email" on, an address already registered gets no error and no identity (Supabase hides it).
      if (data.user && data.user.identities?.length === 0) return resumePendingSignUp(email, input.password)
      // With "Confirm email" on, Supabase opens no session until the link is followed (/confirmar-cuenta).
      if (!data.session) return { checkEmail: true }

      return { order: await newOrder(SIGNUP_PACKAGE_ID) }
    },

    async signOut() {
      await supabase.auth.signOut()
    },

    async getProfile() {
      return toProfile(await requireProfile())
    },

    async setUserType(userType) {
      check(await supabase.rpc('cambiar_tipo_usuario', { p_tipo: userType }))
      return toProfile(await requireProfile())
    },

    async requestPasswordReset(email) {
      // The link comes back to /restablecer-clave, which must be in Supabase's allowed redirect URLs.
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/restablecer-clave`,
      })
      if (error?.code === 'over_email_send_rate_limit') throw new RequestRejectedError('Ya te enviamos un enlace hace poco. Espera un minuto y vuelve a intentarlo.')
      // Any other answer looks the same: whether the address has an account is not revealed.
    },

    async hasLinkSession() {
      // supabase-js reads the link's tokens from the URL when it starts; getSession waits for that.
      const { data } = await supabase.auth.getSession()
      return data.session !== null
    },

    async continueSignUp() {
      const id = await userId()
      const row = id ? await profileRow(id) : null
      if (row?.estado !== 'pendiente_pago') return null
      return { order: await newOrder(SIGNUP_PACKAGE_ID) }
    },

    async resendConfirmation(email) {
      const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: confirmUrl() } })
      if (error?.code === 'over_email_send_rate_limit') throw new RequestRejectedError('Ya te enviamos un enlace hace poco. Espera un minuto y vuelve a intentarlo.')
    },

    async updatePassword(password) {
      const issue = passwordIssue(password)
      if (issue) throw new RequestRejectedError(issue)
      const { error } = await supabase.auth.updateUser({ password })
      if (error?.code === 'same_password') throw new RequestRejectedError('La contraseña nueva tiene que ser distinta de la anterior.')
      if (error?.code === 'weak_password') throw new RequestRejectedError('Esa contraseña es muy débil; prueba con otra.')
      if (error) throw new AuthError('sin_sesion')
      // Signed in again with the new password, like any other time.
      await supabase.auth.signOut()
    },
  }

  const credits: CreditsApi = {
    async getBalance() {
      return (await requireProfile()).saldo_creditos
    },
    async listMovements() {
      const me = await requireProfile()
      // RLS also shows an organisation's admin the pool's rows; these are the person's own.
      const rows = must(await supabase.from('movimiento_credito').select(MOVEMENT_COLUMNS).eq('perfil_id', me.id).order('creado_en'))
      return (rows as MovementRow[]).map(toMovement)
    },
  }

  const payments: PaymentsApi = {
    async listPackages() {
      const rows = must(await supabase.from('paquete').select('codigo, nombre, creditos, mensual, precio_clp').eq('activo', true).order('id'))
      return rows.map((row) => ({ id: row.codigo, name: row.nombre, credits: row.creditos, monthly: row.mensual, priceClp: row.precio_clp, segment: packageSegment(row.codigo) }))
    },
    async modes() {
      const row = must(await supabase.from('parametro_precio').select('modo_flow, modo_khipu').single())
      return { flow: row.modo_flow, khipu: row.modo_khipu }
    },
    createOrder: newOrder,
    getOrder: readOrder,
  }

  const simulatedGateway: SimulatedGatewayApi = {
    async resolve(orderId, outcome) {
      check(await supabase.rpc('confirmar_pago', { p_orden: orderId, p_aprobado: outcome === 'aprobar' }))
      return readOrder(orderId)
    },
  }

  /** The FastAPI service, on the same origin: Vercel routes /api/* to it, Vite proxies it in development. */
  async function callApi(path: string, init: RequestInit = {}): Promise<Response> {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!token) throw new AuthError('sin_sesion')
    return fetch(path, { ...init, headers: { ...init.headers, 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } })
  }

  async function failure(response: Response): Promise<Error> {
    return apiFailure(response.status, await response.json().catch(() => null))
  }

  // The API creates and reads a query (objective 3); its products arrive with the workers (objectives 4 and 5).
  const queries: QueriesApi = {
    async createQuery({ area, request }) {
      const response = await callApi('/api/consultas', { method: 'POST', body: JSON.stringify({ area, request }) })
      if (!response.ok) throw await failure(response)
      return (await response.json()) as Query
    },
    async getQuery(id) {
      // Old links of the sample data (q-0001) are not ids here.
      if (!UUID.test(id)) return null
      const response = await callApi(`/api/consultas/${id}`)
      if (response.status === 404) return null
      if (!response.ok) throw await failure(response)
      return (await response.json()) as Query
    },
    async listQueries() {
      const me = await requireProfile()
      // RLS also shows an admin everyone's queries; History lists the person's own.
      const rows = must(await supabase.from('consulta').select(QUERY_COLUMNS).eq('perfil_id', me.id).order('creada_en', { ascending: false }))
      return (rows as unknown as QueryRow[]).map(toQuery)
    },
  }

  const events: EventsApi = {
    /** Supabase Realtime on the query and its products (RLS applies); each change reloads it whole. */
    subscribeToQuery(id, onChange) {
      if (!UUID.test(id)) return () => {}
      let closed = false
      const reload = () => {
        queries
          .getQuery(id)
          .then((query) => !closed && query && onChange(query))
          .catch(() => {})
      }
      const channel = supabase
        .channel(`consulta:${id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'consulta', filter: `id=eq.${id}` }, reload)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'consulta_producto', filter: `consulta_id=eq.${id}` }, reload)
        .subscribe()
      return () => {
        closed = true
        void supabase.removeChannel(channel)
      }
    },
  }

  const storage: StorageApi = {
    async getReportUrl(queryId) {
      // Made by the worker the first time it is asked for (step 6.2), then kept 30 days; a signed download.
      const response = await callApi(`/api/consultas/${queryId}/reporte`, { method: 'POST' })
      // The API's sentence (still running, try again later) arrives as a RequestRejectedError, shown as is.
      if (!response.ok) throw await failure(response)
      return ((await response.json()) as { url: string }).url
    },
    async getTableUrl(queryId, product) {
      // Built from the figures the API delivered, like the mock's.
      const result = (await queries.getQuery(queryId))?.products.find((p) => p.product === product)
      return result ? productTableFile(result) : null
    },
  }

  async function requireAdminOfOrganization(): Promise<ProfileRow & { organizacion_id: string }> {
    const me = await requireProfile()
    if (me.rol !== 'admin_org' || !me.organizacion_id) throw new AuthError('sin_permiso')
    return me as ProfileRow & { organizacion_id: string }
  }

  const organization: OrganizationApi = {
    async get() {
      const me = await requireAdminOfOrganization()
      const [org, people, pool] = await Promise.all([
        supabase.from('organizacion').select('id, nombre, rut, saldo_creditos').eq('id', me.organizacion_id).single(),
        supabase
          .from('perfil')
          .select('id, nombre, correo, rol, tope_mensual, creditos_mes, mes_creditos, saldo_creditos, tipo_usuario(codigo)')
          .eq('organizacion_id', me.organizacion_id)
          .order('creado_en'),
        supabase.from('movimiento_credito').select(MOVEMENT_COLUMNS).eq('organizacion_id', me.organizacion_id).order('creado_en'),
      ])
      const { id, nombre, rut, saldo_creditos } = must(org)
      const members: Member[] = must(people).map((row) => ({
        id: row.id,
        name: row.nombre,
        email: row.correo,
        userType: (row.tipo_usuario as { codigo: string } | null)?.codigo as UserType,
        role: row.rol as Role,
        monthlyCap: row.tope_mensual,
        creditsThisMonth: creditsThisMonth(row),
        balance: row.saldo_creditos,
      }))
      return {
        id,
        name: nombre,
        rut: normalizeRut(rut) ?? rut,
        poolCredits: saldo_creditos,
        members,
        movements: (must(pool) as MovementRow[]).map(toMovement),
      }
    },
    async assign(memberId, amount) {
      check(await supabase.rpc('asignar_creditos', { p_integrante: memberId, p_creditos: amount }))
      return organization.get()
    },
    async setMonthlyCap(memberId, cap) {
      // The generated types say number; null removes the cap.
      const args = { p_integrante: memberId, p_tope: cap as number }
      check(await supabase.rpc('fijar_tope_mensual', args))
      return organization.get()
    },
    async buyForPool(packageId) {
      await requireAdminOfOrganization()
      // An organisation's purchases always go to its pool (crear_orden decides).
      return newOrder(packageId)
    },
  }

  const PROVIDER_COLUMNS = 'id, nombre, estado, fallos_seguidos, bloqueado_hasta, tipo, url_base, coleccion'
  type ProviderRow = Pick<Row<'proveedor'>, 'id' | 'nombre' | 'estado' | 'fallos_seguidos' | 'bloqueado_hasta' | 'tipo' | 'url_base' | 'coleccion'>
  const toProvider = (row: ProviderRow): Provider => ({
    id: String(row.id),
    name: row.nombre,
    status: row.estado,
    consecutiveFailures: row.fallos_seguidos,
    blockedUntil: row.bloqueado_hasta,
    kind: row.tipo === 'stac' ? 'stac' : 'integrado',
    url: row.url_base,
    collection: row.coleccion,
  })
  /** The API's trial, in the screen's names. */
  const toProbe = (body: { ok: boolean; problema?: string; escenas?: number; ultimaEscena?: string; bandas?: Record<string, string>; archivos?: string; ms?: number }): StacProbe =>
    body.ok
      ? { ok: true, scenes: body.escenas!, lastScene: body.ultimaEscena!, bands: body.bandas!, filesHost: body.archivos!, ms: body.ms! }
      : { ok: false, problem: body.problema! }

  const PRODUCT_COLUMNS = 'codigo, proveedor_id, respaldo_id, activo'
  const toProduct = (row: Pick<Row<'producto'>, 'codigo' | 'proveedor_id' | 'respaldo_id' | 'activo'>): CatalogProduct => ({
    code: row.codigo as ProductCode,
    providerId: String(row.proveedor_id),
    backupProviderId: row.respaldo_id === null ? null : String(row.respaldo_id),
    active: row.activo,
  })

  /** An update RLS filtered out comes back empty: only the admin edits the catalog. */
  async function updateProduct(code: ProductCode, change: Database['public']['Tables']['producto']['Update']): Promise<CatalogProduct> {
    const { data, error } = await supabase.from('producto').update(change).eq('codigo', code).select(PRODUCT_COLUMNS)
    if (error) fail(error)
    if (!data || data.length === 0) throw new AuthError('sin_permiso')
    return toProduct(data[0])
  }

  const catalog: CatalogApi = {
    async list() {
      const [products, providers] = await Promise.all([
        supabase.from('producto').select(PRODUCT_COLUMNS).order('id'),
        // Only the admin reads providers (RLS); everyone else gets none.
        supabase.from('proveedor').select(PROVIDER_COLUMNS).order('id'),
      ])
      return { products: must(products).map(toProduct), providers: must(providers).map(toProvider) }
    },
    setProductActive: (code, active) => updateProduct(code, { activo: active }),
    setBackupProvider: (code, providerId) => updateProduct(code, { respaldo_id: providerId === null ? null : Number(providerId) }),

    // Step 9.3: the API tries the catalog from the server (the browser cannot reach any catalog, nor should it decide).
    async testStacProvider({ url, collection }) {
      const response = await callApi('/api/admin/proveedores/probar', { method: 'POST', body: JSON.stringify({ url, coleccion: collection }) })
      if (!response.ok) throw await failure(response)
      return toProbe(await response.json())
    },
    async addStacProvider({ name, url, collection }) {
      const response = await callApi('/api/admin/proveedores', { method: 'POST', body: JSON.stringify({ nombre: name, url, coleccion: collection }) })
      if (!response.ok) throw await failure(response)
      return toProvider(((await response.json()) as { proveedor: ProviderRow }).proveedor)
    },
    async removeProvider(id) {
      const { data, error } = await supabase.from('proveedor').delete().eq('id', Number(id)).eq('tipo', 'stac').select('id')
      // A provider that delivered results stays (resultado keeps who supplied it).
      if (error?.code === '23503') throw new RequestRejectedError('Este proveedor ya entregó resultados: déjalo sin uso como respaldo en vez de quitarlo.')
      if (error) fail(error)
      if (!data || data.length === 0) throw new AuthError('sin_permiso')
    },
  }

  const support: SupportApi = {
    async list() {
      const me = await requireProfile()
      // RLS shows support every incident; these are the person's own.
      const rows = must(await supabase.from('incidencia').select('*').eq('perfil_id', me.id).order('creada_en', { ascending: false }))
      return rows.map(toIncident)
    },
    async report({ description, queryId }) {
      const me = await requireProfile()
      const row = must(
        await supabase.from('incidencia').insert({ perfil_id: me.id, consulta_id: queryId, origen: 'usuario', descripcion: description }).select('*').single(),
      )
      return toIncident(row)
    },
    async confirmClosure(id) {
      check(await supabase.rpc('confirmar_cierre_incidencia', { p_incidencia: id }))
      return toIncident(must(await supabase.from('incidencia').select('*').eq('id', id).single()))
    },
  }

  async function requireAdmin(): Promise<void> {
    if ((await requireProfile()).rol !== 'admin') throw new AuthError('sin_permiso')
  }

  type IncidentRow = Row<'incidencia'> & { perfil: { nombre: string; correo: string } | null }
  const toTriaged = (row: IncidentRow): TriagedIncident => ({
    ...toIncident(row),
    reporter: row.perfil ? { name: row.perfil.nombre, email: row.perfil.correo } : null,
  })

  type AccountRow = Database['public']['Functions']['cuentas_admin']['Returns'][number]
  const toAccount = (row: AccountRow): AccountSummary => ({
    id: row.id,
    name: row.nombre,
    email: row.correo,
    accountType: row.tipo_cuenta,
    userType: row.tipo_usuario as UserType,
    role: row.rol,
    status: row.estado,
    balance: row.saldo_creditos,
    organization: row.organizacion,
    createdAt: row.creado_en,
    queries: Number(row.consultas),
    lastQueryAt: row.ultima_consulta,
    lastChange: row.ultimo_motivo && row.ultimo_cambio_en ? { reason: row.ultimo_motivo, at: row.ultimo_cambio_en } : null,
  })

  const admin: AdminApi = {
    async earnings(): Promise<EarningsData> {
      await requireAdmin()
      // Orders and queries through RLS (the admin reads them all); each query's value from the lots of step 8.3.
      const [orders, rows, values] = await Promise.all([
        supabase.from('orden_pago').select('id, creditos, monto_clp, pagada_en, modo, paquete(codigo)').eq('estado', 'pagada'),
        supabase.from('consulta').select(QUERY_COLUMNS).not('creditos_cobrados', 'is', null),
        supabase.rpc('valor_consultas_admin'),
      ])
      const charges = new Map<string, EarningsData['queries'][number]['charges']>()
      for (const row of must(values)) {
        charges.set(row.consulta_id, [
          ...(charges.get(row.consulta_id) ?? []),
          { packageId: row.paquete, real: row.pago_real, credits: row.creditos, pesos: Number(row.pesos) },
        ])
      }
      return {
        orders: must(orders).map((row) => ({
          id: row.id,
          paidAt: row.pagada_en!,
          packageId: row.paquete?.codigo ?? '',
          credits: row.creditos,
          amountClp: row.monto_clp,
          mode: row.modo,
        })),
        queries: (must(rows) as unknown as QueryRow[]).map(toQuery).map((query) => ({ query, charges: charges.get(query.id) ?? [] })),
      }
    },
    async accounts() {
      return (must(await supabase.rpc('cuentas_admin')) as AccountRow[]).map(toAccount)
    },
    async setAccountStatus(id, status, reason) {
      check(await supabase.rpc('cambiar_estado_cuenta', { p_perfil: id, p_estado: status, p_motivo: reason }))
      const account = (await admin.accounts()).find((a) => a.id === id)
      if (!account) throw new RequestRejectedError('No encontramos esa cuenta.')
      return account
    },
    async incidents() {
      await requireAdmin()
      // RLS shows the admin every incident and every profile.
      const rows = must(await supabase.from('incidencia').select('*, perfil(nombre, correo)').order('creada_en', { ascending: false }))
      return (rows as IncidentRow[]).map(toTriaged)
    },
    async handleIncident(id, { priority, response, resolve }) {
      check(await supabase.rpc('gestionar_incidencia', { p_incidencia: id, p_prioridad: priority, p_respuesta: response, p_resolver: resolve }))
      return toTriaged(must(await supabase.from('incidencia').select('*, perfil(nombre, correo)').eq('id', id).single()) as IncidentRow)
    },
    async stats() {
      await requireAdmin()
      // RLS shows the admin every query: their times and products are K1, K3, K4 and K9 (step 6.5).
      const [rows, accounts, incidents] = await Promise.all([
        supabase.from('consulta').select(QUERY_COLUMNS).order('creada_en', { ascending: false }),
        supabase.from('perfil').select('id', { count: 'exact', head: true }).eq('estado', 'activa'),
        supabase.from('incidencia').select('*'),
      ])
      const all = (must(rows) as unknown as QueryRow[]).map(toQuery)
      return {
        queries: all.length,
        accounts: accounts.count ?? 0,
        creditsCharged: all.reduce((sum, query) => sum + (query.chargedCredits ?? 0), 0),
        kpis: computeKpis(all, must(incidents).map(toIncident), new Date()),
      }
    },
  }

  return { auth, credits, payments, queries, events, storage, organization, catalog, support, admin, simulatedGateway }
}
