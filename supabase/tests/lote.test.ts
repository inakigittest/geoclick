import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { quoteRequest } from '../../web/src/domain/effort'
import { valueQueries } from '../../web/src/domain/lots'
import { settle } from '../../web/src/domain/settlement'
import type { Quote, ServiceCode, TaskId } from '../../web/src/domain/types'
import { applyMigration, asRole, createDb, errorOf } from './db'

// Step 8.3: credit lots, first in, first out. Prices per credit: package x $130, Plan Estudiante $29,9 and
// Plan Departamento $30 (datos_referencia).

const LOTS_MIGRATION = '20261106003300_lotes_credito.sql'
const AREA = { type: 'Polygon', coordinates: [[[-70.64, -33.43], [-70.62, -33.43], [-70.62, -33.4466], [-70.64, -33.4466], [-70.64, -33.43]]] }
const ALL_REPORT_TASKS: TaskId[] = ['climateSeries', 'terrain', 'opticalRecent', 'radarHistory', 'opticalSeasons', 'climateHistory']

/** The account actions of saldo.test.ts, on any database. */
function accounts(db: PGlite) {
  let sequence = 0
  const as = <T = Record<string, unknown>>(user: string, sql: string, params: unknown[] = []) => asRole<T>(db, 'authenticated', user, sql, params)
  const service = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => asRole<T>(db, 'service_role', null, sql, params)

  async function signUp(metadata: Record<string, string> = {}) {
    const id = `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`
    await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [
      id,
      `lotes${sequence}@example.cl`,
      JSON.stringify({ nombre: `Persona ${sequence}`, tipo_cuenta: 'persona', tipo_usuario: 'normal', ...metadata }),
    ])
    return id
  }
  async function buy(user: string, packageCode: string) {
    const order = (await as<{ id: string }>(user, 'select * from crear_orden($1)', [packageCode])).rows[0]
    await as(user, 'select * from confirmar_pago($1, true)', [order.id])
  }
  async function person(packages: string[] = ['x']) {
    const id = await signUp()
    for (const code of packages) await buy(id, code)
    return id
  }
  async function reserve(user: string, services: ServiceCode[]) {
    const { rows } = await service<{ id: string; cotizacion: Quote }>('select * from reservar_consulta($1, $2, $3, $4, $5)', [
      user,
      JSON.stringify(AREA),
      '2018-10-16',
      '2026-10-15',
      services,
    ])
    return rows[0]
  }
  /** Settles the query and returns the credits given back, as the frontend's settle() computes them. */
  async function settleQuery(query: { id: string; cotizacion: Quote }, services: ServiceCode[], failed: TaskId[]) {
    await service('select * from liquidar_consulta($1, $2)', [query.id, failed])
    const expected = settle(quoteRequest({ areaKm2: query.cotizacion.areaKm2, dateFrom: '2018-10-16', dateTo: '2026-10-15', services }), failed)
    return query.cotizacion.totalCredits - expected.chargedCredits
  }
  return { as, signUp, buy, person, reserve, settleQuery }
}

/** A person's or a pool's lots, oldest purchase first. */
async function lots(db: PGlite, owner: { perfil?: string; organizacion?: string }) {
  const { rows } = await db.query<{ precio: number | null; creditos: number; disponibles: number; asignado: boolean }>(
    `select precio_credito::float8 as precio, creditos, disponibles, lote_origen is not null as asignado
     from lote_credito where perfil_id = $1 or organizacion_id = $2 order by comprado_en, creado_en, id`,
    [owner.perfil ?? null, owner.organizacion ?? null],
  )
  return rows
}

/** What a query cost in pesos: the credits it kept, each at the price of the lot it came from. */
async function value(db: PGlite, query: string) {
  const { rows } = await db.query<{ pesos: number }>(
    `select coalesce(sum(-x.creditos * l.precio_credito), 0)::float8 as pesos
     from movimiento_lote x join movimiento_credito m on m.id = x.movimiento_id join lote_credito l on l.id = x.lote_id
     where m.consulta_id = $1`,
    [query],
  )
  return rows[0].pesos
}

async function expectAllAddsUp(db: PGlite) {
  expect((await db.query('select * from privado.descuadres_lotes()')).rows).toEqual([])
}

describe('credit lots, first in first out (step 8.3)', () => {
  let db: PGlite
  let api: ReturnType<typeof accounts>
  let buyer: string

  beforeAll(async () => {
    db = await createDb()
    api = accounts(db)
    buyer = await api.person(['x', 'plan-estudiante'])
  })

  it('each paid order is a lot with its price per credit', async () => {
    expect(await lots(db, { perfil: buyer })).toEqual([
      { precio: 130, creditos: 100, disponibles: 100, asignado: false },
      { precio: 29.9, creditos: 100, disponibles: 100, asignado: false },
    ])
    await expectAllAddsUp(db)
  })

  it('a query takes from the oldest lot first, and its value in pesos is exact', async () => {
    const first = await api.reserve(buyer, ['INFORME']) // 80
    expect(await value(db, first.id)).toBe(80 * 130)
    const second = await api.reserve(buyer, ['INFORME']) // the last 20 of package x, then 60 of Plan Estudiante
    expect((await lots(db, { perfil: buyer })).map((lot) => lot.disponibles)).toEqual([0, 40])
    expect(await value(db, second.id)).toBeCloseTo(20 * 130 + 60 * 29.9, 4)
    await expectAllAddsUp(db)

    // Everything failed: the 80 go back where they came from, 60 to Plan Estudiante and 20 to package x.
    expect(await api.settleQuery(second, ['INFORME'], ALL_REPORT_TASKS)).toBe(80)
    expect((await lots(db, { perfil: buyer })).map((lot) => lot.disponibles)).toEqual([20, 100])
    expect(await value(db, second.id)).toBe(0)
    await expectAllAddsUp(db)
  })

  it('a partial refund goes back to the last lot taken: what stays charged is what came first', async () => {
    const query = await api.reserve(buyer, ['INFORME']) // 20 of package x and 60 of Plan Estudiante
    const refund = await api.settleQuery(query, ['INFORME'], ['opticalSeasons'])
    expect(refund).toBeGreaterThan(0)
    expect(refund).toBeLessThan(60)
    expect((await lots(db, { perfil: buyer })).map((lot) => lot.disponibles)).toEqual([0, 40 + refund])
    expect(await value(db, query.id)).toBeCloseTo(20 * 130 + (60 - refund) * 29.9, 4)
    await expectAllAddsUp(db)
  })

  it('a pool hands its lots to the member, who spends them by their purchase date', async () => {
    const admin = await api.signUp({ tipo_cuenta: 'organizacion', organizacion: 'Consultora Maullín SpA', rut: '76354912-7' })
    await api.buy(admin, 'x')
    await api.buy(admin, 'plan-departamento')
    const organizacion = (await db.query<{ organizacion_id: string }>('select organizacion_id from perfil where id = $1', [admin])).rows[0].organizacion_id
    // A member with a package x of their own, bought after the pool's.
    const member = await api.person(['x'])
    await db.query(`update perfil set tipo_cuenta = 'organizacion', organizacion_id = $1 where id = $2`, [organizacion, member])

    await api.as(admin, 'select asignar_creditos($1, $2)', [member, 150])
    expect(await lots(db, { organizacion })).toEqual([
      { precio: 130, creditos: 100, disponibles: 0, asignado: false },
      { precio: 30, creditos: 5000, disponibles: 4950, asignado: false },
    ])
    expect(await lots(db, { perfil: member })).toEqual([
      { precio: 130, creditos: 100, disponibles: 100, asignado: true },
      { precio: 30, creditos: 50, disponibles: 50, asignado: true },
      { precio: 130, creditos: 100, disponibles: 100, asignado: false },
    ])

    const first = await api.reserve(member, ['INFORME'])
    const second = await api.reserve(member, ['INFORME'])
    expect(await value(db, first.id)).toBe(80 * 130)
    expect(await value(db, second.id)).toBe(20 * 130 + 50 * 30 + 10 * 130)
    expect((await lots(db, { perfil: member })).map((lot) => lot.disponibles)).toEqual([0, 0, 90])
    await expectAllAddsUp(db)
  })

  it('rebuilding from the movements gives the same lots', async () => {
    const snapshot = async () =>
      (
        await db.query(
          `select coalesce(perfil_id, organizacion_id) as owner, precio_credito, comprado_en, creditos, disponibles, lote_origen is not null as asignado
           from lote_credito order by 1, comprado_en, creditos, disponibles`,
        )
      ).rows
    const values = async () =>
      (await db.query(`select consulta_id, sum(creditos) from movimiento_credito where consulta_id is not null group by 1 order by 1`)).rows
    const before = { lots: await snapshot(), values: await values() }
    expect((await db.query<{ n: number }>('select privado.reconstruir_lotes() as n')).rows[0].n).toBeGreaterThan(10)
    expect({ lots: await snapshot(), values: await values() }).toEqual(before)
    await expectAllAddsUp(db)
  })

  it('only the admin reads the lots, and nobody writes them', async () => {
    expect((await api.as(buyer, 'select * from lote_credito')).rows).toEqual([])
    expect((await api.as(buyer, 'select * from movimiento_lote')).rows).toEqual([])
    expect(await errorOf(() => api.as(buyer, `update lote_credito set disponibles = 100`))).toMatch(/permission denied/)
    expect(await errorOf(() => api.as(buyer, `select privado.reconstruir_lotes()`))).toMatch(/permission denied/)
    const admin = await api.person()
    await db.query(`update perfil set rol = 'admin' where id = $1`, [admin])
    expect((await api.as(admin, 'select * from lote_credito')).rows.length).toBeGreaterThan(5)
    expect(await errorOf(() => api.as(admin, `delete from movimiento_lote`))).toMatch(/permission denied/)
  })
  it('the earnings read the value of each query by package and kind of payment, the same as the TypeScript lots (steps 8.4 and 10.5)', async () => {
    const admin = (await db.query<{ id: string }>(`select id from perfil where rol = 'admin' limit 1`)).rows[0].id
    expect(await errorOf(() => api.as(buyer, 'select * from valor_consultas_admin()'))).toMatch(/sin_permiso/)
    // One of the paid orders was real money; the rest stay test payments (simulated).
    const real = (await db.query<{ id: string }>(`select id from orden_pago where estado = 'pagada' order by pagada_en limit 1`)).rows[0].id
    await db.query(`update orden_pago set modo = 'produccion' where id = $1`, [real])
    const sql = await api.as<{ consulta_id: string; paquete: string | null; pago_real: boolean; creditos: number; pesos: string }>(admin, 'select * from valor_consultas_admin()')
    expect(sql.rows.length).toBeGreaterThan(5)
    expect(new Set(sql.rows.map((row) => row.pago_real))).toEqual(new Set([true, false]))

    const { rows } = await db.query<{ id: string; perfil_id: string | null; organizacion_id: string | null; tipo: string; creditos: number; paquete: string | null; consulta_id: string | null; asignado_a: string | null; creado_en: Date; pago_real: boolean }>(
      `select m.id, m.perfil_id, m.organizacion_id, m.tipo, m.creditos, p.codigo as paquete, m.consulta_id, m.asignado_a, m.creado_en,
              coalesce(o.modo = 'produccion', false) as pago_real
       from movimiento_credito m left join paquete p on p.id = m.paquete_id
       left join orden_pago o on o.id::text = m.referencia_pago and o.estado = 'pagada'
       order by m.creado_en, (m.organizacion_id is null), m.id`,
    )
    const realPurchases = new Set(rows.filter((row) => row.pago_real).map((row) => row.id))
    const typescript = valueQueries(
      rows.map((row) => ({
        owner: row.perfil_id ?? `org:${row.organizacion_id}`,
        movement: {
          id: row.id,
          type: row.tipo as 'compra',
          credits: row.creditos,
          packageId: row.paquete ?? undefined,
          queryId: row.consulta_id ?? undefined,
          profileId: row.asignado_a ?? undefined,
          createdAt: new Date(row.creado_en).toISOString(),
        },
      })),
      undefined,
      (purchase) => realPurchases.has(purchase.id),
    )
    await db.query(`update orden_pago set modo = 'simulado' where id = $1`, [real])
    const fromSql = sql.rows.map((row) => `${row.consulta_id} ${row.paquete} ${row.pago_real} ${row.creditos} ${Number(row.pesos).toFixed(2)}`).sort()
    const fromTypeScript = [...typescript]
      .flatMap(([query, charges]) => charges.filter((c) => c.credits > 0).map((c) => `${query} ${c.packageId} ${c.real} ${c.credits} ${c.pesos.toFixed(2)}`))
      .sort()
    expect(fromTypeScript).toEqual(fromSql)
  })
})

describe('the movements made before step 8.3 get their lots', () => {
  it('replays purchases, charges, refunds and assignments in order when the migration runs', async () => {
    const db = await createDb({ before: LOTS_MIGRATION })
    const api = accounts(db)
    const buyer = await api.person(['x', 'plan-estudiante'])
    await api.reserve(buyer, ['INFORME'])
    const partial = await api.reserve(buyer, ['INFORME'])
    const refund = await api.settleQuery(partial, ['INFORME'], ['opticalSeasons'])
    const admin = await api.signUp({ tipo_cuenta: 'organizacion', organizacion: 'Consultora Maullín SpA', rut: '76354912-7' })
    await api.buy(admin, 'x')
    await api.buy(admin, 'plan-departamento')
    const organizacion = (await db.query<{ organizacion_id: string }>('select organizacion_id from perfil where id = $1', [admin])).rows[0].organizacion_id
    await api.as(admin, 'select asignar_creditos($1, $2)', [admin, 130])
    const pooled = await api.reserve(admin, ['INFORME'])

    await applyMigration(db, LOTS_MIGRATION)

    expect((await lots(db, { perfil: buyer })).map((lot) => lot.disponibles)).toEqual([0, 40 + refund])
    expect(await value(db, partial.id)).toBeCloseTo(20 * 130 + (60 - refund) * 29.9, 4)
    expect((await lots(db, { organizacion })).map((lot) => lot.disponibles)).toEqual([0, 4970])
    expect(await value(db, pooled.id)).toBe(80 * 130)
    await expectAllAddsUp(db)
  })
})
