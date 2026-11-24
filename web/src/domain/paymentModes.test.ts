import { describe, expect, it } from 'vitest'
import { testPaymentNotice } from './paymentModes'

describe('testPaymentNotice', () => {
  it('says nothing when the gateways charge for real', () => {
    expect(testPaymentNotice({ flow: 'produccion', khipu: 'produccion' })).toBeNull()
    expect(testPaymentNotice({ flow: 'produccion', khipu: 'simulado' }, ['flow'])).toBeNull()
  })

  it("explains Flow's sandbox and the simulated Khipu", () => {
    expect(testPaymentNotice({ flow: 'sandbox', khipu: 'simulado' })).toEqual({
      lead: 'Pagos de prueba: no se cobra dinero.',
      detail: 'Flow abre su ambiente de pruebas, donde apruebas o rechazas el pago; Khipu se simula dentro del sitio.',
    })
    expect(testPaymentNotice({ flow: 'simulado', khipu: 'simulado' })?.detail).toBe('Flow y Khipu se simulan dentro del sitio.')
    expect(testPaymentNotice({ flow: 'sandbox', khipu: 'simulado' }, ['khipu'])?.detail).toBe('Khipu se simula dentro del sitio.')
  })

  it('names the gateway in test when the other one is real', () => {
    expect(testPaymentNotice({ flow: 'produccion', khipu: 'sandbox' })).toEqual({
      lead: 'Pagos de prueba con Khipu: no se cobra dinero.',
      detail: 'Khipu abre su ambiente de pruebas.',
    })
  })
})
