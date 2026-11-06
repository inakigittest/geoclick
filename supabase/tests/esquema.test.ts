import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { normalizeRut } from '../../web/src/domain/rut'
import { calculateAreaKm2 } from '../../web/src/utils/area'
import { asRole, createDb, errorOf } from './db'

/** 3.4 km² in central Santiago, the same area the interface tests use. */
const SANTIAGO = { north: -33.43, south: -33.4466, east: -70.62, west: -70.64 }
const SANTIAGO_WKT = `SRID=4326;POLYGON((${SANTIAGO.west} ${SANTIAGO.north},${SANTIAGO.east} ${SANTIAGO.north},${SANTIAGO.east} ${SANTIAGO.south},${SANTIAGO.west} ${SANTIAGO.south},${SANTIAGO.west} ${SANTIAGO.north}))`

const PERSONA = '00000000-0000-4000-8000-000000000001'

let db: PGlite

beforeAll(async () => {
  db = await createDb()
  // Profiles by hand here; saldo.test.ts covers the sign-up trigger.
  await db.exec(`
    alter table auth.users disable trigger crear_perfil;
    insert into auth.users (id, email) values ('${PERSONA}', 'usuario@example.cl');
    insert into perfil (id, nombre, correo, tipo_cuenta, tipo_usuario_id)
      values ('${PERSONA}', 'Usuario', 'usuario@example.cl', 'persona', 1);
  `)
})

/** A query row with sensible defaults; `extra` overrides columns. */
async function insertQuery(extra: Record<string, string> = {}) {
  const row: Record<string, string> = {
    perfil_id: `'${PERSONA}'`,
    area: `'${SANTIAGO_WKT}'`,
    fecha_desde: `'2025-10-01'`,
    fecha_hasta: `'2026-10-01'`,
    servicios: `'{IMAGENES}'`,
    factor_area: '1',
    cotizacion: `'{}'`,
    creditos_reservados: '30',
    ...extra,
  }
  const result = await db.query<{ area_km2: string }>(
    `insert into consulta (${Object.keys(row).join(', ')}) values (${Object.values(row).join(', ')}) returning area_km2`,
  )
  return Number(result.rows[0].area_km2)
}

describe('migrations', () => {
  it('apply on a clean database, with PostGIS', async () => {
    const { rows } = await db.query<{ v: string }>('select extensions.postgis_lib_version() as v')
    expect(rows[0].v).toMatch(/^3\./)
  })

  it('leave row level security on in every table of the API schema', async () => {
    const { rows } = await db.query<{ relname: string }>(`
      select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity
        and relname <> 'spatial_ref_sys'`)
    expect(rows).toEqual([])
  })

  it('give every table a policy, so none is left open or forgotten', async () => {
    const { rows } = await db.query<{ relname: string }>(`
      select relname from pg_class c
      where relnamespace = 'public'::regnamespace and relkind = 'r' and relname <> 'spatial_ref_sys'
        and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)`)
    expect(rows).toEqual([])
  })

  it('a signed-in person cannot write their own balance', async () => {
    const write = await errorOf(() => asRole(db, 'authenticated', PERSONA, `update perfil set saldo_creditos = 1000`))
    expect(write).toMatch(/permission denied/)
  })

  it('the service role, which the API and workers use, bypasses RLS', async () => {
    const { rows } = await asRole(db, 'service_role', null, 'select id from perfil')
    expect(rows).toHaveLength(1)
  })

  it('Realtime broadcasts a query and its products, and nothing else (IEventos)', async () => {
    const { rows } = await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename`,
    )
    expect(rows.map((row) => row.tablename)).toEqual(['consulta', 'consulta_producto'])
  })
})

describe('area of a query', () => {
  it('is measured by PostGIS on the ellipsoid and matches the browser within 0.5 %', async () => {
    const km2 = await insertQuery()
    const browser = calculateAreaKm2([
      { lat: SANTIAGO.north, lng: SANTIAGO.west },
      { lat: SANTIAGO.north, lng: SANTIAGO.east },
      { lat: SANTIAGO.south, lng: SANTIAGO.east },
      { lat: SANTIAGO.south, lng: SANTIAGO.west },
    ])
    expect(km2).toBeGreaterThan(3)
    expect(Math.abs(km2 - browser) / km2).toBeLessThan(0.005)
  })

  it('rejects a self-intersecting polygon', async () => {
    const bowtie = `'SRID=4326;POLYGON((-70.64 -33.43,-70.62 -33.4466,-70.62 -33.43,-70.64 -33.4466,-70.64 -33.43))'`
    expect(await errorOf(() => insertQuery({ area: bowtie }))).toMatch(/check constraint/)
  })

  it('rejects a comparison window that does not end before the main period', async () => {
    expect(await errorOf(() => insertQuery({ comparar_desde: `'2023-09-01'`, comparar_hasta: `'2023-10-31'` }))).toBeNull()
    expect(await errorOf(() => insertQuery({ comparar_desde: `'2026-09-01'`, comparar_hasta: `'2026-10-01'` }))).toMatch(/check constraint/)
    expect(await errorOf(() => insertQuery({ comparar_desde: `'2023-09-01'` }))).toMatch(/check constraint/)
  })

  it('cannot charge more than it reserved', async () => {
    expect(await errorOf(() => insertQuery({ creditos_cobrados: '31' }))).toMatch(/check constraint/)
  })
})

describe('accounts', () => {
  it('validates the RUT check digit exactly as the sign-up form does', async () => {
    for (let body = 76_354_900; body < 76_355_000; body++) {
      const valid = normalizeRut(`${body}-0`) ?? normalizeRut(`${body}-K`) ?? [...'123456789'].map((d) => normalizeRut(`${body}-${d}`)).find(Boolean)
      const digit = valid!.slice(-1)
      const { rows } = await db.query<{ ok: boolean; wrong: boolean }>('select rut_valido($1) as ok, rut_valido($2) as wrong', [
        `${body}-${digit}`,
        `${body}-${digit === '1' ? '2' : '1'}`,
      ])
      expect(rows[0]).toEqual({ ok: true, wrong: false })
    }
    const { rows } = await db.query<{ v: boolean }>(`select rut_valido('76.354.912-7') as v`)
    expect(rows[0].v).toBe(false) // stored without dots
  })

  it('an organisation account needs its organisation, and only it can have a cap', async () => {
    const user = '00000000-0000-4000-8000-000000000002'
    await db.exec(`insert into auth.users (id, email) values ('${user}', 'otra@example.cl')`)
    const insert = (tipoCuenta: string, topeMensual: string) =>
      errorOf(() =>
        db.exec(`insert into perfil (id, nombre, correo, tipo_cuenta, tipo_usuario_id, tope_mensual)
                 values ('${user}', 'Otra', 'otra@example.cl', '${tipoCuenta}', 1, ${topeMensual})`),
      )
    expect(await insert('organizacion', 'null')).toMatch(/check constraint/)
    expect(await insert('persona', '100')).toMatch(/check constraint/)
    expect(await insert('persona', 'null')).toBeNull()
  })

  it('a ledger row belongs to a person or to a pool, with the sign its type demands', async () => {
    const org = await db.query<{ id: string }>(`insert into organizacion (nombre, rut) values ('Consultora Maullín SpA', '76354912-7') returning id`)
    const orgId = org.rows[0].id
    // Only the constraints here: without the lots' trigger (lote.test.ts covers the lots).
    await db.exec('alter table movimiento_credito disable trigger movimiento_a_lotes')
    const move = (owner: string, tipo: string, creditos: number) =>
      db.exec(`insert into movimiento_credito (${owner}, tipo, creditos) values ('${owner === 'perfil_id' ? PERSONA : orgId}', '${tipo}', ${creditos})`)
    expect(await errorOf(() => move('perfil_id', 'compra', 100))).toBeNull()
    expect(await errorOf(() => move('organizacion_id', 'asignacion', -50))).toBeNull()
    expect(await errorOf(() => move('perfil_id', 'consumo', 30))).toMatch(/check constraint/)
    expect(await errorOf(() => move('perfil_id', 'devolucion', -5))).toMatch(/check constraint/)
    expect(
      await errorOf(() =>
        db.exec(`insert into movimiento_credito (perfil_id, organizacion_id, tipo, creditos) values ('${PERSONA}', '${orgId}', 'compra', 10)`),
      ),
    ).toMatch(/check constraint/)
    await db.exec('alter table movimiento_credito enable trigger movimiento_a_lotes')
  })

  it('balances never go below zero', async () => {
    expect(await errorOf(() => db.exec(`update perfil set saldo_creditos = -1 where id = '${PERSONA}'`))).toMatch(/check constraint/)
  })
})

describe('price parameters', () => {
  it('are a single row with the Tabla 10 calibration', async () => {
    const { rows } = await db.query<{ umbral_doble_km2: string; informe_numerador: number; informe_denominador: number }>(
      'select * from parametro_precio',
    )
    expect(Number(rows[0].umbral_doble_km2)).toBe(25)
    expect([rows[0].informe_numerador, rows[0].informe_denominador]).toEqual([80, 110])
    expect(await errorOf(() => db.exec('insert into parametro_precio (umbral_doble_km2) values (30)'))).toMatch(/duplicate key|check constraint/)
  })
})

describe('deleting an account', () => {
  it('takes its queries, movements and reported incidents with it', async () => {
    const user = '00000000-0000-4000-8000-0000000000de'
    await db.exec(`
      insert into auth.users (id, email) values ('${user}', 'borrar@example.cl');
      insert into perfil (id, nombre, correo, tipo_cuenta, tipo_usuario_id) values ('${user}', 'Usuario', 'borrar@example.cl', 'persona', 1);
      insert into movimiento_credito (perfil_id, tipo, creditos) values ('${user}', 'compra', 100);
      insert into incidencia (perfil_id, origen, descripcion) values ('${user}', 'usuario', 'La capa no carga en el mapa');
    `)
    expect(await errorOf(() => db.exec(`delete from auth.users where id = '${user}'`))).toBeNull()
    const { rows } = await db.query<{ n: number }>(
      `select (select count(*) from perfil where id = '${user}') + (select count(*) from incidencia where perfil_id = '${user}') + (select count(*) from movimiento_credito where perfil_id = '${user}') as n`,
    )
    expect(Number(rows[0].n)).toBe(0)
  })
})
