import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { asRole, createDb, errorOf } from './db'

// GeoClick!'s admin (I) and a person (A).
const A = '00000000-0000-4000-8000-00000000000a'
const I = '00000000-0000-4000-8000-0000000000ad'
const BANDS = `'{"B02":"blue","B03":"green","B04":"red","B08":"nir","SCL":"scl"}'`
const EARTH_SEARCH = `('Earth Search', 'stac', 'https://earth-search.aws.element84.com/v1', 'sentinel-2-c1-l2a', ${BANDS}, now())`

let db: PGlite

beforeAll(async () => {
  db = await createDb()
  await db.exec(`
    alter table auth.users disable trigger crear_perfil;
    insert into auth.users (id, email) values ('${A}', 'a@example.cl'), ('${I}', 'i@example.cl');
    insert into perfil (id, nombre, correo, tipo_cuenta, tipo_usuario_id, rol, estado) values
      ('${A}', 'Usuario A', 'a@example.cl', 'persona', 1, 'usuario', 'activa'),
      ('${I}', 'Admin. de GeoClick!', 'i@example.cl', 'persona', 2, 'admin', 'activa');
  `)
})

const insert = (values: string) => `insert into proveedor (nombre, tipo, url_base, coleccion, bandas, probado_en) values ${values} returning id`
const admin = (sql: string) => asRole(db, 'authenticated', I, sql)

describe('STAC providers (step 9.3)', () => {
  it('the seed providers are integrated, with their own adapter', async () => {
    const { rows } = await db.query<{ tipo: string; n: number }>(`select tipo, count(*)::int as n from proveedor group by tipo`)
    expect(rows).toEqual([{ tipo: 'integrado', n: 6 }])
  })

  it('only the admin adds one, and only complete: https, a collection, the five bands, tested', async () => {
    expect(await errorOf(() => asRole(db, 'authenticated', A, insert(EARTH_SEARCH)))).toMatch(/row-level security/)
    const incomplete = [
      `('Sin bandas', 'stac', 'https://example.org/stac', 'sentinel-2-l2a', '{"B02":"blue"}', now())`,
      `('Sin https', 'stac', 'http://example.org/stac', 'sentinel-2-l2a', ${BANDS}, now())`,
      `('Con clave', 'stac', 'https://user:pass@example.org/stac', 'sentinel-2-l2a', ${BANDS}, now())`,
      `('Sin colección', 'stac', 'https://example.org/stac', null, ${BANDS}, now())`,
      `('Sin probar', 'stac', 'https://example.org/stac', 'sentinel-2-l2a', ${BANDS}, null)`,
      `('X', 'stac', 'https://example.org/stac', 'sentinel-2-l2a', ${BANDS}, now())`,
    ]
    for (const values of incomplete) expect(await errorOf(() => admin(insert(values)))).toMatch(/check constraint/)
    const { rows } = await admin(insert(EARTH_SEARCH))
    expect(rows).toHaveLength(1)
  })

  it('backs up the recent image and NDVI, never another product nor as the principal', async () => {
    const backup = (codigo: string) =>
      admin(`update producto set respaldo_id = (select id from proveedor where nombre = 'Earth Search') where codigo = '${codigo}'`)
    await backup('IMG')
    await backup('NDVI')
    const { rows } = await db.query<{ codigo: string }>(
      `select p.codigo from producto p join proveedor r on r.id = p.respaldo_id where r.tipo = 'stac' order by p.id`,
    )
    expect(rows.map((r) => r.codigo)).toEqual(['IMG', 'NDVI'])

    // The hint says why (privado.rechazar); the screen shows it.
    const hint = (run: () => Promise<unknown>) => run().then(() => null, (error: { hint?: string }) => error.hint)
    expect(await hint(() => backup('DEM'))).toBe('Un proveedor STAC solo sirve de respaldo para la imagen satelital y el NDVI.')
    expect(
      await hint(() => admin(`update producto set proveedor_id = (select id from proveedor where nombre = 'Earth Search') where codigo = 'IMG'`)),
    ).toBe('Un proveedor STAC solo puede ser respaldo, no el proveedor principal.')
  })

  it('removing it leaves the products without that backup', async () => {
    await admin(`delete from proveedor where nombre = 'Earth Search'`)
    const { rows } = await db.query<{ respaldo_id: number | null }>(`select respaldo_id from producto where codigo = 'IMG'`)
    expect(rows[0].respaldo_id).toBeNull()
  })
})
