import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js'
import { computeKpis } from '../../domain/kpis'
import { SIGNUP_PACKAGE_ID } from '../../domain/pricing'
import { normalizeRut } from '../../domain/rut'
import { validateSignUp } from '../../domain/signup'
import type {
  AccountType,
  CatalogProduct,
  CreditMovement,
  Incident,
  Member,
  PaymentOrder,
  ProductCode,
  Profile,
  Provider,
  Role,
  UserType,
} from '../../domain/types'
import {
  AuthError,
  RequestRejectedError,
  SignUpRejectedError,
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
  return createBackendOn(createClient<Database>(url, key))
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
    return readOrder(created.id)
  }

  /** A pending account that comes back to sign up again pays its package x (P1). */
  async function resumePendingSignUp(email: string, password: string): Promise<{ order: PaymentOrder }> {
    const taken = new SignUpRejectedError([{ field: 'email', message: 'Ya hay una cuenta con este correo. Ingresa con él.' }])
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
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
      if (error || !data.user) throw new AuthError('credenciales_invalidas')
      const row = await profileRow(data.user.id)
      if (row?.estado !== 'activa') {
        await supabase.auth.signOut()
        throw new AuthError('cuenta_pendiente')
      }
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
      // With "Confirm email" on, Supabase opens no session until the link is followed.
      if (!data.session) throw new RequestRejectedError('Te enviamos un correo para confirmar tu cuenta. Después de confirmarla, ingresa y paga el paquete x.')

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
      return rows.map((row) => ({ id: row.codigo, name: row.nombre, credits: row.creditos, monthly: row.mensual, priceClp: row.precio_clp }))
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

  // Queries are created, processed and read through the API and its workers (objectives 3 to 5).
  const notYet = 'El procesamiento de consultas todavía no está conectado: llega con la API. Mientras tanto, se prueba con datos de ejemplo.'
  const queries: QueriesApi = {
    async createQuery() {
      throw new RequestRejectedError(notYet)
    },
    async getQuery() {
      return null
    },
    async listQueries() {
      return []
    },
  }
  const events: EventsApi = {
    subscribeToQuery: () => () => {},
  }
  const storage: StorageApi = {
    async getReportUrl() {
      throw new RequestRejectedError(notYet)
    },
    async getTableUrl() {
      return null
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
        supabase.from('proveedor').select('id, nombre, estado, fallos_seguidos, bloqueado_hasta').order('id'),
      ])
      return {
        products: must(products).map(toProduct),
        providers: must(providers).map(
          (row): Provider => ({
            id: String(row.id),
            name: row.nombre,
            status: row.estado,
            consecutiveFailures: row.fallos_seguidos,
            blockedUntil: row.bloqueado_hasta,
          }),
        ),
      }
    },
    setProductActive: (code, active) => updateProduct(code, { activo: active }),
    setBackupProvider: (code, providerId) => updateProduct(code, { respaldo_id: providerId === null ? null : Number(providerId) }),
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

  const admin: AdminApi = {
    async stats() {
      const me = await requireProfile()
      if (me.rol !== 'admin') throw new AuthError('sin_permiso')
      const [queryCount, accounts, charged, incidents] = await Promise.all([
        supabase.from('consulta').select('id', { count: 'exact', head: true }),
        supabase.from('perfil').select('id', { count: 'exact', head: true }).eq('estado', 'activa'),
        supabase.from('consulta').select('creditos_cobrados').not('creditos_cobrados', 'is', null),
        supabase.from('incidencia').select('*'),
      ])
      return {
        queries: queryCount.count ?? 0,
        accounts: accounts.count ?? 0,
        creditsCharged: must(charged).reduce((sum, row) => sum + (row.creditos_cobrados ?? 0), 0),
        // The query KPIs read the queries' products and times; they arrive with the API (objective 3).
        kpis: computeKpis([], must(incidents).map(toIncident), new Date()),
      }
    },
  }

  return { auth, credits, payments, queries, events, storage, organization, catalog, support, admin, simulatedGateway }
}
