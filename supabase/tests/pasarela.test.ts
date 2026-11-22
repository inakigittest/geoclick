import type { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { asRole, createDb, errorOf } from './db'

let db: PGlite
let sequence = 0

beforeAll(async () => {
  db = await createDb()
})

interface Order {
  id: string
  pasarela: string
  modo: string
  estado: string
  url_pago: string | null
  token_pasarela: string | null
}

async function signUp(tipo_cuenta = 'persona'): Promise<string> {
  const id = `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`
  const meta = { nombre: `Persona ${sequence}`, tipo_cuenta, tipo_usuario: 'normal', ...(tipo_cuenta === 'organizacion' && { organizacion: `Org ${sequence}`, rut: '76354912-7' }) }
  await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)', [id, `p${sequence}@example.cl`, JSON.stringify(meta)])
  return id
}

const as = (user: string, sql: string, params: unknown[] = []) => asRole<Order>(db, 'authenticated', user, sql, params)
const service = (sql: string, params: unknown[] = []) => asRole<Order>(db, 'service_role', null, sql, params)
const order = async (user: string) => (await as(user, `select * from crear_orden('x')`)).rows[0]
const hint = (run: () => Promise<unknown>) => run().then(() => null, (error: { hint?: string }) => error.hint)

describe('a real gateway (step 10.1)', () => {
  it('both gateways start simulated: nothing changes until the admin switches one', async () => {
    const { rows } = await db.query<{ modo_flow: string; modo_khipu: string }>('select modo_flow, modo_khipu from parametro_precio')
    expect(rows[0]).toEqual({ modo_flow: 'simulado', modo_khipu: 'simulado' })
    const simulated = await order(await signUp())
    expect(simulated).toMatchObject({ pasarela: 'flow', modo: 'simulado', url_pago: `/pago/simulado/${simulated.id}` })
  })

  it('with Flow in sandbox a person cannot pay their own order; only the server confirms it', async () => {
    await db.exec(`update parametro_precio set modo_flow = 'sandbox'`)
    const person = await signUp()
    const real = await order(person)
    expect(real).toMatchObject({ pasarela: 'flow', modo: 'sandbox', url_pago: null })

    expect(await hint(() => as(person, 'select * from confirmar_pago($1, true)', [real.id]))).toBe('La orden de pago no existe.')
    const paid = (await service(`select * from confirmar_pago($1, true, '12345')`, [real.id])).rows[0]
    expect(paid.estado).toBe('pagada')
    const { rows } = await db.query<{ estado: string; saldo_creditos: number }>('select estado, saldo_creditos from perfil where id = $1', [person])
    expect(rows[0]).toEqual({ estado: 'activa', saldo_creditos: 100 })
  })

  it('an organisation pays with Khipu, still simulated', async () => {
    const admin = await signUp('organizacion')
    expect(await order(admin)).toMatchObject({ pasarela: 'khipu', modo: 'simulado' })
  })

  it('the server records the charge of a pending real order, once', async () => {
    const person = await signUp()
    const real = await order(person)
    const url = 'https://sandbox.flow.cl/app/web/pay.php?token=TOKEN1'
    expect(await errorOf(() => as(person, `select * from registrar_cobro($1, 'TOKEN1', $2)`, [real.id, url]))).toMatch(/permission denied/)

    const recorded = (await service(`select * from registrar_cobro($1, 'TOKEN1', $2)`, [real.id, url])).rows[0]
    expect(recorded).toMatchObject({ token_pasarela: 'TOKEN1', url_pago: url })
    // The person reads it back to go and pay.
    expect((await as(person, 'select * from orden_pago where id = $1', [real.id])).rows[0].url_pago).toBe(url)

    await service(`select * from confirmar_pago($1, false, 'r1')`, [real.id])
    expect(await hint(() => service(`select * from registrar_cobro($1, 'TOKEN2', $2)`, [real.id, url]))).toBe('Esta orden ya no se puede pagar.')
  })

  it('a simulated order or an expired one gets no charge', async () => {
    await db.exec(`update parametro_precio set modo_flow = 'simulado'`)
    const simulated = await order(await signUp())
    expect(await hint(() => service(`select * from registrar_cobro($1, 'T', 'https://x')`, [simulated.id]))).toBe('La orden de pago no existe.')

    await db.exec(`update parametro_precio set modo_flow = 'sandbox'`)
    const late = await order(await signUp())
    await db.query(`update orden_pago set creada_en = now() - interval '20 minutes', expira_en = now() - interval '5 minutes' where id = $1`, [late.id])
    expect(await hint(() => service(`select * from registrar_cobro($1, 'T3', 'https://x')`, [late.id]))).toBe('Esta orden ya no se puede pagar.')
  })

  it('an abandoned order is cancelled every 5 minutes, without anyone reading it (step 10.4)', async () => {
    const { rows: jobs } = await db.query<{ schedule: string; command: string }>(`select schedule, command from cron.job where jobname = 'geoclick-anular-ordenes'`)
    expect(jobs).toEqual([{ schedule: '*/5 * * * *', command: 'select public.anular_ordenes_vencidas()' }])
    const abandoned = await order(await signUp())
    await db.query(`update orden_pago set creada_en = now() - interval '20 minutes', expira_en = now() - interval '5 minutes' where id = $1`, [abandoned.id])
    await db.query(jobs[0].command)
    expect((await db.query<Order>('select estado from orden_pago where id = $1', [abandoned.id])).rows[0].estado).toBe('anulada')
  })
})
