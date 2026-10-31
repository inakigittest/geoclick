import type { PGlite } from '@electric-sql/pglite'
import type { Polygon } from 'geojson'
import { beforeAll, describe, expect, it } from 'vitest'
import { validateArea } from '../../web/src/domain/areaValidation'
import { squareAround, toGeoJsonPolygon } from '../../web/src/utils/area'
import { asRole, createDb } from './db'

let db: PGlite

beforeAll(async () => {
  db = await createDb()
})

const square = (lat: number, lng: number, halfSideKm: number) => toGeoJsonPolygon(squareAround({ lat, lng }, halfSideKm))

/** About 60 km² at Pichiquillaipe, sea included (web/e2e/helpers.ts). */
const PICHIQUILLAIPE: Polygon = {
  type: 'Polygon',
  coordinates: [[[-72.8, -41.505], [-72.72, -41.505], [-72.72, -41.5745], [-72.8, -41.5745], [-72.8, -41.505]]],
}

const CASES: { name: string; area: Polygon; expected: string[] }[] = [
  { name: 'Santiago', area: square(-33.44, -70.65, 1), expected: [] },
  { name: 'Pichiquillaipe, with its sea', area: PICHIQUILLAIPE, expected: [] },
  { name: 'Arica, by the border with Peru', area: square(-18.48, -70.31, 1), expected: [] },
  { name: 'Puerto Williams', area: square(-54.935, -67.61, 1), expected: [] },
  { name: 'Mendoza, Argentina', area: square(-32.89, -68.84, 2), expected: ['fuera_de_chile'] },
  { name: 'across the Andes at Paso Los Libertadores', area: square(-32.83, -70.07, 3), expected: ['fuera_de_chile'] },
  { name: 'sea within the 12 nmi off Valparaíso', area: square(-33.0, -71.84, 1), expected: ['sin_tierra'] },
  { name: 'open ocean 130 km off the coast', area: square(-33.0, -73.0, 2), expected: ['fuera_de_chile'] },
  { name: 'Rapa Nui', area: square(-27.12, -109.35, 2), expected: ['fuera_de_chile'] },
]

async function problemsInSql(area: Polygon) {
  const { rows } = await db.query<{ issues: { code: string; outsideKm2?: number }[] }>(
    `select privado.problemas_area(g, round((extensions.st_area(extensions.geography(g)) / 1000000)::numeric, 2)) as issues
     from (select extensions.st_setsrid(extensions.st_geomfromgeojson($1), 4326) as g) as s`,
    [JSON.stringify(area)],
  )
  return rows[0].issues
}

describe('continental Chile in PostGIS (CP-05)', () => {
  for (const { name, area, expected } of CASES) {
    it(`${name}: ${expected.join(', ') || 'accepted'}, as in the browser`, async () => {
      const sql = await problemsInSql(area)
      const browser = validateArea(area, 'avanzado').issues.filter((issue) => issue.code === 'fuera_de_chile' || issue.code === 'sin_tierra')
      expect(sql.map((issue) => issue.code)).toEqual(expected)
      expect(browser.map((issue) => issue.code)).toEqual(expected)

      // The outside share is measured on the ellipsoid in SQL and on a sphere in the browser.
      const sqlOutside = sql.find((issue) => issue.code === 'fuera_de_chile')?.outsideKm2
      const browserOutside = browser.find((issue) => issue.code === 'fuera_de_chile')
      if (sqlOutside !== undefined && browserOutside?.code === 'fuera_de_chile') {
        expect(Math.abs(Number(sqlOutside) - browserOutside.outsideKm2)).toBeLessThan(Math.max(0.05, browserOutside.outsideKm2 * 0.03))
      }
    })
  }

  it('the boundary keeps both regions, valid', async () => {
    const { rows } = await db.query<{ nombre: string; valida: boolean; km2: number }>(
      `select nombre, extensions.st_isvalid(geom) as valida, round(extensions.st_area(extensions.geography(geom)) / 1000000)::int as km2
       from privado.limite_chile order by nombre`,
    )
    expect(rows.map((row) => [row.nombre, row.valida])).toEqual([
      ['permitida', true],
      ['tierra', true],
    ])
    // Continental Chile is about 756,000 km² of land.
    const tierra = rows.find((row) => row.nombre === 'tierra')!.km2
    expect(tierra).toBeGreaterThan(700_000)
    expect(tierra).toBeLessThan(800_000)
  })

  it('is not reachable through the API', async () => {
    const result = await asRole(db, 'authenticated', null, 'select 1 from privado.limite_chile').catch((error: Error) => error.message)
    expect(result).toMatch(/permission denied/)
  })
})

describe('reserving a query outside Chile', () => {
  it('is rejected with the browser\'s code, and costs nothing', async () => {
    const user = '00000000-0000-4000-8000-0000000000c1'
    await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'persona@example.cl', '{"nombre": "Usuario"}')`, [user])
    const order = await asRole<{ id: string }>(db, 'authenticated', user, `select * from crear_orden('x')`)
    await asRole(db, 'authenticated', user, 'select * from confirmar_pago($1, true)', [order.rows[0].id])

    const reserve = (area: Polygon) =>
      asRole(db, 'service_role', null, 'select * from reservar_consulta($1, $2, $3, $4, $5)', [user, JSON.stringify(area), '2025-10-16', '2026-10-15', ['IMAGENES']])
    const rejection = await reserve(square(-32.89, -68.84, 1)).catch((error: { message: string; detail: string }) => ({ code: error.message, data: JSON.parse(error.detail) }))
    expect(rejection).toMatchObject({ code: 'solicitud_invalida', data: { issues: [{ code: 'fuera_de_chile' }] } })

    await reserve(square(-33.44, -70.65, 1))
    const { rows } = await db.query<{ saldo_creditos: number }>('select saldo_creditos from perfil where id = $1', [user])
    expect(rows[0].saldo_creditos).toBe(70)
  })
})
