import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { asRole, createDb, errorOf } from './db'

// Two people (A and B), an organisation with its admin (R) and a member (D), and GeoClick!'s admin (I).
const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const R = '00000000-0000-4000-8000-00000000000e'
const D = '00000000-0000-4000-8000-00000000000d'
const I = '00000000-0000-4000-8000-0000000000ad'
const ORG = '00000000-0000-4000-8000-0000000000c0'
const QUERY_A = '00000000-0000-4000-8000-0000000001aa'
const QUERY_B = '00000000-0000-4000-8000-0000000001bb'
const RESULT_A = '00000000-0000-4000-8000-0000000002aa'
const RESULT_B = '00000000-0000-4000-8000-0000000002bb'

const AREA = `'SRID=4326;POLYGON((-70.64 -33.43,-70.62 -33.43,-70.62 -33.4466,-70.64 -33.4466,-70.64 -33.43))'`

let db: PGlite

beforeAll(async () => {
  db = await createDb()
  await db.exec(`
    insert into tipo_usuario values (1, 'normal', 25, 'Hasta 25 km²'), (2, 'avanzado', 81, 'Hasta 81 km²');
    insert into servicio values ('IMAGENES', 'Imágenes satelitales y NDVI', 'Sentinel-2 y NDVI', 30, 1);
    insert into tarea values ('opticalRecent', 'Imagen Sentinel-2 y NDVI', 'rapida', 30, false);
    insert into servicio_tarea values ('IMAGENES', 'opticalRecent');
    insert into parametro_precio default values;
    insert into proveedor (nombre) values ('Microsoft Planetary Computer'), ('Copernicus Data Space');
    insert into producto (codigo, nombre, tarea_codigo, proveedor_id, respaldo_id) values ('IMG', 'Imagen satelital', 'opticalRecent', 1, 2);
    insert into paquete (codigo, nombre, creditos, precio_clp, activo) values ('x', 'Paquete x', 100, 13000, true), ('viejo', 'Paquete retirado', 50, 9000, false);

    insert into organizacion (id, nombre, rut, saldo_creditos) values ('${ORG}', 'Consultora Maullín SpA', '76354912-7', 550);
    insert into auth.users (id, email) values ('${A}', 'a@example.cl'), ('${B}', 'b@example.cl'), ('${R}', 'r@example.cl'), ('${D}', 'd@example.cl'), ('${I}', 'i@example.cl');
    insert into perfil (id, nombre, correo, tipo_cuenta, tipo_usuario_id, organizacion_id, rol, estado, saldo_creditos) values
      ('${A}', 'Usuario A', 'a@example.cl', 'persona', 1, null, 'usuario', 'activa', 50),
      ('${B}', 'Usuario B', 'b@example.cl', 'persona', 1, null, 'usuario', 'activa', 70),
      ('${R}', 'Admin. de organización', 'r@example.cl', 'organizacion', 2, '${ORG}', 'admin_org', 'activa', 141),
      ('${D}', 'Integrante 1', 'd@example.cl', 'organizacion', 1, '${ORG}', 'usuario', 'activa', 140),
      ('${I}', 'Admin. de GeoClick!', 'i@example.cl', 'persona', 2, null, 'admin', 'activa', 950);

    insert into movimiento_credito (perfil_id, organizacion_id, tipo, creditos, asignado_a) values
      ('${A}', null, 'compra', 100, null),
      ('${B}', null, 'compra', 100, null),
      (null, '${ORG}', 'asignacion', -150, '${D}'),
      ('${D}', null, 'asignacion', 150, null);
    insert into orden_pago (perfil_id, proposito, beneficiario, paquete_id, creditos, monto_clp, pasarela, modo, expira_en) values
      ('${A}', 'alta', 'cuenta', 1, 100, 13000, 'flow', 'simulado', now() + interval '15 minutes'),
      ('${B}', 'alta', 'cuenta', 1, 100, 13000, 'flow', 'simulado', now() + interval '15 minutes');

    insert into consulta (id, perfil_id, area, fecha_desde, fecha_hasta, servicios, factor_area, cotizacion, creditos_reservados) values
      ('${QUERY_A}', '${A}', ${AREA}, '2025-10-01', '2026-10-01', '{IMAGENES}', 1, '{}', 30),
      ('${QUERY_B}', '${B}', ${AREA}, '2025-10-01', '2026-10-01', '{IMAGENES}', 1, '{}', 30);
    insert into resultado (id, producto_id, proveedor_id, clave_cache, ruta_storage, formato) values
      ('${RESULT_A}', 1, 1, 'clave-a', 'resultados/a', 'PNG'),
      ('${RESULT_B}', 1, 1, 'clave-b', 'resultados/b', 'PNG');
    insert into consulta_producto (consulta_id, producto_id, resultado_id, estado) values
      ('${QUERY_A}', 1, '${RESULT_A}', 'listo'),
      ('${QUERY_B}', 1, '${RESULT_B}', 'listo');
    insert into reporte (consulta_id, ruta_storage) values ('${QUERY_A}', 'reportes/a.pdf'), ('${QUERY_B}', 'reportes/b.pdf');
    insert into incidencia (perfil_id, origen, descripcion, estado) values
      ('${A}', 'usuario', 'La capa NDVI se ve en blanco', 'resuelta'),
      ('${B}', 'usuario', 'El PDF no descarga en el celular', 'abierta');
  `)
})

const as = (user: string) => (sql: string, params: unknown[] = []) => asRole<Record<string, unknown>>(db, 'authenticated', user, sql, params)
const anon = (sql: string) => asRole<Record<string, unknown>>(db, 'anon', null, sql)
const count = async (run: Promise<{ rows: unknown[] }>) => (await run).rows.length

describe('CP-13: one person cannot see another one\'s query', () => {
  it('A reads their query, product, result and report, and nothing of B', async () => {
    const a = as(A)
    expect(await count(a(`select id from consulta where id = '${QUERY_B}'`))).toBe(0)
    expect((await a('select id from consulta')).rows).toEqual([{ id: QUERY_A }])
    expect(await count(a('select * from consulta_producto'))).toBe(1)
    expect((await a('select id from resultado')).rows).toEqual([{ id: RESULT_A }])
    expect((await a('select ruta_storage from reporte')).rows).toEqual([{ ruta_storage: 'reportes/a.pdf' }])
  })

  it('B cannot change or delete A\'s query either', async () => {
    const b = as(B)
    await b(`delete from consulta where id = '${QUERY_A}'`).catch(() => null)
    await b(`update consulta set estado = 'fallida' where id = '${QUERY_A}'`).catch(() => null)
    const { rows } = await db.query<{ estado: string }>(`select estado from consulta where id = '${QUERY_A}'`)
    expect(rows[0].estado).toBe('pendiente')
  })
})

describe('anonymous visitors', () => {
  it('read the public catalog and the active packages', async () => {
    for (const table of ['tipo_usuario', 'servicio', 'tarea', 'servicio_tarea', 'parametro_precio', 'producto']) {
      expect(await count(anon(`select * from ${table}`)), table).toBeGreaterThan(0)
    }
    expect((await anon('select codigo from paquete')).rows).toEqual([{ codigo: 'x' }])
  })

  it('read nothing else', async () => {
    for (const table of ['proveedor', 'perfil', 'organizacion', 'orden_pago', 'movimiento_credito', 'consulta', 'consulta_producto', 'resultado', 'reporte', 'incidencia']) {
      expect(await count(anon(`select * from ${table}`)), table).toBe(0)
    }
  })
})

describe('accounts', () => {
  it('a person sees only their profile, orders and movements', async () => {
    const a = as(A)
    expect((await a('select id from perfil')).rows).toEqual([{ id: A }])
    expect(await count(a('select * from orden_pago'))).toBe(1)
    expect((await a('select creditos from movimiento_credito')).rows).toEqual([{ creditos: 100 }])
    expect(await count(a('select * from organizacion'))).toBe(0)
  })

  it('an organisation admin sees the team and the pool, not other people', async () => {
    const r = as(R)
    const ids = (await r('select id from perfil order by id')).rows.map((row) => row.id)
    expect(ids.sort()).toEqual([D, R].sort())
    expect((await r('select saldo_creditos from organizacion')).rows).toEqual([{ saldo_creditos: 550 }])
    expect((await r('select creditos, asignado_a from movimiento_credito')).rows).toEqual([{ creditos: -150, asignado_a: D }])
  })

  it('a member sees their organisation\'s name but not the team or the pool\'s ledger', async () => {
    const d = as(D)
    expect((await d('select id from perfil')).rows).toEqual([{ id: D }])
    expect(await count(d('select * from organizacion'))).toBe(1)
    expect((await d('select creditos from movimiento_credito')).rows).toEqual([{ creditos: 150 }])
  })

  it('a person changes their name and nothing else', async () => {
    const a = as(A)
    await a(`update perfil set nombre = 'Usuario A renombrado' where id = '${A}'`)
    expect(await errorOf(() => a(`update perfil set saldo_creditos = 9999 where id = '${A}'`))).toMatch(/permission denied/)
    expect(await errorOf(() => a(`update perfil set rol = 'admin' where id = '${A}'`))).toMatch(/permission denied/)
    await a(`update perfil set nombre = 'Intrusa' where id = '${B}'`)
    const { rows } = await db.query<{ id: string; nombre: string; saldo_creditos: number }>(`select id, nombre, saldo_creditos from perfil where id in ('${A}', '${B}') order by nombre`)
    expect(rows).toEqual([
      { id: A, nombre: 'Usuario A renombrado', saldo_creditos: 50 },
      { id: B, nombre: 'Usuario B', saldo_creditos: 70 },
    ])
  })

  it('nobody writes balances, movements or orders directly', async () => {
    const r = as(R)
    expect(await errorOf(() => r(`insert into movimiento_credito (perfil_id, tipo, creditos) values ('${R}', 'compra', 1000)`))).toMatch(/row-level security|permission denied/)
    expect(await errorOf(() => r(`update organizacion set saldo_creditos = 99999`))).toBeNull()
    expect(await errorOf(() => as(A)(`insert into orden_pago (perfil_id, proposito, beneficiario, paquete_id, creditos, monto_clp, pasarela, modo, expira_en, estado)
      values ('${A}', 'recarga', 'cuenta', 1, 100, 1, 'flow', 'simulado', now() + interval '1 minute', 'pendiente')`))).toMatch(/row-level security/)
    const { rows } = await db.query<{ saldo_creditos: number }>('select saldo_creditos from organizacion')
    expect(rows[0].saldo_creditos).toBe(550)
  })
})

describe('catalog', () => {
  it('only the admin sees providers and inactive packages, and edits the catalog', async () => {
    expect(await count(as(A)('select * from proveedor'))).toBe(0)
    expect(await count(as(I)('select * from proveedor'))).toBe(2)
    expect(await count(as(I)('select * from paquete'))).toBe(2)

    await as(A)(`update paquete set precio_clp = 1 where codigo = 'x'`)
    await as(I)(`update producto set activo = false where codigo = 'IMG'`)
    const { rows } = await db.query<{ precio_clp: number; activo: boolean }>(
      `select precio_clp, (select activo from producto where codigo = 'IMG') as activo from paquete where codigo = 'x'`,
    )
    expect(rows[0]).toEqual({ precio_clp: 13000, activo: false })
  })
})

describe('incidents (CU-08)', () => {
  it('a person reports a problem about their own query, unclassified', async () => {
    const a = as(A)
    expect(
      await errorOf(() => a(`insert into incidencia (perfil_id, consulta_id, origen, descripcion) values ('${A}', '${QUERY_A}', 'usuario', 'El mapa no carga las capas')`)),
    ).toBeNull()
    expect(
      await errorOf(() => a(`insert into incidencia (perfil_id, consulta_id, origen, descripcion) values ('${A}', '${QUERY_B}', 'usuario', 'Consulta de otra persona')`)),
    ).toMatch(/row-level security/)
    expect(await errorOf(() => a(`insert into incidencia (perfil_id, origen, descripcion) values ('${B}', 'usuario', 'En nombre de otra persona')`))).toMatch(
      /row-level security/,
    )
    expect(
      await errorOf(() => a(`insert into incidencia (perfil_id, origen, descripcion, prioridad) values ('${A}', 'usuario', 'Me pongo prioridad alta', 'P1')`)),
    ).toMatch(/permission denied/)
  })

  it('sees only their own, and cannot answer or close them by hand', async () => {
    const a = as(A)
    expect(await count(a('select * from incidencia'))).toBe(2)
    await a(`update incidencia set respuesta = 'Resuelto por mí', estado = 'cerrada' where perfil_id = '${A}'`)
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from incidencia where respuesta is not null or estado = 'cerrada'`)
    expect(rows[0].n).toBe(0)
  })

  it('support (the admin) sees all of them and answers', async () => {
    const i = as(I)
    expect(await count(i('select * from incidencia'))).toBe(3)
    await i(`update incidencia set prioridad = 'P3', estado = 'en_curso', respuesta = 'Lo revisamos', respondida_en = now() where perfil_id = '${B}'`)
    const { rows } = await db.query<{ prioridad: string }>(`select prioridad from incidencia where perfil_id = '${B}'`)
    expect(rows[0].prioridad).toBe('P3')
  })
})

describe('the API roles', () => {
  it('cannot truncate a table, which RLS would not stop', async () => {
    expect(await errorOf(() => as(I)('truncate consulta cascade'))).toMatch(/permission denied/)
  })

  it('cannot call the helpers with someone else\'s identity: they read the signed-in user', async () => {
    const { rows } = await as(R)('select privado.rol_actual() as rol, privado.administra($1) as administra', [ORG])
    expect(rows[0]).toEqual({ rol: 'admin_org', administra: true })
    const other = await as(D)('select privado.administra($1) as administra', [ORG])
    expect(other.rows[0]).toEqual({ administra: false })
  })
})
