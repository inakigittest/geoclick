import type { PaymentGateway, PaymentMode } from './types'

/** `parametro_precio.modo_flow` and `modo_khipu`: how each gateway charges right now. */
export type PaymentModes = Record<PaymentGateway, PaymentMode>

const NAMES: Record<PaymentGateway, string> = { flow: 'Flow', khipu: 'Khipu' }

const list = (gateways: PaymentGateway[]) => gateways.map((gateway) => NAMES[gateway]).join(' y ')

/**
 * What to say before paying while a gateway is not charging real money: that nothing is charged and what its page
 * does. Null when every gateway of the payment charges for real. Flow's sandbox only lets one approve or reject.
 */
export function testPaymentNotice(modes: PaymentModes, gateways: PaymentGateway[] = ['flow', 'khipu']): { lead: string; detail: string } | null {
  const testing = gateways.filter((gateway) => modes[gateway] !== 'produccion')
  if (!testing.length) return null
  const sandbox = testing.filter((gateway) => modes[gateway] === 'sandbox')
  const simulated = testing.filter((gateway) => modes[gateway] === 'simulado')
  const parts = [
    ...sandbox.map((gateway) => (gateway === 'flow' ? 'Flow abre su ambiente de pruebas, donde apruebas o rechazas el pago' : `${NAMES[gateway]} abre su ambiente de pruebas`)),
    ...(simulated.length ? [`${list(simulated)} ${simulated.length > 1 ? 'se simulan' : 'se simula'} dentro del sitio`] : []),
  ]
  return {
    lead: testing.length === gateways.length ? 'Pagos de prueba: no se cobra dinero.' : `Pagos de prueba con ${list(testing)}: no se cobra dinero.`,
    detail: `${parts.join('; ')}.`,
  }
}
