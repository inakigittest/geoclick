import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { quoteRequest } from '../../web/src/domain/effort'
import { settle } from '../../web/src/domain/settlement'
import type { Quote, ServiceCode, TaskId } from '../../web/src/domain/types'
import { asRole, createDb, errorOf } from './db'

let db: PGlite

beforeAll(async () => {
  db = await createDb()
})

// --- helpers ------------------------------------------------------------------

let userSequence = 0

/** Signs up through Supabase Auth: the trigger creates the profile from the metadata. */
async function signUp(metadata: Record<string, string> = {}): Promise<string> {
  const id = `00000000-0000-4000-8000-${String(++userSequence).padStart(12, '0')}`
  await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [
    id,
    `persona${userSequence}@example.cl`,
    JSON.stringify({ nombre: `Persona ${userSequence}`, tipo_cuenta: 'persona', tipo_usuario: 'normal', ...metadata }),
  ])
  return id
}

const as = <T = Record<string, unknown>>(user: string, sql: string, params: unknown[] = []) => asRole<T>(db, 'authenticated', user, sql, params)
const service = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => asRole<T>(db, 'service_role', null, sql, params)

interface Order {
  id: string
  proposito: string
  beneficiario: string
  pasarela: string
  estado: string
  creditos: number
  url_pago: string
}

async function order(user: string, packageCode: string): Promise<Order> {
  return (await as<Order>(user, 'select * from crear_orden($1)', [packageCode])).rows[0]
}

async function pay(user: string, orderId: string, approved = true): Promise<Order> {
  return (await as<Order>(user, 'select * from confirmar_pago($1, $2)', [orderId, approved])).rows[0]
}

/** A person with an active account and `credits` loaded (package x is 100). */
async function activePerson(metadata: Record<string, string> = {}, extraPackages: string[] = []) {
  const id = await signUp(metadata)
  await pay(id, (await order(id, 'x')).id)
  for (const code of extraPackages) await pay(id, (await order(id, code)).id)
  return id
}

async function profile(id: string) {
  const { rows } = await db.query<{ saldo_creditos: number; estado: string; rol: string; creditos_mes: number; tipo_usuario_id: number; organizacion_id: string | null }>(
    'select * from perfil where id = $1',
    [id],
  )
  return rows[0]
}

const SANTIAGO_3KM2 = { type: 'Polygon', coordinates: [[[-70.64, -33.43], [-70.62, -33.43], [-70.62, -33.4466], [-70.64, -33.4466], [-70.64, -33.43]]] }
/** About 30 km²: over a normal account's cap, double price for an advanced one. */
const SANTIAGO_30KM2 = { type: 'Polygon', coordinates: [[[-70.6592, -33.415], [-70.6, -33.415], [-70.6, -33.4645], [-70.6592, -33.4645], [-70.6592, -33.415]]] }

interface Reservation {
  id: string
  creditos_reservados: number
  cotizacion: Quote
}

function reserve(user: string, services: ServiceCode[], options: { area?: object; from?: string; to?: string; compare?: [string, string] } = {}) {
  return service<Reservation>('select * from reservar_consulta($1, $2, $3, $4, $5, $6, $7)', [
    user,
    JSON.stringify(options.area ?? SANTIAGO_3KM2),
    options.from ?? '2018-10-16',
    options.to ?? '2026-10-15',
    services,
    options.compare?.[0] ?? null,
    options.compare?.[1] ?? null,
  ])
}

/** The rejection's code and data, as PostgREST would hand them to the frontend. */
async function rejection(run: () => Promise<unknown>) {
  try {
    await run()
    return null
  } catch (error) {
    const e = error as { message: string; detail?: string }
    return { code: e.message, data: e.detail ? JSON.parse(e.detail) : null }
  }
}

/** Every balance equals the sum of its movements: no change happened without its row. */
async function expectLedgersBalanced() {
  const { rows } = await db.query<{ kind: string; id: string; saldo: number; movimientos: number }>(`
    select 'perfil' as kind, p.id, p.saldo_creditos as saldo, coalesce(sum(m.creditos), 0)::int as movimientos
    from perfil p left join movimiento_credito m on m.perfil_id = p.id group by p.id
    union all
    select 'organizacion', o.id, o.saldo_creditos, coalesce(sum(m.creditos), 0)::int
    from organizacion o left join movimiento_credito m on m.organizacion_id = o.id group by o.id`)
  expect(rows.filter((row) => row.saldo !== row.movimientos)).toEqual([])
  // And every balance, lot, movement and paid order adds up in the credit lots (step 8.3).
  expect((await db.query('select * from privado.descuadres_lotes()')).rows).toEqual([])
}

// --- the quote ----------------------------------------------------------------

describe('the SQL quote', () => {
  const SERVICES: ServiceCode[] = ['CLIMA', 'TERRENO', 'IMAGENES', 'EVENTOS', 'INFORME']
  const subsets = Array.from({ length: 31 }, (_, mask) => SERVICES.filter((_, i) => (mask + 1) & (1 << i)))
  const AREAS = [0.5, 3.42, 25, 25.01, 30, 60, 81]
  const PERIODS: [string, string][] = [
    ['2025-10-16', '2026-10-15'], // last year
    ['2023-10-16', '2026-10-15'], // 3 years
    ['2018-10-16', '2026-10-15'], // 8 years: catalog price
    ['2015-07-01', '2026-10-15'], // the whole archive: factor capped at 1.5
    ['2021-04-10', '2026-10-15'], // 5.5 years
    ['2026-04-01', '2026-10-15'], // half a year: factor floored at 0.5
  ]

  it('prices every combination exactly as the frontend does (Tabla 10 calibration)', async () => {
    let compared = 0
    for (const services of subsets) {
      for (const areaKm2 of AREAS) {
        for (const [dateFrom, dateTo] of PERIODS) {
          const front = quoteRequest({ areaKm2, dateFrom, dateTo, services })
          const { rows } = await db.query<{ q: Quote }>('select cotizar($1, $2, $3, $4) as q', [areaKm2, dateFrom, dateTo, services])
          const sql = rows[0].q
          const key = `${services.join('+')} ${areaKm2} km² ${dateFrom}..${dateTo}`
          expect(sql.totalCredits, key).toBe(front.totalCredits)
          expect(sql.subtotalCredits, key).toBe(front.subtotalCredits)
          expect(sql.areaFactor, key).toBe(front.areaFactor)
          expect(sql.lines.map((l) => [l.task, l.credits, Number(l.periodFactor), l.products]), key).toEqual(
            front.lines.map((l) => [l.task, l.credits, l.periodFactor, l.products]),
          )
          expect(sql.groups, key).toEqual(front.groups)
          compared++
        }
      }
    }
    expect(compared).toBe(31 * AREAS.length * PERIODS.length)
  })

  it('is public, so the landing can show prices', async () => {
    const { rows } = await asRole<{ total: number }>(db, 'anon', null, `select (cotizar(3, '2018-10-16', '2026-10-15', '{INFORME}') ->> 'totalCredits')::int as total`)
    expect(rows[0].total).toBe(80)
  })
})

// --- sign-up and payments -----------------------------------------------------

describe('sign-up (P1)', () => {
  it('creates a pending profile from the form\'s metadata', async () => {
    const id = await signUp({ nombre: 'Valentina', tipo_usuario: 'avanzado' })
    expect(await profile(id)).toMatchObject({ estado: 'pendiente_pago', rol: 'usuario', saldo_creditos: 0, tipo_usuario_id: 2 })
  })

  it('metadata can never make anyone an admin', async () => {
    const id = await signUp({ rol: 'admin' })
    expect((await profile(id)).rol).toBe('usuario')
  })

  it('an organisation is created with its RUT, and its creator administers it', async () => {
    const id = await signUp({ tipo_cuenta: 'organizacion', organizacion: 'Municipalidad de Ejemplo', rut: '11.111.111-1' })
    const me = await profile(id)
    expect(me.rol).toBe('admin_org')
    const { rows } = await db.query<{ rut: string; nombre: string }>('select rut, nombre from organizacion where id = $1', [me.organizacion_id])
    expect(rows[0]).toEqual({ rut: '11111111-1', nombre: 'Municipalidad de Ejemplo' })
  })

  it('rejects an invalid or repeated RUT (CU-14)', async () => {
    expect(await rejection(() => signUp({ tipo_cuenta: 'organizacion', organizacion: 'Otra', rut: '76.123.456-1' }))).toMatchObject({ code: 'rut_invalido' })
    expect(await rejection(() => signUp({ tipo_cuenta: 'organizacion', organizacion: 'Copia', rut: '11111111-1' }))).toMatchObject({ code: 'rut_existente' })
  })
})

describe('payment orders (CU-15)', () => {
  it('CP-01: package x activates the account with 100 credits, once', async () => {
    const id = await signUp()
    expect(await rejection(() => order(id, '10x'))).toMatchObject({ code: 'alta_con_paquete_x' })

    const x = await order(id, 'x')
    expect(x).toMatchObject({ proposito: 'alta', beneficiario: 'cuenta', pasarela: 'flow', estado: 'pendiente', creditos: 100 })
    expect(x.url_pago).toBe(`/pago/simulado/${x.id}`)

    expect((await pay(id, x.id)).estado).toBe('pagada')
    // Gateways retry their webhooks: the second confirmation changes nothing.
    expect((await pay(id, x.id)).estado).toBe('pagada')
    expect(await profile(id)).toMatchObject({ estado: 'activa', saldo_creditos: 100 })
    await expectLedgersBalanced()
  })

  it('a rejected payment loads nothing and leaves the account pending', async () => {
    const id = await signUp()
    expect((await pay(id, (await order(id, 'x')).id, false)).estado).toBe('rechazada')
    expect(await profile(id)).toMatchObject({ estado: 'pendiente_pago', saldo_creditos: 0 })
  })

  it('an order unpaid after 15 minutes is cancelled, not paid', async () => {
    const id = await signUp()
    const x = await order(id, 'x')
    await db.query(`update orden_pago set creada_en = now() - interval '20 minutes', expira_en = now() - interval '5 minutes' where id = $1`, [x.id])
    expect((await pay(id, x.id)).estado).toBe('anulada')
    expect((await profile(id)).saldo_creditos).toBe(0)
  })

  it('a top-up adds to the balance; academic plans go through their gateway', async () => {
    const id = await activePerson()
    expect(await order(id, 'plan-laboratorio')).toMatchObject({ proposito: 'recarga', pasarela: 'khipu' })
    await pay(id, (await order(id, '10x')).id)
    expect((await profile(id)).saldo_creditos).toBe(1100)
    await expectLedgersBalanced()
  })

  it('nobody confirms someone else\'s order, and only the service role cancels expired ones', async () => {
    const owner = await signUp()
    const stranger = await activePerson()
    const x = await order(owner, 'x')
    expect(await rejection(() => pay(stranger, x.id))).toMatchObject({ code: 'orden_no_existe' })
    expect(await errorOf(() => as(stranger, 'select anular_ordenes_vencidas()'))).toMatch(/permission denied/)
    expect(await errorOf(() => asRole(db, 'anon', null, `select * from crear_orden('x')`))).toMatch(/permission denied/)
    expect(await errorOf(() => service('select anular_ordenes_vencidas()'))).toBeNull()
  })
})

// --- the organisation's pool (CU-19) --------------------------------------------

describe('the organisation\'s pool', () => {
  let admin: string
  let member: string
  let outsider: string

  beforeAll(async () => {
    admin = await signUp({ tipo_cuenta: 'organizacion', organizacion: 'Consultora Maullín SpA', rut: '76354912-7' })
    // Package x of an organisation fills its pool, through Khipu.
    const x = await order(admin, 'x')
    expect(x).toMatchObject({ beneficiario: 'organizacion', pasarela: 'khipu' })
    await pay(admin, x.id)
    await pay(admin, (await order(admin, '10x')).id)
    // A member joins the organisation (invitations come with the frontend; here, by hand).
    member = await activePerson()
    await db.query(`update perfil set tipo_cuenta = 'organizacion', organizacion_id = $1 where id = $2`, [(await profile(admin)).organizacion_id, member])
    outsider = await activePerson()
  })

  it('buys into the pool, not the admin\'s own balance', async () => {
    expect((await profile(admin)).saldo_creditos).toBe(0)
    const { rows } = await db.query<{ saldo_creditos: number }>('select saldo_creditos from organizacion where id = $1', [(await profile(admin)).organizacion_id])
    expect(rows[0].saldo_creditos).toBe(1100)
  })

  it('assigns: the pool and the member change together', async () => {
    await as(admin, 'select asignar_creditos($1, $2)', [member, 300])
    await as(admin, 'select asignar_creditos($1, $2)', [admin, 50])
    expect((await profile(member)).saldo_creditos).toBe(400)
    expect((await profile(admin)).saldo_creditos).toBe(50)
    const { rows } = await db.query<{ saldo_creditos: number }>('select saldo_creditos from organizacion where id = $1', [(await profile(admin)).organizacion_id])
    expect(rows[0].saldo_creditos).toBe(750)
    await expectLedgersBalanced()
  })

  it('cannot assign more than the pool has, or to someone outside', async () => {
    expect(await rejection(() => as(admin, 'select asignar_creditos($1, $2)', [member, 10_000]))).toMatchObject({ code: 'bolsa_insuficiente', data: { pool: 750 } })
    expect(await rejection(() => as(admin, 'select asignar_creditos($1, $2)', [outsider, 10]))).toMatchObject({ code: 'no_es_integrante' })
    expect(await rejection(() => as(admin, 'select asignar_creditos($1, $2)', [member, 0]))).toMatchObject({ code: 'creditos_invalidos' })
  })

  it('a member neither assigns nor buys: they ask', async () => {
    expect(await rejection(() => as(member, 'select asignar_creditos($1, $2)', [member, 10]))).toMatchObject({ code: 'sin_permiso' })
    expect(await rejection(() => order(member, '10x'))).toMatchObject({ code: 'sin_permiso' })
  })

  it('the monthly cap stops a query that would go over it', async () => {
    await as(admin, 'select fijar_tope_mensual($1, $2)', [member, 40])
    await reserve(member, ['IMAGENES'], { from: '2025-10-16', to: '2026-10-15' }) // 30
    expect(await rejection(() => reserve(member, ['TERRENO']))).toMatchObject({ code: 'tope_mensual', data: { remainingThisMonth: 10 } })
    await as(admin, 'select fijar_tope_mensual($1, $2)', [member, null])
    expect(await rejection(() => reserve(member, ['TERRENO']))).toBeNull()
  })
})

// --- queries --------------------------------------------------------------------

describe('reserving a query', () => {
  it('takes the quoted credits and writes the consumo movement, with every product pending', async () => {
    const id = await activePerson()
    const { rows } = await reserve(id, ['TERRENO', 'CLIMA'])
    expect(rows[0].creditos_reservados).toBe(30)
    expect((await profile(id)).saldo_creditos).toBe(70)
    const products = await db.query<{ codigo: string; estado: string }>(
      'select p.codigo, cp.estado from consulta_producto cp join producto p on p.id = cp.producto_id where cp.consulta_id = $1 order by p.id',
      [rows[0].id],
    )
    expect(products.rows).toEqual(['DEM', 'COB', 'TEMP', 'PRECIP', 'CLIMA_HIST'].map((codigo) => ({ codigo, estado: 'pendiente' })))
    await expectLedgersBalanced()
  })

  it('rejects with the frontend\'s codes', async () => {
    const normal = await activePerson()
    await reserve(normal, ['INFORME']) // 80 of the 100
    expect(await rejection(() => reserve(normal, ['INFORME']))).toEqual({ code: 'saldo_insuficiente', data: { missingCredits: 60 } })
    const issues = async (run: () => Promise<unknown>) => ((await rejection(run))?.data as { issues: { code: string }[] }).issues.map((issue) => issue.code)
    expect(await issues(() => reserve(normal, ['IMAGENES'], { area: SANTIAGO_30KM2 }))).toEqual(['area_excede_tipo'])
    expect(await issues(() => reserve(normal, []))).toEqual(['sin_servicios'])
    expect(await issues(() => reserve(normal, ['EVENTOS'], { from: '2026-06-01', to: '2026-10-15' }))).toEqual(['periodo_corto'])
    expect(await issues(() => reserve(normal, ['TERRENO'], { compare: ['2023-09-01', '2023-10-31'] }))).toEqual(['comparacion_sin_imagenes'])
    expect(await issues(() => reserve(normal, ['IMAGENES'], { compare: ['2026-09-01', '2026-10-30'] }))).toEqual(['comparacion_invalida'])
    expect(await issues(() => reserve(normal, ['IMAGENES'], { from: '2014-01-01' }))).toEqual(['fechas_invalidas'])
    const bowtie = { type: 'Polygon', coordinates: [[[-70.64, -33.43], [-70.62, -33.4466], [-70.62, -33.43], [-70.64, -33.4466], [-70.64, -33.43]]] }
    expect(await issues(() => reserve(normal, ['IMAGENES'], { area: bowtie }))).toEqual(['area_invalida'])
    expect((await profile(normal)).saldo_creditos).toBe(20)
  })

  it('an advanced account pays double above 25 km²; a service switched off is refused (CU-09)', async () => {
    const advanced = await activePerson({ tipo_usuario: 'avanzado' }, ['10x'])
    const { rows } = await reserve(advanced, ['IMAGENES'], { area: SANTIAGO_30KM2 })
    expect(rows[0].creditos_reservados).toBe(60)
    await db.exec(`update producto set activo = false where codigo = 'ALUV'`)
    const refused = await rejection(() => reserve(advanced, ['EVENTOS']))
    await db.exec(`update producto set activo = true where codigo = 'ALUV'`)
    expect(refused?.data).toEqual({ issues: [{ code: 'servicio_no_disponible', service: 'EVENTOS' }] })
  })

  it('only the API reserves and settles, with the service role', async () => {
    const id = await activePerson()
    expect(await errorOf(() => as(id, 'select reservar_consulta($1, $2, $3, $4, $5)', [id, JSON.stringify(SANTIAGO_3KM2), '2025-10-16', '2026-10-15', ['IMAGENES']]))).toMatch(
      /permission denied/,
    )
    expect(await errorOf(() => as(id, `select liquidar_consulta('00000000-0000-4000-8000-000000000000')`))).toMatch(/permission denied/)
  })
})

describe('reviewing a request before the catalog (step 3.3)', () => {
  interface Review {
    issues: { code: string }[]
    areaKm2: number
    bbox?: number[]
    tasks?: string[]
  }

  function review(user: string, services: ServiceCode[], options: { area?: object; from?: string; to?: string; compare?: [string, string] } = {}) {
    return service<{ r: Review }>('select revisar_consulta($1, $2, $3, $4, $5, $6, $7) as r', [
      user,
      JSON.stringify(options.area ?? SANTIAGO_3KM2),
      options.from ?? '2018-10-16',
      options.to ?? '2026-10-15',
      services,
      options.compare?.[0] ?? null,
      options.compare?.[1] ?? null,
    ]).then(({ rows }) => rows[0].r)
  }

  it('gives the bounding box and the tasks, and writes nothing', async () => {
    const id = await activePerson()
    const before = await db.query<{ n: number }>('select count(*)::int as n from consulta')
    const result = await review(id, ['IMAGENES', 'EVENTOS'])
    expect(result.issues).toEqual([])
    expect(result.areaKm2).toBeCloseTo(3.4, 0)
    expect(result.bbox?.map((value) => Math.round(value * 10000) / 10000)).toEqual([-70.64, -33.4466, -70.62, -33.43])
    expect(result.tasks).toEqual(['opticalRecent', 'radarHistory', 'opticalSeasons'])
    expect((await db.query<{ n: number }>('select count(*)::int as n from consulta')).rows[0].n).toBe(before.rows[0].n)
    expect((await profile(id)).saldo_creditos).toBe(100)
  })

  it('returns the same issues reservar_consulta would reject with', async () => {
    const id = await activePerson()
    expect((await review(id, ['IMAGENES'], { area: SANTIAGO_30KM2 })).issues.map((issue) => issue.code)).toEqual(['area_excede_tipo'])
    const atSea = { type: 'Polygon', coordinates: [[[-72.5, -33.0], [-72.48, -33.0], [-72.48, -33.02], [-72.5, -33.02], [-72.5, -33.0]]] }
    expect((await review(id, ['IMAGENES'], { area: atSea })).issues.map((issue) => issue.code)).toEqual(['fuera_de_chile'])
    expect((await review(id, ['IMAGENES'], { area: { type: 'Point', coordinates: [-70.6, -33.4] } })).issues).toEqual([{ code: 'area_invalida' }])
  })

  it('an account that is not active is rejected, and only the service role may ask', async () => {
    const pending = await signUp()
    expect(await rejection(() => review(pending, ['IMAGENES']))).toMatchObject({ code: 'cuenta_inactiva' })
    expect(await errorOf(() => as(pending, `select revisar_consulta($1, '{}'::jsonb, '2025-10-16', '2026-10-15', '{IMAGENES}')`, [pending]))).toMatch(/permission denied/)
  })
})

describe('the work queues (step 3.2)', () => {
  /** The tasks waiting in a queue for one query, in the order they were sent. */
  async function queued(queue: 'consultas_rapidas' | 'consultas_historicas', consulta: string) {
    const { rows } = await db.query<{ tarea: string }>(
      `select message ->> 'tarea' as tarea from pgmq.q_${queue} where message ->> 'consulta' = $1 order by msg_id`,
      [consulta],
    )
    return rows.map((row) => row.tarea)
  }

  it('both queues exist', async () => {
    const { rows } = await db.query<{ queue_name: string }>('select queue_name from pgmq.list_queues() order by queue_name')
    expect(rows.map((row) => row.queue_name)).toEqual(['consultas_historicas', 'consultas_rapidas'])
  })

  it('a reserved query sends one message per task, to the queue of its group', async () => {
    const id = await activePerson()
    const quick = (await reserve(id, ['IMAGENES', 'TERRENO'])).rows[0].id
    expect(await queued('consultas_rapidas', quick)).toEqual(['terrain', 'opticalRecent'])
    expect(await queued('consultas_historicas', quick)).toEqual([])

    const rich = await activePerson({}, ['10x'])
    const full = (await reserve(rich, ['INFORME'])).rows[0].id
    expect(await queued('consultas_rapidas', full)).toEqual(['climateSeries', 'terrain', 'opticalRecent'])
    expect(await queued('consultas_historicas', full)).toEqual(['radarHistory', 'opticalSeasons', 'climateHistory'])
    const { rows } = await db.query<{ message: unknown }>(`select message from pgmq.q_consultas_historicas where message ->> 'consulta' = $1 limit 1`, [full])
    expect(rows[0].message).toEqual({ consulta: full, tarea: 'radarHistory' })
  })

  it('a rejected query leaves no message', async () => {
    const id = await activePerson()
    await reserve(id, ['INFORME']) // 80 of the 100
    const before = await db.query<{ n: number }>('select (select count(*) from pgmq.q_consultas_rapidas) + (select count(*) from pgmq.q_consultas_historicas) as n')
    expect(await rejection(() => reserve(id, ['INFORME']))).toMatchObject({ code: 'saldo_insuficiente' })
    const after = await db.query<{ n: number }>('select (select count(*) from pgmq.q_consultas_rapidas) + (select count(*) from pgmq.q_consultas_historicas) as n')
    expect(after.rows[0].n).toBe(before.rows[0].n)
  })

  it('if the message cannot be sent, nothing is reserved', async () => {
    const id = await activePerson()
    await db.query(`select pgmq.drop_queue('consultas_historicas')`)
    const error = await errorOf(() => reserve(id, ['EVENTOS'], { from: '2018-10-16' }))
    await db.query(`select pgmq.create('consultas_historicas')`)
    expect(error).toMatch(/q_consultas_historicas/)
    expect((await profile(id)).saldo_creditos).toBe(100)
    const left = await db.query('select 1 from consulta where perfil_id = $1', [id])
    expect(left.rows).toHaveLength(0)
    await expectLedgersBalanced()
  })

  it('a worker reads a task, hides it while working and deletes it when done', async () => {
    const id = await activePerson()
    const consulta = (await reserve(id, ['TERRENO'])).rows[0].id
    const read = await db.query<{ msg_id: number; read_ct: number; message: { consulta: string; tarea: string } }>(
      `select * from pgmq.read('consultas_rapidas', 60, 100) where message ->> 'consulta' = $1`,
      [consulta],
    )
    expect(read.rows).toHaveLength(1)
    expect(read.rows[0]).toMatchObject({ read_ct: 1, message: { consulta, tarea: 'terrain' } })
    // Invisible to other workers until the 60 s run out.
    const again = await db.query(`select * from pgmq.read('consultas_rapidas', 60, 100) where message ->> 'consulta' = $1`, [consulta])
    expect(again.rows).toHaveLength(0)
    await db.query(`select pgmq.delete('consultas_rapidas', $1::bigint)`, [read.rows[0].msg_id])
    expect(await queued('consultas_rapidas', consulta)).toEqual([])
  })

  it('the API roles cannot touch the queues', async () => {
    for (const role of ['anon', 'authenticated', 'service_role']) {
      const { rows } = await db.query<{ usage: boolean }>(`select has_schema_privilege($1, 'pgmq', 'usage') as usage`, [role])
      expect(rows[0].usage, role).toBe(false)
    }
    const id = await activePerson()
    expect(await errorOf(() => as(id, `select pgmq.send('consultas_rapidas', '{}'::jsonb)`))).toMatch(/permission denied/)
  })
})

describe('the worker of the fast queue (step 4.4)', () => {
  interface Task {
    msg_id: number
    intentos: number
    consulta_id: string
    tarea_codigo: string
  }

  /** Takes every waiting fast task and keeps those of one query. */
  async function take(consulta: string) {
    const { rows } = await service<Task>(`select * from tomar_tareas('consultas_rapidas', 100, 120)`)
    return rows.filter((row) => row.consulta_id === consulta)
  }

  const complete = (consulta: string, tarea: string, productos: object[]) =>
    service<{ estado: string; creditos_cobrados: number | null }>('select * from completar_tarea($1, $2, $3)', [consulta, tarea, JSON.stringify(productos)])

  const result = (clave: string, proveedor = 'Microsoft Planetary Computer') => ({ clave, ruta: `${clave}/producto.json`, fecha_dato: '2021-04-22', proveedor })

  it('the results bucket is private and takes the reports too', async () => {
    const { rows } = await db.query<{ public: boolean; allowed_mime_types: string[] }>(`select public, allowed_mime_types from storage.buckets where id = 'resultados'`)
    expect(rows).toEqual([{ public: false, allowed_mime_types: ['image/png', 'image/tiff', 'text/csv', 'application/json', 'application/pdf'] }])
  })

  it('taking a task hides it, counts the attempt and marks the query procesando', async () => {
    const id = await activePerson()
    const consulta = (await reserve(id, ['TERRENO', 'IMAGENES'])).rows[0].id
    const tasks = await take(consulta)
    expect(tasks.map((task) => [task.tarea_codigo, task.intentos])).toEqual([['terrain', 1], ['opticalRecent', 1]])
    expect(await take(consulta)).toEqual([])
    const { rows } = await db.query<{ estado: string }>('select estado from consulta where id = $1', [consulta])
    expect(rows[0].estado).toBe('procesando')

    await service('select archivar_tarea($1, $2)', ['consultas_rapidas', tasks[0].msg_id])
    const archived = await db.query('select 1 from pgmq.a_consultas_rapidas where msg_id = $1', [tasks[0].msg_id])
    expect(archived.rows).toHaveLength(1)
  })

  it('the last task settles: delivered tasks are charged, failed ones refunded', async () => {
    const id = await activePerson()
    const consulta = (await reserve(id, ['TERRENO', 'IMAGENES'])).rows[0].id
    expect((await profile(id)).saldo_creditos).toBe(50)

    const first = await complete(consulta, 'terrain', [
      { producto: 'DEM', estado: 'listo', resultado: result(`clave-dem-${consulta}`) },
      { producto: 'COB', estado: 'listo', resultado: result(`clave-cob-${consulta}`) },
    ])
    // The images are still pending: nothing settled yet.
    expect(first.rows[0]).toMatchObject({ creditos_cobrados: null })

    const last = await complete(consulta, 'opticalRecent', [
      { producto: 'IMG', estado: 'no_disponible', mensaje: 'Sin imágenes despejadas en esas fechas; no se cobró.' },
      { producto: 'NDVI', estado: 'no_disponible', mensaje: 'Sin imágenes despejadas en esas fechas; no se cobró.' },
    ])
    expect(last.rows[0]).toMatchObject({ estado: 'parcial', creditos_cobrados: 20 })
    expect((await profile(id)).saldo_creditos).toBe(80)

    const products = await db.query<{ codigo: string; estado: string; ruta: string | null; mensaje_error: string | null }>(
      `select p.codigo, cp.estado, r.ruta_storage as ruta, cp.mensaje_error from consulta_producto cp
       join producto p on p.id = cp.producto_id left join resultado r on r.id = cp.resultado_id
       where cp.consulta_id = $1 order by p.id`,
      [consulta],
    )
    expect(products.rows.map((row) => [row.codigo, row.estado, row.ruta !== null])).toEqual([
      ['IMG', 'no_disponible', false],
      ['NDVI', 'no_disponible', false],
      ['DEM', 'listo', true],
      ['COB', 'listo', true],
    ])
    expect(products.rows[0].mensaje_error).toMatch(/no se cobró/)

    // Completing again after the settlement changes nothing.
    await complete(consulta, 'terrain', [{ producto: 'DEM', estado: 'no_disponible' }])
    expect((await profile(id)).saldo_creditos).toBe(80)
    await expectLedgersBalanced()
  })

  it('a cached result is reused without a new row, and the query is completada', async () => {
    const id = await activePerson()
    const first = (await reserve(id, ['TERRENO'])).rows[0].id
    await complete(first, 'terrain', [
      { producto: 'DEM', estado: 'listo', resultado: result(`clave-dem-cache-${first}`) },
      { producto: 'COB', estado: 'listo', resultado: result(`clave-cob-cache-${first}`) },
    ])
    const cached = await db.query<{ id: string; codigo: string }>(
      `select r.id, p.codigo from resultado r join producto p on p.id = r.producto_id where r.clave_cache like $1`,
      [`%cache-${first}`],
    )
    const second = (await reserve(id, ['TERRENO'])).rows[0].id
    const done = await complete(
      second,
      'terrain',
      cached.rows.map((row) => ({ producto: row.codigo, estado: 'desde_cache', resultado_id: row.id })),
    )
    expect(done.rows[0]).toMatchObject({ estado: 'completada', creditos_cobrados: 20 })
    const count = await db.query<{ n: number }>(`select count(*)::int as n from resultado where clave_cache like $1`, [`%cache-${first}`])
    expect(count.rows[0].n).toBe(2)
  })

  it('a product of another task is refused', async () => {
    const id = await activePerson()
    const consulta = (await reserve(id, ['TERRENO'])).rows[0].id
    expect(await rejection(() => complete(consulta, 'terrain', [{ producto: 'IMG', estado: 'listo' }]))).toMatchObject({ code: 'producto_ajeno' })
  })

  it('three failures in a row open a provider for 5 minutes; a success closes it (Tabla 33)', async () => {
    const record = (ok: boolean) =>
      service<{ estado: string; fallos_seguidos: number; bloqueado: boolean }>(
        `select estado, fallos_seguidos, bloqueado_hasta > now() + interval '4 minutes' as bloqueado from registrar_proveedor('NASA POWER', $1)`,
        [ok],
      ).then(({ rows }) => rows[0])
    expect(await record(false)).toEqual({ estado: 'degradado', fallos_seguidos: 1, bloqueado: null })
    await record(false)
    expect(await record(false)).toEqual({ estado: 'no_disponible', fallos_seguidos: 3, bloqueado: true })
    expect(await record(true)).toEqual({ estado: 'operativo', fallos_seguidos: 0, bloqueado: null })
  })

  it('only the service role runs the worker\'s functions', async () => {
    const id = await activePerson()
    for (const sql of [
      `select * from tomar_tareas('consultas_rapidas')`,
      `select archivar_tarea('consultas_rapidas', 1)`,
      `select completar_tarea('00000000-0000-4000-8000-000000000000', 'terrain', '[]')`,
      `select registrar_proveedor('NASA POWER', true)`,
    ]) {
      expect(await errorOf(() => as(id, sql)), sql).toMatch(/permission denied/)
    }
  })
})

describe('waking the worker up (step 4.5)', () => {
  const SECRET = 'x'.repeat(40)
  const URL_WORKER = 'https://geoclick.example/worker/rapida'

  async function calls() {
    const { rows } = await db.query<{ id: number; url: string; headers: Record<string, string>; timeout_milliseconds: number }>(
      'select * from net.http_request_queue order by id',
    )
    return rows
  }

  it('until it is configured, queueing calls nobody', async () => {
    const before = (await calls()).length
    const id = await activePerson()
    await reserve(id, ['TERRENO'])
    expect((await calls()).length).toBe(before)
    const { rows } = await db.query<{ id: number | null }>('select privado.llamar_worker() as id')
    expect(rows[0].id).toBeNull()
  })

  it('only https and a long secret are accepted, and only from the service role', async () => {
    expect(await rejection(() => service(`select configurar_worker('http://geoclick.example/worker/rapida', $1)`, [SECRET]))).toMatchObject({
      code: 'configuracion_invalida',
    })
    expect(await rejection(() => service('select configurar_worker($1, $2)', [URL_WORKER, 'corto']))).toMatchObject({ code: 'configuracion_invalida' })
    const id = await activePerson()
    expect(await errorOf(() => as(id, 'select configurar_worker($1, $2)', [URL_WORKER, SECRET]))).toMatch(/permission denied/)
  })

  it('once configured, each fast task queued makes one call with the secret (historical ones: step 5.2)', async () => {
    await service('select configurar_worker($1, $2)', [URL_WORKER, 'y'.repeat(40)])
    // Configuring again replaces the values instead of adding secrets.
    await service('select configurar_worker($1, $2)', [URL_WORKER, SECRET])
    const { rows: secrets } = await db.query<{ n: number }>(`select count(*)::int as n from vault.secrets where name like 'geoclick_worker_%'`)
    expect(secrets[0].n).toBe(2)

    const before = (await calls()).length
    const id = await activePerson()
    await reserve(id, ['TERRENO', 'IMAGENES'])
    const made = (await calls()).slice(before)
    expect(made).toHaveLength(2)
    // pg_net hangs up after 3 s and the worker keeps running (step 5.6).
    expect(made[0]).toMatchObject({ url: URL_WORKER, timeout_milliseconds: 3000 })
    expect(made[0].headers['X-Worker-Secret']).toBe(SECRET)

    const rich = await activePerson({}, ['10x'])
    const beforeEvents = (await calls()).length
    await reserve(rich, ['EVENTOS'])
    // Since step 5.2 each historical task wakes the historical worker.
    expect((await calls()).slice(beforeEvents).map((call) => call.url)).toEqual([
      'https://geoclick.example/worker/historica',
      'https://geoclick.example/worker/historica',
    ])
  })

  it('a rejected reservation calls nobody', async () => {
    const id = await activePerson()
    await reserve(id, ['INFORME'])
    const before = (await calls()).length
    expect(await rejection(() => reserve(id, ['INFORME']))).toMatchObject({ code: 'saldo_insuficiente' })
    expect((await calls()).length).toBe(before)
  })

  it('the sweep calls only when a fast task is waiting, every minute', async () => {
    await db.query(`select pgmq.purge_queue('consultas_rapidas')`)
    const sweep = () => db.query<{ id: number | null }>('select privado.barrer_cola_rapida() as id').then(({ rows }) => rows[0]?.id ?? null)
    expect(await sweep()).toBeNull()
    await db.query(`select pgmq.send('consultas_rapidas', '{"consulta": "00000000-0000-4000-8000-000000000000", "tarea": "terrain"}')`)
    expect(await sweep()).not.toBeNull()
    // A task taken by a worker is hidden: no call until its visibility timeout runs out.
    await service(`select * from tomar_tareas('consultas_rapidas', 10, 120)`)
    expect(await sweep()).toBeNull()

    const { rows } = await db.query<{ schedule: string; command: string }>(`select schedule, command from cron.job where jobname = 'geoclick-barrido-cola-rapida'`)
    expect(rows).toEqual([{ schedule: '* * * * *', command: 'select privado.barrer_cola_rapida()' }])
  })
})

describe('shared Planetary Computer tokens (step 4.7)', () => {
  const tokens = () => service<{ url: string; token: string }>('select url, token from tokens_sas() order by url').then(({ rows }) => rows)
  const save = (url: string, token: string, expiry: string) => service('select guardar_token_sas($1, $2, $3::timestamptz)', [url, token, expiry])

  it('a saved token is shared until two minutes before it expires', async () => {
    await save('https://pc/token/a/1', 'sv=nuevo', new Date(Date.now() + 40 * 60_000).toISOString())
    await save('https://pc/token/a/2', 'sv=casi', new Date(Date.now() + 60_000).toISOString())
    expect(await tokens()).toEqual([{ url: 'https://pc/token/a/1', token: 'sv=nuevo' }])
  })

  it('a newer token replaces the stored one; an older one does not', async () => {
    const url = 'https://pc/token/b/1'
    await save(url, 'sv=primero', new Date(Date.now() + 30 * 60_000).toISOString())
    await save(url, 'sv=viejo', new Date(Date.now() + 10 * 60_000).toISOString())
    expect((await tokens()).find((row) => row.url === url)?.token).toBe('sv=primero')
    await save(url, 'sv=segundo', new Date(Date.now() + 45 * 60_000).toISOString())
    expect((await tokens()).find((row) => row.url === url)?.token).toBe('sv=segundo')
  })

  it('every 10 minutes the worker is asked to renew them, with the secret', async () => {
    const { rows: jobs } = await db.query<{ schedule: string; command: string }>(`select schedule, command from cron.job where jobname = 'geoclick-renovar-tokens-sas'`)
    expect(jobs).toEqual([{ schedule: '*/10 * * * *', command: "select privado.llamar_worker('tokens')" }])
    const { rows } = await db.query<{ id: number }>(`select privado.llamar_worker('tokens') as id`)
    const { rows: call } = await db.query<{ url: string; headers: Record<string, string> }>('select url, headers from net.http_request_queue where id = $1', [rows[0].id])
    // Vault holds .../worker/rapida (configured in step 4.5's tests); the renewal goes next to it.
    expect(call[0].url).toBe('https://geoclick.example/worker/tokens')
    expect(call[0].headers['X-Worker-Secret']).toBeDefined()
    expect(await rejection(() => db.query(`select privado.llamar_worker('otra')`))).toMatchObject({ code: 'ruta_desconocida' })
  })

  it('only the service role reads or writes them', async () => {
    const id = await activePerson()
    expect(await errorOf(() => as(id, 'select * from tokens_sas()'))).toMatch(/permission denied/)
    expect(await errorOf(() => as(id, `select guardar_token_sas('u', 't', now())`))).toMatch(/permission denied/)
    expect(await errorOf(() => as(id, 'select * from privado.token_sas'))).toMatch(/permission denied/)
  })
})

describe('files kept 24 hours, figures for good (step 6.6)', () => {
  const complete = (consulta: string, tarea: string, productos: object[]) =>
    service('select * from completar_tarea($1, $2, $3)', [consulta, tarea, JSON.stringify(productos)])
  const result = (clave: string) => ({ clave, ruta: `${clave}/producto.json`, fecha_dato: '2021-04-22', proveedor: 'Microsoft Planetary Computer' })
  const hoursLeft = (clave: string) =>
    db.query<{ h: string; borrados: boolean }>(
      'select round(extract(epoch from expira_en - now()) / 3600) as h, archivos_borrados_en is not null as borrados from resultado where clave_cache = $1', [clave])
      .then(({ rows }) => rows[0])

  async function deliver(clave: string) {
    const id = await activePerson()
    const consulta = (await reserve(id, ['TERRENO'])).rows[0].id
    await complete(consulta, 'terrain', [
      { producto: 'DEM', estado: 'listo', resultado: result(`${clave}-dem`) },
      { producto: 'COB', estado: 'listo', resultado: result(`${clave}-cob`) },
    ])
    return consulta
  }

  it('a new result keeps its files 24 hours; served from the cache, it gets 24 more', async () => {
    await deliver('v1')
    expect(await hoursLeft('v1-dem')).toEqual({ h: '24', borrados: false })
    await db.query(`update resultado set expira_en = now() + interval '2 hours' where clave_cache = 'v1-dem'`)
    const { rows } = await db.query<{ id: string }>(`select id from resultado where clave_cache = 'v1-dem'`)
    const id = await activePerson()
    const again = (await reserve(id, ['TERRENO'])).rows[0].id
    await complete(again, 'terrain', [
      { producto: 'DEM', estado: 'desde_cache', resultado_id: rows[0].id },
      { producto: 'COB', estado: 'listo', resultado: result('v1b-cob') },
    ])
    expect(await hoursLeft('v1-dem')).toEqual({ h: '24', borrados: false })
  })

  it('the worker takes the expired results once; the query keeps them; a recomputation brings the files back', async () => {
    const consulta = await deliver('v2')
    await db.query(`update resultado set expira_en = now() - interval '1 minute' where clave_cache like 'v2-%'`)
    const taken = await service<{ clave_cache: string }>('select clave_cache from tomar_resultados_vencidos(100)')
    expect(taken.rows.map((r) => r.clave_cache).filter((c) => c.startsWith('v2-')).sort()).toEqual(['v2-cob', 'v2-dem'])
    expect((await service<{ clave_cache: string }>('select clave_cache from tomar_resultados_vencidos(100)')).rows.filter((r) => r.clave_cache.startsWith('v2-'))).toEqual([])
    // The query still points at its results (their producto.json, its figures, stays).
    const products = await db.query<{ estado: string; con_resultado: boolean }>(
      'select estado, resultado_id is not null as con_resultado from consulta_producto where consulta_id = $1', [consulta])
    expect(products.rows).toEqual([{ estado: 'listo', con_resultado: true }, { estado: 'listo', con_resultado: true }])
    expect(await hoursLeft('v2-dem')).toMatchObject({ borrados: true })
    // The same area computed again: the result is renewed, files and 24 hours included.
    await deliver('v2')
    expect(await hoursLeft('v2-dem')).toEqual({ h: '24', borrados: false })
  })

  it('expired reports are taken and removed; only the worker may take anything', async () => {
    const id = await activePerson()
    const consulta = (await reserve(id, ['TERRENO'])).rows[0].id
    await service('select guardar_reporte($1, $2)', [consulta, `reportes/${consulta}.pdf`])
    await db.query(`update reporte set expira_en = now() - interval '1 minute' where consulta_id = $1`, [consulta])
    const taken = await service<{ ruta_storage: string }>('select * from tomar_reportes_vencidos(100)')
    expect(taken.rows.map((r) => r.ruta_storage)).toContain(`reportes/${consulta}.pdf`)
    expect((await db.query('select 1 from reporte where consulta_id = $1', [consulta])).rows).toEqual([])
    expect(await errorOf(() => as(id, 'select * from tomar_resultados_vencidos(1)'))).toMatch(/permission denied/)
    expect(await errorOf(() => as(id, 'select * from tomar_reportes_vencidos(1)'))).toMatch(/permission denied/)
  })

  it('every 15 minutes the clean-up is called, only when something expired', async () => {
    const sweep = () => db.query<{ id: number | null }>('select privado.barrer_vencidos() as id').then(({ rows }) => rows[0]?.id ?? null)
    await service('select * from tomar_resultados_vencidos(10000)')
    await service('select * from tomar_reportes_vencidos(10000)')
    expect(await sweep()).toBeNull()
    await deliver('v3')
    await db.query(`update resultado set expira_en = now() - interval '1 minute' where clave_cache = 'v3-dem'`)
    const id = await sweep()
    const { rows } = await db.query<{ url: string; timeout_milliseconds: number }>('select url, timeout_milliseconds from net.http_request_queue where id = $1', [id])
    expect(rows).toEqual([{ url: 'https://geoclick.example/worker/limpieza', timeout_milliseconds: 3000 }])
    const { rows: jobs } = await db.query<{ schedule: string; command: string }>(`select schedule, command from cron.job where jobname = 'geoclick-limpieza-vencidos'`)
    expect(jobs).toEqual([{ schedule: '*/15 * * * *', command: 'select privado.barrer_vencidos()' }])
  })
})

describe('support handles incidents (step 6.4)', () => {
  async function incident(owner: string) {
    const { rows } = await db.query<{ id: string }>(
      `insert into incidencia (perfil_id, origen, descripcion) values ($1, 'usuario', 'La capa NDVI se ve en blanco') returning id`, [owner])
    return rows[0].id
  }
  async function admin() {
    const id = await activePerson()
    await db.query(`update perfil set rol = 'admin' where id = $1`, [id])
    return id
  }
  const read = (id: string) =>
    db.query<{ prioridad: string; estado: string; respuesta: string | null; respondida: boolean }>(
      'select prioridad, estado, respuesta, respondida_en is not null as respondida from incidencia where id = $1', [id]).then(({ rows }) => rows[0])

  it('classifying puts it en curso; the first answer is timed once; resolving needs an answer', async () => {
    const support = await admin()
    const id = await incident(await activePerson())
    await as(support, `select gestionar_incidencia($1, 'P3')`, [id])
    expect(await read(id)).toEqual({ prioridad: 'P3', estado: 'en_curso', respuesta: null, respondida: false })
    expect(await rejection(() => as(support, `select gestionar_incidencia($1, 'P3', null, true)`, [id]))).toMatchObject({ code: 'falta_respuesta' })
    await as(support, `select gestionar_incidencia($1, 'P2', '  Revisamos la caché del celular.  ')`, [id])
    const first = await db.query<{ t: string }>('select respondida_en::text as t from incidencia where id = $1', [id])
    expect(await read(id)).toEqual({ prioridad: 'P2', estado: 'en_curso', respuesta: 'Revisamos la caché del celular.', respondida: true })
    await as(support, `select gestionar_incidencia($1, 'P2', 'Corregido: la capa se ve.', true)`, [id])
    const second = await db.query<{ t: string }>('select respondida_en::text as t from incidencia where id = $1', [id])
    expect(await read(id)).toMatchObject({ estado: 'resuelta', respuesta: 'Corregido: la capa se ve.' })
    // K7 measures the first answer: a later one does not move it.
    expect(second.rows[0].t).toBe(first.rows[0].t)
  })

  it('a closed incident stays closed; only the admin handles them', async () => {
    const support = await admin()
    const owner = await activePerson()
    const id = await incident(owner)
    expect(await rejection(() => as(owner, `select gestionar_incidencia($1, 'P1')`, [id]))).toMatchObject({ code: 'sin_permiso' })
    await as(support, `select gestionar_incidencia($1, 'P4', 'Listo.', true)`, [id])
    await as(owner, 'select confirmar_cierre_incidencia($1)', [id])
    expect(await rejection(() => as(support, `select gestionar_incidencia($1, 'P1', 'Otra cosa')`, [id]))).toMatchObject({ code: 'incidencia_cerrada' })
    expect(await rejection(() => as(support, `select gestionar_incidencia(gen_random_uuid(), 'P1')`))).toMatchObject({ code: 'incidencia_no_existe' })
  })
})

describe('the PDF report of a query (step 6.2)', () => {
  it('the worker records it for 24 hours (step 6.6); asking again later renews it', async () => {
    const id = await activePerson()
    const { id: query } = (await reserve(id, ['TERRENO'])).rows[0]
    await service('select guardar_reporte($1, $2)', [query, `reportes/${query}.pdf`])
    const first = await as<{ ruta_storage: string; dias: number }>(id,
      'select ruta_storage, round(extract(epoch from expira_en - creado_en) / 3600) as dias from reporte where consulta_id = $1', [query])
    expect(first.rows).toEqual([{ ruta_storage: `reportes/${query}.pdf`, dias: '24' }])
    await service('select guardar_reporte($1, $2)', [query, `reportes/${query}-2.pdf`])
    const again = await service<{ n: number; ruta_storage: string }>('select count(*)::int as n, max(ruta_storage) as ruta_storage from reporte where consulta_id = $1', [query])
    expect(again.rows).toEqual([{ n: 1, ruta_storage: `reportes/${query}-2.pdf` }])
  })

  it("only the worker writes it, and nobody reads another person's", async () => {
    const owner = await activePerson()
    const other = await activePerson()
    const { id: query } = (await reserve(owner, ['TERRENO'])).rows[0]
    expect(await errorOf(() => as(owner, 'select guardar_reporte($1, $2)', [query, 'x.pdf']))).toMatch(/permission denied/)
    await service('select guardar_reporte($1, $2)', [query, 'reportes/x.pdf'])
    expect((await as(other, 'select * from reporte where consulta_id = $1', [query])).rows).toEqual([])
    expect((await as(owner, 'select * from reporte where consulta_id = $1', [query])).rows).toHaveLength(1)
  })
})

describe('the climate record per model cell (step 5.5)', () => {
  const cell = (lat: number, lon: number) =>
    service<{ fuente: string; desde: string; hasta: string; serie: { precip_mm: number[] } }>(
      `select fuente, desde::text, hasta::text, serie from clima_celda($1, $2)`, [lat, lon]).then(({ rows }) => rows[0])
  const save = (lat: number, lon: number, hasta: string, precip: number[]) =>
    service('select guardar_clima_celda($1, $2, 18, $3, $4::date, $5::date, $6::jsonb)',
      [lat, lon, 'ERA5/ERA5-Land vía Open-Meteo', '1981-01-01', hasta, JSON.stringify({ precip_mm: precip })])

  it('a saved cell is found by its centre, to five decimals', async () => {
    expect(await cell(-41.511425, -72.75214)).toBeUndefined()
    await save(-41.511425, -72.75214, '1981-01-03', [0, 1.5, null as unknown as number])
    expect(await cell(-41.5114252, -72.7521401)).toEqual({
      fuente: 'ERA5/ERA5-Land vía Open-Meteo', desde: '1981-01-01', hasta: '1981-01-03', serie: { precip_mm: [0, 1.5, null] },
    })
    expect(await cell(-41.5, -72.75)).toBeUndefined()
  })

  it('a longer record replaces the stored one; a shorter one does not', async () => {
    await save(-33.637962, -70.459076, '2026-10-15', [1, 2])
    await save(-33.637962, -70.459076, '2026-09-01', [9])
    expect((await cell(-33.637962, -70.459076))?.hasta).toBe('2026-10-15')
    await save(-33.637962, -70.459076, '2026-10-25', [1, 2, 3])
    expect((await cell(-33.637962, -70.459076))?.serie.precip_mm).toEqual([1, 2, 3])
  })

  it('only the service role reads or writes it', async () => {
    const id = await activePerson()
    expect(await errorOf(() => as(id, 'select * from clima_celda(0, 0)'))).toMatch(/permission denied/)
    expect(await errorOf(() => as(id, `select guardar_clima_celda(0, 0, 0, 'f', '2020-01-01', '2020-01-01', '{}')`))).toMatch(/permission denied/)
    expect(await errorOf(() => as(id, 'select * from privado.clima_celda'))).toMatch(/permission denied/)
  })
})

describe('the historical queue (step 5.2)', () => {
  const calls = () => db.query<{ url: string }>('select url from net.http_request_queue order by id').then(({ rows }) => rows.map((row) => row.url))

  it('each historical task queued wakes the historical worker; each fast one, the fast worker', async () => {
    const before = (await calls()).length
    const rich = await activePerson({}, ['10x'])
    await reserve(rich, ['TERRENO', 'EVENTOS'])
    const made = (await calls()).slice(before)
    expect(made).toEqual([
      'https://geoclick.example/worker/rapida',
      'https://geoclick.example/worker/historica',
      'https://geoclick.example/worker/historica',
    ])
  })

  it('pg_net hangs up on every worker call after 3 s, so none holds the next batch (step 5.6)', async () => {
    const { rows } = await db.query<{ url: string; timeout_milliseconds: number }>(
      'select url, timeout_milliseconds from net.http_request_queue order by id desc limit 3')
    const timeouts = Object.fromEntries(rows.map((row) => [row.url.split('/').pop(), row.timeout_milliseconds]))
    expect(timeouts).toEqual({ rapida: 3000, historica: 3000 })
  })

  it('a worker takes only the task it asks for; the rest stay visible and untouched', async () => {
    await db.query(`select pgmq.purge_queue('consultas_historicas')`)
    const rich = await activePerson({}, ['10x'])
    const consulta = (await reserve(rich, ['EVENTOS', 'CLIMA'])).rows[0].id
    const { rows } = await service<{ tarea_codigo: string; intentos: number }>(`select * from tomar_tareas('consultas_historicas', 10, 330, 'climateHistory')`)
    expect(rows.map((row) => [row.tarea_codigo, row.intentos])).toEqual([['climateHistory', 1]])
    const waiting = await db.query<{ tarea: string; read_ct: number }>(
      `select message ->> 'tarea' as tarea, read_ct from pgmq.q_consultas_historicas where message ->> 'consulta' = $1 and vt <= now() order by msg_id`,
      [consulta],
    )
    expect(waiting.rows).toEqual([{ tarea: 'radarHistory', read_ct: 0 }, { tarea: 'opticalSeasons', read_ct: 0 }])
  })

  it('the historical sweep calls while a historical task is waiting, every minute', async () => {
    const sweep = () => db.query<{ id: number | null }>('select privado.barrer_cola_historica() as id').then(({ rows }) => rows[0]?.id ?? null)
    expect(await sweep()).not.toBeNull()
    await db.query(`select pgmq.purge_queue('consultas_historicas')`)
    expect(await sweep()).toBeNull()
    const { rows } = await db.query<{ schedule: string }>(`select schedule from cron.job where jobname = 'geoclick-barrido-cola-historica'`)
    expect(rows).toEqual([{ schedule: '* * * * *' }])
  })
})

describe('settling a query (P2 step 8)', () => {
  const cases: { services: ServiceCode[]; failed: TaskId[]; estado: string }[] = [
    { services: ['TERRENO', 'IMAGENES'], failed: [], estado: 'completada' },
    { services: ['TERRENO', 'IMAGENES'], failed: ['opticalRecent'], estado: 'parcial' },
    { services: ['CLIMA', 'EVENTOS'], failed: ['radarHistory', 'climateHistory'], estado: 'parcial' },
    { services: ['INFORME'], failed: ['opticalSeasons'], estado: 'parcial' },
    { services: ['INFORME'], failed: ['climateSeries', 'terrain', 'opticalRecent', 'radarHistory', 'opticalSeasons', 'climateHistory'], estado: 'fallida' },
  ]

  for (const { services, failed, estado } of cases) {
    it(`${services.join(' + ')} with ${failed.length || 'no'} failed tasks: ${estado}, refunded as the frontend's settle()`, async () => {
      const id = await activePerson({}, ['10x'])
      const { rows } = await reserve(id, services)
      const quote = rows[0].cotizacion
      const expected = settle(quoteRequest({ areaKm2: quote.areaKm2, dateFrom: '2018-10-16', dateTo: '2026-10-15', services }), failed)

      const settled = await service<{ estado: string; creditos_cobrados: number }>('select * from liquidar_consulta($1, $2)', [rows[0].id, failed])
      expect(settled.rows[0]).toMatchObject({ estado, creditos_cobrados: expected.chargedCredits })
      expect((await profile(id)).saldo_creditos).toBe(1100 - expected.chargedCredits)

      // Settling again changes nothing.
      await service('select * from liquidar_consulta($1, $2)', [rows[0].id, failed])
      expect((await profile(id)).saldo_creditos).toBe(1100 - expected.chargedCredits)
      await expectLedgersBalanced()
    })
  }

  it('a refund also gives back room under the monthly cap', async () => {
    const id = await activePerson()
    const { rows } = await reserve(id, ['IMAGENES'], { from: '2025-10-16', to: '2026-10-15' })
    expect((await profile(id)).creditos_mes).toBe(30)
    await service('select * from liquidar_consulta($1, $2)', [rows[0].id, ['opticalRecent']])
    expect((await profile(id)).creditos_mes).toBe(0)
  })
})

// --- the rest of the account ------------------------------------------------------

describe('the account', () => {
  it('switches between normal and advanced at once and for free', async () => {
    const id = await activePerson()
    await as(id, `select cambiar_tipo_usuario('avanzado')`)
    expect((await profile(id)).tipo_usuario_id).toBe(2)
    expect(await rejection(() => as(id, `select cambiar_tipo_usuario('premium')`))).toMatchObject({ code: 'tipo_invalido' })
  })

  it('confirms the closure of a resolved incident, and only that', async () => {
    const id = await activePerson()
    const { rows } = await db.query<{ id: string }>(
      `insert into incidencia (perfil_id, origen, descripcion, estado) values ($1, 'usuario', 'La capa NDVI se ve en blanco', 'abierta') returning id`,
      [id],
    )
    expect(await rejection(() => as(id, 'select confirmar_cierre_incidencia($1)', [rows[0].id]))).toMatchObject({ code: 'incidencia_no_resuelta' })
    await db.query(`update incidencia set estado = 'resuelta', respuesta = 'Corregido' where id = $1`, [rows[0].id])
    await as(id, 'select confirmar_cierre_incidencia($1)', [rows[0].id])
    const after = await db.query<{ estado: string }>('select estado from incidencia where id = $1', [rows[0].id])
    expect(after.rows[0].estado).toBe('cerrada')
  })
})

describe('the watcher (step 7.4)', () => {
  const watch = () => db.query<{ r: { incidencias: number; llamadas_open_meteo: number; configurado: boolean } }>('select privado.vigilar() as r').then(({ rows }) => rows[0].r)
  const monitoring = () =>
    db.query<{ prioridad: string; descripcion: string }>(`select prioridad, descripcion from incidencia where origen = 'monitoreo' order by creada_en`).then(({ rows }) => rows)
  /** Answers the checks the last round asked for: `api` and `worker` with their HTTP status (null: no connection). */
  async function answer(api: number | null, worker: number | null) {
    const { rows } = await db.query<{ objetivo: string; solicitud: number }>('select objetivo, solicitud from privado.vigilancia where ok is null')
    for (const row of rows) {
      const status = row.objetivo === 'api' ? api : worker
      await db.query(`insert into net._http_response (id, status_code, timed_out, error_msg) values ($1, $2, false, $3)`, [row.solicitud, status, status ? null : "Couldn't resolve host name"])
    }
  }

  it('asks /api/health and /worker/health next to the worker, every 5 minutes', async () => {
    await service(`select configurar_worker('https://geoclick.example/worker/rapida', $1)`, ['x'.repeat(40)])
    const result = await watch()
    expect(result.configurado).toBe(true)
    const { rows } = await db.query<{ url: string; timeout_milliseconds: number }>(
      `select q.url, q.timeout_milliseconds from privado.vigilancia v join net.http_request_queue q on q.id = v.solicitud order by v.objetivo`)
    expect(rows).toEqual([
      { url: 'https://geoclick.example/api/health', timeout_milliseconds: 5000 },
      { url: 'https://geoclick.example/worker/health', timeout_milliseconds: 5000 },
    ])
    const { rows: jobs } = await db.query<{ schedule: string; command: string }>(`select schedule, command from cron.job where jobname = 'geoclick-vigilante'`)
    expect(jobs).toEqual([{ schedule: '*/5 * * * *', command: 'select privado.vigilar()' }])
  })

  it('a healthy site opens nothing; one failure is not enough', async () => {
    await answer(200, 200)
    expect((await watch()).incidencias).toBe(0)
    await answer(503, 200)
    expect((await watch()).incidencias).toBe(0)
    await answer(200, 200)
    expect((await watch()).incidencias).toBe(0)
    expect(await monitoring()).toEqual([])
  })

  it('two failures in a row open one P1, not again while it is open', async () => {
    await answer(null, 200)
    await watch()
    await answer(503, 200)
    expect((await watch()).incidencias).toBe(1)
    await answer(503, 200)
    expect((await watch()).incidencias).toBe(0)
    const [p1] = await monitoring()
    expect(p1.prioridad).toBe('P1')
    expect(p1.descripcion).toMatch(/^Monitoreo: \/api\/health falló dos veces seguidas \(la API o su base de datos\)\..*Último resultado: HTTP 503\.$/)
  })

  it('a check without an answer after two minutes is a failure too', async () => {
    await answer(200, null)
    await watch()
    // Three minutes go by and this round's checks never get an answer.
    await db.query(`update privado.vigilancia set pedida_en = pedida_en - interval '3 minutes'`)
    expect((await watch()).incidencias).toBe(1)
    const last = (await monitoring()).at(-1)!
    expect(last.descripcion).toMatch(/^Monitoreo: \/worker\/health falló dos veces seguidas \(el procesamiento de consultas\)/)
    expect(last.descripcion).toMatch(/Último resultado: sin respuesta\.$/)
  })

  it('over 80 % of Open-Meteo\'s daily calls opens one P2 a day', async () => {
    const id = await activePerson()
    const query = (await reserve(id, ['CLIMA'])).rows[0].id
    const base = (await watch()).llamadas_open_meteo
    // Copies of a Clima query made today, two climate tasks each, without queueing them.
    await db.exec('alter table consulta disable trigger encolar_consulta')
    await db.query(
      `insert into consulta (perfil_id, area, fecha_desde, fecha_hasta, servicios, estado, factor_area, cotizacion, creditos_reservados)
       select perfil_id, area, fecha_desde, fecha_hasta, servicios, 'completada', factor_area, cotizacion, creditos_reservados
       from consulta, generate_series(1, $2) where id = $1`,
      [query, Math.ceil((8001 - base) / 2)],
    )
    await db.exec('alter table consulta enable trigger encolar_consulta')
    const result = await watch()
    expect(result.llamadas_open_meteo).toBeGreaterThan(8000)
    expect(result.incidencias).toBe(1)
    expect((await watch()).incidencias).toBe(0)
    const last = (await monitoring()).at(-1)!
    expect(last.prioridad).toBe('P2')
    expect(last.descripcion).toMatch(/^Monitoreo: la cuota diaria de Open-Meteo pasó el 80 % \(\d+ de 10000 llamadas estimadas hoy\)/)
  })

  it('only the system runs it, and its record is out of reach', async () => {
    const id = await activePerson()
    expect(await errorOf(() => as(id, 'select privado.vigilar()'))).toMatch(/permission denied/)
    expect(await errorOf(() => service('select privado.vigilar()'))).toMatch(/permission denied/)
    expect(await errorOf(() => as(id, 'select * from privado.vigilancia'))).toMatch(/permission denied/)
  })
})

describe('the admin suspends and reactivates accounts (step 8.2)', () => {
  async function admin() {
    const id = await activePerson()
    await db.query(`update perfil set rol = 'admin' where id = $1`, [id])
    return id
  }
  const change = (who: string, account: string, estado: string, motivo: string | null = 'Uso indebido de la cuenta') =>
    as(who, 'select estado from cambiar_estado_cuenta($1, $2, $3)', [account, estado, motivo])

  it('suspends with a reason, records who and why, and reactivates as it was', async () => {
    const support = await admin()
    const person = await activePerson()
    const before = (await profile(person)).saldo_creditos
    await change(support, person, 'suspendida')
    expect((await profile(person)).estado).toBe('suspendida')
    await change(support, person, 'activa', 'Aclarado por correo')
    const after = await profile(person)
    expect([after.estado, after.saldo_creditos]).toEqual(['activa', before])
    const { rows } = await as<{ estado_anterior: string; estado_nuevo: string; motivo: string; hecho_por: string }>(support,
      'select estado_anterior, estado_nuevo, motivo, hecho_por from cambio_estado_cuenta where perfil_id = $1 order by creado_en', [person])
    expect(rows).toEqual([
      { estado_anterior: 'activa', estado_nuevo: 'suspendida', motivo: 'Uso indebido de la cuenta', hecho_por: support },
      { estado_anterior: 'suspendida', estado_nuevo: 'activa', motivo: 'Aclarado por correo', hecho_por: support },
    ])
  })

  it('a suspended account can neither buy nor query', async () => {
    const support = await admin()
    const person = await activePerson()
    await change(support, person, 'suspendida')
    expect(await rejection(() => order(person, 'x'))).toMatchObject({ code: 'cuenta_suspendida' })
    expect(await rejection(() => reserve(person, ['CLIMA']))).toMatchObject({ code: 'cuenta_inactiva' })
  })

  it('refuses without the admin role, on oneself, on another admin, on a pending account and without a reason', async () => {
    const support = await admin()
    const person = await activePerson()
    expect(await rejection(() => change(person, support, 'suspendida'))).toMatchObject({ code: 'sin_permiso' })
    expect(await rejection(() => change(support, support, 'suspendida'))).toMatchObject({ code: 'propia_cuenta' })
    const otherAdmin = await admin()
    expect(await rejection(() => change(support, otherAdmin, 'suspendida'))).toMatchObject({ code: 'cuenta_admin' })
    const pending = await signUp()
    expect(await rejection(() => change(support, pending, 'activa'))).toMatchObject({ code: 'cuenta_pendiente' })
    expect(await rejection(() => change(support, person, 'suspendida', '  '))).toMatchObject({ code: 'falta_motivo' })
    expect(await rejection(() => change(support, person, 'activa'))).toMatchObject({ code: 'sin_cambio' })
    expect(await rejection(() => change(support, person, 'pendiente_pago'))).toMatchObject({ code: 'estado_invalido' })
  })

  it('the list of accounts and their history are for the admin only', async () => {
    const support = await admin()
    const person = await activePerson()
    const { rows } = await as<{ id: string; consultas: string; estado: string }>(support, 'select id, consultas, estado from cuentas_admin()')
    expect(rows.find((r) => r.id === person)).toMatchObject({ estado: 'activa' })
    expect(await rejection(() => as(person, 'select * from cuentas_admin()'))).toMatchObject({ code: 'sin_permiso' })
    expect((await as(person, 'select * from cambio_estado_cuenta')).rows).toEqual([])
    expect(await errorOf(() => as(support, `insert into cambio_estado_cuenta (perfil_id, estado_anterior, estado_nuevo, motivo) values ($1, 'activa', 'suspendida', 'a mano')`, [person])))
      .toMatch(/permission denied/)
  })
})
